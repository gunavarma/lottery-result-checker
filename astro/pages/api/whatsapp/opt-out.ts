import type { APIRoute } from 'astro';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit } from '@/lib/rate-limiter';
import { getServerEnv } from '@/lib/server-env';
import { optOutWhatsAppByPhoneHash } from '@/lib/whatsapp/membership';
import { readMembershipIdFromRequest } from '@/lib/whatsapp/membership-session';
import { hashWhatsAppPhone, normalizeWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';

export const prerender = false;

const OptOutSchema = z.object({
  phone: z.string().min(1).max(40).optional(),
  website: z.string().max(0).optional(),
});

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return Response.json({ success: false, error: 'Request origin was not accepted.' }, { status: 403 });
      }
    } catch {
      return Response.json({ success: false, error: 'Request origin was not accepted.' }, { status: 403 });
    }
  }

  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  if (!checkRateLimit(`whatsapp_optout_${ip}`, 10, 60_000).allowed) {
    return Response.json({ success: false, error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = OptOutSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json({ success: false, error: 'Invalid opt-out request.' }, { status: 400 });
  }
  if (parsed.data.website) {
    return Response.json({
      success: true,
      message: 'WhatsApp result alerts have been stopped. No further WhatsApp messages will be sent.',
    });
  }

  const now = new Date();
  let phoneHash: string | null = null;

  if (parsed.data.phone) {
    const normalized = normalizeWhatsAppPhone(parsed.data.phone);
    if (!normalized) {
      return Response.json(
        { success: false, error: 'Use international format, including the country code, e.g. +91…' },
        { status: 400 },
      );
    }
    const key = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
    if (!key) {
      return Response.json({ success: false, error: 'WhatsApp opt-out is temporarily unavailable.' }, { status: 503 });
    }
    phoneHash = await hashWhatsAppPhone(normalized, key);
  } else {
    const membershipId = readMembershipIdFromRequest(request);
    if (!membershipId) {
      return Response.json(
        { success: false, error: 'Enter your WhatsApp number or open this page from your checkout session to stop alerts.' },
        { status: 401 },
      );
    }
    const membership = await prisma.razorpayMembership.findUnique({
      where: { id: membershipId },
      select: { phoneHash: true },
    });
    if (!membership) {
      return Response.json({ success: false, error: 'Membership session was not found.' }, { status: 404 });
    }
    phoneHash = membership.phoneHash;
  }

  try {
    await optOutWhatsAppByPhoneHash(phoneHash, now, {
      source: parsed.data.phone ? 'WEBSITE_SETTINGS' : 'CUSTOMER_SESSION',
    });
    return Response.json(
      {
        success: true,
        optedOutAt: now.toISOString(),
        message: 'WhatsApp result alerts have been stopped immediately. No further WhatsApp messages will be sent.',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    console.error('[WhatsApp opt-out] Could not persist opt-out state.');
    return Response.json({ success: false, error: 'Could not stop WhatsApp alerts right now. Please try again.' }, { status: 500 });
  }
};

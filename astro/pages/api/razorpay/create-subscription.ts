import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getRazorpayCredentials, getRazorpaySettingValue, isRazorpayTestMode, razorpayApiRequest } from '@/lib/razorpay';
import { RAZORPAY_MEMBERSHIP_PLANS } from '@/lib/razorpay-plans';
import { prisma } from '@/lib/prisma';
import { checkRateLimit } from '@/lib/rate-limiter';
import { getServerEnv } from '@/lib/server-env';
import { recordWhatsappConsentEvent } from '@/lib/whatsapp/membership';
import { buildMembershipSessionSetCookieHeader } from '@/lib/whatsapp/membership-session';
import { encryptWhatsAppPhone, hashWhatsAppPhone, normalizeWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';

export const prerender = false;

const BodySchema = z.object({
  plan: z.enum(['new_year', 'standard', 'annual']),
  phone: z.string().min(1).max(40),
  watchlistUserId: z.string().regex(/^dev_[a-z0-9]{1,32}$/).optional(),
  email: z.string().email().max(254).optional().or(z.literal('')),
  whatsappConsent: z.literal(true),
  recurringConsent: z.literal(true),
  website: z.string().max(0).optional(),
});

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return Response.json({ error: 'Request origin was not accepted.' }, { status: 403 });
      }
    } catch {
      return Response.json({ error: 'Request origin was not accepted.' }, { status: 403 });
    }
  }

  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  if (!checkRateLimit(`razorpay_subscription_${ip}`, 5, 60_000).allowed) {
    return Response.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Enter your phone number and accept both recurring billing and WhatsApp opt-in terms.' }, { status: 400 });
  }
  if (parsed.data.website) return Response.json({ success: true });

  const phone = normalizeWhatsAppPhone(parsed.data.phone);
  if (!phone) {
    return Response.json({ error: 'Enter a valid phone number with country code, such as +91…' }, { status: 400 });
  }

  const plan = RAZORPAY_MEMBERSHIP_PLANS[parsed.data.plan];
  const planId = getRazorpaySettingValue(plan.envName);
  const { key_id } = getRazorpayCredentials();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!planId || !key_id || !dataKey) {
    return Response.json({ error: 'Recurring checkout is not configured yet. Please try again later.' }, { status: 503 });
  }

  const liveBillingEnabled = getRazorpaySettingValue('RAZORPAY_LIVE_BILLING_ENABLED') === 'true';
  if (key_id.startsWith('rzp_live_') && !liveBillingEnabled) {
    return Response.json({ error: 'Live recurring payments are not enabled for this service yet.' }, { status: 503 });
  }

  const sameModePlanIds = Array.from(
    new Set(
      (['new_year', 'standard', 'annual'] as const)
        .map((code) => getRazorpaySettingValue(RAZORPAY_MEMBERSHIP_PLANS[code].envName))
        .filter((value): value is string => Boolean(value)),
    ),
  );

  try {
    const phoneHash = await hashWhatsAppPhone(phone, dataKey);
    const existingList = await prisma.razorpayMembership.findMany({
      // Test and live plans have distinct Razorpay plan IDs; scope checks to
      // the active mode's plans so test checkout never blocks or cancels live.
      where: {
        phoneHash,
        planId: { in: sameModePlanIds.length > 0 ? sameModePlanIds : [planId] },
        status: { in: ['CREATED', 'AUTHENTICATED', 'ACTIVE', 'PENDING', 'HALTED', 'PAUSED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const blocking = existingList.find((item) => item.status !== 'CREATED');
    if (blocking) {
      return Response.json({ error: 'A membership checkout is already in progress or active for this number.' }, { status: 409 });
    }

    for (const abandoned of existingList.filter((item) => item.status === 'CREATED')) {
      if (abandoned.razorpaySubscriptionId) {
        await razorpayApiRequest(`subscriptions/${encodeURIComponent(abandoned.razorpaySubscriptionId)}/cancel`, 'POST').catch(() => undefined);
      }
      await prisma.razorpayMembership.update({
        where: { id: abandoned.id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), accessRevokedReason: 'SUPERSEDED_CHECKOUT' },
      });
    }

    const phoneEncrypted = await encryptWhatsAppPhone(phone, dataKey);
    const subscription = await razorpayApiRequest<{ id: string; status: string }>('subscriptions', 'POST', {
      plan_id: planId,
      total_count: plan.totalCount,
      customer_notify: 0,
      notes: { service: 'KeralaDraws', plan: plan.code },
    });

    let createdMembershipId: string;
    try {
      const consentedAt = new Date();
      const created = await prisma.razorpayMembership.create({
        data: {
          phoneHash,
          phoneEncrypted,
          watchlistUserId: parsed.data.watchlistUserId || null,
          planCode: plan.code,
          planId,
          razorpaySubscriptionId: subscription.id,
          status: subscription.status.toUpperCase(),
          whatsappOptedIn: true,
          consentedAt,
        },
        select: { id: true },
      });
      createdMembershipId = created.id;
      await recordWhatsappConsentEvent({
        phoneHash,
        membershipId: createdMembershipId,
        action: 'OPT_IN',
        source: 'CHECKOUT',
        occurredAt: consentedAt,
      });
    } catch (dbError) {
      await razorpayApiRequest(`subscriptions/${encodeURIComponent(subscription.id)}/cancel`, 'POST', {
        cancel_at_cycle_end: 1,
      }).catch(() => undefined);
      throw dbError;
    }

    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const sessionCookie = buildMembershipSessionSetCookieHeader(createdMembershipId, request);
    if (sessionCookie) headers.set('Set-Cookie', sessionCookie);

    return Response.json({
      subscription_id: subscription.id,
      key_id,
      billing_mode: isRazorpayTestMode() ? 'test' : 'live',
      plan: { code: plan.code, name: plan.name, amount: plan.priceRupees * 100, currency: 'INR', period: plan.period },
    }, { headers });
  } catch (error: any) {
    console.error('[Razorpay subscription create] Failed to create checkout.', {
      statusCode: error?.statusCode || null,
      message: error?.message || 'unknown error',
    });
    return Response.json({ error: 'Could not start recurring checkout. Please try again.' }, { status: 502 });
  }
};

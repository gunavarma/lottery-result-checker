import type { APIRoute } from 'astro';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAdminActorLabel, requireAdminApi } from '@/lib/admin/session';
import { getServerEnv } from '@/lib/server-env';
import { decryptWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';
import { recordAdminAudit } from '@/lib/whatsapp/admin-center';

export const prerender = false;

const RevealSchema = z.object({
  confirm: z.literal(true),
  reason: z.string().max(200).optional(),
});

export const POST: APIRoute = async ({ request, params }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  const membershipId = params.id?.trim();
  if (!membershipId) {
    return Response.json({ success: false, error: 'Subscriber ID is required.' }, { status: 400 });
  }

  const parsed = RevealSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { success: false, error: 'Explicit confirmation is required to reveal an encrypted phone number.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!dataKey) {
    return Response.json(
      { success: false, error: 'WhatsApp data encryption key is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const membership = await prisma.razorpayMembership.findUnique({
      where: { id: membershipId },
      select: { id: true, phoneEncrypted: true },
    });
    if (!membership) {
      return Response.json({ success: false, error: 'Subscriber was not found.' }, { status: 404 });
    }
    if (!membership.phoneEncrypted) {
      return Response.json({ success: false, error: 'Encrypted phone number is missing.' }, { status: 404 });
    }

    const phone = await decryptWhatsAppPhone(membership.phoneEncrypted, dataKey);
    await recordAdminAudit({
      actionType: 'REVEAL_PHONE',
      initiatedBy: getAdminActorLabel(request),
      membershipId: membership.id,
      targetScope: 'SINGLE_SUBSCRIBER',
      outcome: 'COMPLETED',
      reason: parsed.data.reason?.trim() || 'Admin support inspection',
    });

    return Response.json(
      { success: true, phone },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    console.error('[Admin reveal-phone POST] Failed to decrypt subscriber phone.');
    return Response.json(
      { success: false, error: 'Could not decrypt WhatsApp number.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

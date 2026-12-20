import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getAdminActorLabel, requireAdminApi } from '@/lib/admin/session';
import {
  executeAdminTestSend,
  executeExceptionalResend,
  executeManualSendBulk,
  executeManualSendSingle,
  getSendCenterPreFlight,
} from '@/lib/whatsapp/admin-center';

export const prerender = false;

const SendRequestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('SINGLE_SUBSCRIBER'),
    drawId: z.string().min(1).max(64),
    membershipId: z.string().min(1).max(64),
    confirm: z.literal(true),
    reason: z.string().max(240).optional(),
  }),
  z.object({
    mode: z.literal('ALL_ELIGIBLE'),
    drawId: z.string().min(1).max(64),
    confirm: z.literal(true),
    reason: z.string().max(240).optional(),
  }),
  z.object({
    mode: z.literal('EXCEPTIONAL_RESEND'),
    deliveryId: z.string().min(1).max(64),
    confirmDuplicateWarning: z.literal(true),
    confirmResend: z.literal(true),
    reason: z.string().trim().min(3).max(240),
  }),
  z.object({
    mode: z.literal('ADMIN_TEST'),
    drawId: z.string().min(1).max(64),
    confirm: z.literal(true),
  }),
]);

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const data = await getSendCenterPreFlight({
      drawId: url.searchParams.get('drawId'),
      membershipId: url.searchParams.get('membershipId'),
    });

    return Response.json(
      { success: true, ...data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-send GET] Pre-flight check failed.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not compute send pre-flight summary.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  const parsed = SendRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { success: false, error: 'Invalid send request or missing explicit confirmation.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const initiatedBy = getAdminActorLabel(request);

  try {
    const payload = parsed.data;
    if (payload.mode === 'SINGLE_SUBSCRIBER') {
      const outcome = await executeManualSendSingle({
        drawId: payload.drawId,
        membershipId: payload.membershipId,
        initiatedBy,
        reason: payload.reason,
      });
      if (!outcome.ok) {
        return Response.json(
          { success: false, error: outcome.error, existingDeliveryId: (outcome as any).existingDeliveryId },
          { status: outcome.status, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return Response.json({ success: true, ...outcome }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (payload.mode === 'ALL_ELIGIBLE') {
      const outcome = await executeManualSendBulk({
        drawId: payload.drawId,
        initiatedBy,
        reason: payload.reason,
      });
      if (!outcome.ok) {
        return Response.json(
          { success: false, error: outcome.error },
          { status: outcome.status, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return Response.json({ success: true, ...outcome }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (payload.mode === 'EXCEPTIONAL_RESEND') {
      const outcome = await executeExceptionalResend({
        deliveryId: payload.deliveryId,
        initiatedBy,
        reason: payload.reason,
      });
      if (!outcome.ok) {
        return Response.json(
          { success: false, error: outcome.error },
          { status: outcome.status, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return Response.json({ success: true, ...outcome }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const outcome = await executeAdminTestSend({
      drawId: payload.drawId,
      initiatedBy,
    });
    if (!outcome.ok) {
      return Response.json(
        { success: false, error: outcome.error },
        { status: outcome.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return Response.json({ success: true, ...outcome }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    console.error('[Admin whatsapp-send POST] Send action failed.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Send operation failed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

import type { APIRoute } from 'astro';
import { z } from 'zod';
import { prisma, serializeData } from '@/lib/prisma';
import { isAdminSession, isSameOriginRequest, requireAdminApi } from '@/lib/admin/session';
import { getServerEnv } from '@/lib/server-env';
import { evaluateMembershipEligibility } from '@/lib/whatsapp/membership';
import {
  dispatchQueuedWhatsappResultTemplates,
  safeRetryWhatsappDelivery,
  whatsappResultSenderConfigured,
} from '@/lib/whatsapp/result-template';

export const prerender = false;

const RetrySchema = z.object({
  deliveryId: z.string().min(1).max(64).optional(),
  deliveryIds: z.array(z.string().min(1).max(64)).min(1).max(50).optional(),
  dispatchNow: z.boolean().optional(),
});

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status')?.trim().toUpperCase() || null;
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '40', 10) || 40, 1), 100);
    const now = new Date();

    const [
      membershipCounts,
      deliveryCounts,
      deliveries,
      webhookEvents,
    ] = await Promise.all([
      prisma.razorpayMembership.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.whatsappResultDelivery.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.whatsappResultDelivery.findMany({
        where: statusFilter ? { status: statusFilter } : undefined,
        orderBy: [{ updatedAt: 'desc' }],
        take: limit,
        select: {
          id: true,
          status: true,
          providerStatus: true,
          providerStatusAt: true,
          providerMessageId: true,
          attemptCount: true,
          manualRetryCount: true,
          nextAttemptAt: true,
          lastAttemptAt: true,
          sentAt: true,
          deliveredAt: true,
          readAt: true,
          errorCode: true,
          errorMessage: true,
          createdAt: true,
          updatedAt: true,
          draw: {
            select: {
              id: true,
              drawNumber: true,
              drawDate: true,
              verificationLevel: true,
              sourceDocumentUrl: true,
              lottery: { select: { name: true } },
            },
          },
          membership: {
            select: {
              id: true,
              phoneHash: true,
              phoneEncrypted: true,
              planCode: true,
              status: true,
              whatsappOptedIn: true,
              consentedAt: true,
              whatsappOptedOutAt: true,
              accessRevokedReason: true,
              currentPeriodStart: true,
              currentPeriodEnd: true,
            },
          },
        },
      }),
      prisma.razorpayWebhookEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          eventId: true,
          eventType: true,
          subscriptionId: true,
          paymentId: true,
          eventCreatedAt: true,
          outcome: true,
          note: true,
          createdAt: true,
        },
      }),
    ]);

    const phoneHashes = Array.from(new Set(deliveries.map((item) => item.membership.phoneHash)));
    const whatsappSubs = phoneHashes.length > 0
      ? await prisma.whatsappSubscription.findMany({
          where: { phoneHash: { in: phoneHashes } },
          select: { phoneHash: true, status: true, consentedAt: true, optedOutAt: true },
        })
      : [];
    const subByHash = new Map(whatsappSubs.map((sub) => [sub.phoneHash, sub]));

    const formattedDeliveries = deliveries.map((item) => {
      const eligibility = evaluateMembershipEligibility(
        item.membership,
        subByHash.get(item.membership.phoneHash),
        now,
      );
      return {
        id: item.id,
        status: item.status,
        providerStatus: item.providerStatus,
        providerStatusAt: item.providerStatusAt,
        providerMessageId: item.providerMessageId,
        attemptCount: item.attemptCount,
        manualRetryCount: item.manualRetryCount,
        nextAttemptAt: item.nextAttemptAt,
        lastAttemptAt: item.lastAttemptAt,
        sentAt: item.sentAt,
        deliveredAt: item.deliveredAt,
        readAt: item.readAt,
        errorCode: item.errorCode,
        errorMessage: item.errorMessage,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        draw: {
          id: item.draw.id,
          drawNumber: item.draw.drawNumber,
          drawDate: item.draw.drawDate,
          lotteryName: item.draw.lottery.name,
          hasOfficialPdf: item.draw.verificationLevel === 'OFFICIAL' && Boolean(item.draw.sourceDocumentUrl),
        },
        membership: {
          id: item.membership.id,
          planCode: item.membership.planCode,
          status: item.membership.status,
          currentPeriodEnd: item.membership.currentPeriodEnd,
          whatsappOptedOutAt: item.membership.whatsappOptedOutAt,
          accessRevokedReason: item.membership.accessRevokedReason,
          eligibleNow: eligibility.eligible,
          ineligibleReason: eligibility.eligible ? null : eligibility.reason,
        },
        retryableSafely:
          item.status === 'FAILED' &&
          !item.providerMessageId &&
          eligibility.eligible &&
          item.draw.verificationLevel === 'OFFICIAL' &&
          Boolean(item.draw.sourceDocumentUrl),
      };
    });

    return Response.json(
      serializeData({
        success: true,
        senderConfigured: whatsappResultSenderConfigured(),
        membershipCounts: Object.fromEntries(membershipCounts.map((row) => [row.status, row._count._all])),
        deliveryCounts: Object.fromEntries(deliveryCounts.map((row) => [row.status, row._count._all])),
        deliveries: formattedDeliveries,
        webhookEvents,
      }),
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-deliveries GET] Failed to load status.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not load WhatsApp delivery status.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  if (isAdminSession(request) && !isSameOriginRequest(request)) {
    return Response.json({ success: false, error: 'Cross-site retry requests are not permitted.' }, { status: 403 });
  }

  const parsed = RetrySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ success: false, error: 'Provide deliveryId or deliveryIds to retry.' }, { status: 400 });
  }

  const ids = Array.from(
    new Set([
      ...(parsed.data.deliveryId ? [parsed.data.deliveryId] : []),
      ...(parsed.data.deliveryIds ?? []),
    ]),
  );
  if (ids.length === 0) {
    return Response.json({ success: false, error: 'At least one deliveryId is required.' }, { status: 400 });
  }

  try {
    const results: Array<{ deliveryId: string; ok: boolean; reason?: string }> = [];
    for (const deliveryId of ids) {
      const outcome = await safeRetryWhatsappDelivery(deliveryId);
      if (outcome.ok) {
        results.push({ deliveryId, ok: true });
      } else {
        results.push({ deliveryId, ok: false, reason: outcome.reason });
      }
    }

    const requeuedCount = results.filter((r) => r.ok).length;
    let dispatchSummary: Awaited<ReturnType<typeof dispatchQueuedWhatsappResultTemplates>> | null = null;
    if (parsed.data.dispatchNow && requeuedCount > 0) {
      const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
      if (whatsappResultSenderConfigured() && dataKey) {
        dispatchSummary = await dispatchQueuedWhatsappResultTemplates(dataKey);
      }
    }

    if (ids.length === 1 && !results[0].ok) {
      return Response.json(
        { success: false, error: results[0].reason, results },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return Response.json(
      {
        success: requeuedCount > 0,
        requeuedCount,
        results,
        dispatchSummary,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-deliveries POST] Safe retry failed.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not queue safe retry.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

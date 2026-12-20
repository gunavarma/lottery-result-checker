import type { APIRoute } from 'astro';
import { z } from 'zod';
import { prisma, serializeData } from '@/lib/prisma';
import {
  getAdminActorLabel,
  isAdminSessionAsync,
  isSameOriginRequest,
  requireAdminApi,
} from '@/lib/admin/session';
import { getRazorpayCredentials } from '@/lib/razorpay';
import { getServerEnv } from '@/lib/server-env';
import { evaluateMembershipEligibility, explainEligibilityReason } from '@/lib/whatsapp/membership';
import {
  getConfiguredAdminTestNumber,
  getConfiguredMonthlyQuota,
  getConfiguredPlanQuotas,
  recordAdminAudit,
} from '@/lib/whatsapp/admin-center';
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

function buildRetryReason(input: {
  status: string;
  providerMessageId: string | null;
  eligible: boolean;
  ineligibleReason: string | null;
  hasOfficialPdf: boolean;
  membershipStatus: string;
}): string {
  if (input.providerMessageId) {
    return 'Not retryable normally: Meta already accepted this message (providerMessageId recorded).';
  }
  if (input.status !== 'FAILED') {
    return `Not retryable: delivery status is ${input.status} (only FAILED deliveries without a Meta message ID can be retried).`;
  }
  if (!input.hasOfficialPdf) {
    return 'Not retryable: official published draw PDF is unavailable.';
  }
  if (!input.eligible) {
    return `Not retryable: ${explainEligibilityReason(input.ineligibleReason as any, input.membershipStatus)}`;
  }
  return 'Safe to retry: failed before Meta accepted any message, and subscriber remains eligible.';
}

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status')?.trim().toUpperCase() || null;
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '40', 10) || 40, 1), 100);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const monthLabel = new Intl.DateTimeFormat('en-IN', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(now);

    const [
      membershipCounts,
      deliveryCounts,
      deliveries,
      webhookEvents,
      webhookHealthRows,
      recentAudits,
      monthlySentCount,
      monthlyDeliveredCount,
      monthlyReadCount,
      monthlyFailedCount,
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
          triggerType: true,
          parentDeliveryId: true,
          initiatedBy: true,
          initiationReason: true,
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
      prisma.webhookHealth.findMany().catch(() => []),
      prisma.whatsappAdminActionAudit.findMany({
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          actionType: true,
          initiatedBy: true,
          drawId: true,
          membershipId: true,
          deliveryId: true,
          targetScope: true,
          eligibleCount: true,
          sentCount: true,
          skippedCount: true,
          failedCount: true,
          outcome: true,
          reason: true,
          createdAt: true,
        },
      }).catch(() => []),
      prisma.whatsappResultDelivery.count({
        where: { sentAt: { gte: monthStart } },
      }).catch(() => 0),
      prisma.whatsappResultDelivery.count({
        where: { deliveredAt: { gte: monthStart } },
      }).catch(() => 0),
      prisma.whatsappResultDelivery.count({
        where: { readAt: { gte: monthStart } },
      }).catch(() => 0),
      prisma.whatsappResultDelivery.count({
        where: { status: 'FAILED', updatedAt: { gte: monthStart } },
      }).catch(() => 0),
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
      const hasOfficialPdf = item.draw.verificationLevel === 'OFFICIAL' && Boolean(item.draw.sourceDocumentUrl);
      const retryableSafely =
        item.status === 'FAILED' &&
        !item.providerMessageId &&
        eligibility.eligible &&
        hasOfficialPdf;

      return {
        id: item.id,
        status: item.status,
        triggerType: item.triggerType,
        parentDeliveryId: item.parentDeliveryId,
        initiatedBy: item.initiatedBy,
        initiationReason: item.initiationReason,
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
          hasOfficialPdf,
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
        retryableSafely,
        canExceptionalResend: Boolean(item.providerMessageId) && eligibility.eligible && hasOfficialPdf,
        retryReason: buildRetryReason({
          status: item.status,
          providerMessageId: item.providerMessageId,
          eligible: eligibility.eligible,
          ineligibleReason: eligibility.eligible ? null : eligibility.reason,
          hasOfficialPdf,
          membershipStatus: item.membership.status,
        }),
      };
    });

    const razorpayHealth = webhookHealthRows.find((row) => row.provider === 'RAZORPAY');
    const metaHealth = webhookHealthRows.find((row) => row.provider === 'META_WHATSAPP');
    const latestAppliedRazorpayEvent = webhookEvents.find((ev) => !ev.outcome || ev.outcome.startsWith('APPLIED')) || webhookEvents[0];
    const razorpayCreds = getRazorpayCredentials();

    return Response.json(
      serializeData({
        success: true,
        senderConfigured: whatsappResultSenderConfigured(),
        health: {
          senderConfigured: whatsappResultSenderConfigured(),
          encryptionConfigured: Boolean(getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY')),
          razorpayConfigured: Boolean(razorpayCreds.key_id && razorpayCreds.key_secret),
          metaWebhookConfigured: Boolean(getServerEnv('WHATSAPP_APP_SECRET') && getServerEnv('WHATSAPP_VERIFY_TOKEN')),
          adminTestConfigured: Boolean(getConfiguredAdminTestNumber()),
          lastRazorpayWebhookAt: razorpayHealth?.lastSuccessAt || latestAppliedRazorpayEvent?.createdAt || null,
          lastRazorpayEventType: razorpayHealth?.lastEventType || latestAppliedRazorpayEvent?.eventType || null,
          lastMetaWebhookAt: metaHealth?.lastSuccessAt || null,
          lastMetaEventType: metaHealth?.lastEventType || null,
        },
        monthlyUsage: {
          monthLabel,
          sentOrAcceptedCount: monthlySentCount,
          deliveredCount: monthlyDeliveredCount,
          readCount: monthlyReadCount,
          failedCount: monthlyFailedCount,
          quota: getConfiguredMonthlyQuota(),
          planQuotas: getConfiguredPlanQuotas(),
        },
        membershipCounts: Object.fromEntries(membershipCounts.map((row) => [row.status, row._count._all])),
        deliveryCounts: Object.fromEntries(deliveryCounts.map((row) => [row.status, row._count._all])),
        deliveries: formattedDeliveries,
        webhookEvents,
        recentAudits,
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

  if ((await isAdminSessionAsync(request)) && !isSameOriginRequest(request)) {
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

  const initiatedBy = getAdminActorLabel(request);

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

    await recordAdminAudit({
      actionType: 'SAFE_RETRY',
      initiatedBy,
      deliveryId: ids.length === 1 ? ids[0] : null,
      targetScope: 'DELIVERY',
      eligibleCount: requeuedCount,
      queuedCount: requeuedCount,
      skippedCount: ids.length - requeuedCount,
      outcome: requeuedCount === ids.length ? 'COMPLETED' : requeuedCount > 0 ? 'PARTIAL' : 'REJECTED',
      reason: ids.length === 1 && !results[0].ok ? results[0].reason : 'Safe retry of non-Meta-accepted failure',
    });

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

import { prisma } from '@/lib/prisma';
import { getServerEnv } from '@/lib/server-env';
import { RAZORPAY_MEMBERSHIP_PLANS, type RazorpayMembershipPlanCode } from '@/lib/razorpay-plans';
import { decryptWhatsAppPhone, encryptWhatsAppPhone, hashWhatsAppPhone, normalizeWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';
import {
  evaluateMembershipEligibility,
  explainEligibilityReason,
  explainSkippedDeliveryReason,
  formatDeliveryStatusLabel,
  maskWhatsAppPhone,
  recordWhatsappConsentEvent,
} from '@/lib/whatsapp/membership';
import {
  buildTemplatePreviewForDraw,
  deliverDeliveryIdsNow,
  safeRetryWhatsappDelivery,
  sendApprovedDrawTemplateToNumber,
  whatsappResultSenderConfigured,
} from '@/lib/whatsapp/result-template';

export type SubscriberDirectoryFilters = {
  q?: string | null;
  status?: string | null;
  eligibility?: string | null;
  messageStatus?: string | null;
  page?: number;
  limit?: number;
};

export type SubscriberDirectoryRow = {
  id: string;
  maskedPhone: string;
  canRevealPhone: boolean;
  customerName: string | null;
  customerEmail: string | null;
  source: 'RAZORPAY' | 'MANUAL';
  razorpaySubscriptionId: string | null;
  adminNote: string | null;
  createdByAdmin: string | null;
  planCode: string;
  planName: string;
  status: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextBillingAt: string | null;
  whatsappOptedIn: boolean;
  consentedAt: string | null;
  whatsappOptedOutAt: string | null;
  consentStatusLabel: string;
  eligible: boolean;
  ineligibleReason: string | null;
  eligibilitySummary: string;
  currentPeriodStats: {
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    queued: number;
  };
  latestDelivery: {
    id: string;
    drawId: string;
    drawNumber: string;
    lotteryName: string;
    drawDate: string;
    status: string;
    providerStatus: string | null;
    label: string | null;
    sentAt: string | null;
    deliveredAt: string | null;
    readAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } | null;
};

function resolveConsentStatusLabel(membership: {
  whatsappOptedIn: boolean;
  consentedAt: Date | null;
  whatsappOptedOutAt: Date | null;
}, whatsappSub?: { status: string; optedOutAt: Date | null } | null): string {
  if (membership.whatsappOptedOutAt || whatsappSub?.status === 'INACTIVE' || whatsappSub?.optedOutAt) {
    return 'Opted out';
  }
  if (!membership.whatsappOptedIn || !membership.consentedAt) {
    return 'Consent missing';
  }
  return 'Opted in';
}

function getEffectiveMessageStatus(delivery: { status: string; providerStatus: string | null }): string {
  if (delivery.providerStatus === 'READ') return 'READ';
  if (delivery.providerStatus === 'DELIVERED') return 'DELIVERED';
  if (delivery.providerStatus === 'FAILED' || delivery.status === 'FAILED') return 'FAILED';
  return delivery.status;
}

function computeCurrentPeriodStats(
  deliveries: Array<{
    status: string;
    providerStatus: string | null;
    createdAt: Date;
    sentAt: Date | null;
  }>,
  periodStart: Date | null,
  periodEnd: Date | null,
) {
  const stats = { sent: 0, delivered: 0, read: 0, failed: 0, queued: 0 };
  for (const delivery of deliveries) {
    const ts = delivery.sentAt || delivery.createdAt;
    if (periodStart && ts < periodStart) continue;
    if (periodEnd && ts > periodEnd) continue;

    if (delivery.status === 'QUEUED' || delivery.status === 'SENDING') {
      stats.queued += 1;
      continue;
    }
    if (delivery.providerStatus === 'FAILED' || delivery.status === 'FAILED') {
      stats.failed += 1;
      continue;
    }
    if (delivery.status === 'SENT' || delivery.providerStatus) {
      stats.sent += 1;
      if (delivery.providerStatus === 'DELIVERED' || delivery.providerStatus === 'READ') {
        stats.delivered += 1;
      }
      if (delivery.providerStatus === 'READ') {
        stats.read += 1;
      }
    }
  }
  return stats;
}

export function getConfiguredMonthlyQuota(): number | null {
  const raw = getServerEnv('WHATSAPP_MONTHLY_MESSAGE_QUOTA');
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function getConfiguredPlanQuotas(): Record<string, number> | null {
  const raw = getServerEnv('WHATSAPP_PLAN_MONTHLY_QUOTAS');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
        clean[key] = value;
      }
    }
    return Object.keys(clean).length > 0 ? clean : null;
  } catch {
    return null;
  }
}

export function getConfiguredAdminTestNumber(): string | null {
  const raw = getServerEnv('ADMIN_WHATSAPP_TEST_NUMBER');
  return raw ? normalizeWhatsAppPhone(raw) : null;
}

export async function querySubscriberDirectory(filters: SubscriberDirectoryFilters = {}) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  const q = filters.q?.trim() || '';
  const statusFilter = filters.status?.trim().toUpperCase() || '';
  const eligibilityFilter = filters.eligibility?.trim().toUpperCase() || 'ALL';
  const messageStatusFilter = filters.messageStatus?.trim().toUpperCase() || 'ALL';
  const limit = Math.min(Math.max(Number(filters.limit) || 25, 1), 100);
  const page = Math.max(Number(filters.page) || 1, 1);

  const where: Record<string, unknown> = {};
  if (statusFilter && statusFilter !== 'ALL') {
    where.status = statusFilter;
  }

  const memberships = await prisma.razorpayMembership.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }],
    select: {
      id: true,
      phoneHash: true,
      phoneEncrypted: true,
      customerName: true,
      customerEmail: true,
      source: true,
      razorpaySubscriptionId: true,
      adminNote: true,
      createdByAdmin: true,
      planCode: true,
      status: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      nextBillingAt: true,
      whatsappOptedIn: true,
      consentedAt: true,
      whatsappOptedOutAt: true,
      accessRevokedReason: true,
      resultDeliveries: {
        orderBy: [{ createdAt: 'desc' }],
        select: {
          id: true,
          drawId: true,
          status: true,
          providerStatus: true,
          sentAt: true,
          deliveredAt: true,
          readAt: true,
          createdAt: true,
          errorCode: true,
          errorMessage: true,
          draw: {
            select: {
              drawNumber: true,
              drawDate: true,
              lottery: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const phoneHashes = Array.from(new Set(memberships.map((m) => m.phoneHash)));
  const whatsappSubs = phoneHashes.length > 0
    ? await prisma.whatsappSubscription.findMany({
        where: { phoneHash: { in: phoneHashes } },
        select: { phoneHash: true, status: true, consentedAt: true, optedOutAt: true },
      })
    : [];
  const subByHash = new Map(whatsappSubs.map((sub) => [sub.phoneHash, sub]));

  let exactQueryPhoneHash: string | null = null;
  if (q && dataKey) {
    const normalizedPhone = normalizeWhatsAppPhone(q);
    if (normalizedPhone) {
      exactQueryPhoneHash = await hashWhatsAppPhone(normalizedPhone, dataKey).catch(() => null);
    }
  }
  const qLower = q.toLowerCase();
  const qDigits = q.replace(/\D/g, '');

  const rows: SubscriberDirectoryRow[] = [];

  for (const membership of memberships) {
    const whatsappSub = subByHash.get(membership.phoneHash) || null;
    const eligibility = evaluateMembershipEligibility(membership, whatsappSub, now);
    if (eligibilityFilter === 'ELIGIBLE' && !eligibility.eligible) continue;
    if (eligibilityFilter === 'INELIGIBLE' && eligibility.eligible) continue;

    const latestDeliveryRaw = membership.resultDeliveries[0] ?? null;
    const effectiveLatestStatus = latestDeliveryRaw ? getEffectiveMessageStatus(latestDeliveryRaw) : 'NONE';
    if (messageStatusFilter && messageStatusFilter !== 'ALL') {
      if (effectiveLatestStatus !== messageStatusFilter) continue;
    }

    let decryptedPhone: string | null = null;
    if (dataKey && membership.phoneEncrypted) {
      decryptedPhone = await decryptWhatsAppPhone(membership.phoneEncrypted, dataKey).catch(() => null);
    }

    if (q) {
      const subIdMatch = Boolean(membership.razorpaySubscriptionId?.toLowerCase().includes(qLower));
      const manualMatch = membership.source === 'MANUAL' && 'manual'.includes(qLower);
      const nameMatch = Boolean(membership.customerName?.toLowerCase().includes(qLower));
      const emailMatch = Boolean(membership.customerEmail?.toLowerCase().includes(qLower));
      const exactPhoneMatch = Boolean(exactQueryPhoneHash && membership.phoneHash === exactQueryPhoneHash);
      const partialPhoneMatch = Boolean(
        qDigits.length >= 2 &&
        decryptedPhone &&
        decryptedPhone.replace(/\D/g, '').includes(qDigits),
      );
      if (!subIdMatch && !manualMatch && !nameMatch && !emailMatch && !exactPhoneMatch && !partialPhoneMatch) {
        continue;
      }
    }

    const planMeta = RAZORPAY_MEMBERSHIP_PLANS[membership.planCode as RazorpayMembershipPlanCode];
    const currentPeriodStats = computeCurrentPeriodStats(
      membership.resultDeliveries,
      membership.currentPeriodStart,
      membership.currentPeriodEnd,
    );

    rows.push({
      id: membership.id,
      maskedPhone: maskWhatsAppPhone(decryptedPhone),
      canRevealPhone: Boolean(dataKey && membership.phoneEncrypted),
      customerName: membership.customerName || null,
      customerEmail: membership.customerEmail || null,
      source: membership.source === 'MANUAL' ? 'MANUAL' : 'RAZORPAY',
      razorpaySubscriptionId: membership.razorpaySubscriptionId || null,
      adminNote: membership.adminNote || null,
      createdByAdmin: membership.createdByAdmin || null,
      planCode: membership.planCode,
      planName: membership.source === 'MANUAL' ? 'Manual' : (planMeta?.name || membership.planCode),
      status: membership.status,
      currentPeriodStart: membership.currentPeriodStart ? membership.currentPeriodStart.toISOString() : null,
      currentPeriodEnd: membership.currentPeriodEnd ? membership.currentPeriodEnd.toISOString() : null,
      nextBillingAt:
        membership.status === 'ACTIVE' && membership.nextBillingAt && membership.nextBillingAt > now
          ? membership.nextBillingAt.toISOString()
          : null,
      whatsappOptedIn: membership.whatsappOptedIn,
      consentedAt: membership.consentedAt ? membership.consentedAt.toISOString() : null,
      whatsappOptedOutAt: (membership.whatsappOptedOutAt || whatsappSub?.optedOutAt)?.toISOString() || null,
      consentStatusLabel: resolveConsentStatusLabel(membership, whatsappSub),
      eligible: eligibility.eligible,
      ineligibleReason: eligibility.eligible ? null : eligibility.reason,
      eligibilitySummary: explainEligibilityReason(
        eligibility.eligible ? null : eligibility.reason,
        membership.status,
      ),
      currentPeriodStats,
      latestDelivery: latestDeliveryRaw
        ? {
            id: latestDeliveryRaw.id,
            drawId: latestDeliveryRaw.drawId,
            drawNumber: latestDeliveryRaw.draw.drawNumber,
            lotteryName: latestDeliveryRaw.draw.lottery.name,
            drawDate: latestDeliveryRaw.draw.drawDate.toISOString(),
            status: latestDeliveryRaw.status,
            providerStatus: latestDeliveryRaw.providerStatus,
            label: formatDeliveryStatusLabel(latestDeliveryRaw),
            sentAt: latestDeliveryRaw.sentAt ? latestDeliveryRaw.sentAt.toISOString() : null,
            deliveredAt: latestDeliveryRaw.deliveredAt ? latestDeliveryRaw.deliveredAt.toISOString() : null,
            readAt: latestDeliveryRaw.readAt ? latestDeliveryRaw.readAt.toISOString() : null,
            errorCode: latestDeliveryRaw.errorCode,
            errorMessage: latestDeliveryRaw.errorMessage,
          }
        : null,
    });
  }

  const total = rows.length;
  const start = (page - 1) * limit;
  const paged = rows.slice(start, start + limit);

  return {
    total,
    page,
    limit,
    subscribers: paged,
  };
}

export async function getSubscriberDetail(membershipId: string) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  const membership = await prisma.razorpayMembership.findUnique({
    where: { id: membershipId },
    select: {
      id: true,
      phoneHash: true,
      phoneEncrypted: true,
      customerName: true,
      customerEmail: true,
      razorpayCustomerId: true,
      watchlistUserId: true,
      planCode: true,
      planId: true,
      source: true,
      razorpaySubscriptionId: true,
      adminNote: true,
      createdByAdmin: true,
      status: true,
      latestPaymentId: true,
      lastPaymentStatus: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      nextBillingAt: true,
      whatsappOptedIn: true,
      consentedAt: true,
      whatsappOptedOutAt: true,
      lastWebhookAt: true,
      lastEventAt: true,
      lastEventType: true,
      cancelledAt: true,
      pausedAt: true,
      haltedAt: true,
      expiredAt: true,
      refundedAt: true,
      disputedAt: true,
      accessRevokedReason: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!membership) return null;

  const [whatsappSub, payments, webhookEvents, consentEvents, deliveries, audits] = await Promise.all([
    prisma.whatsappSubscription.findUnique({
      where: { phoneHash: membership.phoneHash },
      select: { status: true, consentSource: true, consentedAt: true, optedOutAt: true },
    }),
    prisma.razorpayMembershipPayment.findMany({
      where: { membershipId: membership.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        razorpayPaymentId: true,
        status: true,
        amountPaise: true,
        refundStatus: true,
        disputeStatus: true,
        paidAt: true,
        refundedAt: true,
        disputedAt: true,
        createdAt: true,
      },
    }),
    membership.razorpaySubscriptionId
      ? prisma.razorpayWebhookEvent.findMany({
          where: { subscriptionId: membership.razorpaySubscriptionId },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            eventId: true,
            eventType: true,
            paymentId: true,
            eventCreatedAt: true,
            outcome: true,
            note: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.whatsappConsentEvent.findMany({
      where: { phoneHash: membership.phoneHash },
      orderBy: { occurredAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        source: true,
        occurredAt: true,
        membershipId: true,
      },
    }),
    prisma.whatsappResultDelivery.findMany({
      where: { membershipId: membership.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        drawId: true,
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
        lastAttemptAt: true,
        nextAttemptAt: true,
        sentAt: true,
        deliveredAt: true,
        readAt: true,
        errorCode: true,
        errorMessage: true,
        createdAt: true,
        draw: {
          select: {
            drawNumber: true,
            drawDate: true,
            verificationLevel: true,
            sourceDocumentUrl: true,
            lottery: { select: { name: true } },
          },
        },
      },
    }),
    prisma.whatsappAdminActionAudit.findMany({
      where: { membershipId: membership.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        actionType: true,
        initiatedBy: true,
        drawId: true,
        deliveryId: true,
        outcome: true,
        reason: true,
        createdAt: true,
      },
    }),
  ]);

  let decryptedPhone: string | null = null;
  if (dataKey && membership.phoneEncrypted) {
    decryptedPhone = await decryptWhatsAppPhone(membership.phoneEncrypted, dataKey).catch(() => null);
  }

  const eligibility = evaluateMembershipEligibility(membership, whatsappSub, now);
  const planMeta = RAZORPAY_MEMBERSHIP_PLANS[membership.planCode as RazorpayMembershipPlanCode];

  type TimelineItem = {
    id: string;
    category: 'SUBSCRIPTION' | 'WEBHOOK' | 'PAYMENT' | 'CONSENT' | 'DELIVERY' | 'ADMIN';
    title: string;
    detail: string;
    status: string;
    timestamp: string;
  };

  const isManual = membership.source === 'MANUAL';
  const timeline: TimelineItem[] = [
    {
      id: `created_${membership.id}`,
      category: 'SUBSCRIPTION',
      title: isManual ? 'Manually added by admin' : 'Subscription checkout created',
      detail: isManual
        ? `Manual subscription${membership.createdByAdmin ? ` · Added by ${membership.createdByAdmin}` : ''}${membership.adminNote ? ` · Note: ${membership.adminNote}` : ''}`
        : `Plan ${planMeta?.name || membership.planCode} (${membership.razorpaySubscriptionId || 'No Razorpay ID'})`,
      status: isManual ? 'MANUAL' : 'CREATED',
      timestamp: membership.createdAt.toISOString(),
    },
  ];

  for (const ev of webhookEvents) {
    timeline.push({
      id: `wh_${ev.id}`,
      category: 'WEBHOOK',
      title: `Razorpay event: ${ev.eventType}`,
      detail: ev.note || `Outcome: ${ev.outcome || 'APPLIED'}${ev.paymentId ? ` · Payment ${ev.paymentId}` : ''}`,
      status: ev.outcome || 'APPLIED',
      timestamp: (ev.eventCreatedAt || ev.createdAt).toISOString(),
    });
  }

  for (const pay of payments) {
    timeline.push({
      id: `pay_${pay.id}`,
      category: 'PAYMENT',
      title: `Payment ${pay.razorpayPaymentId}`,
      detail: `Status: ${pay.status}${pay.amountPaise ? ` · ₹${(pay.amountPaise / 100).toFixed(2)}` : ''}${pay.refundStatus ? ` · Refund: ${pay.refundStatus}` : ''}${pay.disputeStatus ? ` · Dispute: ${pay.disputeStatus}` : ''}`,
      status: pay.status,
      timestamp: (pay.refundedAt || pay.disputedAt || pay.paidAt || pay.createdAt).toISOString(),
    });
  }

  if (consentEvents.length > 0) {
    for (const ce of consentEvents) {
      timeline.push({
        id: `ce_${ce.id}`,
        category: 'CONSENT',
        title:
          ce.action === 'OPT_IN'
            ? 'WhatsApp opt-in recorded'
            : ce.action === 'DELETE_DATA'
              ? 'WhatsApp delete-data command processed'
              : 'WhatsApp opt-out recorded',
        detail: `Source: ${ce.source}`,
        status: ce.action,
        timestamp: ce.occurredAt.toISOString(),
      });
    }
  } else {
    if (membership.consentedAt) {
      timeline.push({
        id: `consent_in_${membership.id}`,
        category: 'CONSENT',
        title: 'WhatsApp opt-in recorded',
        detail: 'Source: CHECKOUT',
        status: 'OPT_IN',
        timestamp: membership.consentedAt.toISOString(),
      });
    }
    if (membership.whatsappOptedOutAt) {
      timeline.push({
        id: `consent_out_${membership.id}`,
        category: 'CONSENT',
        title: 'WhatsApp opt-out recorded',
        detail: 'Notifications stopped',
        status: 'OPT_OUT',
        timestamp: membership.whatsappOptedOutAt.toISOString(),
      });
    }
  }

  for (const del of deliveries) {
    const skipExplanation =
      del.status === 'SKIPPED' ? explainSkippedDeliveryReason(del.errorCode, del.errorMessage) : null;
    const statusLabel = formatDeliveryStatusLabel(del) || del.status;
    timeline.push({
      id: `del_${del.id}`,
      category: 'DELIVERY',
      title: `${del.draw.lottery.name} ${del.draw.drawNumber} (${del.triggerType})`,
      detail: skipExplanation || `${statusLabel} · Attempts: ${del.attemptCount}${del.providerMessageId ? ` · Meta ID: ${del.providerMessageId}` : ''}${del.errorCode ? ` · Error: ${del.errorCode}` : ''}`,
      status: del.providerStatus || del.status,
      timestamp: (del.readAt || del.deliveredAt || del.sentAt || del.lastAttemptAt || del.createdAt).toISOString(),
    });
  }

  for (const audit of audits) {
    timeline.push({
      id: `audit_${audit.id}`,
      category: 'ADMIN',
      title: `Admin action: ${audit.actionType}`,
      detail: `By ${audit.initiatedBy} · Outcome: ${audit.outcome}${audit.reason ? ` · Reason: ${audit.reason}` : ''}`,
      status: audit.outcome,
      timestamp: audit.createdAt.toISOString(),
    });
  }

  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const formattedDeliveries = deliveries.map((del) => ({
    id: del.id,
    drawId: del.drawId,
    drawNumber: del.draw.drawNumber,
    drawDate: del.draw.drawDate.toISOString(),
    lotteryName: del.draw.lottery.name,
    drawOfficial: del.draw.verificationLevel === 'OFFICIAL',
    hasOfficialPdf: Boolean(del.draw.sourceDocumentUrl),
    status: del.status,
    triggerType: del.triggerType,
    parentDeliveryId: del.parentDeliveryId,
    initiatedBy: del.initiatedBy,
    initiationReason: del.initiationReason,
    providerStatus: del.providerStatus,
    providerStatusAt: del.providerStatusAt ? del.providerStatusAt.toISOString() : null,
    providerMessageId: del.providerMessageId,
    statusLabel: formatDeliveryStatusLabel(del),
    skipExplanation:
      del.status === 'SKIPPED' ? explainSkippedDeliveryReason(del.errorCode, del.errorMessage) : null,
    attemptCount: del.attemptCount,
    manualRetryCount: del.manualRetryCount,
    lastAttemptAt: del.lastAttemptAt ? del.lastAttemptAt.toISOString() : null,
    nextAttemptAt: del.nextAttemptAt.toISOString(),
    sentAt: del.sentAt ? del.sentAt.toISOString() : null,
    deliveredAt: del.deliveredAt ? del.deliveredAt.toISOString() : null,
    readAt: del.readAt ? del.readAt.toISOString() : null,
    errorCode: del.errorCode,
    errorMessage: del.errorMessage,
    createdAt: del.createdAt.toISOString(),
    retryableSafely:
      del.status === 'FAILED' &&
      !del.providerMessageId &&
      eligibility.eligible &&
      del.draw.verificationLevel === 'OFFICIAL' &&
      Boolean(del.draw.sourceDocumentUrl),
    canExceptionalResend:
      Boolean(del.providerMessageId) &&
      eligibility.eligible &&
      del.draw.verificationLevel === 'OFFICIAL' &&
      Boolean(del.draw.sourceDocumentUrl),
  }));

  return {
    subscriber: {
      id: membership.id,
      maskedPhone: maskWhatsAppPhone(decryptedPhone),
      canRevealPhone: Boolean(dataKey && membership.phoneEncrypted),
      customerName: membership.customerName || null,
      customerEmail: membership.customerEmail || null,
      razorpayCustomerId: membership.razorpayCustomerId || null,
      source: isManual ? 'MANUAL' : 'RAZORPAY',
      razorpaySubscriptionId: membership.razorpaySubscriptionId || null,
      adminNote: membership.adminNote || null,
      createdByAdmin: membership.createdByAdmin || null,
      planCode: membership.planCode,
      planName: isManual ? 'Manual' : (planMeta?.name || membership.planCode),
      status: membership.status,
      latestPaymentId: membership.latestPaymentId,
      lastPaymentStatus: membership.lastPaymentStatus,
      currentPeriodStart: membership.currentPeriodStart ? membership.currentPeriodStart.toISOString() : null,
      currentPeriodEnd: membership.currentPeriodEnd ? membership.currentPeriodEnd.toISOString() : null,
      nextBillingAt:
        membership.status === 'ACTIVE' && membership.nextBillingAt && membership.nextBillingAt > now
          ? membership.nextBillingAt.toISOString()
          : null,
      whatsappOptedIn: membership.whatsappOptedIn,
      consentedAt: membership.consentedAt ? membership.consentedAt.toISOString() : null,
      whatsappOptedOutAt: (membership.whatsappOptedOutAt || whatsappSub?.optedOutAt)?.toISOString() || null,
      consentStatusLabel: resolveConsentStatusLabel(membership, whatsappSub),
      accessRevokedReason: membership.accessRevokedReason,
      eligible: eligibility.eligible,
      ineligibleReason: eligibility.eligible ? null : eligibility.reason,
      eligibilitySummary: explainEligibilityReason(
        eligibility.eligible ? null : eligibility.reason,
        membership.status,
      ),
      currentPeriodStats: computeCurrentPeriodStats(
        deliveries,
        membership.currentPeriodStart,
        membership.currentPeriodEnd,
      ),
      createdAt: membership.createdAt.toISOString(),
      lastWebhookAt: membership.lastWebhookAt ? membership.lastWebhookAt.toISOString() : null,
      lastEventType: membership.lastEventType,
    },
    deliveries: formattedDeliveries,
    payments: payments.map((p) => ({
      ...p,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      refundedAt: p.refundedAt ? p.refundedAt.toISOString() : null,
      disputedAt: p.disputedAt ? p.disputedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    timeline,
  };
}

export async function getSendCenterPreFlight(input: {
  drawId?: string | null;
  membershipId?: string | null;
}) {
  const now = new Date();
  const draws = await prisma.draw.findMany({
    where: {
      status: 'PUBLISHED',
      verificationLevel: 'OFFICIAL',
    },
    orderBy: [{ drawDate: 'desc' }],
    take: 30,
    select: {
      id: true,
      drawNumber: true,
      drawDate: true,
      sourceDocumentUrl: true,
      lottery: { select: { name: true } },
    },
  });

  const formattedDraws = draws.map((d) => {
    let hasHttpsPdf = false;
    if (d.sourceDocumentUrl) {
      try {
        hasHttpsPdf = new URL(d.sourceDocumentUrl).protocol === 'https:';
      } catch {
        hasHttpsPdf = false;
      }
    }
    return {
      id: d.id,
      drawNumber: d.drawNumber,
      drawDate: d.drawDate.toISOString(),
      lotteryName: d.lottery.name,
      hasHttpsPdf,
      sourceDocumentUrl: hasHttpsPdf ? d.sourceDocumentUrl : null,
    };
  });

  const selectedDraw = input.drawId
    ? formattedDraws.find((d) => d.id === input.drawId) || null
    : formattedDraws.find((d) => d.hasHttpsPdf) || null;

  let preview = null;
  let preflight = null;

  if (selectedDraw) {
    if (selectedDraw.hasHttpsPdf && selectedDraw.sourceDocumentUrl) {
      preview = buildTemplatePreviewForDraw({
        drawNumber: selectedDraw.drawNumber,
        drawDate: new Date(selectedDraw.drawDate),
        lotteryName: selectedDraw.lotteryName,
        sourceDocumentUrl: selectedDraw.sourceDocumentUrl,
      });
    }

    const targetMemberships = await prisma.razorpayMembership.findMany({
      where: input.membershipId ? { id: input.membershipId } : undefined,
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
    });

    const hashes = Array.from(new Set(targetMemberships.map((m) => m.phoneHash)));
    const [subs, existingDeliveries] = await Promise.all([
      hashes.length > 0
        ? prisma.whatsappSubscription.findMany({
            where: { phoneHash: { in: hashes } },
            select: { phoneHash: true, status: true, consentedAt: true, optedOutAt: true },
          })
        : Promise.resolve([]),
      prisma.whatsappResultDelivery.findMany({
        where: {
          drawId: selectedDraw.id,
          parentDeliveryId: null,
          ...(input.membershipId ? { membershipId: input.membershipId } : {}),
        },
        select: {
          id: true,
          membershipId: true,
          status: true,
          providerMessageId: true,
        },
      }),
    ]);

    const subByHash = new Map(subs.map((s) => [s.phoneHash, s]));
    const deliveryByMembership = new Map(existingDeliveries.map((d) => [d.membershipId, d]));

    let eligibleToSendCount = 0;
    let safeRetryCount = 0;
    let alreadyAcceptedOrQueuedCount = 0;
    let skippedCount = 0;
    const skipReasons = new Map<string, number>();

    const addSkip = (label: string) => {
      skippedCount += 1;
      skipReasons.set(label, (skipReasons.get(label) || 0) + 1);
    };

    for (const mem of targetMemberships) {
      if (!selectedDraw.hasHttpsPdf) {
        addSkip('Official HTTPS PDF missing');
        continue;
      }

      const eligibility = evaluateMembershipEligibility(mem, subByHash.get(mem.phoneHash), now);
      if (!eligibility.eligible) {
        addSkip(explainEligibilityReason(eligibility.reason, mem.status));
        continue;
      }

      const existing = deliveryByMembership.get(mem.id);
      if (existing) {
        if (existing.providerMessageId || existing.status === 'SENT' || existing.status === 'SENDING' || existing.status === 'QUEUED') {
          alreadyAcceptedOrQueuedCount += 1;
          addSkip(
            existing.providerMessageId
              ? 'Already accepted by Meta for this draw'
              : `Already ${existing.status.toLowerCase()} for this draw`,
          );
          continue;
        }
        if (existing.status === 'FAILED') {
          safeRetryCount += 1;
          eligibleToSendCount += 1;
          continue;
        }
      }

      eligibleToSendCount += 1;
    }

    preflight = {
      drawId: selectedDraw.id,
      drawNumber: selectedDraw.drawNumber,
      hasHttpsPdf: selectedDraw.hasHttpsPdf,
      totalEvaluated: targetMemberships.length,
      eligibleToSendCount,
      safeRetryCount,
      alreadyAcceptedOrQueuedCount,
      skippedCount,
      skipSummary: Array.from(skipReasons.entries()).map(([reason, count]) => ({ reason, count })),
      singleExistingDelivery:
        input.membershipId && existingDeliveries[0] ? existingDeliveries[0] : null,
    };
  }

  return {
    senderConfigured: whatsappResultSenderConfigured(),
    adminTestConfigured: Boolean(getConfiguredAdminTestNumber()),
    draws: formattedDraws,
    selectedDraw,
    preview,
    preflight,
  };
}

export async function executeManualSendSingle(input: {
  drawId: string;
  membershipId: string;
  initiatedBy: string;
  reason?: string;
}) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!whatsappResultSenderConfigured() || !dataKey) {
    return { ok: false as const, status: 503, error: 'WhatsApp sender or encryption credentials are not configured.' };
  }

  const draw = await prisma.draw.findUnique({
    where: { id: input.drawId },
    select: { id: true, status: true, verificationLevel: true, sourceDocumentUrl: true, drawNumber: true },
  });
  if (!draw || draw.status !== 'PUBLISHED' || draw.verificationLevel !== 'OFFICIAL' || !draw.sourceDocumentUrl) {
    return { ok: false as const, status: 400, error: 'Only official published draws with an official PDF can be sent.' };
  }
  try {
    if (new URL(draw.sourceDocumentUrl).protocol !== 'https:') {
      return { ok: false as const, status: 400, error: 'Official PDF link must use HTTPS.' };
    }
  } catch {
    return { ok: false as const, status: 400, error: 'Official PDF link is invalid.' };
  }

  const membership = await prisma.razorpayMembership.findUnique({
    where: { id: input.membershipId },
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
  });
  if (!membership) {
    return { ok: false as const, status: 404, error: 'Subscriber not found.' };
  }

  const whatsappSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: membership.phoneHash },
    select: { status: true, consentedAt: true, optedOutAt: true },
  });
  const eligibility = evaluateMembershipEligibility(membership, whatsappSub, now);
  if (!eligibility.eligible) {
    const reasonText = explainEligibilityReason(eligibility.reason, membership.status);
    await recordAdminAudit({
      actionType: 'MANUAL_SEND_SINGLE',
      initiatedBy: input.initiatedBy,
      drawId: draw.id,
      membershipId: membership.id,
      targetScope: 'SINGLE_SUBSCRIBER',
      skippedCount: 1,
      outcome: 'REJECTED',
      reason: input.reason || reasonText,
    });
    return { ok: false as const, status: 409, error: reasonText };
  }

  const existing = await prisma.whatsappResultDelivery.findFirst({
    where: { drawId: draw.id, membershipId: membership.id, parentDeliveryId: null },
    select: { id: true, status: true, providerMessageId: true },
  });

  let targetDeliveryId: string;
  if (existing) {
    if (existing.providerMessageId || existing.status === 'SENT' || existing.status === 'SENDING' || existing.status === 'QUEUED') {
      await recordAdminAudit({
        actionType: 'MANUAL_SEND_SINGLE',
        initiatedBy: input.initiatedBy,
        drawId: draw.id,
        membershipId: membership.id,
        deliveryId: existing.id,
        targetScope: 'SINGLE_SUBSCRIBER',
        skippedCount: 1,
        outcome: 'REJECTED',
        reason: 'Duplicate prevented: message already accepted or queued for this draw.',
      });
      return {
        ok: false as const,
        status: 409,
        error: existing.providerMessageId
          ? 'Meta already accepted a message for this subscriber and draw. Normal duplicate send is blocked; use Exceptional Resend only if strictly necessary.'
          : `Delivery is already ${existing.status}.`,
        existingDeliveryId: existing.id,
      };
    }

    if (existing.status === 'FAILED') {
      const retryOutcome = await safeRetryWhatsappDelivery(existing.id, now);
      if (!retryOutcome.ok) {
        return { ok: false as const, status: retryOutcome.status, error: retryOutcome.reason };
      }
      targetDeliveryId = existing.id;
    } else {
      // Previously SKIPPED (e.g. membership was pending at draw publish time and later became active).
      await prisma.whatsappResultDelivery.update({
        where: { id: existing.id },
        data: {
          status: 'QUEUED',
          triggerType: 'MANUAL',
          initiatedBy: input.initiatedBy,
          initiationReason: input.reason || 'Manual send after eligibility restored',
          attemptCount: 0,
          nextAttemptAt: now,
          claimedAt: null,
          errorCode: null,
          errorMessage: null,
        },
      });
      targetDeliveryId = existing.id;
    }
  } else {
    const created = await prisma.whatsappResultDelivery.create({
      data: {
        drawId: draw.id,
        membershipId: membership.id,
        status: 'QUEUED',
        triggerType: 'MANUAL',
        initiatedBy: input.initiatedBy,
        initiationReason: input.reason || 'Manual single subscriber send',
        nextAttemptAt: now,
      },
      select: { id: true },
    });
    targetDeliveryId = created.id;
  }

  const dispatchResult = await deliverDeliveryIdsNow([targetDeliveryId], dataKey);
  const updatedDelivery = await prisma.whatsappResultDelivery.findUnique({
    where: { id: targetDeliveryId },
    select: {
      status: true,
      providerStatus: true,
      providerMessageId: true,
      errorCode: true,
      errorMessage: true,
    },
  }).catch(() => null);

  const deliveryOutcome = (() => {
    if (updatedDelivery?.providerStatus === 'READ') return 'READ';
    if (updatedDelivery?.providerStatus === 'DELIVERED') return 'DELIVERED';
    if (updatedDelivery?.providerMessageId || updatedDelivery?.providerStatus === 'ACCEPTED') return 'ACCEPTED';
    if (updatedDelivery?.status === 'SENT') return 'ACCEPTED';
    if (updatedDelivery?.status === 'FAILED') return 'FAILED';
    if (updatedDelivery?.status === 'SKIPPED') return 'SKIPPED';
    if (dispatchResult.sent > 0) return 'ACCEPTED';
    if (dispatchResult.failed > 0) return 'FAILED';
    if (dispatchResult.skipped > 0) return 'SKIPPED';
    return 'QUEUED';
  })();

  await recordAdminAudit({
    actionType: 'MANUAL_SEND_SINGLE',
    initiatedBy: input.initiatedBy,
    drawId: draw.id,
    membershipId: membership.id,
    deliveryId: targetDeliveryId,
    targetScope: 'SINGLE_SUBSCRIBER',
    eligibleCount: 1,
    queuedCount: 1,
    sentCount: dispatchResult.sent,
    skippedCount: dispatchResult.skipped,
    failedCount: dispatchResult.failed,
    outcome: dispatchResult.sent > 0 ? 'COMPLETED' : dispatchResult.failed > 0 ? 'FAILED' : 'PARTIAL',
    reason: input.reason || 'Manual send',
  });

  return {
    ok: true as const,
    deliveryId: targetDeliveryId,
    deliveryStatus: deliveryOutcome,
    providerMessageId: updatedDelivery?.providerMessageId || null,
    errorMessage: updatedDelivery?.errorMessage || null,
    dispatchResult,
  };
}

export async function executeManualSendBulk(input: {
  drawId: string;
  initiatedBy: string;
  reason?: string;
}) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!whatsappResultSenderConfigured() || !dataKey) {
    return { ok: false as const, status: 503, error: 'WhatsApp sender or encryption credentials are not configured.' };
  }

  const draw = await prisma.draw.findUnique({
    where: { id: input.drawId },
    select: { id: true, status: true, verificationLevel: true, sourceDocumentUrl: true, drawNumber: true },
  });
  if (!draw || draw.status !== 'PUBLISHED' || draw.verificationLevel !== 'OFFICIAL' || !draw.sourceDocumentUrl) {
    return { ok: false as const, status: 400, error: 'Only official published draws with an official PDF can be sent.' };
  }
  try {
    if (new URL(draw.sourceDocumentUrl).protocol !== 'https:') {
      return { ok: false as const, status: 400, error: 'Official PDF link must use HTTPS.' };
    }
  } catch {
    return { ok: false as const, status: 400, error: 'Official PDF link is invalid.' };
  }

  const memberships = await prisma.razorpayMembership.findMany({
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
  });

  const hashes = Array.from(new Set(memberships.map((m) => m.phoneHash)));
  const [subs, existingDeliveries] = await Promise.all([
    hashes.length > 0
      ? prisma.whatsappSubscription.findMany({
          where: { phoneHash: { in: hashes } },
          select: { phoneHash: true, status: true, consentedAt: true, optedOutAt: true },
        })
      : Promise.resolve([]),
    prisma.whatsappResultDelivery.findMany({
      where: { drawId: draw.id, parentDeliveryId: null },
      select: { id: true, membershipId: true, status: true, providerMessageId: true },
    }),
  ]);

  const subByHash = new Map(subs.map((s) => [s.phoneHash, s]));
  const existingByMember = new Map(existingDeliveries.map((d) => [d.membershipId, d]));

  const deliveryIdsToSend: string[] = [];
  const skipReasons = new Map<string, number>();
  let skippedCount = 0;

  for (const mem of memberships) {
    const eligibility = evaluateMembershipEligibility(mem, subByHash.get(mem.phoneHash), now);
    if (!eligibility.eligible) {
      skippedCount += 1;
      const reason = explainEligibilityReason(eligibility.reason, mem.status);
      skipReasons.set(reason, (skipReasons.get(reason) || 0) + 1);
      continue;
    }

    const existing = existingByMember.get(mem.id);
    if (existing) {
      if (existing.providerMessageId || existing.status === 'SENT' || existing.status === 'SENDING' || existing.status === 'QUEUED') {
        skippedCount += 1;
        const label = existing.providerMessageId
          ? 'Already accepted by Meta for this draw'
          : `Already ${existing.status.toLowerCase()} for this draw`;
        skipReasons.set(label, (skipReasons.get(label) || 0) + 1);
        continue;
      }
      if (existing.status === 'FAILED') {
        const retried = await safeRetryWhatsappDelivery(existing.id, now);
        if (retried.ok) deliveryIdsToSend.push(existing.id);
        continue;
      }
      await prisma.whatsappResultDelivery.update({
        where: { id: existing.id },
        data: {
          status: 'QUEUED',
          triggerType: 'MANUAL',
          initiatedBy: input.initiatedBy,
          initiationReason: input.reason || 'Bulk manual send',
          attemptCount: 0,
          nextAttemptAt: now,
          claimedAt: null,
          errorCode: null,
          errorMessage: null,
        },
      });
      deliveryIdsToSend.push(existing.id);
      continue;
    }

    const created = await prisma.whatsappResultDelivery.create({
      data: {
        drawId: draw.id,
        membershipId: mem.id,
        status: 'QUEUED',
        triggerType: 'MANUAL',
        initiatedBy: input.initiatedBy,
        initiationReason: input.reason || 'Bulk manual send',
        nextAttemptAt: now,
      },
      select: { id: true },
    });
    deliveryIdsToSend.push(created.id);
  }

  const dispatchResult =
    deliveryIdsToSend.length > 0
      ? await deliverDeliveryIdsNow(deliveryIdsToSend, dataKey)
      : { queued: 0, sent: 0, skipped: 0, retry: 0, failed: 0 };

  const outcome =
    deliveryIdsToSend.length === 0
      ? 'COMPLETED'
      : dispatchResult.failed === 0 && dispatchResult.retry === 0
        ? 'COMPLETED'
        : dispatchResult.sent > 0
          ? 'PARTIAL'
          : 'FAILED';

  await recordAdminAudit({
    actionType: 'MANUAL_SEND_BULK',
    initiatedBy: input.initiatedBy,
    drawId: draw.id,
    targetScope: 'ALL_ELIGIBLE',
    eligibleCount: deliveryIdsToSend.length,
    queuedCount: deliveryIdsToSend.length,
    sentCount: dispatchResult.sent,
    skippedCount: skippedCount + dispatchResult.skipped,
    failedCount: dispatchResult.failed,
    outcome,
    reason: input.reason || 'Bulk manual send for eligible subscribers',
    summaryJson: JSON.stringify({
      skipSummary: Array.from(skipReasons.entries()).map(([reason, count]) => ({ reason, count })),
    }),
  });

  return {
    ok: true as const,
    eligibleCount: deliveryIdsToSend.length,
    skippedCount: skippedCount + dispatchResult.skipped,
    skipSummary: Array.from(skipReasons.entries()).map(([reason, count]) => ({ reason, count })),
    dispatchResult,
  };
}

export async function executeExceptionalResend(input: {
  deliveryId: string;
  initiatedBy: string;
  reason: string;
}) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!whatsappResultSenderConfigured() || !dataKey) {
    return { ok: false as const, status: 503, error: 'WhatsApp sender or encryption credentials are not configured.' };
  }

  const original = await prisma.whatsappResultDelivery.findUnique({
    where: { id: input.deliveryId },
    select: {
      id: true,
      drawId: true,
      membershipId: true,
      status: true,
      providerMessageId: true,
      draw: {
        select: { id: true, status: true, verificationLevel: true, sourceDocumentUrl: true },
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
  });

  if (!original) {
    return { ok: false as const, status: 404, error: 'Original delivery record not found.' };
  }
  if (!original.providerMessageId && original.status !== 'SENT') {
    return {
      ok: false as const,
      status: 409,
      error: 'Use Safe Retry for deliveries that have not been accepted by Meta.',
    };
  }
  if (
    original.draw.status !== 'PUBLISHED' ||
    original.draw.verificationLevel !== 'OFFICIAL' ||
    !original.draw.sourceDocumentUrl
  ) {
    return { ok: false as const, status: 400, error: 'Official published draw PDF is required.' };
  }

  const whatsappSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: original.membership.phoneHash },
    select: { status: true, consentedAt: true, optedOutAt: true },
  });
  const eligibility = evaluateMembershipEligibility(original.membership, whatsappSub, now);
  if (!eligibility.eligible) {
    const reasonText = explainEligibilityReason(eligibility.reason, original.membership.status);
    await recordAdminAudit({
      actionType: 'EXCEPTIONAL_RESEND',
      initiatedBy: input.initiatedBy,
      drawId: original.drawId,
      membershipId: original.membershipId,
      deliveryId: original.id,
      targetScope: 'DELIVERY',
      skippedCount: 1,
      outcome: 'REJECTED',
      reason: input.reason,
    });
    return { ok: false as const, status: 409, error: reasonText };
  }

  // Preserve the original delivery record untouched; create a linked resend attempt.
  const resendRow = await prisma.whatsappResultDelivery.create({
    data: {
      drawId: original.drawId,
      membershipId: original.membershipId,
      parentDeliveryId: original.id,
      status: 'QUEUED',
      triggerType: 'EXCEPTIONAL_RESEND',
      initiatedBy: input.initiatedBy,
      initiationReason: input.reason,
      nextAttemptAt: now,
    },
    select: { id: true },
  });

  const dispatchResult = await deliverDeliveryIdsNow([resendRow.id], dataKey);

  await recordAdminAudit({
    actionType: 'EXCEPTIONAL_RESEND',
    initiatedBy: input.initiatedBy,
    drawId: original.drawId,
    membershipId: original.membershipId,
    deliveryId: resendRow.id,
    targetScope: 'DELIVERY',
    eligibleCount: 1,
    queuedCount: 1,
    sentCount: dispatchResult.sent,
    skippedCount: dispatchResult.skipped,
    failedCount: dispatchResult.failed,
    outcome: dispatchResult.sent > 0 ? 'COMPLETED' : dispatchResult.failed > 0 ? 'FAILED' : 'PARTIAL',
    reason: input.reason,
    summaryJson: JSON.stringify({ parentDeliveryId: original.id }),
  });

  return {
    ok: true as const,
    parentDeliveryId: original.id,
    resendDeliveryId: resendRow.id,
    dispatchResult,
  };
}

export async function executeAdminTestSend(input: {
  drawId: string;
  initiatedBy: string;
}) {
  const testNumber = getConfiguredAdminTestNumber();
  if (!testNumber) {
    return {
      ok: false as const,
      status: 503,
      error: 'ADMIN_WHATSAPP_TEST_NUMBER is not configured on the server.',
    };
  }
  if (!whatsappResultSenderConfigured()) {
    return {
      ok: false as const,
      status: 503,
      error: 'WhatsApp sender credentials are not configured.',
    };
  }

  const draw = await prisma.draw.findUnique({
    where: { id: input.drawId },
    select: {
      id: true,
      status: true,
      verificationLevel: true,
      drawNumber: true,
      drawDate: true,
      sourceDocumentUrl: true,
      lottery: { select: { name: true } },
    },
  });
  if (!draw || draw.status !== 'PUBLISHED' || draw.verificationLevel !== 'OFFICIAL' || !draw.sourceDocumentUrl) {
    return { ok: false as const, status: 400, error: 'Select an official published draw with an HTTPS official PDF.' };
  }

  const sendResult = await sendApprovedDrawTemplateToNumber({
    recipient: testNumber,
    drawNumber: draw.drawNumber,
    drawDate: draw.drawDate,
    lotteryName: draw.lottery.name,
    sourceDocumentUrl: draw.sourceDocumentUrl,
    ticketCheck: 'Admin test verification — sample saved ticket check.',
  });

  await recordAdminAudit({
    actionType: 'ADMIN_TEST_SEND',
    initiatedBy: input.initiatedBy,
    drawId: draw.id,
    targetScope: 'ADMIN_TEST',
    eligibleCount: 1,
    sentCount: sendResult.ok ? 1 : 0,
    failedCount: sendResult.ok ? 0 : 1,
    outcome: sendResult.ok ? 'COMPLETED' : 'FAILED',
    reason: 'Admin self-test using approved template',
    summaryJson: JSON.stringify({
      providerMessageId: sendResult.ok ? sendResult.messageId || null : null,
      errorCode: sendResult.ok ? null : sendResult.code,
    }),
  });

  if (!sendResult.ok) {
    return {
      ok: false as const,
      status: 502,
      error: `${sendResult.code}: ${sendResult.message}`,
    };
  }

  return {
    ok: true as const,
    providerMessageId: sendResult.messageId || null,
    maskedRecipient: maskWhatsAppPhone(testNumber),
  };
}

export async function recordAdminAudit(input: {
  actionType: string;
  initiatedBy: string;
  drawId?: string | null;
  membershipId?: string | null;
  deliveryId?: string | null;
  targetScope: string;
  eligibleCount?: number;
  queuedCount?: number;
  sentCount?: number;
  skippedCount?: number;
  failedCount?: number;
  outcome: string;
  reason?: string | null;
  summaryJson?: string | null;
}): Promise<void> {
  try {
    await prisma.whatsappAdminActionAudit.create({
      data: {
        actionType: input.actionType,
        initiatedBy: input.initiatedBy,
        drawId: input.drawId ?? null,
        membershipId: input.membershipId ?? null,
        deliveryId: input.deliveryId ?? null,
        targetScope: input.targetScope,
        eligibleCount: input.eligibleCount ?? 0,
        queuedCount: input.queuedCount ?? 0,
        sentCount: input.sentCount ?? 0,
        skippedCount: input.skippedCount ?? 0,
        failedCount: input.failedCount ?? 0,
        outcome: input.outcome,
        reason: input.reason ? input.reason.slice(0, 300) : null,
        summaryJson: input.summaryJson ? input.summaryJson.slice(0, 2000) : null,
      },
    });
  } catch {
    // Best-effort audit persistence when running isolated unit tests without audit table mock.
  }
}

export async function createManualSubscriber(input: {
  phone: string;
  name?: string | null;
  email?: string | null;
  startDate: string;
  paidThroughDate: string;
  adminNote?: string | null;
  explicitConsent: boolean;
  initiatedBy: string;
}) {
  const now = new Date();
  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!dataKey) {
    return {
      ok: false as const,
      status: 503,
      error: 'Phone encryption key (WHATSAPP_DATA_ENCRYPTION_KEY) is not configured.',
    };
  }

  if (!input.explicitConsent) {
    return {
      ok: false as const,
      status: 400,
      error: 'You must confirm the customer explicitly agreed to receive WhatsApp result messages.',
    };
  }

  const normalizedPhone = normalizeWhatsAppPhone(input.phone);
  if (!normalizedPhone) {
    return {
      ok: false as const,
      status: 400,
      error: 'Enter a valid international WhatsApp number including country code (e.g. +919876543210).',
    };
  }

  const startDate = new Date(input.startDate);
  const paidThroughDate = new Date(input.paidThroughDate);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(paidThroughDate.getTime())) {
    return {
      ok: false as const,
      status: 400,
      error: 'Enter valid subscription start and paid-through dates.',
    };
  }
  if (paidThroughDate <= startDate) {
    return {
      ok: false as const,
      status: 400,
      error: 'Paid-through date must be after the subscription start date.',
    };
  }

  const phoneHash = await hashWhatsAppPhone(normalizedPhone, dataKey);
  const existingActive = await prisma.razorpayMembership.findFirst({
    where: {
      phoneHash,
      status: 'ACTIVE',
      accessRevokedReason: null,
      currentPeriodEnd: { gt: now },
    },
    select: {
      id: true,
      source: true,
      razorpaySubscriptionId: true,
      currentPeriodEnd: true,
    },
  });
  if (existingActive) {
    const existingLabel = existingActive.source === 'MANUAL' ? 'manual' : 'Razorpay';
    return {
      ok: false as const,
      status: 409,
      error: `An active ${existingLabel} subscription already exists for this WhatsApp number.`,
      existingMembershipId: existingActive.id,
    };
  }

  const phoneEncrypted = await encryptWhatsAppPhone(normalizedPhone, dataKey);
  const cleanName = input.name?.trim() || null;
  const cleanEmail = input.email?.trim() || null;
  const cleanNote = input.adminNote?.trim() || null;

  const created = await prisma.razorpayMembership.create({
    data: {
      phoneHash,
      phoneEncrypted,
      customerName: cleanName,
      customerEmail: cleanEmail,
      source: 'MANUAL',
      razorpaySubscriptionId: null,
      adminNote: cleanNote,
      createdByAdmin: input.initiatedBy,
      planCode: 'manual',
      planId: 'manual',
      status: 'ACTIVE',
      currentPeriodStart: startDate,
      currentPeriodEnd: paidThroughDate,
      nextBillingAt: null,
      whatsappOptedIn: true,
      consentedAt: now,
      whatsappOptedOutAt: null,
      accessRevokedReason: null,
    },
    select: {
      id: true,
      source: true,
      planCode: true,
      status: true,
      customerName: true,
      customerEmail: true,
      adminNote: true,
      createdByAdmin: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      consentedAt: true,
      createdAt: true,
    },
  });

  await prisma.whatsappSubscription.upsert({
    where: { phoneHash },
    update: {
      phoneEncrypted,
      status: 'ACTIVE',
      consentSource: 'ADMIN_MANUAL',
      consentedAt: now,
      optedOutAt: null,
    },
    create: {
      phoneHash,
      phoneEncrypted,
      status: 'ACTIVE',
      consentSource: 'ADMIN_MANUAL',
      consentedAt: now,
      optedOutAt: null,
    },
  });

  await recordWhatsappConsentEvent({
    phoneHash,
    membershipId: created.id,
    action: 'OPT_IN',
    source: 'ADMIN_MANUAL',
    occurredAt: now,
  });

  await recordAdminAudit({
    actionType: 'MANUAL_SUBSCRIBER_CREATE',
    initiatedBy: input.initiatedBy,
    membershipId: created.id,
    targetScope: 'SINGLE_SUBSCRIBER',
    eligibleCount: 1,
    outcome: 'COMPLETED',
    reason: cleanNote || 'Manually added WhatsApp subscriber',
  });

  return {
    ok: true as const,
    subscriber: {
      id: created.id,
      maskedPhone: maskWhatsAppPhone(normalizedPhone),
      source: 'MANUAL' as const,
      razorpaySubscriptionId: null,
      planCode: created.planCode,
      planName: 'Manual',
      status: created.status,
      customerName: created.customerName,
      customerEmail: created.customerEmail,
      adminNote: created.adminNote,
      createdByAdmin: created.createdByAdmin,
      currentPeriodStart: created.currentPeriodStart ? created.currentPeriodStart.toISOString() : null,
      currentPeriodEnd: created.currentPeriodEnd ? created.currentPeriodEnd.toISOString() : null,
      consentedAt: created.consentedAt ? created.consentedAt.toISOString() : null,
      createdAt: created.createdAt.toISOString(),
    },
  };
}

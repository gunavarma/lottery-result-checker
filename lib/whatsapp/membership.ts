import { prisma } from '@/lib/prisma';
import { RAZORPAY_MEMBERSHIP_PLANS, type RazorpayMembershipPlanCode } from '@/lib/razorpay-plans';

export type MembershipEligibilityRecord = {
  planCode: string;
  status: string;
  phoneEncrypted?: string | null;
  whatsappOptedIn?: boolean;
  consentedAt?: Date | null;
  whatsappOptedOutAt?: Date | null;
  accessRevokedReason?: string | null;
  currentPeriodStart?: Date | null;
  currentPeriodEnd?: Date | null;
};

export type WhatsappConsentRecord = {
  status: string;
  consentedAt?: Date | null;
  optedOutAt?: Date | null;
} | null | undefined;

export type EligibilityReason =
  | 'LIVE_TEST_PLAN'
  | 'MEMBERSHIP_INACTIVE'
  | 'MEMBERSHIP_EXPIRED'
  | 'MEMBERSHIP_REVOKED'
  | 'WHATSAPP_CONSENT_MISSING'
  | 'WHATSAPP_OPTED_OUT'
  | 'PHONE_MISSING';

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: EligibilityReason };

/**
 * Authoritative gate checked before queueing, sending, or manually retrying a
 * WhatsApp result notification. Fails closed if payment status, membership
 * period, encrypted phone, or opt-in consent is missing or revoked.
 */
export function evaluateMembershipEligibility(
  membership: MembershipEligibilityRecord,
  whatsappSub: WhatsappConsentRecord,
  now: Date = new Date(),
  options: { allowLiveTest?: boolean } = {},
): EligibilityResult {
  if (!options.allowLiveTest && membership.planCode === 'live_test') {
    return { eligible: false, reason: 'LIVE_TEST_PLAN' };
  }
  if (!membership.phoneEncrypted) {
    return { eligible: false, reason: 'PHONE_MISSING' };
  }
  if (membership.accessRevokedReason) {
    return { eligible: false, reason: 'MEMBERSHIP_REVOKED' };
  }
  if (membership.status !== 'ACTIVE') {
    return { eligible: false, reason: 'MEMBERSHIP_INACTIVE' };
  }
  if (!membership.currentPeriodEnd || membership.currentPeriodEnd <= now) {
    return { eligible: false, reason: 'MEMBERSHIP_EXPIRED' };
  }
  if (!membership.whatsappOptedIn || !membership.consentedAt) {
    return { eligible: false, reason: 'WHATSAPP_CONSENT_MISSING' };
  }
  if (membership.whatsappOptedOutAt) {
    return { eligible: false, reason: 'WHATSAPP_OPTED_OUT' };
  }
  if (whatsappSub) {
    if (whatsappSub.status !== 'ACTIVE' || whatsappSub.optedOutAt != null) {
      return { eligible: false, reason: 'WHATSAPP_OPTED_OUT' };
    }
  }

  return { eligible: true };
}

/**
 * Normalizes `WhatsappSubscription` opt-in state after payment confirmation
 * unless the customer opted out at or after checkout consent time.
 */
export async function syncWhatsappConsentOnPaidActivation(input: {
  phoneHash: string;
  phoneEncrypted: string;
  whatsappOptedIn: boolean;
  consentedAt: Date | null;
  whatsappOptedOutAt: Date | null;
  membershipId: string;
}, now: Date = new Date()): Promise<{ optedOut: boolean }> {
  if (!input.whatsappOptedIn || !input.consentedAt || input.whatsappOptedOutAt) {
    return { optedOut: Boolean(input.whatsappOptedOutAt) };
  }

  const existingSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: input.phoneHash },
    select: { status: true, optedOutAt: true },
  });

  if (existingSub?.status === 'INACTIVE' && existingSub.optedOutAt && existingSub.optedOutAt >= input.consentedAt) {
    await prisma.razorpayMembership.update({
      where: { id: input.membershipId },
      data: { whatsappOptedOutAt: existingSub.optedOutAt, whatsappOptedIn: false },
    });
    return { optedOut: true };
  }

  await prisma.whatsappSubscription.upsert({
    where: { phoneHash: input.phoneHash },
    update: {
      phoneEncrypted: input.phoneEncrypted,
      status: 'ACTIVE',
      consentSource: 'WEBSITE_CHECKBOX',
      consentedAt: input.consentedAt,
      optedOutAt: null,
    },
    create: {
      phoneHash: input.phoneHash,
      phoneEncrypted: input.phoneEncrypted,
      status: 'ACTIVE',
      consentSource: 'WEBSITE_CHECKBOX',
      consentedAt: input.consentedAt,
    },
  });

  return { optedOut: false };
}

/**
 * Immediately suppresses all future WhatsApp sends for a phone hash across
 * both `WhatsappSubscription` and any linked `RazorpayMembership` records, and
 * skips any queued outbound deliveries.
 */
export async function optOutWhatsAppByPhoneHash(
  phoneHash: string,
  now: Date = new Date(),
  options: { deleteSuppressionRecord?: boolean } = {},
): Promise<{ updatedMemberships: number; skippedDeliveries: number }> {
  if (options.deleteSuppressionRecord) {
    await prisma.whatsappSubscription.deleteMany({ where: { phoneHash } });
  } else {
    await prisma.whatsappSubscription.upsert({
      where: { phoneHash },
      update: {
        phoneEncrypted: null,
        status: 'INACTIVE',
        consentSource: null,
        consentedAt: null,
        optedOutAt: now,
      },
      create: {
        phoneHash,
        phoneEncrypted: null,
        status: 'INACTIVE',
        optedOutAt: now,
      },
    });
  }

  const memberships = await prisma.razorpayMembership.findMany({
    where: { phoneHash },
    select: { id: true },
  });
  const membershipIds = memberships.map((m) => m.id);

  const updated = await prisma.razorpayMembership.updateMany({
    where: { phoneHash },
    data: {
      whatsappOptedOutAt: now,
      whatsappOptedIn: false,
    },
  });

  let skippedDeliveries = 0;
  if (membershipIds.length > 0) {
    const skipped = await prisma.whatsappResultDelivery.updateMany({
      where: {
        membershipId: { in: membershipIds },
        status: 'QUEUED',
      },
      data: {
        status: 'SKIPPED',
        claimedAt: null,
        errorCode: 'WHATSAPP_OPTED_OUT',
        errorMessage: 'Customer opted out of WhatsApp notifications.',
      },
    });
    skippedDeliveries = skipped.count;
  }

  return { updatedMemberships: updated.count, skippedDeliveries };
}

export function formatDeliveryStatusLabel(delivery: {
  status: string;
  providerStatus?: string | null;
} | null): string | null {
  if (!delivery) return null;
  if (delivery.providerStatus === 'READ') return 'Read on WhatsApp';
  if (delivery.providerStatus === 'DELIVERED') return 'Delivered to WhatsApp';
  if (delivery.providerStatus === 'FAILED' || delivery.status === 'FAILED') {
    return 'Delivery failed';
  }
  if (delivery.status === 'SENT') return 'Accepted by WhatsApp (delivery confirmation pending)';
  if (delivery.status === 'QUEUED' || delivery.status === 'SENDING') return 'Scheduled for delivery';
  if (delivery.status === 'SKIPPED') return 'Skipped (subscription or consent inactive)';
  return null;
}

export type CustomerMembershipSummary = {
  planCode: string;
  planName: string;
  status: string;
  effectiveState:
    | 'ACTIVE'
    | 'AWAITING_CONFIRMATION'
    | 'PAYMENT_PENDING'
    | 'HALTED'
    | 'PAUSED'
    | 'CANCELLED'
    | 'COMPLETED'
    | 'EXPIRED'
    | 'REFUNDED'
    | 'DISPUTED'
    | 'OPTED_OUT';
  notificationsActive: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  whatsappOptedIn: boolean;
  whatsappOptedOutAt: string | null;
  accessRevokedReason: string | null;
  lastDelivery: {
    status: string;
    providerStatus: string | null;
    label: string | null;
    sentAt: string | null;
    deliveredAt: string | null;
    readAt: string | null;
  } | null;
};

export function buildCustomerMembershipSummary(
  membership: MembershipEligibilityRecord & {
    lastDelivery?: {
      status: string;
      providerStatus: string | null;
      sentAt: Date | null;
      deliveredAt: Date | null;
      readAt: Date | null;
    } | null;
  },
  whatsappSub: WhatsappConsentRecord,
  now: Date = new Date(),
): CustomerMembershipSummary {
  const planMeta = RAZORPAY_MEMBERSHIP_PLANS[membership.planCode as RazorpayMembershipPlanCode];
  const eligibility = evaluateMembershipEligibility(membership, whatsappSub, now, { allowLiveTest: true });

  let effectiveState: CustomerMembershipSummary['effectiveState'] = 'AWAITING_CONFIRMATION';
  if (!eligibility.eligible) {
    switch (eligibility.reason) {
      case 'WHATSAPP_OPTED_OUT':
      case 'WHATSAPP_CONSENT_MISSING':
        effectiveState = 'OPTED_OUT';
        break;
      case 'MEMBERSHIP_EXPIRED':
        effectiveState = 'EXPIRED';
        break;
      default:
        if (membership.status === 'PENDING') effectiveState = 'PAYMENT_PENDING';
        else if (membership.status === 'HALTED') effectiveState = 'HALTED';
        else if (membership.status === 'PAUSED') effectiveState = 'PAUSED';
        else if (membership.status === 'CANCELLED') effectiveState = 'CANCELLED';
        else if (membership.status === 'COMPLETED') effectiveState = 'COMPLETED';
        else if (membership.status === 'EXPIRED') effectiveState = 'EXPIRED';
        else if (membership.status === 'REFUNDED') effectiveState = 'REFUNDED';
        else if (membership.status === 'DISPUTED') effectiveState = 'DISPUTED';
        else effectiveState = 'AWAITING_CONFIRMATION';
    }
  } else {
    effectiveState = 'ACTIVE';
  }

  return {
    planCode: membership.planCode,
    planName: planMeta?.name || membership.planCode,
    status: membership.status,
    effectiveState,
    notificationsActive: eligibility.eligible && membership.planCode !== 'live_test',
    currentPeriodStart: membership.currentPeriodStart ? membership.currentPeriodStart.toISOString() : null,
    currentPeriodEnd: membership.currentPeriodEnd ? membership.currentPeriodEnd.toISOString() : null,
    whatsappOptedIn: Boolean(membership.whatsappOptedIn && !membership.whatsappOptedOutAt && whatsappSub?.status !== 'INACTIVE'),
    whatsappOptedOutAt: (membership.whatsappOptedOutAt || whatsappSub?.optedOutAt)?.toISOString() || null,
    accessRevokedReason: membership.accessRevokedReason || null,
    lastDelivery: membership.lastDelivery
      ? {
          status: membership.lastDelivery.status,
          providerStatus: membership.lastDelivery.providerStatus,
          label: formatDeliveryStatusLabel(membership.lastDelivery),
          sentAt: membership.lastDelivery.sentAt ? membership.lastDelivery.sentAt.toISOString() : null,
          deliveredAt: membership.lastDelivery.deliveredAt ? membership.lastDelivery.deliveredAt.toISOString() : null,
          readAt: membership.lastDelivery.readAt ? membership.lastDelivery.readAt.toISOString() : null,
        }
      : null,
  };
}

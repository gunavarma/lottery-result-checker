import { prisma } from '@/lib/prisma';
import { RAZORPAY_MEMBERSHIP_PLANS, type RazorpayMembershipPlanCode } from '@/lib/razorpay-plans';

export type ConsentEventAction = 'OPT_IN' | 'OPT_OUT' | 'DELETE_DATA';
export type ConsentEventSource =
  | 'CHECKOUT'
  | 'WEBSITE_SETTINGS'
  | 'WHATSAPP_KEYWORD'
  | 'CUSTOMER_SESSION'
  | 'ADMIN_MANUAL';

/**
 * Masks an E.164 WhatsApp number for browser display, keeping at most the
 * country prefix and final 4 digits (e.g. `+919876541223` -> `+91 ****** 1223`).
 */
export function maskWhatsAppPhone(phone: string | null | undefined): string {
  if (!phone) return 'Unavailable';
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 6) return 'Unavailable';
  const last4 = digits.slice(-4);
  if (digits.startsWith('91') && digits.length === 12) {
    return `+91 ****** ${last4}`;
  }
  const prefixLen = digits.length > 10 ? digits.length - 10 : 1;
  const country = digits.slice(0, prefixLen);
  const maskedLen = Math.max(4, digits.length - prefixLen - 4);
  return `+${country} ${'*'.repeat(maskedLen)} ${last4}`;
}

export async function recordWhatsappConsentEvent(input: {
  phoneHash: string;
  membershipId?: string | null;
  action: ConsentEventAction;
  source: ConsentEventSource;
  occurredAt?: Date;
}): Promise<void> {
  try {
    await prisma.whatsappConsentEvent.create({
      data: {
        phoneHash: input.phoneHash,
        membershipId: input.membershipId ?? null,
        action: input.action,
        source: input.source,
        occurredAt: input.occurredAt ?? new Date(),
      },
    });
  } catch {
    // Best-effort audit logging: never block opt-in/opt-out persistence or mocked tests.
  }
}

export function explainEligibilityReason(reason?: EligibilityReason | null, status?: string | null): string {
  switch (reason) {
    case 'LIVE_TEST_PLAN':
      return 'Private ₹2 live-test plan does not receive automated result broadcasts.';
    case 'MEMBERSHIP_INACTIVE':
      return status ? `Subscription status is ${status} (must be ACTIVE).` : 'Subscription is not active.';
    case 'MEMBERSHIP_EXPIRED':
      return 'Paid subscription period has expired or paid-through date is missing.';
    case 'MEMBERSHIP_REVOKED':
      return 'Subscription access was revoked or suspended (cancelled, refunded, disputed, or unpaid).';
    case 'WHATSAPP_CONSENT_MISSING':
      return 'WhatsApp opt-in consent has not been recorded.';
    case 'WHATSAPP_OPTED_OUT':
      return 'Subscriber opted out of WhatsApp messages.';
    case 'PHONE_MISSING':
      return 'Encrypted WhatsApp number is missing.';
    default:
      return 'Eligible for WhatsApp result notifications.';
  }
}

export function explainSkippedDeliveryReason(errorCode?: string | null, errorMessage?: string | null): string {
  switch (errorCode) {
    case 'MEMBERSHIP_INACTIVE':
    case 'PAYMENT_PENDING':
    case 'PAYMENT_HALTED':
    case 'PAYMENT_FAILED':
    case 'MEMBERSHIP_PAUSED':
    case 'MEMBERSHIP_CANCELLED':
    case 'MEMBERSHIP_COMPLETED':
      return 'Skipped: subscription is not in an active paid state.';
    case 'MEMBERSHIP_EXPIRED':
      return 'Skipped: paid subscription period has expired.';
    case 'MEMBERSHIP_REVOKED':
    case 'MEMBERSHIP_REFUNDED':
    case 'MEMBERSHIP_DISPUTED':
      return 'Skipped: subscription access was revoked due to refund, chargeback, or cancellation.';
    case 'WHATSAPP_CONSENT_MISSING':
      return 'Skipped: WhatsApp opt-in consent is missing.';
    case 'WHATSAPP_OPTED_OUT':
      return 'Skipped: subscriber opted out of WhatsApp alerts.';
    case 'OFFICIAL_PDF_MISSING':
      return 'Skipped: draw is not an official published result with a valid HTTPS official PDF.';
    case 'LIVE_TEST_PLAN':
      return 'Skipped: private live-test subscription is excluded from automated broadcasts.';
    default:
      return errorMessage || 'Skipped because eligibility or official draw requirements were not met.';
  }
}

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
  if (membership.whatsappOptedOutAt) {
    return { eligible: false, reason: 'WHATSAPP_OPTED_OUT' };
  }
  if (!membership.whatsappOptedIn || !membership.consentedAt) {
    return { eligible: false, reason: 'WHATSAPP_CONSENT_MISSING' };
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

  await recordWhatsappConsentEvent({
    phoneHash: input.phoneHash,
    membershipId: input.membershipId,
    action: 'OPT_IN',
    source: 'CHECKOUT',
    occurredAt: input.consentedAt,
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
  options: { deleteSuppressionRecord?: boolean; source?: ConsentEventSource } = {},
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

  await recordWhatsappConsentEvent({
    phoneHash,
    membershipId: membershipIds[0] ?? null,
    action: options.deleteSuppressionRecord ? 'DELETE_DATA' : 'OPT_OUT',
    source: options.source ?? 'WEBSITE_SETTINGS',
    occurredAt: now,
  });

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

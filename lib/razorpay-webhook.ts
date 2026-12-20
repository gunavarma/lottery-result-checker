import { prisma } from '@/lib/prisma';
import {
  getRazorpayCredentials,
  getRazorpayLiveCredentials,
  isRazorpayTestMode,
  razorpayApiRequest,
  verifyRazorpayWebhookSignatureDetailed,
} from '@/lib/razorpay';
import { syncWhatsappConsentOnPaidActivation } from '@/lib/whatsapp/membership';
import { recordWebhookHealth } from '@/lib/whatsapp/webhook-health';

export type RazorpayWebhookPayload = {
  event?: string;
  created_at?: number | null;
  payload?: {
    subscription?: {
      entity?: {
        id?: string;
        status?: string;
        customer_id?: string | null;
        current_start?: number | null;
        current_end?: number | null;
        charge_at?: number | null;
      };
    };
    customer?: {
      entity?: {
        id?: string;
        name?: string | null;
        email?: string | null;
      };
    };
    payment?: {
      entity?: {
        id?: string;
        subscription_id?: string;
        customer_id?: string | null;
        email?: string | null;
        status?: string;
        amount?: number | null;
        amount_refunded?: number | null;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number | null;
        status?: string;
      };
    };
    dispute?: {
      entity?: {
        id?: string;
        payment_id?: string;
        status?: string;
        reason_code?: string;
      };
    };
    invoice?: {
      entity?: {
        id?: string;
        subscription_id?: string;
        payment_id?: string;
        status?: string;
      };
    };
  };
};

const TERMINAL_STATES = new Set(['CANCELLED', 'COMPLETED', 'EXPIRED']);
const NON_RESURRECTABLE_BY_AUTH = new Set([
  'ACTIVE',
  'PENDING',
  'HALTED',
  'PAUSED',
  'CANCELLED',
  'COMPLETED',
  'EXPIRED',
  'REFUNDED',
  'DISPUTED',
]);

function fromUnix(value?: number | null): Date | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? new Date(value * 1000)
    : null;
}

function maxDate(left: Date | null, right: Date | null): Date | null {
  if (!left) return right;
  if (!right) return left;
  return left.getTime() >= right.getTime() ? left : right;
}

function minDate(left: Date | null, right: Date | null): Date | null {
  if (!left) return right;
  if (!right) return left;
  return left.getTime() <= right.getTime() ? left : right;
}

function cleanOptionalName(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > 120) return null;
  return trimmed;
}

function cleanOptionalEmail(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  // Razorpay sometimes populates a synthetic void@razorpay.com when no email was entered.
  if (trimmed === 'void@razorpay.com') return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
}

async function fetchAuthoritativeSubscription(
  subscriptionId: string,
  planCode: string,
): Promise<{ status?: string; customer_id?: string | null; current_start?: number | null; current_end?: number | null; charge_at?: number | null } | null> {
  const credentials = planCode === 'live_test' ? getRazorpayLiveCredentials() : getRazorpayCredentials();
  if (!credentials.key_id || !credentials.key_secret) return null;

  try {
    return await razorpayApiRequest<{
      id: string;
      status?: string;
      customer_id?: string | null;
      current_start?: number | null;
      current_end?: number | null;
      charge_at?: number | null;
    }>(`subscriptions/${encodeURIComponent(subscriptionId)}`, 'GET', undefined, credentials);
  } catch (error: any) {
    console.warn('[Razorpay webhook] Could not fetch subscription fallback from Razorpay API.', {
      subscriptionId,
      statusCode: error?.statusCode || null,
      message: error?.message || 'unknown error',
    });
    return null;
  }
}

async function fetchAuthoritativeCustomer(
  customerId: string,
  planCode: string,
): Promise<{ name?: string | null; email?: string | null } | null> {
  const credentials = planCode === 'live_test' ? getRazorpayLiveCredentials() : getRazorpayCredentials();
  if (!credentials.key_id || !credentials.key_secret) return null;

  try {
    return await razorpayApiRequest<{ name?: string | null; email?: string | null }>(
      `customers/${encodeURIComponent(customerId)}`,
      'GET',
      undefined,
      credentials,
    );
  } catch {
    return null;
  }
}

async function skipQueuedDeliveriesForMembership(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  membershipId: string,
  errorCode: string,
  errorMessage: string,
) {
  await tx.whatsappResultDelivery.updateMany({
    where: { membershipId, status: 'QUEUED' },
    data: {
      status: 'SKIPPED',
      claimedAt: null,
      errorCode,
      errorMessage,
    },
  });
}

export async function processRazorpayWebhookRequest(request: Request): Promise<Response> {
  const signature = request.headers.get('x-razorpay-signature') || '';
  const eventId = request.headers.get('x-razorpay-event-id') || '';
  const rawBody = await request.text();

  const verification = verifyRazorpayWebhookSignatureDetailed(rawBody, signature);
  if (!signature || !eventId || !verification.valid) {
    console.warn('[Razorpay webhook] Rejected event with missing or invalid signature.', {
      hasSignature: Boolean(signature),
      hasEventId: Boolean(eventId),
    });
    await recordWebhookHealth('RAZORPAY', { success: false, errorMessage: 'Invalid or missing webhook signature.' });
    return new Response('Unauthorized', { status: 401 });
  }

  let payload: RazorpayWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    await recordWebhookHealth('RAZORPAY', { success: false, errorMessage: 'Invalid JSON payload.' });
    return new Response('Invalid payload', { status: 400 });
  }

  const eventType = payload.event || 'unknown';
  const eventCreatedAt = fromUnix(payload.created_at);
  const subscription = payload.payload?.subscription?.entity;
  const customerEntity = payload.payload?.customer?.entity;
  const payment = payload.payload?.payment?.entity;
  const refund = payload.payload?.refund?.entity;
  const dispute = payload.payload?.dispute?.entity;
  const invoice = payload.payload?.invoice?.entity;

  const subscriptionId =
    subscription?.id || payment?.subscription_id || invoice?.subscription_id || null;
  const paymentId =
    payment?.id || refund?.payment_id || dispute?.payment_id || invoice?.payment_id || null;

  if (!subscriptionId && !paymentId) {
    return new Response('Accepted', { status: 200 });
  }

  try {
    // Locate the target membership by subscription ID or linked payment ID before
    // running the transaction so an optional Razorpay fallback fetch happens outside TX.
    let target = subscriptionId
      ? await prisma.razorpayMembership.findUnique({
          where: { razorpaySubscriptionId: subscriptionId },
          select: { id: true, planCode: true, razorpaySubscriptionId: true, currentPeriodEnd: true },
        })
      : null;

    if (!target && paymentId) {
      const paymentRow = await prisma.razorpayMembershipPayment.findUnique({
        where: { razorpayPaymentId: paymentId },
        select: {
          membership: {
            select: { id: true, planCode: true, razorpaySubscriptionId: true, currentPeriodEnd: true },
          },
        },
      });
      target = paymentRow?.membership ?? null;

      if (!target || !target.razorpaySubscriptionId) {
        target = await prisma.razorpayMembership.findFirst({
          where: { latestPaymentId: paymentId },
          select: { id: true, planCode: true, razorpaySubscriptionId: true, currentPeriodEnd: true },
        });
      }
    }

    if (!target || !target.razorpaySubscriptionId) {
      console.warn('[Razorpay webhook] Ignored event for unknown subscription/payment.', {
        eventId,
        eventType,
        subscriptionId,
        paymentId,
      });
      return new Response('Accepted', { status: 200 });
    }

    // Prevent a test webhook secret from altering a live/live_test membership or vice versa.
    const expectsLiveSecret = target.planCode === 'live_test' || !isRazorpayTestMode();
    if ((expectsLiveSecret && verification.mode !== 'live') || (!expectsLiveSecret && verification.mode !== 'test')) {
      console.warn('[Razorpay webhook] Rejected mode mismatch between webhook secret and membership.', {
        eventId,
        eventType,
        subscriptionId: target.razorpaySubscriptionId,
      });
      return new Response('Unauthorized', { status: 401 });
    }

    // If activation/charge omits period end, try fetching authoritative state from Razorpay API.
    let fallbackSub: { status?: string; customer_id?: string | null; current_start?: number | null; current_end?: number | null; charge_at?: number | null } | null = null;
    if (
      (eventType === 'subscription.activated' || eventType === 'subscription.charged' || eventType === 'subscription.resumed') &&
      !fromUnix(subscription?.current_end)
    ) {
      fallbackSub = await fetchAuthoritativeSubscription(target.razorpaySubscriptionId, target.planCode);
    }

    const razorpayCustomerId =
      subscription?.customer_id ||
      fallbackSub?.customer_id ||
      payment?.customer_id ||
      customerEntity?.id ||
      null;
    let verifiedName = cleanOptionalName(customerEntity?.name);
    let verifiedEmail = cleanOptionalEmail(customerEntity?.email) || cleanOptionalEmail(payment?.email);

    if (
      razorpayCustomerId &&
      (!verifiedName || !verifiedEmail) &&
      (eventType === 'subscription.activated' || eventType === 'subscription.charged')
    ) {
      const customerRecord = await fetchAuthoritativeCustomer(razorpayCustomerId, target.planCode);
      if (!verifiedName) verifiedName = cleanOptionalName(customerRecord?.name);
      if (!verifiedEmail) verifiedEmail = cleanOptionalEmail(customerRecord?.email);
    }

    let activationSyncPayload: {
      membershipId: string;
      phoneHash: string;
      phoneEncrypted: string;
      whatsappOptedIn: boolean;
      consentedAt: Date | null;
      whatsappOptedOutAt: Date | null;
    } | null = null;

    await prisma.$transaction(async (tx) => {
      const membership = await tx.razorpayMembership.findUnique({
        where: { id: target.id },
      });
      if (!membership) return;

      const webhookReceivedAt = new Date();
      let outcome = 'APPLIED';
      let note: string | null = null;

      await tx.razorpayWebhookEvent.create({
        data: {
          eventId,
          eventType,
          subscriptionId: membership.razorpaySubscriptionId,
          paymentId,
          eventCreatedAt,
          outcome: 'PENDING',
        },
      });

      const finishEvent = async (finalOutcome: string, finalNote?: string) => {
        await tx.razorpayWebhookEvent.update({
          where: { eventId },
          data: { outcome: finalOutcome, note: finalNote ? finalNote.slice(0, 240) : null },
        });
      };

      const isStale =
        eventCreatedAt &&
        membership.lastEventAt &&
        eventCreatedAt.getTime() < membership.lastEventAt.getTime();

      if (isStale) {
        console.warn('[Razorpay webhook] Ignored out-of-order stale event.', {
          eventId,
          eventType,
          subscriptionId: membership.razorpaySubscriptionId,
          eventCreatedAt: eventCreatedAt.toISOString(),
          lastEventAt: membership.lastEventAt?.toISOString(),
        });
        await finishEvent('IGNORED_STALE', `Event older than lastEventAt (${membership.lastEventType || 'unknown'})`);
        return;
      }

      const recordPayment = async (status: string, extra: { refundStatus?: string; disputeStatus?: string; refundedAt?: Date; disputedAt?: Date; paidAt?: Date } = {}) => {
        if (!paymentId || !membership.razorpaySubscriptionId) return;
        await tx.razorpayMembershipPayment.upsert({
          where: { razorpayPaymentId: paymentId },
          update: {
            status,
            amountPaise: typeof payment?.amount === 'number' ? payment.amount : undefined,
            ...extra,
          },
          create: {
            membershipId: membership.id,
            razorpayPaymentId: paymentId,
            razorpaySubscriptionId: membership.razorpaySubscriptionId,
            status,
            amountPaise: typeof payment?.amount === 'number' ? payment.amount : null,
            ...extra,
          },
        });
      };

      const nextLastEventAt = eventCreatedAt || membership.lastEventAt || webhookReceivedAt;

      switch (eventType) {
        case 'subscription.authenticated': {
          if (NON_RESURRECTABLE_BY_AUTH.has(membership.status)) {
            await finishEvent('IGNORED_ORDER', `Preserved ${membership.status} over delayed authenticated event.`);
            return;
          }
          await tx.razorpayMembership.updateMany({
            where: {
              id: membership.id,
              status: { in: ['CREATED', 'AUTHENTICATED'] },
            },
            data: {
              status: 'AUTHENTICATED',
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
            },
          });
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.activated':
        case 'subscription.charged':
        case 'subscription.resumed': {
          if (TERMINAL_STATES.has(membership.status)) {
            await finishEvent('IGNORED_TERMINAL', `Terminal state ${membership.status} cannot be reactivated.`);
            return;
          }
          if (
            membership.status === 'REFUNDED' ||
            membership.status === 'DISPUTED'
          ) {
            if (eventType !== 'subscription.charged' || !paymentId || paymentId === membership.latestPaymentId) {
              await finishEvent('IGNORED_REVOKED', `Revoked state ${membership.status} cannot be reactivated without a new paid charge.`);
              return;
            }
          }

          const rawPaymentStatus = payment?.status?.toLowerCase();
          if (rawPaymentStatus === 'failed' || rawPaymentStatus === 'refunded') {
            await recordPayment(rawPaymentStatus.toUpperCase());
            console.error('[Razorpay webhook] Refusing activation for non-paid payment status.', {
              eventId,
              eventType,
              subscriptionId: membership.razorpaySubscriptionId,
              paymentStatus: rawPaymentStatus,
            });
            await finishEvent('FAILED_CLOSED_UNPAID', `Payment status was ${rawPaymentStatus}`);
            return;
          }

          const rawSubStatus = (subscription?.status || fallbackSub?.status)?.toLowerCase();
          if (rawSubStatus && rawSubStatus !== 'active') {
            const mappedNonActive = rawSubStatus.toUpperCase();
            console.warn('[Razorpay webhook] Subscription entity status is not active; failing closed.', {
              eventId,
              eventType,
              subscriptionId: membership.razorpaySubscriptionId,
              subscriptionStatus: mappedNonActive,
            });
            await tx.razorpayMembership.update({
              where: { id: membership.id },
              data: {
                status: mappedNonActive,
                latestPaymentId: paymentId || membership.latestPaymentId,
                lastPaymentStatus: rawPaymentStatus || membership.lastPaymentStatus,
                lastWebhookAt: webhookReceivedAt,
                lastEventAt: nextLastEventAt,
                lastEventType: eventType,
                accessRevokedReason: `SUBSCRIPTION_${mappedNonActive}`,
              },
            });
            await finishEvent('FAILED_CLOSED_STATUS', `Subscription status was ${mappedNonActive}`);
            return;
          }

          const incomingStart =
            fromUnix(subscription?.current_start) ||
            fromUnix(fallbackSub?.current_start) ||
            null;
          const incomingEnd =
            fromUnix(subscription?.current_end) ||
            fromUnix(fallbackSub?.current_end) ||
            null;

          const effectiveEnd =
            eventType === 'subscription.resumed'
              ? maxDate(membership.currentPeriodEnd, incomingEnd)
              : incomingEnd
                ? maxDate(membership.currentPeriodEnd, incomingEnd)
                : null;

          if (!effectiveEnd || effectiveEnd <= webhookReceivedAt) {
            // Fail closed: never activate notifications without a valid future paid-through date.
            console.error('[Razorpay webhook] Missing or expired membership period data; failing closed.', {
              eventId,
              eventType,
              subscriptionId: membership.razorpaySubscriptionId,
            });
            await tx.razorpayMembership.update({
              where: { id: membership.id },
              data: {
                latestPaymentId: paymentId || membership.latestPaymentId,
                lastPaymentStatus: rawPaymentStatus || membership.lastPaymentStatus,
                lastWebhookAt: webhookReceivedAt,
                lastEventAt: nextLastEventAt,
                lastEventType: eventType,
                accessRevokedReason: 'PERIOD_DATA_MISSING',
              },
            });
            await finishEvent('FAILED_CLOSED_MISSING_PERIOD', 'Valid future current_end was absent.');
            return;
          }

          if (paymentId) {
            await recordPayment((rawPaymentStatus || 'captured').toUpperCase(), {
              paidAt: eventCreatedAt || webhookReceivedAt,
            });
          }

          const rawChargeAt = fromUnix(subscription?.charge_at) || fromUnix(fallbackSub?.charge_at) || null;
          const reliableNextBilling =
            rawChargeAt && rawChargeAt > webhookReceivedAt ? rawChargeAt : null;

          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'ACTIVE',
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastPaymentStatus: rawPaymentStatus || 'captured',
              razorpayCustomerId: razorpayCustomerId || membership.razorpayCustomerId,
              customerName: verifiedName || membership.customerName,
              customerEmail: verifiedEmail || membership.customerEmail,
              currentPeriodStart: minDate(membership.currentPeriodStart, incomingStart) || incomingStart || membership.currentPeriodStart,
              currentPeriodEnd: effectiveEnd,
              nextBillingAt: reliableNextBilling,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              pausedAt: null,
              haltedAt: null,
              cancelledAt: null,
              expiredAt: null,
              refundedAt: null,
              disputedAt: null,
              accessRevokedReason: null,
            },
          });

          activationSyncPayload = {
            membershipId: membership.id,
            phoneHash: membership.phoneHash,
            phoneEncrypted: membership.phoneEncrypted,
            whatsappOptedIn: membership.whatsappOptedIn,
            consentedAt: membership.consentedAt,
            whatsappOptedOutAt: membership.whatsappOptedOutAt,
          };
          await finishEvent('APPLIED');
          return;
        }

        case 'payment.captured': {
          await recordPayment('CAPTURED', { paidAt: eventCreatedAt || webhookReceivedAt });
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastPaymentStatus: 'captured',
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
            },
          });
          await finishEvent('APPLIED', 'Recorded captured payment without extending period.');
          return;
        }

        case 'subscription.pending': {
          // Unpaid renewal: never extend currentPeriodEnd and pause notifications until charged.
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'PENDING',
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastPaymentStatus: payment?.status?.toLowerCase() || 'failed',
              nextBillingAt: null,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'PAYMENT_PENDING',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'PAYMENT_PENDING',
            'Subscription renewal payment is pending.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.halted': {
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'HALTED',
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastPaymentStatus: 'failed',
              nextBillingAt: null,
              haltedAt: eventCreatedAt || webhookReceivedAt,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'PAYMENT_HALTED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'PAYMENT_HALTED',
            'Subscription halted due to failed payment.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'payment.failed':
        case 'invoice.payment_failed': {
          await recordPayment('FAILED');
          const subStatus = subscription?.status?.toUpperCase();
          const nextStatus =
            subStatus && ['PENDING', 'HALTED', 'PAUSED', 'CANCELLED', 'EXPIRED'].includes(subStatus)
              ? subStatus
              : membership.status === 'ACTIVE'
                ? 'PENDING'
                : membership.status;

          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: nextStatus,
              latestPaymentId: paymentId || membership.latestPaymentId,
              lastPaymentStatus: 'failed',
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'PAYMENT_FAILED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'PAYMENT_FAILED',
            'Subscription payment failed.',
          );
          console.warn('[Razorpay webhook] Payment failure suspended subscription access.', {
            eventId,
            eventType,
            subscriptionId: membership.razorpaySubscriptionId,
            nextStatus,
          });
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.paused': {
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'PAUSED',
              nextBillingAt: null,
              pausedAt: eventCreatedAt || webhookReceivedAt,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'PAUSED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'MEMBERSHIP_PAUSED',
            'Subscription is paused.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.cancelled': {
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'CANCELLED',
              nextBillingAt: null,
              cancelledAt: eventCreatedAt || webhookReceivedAt,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'CANCELLED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'MEMBERSHIP_CANCELLED',
            'Subscription was cancelled.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.completed': {
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'COMPLETED',
              nextBillingAt: null,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'COMPLETED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'MEMBERSHIP_COMPLETED',
            'Subscription billing cycles completed.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'subscription.expired': {
          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'EXPIRED',
              nextBillingAt: null,
              expiredAt: eventCreatedAt || webhookReceivedAt,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'EXPIRED',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'MEMBERSHIP_EXPIRED',
            'Subscription expired.',
          );
          await finishEvent('APPLIED');
          return;
        }

        case 'payment.refunded':
        case 'refund.created':
        case 'refund.processed': {
          const paymentAmount = typeof payment?.amount === 'number' ? payment.amount : null;
          const amountRefunded = typeof payment?.amount_refunded === 'number' ? payment.amount_refunded : null;
          const refundAmount = typeof refund?.amount === 'number' ? refund.amount : null;

          const isPartialRefund =
            payment?.status?.toLowerCase() !== 'refunded' &&
            paymentAmount !== null &&
            ((amountRefunded !== null && amountRefunded < paymentAmount) ||
              (refundAmount !== null && refundAmount < paymentAmount && amountRefunded === null));

          await recordPayment(isPartialRefund ? 'PARTIALLY_REFUNDED' : 'REFUNDED', {
            refundStatus: refund?.status || (isPartialRefund ? 'partial' : 'processed'),
            refundedAt: eventCreatedAt || webhookReceivedAt,
          });

          const isLatestOrSinglePayment = !paymentId || !membership.latestPaymentId || paymentId === membership.latestPaymentId;
          if (!isPartialRefund && isLatestOrSinglePayment) {
            await tx.razorpayMembership.update({
              where: { id: membership.id },
              data: {
                status: 'REFUNDED',
                lastPaymentStatus: 'refunded',
                nextBillingAt: null,
                refundedAt: eventCreatedAt || webhookReceivedAt,
                lastWebhookAt: webhookReceivedAt,
                lastEventAt: nextLastEventAt,
                lastEventType: eventType,
                accessRevokedReason: 'REFUNDED',
              },
            });
            await skipQueuedDeliveriesForMembership(
              tx,
              membership.id,
              'MEMBERSHIP_REFUNDED',
              'Subscription payment was refunded.',
            );
            outcome = 'APPLIED';
          } else {
            outcome = 'APPLIED_RECORD_ONLY';
            note = isPartialRefund ? 'Partial refund recorded without full revocation.' : 'Older payment refund recorded.';
          }
          await finishEvent(outcome, note || undefined);
          return;
        }

        case 'payment.dispute.created':
        case 'payment.dispute.lost':
        case 'payment.dispute.closed': {
          const disputeStatus = dispute?.status?.toLowerCase() || (eventType === 'payment.dispute.lost' ? 'lost' : 'open');
          await recordPayment('DISPUTED', {
            disputeStatus,
            disputedAt: eventCreatedAt || webhookReceivedAt,
          });

          if (eventType === 'payment.dispute.closed' && disputeStatus === 'won') {
            // Closed in merchant's favour; handle identically to won below.
            const canRestore =
              membership.status === 'DISPUTED' &&
              membership.currentPeriodEnd != null &&
              membership.currentPeriodEnd > webhookReceivedAt &&
              !membership.cancelledAt &&
              !membership.refundedAt &&
              !membership.expiredAt;
            if (canRestore) {
              await tx.razorpayMembership.update({
                where: { id: membership.id },
                data: {
                  status: 'ACTIVE',
                  lastPaymentStatus: 'captured',
                  disputedAt: null,
                  accessRevokedReason: null,
                  lastWebhookAt: webhookReceivedAt,
                  lastEventAt: nextLastEventAt,
                  lastEventType: eventType,
                },
              });
            }
            await finishEvent('APPLIED', 'Dispute closed won.');
            return;
          }

          await tx.razorpayMembership.update({
            where: { id: membership.id },
            data: {
              status: 'DISPUTED',
              lastPaymentStatus: 'disputed',
              nextBillingAt: null,
              disputedAt: eventCreatedAt || webhookReceivedAt,
              lastWebhookAt: webhookReceivedAt,
              lastEventAt: nextLastEventAt,
              lastEventType: eventType,
              accessRevokedReason: 'CHARGEBACK',
            },
          });
          await skipQueuedDeliveriesForMembership(
            tx,
            membership.id,
            'MEMBERSHIP_DISPUTED',
            'Subscription suspended due to payment dispute/chargeback.',
          );
          console.warn('[Razorpay webhook] Chargeback/dispute suspended subscription access.', {
            eventId,
            eventType,
            subscriptionId: membership.razorpaySubscriptionId,
          });
          await finishEvent('APPLIED');
          return;
        }

        case 'payment.dispute.won': {
          await recordPayment('CAPTURED', { disputeStatus: 'won' });
          const canRestore =
            membership.status === 'DISPUTED' &&
            membership.currentPeriodEnd != null &&
            membership.currentPeriodEnd > webhookReceivedAt &&
            !membership.cancelledAt &&
            !membership.refundedAt &&
            !membership.expiredAt;
          if (canRestore) {
            await tx.razorpayMembership.update({
              where: { id: membership.id },
              data: {
                status: 'ACTIVE',
                lastPaymentStatus: 'captured',
                disputedAt: null,
                accessRevokedReason: null,
                lastWebhookAt: webhookReceivedAt,
                lastEventAt: nextLastEventAt,
                lastEventType: eventType,
              },
            });
          }
          await finishEvent('APPLIED');
          return;
        }

        default: {
          await finishEvent('IGNORED_UNSUPPORTED');
          return;
        }
      }
    });

    if (activationSyncPayload) {
      await syncWhatsappConsentOnPaidActivation(activationSyncPayload);
    }

    await recordWebhookHealth('RAZORPAY', { success: true, eventType });
    return new Response('Accepted', { status: 200 });
  } catch (error: any) {
    // Razorpay retries a webhook if the same event id has already been stored.
    if (error?.code === 'P2002') {
      await recordWebhookHealth('RAZORPAY', { success: true, eventType });
      return new Response('Accepted', { status: 200 });
    }
    console.error('[Razorpay webhook] Subscription event could not be stored.', {
      eventId,
      eventType,
      message: error?.message || 'unknown error',
    });
    await recordWebhookHealth('RAZORPAY', {
      success: false,
      eventType,
      errorMessage: error?.message || 'Could not process event',
    });
    return new Response('Could not process event', { status: 500 });
  }
}

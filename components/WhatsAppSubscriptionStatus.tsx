import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircleOff,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { Language } from '@/lib/translations';
import { withLocale } from '@/lib/i18n/client-path';

type SubscriptionSummary = {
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

type Props = {
  locale?: Language;
  mode?: 'welcome' | 'settings';
};

function formatDateDisplay(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function getStatePresentation(state: SubscriptionSummary['effectiveState']) {
  switch (state) {
    case 'ACTIVE':
      return {
        label: 'Active — WhatsApp alerts enabled',
        tone: 'border-[#16845B]/30 bg-[#EDF6F2] text-[#0B3B32]',
        description:
          'Your payment is confirmed and WhatsApp result alerts are active through the paid-through date below.',
      };
    case 'AWAITING_CONFIRMATION':
      return {
        label: 'Awaiting payment confirmation',
        tone: 'border-amber-300 bg-amber-50 text-amber-900',
        description:
          'Payment authorization was received, but WhatsApp notifications stay inactive until Razorpay confirms the charge.',
      };
    case 'OPTED_OUT':
      return {
        label: 'WhatsApp alerts stopped (opted out)',
        tone: 'border-[#CBD5CE] bg-[#F7F8F6] text-[#34423B]',
        description:
          'WhatsApp result notifications are turned off for this number. No further WhatsApp messages will be sent unless you opt back in.',
      };
    case 'PAYMENT_PENDING':
      return {
        label: 'Renewal payment pending',
        tone: 'border-amber-300 bg-amber-50 text-amber-900',
        description:
          'A renewal payment has not cleared yet. WhatsApp notifications remain paused until Razorpay confirms payment.',
      };
    case 'HALTED':
      return {
        label: 'Paused — payment failed',
        tone: 'border-rose-200 bg-rose-50 text-rose-800',
        description:
          'Recurring payment retries failed. WhatsApp notifications are inactive until a paid renewal succeeds or a new plan is started.',
      };
    case 'PAUSED':
      return {
        label: 'Subscription paused',
        tone: 'border-[#CBD5CE] bg-[#F7F8F6] text-[#34423B]',
        description: 'Your Razorpay subscription is paused, so WhatsApp notifications are paused.',
      };
    case 'CANCELLED':
      return {
        label: 'Subscription cancelled',
        tone: 'border-[#CBD5CE] bg-[#F7F8F6] text-[#34423B]',
        description: 'This subscription has been cancelled and WhatsApp notifications are inactive.',
      };
    case 'COMPLETED':
      return {
        label: 'Subscription completed',
        tone: 'border-[#CBD5CE] bg-[#F7F8F6] text-[#34423B]',
        description: 'All scheduled billing cycles for this subscription have finished.',
      };
    case 'EXPIRED':
      return {
        label: 'Subscription period ended',
        tone: 'border-[#CBD5CE] bg-[#F7F8F6] text-[#34423B]',
        description: 'Your paid subscription period has ended. Renew or start a plan to continue WhatsApp alerts.',
      };
    case 'REFUNDED':
      return {
        label: 'Refunded — access deactivated',
        tone: 'border-rose-200 bg-rose-50 text-rose-800',
        description: 'This payment was refunded, so WhatsApp result notifications have been deactivated.',
      };
    case 'DISPUTED':
      return {
        label: 'Suspended — payment dispute',
        tone: 'border-rose-200 bg-rose-50 text-rose-800',
        description: 'Access is suspended while a payment chargeback or dispute is open.',
      };
  }
}

export function WhatsAppSubscriptionStatus({ locale = 'en', mode = 'welcome' }: Props) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [optOutBusy, setOptOutBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await fetch('/api/whatsapp/subscription-status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => null);
      if (response.ok && json) {
        setAuthenticated(Boolean(json.authenticated));
        setSubscription(json.subscription ?? null);
      }
    } catch {
      // Keep last known view cleanly without throwing in the browser.
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!authenticated || !subscription || subscription.effectiveState !== 'AWAITING_CONFIRMATION') {
      return;
    }
    let polls = 0;
    const timer = window.setInterval(() => {
      polls += 1;
      if (polls > 12) {
        window.clearInterval(timer);
        return;
      }
      loadStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [authenticated, subscription, loadStatus]);

  const handleSessionOptOut = async () => {
    setOptOutBusy(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/whatsapp/opt-out', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success) {
        throw new Error(json?.error || 'Could not stop WhatsApp alerts.');
      }
      setFeedback({
        kind: 'success',
        text: json.message || 'WhatsApp result alerts have been stopped immediately.',
      });
      await loadStatus(true);
    } catch (error: any) {
      setFeedback({
        kind: 'error',
        text: error?.message || 'Could not stop WhatsApp alerts right now.',
      });
    } finally {
      setOptOutBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#DCE7DF] bg-[#F7FAF8] p-5 text-sm text-[#57635E]">
        <span className="inline-flex items-center gap-2 font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[#0B5D45]" />
          Checking subscription status…
        </span>
      </div>
    );
  }

  if (!authenticated || !subscription) {
    if (mode === 'settings') return null;
    return (
      <div className="rounded-2xl border border-[#E2E7E3] bg-[#F7F8F6] p-5 space-y-2 text-sm text-[#57635E]">
        <p className="font-bold text-[#17201D]">No active checkout session found on this browser</p>
        <p>
          WhatsApp result alerts require both explicit opt-in and confirmed Razorpay payment. You can start a plan on{' '}
          <a href={withLocale('/checkout', locale)} className="font-bold text-[#0B5D45] underline">
            WhatsApp subscription checkout
          </a>{' '}
          or stop alerts anytime from{' '}
          <a href={withLocale('/notification-settings', locale)} className="font-bold text-[#0B5D45] underline">
            Notification Settings
          </a>
          .
        </p>
      </div>
    );
  }

  const presentation = getStatePresentation(subscription.effectiveState);
  const paidThroughDate = formatDateDisplay(subscription.currentPeriodEnd);

  return (
    <section
      aria-label="WhatsApp subscription status"
      className="rounded-2xl border border-[#DCE7DF] bg-white p-5 sm:p-6 space-y-4 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0B3B32]">
            <ShieldCheck className="h-4 w-4 text-[#16845B]" />
            Subscription Status
          </span>
          <h2 className="text-lg font-extrabold text-[#17201D]">
            {subscription.planName}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => loadStatus(false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8E0DB] bg-white px-3 py-1.5 text-xs font-semibold text-[#34423B] hover:bg-[#F7F8F6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className={`rounded-xl border p-4 space-y-1.5 ${presentation.tone}`}>
        <div className="flex items-center gap-2 text-sm font-bold">
          {subscription.effectiveState === 'ACTIVE' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : subscription.effectiveState === 'AWAITING_CONFIRMATION' || subscription.effectiveState === 'PAYMENT_PENDING' ? (
            <Clock className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{presentation.label}</span>
        </div>
        <p className="text-xs leading-5 opacity-90">{presentation.description}</p>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F8F6] p-3">
          <dt className="font-semibold text-[#5F6B66]">Razorpay status</dt>
          <dd className="mt-1 font-bold text-[#17201D]">{subscription.status}</dd>
        </div>
        <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F8F6] p-3">
          <dt className="font-semibold text-[#5F6B66]">Paid through</dt>
          <dd className="mt-1 font-bold text-[#17201D]">
            {paidThroughDate || 'Pending confirmation'}
          </dd>
        </div>
        <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F8F6] p-3">
          <dt className="font-semibold text-[#5F6B66]">WhatsApp consent</dt>
          <dd className="mt-1 font-bold text-[#17201D]">
            {subscription.whatsappOptedIn ? 'Opted in' : 'Stopped (opted out)'}
          </dd>
        </div>
      </dl>

      {subscription.lastDelivery?.label && (
        <div className="rounded-xl border border-[#E2E7E3] bg-[#FAFBF9] px-4 py-3 text-xs text-[#46514B]">
          <span className="font-bold text-[#17201D]">Latest WhatsApp delivery:</span>{' '}
          {subscription.lastDelivery.label}
          {subscription.lastDelivery.readAt
            ? ` (${formatDateDisplay(subscription.lastDelivery.readAt)})`
            : subscription.lastDelivery.deliveredAt
              ? ` (${formatDateDisplay(subscription.lastDelivery.deliveredAt)})`
              : ''}
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className={`rounded-xl border p-3 text-xs font-semibold ${
            feedback.kind === 'success'
              ? 'border-[#16845B]/30 bg-[#16845B]/10 text-[#16845B]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="flex flex-col gap-3 border-t border-[#E2E7E3] pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-[#5F6B66]">
          WhatsApp alerts require opt-in and can be stopped anytime by clicking Stop alerts, using{' '}
          <a href={withLocale('/notification-settings', locale)} className="font-semibold text-[#0B5D45] underline">
            Notification Settings
          </a>
          , or replying <strong>STOP</strong> on WhatsApp.
        </p>

        {subscription.whatsappOptedIn && (
          <button
            type="button"
            disabled={optOutBusy}
            onClick={handleSessionOptOut}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
          >
            {optOutBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircleOff className="h-3.5 w-3.5" />}
            Stop WhatsApp alerts
          </button>
        )}
      </div>
    </section>
  );
}

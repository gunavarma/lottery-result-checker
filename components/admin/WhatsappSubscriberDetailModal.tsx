import React, { useCallback, useEffect, useState } from 'react';
import { SendOfficialResultModal } from '@/components/admin/SendOfficialResultModal';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';

type SubscriberDetailResponse = {
  success: boolean;
  subscriber: {
    id: string;
    maskedPhone: string;
    canRevealPhone: boolean;
    customerName: string | null;
    customerEmail: string | null;
    source?: 'RAZORPAY' | 'MANUAL';
    razorpayCustomerId: string | null;
    razorpaySubscriptionId: string | null;
    adminNote?: string | null;
    createdByAdmin?: string | null;
    planCode: string;
    planName: string;
    status: string;
    latestPaymentId: string | null;
    lastPaymentStatus: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    nextBillingAt: string | null;
    whatsappOptedIn: boolean;
    consentedAt: string | null;
    whatsappOptedOutAt: string | null;
    consentStatusLabel: string;
    accessRevokedReason: string | null;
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
    createdAt: string;
    lastWebhookAt: string | null;
    lastEventType: string | null;
  };
  deliveries: Array<{
    id: string;
    drawId: string;
    drawNumber: string;
    drawDate: string;
    lotteryName: string;
    drawOfficial: boolean;
    hasOfficialPdf: boolean;
    status: string;
    triggerType: string;
    parentDeliveryId: string | null;
    initiatedBy: string | null;
    initiationReason: string | null;
    providerStatus: string | null;
    providerMessageId: string | null;
    statusLabel: string | null;
    skipExplanation: string | null;
    attemptCount: number;
    manualRetryCount: number;
    sentAt: string | null;
    deliveredAt: string | null;
    readAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: string;
    retryableSafely: boolean;
    canExceptionalResend: boolean;
  }>;
  timeline: Array<{
    id: string;
    category: 'SUBSCRIPTION' | 'WEBHOOK' | 'PAYMENT' | 'CONSENT' | 'DELIVERY' | 'ADMIN';
    title: string;
    detail: string;
    status: string;
    timestamp: string;
  }>;
};

type Props = {
  membershipId: string;
  onClose: () => void;
  onUnauthorized: () => void;
  onSelectForManualSend: (membershipId: string) => void;
  onMutated: () => void;
};

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Unavailable';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Unavailable';
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WhatsappSubscriberDetailModal({
  membershipId,
  onClose,
  onUnauthorized,
  onSelectForManualSend,
  onMutated,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SubscriberDetailResponse | null>(null);
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
  const [revealBusy, setRevealBusy] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSendModal, setShowSendModal] = useState(false);

  // Exceptional resend modal state
  const [resendTargetId, setResendTargetId] = useState<string | null>(null);
  const [resendAcknowledgeDup, setResendAcknowledgeDup] = useState(false);
  const [resendConfirmFinal, setResendConfirmFinal] = useState(false);
  const [resendReason, setResendReason] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/whatsapp-subscribers/${encodeURIComponent(membershipId)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load subscriber detail.');
      }
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Could not load subscriber detail.');
    } finally {
      setLoading(false);
    }
  }, [membershipId, onUnauthorized]);

  useEffect(() => {
    setRevealedPhone(null);
    setConfirmReveal(false);
    loadDetail();
    return () => {
      setRevealedPhone(null);
    };
  }, [loadDetail]);

  const handleRevealPhone = async () => {
    if (!confirmReveal) return;
    setRevealBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/whatsapp-subscribers/${encodeURIComponent(membershipId)}/reveal-phone`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, reason: 'Admin subscriber detail inspection' }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not reveal WhatsApp number.');
      }
      setRevealedPhone(data.phone);
      setConfirmReveal(false);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not reveal number.' });
    } finally {
      setRevealBusy(false);
    }
  };

  const handleSafeRetry = async (deliveryId: string) => {
    setActionBusyId(deliveryId);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/whatsapp-deliveries', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryId }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Safe retry rejected.');
      }
      setFeedback({ type: 'success', text: 'Failed delivery safely re-queued for dispatch.' });
      await loadDetail();
      onMutated();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Safe retry failed.' });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExceptionalResend = async () => {
    if (!resendTargetId || !resendAcknowledgeDup || !resendConfirmFinal || resendReason.trim().length < 3) {
      return;
    }
    setActionBusyId(resendTargetId);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/whatsapp-send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'EXCEPTIONAL_RESEND',
          deliveryId: resendTargetId,
          confirmDuplicateWarning: true,
          confirmResend: true,
          reason: resendReason.trim(),
        }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Exceptional resend was rejected.');
      }
      setFeedback({
        type: 'success',
        text: 'Linked exceptional resend record created and dispatched while preserving the original delivery.',
      });
      setResendTargetId(null);
      setResendAcknowledgeDup(false);
      setResendConfirmFinal(false);
      setResendReason('');
      await loadDetail();
      onMutated();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Exceptional resend failed.' });
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-end bg-[#10201D]/60"
      role="dialog"
      aria-modal="true"
      aria-label="Subscriber timeline detail"
    >
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-white shadow-2xl dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E7E3] bg-[#0B3B32] px-6 py-4 text-white dark:border-slate-800 dark:bg-slate-950">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#F0D58E]">Subscriber Detail</p>
            <h3 className="text-lg font-extrabold">
              {detail ? detail.subscriber.maskedPhone : 'Loading subscriber…'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setRevealedPhone(null);
              onClose();
            }}
            aria-label="Close subscriber detail"
            className="rounded-lg border border-white/20 p-2 text-white hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#68736E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0B3B32]" />
              Loading subscriber history…
            </div>
          ) : error || !detail ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              {error || 'Subscriber could not be loaded.'}
            </div>
          ) : (
            <>
              {feedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                    feedback.type === 'success'
                      ? 'border-[#16845B]/30 bg-[#16845B]/10 text-[#16845B]'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Identity + Ephemeral Phone Reveal */}
              <div className="rounded-2xl border border-[#E2E7E3] bg-[#F7F7F4] p-5 space-y-4 dark:border-slate-800 dark:bg-slate-950/70">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#5F6B66] dark:text-slate-400">WhatsApp Number</div>
                    <div className="font-mono text-base font-extrabold text-[#17201D] dark:text-slate-100">
                      {revealedPhone || detail.subscriber.maskedPhone}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {revealedPhone ? (
                      <button
                        type="button"
                        onClick={() => setRevealedPhone(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0DB] bg-white px-3 py-1.5 text-xs font-bold text-[#17201D] hover:bg-[#F7F8F6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        Hide number
                      </button>
                    ) : detail.subscriber.canRevealPhone ? (
                      <div className="flex items-center gap-2 rounded-lg border border-[#D8E0DB] bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#34423B]">
                          <input
                            type="checkbox"
                            checked={confirmReveal}
                            onChange={(e) => setConfirmReveal(e.target.checked)}
                            className="accent-[#0B3B32]"
                          />
                          Confirm reveal
                        </label>
                        <button
                          type="button"
                          disabled={!confirmReveal || revealBusy}
                          onClick={handleRevealPhone}
                          className="inline-flex items-center gap-1 rounded bg-[#0B3B32] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-40"
                        >
                          <Eye className="h-3 w-3" />
                          {revealBusy ? 'Decrypting…' : 'Reveal'}
                        </button>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      disabled={!detail.subscriber.eligible}
                      onClick={() => setShowSendModal(true)}
                      title={
                        detail.subscriber.eligible
                          ? 'Send an official published draw to this subscriber'
                          : detail.subscriber.eligibilitySummary
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#16845B] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send official result
                    </button>
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">Subscriber name</dt>
                    <dd className="mt-0.5 font-bold text-[#17201D] dark:text-slate-100">
                      {detail.subscriber.customerName || 'Not provided'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">Subscriber email</dt>
                    <dd className="mt-0.5 font-bold text-[#17201D] break-all dark:text-slate-100">
                      {detail.subscriber.customerEmail || 'Not provided'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">
                      {detail.subscriber.source === 'MANUAL' ? 'Subscription type' : 'Razorpay subscription'}
                    </dt>
                    <dd className="mt-0.5 font-mono font-bold text-[#17201D] dark:text-slate-100">
                      {detail.subscriber.source === 'MANUAL' ? (
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                            Manual
                          </span>
                          <span className="text-xs font-normal text-[#5F6B66] dark:text-slate-400">
                            {detail.subscriber.createdByAdmin ? `Added by ${detail.subscriber.createdByAdmin}` : 'No Razorpay ID'}
                          </span>
                        </span>
                      ) : (
                        detail.subscriber.razorpaySubscriptionId || 'Unavailable'
                      )}
                    </dd>
                    {detail.subscriber.adminNote && (
                      <p className="mt-1 text-[11px] font-sans text-[#5F6B66] dark:text-slate-400">
                        Note: {detail.subscriber.adminNote}
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">Plan & Status</dt>
                    <dd className="mt-0.5 font-bold text-[#17201D] dark:text-slate-100">
                      {detail.subscriber.planName} · {detail.subscriber.status}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">Paid through</dt>
                    <dd className="mt-0.5 font-bold text-[#17201D] dark:text-slate-100">
                      {formatDateTime(detail.subscriber.currentPeriodEnd)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[#5F6B66] dark:text-slate-400">Next billing date</dt>
                    <dd className="mt-0.5 font-bold text-[#17201D] dark:text-slate-100">
                      {detail.subscriber.nextBillingAt ? formatDateTime(detail.subscriber.nextBillingAt) : 'Unavailable'}
                    </dd>
                  </div>
                </dl>

                <div
                  className={`rounded-xl border p-3 text-xs ${
                    detail.subscriber.eligible
                      ? 'border-[#16845B]/30 bg-[#EDF6F2] text-[#0B3B32]'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <div className="font-bold">
                    {detail.subscriber.eligible ? 'Eligible for WhatsApp result sends' : 'Currently ineligible for WhatsApp result sends'}
                  </div>
                  <div className="mt-0.5">
                    {detail.subscriber.eligibilitySummary} · Consent: <strong>{detail.subscriber.consentStatusLabel}</strong>
                  </div>
                </div>
              </div>

              {/* Exceptional Resend confirmation banner */}
              {resendTargetId && (
                <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3 text-xs dark:border-amber-700 dark:bg-amber-950/40">
                  <div className="flex items-start gap-2 font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      Duplicate-message warning: Meta already accepted the original delivery.
                      Exceptional resend keeps the original delivery row intact and creates a linked resend attempt.
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="Required reason for exceptional resend (min 3 characters)"
                    value={resendReason}
                    onChange={(e) => setResendReason(e.target.value)}
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <label className="flex items-center gap-2 text-amber-950">
                    <input
                      type="checkbox"
                      checked={resendAcknowledgeDup}
                      onChange={(e) => setResendAcknowledgeDup(e.target.checked)}
                    />
                    I understand this subscriber may receive a duplicate WhatsApp message.
                  </label>
                  <label className="flex items-center gap-2 text-amber-950">
                    <input
                      type="checkbox"
                      checked={resendConfirmFinal}
                      onChange={(e) => setResendConfirmFinal(e.target.checked)}
                    />
                    Confirm exceptional resend now.
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={
                        !resendAcknowledgeDup ||
                        !resendConfirmFinal ||
                        resendReason.trim().length < 3 ||
                        actionBusyId === resendTargetId
                      }
                      onClick={handleExceptionalResend}
                      className="rounded-lg bg-amber-700 px-3 py-1.5 font-bold text-white disabled:opacity-40"
                    >
                      {actionBusyId === resendTargetId ? 'Sending…' : 'Create linked resend'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResendTargetId(null);
                        setResendAcknowledgeDup(false);
                        setResendConfirmFinal(false);
                        setResendReason('');
                      }}
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Deliveries for this subscriber */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#5F6B66] dark:text-slate-400">
                  Official Draw Messages ({detail.deliveries.length})
                </h4>
                {detail.deliveries.length === 0 ? (
                  <p className="rounded-xl border border-[#E2E7E3] p-4 text-xs text-[#68736E] dark:border-slate-800 dark:text-slate-400">
                    No official result messages have been queued for this subscriber yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.deliveries.map((del) => (
                      <div key={del.id} className="rounded-xl border border-[#E2E7E3] bg-white p-4 text-xs space-y-2 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#17201D] dark:text-slate-100">
                            {del.lotteryName} {del.drawNumber}
                            <span className="ml-2 rounded bg-[#F1F4F2] px-2 py-0.5 text-[10px] font-semibold text-[#0B3B32] dark:bg-slate-800 dark:text-emerald-300">
                              {del.triggerType}
                            </span>
                            {del.parentDeliveryId && (
                              <span className="ml-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                Linked resend of {del.parentDeliveryId.slice(0, 8)}…
                              </span>
                            )}
                          </div>
                          <span className="font-bold text-[#0B3B32] dark:text-emerald-300">
                            {del.statusLabel || del.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5F6B66] dark:text-slate-400">
                          <span>Attempts: {del.attemptCount}</span>
                          {del.providerMessageId && <span className="font-mono">Meta ID: {del.providerMessageId}</span>}
                          {del.sentAt && <span>Sent: {formatDateTime(del.sentAt)}</span>}
                          {del.deliveredAt && <span>Delivered: {formatDateTime(del.deliveredAt)}</span>}
                          {del.readAt && <span>Read: {formatDateTime(del.readAt)}</span>}
                        </div>

                        {del.skipExplanation && (
                          <p className="rounded-lg bg-[#F7F8F6] px-3 py-2 text-[11px] text-[#34423B] dark:bg-slate-800/80 dark:text-slate-300">
                            {del.skipExplanation}
                          </p>
                        )}
                        {(del.errorCode || del.errorMessage) && del.status !== 'SKIPPED' && (
                          <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                            {del.errorCode}: {del.errorMessage}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {del.retryableSafely && (
                            <button
                              type="button"
                              disabled={actionBusyId === del.id}
                              onClick={() => handleSafeRetry(del.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B32] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#16845B]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Safe retry
                            </button>
                          )}
                          {del.canExceptionalResend && (
                            <button
                              type="button"
                              onClick={() => {
                                setResendTargetId(del.id);
                                setResendAcknowledgeDup(false);
                                setResendConfirmFinal(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Exceptional resend…
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chronological Timeline */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#5F6B66] dark:text-slate-400">
                  Lifecycle & Event Timeline ({detail.timeline.length})
                </h4>
                <div className="space-y-2 border-l-2 border-[#DCE7DF] pl-4 dark:border-slate-700">
                  {detail.timeline.map((item) => (
                    <div key={item.id} className="relative rounded-xl border border-[#E2E7E3] bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#17201D] dark:text-slate-100">{item.title}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#68736E]">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(item.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5F6B66] dark:text-slate-400">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {showSendModal && detail && (
        <SendOfficialResultModal
          membershipId={detail.subscriber.id}
          maskedPhone={detail.subscriber.maskedPhone}
          subscriberLabel={detail.subscriber.customerName || detail.subscriber.planName}
          onClose={() => setShowSendModal(false)}
          onUnauthorized={onUnauthorized}
          onSent={() => {
            void loadDetail();
            onMutated();
          }}
        />
      )}
    </div>
  );
}

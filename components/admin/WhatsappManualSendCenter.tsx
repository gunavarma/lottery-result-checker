import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  Loader2,
  Send,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';

type PreFlightResponse = {
  success: boolean;
  senderConfigured: boolean;
  adminTestConfigured: boolean;
  draws: Array<{
    id: string;
    drawNumber: string;
    drawDate: string;
    lotteryName: string;
    hasHttpsPdf: boolean;
    sourceDocumentUrl: string | null;
  }>;
  selectedDraw: {
    id: string;
    drawNumber: string;
    drawDate: string;
    lotteryName: string;
    hasHttpsPdf: boolean;
    sourceDocumentUrl: string | null;
  } | null;
  preview: {
    templateName: string;
    language: string;
    filename: string;
    pdfUrl: string;
    bodyParameters: Array<{ index: number; label: string; value: string }>;
  } | null;
  preflight: {
    drawId: string;
    drawNumber: string;
    hasHttpsPdf: boolean;
    totalEvaluated: number;
    eligibleToSendCount: number;
    safeRetryCount: number;
    alreadyAcceptedOrQueuedCount: number;
    skippedCount: number;
    skipSummary: Array<{ reason: string; count: number }>;
    singleExistingDelivery: { id: string; status: string; providerMessageId: string | null } | null;
  } | null;
};

type ActiveCustomerOption = {
  id: string;
  maskedPhone: string;
  customerName: string | null;
  source?: 'RAZORPAY' | 'MANUAL';
  planName: string;
  status: string;
  eligible: boolean;
};

type Props = {
  initialMembershipId?: string | null;
  onClearInitialMembership: () => void;
  onUnauthorized: () => void;
  onSent: () => void;
};

export function WhatsappManualSendCenter({
  initialMembershipId,
  onClearInitialMembership,
  onUnauthorized,
  onSent,
}: Props) {
  const [drawId, setDrawId] = useState<string>('');
  const [targetScope, setTargetScope] = useState<'SINGLE_SUBSCRIBER' | 'ALL_ELIGIBLE'>(
    initialMembershipId ? 'SINGLE_SUBSCRIBER' : 'ALL_ELIGIBLE',
  );
  const [membershipId, setMembershipId] = useState<string>(initialMembershipId || '');
  const [reason, setReason] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmTestSend, setConfirmTestSend] = useState(false);
  const [loading, setLoading] = useState(true);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [activeCustomers, setActiveCustomers] = useState<ActiveCustomerOption[]>([]);
  const [sending, setSending] = useState(false);
  const [testSending, setTestSending] = useState(false);
  const [data, setData] = useState<PreFlightResponse | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (initialMembershipId) {
      setMembershipId(initialMembershipId);
      setTargetScope('SINGLE_SUBSCRIBER');
      setConfirmSend(false);
    }
  }, [initialMembershipId]);

  const loadPreflight = useCallback(async (requestedDrawId?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      const chosenDraw = requestedDrawId ?? drawId;
      if (chosenDraw) params.set('drawId', chosenDraw);
      if (targetScope === 'SINGLE_SUBSCRIBER' && membershipId.trim()) {
        params.set('membershipId', membershipId.trim());
      }
      const response = await fetch(`/api/admin/whatsapp-send?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const json = (await response.json()) as PreFlightResponse;
      if (!response.ok || !json.success) {
        throw new Error((json as any).error || 'Could not load send preview.');
      }
      setData(json);
      if (!chosenDraw && json.selectedDraw) {
        setDrawId(json.selectedDraw.id);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not load Send Alert page.' });
    } finally {
      setLoading(false);
    }
  }, [drawId, targetScope, membershipId, onUnauthorized]);

  useEffect(() => {
    void loadPreflight();
  }, [loadPreflight]);

  const loadActiveCustomers = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const response = await fetch(
        '/api/admin/whatsapp-subscribers?status=ACTIVE&eligibility=ELIGIBLE&limit=100',
        {
          credentials: 'same-origin',
          cache: 'no-store',
        },
      );
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) return;
      const json = (await response.json()) as {
        success?: boolean;
        subscribers?: ActiveCustomerOption[];
      };
      if (json.success && Array.isArray(json.subscribers)) {
        setActiveCustomers(json.subscribers);
      }
    } catch {
      // Keep list empty on transient error
    } finally {
      setCustomersLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadActiveCustomers();
  }, [loadActiveCustomers]);

  const handleManualSend = async () => {
    if (!data?.selectedDraw || !confirmSend) return;
    setSending(true);
    setFeedback(null);
    try {
      const body =
        targetScope === 'SINGLE_SUBSCRIBER'
          ? {
              mode: 'SINGLE_SUBSCRIBER',
              drawId: data.selectedDraw.id,
              membershipId: membershipId.trim(),
              confirm: true,
              reason: reason.trim() || undefined,
            }
          : {
              mode: 'ALL_ELIGIBLE',
              drawId: data.selectedDraw.id,
              confirm: true,
              reason: reason.trim() || undefined,
            };

      const response = await fetch('/api/admin/whatsapp-send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || 'Could not send alert.');
      }
      setConfirmSend(false);
      setReason('');
      setFeedback({
        type: 'success',
        text:
          targetScope === 'SINGLE_SUBSCRIBER'
            ? `Alert sent: ${json.dispatchResult?.sent || 0} accepted, ${json.dispatchResult?.failed || 0} failed, ${json.dispatchResult?.skipped || 0} skipped.`
            : `Alerts finished: ${json.eligibleCount} ready, ${json.dispatchResult?.sent || 0} accepted, ${json.skippedCount} skipped.`,
      });
      await loadPreflight(data.selectedDraw.id);
      onSent();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not send alert.' });
    } finally {
      setSending(false);
    }
  };

  const handleAdminTestSend = async () => {
    if (!data?.selectedDraw || !confirmTestSend) return;
    setTestSending(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/whatsapp-send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ADMIN_TEST',
          drawId: data.selectedDraw.id,
          confirm: true,
        }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || 'Test message failed.');
      }
      setConfirmTestSend(false);
      setFeedback({
        type: 'success',
        text: `Test alert sent to ${json.maskedRecipient}.`,
      });
      onSent();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Test message failed.' });
    } finally {
      setTestSending(false);
    }
  };

  const canSubmit =
    confirmSend &&
    !sending &&
    Boolean(data?.senderConfigured) &&
    Boolean(data?.preflight?.hasHttpsPdf) &&
    (data?.preflight?.eligibleToSendCount ?? 0) > 0 &&
    (targetScope !== 'SINGLE_SUBSCRIBER' || Boolean(membershipId.trim()));

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-[#16845B]/30 bg-[#16845B]/10 text-[#16845B] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left: Choose Draw & Audience */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                1
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-[#17201D] dark:text-white">
                  Choose Draw & Audience
                </h3>
                <p className="text-xs text-[#5F6B66] dark:text-slate-400">
                  Only official published draws with a valid PDF can be sent.
                </p>
              </div>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-[#0B3B32] dark:text-emerald-400" />}
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="font-bold text-[#17201D] dark:text-slate-200">Official Published Draw</span>
            <select
              value={drawId}
              onChange={(e) => {
                setDrawId(e.target.value);
                setConfirmSend(false);
                void loadPreflight(e.target.value);
              }}
              className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3.5 py-2.5 text-xs font-semibold text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
            >
              {data?.draws.map((d) => (
                <option key={d.id} value={d.id} disabled={!d.hasHttpsPdf}>
                  {d.lotteryName} — {d.drawNumber} ({d.drawDate.slice(0, 10)}) {!d.hasHttpsPdf ? '— Missing PDF' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 text-xs">
            <span className="block font-bold text-[#17201D] dark:text-slate-200">Who should receive this alert?</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTargetScope('ALL_ELIGIBLE');
                  setConfirmSend(false);
                  onClearInitialMembership();
                }}
                className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-left transition-all ${
                  targetScope === 'ALL_ELIGIBLE'
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-[#E2E7E3] bg-[#F7F7F4] text-[#17201D] hover:bg-[#EDF2EE] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                <div>
                  <span className="block font-bold">All ready customers</span>
                  <span className="block text-[11px] opacity-80">Active, paid & opted in</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTargetScope('SINGLE_SUBSCRIBER');
                  setConfirmSend(false);
                }}
                className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-left transition-all ${
                  targetScope === 'SINGLE_SUBSCRIBER'
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-[#E2E7E3] bg-[#F7F7F4] text-[#17201D] hover:bg-[#EDF2EE] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <User className="h-4 w-4 shrink-0" />
                <div>
                  <span className="block font-bold">One customer</span>
                  <span className="block text-[11px] opacity-80">Choose an active customer</span>
                </div>
              </button>
            </div>
          </div>

          {targetScope === 'SINGLE_SUBSCRIBER' && (
            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-[#17201D] dark:text-slate-200">
                Select Active Customer
              </span>
              {customersLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3.5 py-2.5 text-xs text-[#5F6B66] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading active customers…
                </div>
              ) : activeCustomers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D8E0DB] bg-[#F7F7F4] px-3.5 py-2.5 text-xs text-[#5F6B66] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
                  No active customers are ready to receive WhatsApp alerts yet.
                </div>
              ) : (
                <select
                  value={membershipId}
                  onChange={(e) => {
                    setMembershipId(e.target.value);
                    setConfirmSend(false);
                  }}
                  className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3.5 py-2.5 text-xs font-semibold text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
                >
                  <option value="">— Choose an active customer —</option>
                  {activeCustomers.map((customer) => {
                    const labelParts = [
                      customer.customerName ? `${customer.customerName} (${customer.maskedPhone})` : customer.maskedPhone,
                      customer.source === 'MANUAL' ? 'Manual' : customer.planName,
                    ];
                    return (
                      <option key={customer.id} value={customer.id}>
                        {labelParts.join(' · ')}
                      </option>
                    );
                  })}
                </select>
              )}
            </label>
          )}

          <label className="block space-y-1.5 text-xs">
            <span className="font-bold text-[#17201D] dark:text-slate-200">
              Note <span className="font-normal text-[#68736E] dark:text-slate-400">(optional, saved in log)</span>
            </span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Sent after official PDF verified"
              className="w-full rounded-xl border border-[#D8E0DB] bg-white px-3.5 py-2.5 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
            />
          </label>
        </div>

        {/* Right: WhatsApp-style Message Preview */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                2
              </span>
              <h3 className="text-sm font-extrabold text-[#17201D] dark:text-white">
                Message Preview
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-[#0B3B32] dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Approved template
            </span>
          </div>

          {data?.preview ? (
            <div className="rounded-2xl bg-[#E8F1EC] p-4 dark:bg-slate-950">
              <div className="rounded-2xl rounded-tl-sm bg-white p-4 shadow-xs space-y-3 text-xs dark:bg-slate-800">
                <a
                  href={data.preview.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-xl border border-[#DCE7DF] bg-[#F7FAF8] p-2.5 font-bold text-[#0B3B32] hover:bg-[#EDF6F2] dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                    <FileText className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{data.preview.filename}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
                </a>

                <dl className="space-y-2">
                  {data.preview.bodyParameters.map((param) => (
                    <div key={param.index} className="text-xs">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">
                        {param.label}
                      </dt>
                      <dd className="font-medium text-[#17201D] dark:text-slate-100">{param.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="pt-2 border-t border-slate-100 text-[10px] text-[#68736E] flex justify-between dark:border-slate-700 dark:text-slate-400">
                  <span className="font-mono">{data.preview.templateName}</span>
                  <span>{data.preview.language}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              Pick an official draw with a valid HTTPS PDF to see the message preview.
            </div>
          )}
        </div>
      </div>

      {/* Step 3: Check & Send */}
      {data?.preflight && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
              3
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-[#17201D] dark:text-white">
                Check & Send
              </h3>
              <p className="text-xs text-[#5F6B66] dark:text-slate-400">
                Duplicate sends and opted-out customers are automatically skipped.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F9F8] p-4 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Checked</span>
              <p className="mt-1 text-2xl font-extrabold text-[#17201D] font-tabular dark:text-white">{data.preflight.totalEvaluated}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Will Send</span>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700 font-tabular dark:text-emerald-300">{data.preflight.eligibleToSendCount}</p>
            </div>
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F9F8] p-4 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Will Skip</span>
              <p className="mt-1 text-2xl font-extrabold text-[#17201D] font-tabular dark:text-white">{data.preflight.skippedCount}</p>
            </div>
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F9F8] p-4 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Already Sent</span>
              <p className="mt-1 text-2xl font-extrabold text-[#17201D] font-tabular dark:text-white">{data.preflight.alreadyAcceptedOrQueuedCount}</p>
            </div>
          </div>

          {data.preflight.skipSummary.length > 0 && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs space-y-1 dark:border-amber-900/50 dark:bg-amber-950/30">
              <p className="font-bold text-amber-950 dark:text-amber-200">Why some customers will be skipped</p>
              <ul className="list-disc pl-5 text-amber-900/90 dark:text-amber-200/80">
                {data.preflight.skipSummary.map((item) => (
                  <li key={item.reason}>
                    <strong>{item.count}</strong> — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E7E3] pt-4 text-xs dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-[#17201D] dark:text-slate-200">
              <input
                type="checkbox"
                checked={confirmSend}
                onChange={(e) => setConfirmSend(e.target.checked)}
                className="h-4 w-4 accent-[#0B3B32] dark:accent-emerald-500"
              />
              <span>
                Send this official draw alert to <strong>{data.preflight.eligibleToSendCount}</strong> ready customer(s)
              </span>
            </label>

            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleManualSend}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0B3B32] px-6 text-[13px] font-semibold text-white shadow-sm shadow-[#0B3B32]/20 transition-colors hover:bg-[#16654E] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sending ? 'Sending…' : 'Send Alerts Now'}
            </button>
          </div>
        </div>
      )}

      {/* Optional Self-Test */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
        <div className="flex items-center gap-2 font-extrabold text-[#17201D] dark:text-white">
          <FlaskConical className="h-4 w-4 text-[#0B3B32] dark:text-emerald-400" />
          Send a test to my own number
        </div>
        {data?.adminTestConfigured ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[#34423B] dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmTestSend}
                onChange={(e) => setConfirmTestSend(e.target.checked)}
                className="accent-[#0B3B32] dark:accent-emerald-500"
              />
              Send the selected draw to your configured admin test WhatsApp number.
            </label>
            <button
              type="button"
              disabled={!confirmTestSend || testSending || !data?.selectedDraw?.hasHttpsPdf || !data?.senderConfigured}
              onClick={handleAdminTestSend}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B3B32] bg-white px-4 py-2 font-bold text-[#0B3B32] hover:bg-[#EDF6F2] disabled:opacity-40 dark:border-emerald-500/60 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-slate-700"
            >
              {testSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send test
            </button>
          </div>
        ) : (
          <p className="text-[#5F6B66] dark:text-slate-400">
            Not set up yet. Add <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">ADMIN_WHATSAPP_TEST_NUMBER</code> in your server settings to test sends on your own phone.
          </p>
        )}
      </div>
    </div>
  );
}

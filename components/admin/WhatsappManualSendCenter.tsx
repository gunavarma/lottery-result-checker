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
        throw new Error((json as any).error || 'Could not load send pre-flight.');
      }
      setData(json);
      if (!chosenDraw && json.selectedDraw) {
        setDrawId(json.selectedDraw.id);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not load manual send center.' });
    } finally {
      setLoading(false);
    }
  }, [drawId, targetScope, membershipId, onUnauthorized]);

  useEffect(() => {
    loadPreflight();
  }, [loadPreflight]);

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
        throw new Error(json.error || 'Manual send was rejected.');
      }
      setConfirmSend(false);
      setReason('');
      setFeedback({
        type: 'success',
        text:
          targetScope === 'SINGLE_SUBSCRIBER'
            ? `Manual dispatch completed (${json.dispatchResult?.sent || 0} accepted by Meta, ${json.dispatchResult?.failed || 0} failed, ${json.dispatchResult?.skipped || 0} skipped).`
            : `Bulk dispatch finished: ${json.eligibleCount} eligible queued, ${json.dispatchResult?.sent || 0} accepted by Meta, ${json.skippedCount} skipped.`,
      });
      await loadPreflight(data.selectedDraw.id);
      onSent();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Manual send failed.' });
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
        throw new Error(json.error || 'Admin test send failed.');
      }
      setConfirmTestSend(false);
      setFeedback({
        type: 'success',
        text: `Approved template test accepted by Meta for ${json.maskedRecipient}${json.providerMessageId ? ` (${json.providerMessageId})` : ''}.`,
      });
      onSent();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Admin test send failed.' });
    } finally {
      setTestSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-[#16845B]/30 bg-[#16845B]/10 text-[#16845B]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Target & Draw Selection */}
        <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#17201D] dark:text-slate-100">1. Select Official Draw & Audience</h3>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-[#0B3B32]" />}
          </div>

          <label className="block space-y-1.5 text-xs font-bold text-[#17201D] dark:text-slate-200">
            <span>Official Published Draw (HTTPS PDF required)</span>
            <select
              value={drawId}
              onChange={(e) => {
                setDrawId(e.target.value);
                setConfirmSend(false);
                loadPreflight(e.target.value);
              }}
              className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2.5 text-xs font-medium text-[#17201D] dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              {data?.draws.map((d) => (
                <option key={d.id} value={d.id} disabled={!d.hasHttpsPdf}>
                  {d.lotteryName} {d.drawNumber} ({d.drawDate.slice(0, 10)}) {!d.hasHttpsPdf ? '— Missing HTTPS PDF' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 text-xs">
            <span className="block font-bold text-[#17201D] dark:text-slate-200">Audience</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetScope('ALL_ELIGIBLE');
                  setConfirmSend(false);
                  onClearInitialMembership();
                }}
                className={`rounded-xl border px-3 py-2.5 font-bold ${
                  targetScope === 'ALL_ELIGIBLE'
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-[#E2E7E3] bg-[#F7F7F4] text-[#17201D]'
                }`}
              >
                All eligible subscribers
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetScope('SINGLE_SUBSCRIBER');
                  setConfirmSend(false);
                }}
                className={`rounded-xl border px-3 py-2.5 font-bold ${
                  targetScope === 'SINGLE_SUBSCRIBER'
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-[#E2E7E3] bg-[#F7F7F4] text-[#17201D]'
                }`}
              >
                One subscriber
              </button>
            </div>
          </div>

          {targetScope === 'SINGLE_SUBSCRIBER' && (
            <label className="block space-y-1.5 text-xs font-bold text-[#17201D] dark:text-slate-200">
              <span>Subscriber Membership ID (select from Subscriber Directory or paste ID)</span>
              <input
                type="text"
                value={membershipId}
                onChange={(e) => {
                  setMembershipId(e.target.value);
                  setConfirmSend(false);
                }}
                placeholder="cm..."
                className="w-full rounded-xl border border-[#D8E0DB] bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          )}

          <label className="block space-y-1.5 text-xs font-bold text-[#17201D] dark:text-slate-200">
            <span>Operator note / reason (stored in non-PII audit log)</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Verified official gazette dispatch"
              className="w-full rounded-xl border border-[#D8E0DB] bg-white px-3 py-2.5 text-xs font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        {/* Right: Approved Template Preview */}
        <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#17201D] dark:text-slate-100">2. Approved Template & Official PDF Preview</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF6F2] px-2.5 py-0.5 text-[10px] font-bold text-[#0B3B32] dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Approved template only
            </span>
          </div>

          {data?.preview ? (
            <div className="space-y-3 rounded-xl border border-[#DCE7DF] bg-[#F7FAF8] p-4 text-xs dark:border-slate-800 dark:bg-slate-950/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#0B3B32]">
                  {data.preview.templateName} ({data.preview.language})
                </span>
                <a
                  href={data.preview.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-[#0B3B32] underline"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {data.preview.filename}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <dl className="space-y-2">
                {data.preview.bodyParameters.map((param) => (
                  <div key={param.index} className="rounded-lg bg-white p-2.5 border border-[#E2E7E3] dark:bg-slate-900 dark:border-slate-800">
                    <dt className="text-[10px] font-bold uppercase text-[#5F6B66] dark:text-slate-400">
                      {`{{${param.index}}}`} {param.label}
                    </dt>
                    <dd className="mt-0.5 font-medium text-[#17201D] dark:text-slate-200">{param.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              Select an official draw with a valid HTTPS official PDF to preview the template.
            </div>
          )}
        </div>
      </div>

      {/* 3. Pre-Flight Summary & Explicit Confirmation */}
      {data?.preflight && (
        <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
          <h3 className="text-sm font-extrabold text-[#17201D] dark:text-slate-100">3. Eligibility & Deduplication Summary</h3>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F7F4] p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[#5F6B66] dark:text-slate-400">Evaluated</div>
              <div className="mt-1 text-lg font-extrabold text-[#17201D] dark:text-slate-100">{data.preflight.totalEvaluated}</div>
            </div>
            <div className="rounded-xl border border-[#16845B]/30 bg-[#EDF6F2] p-3 dark:border-emerald-700/50 dark:bg-emerald-950/40">
              <div className="text-[#0B3B32]">Eligible to send</div>
              <div className="mt-1 text-lg font-extrabold text-[#0B3B32] dark:text-emerald-300">{data.preflight.eligibleToSendCount}</div>
            </div>
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F7F4] p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[#5F6B66] dark:text-slate-400">Will be skipped</div>
              <div className="mt-1 text-lg font-extrabold text-[#17201D] dark:text-slate-100">{data.preflight.skippedCount}</div>
            </div>
            <div className="rounded-xl border border-[#E2E7E3] bg-[#F7F7F4] p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[#5F6B66] dark:text-slate-400">Already accepted / queued</div>
              <div className="mt-1 text-lg font-extrabold text-[#17201D] dark:text-slate-100">{data.preflight.alreadyAcceptedOrQueuedCount}</div>
            </div>
          </div>

          {data.preflight.skipSummary.length > 0 && (
            <div className="rounded-xl border border-[#E2E7E3] bg-[#FAFAF8] p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-bold text-[#17201D] dark:text-slate-100">Skip reasons summary</div>
              <ul className="list-disc pl-5 text-[#5F6B66] dark:text-slate-400">
                {data.preflight.skipSummary.map((item) => (
                  <li key={item.reason}>
                    <strong>{item.count}</strong> — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E7E3] pt-4 text-xs dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#17201D] dark:text-slate-200">
              <input
                type="checkbox"
                checked={confirmSend}
                onChange={(e) => setConfirmSend(e.target.checked)}
                className="h-4 w-4 accent-[#0B3B32]"
              />
              <span>
                Confirm server eligibility re-check and send approved template to{' '}
                <strong>{data.preflight.eligibleToSendCount}</strong> eligible subscriber(s)
              </span>
            </label>

            <button
              type="button"
              disabled={
                !confirmSend ||
                sending ||
                !data.senderConfigured ||
                !data.preflight.hasHttpsPdf ||
                data.preflight.eligibleToSendCount === 0 ||
                (targetScope === 'SINGLE_SUBSCRIBER' && !membershipId.trim())
              }
              onClick={handleManualSend}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0B3B32] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#16845B] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sending ? 'Dispatching…' : 'Confirm & Send Approved Template'}
            </button>
          </div>
        </div>
      )}

      {/* 4. Admin Self-Test Send */}
      <div className="rounded-2xl border border-[#E2E7E3] bg-[#F7F7F4] p-5 text-xs space-y-3 dark:border-slate-800 dark:bg-slate-950/70">
        <div className="flex items-center gap-2 font-extrabold text-[#17201D] dark:text-slate-100">
          <FlaskConical className="h-4 w-4 text-[#0B3B32]" />
          Send test to my own number
        </div>
        {data?.adminTestConfigured ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[#34423B] dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmTestSend}
                onChange={(e) => setConfirmTestSend(e.target.checked)}
                className="accent-[#0B3B32]"
              />
              Send the selected official draw template to the configured <code>ADMIN_WHATSAPP_TEST_NUMBER</code>.
            </label>
            <button
              type="button"
              disabled={!confirmTestSend || testSending || !data?.selectedDraw?.hasHttpsPdf || !data?.senderConfigured}
              onClick={handleAdminTestSend}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B3B32] bg-white px-4 py-2 font-bold text-[#0B3B32] hover:bg-[#EDF6F2] disabled:opacity-40 dark:border-emerald-500/60 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-slate-700"
            >
              {testSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send test to my own number
            </button>
          </div>
        ) : (
          <p className="text-[#5F6B66] dark:text-slate-400">
            Disabled: set <code>ADMIN_WHATSAPP_TEST_NUMBER</code> on the server to enable self-testing with the approved template.
          </p>
        )}
      </div>
    </div>
  );
}

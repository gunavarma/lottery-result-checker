import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Send,
  X,
} from 'lucide-react';

type DrawOption = {
  id: string;
  drawNumber: string;
  drawDate: string;
  lotteryName: string;
  hasHttpsPdf: boolean;
  sourceDocumentUrl: string | null;
};

type PreFlightResponse = {
  success: boolean;
  senderConfigured: boolean;
  draws: DrawOption[];
  selectedDraw: DrawOption | null;
  preflight: {
    eligibleToSendCount: number;
    alreadyAcceptedOrQueuedCount: number;
    skippedCount: number;
    skipSummary: Array<{ reason: string; count: number }>;
    singleExistingDelivery: {
      id: string;
      status: string;
      providerMessageId: string | null;
    } | null;
  } | null;
};

type Props = {
  membershipId: string;
  maskedPhone: string;
  subscriberLabel?: string | null;
  onClose: () => void;
  onUnauthorized: () => void;
  onSent: () => void;
};

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

function statusBadge(status: string): { label: string; className: string } {
  const s = status.toUpperCase();
  if (s === 'DELIVERED' || s === 'READ') {
    return {
      label: s === 'READ' ? 'Delivered (Read)' : 'Delivered',
      className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    };
  }
  if (s === 'ACCEPTED' || s === 'SENT') {
    return {
      label: 'Accepted',
      className: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    };
  }
  if (s === 'QUEUED' || s === 'SENDING') {
    return {
      label: 'Queued',
      className: 'bg-[#EEF3F0] text-[#455A50] dark:bg-[#13221C] dark:text-[#A6BEB3]',
    };
  }
  if (s === 'SKIPPED') {
    return {
      label: 'Skipped',
      className: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    };
  }
  return {
    label: 'Failed',
    className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  };
}

export function SendOfficialResultModal({
  membershipId,
  maskedPhone,
  subscriberLabel,
  onClose,
  onUnauthorized,
  onSent,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [draws, setDraws] = useState<DrawOption[]>([]);
  const [selectedDrawId, setSelectedDrawId] = useState('');
  const [senderConfigured, setSenderConfigured] = useState(false);
  const [preflight, setPreflight] = useState<PreFlightResponse['preflight']>(null);

  const [step, setStep] = useState<'select' | 'confirm' | 'result'>('select');
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultStatus, setResultStatus] = useState<{
    status: string;
    drawLabel: string;
    providerMessageId?: string | null;
    errorMessage?: string | null;
  } | null>(null);

  const loadPreFlight = useCallback(
    async (drawId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ membershipId });
        if (drawId) params.set('drawId', drawId);
        const response = await fetch(`/api/admin/whatsapp-send?${params.toString()}`, {
          credentials: 'same-origin',
        });
        if (response.status === 401) {
          onUnauthorized();
          return;
        }
        const data = (await response.json()) as PreFlightResponse & { error?: string };
        if (!response.ok || !data.success) {
          setError(data.error || 'Could not load official draws.');
          return;
        }
        const validDraws = (data.draws || []).filter((d) => d.hasHttpsPdf);
        setDraws(validDraws);
        setSenderConfigured(Boolean(data.senderConfigured));
        setPreflight(data.preflight || null);
        if (!drawId) {
          const defaultId =
            data.selectedDraw?.hasHttpsPdf ? data.selectedDraw.id : validDraws[0]?.id || '';
          setSelectedDrawId(defaultId);
        }
      } catch {
        setError('Network error while loading official draws.');
      } finally {
        setLoading(false);
      }
    },
    [membershipId, onUnauthorized],
  );

  useEffect(() => {
    void loadPreFlight();
  }, [loadPreFlight]);

  const selectedDraw = draws.find((d) => d.id === selectedDrawId) || null;
  const blockedDuplicate = Boolean(
    preflight?.alreadyAcceptedOrQueuedCount && preflight.alreadyAcceptedOrQueuedCount > 0,
  );
  const cannotSend =
    !selectedDraw ||
    !senderConfigured ||
    !preflight ||
    preflight.eligibleToSendCount === 0 ||
    blockedDuplicate;

  const handleSelectDraw = (nextId: string) => {
    setSelectedDrawId(nextId);
    setConfirmed(false);
    setError(null);
    if (nextId) void loadPreFlight(nextId);
  };

  const handleSend = async () => {
    if (!selectedDraw || !confirmed) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/whatsapp-send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          mode: 'SINGLE_SUBSCRIBER',
          drawId: selectedDraw.id,
          membershipId,
          confirm: true,
          reason: 'Manual send from subscriber panel',
        }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || 'Could not send official result.');
        return;
      }
      setResultStatus({
        status: data.deliveryStatus || 'QUEUED',
        drawLabel: `${selectedDraw.lotteryName} (${selectedDraw.drawNumber})`,
        providerMessageId: data.providerMessageId || null,
        errorMessage: data.errorMessage || null,
      });
      setStep('result');
      onSent();
    } catch {
      setError('Network error while sending WhatsApp message.');
    } finally {
      setSending(false);
    }
  };

  const badge = resultStatus ? statusBadge(resultStatus.status) : null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-official-result-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6ECE9] bg-white shadow-2xl dark:border-[#1D3029] dark:bg-[#101B17]">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E6ECE9] bg-white/95 px-5 py-4 text-[#0E1F19] backdrop-blur-md dark:border-[#1D3029] dark:bg-[#101B17]/95 dark:text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
              <Send className="h-4 w-4" />
            </span>
            <div>
              <h3 id="send-official-result-title" className="text-base font-extrabold tracking-tight">
                Send Official Result
              </h3>
              <p className="font-mono text-xs text-[#6B7F76] dark:text-[#8BA399]">
                To {maskedPhone}{subscriberLabel ? ` · ${subscriberLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#D7E0DC] p-1.5 text-[#4E635A] hover:bg-[#F4F7F6] dark:border-[#243B32] dark:text-[#A6BEB3] dark:hover:bg-[#13221C]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === 'result' && resultStatus && badge ? (
            <div className="py-4 space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <p className="text-base font-extrabold text-[#0E1F19] dark:text-white">
                  Result dispatch finished
                </p>
                <p className="text-xs text-[#6B7F76] dark:text-slate-400">
                  {resultStatus.drawLabel} → <span className="font-mono font-bold">{maskedPhone}</span>
                </p>
                <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${badge.className}`}>
                  Status: {badge.label}
                </span>
                {resultStatus.errorMessage && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">
                    {resultStatus.errorMessage}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#0B875B] px-5 py-2 text-sm font-bold text-white hover:bg-[#096F4B] dark:bg-[#0B875B] dark:hover:bg-[#0FA16D]"
              >
                Done
              </button>
            </div>
          ) : step === 'confirm' && selectedDraw ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-bold">Real WhatsApp message warning</p>
                  <p className="mt-0.5 text-xs">
                    Sending will deliver a real WhatsApp message using the approved official result template.
                  </p>
                </div>
              </div>

              <dl className="rounded-xl border border-[#E6ECE9] bg-[#F4F7F6] p-4 space-y-2 dark:border-[#1D3029] dark:bg-[#0B1411]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B7F76] dark:text-slate-400">Recipient</dt>
                  <dd className="font-mono font-bold text-[#0E1F19] dark:text-white">{maskedPhone}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B7F76] dark:text-slate-400">Draw</dt>
                  <dd className="font-bold text-[#0E1F19] dark:text-white">
                    {selectedDraw.lotteryName} ({selectedDraw.drawNumber})
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B7F76] dark:text-slate-400">Draw date</dt>
                  <dd className="font-semibold text-[#0E1F19] dark:text-white">
                    {formatShortDate(selectedDraw.drawDate)}
                  </dd>
                </div>
              </dl>

              <label className="flex items-start gap-2.5 rounded-xl border border-[#D7E0DC] bg-[#F7FAF8] p-3 cursor-pointer dark:border-[#243B32] dark:bg-[#0B1411]">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#0B875B] dark:accent-[#00C471]"
                />
                <span className="text-[#0E1F19] dark:text-slate-200">
                  I confirm sending <strong>{selectedDraw.drawNumber}</strong> to <strong>{maskedPhone}</strong>.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6ECE9] dark:border-[#1D3029]">
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  disabled={sending}
                  className="rounded-lg border border-[#D7E0DC] bg-white px-4 py-2 font-bold text-[#0E1F19] hover:bg-[#F4F7F6] disabled:opacity-50 dark:border-[#243B32] dark:bg-[#13221C] dark:text-[#D5E6DE] dark:hover:bg-[#1A2D25]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!confirmed || sending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B875B] px-5 py-2 font-bold text-white hover:bg-[#096F4B] disabled:opacity-40 dark:bg-[#0B875B] dark:hover:bg-[#0FA16D]"
                >
                  {sending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Send now
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {!loading && !senderConfigured && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  WhatsApp sender credentials are not configured yet. Sending is disabled.
                </div>
              )}

              {loading && draws.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-8 text-[#6B7F76] dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading official draws…
                </div>
              ) : draws.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-[#6B7F76] dark:border-[#243B32] dark:text-slate-400">
                  No official published draws with a valid HTTPS PDF are available.
                </div>
              ) : (
                <>
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#0E1F19] dark:text-slate-200">
                      Choose an official published draw
                    </span>
                    <select
                      value={selectedDrawId}
                      onChange={(e) => handleSelectDraw(e.target.value)}
                      className="w-full rounded-xl border border-[#D7E0DC] bg-[#F4F7F6] px-3 py-2.5 text-xs font-medium text-[#0E1F19] focus:border-[#0B875B] focus:outline-hidden dark:border-[#243B32] dark:bg-[#0B1411] dark:text-white"
                    >
                      {draws.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.lotteryName} — {d.drawNumber} ({formatShortDate(d.drawDate)})
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedDraw?.sourceDocumentUrl && (
                    <a
                      href={selectedDraw.sourceDocumentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0B875B] underline dark:text-emerald-400"
                    >
                      View official HTTPS PDF
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}

                  {blockedDuplicate && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                      <strong>Duplicate prevented:</strong> this draw is already queued or accepted by WhatsApp for this subscriber.
                    </div>
                  )}

                  {!blockedDuplicate && preflight && preflight.skippedCount > 0 && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
                      <strong>Cannot send:</strong> {preflight.skipSummary[0]?.reason || 'Subscriber is not eligible.'}
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6ECE9] dark:border-[#1D3029]">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#D7E0DC] bg-white px-4 py-2 font-bold text-[#0E1F19] hover:bg-[#F4F7F6] dark:border-[#243B32] dark:bg-[#13221C] dark:text-[#D5E6DE] dark:hover:bg-[#1A2D25]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cannotSend || loading}
                  onClick={() => {
                    setConfirmed(false);
                    setError(null);
                    setStep('confirm');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B875B] px-5 py-2 font-bold text-white hover:bg-[#096F4B] disabled:opacity-40 dark:bg-[#0B875B] dark:hover:bg-[#0FA16D]"
                >
                  Continue
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

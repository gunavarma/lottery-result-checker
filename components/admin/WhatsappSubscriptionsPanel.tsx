import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';

type DeliveryRow = {
  id: string;
  status: string;
  providerStatus: string | null;
  providerStatusAt: string | null;
  providerMessageId: string | null;
  attemptCount: number;
  manualRetryCount: number;
  nextAttemptAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  draw: {
    id: string;
    drawNumber: string;
    drawDate: string;
    lotteryName: string;
    hasOfficialPdf: boolean;
  };
  membership: {
    id: string;
    planCode: string;
    status: string;
    currentPeriodEnd: string | null;
    whatsappOptedOutAt: string | null;
    accessRevokedReason: string | null;
    eligibleNow: boolean;
    ineligibleReason: string | null;
  };
  retryableSafely: boolean;
};

type WebhookEventRow = {
  id: string;
  eventId: string;
  eventType: string;
  subscriptionId: string | null;
  paymentId: string | null;
  eventCreatedAt: string | null;
  outcome: string | null;
  note: string | null;
  createdAt: string;
};

export function WhatsappSubscriptionsPanel({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [senderConfigured, setSenderConfigured] = useState(false);
  const [membershipCounts, setMembershipCounts] = useState<Record<string, number>>({});
  const [deliveryCounts, setDeliveryCounts] = useState<Record<string, number>>({});
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventRow[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const response = await fetch(`/api/admin/whatsapp-deliveries${qs}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load WhatsApp delivery status.');
      }
      setSenderConfigured(Boolean(data.senderConfigured));
      setMembershipCounts(data.membershipCounts || {});
      setDeliveryCounts(data.deliveryCounts || {});
      setDeliveries(data.deliveries || []);
      setWebhookEvents(data.webhookEvents || []);
    } catch (error: any) {
      setFeedback({ type: 'error', text: error?.message || 'Failed to load operational status.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onUnauthorized]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSafeRetry = async (deliveryId: string) => {
    setRetryingId(deliveryId);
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
        throw new Error(data.error || 'Safe retry was rejected.');
      }
      setFeedback({
        type: 'success',
        text: 'Delivery re-queued safely for the next dispatcher batch (only allowed because Meta never accepted it).',
      });
      await loadStatus();
    } catch (error: any) {
      setFeedback({ type: 'error', text: error?.message || 'Could not queue safe retry.' });
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E7E3] pb-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#17201D]">WhatsApp Subscriptions & Deliveries</h2>
          <p className="text-xs text-[#68736E]">
            Privacy-safe operational monitor. Phone numbers are never shown; retries refuse rows already accepted by Meta.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
              senderConfigured ? 'bg-[#16845B]/10 text-[#16845B]' : 'bg-amber-100 text-amber-900'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {senderConfigured ? 'Sender credentials configured' : 'Sender credentials incomplete'}
          </span>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="p-2.5 rounded-xl bg-white border border-[#E2E7E3] hover:bg-[#F7F7F4] text-[#17201D] transition-colors disabled:opacity-40"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#0B3B32]' : ''}`} />
          </button>
        </div>
      </div>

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

      {/* Summary counts */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E]">Memberships by status</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(membershipCounts).length === 0 ? (
              <span className="text-xs text-[#68736E]">No memberships recorded yet.</span>
            ) : (
              Object.entries(membershipCounts).map(([status, count]) => (
                <span key={status} className="rounded-lg border border-[#E2E7E3] bg-[#F7F7F4] px-2.5 py-1 text-xs font-bold text-[#17201D]">
                  {status}: {count}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E]">Delivery queue by status</h3>
          <div className="flex flex-wrap gap-2">
            {['', 'QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'].map((filter) => (
              <button
                key={filter || 'ALL'}
                type="button"
                onClick={() => setStatusFilter(filter)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                  statusFilter === filter
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white'
                    : 'border-[#E2E7E3] bg-[#F7F7F4] text-[#17201D] hover:bg-[#EAEFEA]'
                }`}
              >
                {filter || 'ALL'}
                {filter ? `: ${deliveryCounts[filter] ?? 0}` : ''}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Deliveries Table */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white">
        <div className="border-b border-[#E2E7E3] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#68736E]">
          Recent Result Deliveries ({deliveries.length})
        </div>
        {deliveries.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#68736E]">No delivery records match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F4] text-[#5F6B66]">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Draw</th>
                  <th className="px-4 py-2.5 font-bold">Membership</th>
                  <th className="px-4 py-2.5 font-bold">Queue / Provider</th>
                  <th className="px-4 py-2.5 font-bold">Meta Message ID</th>
                  <th className="px-4 py-2.5 font-bold">Attempts / Error</th>
                  <th className="px-4 py-2.5 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7E3]">
                {deliveries.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAFAF8]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#17201D]">{item.draw.drawNumber}</div>
                      <div className="text-[11px] text-[#68736E]">{item.draw.lotteryName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#17201D]">
                        {item.membership.planCode} • {item.membership.status}
                      </div>
                      <div className="text-[11px] text-[#68736E]">
                        {item.membership.eligibleNow
                          ? 'Eligible'
                          : `Ineligible (${item.membership.ineligibleReason})`}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-[#17201D]">{item.status}</span>
                      {item.providerStatus && (
                        <div className="text-[11px] text-[#68736E]">Meta: {item.providerStatus}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#34423B]">
                      {item.providerMessageId ? item.providerMessageId.slice(0, 22) + (item.providerMessageId.length > 22 ? '…' : '') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div>
                        Attempts: {item.attemptCount}
                        {item.manualRetryCount > 0 ? ` (manual: ${item.manualRetryCount})` : ''}
                      </div>
                      {(item.errorCode || item.errorMessage) && (
                        <div className="max-w-xs truncate text-[11px] text-rose-700" title={item.errorMessage || ''}>
                          {item.errorCode}: {item.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.retryableSafely ? (
                        <button
                          type="button"
                          disabled={retryingId === item.id}
                          onClick={() => handleSafeRetry(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#16845B] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {retryingId === item.id ? 'Retrying…' : 'Safe retry'}
                        </button>
                      ) : item.providerMessageId ? (
                        <span className="text-[11px] font-semibold text-[#68736E]">Accepted by Meta</span>
                      ) : (
                        <span className="text-[11px] text-[#68736E]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Razorpay Webhook Audit */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white">
        <div className="border-b border-[#E2E7E3] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#68736E]">
          Recent Razorpay Webhook Events ({webhookEvents.length})
        </div>
        {webhookEvents.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#68736E]">No Razorpay webhook events logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F4] text-[#5F6B66]">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Event</th>
                  <th className="px-4 py-2.5 font-bold">Subscription</th>
                  <th className="px-4 py-2.5 font-bold">Outcome</th>
                  <th className="px-4 py-2.5 font-bold">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7E3]">
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-[#17201D]">{ev.eventType}</div>
                      <div className="font-mono text-[10px] text-[#68736E]">{ev.eventId}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#34423B]">
                      {ev.subscriptionId || ev.paymentId || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-[#17201D]">{ev.outcome || 'APPLIED'}</span>
                      {ev.note && <div className="text-[11px] text-[#68736E]">{ev.note}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-[#68736E]">
                      {new Date(ev.createdAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

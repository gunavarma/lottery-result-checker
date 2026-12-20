import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AddManualSubscriberModal } from '@/components/admin/AddManualSubscriberModal';
import { SendOfficialResultModal } from '@/components/admin/SendOfficialResultModal';
import { WhatsappSubscriberDetailModal } from '@/components/admin/WhatsappSubscriberDetailModal';
import { WhatsappManualSendCenter } from '@/components/admin/WhatsappManualSendCenter';
import type { SubscriberDirectoryRow } from '@/lib/whatsapp/admin-center';

type DeliveryRow = {
  id: string;
  status: string;
  triggerType: string;
  parentDeliveryId: string | null;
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
  canExceptionalResend: boolean;
  retryReason: string;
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

type AuditRow = {
  id: string;
  actionType: string;
  initiatedBy: string;
  drawId: string | null;
  membershipId: string | null;
  deliveryId: string | null;
  targetScope: string;
  eligibleCount: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  outcome: string;
  reason: string | null;
  createdAt: string;
};

type HealthSummary = {
  senderConfigured: boolean;
  encryptionConfigured: boolean;
  razorpayConfigured: boolean;
  metaWebhookConfigured: boolean;
  adminTestConfigured: boolean;
  lastRazorpayWebhookAt: string | null;
  lastRazorpayEventType: string | null;
  lastMetaWebhookAt: string | null;
  lastMetaEventType: string | null;
};

type MonthlyUsage = {
  monthLabel: string;
  sentOrAcceptedCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  quota: number | null;
  planQuotas: Record<string, number> | null;
};

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unavailable';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never recorded';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function WhatsappSubscriptionsPanel({
  onUnauthorized,
  initialSubTab = 'directory',
  onSubTabChange,
}: {
  onUnauthorized: () => void;
  initialSubTab?: 'directory' | 'send' | 'deliveries';
  onSubTabChange?: (tab: 'directory' | 'send' | 'deliveries') => void;
}) {
  const [subTab, setSubTabState] = useState<'directory' | 'send' | 'deliveries'>(initialSubTab);

  useEffect(() => {
    setSubTabState(initialSubTab);
  }, [initialSubTab]);

  const setSubTab = useCallback(
    (next: 'directory' | 'send' | 'deliveries') => {
      setSubTabState(next);
      onSubTabChange?.(next);
    },
    [onSubTabChange]
  );
  const [loading, setLoading] = useState(true);
  const [dirLoading, setDirLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Operational state
  const [senderConfigured, setSenderConfigured] = useState(false);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyUsage | null>(null);
  const [membershipCounts, setMembershipCounts] = useState<Record<string, number>>({});
  const [deliveryCounts, setDeliveryCounts] = useState<Record<string, number>>({});
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventRow[]>([]);
  const [recentAudits, setRecentAudits] = useState<AuditRow[]>([]);

  // Directory state
  const [searchQuery, setSearchQuery] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('ALL');
  const [eligibilityFilter, setEligibilityFilter] = useState('ALL');
  const [messageStatusFilter, setMessageStatusFilter] = useState('ALL');
  const [subscribers, setSubscribers] = useState<SubscriberDirectoryRow[]>([]);
  const [subscriberTotal, setSubscriberTotal] = useState(0);

  // Modals / cross-tab links
  const [selectedMembershipId, setSelectedMembershipId] = useState<string | null>(null);
  const [sendTargetMembershipId, setSendTargetMembershipId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [quickSendTarget, setQuickSendTarget] = useState<{
    id: string;
    maskedPhone: string;
    label: string | null;
  } | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOperationalStatus = useCallback(async () => {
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
      setHealth(data.health || null);
      setMonthlyUsage(data.monthlyUsage || null);
      setMembershipCounts(data.membershipCounts || {});
      setDeliveryCounts(data.deliveryCounts || {});
      setDeliveries(data.deliveries || []);
      setWebhookEvents(data.webhookEvents || []);
      setRecentAudits(data.recentAudits || []);
    } catch (error: any) {
      setFeedback({ type: 'error', text: error?.message || 'Failed to load operational status.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onUnauthorized]);

  const loadDirectory = useCallback(async () => {
    setDirLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (subStatusFilter !== 'ALL') params.set('status', subStatusFilter);
      if (eligibilityFilter !== 'ALL') params.set('eligibility', eligibilityFilter);
      if (messageStatusFilter !== 'ALL') params.set('messageStatus', messageStatusFilter);

      const response = await fetch(`/api/admin/whatsapp-subscribers?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load subscriber directory.');
      }
      setSubscribers(data.subscribers || []);
      setSubscriberTotal(Number(data.total || 0));
    } catch (error: any) {
      setFeedback({ type: 'error', text: error?.message || 'Could not load subscriber directory.' });
    } finally {
      setDirLoading(false);
    }
  }, [searchQuery, subStatusFilter, eligibilityFilter, messageStatusFilter, onUnauthorized]);

  useEffect(() => {
    loadOperationalStatus();
  }, [loadOperationalStatus]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const refreshAll = useCallback(() => {
    loadOperationalStatus();
    loadDirectory();
  }, [loadOperationalStatus, loadDirectory]);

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
      refreshAll();
    } catch (error: any) {
      setFeedback({ type: 'error', text: error?.message || 'Could not queue safe retry.' });
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Clean top status bar — technical details tucked behind toggle */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                subTab === 'directory' ? 'bg-[#0B3B32] text-white dark:bg-emerald-600' : 'bg-white border border-[#E2E7E3] text-[#17201D] hover:bg-[#F7F7F4] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="h-4 w-4" />
              Customers ({subscriberTotal})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('send')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                subTab === 'send' ? 'bg-[#0B3B32] text-white dark:bg-emerald-600' : 'bg-white border border-[#E2E7E3] text-[#17201D] hover:bg-[#F7F7F4] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Send className="h-4 w-4" />
              Send Alert
            </button>
            <button
              type="button"
              onClick={() => setSubTab('deliveries')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                subTab === 'deliveries' ? 'bg-[#0B3B32] text-white dark:bg-emerald-600' : 'bg-white border border-[#E2E7E3] text-[#17201D] hover:bg-[#F7F7F4] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <RotateCcw className="h-4 w-4" />
              Message Log
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                senderConfigured ? 'bg-[#16845B]/10 text-[#16845B] dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {senderConfigured ? 'Ready to send' : 'Setup needed'}
            </span>
            <button
              type="button"
              onClick={() => setShowTechDetails((prev) => !prev)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {showTechDetails ? 'Hide details' : 'System status'}
            </button>
            <button
              type="button"
              onClick={refreshAll}
              disabled={loading || dirLoading}
              className="p-2 rounded-xl bg-white border border-[#E2E7E3] hover:bg-[#F7F7F4] text-[#17201D] transition-colors disabled:opacity-40 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading || dirLoading ? 'animate-spin text-[#0B3B32] dark:text-emerald-400' : ''}`} />
            </button>
          </div>
        </div>

        <p className="text-xs text-[#68736E] dark:text-slate-400">
          Customer phone numbers are hidden for privacy. Click a customer row to view their full timeline or reveal their number.
        </p>

        {showTechDetails && (
          <div className="grid gap-4 md:grid-cols-3 pt-1">
            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-4 text-xs space-y-2 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="font-bold text-[#17201D] dark:text-slate-100">Connected Services</div>
              <div className="grid grid-cols-1 gap-1.5 text-xs text-[#34423B] dark:text-slate-300">
                <span>WhatsApp sending: <strong>{health?.senderConfigured ? 'Connected' : 'Not set up'}</strong></span>
                <span>Phone privacy lock: <strong>{health?.encryptionConfigured ? 'Connected' : 'Not set up'}</strong></span>
                <span>Razorpay payments: <strong>{health?.razorpayConfigured ? 'Connected' : 'Not set up'}</strong></span>
                <span>Delivery updates: <strong>{health?.metaWebhookConfigured ? 'Connected' : 'Not set up'}</strong></span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-4 text-xs space-y-1.5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="font-bold text-[#17201D] dark:text-slate-100">Last Updates Received</div>
              <div className="text-xs text-[#34423B] dark:text-slate-300">
                <strong>Payments (Razorpay):</strong> {formatDateTime(health?.lastRazorpayWebhookAt || null)}
              </div>
              <div className="text-xs text-[#34423B] dark:text-slate-300">
                <strong>WhatsApp (Meta):</strong> {formatDateTime(health?.lastMetaWebhookAt || null)}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-4 text-xs space-y-1.5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="font-bold text-[#17201D] dark:text-slate-100">
                This Month {monthlyUsage ? `(${monthlyUsage.monthLabel})` : ''}
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-[#17201D] dark:text-slate-200">
                <span>Sent: <strong>{monthlyUsage?.sentOrAcceptedCount ?? 0}</strong></span>
                <span>Delivered: <strong>{monthlyUsage?.deliveredCount ?? 0}</strong></span>
                <span>Read: <strong>{monthlyUsage?.readCount ?? 0}</strong></span>
                <span>Failed: <strong>{monthlyUsage?.failedCount ?? 0}</strong></span>
              </div>
              <div className="text-xs text-[#5F6B66] dark:text-slate-400">
                {monthlyUsage?.quota !== null && monthlyUsage?.quota !== undefined
                  ? `${monthlyUsage.sentOrAcceptedCount} of ${monthlyUsage.quota} monthly limit used`
                  : 'No monthly message limit set.'}
              </div>
            </div>
          </div>
        )}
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

      {/* SUBTAB 1: Subscriber Directory */}
      {subTab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#5F6B66] dark:text-slate-400">
              Showing {subscribers.length} of {subscriberTotal} subscribers
            </p>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#16845B] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add subscriber
            </button>
          </div>
          <div className="grid gap-3 rounded-2xl border border-[#E2E7E3] bg-white p-4 md:grid-cols-4 dark:border-slate-800 dark:bg-slate-900/90">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#68736E]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, phone, email, or payment ID"
                className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] py-2 pl-9 pr-3 text-xs text-[#17201D] dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </label>

            <select
              aria-label="Filter by subscription status"
              value={subStatusFilter}
              onChange={(e) => setSubStatusFilter(e.target.value)}
              className="rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              <option value="ALL">All subscription statuses</option>
              {['ACTIVE', 'AUTHENTICATED', 'CREATED', 'PENDING', 'HALTED', 'PAUSED', 'CANCELLED', 'COMPLETED', 'EXPIRED', 'REFUNDED', 'DISPUTED'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              aria-label="Filter by eligibility"
              value={eligibilityFilter}
              onChange={(e) => setEligibilityFilter(e.target.value)}
              className="rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              <option value="ALL">All eligibility states</option>
              <option value="ELIGIBLE">Eligible only</option>
              <option value="INELIGIBLE">Ineligible only</option>
            </select>

            <select
              aria-label="Filter by latest message status"
              value={messageStatusFilter}
              onChange={(e) => setMessageStatusFilter(e.target.value)}
              className="rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              <option value="ALL">All message statuses</option>
              {['SENT', 'DELIVERED', 'READ', 'FAILED', 'QUEUED', 'SKIPPED', 'NONE'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white dark:border-slate-800 dark:bg-slate-900/90">
            {dirLoading ? (
              <div className="p-8 text-center text-xs text-[#68736E] dark:text-slate-400">Loading subscriber directory…</div>
            ) : subscribers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#68736E] dark:text-slate-400">No subscribers match your search and filters.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F4] text-[#5F6B66] dark:bg-slate-950/80 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-bold">Subscriber</th>
                      <th className="px-4 py-3 font-bold">Subscription & Billing</th>
                      <th className="px-4 py-3 font-bold">Consent & Eligibility</th>
                      <th className="px-4 py-3 font-bold">Period Usage</th>
                      <th className="px-4 py-3 font-bold">Latest Official Draw</th>
                      <th className="px-4 py-3 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E7E3]">
                    {subscribers.map((sub) => (
                      <tr key={sub.id} className="hover:bg-[#FAFAF8] dark:hover:bg-slate-800/60">
                        <td className="px-4 py-3 align-top">
                          <div className="font-mono font-bold text-[#17201D] dark:text-slate-100">{sub.maskedPhone}</div>
                          <div className="text-[11px] text-[#34423B] dark:text-slate-300">
                            Name: {sub.customerName || <span className="text-[#75817B]">Not provided</span>}
                          </div>
                          <div className="text-[11px] text-[#34423B] dark:text-slate-300">
                            Email: {sub.customerEmail || <span className="text-[#75817B]">Not provided</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#17201D] dark:text-slate-100">
                            <span>{sub.planName} · {sub.status}</span>
                            {sub.source === 'MANUAL' && (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                                Manual
                              </span>
                            )}
                          </div>
                          {sub.razorpaySubscriptionId ? (
                            <div className="font-mono text-[11px] text-[#5F6B66] dark:text-slate-400">{sub.razorpaySubscriptionId}</div>
                          ) : (
                            <div className="text-[11px] text-[#5F6B66] dark:text-slate-400">
                              Manually managed{sub.createdByAdmin ? ` · by ${sub.createdByAdmin}` : ''}
                            </div>
                          )}
                          <div className="text-[11px] text-[#5F6B66] dark:text-slate-400">
                            Paid through: {formatShortDate(sub.currentPeriodEnd)}
                          </div>
                          {sub.adminNote && (
                            <div className="mt-0.5 max-w-xs truncate text-[11px] text-[#5F6B66] dark:text-slate-400" title={sub.adminNote}>
                              Note: {sub.adminNote}
                            </div>
                          )}
                          {sub.nextBillingAt && (
                            <div className="text-[11px] text-[#5F6B66] dark:text-slate-400">
                              Next billing: {formatShortDate(sub.nextBillingAt)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-[#17201D] dark:text-slate-100">{sub.consentStatusLabel}</div>
                          <span
                            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              sub.eligible ? 'bg-[#16845B]/10 text-[#16845B] dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {sub.eligible ? 'Eligible' : 'Ineligible'}
                          </span>
                          {!sub.eligible && (
                            <div className="mt-1 max-w-xs text-[11px] text-[#5F6B66]">{sub.eligibilitySummary}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-[11px] text-[#34423B] dark:text-slate-300">
                          <div>Sent: <strong>{sub.currentPeriodStats.sent}</strong> · Deliv: <strong>{sub.currentPeriodStats.delivered}</strong></div>
                          <div>Read: <strong>{sub.currentPeriodStats.read}</strong> · Fail: <strong>{sub.currentPeriodStats.failed}</strong> · Q: <strong>{sub.currentPeriodStats.queued}</strong></div>
                        </td>
                        <td className="px-4 py-3 align-top text-[11px]">
                          {sub.latestDelivery ? (
                            <>
                              <div className="font-bold text-[#17201D] dark:text-slate-100">{sub.latestDelivery.drawNumber}</div>
                              <div className="text-[#5F6B66] dark:text-slate-400">{sub.latestDelivery.label || sub.latestDelivery.status}</div>
                            </>
                          ) : (
                            <span className="text-[#75817B]">No messages yet</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-right">
                          <div className="inline-flex flex-col items-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMembershipId(sub.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D8E0DB] bg-white px-2.5 py-1 text-[11px] font-bold text-[#17201D] hover:bg-[#F7F8F6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                            >
                              <Eye className="h-3 w-3" />
                              Inspect
                            </button>
                            {sub.eligible && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickSendTarget({
                                    id: sub.id,
                                    maskedPhone: sub.maskedPhone,
                                    label: sub.customerName || sub.planName,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B32] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#16845B] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                              >
                                <Send className="h-3 w-3" />
                                Send official result
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: Safe Manual Send */}
      {subTab === 'send' && (
        <WhatsappManualSendCenter
          initialMembershipId={sendTargetMembershipId}
          onClearInitialMembership={() => setSendTargetMembershipId(null)}
          onUnauthorized={onUnauthorized}
          onSent={refreshAll}
        />
      )}

      {/* SUBTAB 3: Deliveries, Retries & Audit */}
      {subTab === 'deliveries' && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900/90">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Memberships by status</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(membershipCounts).length === 0 ? (
                  <span className="text-xs text-[#68736E] dark:text-slate-400">No memberships recorded yet.</span>
                ) : (
                  Object.entries(membershipCounts).map(([status, count]) => (
                    <span key={status} className="rounded-lg border border-[#E2E7E3] bg-[#F7F7F4] px-2.5 py-1 text-xs font-bold text-[#17201D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                      {status}: {count}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900/90">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Delivery queue by status</h3>
              <div className="flex flex-wrap gap-2">
                {['', 'QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'].map((filter) => (
                  <button
                    key={filter || 'ALL'}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                      statusFilter === filter
                        ? 'border-[#0B3B32] bg-[#0B3B32] text-white dark:border-emerald-500 dark:bg-emerald-600'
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

          <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white dark:border-slate-800 dark:bg-slate-900/90">
            <div className="border-b border-[#E2E7E3] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
              Recent Result Deliveries ({deliveries.length})
            </div>
            {deliveries.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#68736E] dark:text-slate-400">No delivery records match this filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F4] text-[#5F6B66] dark:bg-slate-950/80 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Draw</th>
                      <th className="px-4 py-2.5 font-bold">Membership</th>
                      <th className="px-4 py-2.5 font-bold">Queue / Provider</th>
                      <th className="px-4 py-2.5 font-bold">Meta Message ID</th>
                      <th className="px-4 py-2.5 font-bold">Attempts / Error</th>
                      <th className="px-4 py-2.5 font-bold text-right">Retry / Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E7E3]">
                    {deliveries.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAFAF8] dark:hover:bg-slate-800/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#17201D] dark:text-slate-100">{item.draw.drawNumber}</div>
                          <div className="text-[11px] text-[#68736E] dark:text-slate-400">{item.draw.lotteryName} · {item.triggerType}</div>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedMembershipId(item.membership.id)}
                            className="font-semibold text-[#0B3B32] underline dark:text-emerald-300"
                          >
                            {item.membership.planCode} • {item.membership.status}
                          </button>
                          <div className="text-[11px] text-[#68736E] dark:text-slate-400">
                            {item.membership.eligibleNow ? 'Eligible' : `Ineligible (${item.membership.ineligibleReason})`}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#17201D] dark:text-slate-100">{item.status}</span>
                          {item.providerStatus && (
                            <div className="text-[11px] text-[#68736E] dark:text-slate-400">Meta: {item.providerStatus}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#34423B] dark:text-slate-300">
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
                              title={item.retryReason}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#16845B] disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                            >
                              <RotateCcw className="h-3 w-3" />
                              {retryingId === item.id ? 'Retrying…' : 'Safe retry'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#5F6B66] dark:text-slate-400" title={item.retryReason}>
                              {item.providerMessageId ? 'Accepted by Meta' : item.retryReason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Razorpay Webhook Audit */}
            <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white dark:border-slate-800 dark:bg-slate-900/90">
              <div className="border-b border-[#E2E7E3] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
                Recent Razorpay Webhook Events ({webhookEvents.length})
              </div>
              {webhookEvents.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#68736E] dark:text-slate-400">No Razorpay webhook events logged yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F7F4] text-[#5F6B66] dark:bg-slate-950/80 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Event</th>
                        <th className="px-4 py-2.5 font-bold">Subscription</th>
                        <th className="px-4 py-2.5 font-bold">Outcome</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E7E3]">
                      {webhookEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-[#17201D] dark:text-slate-100">{ev.eventType}</div>
                            <div className="font-mono text-[10px] text-[#68736E] dark:text-slate-400">{ev.eventId}</div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-[#34423B] dark:text-slate-300">
                            {ev.subscriptionId || ev.paymentId || '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-semibold text-[#17201D] dark:text-slate-100">{ev.outcome || 'APPLIED'}</span>
                            {ev.note && <div className="text-[11px] text-[#68736E] dark:text-slate-400">{ev.note}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Admin Action Audit */}
            <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white dark:border-slate-800 dark:bg-slate-900/90">
              <div className="border-b border-[#E2E7E3] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
                Admin Action Audit Log ({recentAudits.length})
              </div>
              {recentAudits.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#68736E] dark:text-slate-400">No admin WhatsApp actions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F7F4] text-[#5F6B66] dark:bg-slate-950/80 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Action</th>
                        <th className="px-4 py-2.5 font-bold">Operator</th>
                        <th className="px-4 py-2.5 font-bold">Outcome</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E7E3]">
                      {recentAudits.map((audit) => (
                        <tr key={audit.id}>
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-[#17201D] dark:text-slate-100">{audit.actionType}</div>
                            {audit.reason && <div className="text-[11px] text-[#68736E] dark:text-slate-400">{audit.reason}</div>}
                          </td>
                          <td className="px-4 py-2.5 text-[11px] text-[#34423B] dark:text-slate-300">
                            <div>{audit.initiatedBy}</div>
                            <div className="text-[#68736E] dark:text-slate-400">{formatDateTime(audit.createdAt)}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-semibold text-[#17201D] dark:text-slate-100">{audit.outcome}</span>
                            <div className="text-[11px] text-[#68736E] dark:text-slate-400">
                              Sent: {audit.sentCount} · Skip: {audit.skippedCount} · Fail: {audit.failedCount}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedMembershipId && (
        <WhatsappSubscriberDetailModal
          membershipId={selectedMembershipId}
          onClose={() => setSelectedMembershipId(null)}
          onUnauthorized={onUnauthorized}
          onSelectForManualSend={(id) => {
            setSendTargetMembershipId(id);
            setSubTab('send');
          }}
          onMutated={refreshAll}
        />
      )}

      {showAddModal && (
        <AddManualSubscriberModal
          onClose={() => setShowAddModal(false)}
          onUnauthorized={onUnauthorized}
          onCreated={(maskedPhone) => {
            setFeedback({
              type: 'success',
              text: `Manually added subscriber ${maskedPhone}. Phone number is stored encrypted and masked.`,
            });
            refreshAll();
          }}
        />
      )}

      {quickSendTarget && (
        <SendOfficialResultModal
          membershipId={quickSendTarget.id}
          maskedPhone={quickSendTarget.maskedPhone}
          subscriberLabel={quickSendTarget.label}
          onClose={() => setQuickSendTarget(null)}
          onUnauthorized={onUnauthorized}
          onSent={refreshAll}
        />
      )}
    </div>
  );
}

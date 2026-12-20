import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Eye,
  Mail,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
  X,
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
              className={`inline-flex h-9 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-all ${
                subTab === 'directory' ? 'bg-[#0B3B32] text-white shadow-sm shadow-[#0B3B32]/20 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-1 dark:ring-inset dark:ring-emerald-500/30 dark:shadow-none' : 'bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50 dark:bg-white/[0.03] dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.07]'
              }`}
            >
              <Users className="h-4 w-4" />
              Customers ({subscriberTotal})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('send')}
              className={`inline-flex h-9 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-all ${
                subTab === 'send' ? 'bg-[#0B3B32] text-white shadow-sm shadow-[#0B3B32]/20 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-1 dark:ring-inset dark:ring-emerald-500/30 dark:shadow-none' : 'bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50 dark:bg-white/[0.03] dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.07]'
              }`}
            >
              <Send className="h-4 w-4" />
              Send Alert
            </button>
            <button
              type="button"
              onClick={() => setSubTab('deliveries')}
              className={`inline-flex h-9 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-all ${
                subTab === 'deliveries' ? 'bg-[#0B3B32] text-white shadow-sm shadow-[#0B3B32]/20 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-1 dark:ring-inset dark:ring-emerald-500/30 dark:shadow-none' : 'bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50 dark:bg-white/[0.03] dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.07]'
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

      {/* SUBTAB 1: Subscriber Directory */}
      {subTab === 'directory' && (() => {
        const eligibleOnPage = subscribers.filter((s) => s.eligible).length;
        const manualOnPage = subscribers.filter((s) => s.source === 'MANUAL').length;
        const ineligibleOnPage = subscribers.filter((s) => !s.eligible).length;
        const hasActiveFilters =
          Boolean(searchQuery.trim()) ||
          subStatusFilter !== 'ALL' ||
          eligibilityFilter !== 'ALL' ||
          messageStatusFilter !== 'ALL';

        const clearFilters = () => {
          setSearchQuery('');
          setSubStatusFilter('ALL');
          setEligibilityFilter('ALL');
          setMessageStatusFilter('ALL');
        };

        const getInitials = (sub: SubscriberDirectoryRow) => {
          if (sub.customerName?.trim()) {
            return sub.customerName
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() || '')
              .join('');
          }
          return sub.source === 'MANUAL' ? 'M' : 'KD';
        };

        const getSubStatusPill = (status: string) => {
          if (status === 'ACTIVE') {
            return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';
          }
          if (status === 'PENDING' || status === 'PAUSED' || status === 'AUTHENTICATED' || status === 'CREATED') {
            return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
          }
          return 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300';
        };

        return (
          <div className="space-y-5">
            {/* Compact Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">
                  Total Customers
                </span>
                <p className="mt-1 text-2xl font-extrabold text-[#17201D] font-tabular dark:text-white">
                  {dirLoading && subscribers.length === 0 ? '—' : subscriberTotal}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">
                  Ready for Alerts
                </span>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700 font-tabular dark:text-emerald-400">
                  {dirLoading && subscribers.length === 0 ? '—' : eligibleOnPage}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">
                  Manual Entries
                </span>
                <p className="mt-1 text-2xl font-extrabold text-indigo-700 font-tabular dark:text-indigo-400">
                  {dirLoading && subscribers.length === 0 ? '—' : manualOnPage}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">
                  Needs Attention
                </span>
                <p className="mt-1 text-2xl font-extrabold text-amber-700 font-tabular dark:text-amber-400">
                  {dirLoading && subscribers.length === 0 ? '—' : ineligibleOnPage}
                </p>
              </div>
            </div>

            {/* Search, Filters & Add Subscriber Toolbar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68736E] dark:text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name, phone number, email, or Razorpay ID…"
                    className="h-10 w-full rounded-xl border border-slate-200/80 bg-[#F6F8F7] pl-10 pr-4 text-[13px] font-medium text-[#111816] placeholder:text-[#68736E] focus:border-[#0B3B32] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32]/15 dark:border-white/[0.08] dark:bg-[#090E0D] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-[#090E0D]"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B3B32] px-5 text-[13px] font-semibold text-white shadow-sm shadow-[#0B3B32]/20 transition-colors hover:bg-[#16654E] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  <UserPlus className="h-4 w-4" />
                  Add subscriber
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter by subscription status"
                  value={subStatusFilter}
                  onChange={(e) => setSubStatusFilter(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200/80 bg-[#F6F8F7] px-3 text-[12px] font-semibold text-[#111816] focus:border-[#0B3B32] focus:outline-hidden dark:border-white/[0.08] dark:bg-[#090E0D] dark:text-slate-200"
                >
                  <option value="ALL">Status: All</option>
                  {['ACTIVE', 'AUTHENTICATED', 'CREATED', 'PENDING', 'HALTED', 'PAUSED', 'CANCELLED', 'COMPLETED', 'EXPIRED', 'REFUNDED', 'DISPUTED'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by eligibility"
                  value={eligibilityFilter}
                  onChange={(e) => setEligibilityFilter(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200/80 bg-[#F6F8F7] px-3 text-[12px] font-semibold text-[#111816] focus:border-[#0B3B32] focus:outline-hidden dark:border-white/[0.08] dark:bg-[#090E0D] dark:text-slate-200"
                >
                  <option value="ALL">Alerts: All</option>
                  <option value="ELIGIBLE">Ready to receive</option>
                  <option value="INELIGIBLE">Not eligible</option>
                </select>

                <select
                  aria-label="Filter by latest message status"
                  value={messageStatusFilter}
                  onChange={(e) => setMessageStatusFilter(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200/80 bg-[#F6F8F7] px-3 text-[12px] font-semibold text-[#111816] focus:border-[#0B3B32] focus:outline-hidden dark:border-white/[0.08] dark:bg-[#090E0D] dark:text-slate-200"
                >
                  <option value="ALL">Last message: All</option>
                  {['SENT', 'DELIVERED', 'READ', 'FAILED', 'QUEUED', 'SKIPPED', 'NONE'].map((s) => (
                    <option key={s} value={s}>{s === 'NONE' ? 'No messages yet' : s}</option>
                  ))}
                </select>

                <span className="ml-auto text-xs text-[#5F6B66] dark:text-slate-400">
                  Showing <strong className="text-[#17201D] dark:text-white">{subscribers.length}</strong> of {subscriberTotal}
                </span>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#0B3B32] hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear filters
                  </button>
                )}
              </div>
            </div>

            {/* Directory Surface */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
              {dirLoading ? (
                <div className="divide-y divide-[#E2E7E3] dark:divide-slate-800">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="flex items-center gap-4 p-5 animate-pulse">
                      <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800/60" />
                      </div>
                      <div className="h-8 w-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              ) : subscribers.length === 0 ? (
                <div className="px-6 py-14 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F7F5] text-[#0B3B32] dark:bg-slate-800 dark:text-emerald-400">
                    <Users className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-extrabold text-[#17201D] dark:text-white">
                      {hasActiveFilters ? 'No matching customers found' : 'No customers yet'}
                    </h3>
                    <p className="mx-auto max-w-sm text-xs text-[#5F6B66] dark:text-slate-400">
                      {hasActiveFilters
                        ? 'Try adjusting your search or clearing the active filters.'
                        : 'Customers who subscribe via Razorpay or are added manually will appear here.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="rounded-xl border border-[#D8E0DB] bg-white px-4 py-2 text-xs font-bold text-[#17201D] hover:bg-[#F7F7F4] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Clear filters
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAddModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-4 py-2 text-xs font-bold text-white hover:bg-[#16845B] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add subscriber
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E2E7E3] bg-[#F7F9F8] text-[11px] font-bold uppercase tracking-wider text-[#5F6B66] dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                        <tr>
                          <th className="px-5 py-3.5">Customer</th>
                          <th className="px-5 py-3.5">Subscription</th>
                          <th className="px-5 py-3.5">WhatsApp Alerts</th>
                          <th className="px-5 py-3.5">Activity</th>
                          <th className="px-5 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF2EF] dark:divide-slate-800">
                        {subscribers.map((sub) => (
                          <tr
                            key={sub.id}
                            className="transition-colors hover:bg-[#F9FBFA] dark:hover:bg-slate-800/40"
                          >
                            {/* Customer */}
                            <td className="px-5 py-4 align-middle">
                              <div className="flex items-center gap-3">
                                <span
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                    sub.source === 'MANUAL'
                                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                                      : 'bg-emerald-100 text-[#0B3B32] dark:bg-emerald-950/70 dark:text-emerald-300'
                                  }`}
                                >
                                  {getInitials(sub)}
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <div className="truncate text-sm font-bold text-[#17201D] dark:text-white">
                                    {sub.customerName || sub.maskedPhone}
                                  </div>
                                  {sub.customerName && (
                                    <div className="font-mono text-xs text-[#5F6B66] dark:text-slate-400">
                                      {sub.maskedPhone}
                                    </div>
                                  )}
                                  {sub.customerEmail && (
                                    <div className="flex items-center gap-1 truncate text-[11px] text-[#5F6B66] dark:text-slate-400">
                                      <Mail className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{sub.customerEmail}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Subscription */}
                            <td className="px-5 py-4 align-middle space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${getSubStatusPill(sub.status)}`}>
                                  {sub.status}
                                </span>
                                {sub.source === 'MANUAL' ? (
                                  <span className="inline-flex rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                                    Manual
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-[#5F6B66] dark:text-slate-400">
                                    {sub.planName}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-[#5F6B66] dark:text-slate-400">
                                <Calendar className="h-3 w-3 shrink-0" />
                                <span>Paid until {formatShortDate(sub.currentPeriodEnd)}</span>
                              </div>
                              {sub.razorpaySubscriptionId ? (
                                <div className="font-mono text-[10px] text-[#68736E] dark:text-slate-500">
                                  {sub.razorpaySubscriptionId}
                                </div>
                              ) : sub.adminNote ? (
                                <div className="max-w-[200px] truncate text-[11px] text-[#5F6B66] dark:text-slate-400" title={sub.adminNote}>
                                  {sub.adminNote}
                                </div>
                              ) : null}
                            </td>

                            {/* Alerts & Consent */}
                            <td className="px-5 py-4 align-middle space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    sub.eligible
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {sub.eligible ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : (
                                    <AlertCircle className="h-3 w-3" />
                                  )}
                                  {sub.eligible ? 'Ready' : 'Paused'}
                                </span>
                                <span className="text-[11px] text-[#5F6B66] dark:text-slate-400">
                                  {sub.consentStatusLabel}
                                </span>
                              </div>
                              {!sub.eligible && (
                                <p className="max-w-[220px] text-[11px] leading-snug text-[#68736E] dark:text-slate-400">
                                  {sub.eligibilitySummary}
                                </p>
                              )}
                            </td>

                            {/* Activity */}
                            <td className="px-5 py-4 align-middle space-y-1">
                              {sub.latestDelivery ? (
                                <div className="flex items-center gap-1.5 text-xs font-bold text-[#17201D] dark:text-white">
                                  <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>{sub.latestDelivery.drawNumber}</span>
                                  <span className="text-[11px] font-normal text-[#5F6B66] dark:text-slate-400">
                                    · {sub.latestDelivery.label || sub.latestDelivery.status}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-[#68736E] dark:text-slate-500">No messages yet</span>
                              )}
                              <div className="flex flex-wrap gap-2 text-[11px] text-[#5F6B66] dark:text-slate-400">
                                <span>Sent <strong className="text-[#17201D] dark:text-slate-200">{sub.currentPeriodStats.sent}</strong></span>
                                <span>Read <strong className="text-[#17201D] dark:text-slate-200">{sub.currentPeriodStats.read}</strong></span>
                                {sub.currentPeriodStats.failed > 0 && (
                                  <span className="font-semibold text-rose-700 dark:text-rose-400">
                                    Failed {sub.currentPeriodStats.failed}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Actions */}
                            <td className="px-5 py-4 align-middle text-right">
                              <div className="inline-flex items-center justify-end gap-2">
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
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#16845B] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    Send result
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedMembershipId(sub.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8E0DB] bg-white px-3 py-1.5 text-xs font-bold text-[#17201D] transition-colors hover:bg-[#F7F8F6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Cards */}
                  <div className="divide-y divide-[#EEF2EF] md:hidden dark:divide-slate-800">
                    {subscribers.map((sub) => (
                      <div key={sub.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                sub.source === 'MANUAL'
                                  ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                                  : 'bg-emerald-100 text-[#0B3B32] dark:bg-emerald-950/70 dark:text-emerald-300'
                              }`}
                            >
                              {getInitials(sub)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-[#17201D] dark:text-white">
                                {sub.customerName || sub.maskedPhone}
                              </p>
                              {sub.customerName && (
                                <p className="font-mono text-xs text-[#5F6B66] dark:text-slate-400">
                                  {sub.maskedPhone}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${getSubStatusPill(sub.status)}`}>
                            {sub.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5F6B66] dark:text-slate-400">
                          {sub.source === 'MANUAL' ? (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                              Manual
                            </span>
                          ) : (
                            <span className="font-semibold text-[#17201D] dark:text-slate-200">{sub.planName}</span>
                          )}
                          <span>·</span>
                          <span>Paid until {formatShortDate(sub.currentPeriodEnd)}</span>
                          <span>·</span>
                          <span className={sub.eligible ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-bold text-amber-700 dark:text-amber-400'}>
                            {sub.eligible ? 'Ready for alerts' : 'Not eligible'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedMembershipId(sub.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D8E0DB] bg-white px-3 py-2 text-xs font-bold text-[#17201D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View details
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
                              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B3B32] px-3 py-2 text-xs font-bold text-white dark:bg-emerald-600"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Send result
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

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
            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Customers by Status</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(membershipCounts).length === 0 ? (
                  <span className="text-xs text-[#68736E] dark:text-slate-400">No customers yet.</span>
                ) : (
                  Object.entries(membershipCounts).map(([status, count]) => (
                    <span key={status} className="rounded-full border border-[#E2E7E3] bg-[#F7F9F8] px-3 py-1 text-xs font-bold text-[#17201D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                      {status}: {count}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E7E3] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#68736E] dark:text-slate-400">Filter Message Log</h3>
              <div className="flex flex-wrap gap-2">
                {['', 'QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'].map((filter) => (
                  <button
                    key={filter || 'ALL'}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                      statusFilter === filter
                        ? 'border-[#0B3B32] bg-[#0B3B32] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-[#E2E7E3] bg-[#F7F9F8] text-[#17201D] hover:bg-[#EAEFEA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {filter || 'ALL'}
                    {filter ? ` · ${deliveryCounts[filter] ?? 0}` : ''}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E2E7E3] bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-[#E2E7E3] px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
              Recent Messages ({deliveries.length})
            </div>
            {deliveries.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#68736E] dark:text-slate-400">No messages match this filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F9F8] text-[11px] font-bold uppercase tracking-wider text-[#5F6B66] dark:bg-slate-950/70 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Draw</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">WhatsApp ID</th>
                      <th className="px-5 py-3">Details</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EF] dark:divide-slate-800">
                    {deliveries.map((item) => {
                      const pillClass =
                        item.providerStatus === 'DELIVERED' || item.providerStatus === 'READ'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : item.status === 'SENT'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                            : item.status === 'FAILED'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                              : item.status === 'SKIPPED'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
                      return (
                        <tr key={item.id} className="hover:bg-[#F9FBFA] dark:hover:bg-slate-800/40">
                          <td className="px-5 py-3.5">
                            <div className="font-bold text-[#17201D] dark:text-white">{item.draw.drawNumber}</div>
                            <div className="text-[11px] text-[#68736E] dark:text-slate-400">{item.draw.lotteryName} · {item.triggerType}</div>
                          </td>
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMembershipId(item.membership.id)}
                              className="font-bold text-[#0B3B32] hover:underline dark:text-emerald-300"
                            >
                              {item.membership.planCode} · {item.membership.status}
                            </button>
                            <div className="text-[11px] text-[#68736E] dark:text-slate-400">
                              {item.membership.eligibleNow ? 'Ready for alerts' : 'Not eligible'}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${pillClass}`}>
                              {item.providerStatus || item.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-[11px] text-[#34423B] dark:text-slate-300">
                            {item.providerMessageId ? item.providerMessageId.slice(0, 20) + (item.providerMessageId.length > 20 ? '…' : '') : '—'}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="text-[#34423B] dark:text-slate-300">
                              Attempts: <strong>{item.attemptCount}</strong>
                              {item.manualRetryCount > 0 ? ` (manual: ${item.manualRetryCount})` : ''}
                            </div>
                            {(item.errorCode || item.errorMessage) && (
                              <div className="max-w-xs truncate text-[11px] text-rose-700 dark:text-rose-400" title={item.errorMessage || ''}>
                                {item.errorCode}: {item.errorMessage}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {item.retryableSafely ? (
                              <button
                                type="button"
                                disabled={retryingId === item.id}
                                onClick={() => handleSafeRetry(item.id)}
                                title={item.retryReason}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#0B3B32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#16845B] disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                              >
                                <RotateCcw className="h-3 w-3" />
                                {retryingId === item.id ? 'Retrying…' : 'Retry'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#5F6B66] dark:text-slate-400" title={item.retryReason}>
                                {item.providerMessageId ? 'Accepted' : 'Cannot retry'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Razorpay Webhook Audit */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
              <div className="border-b border-[#E2E7E3] px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
                Payment Events ({webhookEvents.length})
              </div>
              {webhookEvents.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#68736E] dark:text-slate-400">No payment events yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F9F8] text-[#5F6B66] dark:bg-slate-950/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Event</th>
                        <th className="px-4 py-2.5 font-bold">Subscription</th>
                        <th className="px-4 py-2.5 font-bold">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EF] dark:divide-slate-800">
                      {webhookEvents.map((ev) => (
                        <tr key={ev.id} className="hover:bg-[#F9FBFA] dark:hover:bg-slate-800/40">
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
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
              <div className="border-b border-[#E2E7E3] px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#68736E] dark:border-slate-800 dark:text-slate-400">
                Admin Activity Log ({recentAudits.length})
              </div>
              {recentAudits.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#68736E] dark:text-slate-400">No admin WhatsApp actions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F9F8] text-[#5F6B66] dark:bg-slate-950/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Action</th>
                        <th className="px-4 py-2.5 font-bold">Operator</th>
                        <th className="px-4 py-2.5 font-bold">Outcome</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EF] dark:divide-slate-800">
                      {recentAudits.map((audit) => (
                        <tr key={audit.id} className="hover:bg-[#F9FBFA] dark:hover:bg-slate-800/40">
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

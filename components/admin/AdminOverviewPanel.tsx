import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AdminSectionId, WhatsappSectionSubTab } from './AdminSidebar';

export interface OverviewWhatsappSnapshot {
  senderConfigured: boolean;
  health?: {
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
  monthlyUsage?: {
    monthLabel: string;
    sentOrAcceptedCount: number;
    deliveredCount: number;
    readCount: number;
    failedCount: number;
  };
  membershipCounts: Record<string, number>;
  deliveryCounts: Record<string, number>;
}

interface AdminOverviewPanelProps {
  draws: any[];
  drawsLoading: boolean;
  whatsappSnapshot: OverviewWhatsappSnapshot | null;
  whatsappLoading: boolean;
  isDevFallback?: boolean;
  onRefresh: () => void;
  onNavigate: (section: AdminSectionId, subTab?: WhatsappSectionSubTab) => void;
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'No verified event yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

export const AdminOverviewPanel: React.FC<AdminOverviewPanelProps> = ({
  draws,
  drawsLoading,
  whatsappSnapshot,
  whatsappLoading,
  isDevFallback = false,
  onRefresh,
  onNavigate,
}) => {
  const activeSubs = whatsappSnapshot?.membershipCounts?.ACTIVE ?? 0;
  const totalSubs = Object.values(whatsappSnapshot?.membershipCounts ?? {}).reduce(
    (sum, n) => sum + (Number(n) || 0),
    0
  );
  const sentCount =
    (whatsappSnapshot?.deliveryCounts?.SENT ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.ACCEPTED ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.DELIVERED ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.READ ?? 0);
  const failedCount = whatsappSnapshot?.deliveryCounts?.FAILED ?? 0;
  const latestDraw = draws[0];

  const healthChecks = [
    {
      label: 'WhatsApp Sender API',
      ok: Boolean(whatsappSnapshot?.health?.senderConfigured),
    },
    {
      label: 'Phone Encryption Key',
      ok: Boolean(whatsappSnapshot?.health?.encryptionConfigured),
    },
    {
      label: 'Razorpay Billing',
      ok: Boolean(whatsappSnapshot?.health?.razorpayConfigured),
    },
    {
      label: 'Meta Webhook Verify',
      ok: Boolean(whatsappSnapshot?.health?.metaWebhookConfigured),
    },
  ];

  return (
    <div className="space-y-6">
      {isDevFallback && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Security notice:</strong> Local development fallback credentials are currently active.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change Password</span>
          </button>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Subscribers
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-500/10 text-[#0B3B32] dark:bg-emerald-500/20 dark:text-emerald-300">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {whatsappLoading && !whatsappSnapshot ? '—' : activeSubs}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              of {totalSubs} memberships
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Delivered / Accepted
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#16845B]/10 text-[#16845B] dark:bg-emerald-500/20 dark:text-emerald-300">
              <MessageSquare className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {whatsappLoading && !whatsappSnapshot ? '—' : sentCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {failedCount > 0 ? `${failedCount} failed` : '0 failures queued'}
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Monthly Dispatches
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
              <Activity className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {whatsappLoading && !whatsappSnapshot
                ? '—'
                : whatsappSnapshot?.monthlyUsage?.sentOrAcceptedCount ?? 0}
            </span>
            <span className="truncate text-xs text-slate-500 dark:text-slate-400">
              {whatsappSnapshot?.monthlyUsage?.monthLabel || 'Current month'}
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent Draw Records
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#C8A45D]/15 text-[#9A7A38] dark:bg-amber-500/20 dark:text-amber-300">
              <Database className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {drawsLoading && draws.length === 0 ? '—' : draws.length}
            </span>
            <span className="truncate text-xs text-slate-500 dark:text-slate-400">
              {latestDraw ? `Latest: ${latestDraw.drawNumber}` : 'Ready to publish'}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            title: 'Publish Lottery Result',
            desc: 'Manual result entry & prize tiers',
            Icon: Plus,
            onClick: () => onNavigate('entry'),
          },
          {
            title: 'Subscriber Directory',
            desc: 'Search paid memberships & opt-ins',
            Icon: Users,
            onClick: () => onNavigate('whatsapp', 'directory'),
          },
          {
            title: 'Safe Manual Dispatch',
            desc: 'Send official draw template safely',
            Icon: Send,
            onClick: () => onNavigate('whatsapp', 'send'),
          },
          {
            title: 'Change Admin Password',
            desc: 'Rotate login credentials & sessions',
            Icon: Lock,
            onClick: () => onNavigate('security'),
          },
        ].map(({ title, desc, Icon, onClick }) => (
          <button
            key={title}
            type="button"
            onClick={onClick}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all hover:border-[#0B3B32]/40 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-emerald-500/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0B3B32] transition-colors group-hover:bg-[#0B3B32] group-hover:text-white dark:bg-slate-800 dark:text-emerald-300 dark:group-hover:bg-emerald-600 dark:group-hover:text-white">
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  {title}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {desc}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0B3B32] dark:group-hover:text-emerald-300" />
          </button>
        ))}
      </div>

      {/* Bottom 2-column grid: Integration Health + Latest Draws */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* System Health */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0B3B32] dark:text-emerald-400" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Webhook & Sender Readiness
              </h2>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3 h-3 ${whatsappLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {healthChecks.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {item.label}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    item.ok
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {item.ok ? 'Ready' : 'Unset'}
                </span>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Last Razorpay webhook</span>
              <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                {formatRelativeTime(whatsappSnapshot?.health?.lastRazorpayWebhookAt)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Last Meta WhatsApp webhook</span>
              <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                {formatRelativeTime(whatsappSnapshot?.health?.lastMetaWebhookAt)}
              </span>
            </div>
          </div>
        </div>

        {/* Latest Published Draws */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#C8A45D]" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Latest Draws
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-bold text-[#0B3B32] hover:underline dark:text-emerald-300"
            >
              View all
            </button>
          </div>

          {drawsLoading && draws.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading draw records...
            </p>
          ) : draws.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center space-y-2 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                No draws loaded yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('entry')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-3 py-1.5 text-xs font-bold text-white dark:bg-emerald-600"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Draw</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {draws.slice(0, 4).map((d: any) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#0B3B32] dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300">
                      {d.lottery?.code || 'DRAW'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        {d.drawNumber} · {d.lottery?.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {d.prizeCount} tiers · {d.numberCount} numbers
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      d.status === 'PUBLISHED'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

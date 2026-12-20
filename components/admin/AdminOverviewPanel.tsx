import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileClock,
  KeyRound,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Send,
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

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Not received yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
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

  const setupItems = [
    {
      label: 'WhatsApp sending',
      help: 'Lets the site send draw alerts to paid subscribers.',
      ok: Boolean(whatsappSnapshot?.health?.senderConfigured),
    },
    {
      label: 'Phone privacy lock',
      help: 'Keeps subscriber phone numbers encrypted in the database.',
      ok: Boolean(whatsappSnapshot?.health?.encryptionConfigured),
    },
    {
      label: 'Razorpay payments',
      help: 'Receives and confirms customer subscription payments.',
      ok: Boolean(whatsappSnapshot?.health?.razorpayConfigured),
    },
    {
      label: 'WhatsApp status updates',
      help: 'Tracks delivered, read, and STOP opt-out replies.',
      ok: Boolean(whatsappSnapshot?.health?.metaWebhookConfigured),
    },
  ];

  const readyCount = setupItems.filter((item) => item.ok).length;
  const allReady = readyCount === setupItems.length;

  return (
    <div className="space-y-8">
      {isDevFallback && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold">You are using the default login password</p>
              <p className="text-xs text-amber-800 dark:text-amber-200 mt-0.5">
                Please set your own strong password before using this panel on a live site.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <KeyRound className="w-4 h-4" />
            <span>Set New Password</span>
          </button>
        </div>
      )}

      {/* Primary Task Cards — Clear, big, human-readable */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
          What would you like to do?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              title: 'Add a Result',
              desc: 'Publish today’s Kerala lottery draw and winning numbers.',
              Icon: PlusCircle,
              accent: 'bg-[#0B3B32] text-white dark:bg-emerald-600',
              onClick: () => onNavigate('entry'),
            },
            {
              title: 'View Customers',
              desc: 'See who has a paid WhatsApp alert subscription.',
              Icon: Users,
              accent: 'bg-sky-600 text-white',
              onClick: () => onNavigate('whatsapp', 'directory'),
            },
            {
              title: 'Send Draw Alert',
              desc: 'Send an official result PDF to subscribed customers.',
              Icon: Send,
              accent: 'bg-emerald-600 text-white',
              onClick: () => onNavigate('whatsapp', 'send'),
            },
            {
              title: 'Change Password',
              desc: 'Update your admin login password or switch theme.',
              Icon: KeyRound,
              accent: 'bg-slate-700 text-white dark:bg-slate-600',
              onClick: () => onNavigate('security'),
            },
          ].map(({ title, desc, Icon, accent, onClick }) => (
            <button
              key={title}
              type="button"
              onClick={onClick}
              className="group flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all duration-150 hover:border-[#0B3B32]/40 hover:shadow-md dark:border-white/[0.08] dark:bg-[#0E1513] dark:hover:border-emerald-500/40"
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl shadow-xs ${accent}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0B3B32] dark:group-hover:text-emerald-400" />
              </div>
              <div>
                <p className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">{title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Simple Numbers at a Glance */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
            At a glance
          </h2>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${whatsappLoading || drawsLoading ? 'animate-spin' : ''}`} />
            <span>Update numbers</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Active Paid Customers</span>
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white font-tabular">
              {whatsappLoading && !whatsappSnapshot ? '—' : activeSubs}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {totalSubs === 0
                ? 'No subscriptions yet.'
                : `${totalSubs} total customer records`}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>WhatsApp Alerts Sent</span>
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white font-tabular">
              {whatsappLoading && !whatsappSnapshot ? '—' : sentCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {failedCount > 0 ? (
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  {failedCount} failed — check Message Log
                </span>
              ) : (
                'No failed messages'
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <FileClock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Results Published</span>
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white font-tabular">
              {drawsLoading && draws.length === 0 ? '—' : draws.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {latestDraw ? `Latest draw: ${latestDraw.drawNumber}` : 'No results loaded yet'}
            </p>
          </div>
        </div>
      </section>

      {/* Bottom 2 Columns: Setup Status + Recent Results */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                System Checklist
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {allReady
                  ? 'All required services are connected and ready.'
                  : `${readyCount} of ${setupItems.length} services are set up.`}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                allReady
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
              }`}
            >
              {allReady ? 'All Good' : 'Needs Setup'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {setupItems.map((item) => (
              <div key={item.label} className="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-1">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{item.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.help}</p>
                </div>
                {item.ok ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Connected
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Not set up
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1 dark:bg-slate-950 dark:text-slate-400">
            <div className="flex justify-between gap-2">
              <span>Last payment update received:</span>
              <span className="font-semibold text-slate-900 dark:text-slate-200">
                {formatShortDate(whatsappSnapshot?.health?.lastRazorpayWebhookAt)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Last WhatsApp delivery update:</span>
              <span className="font-semibold text-slate-900 dark:text-slate-200">
                {formatShortDate(whatsappSnapshot?.health?.lastMetaWebhookAt)}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.08] dark:bg-[#0E1513]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Latest Results
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Most recent draws saved on KeralaDraws
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-bold text-[#0B3B32] hover:underline dark:text-emerald-400"
            >
              See all
            </button>
          </div>

          {drawsLoading && draws.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading recent results...
            </p>
          ) : draws.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-3 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No results published yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('entry')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-4 py-2 text-xs font-bold text-white hover:bg-[#082c25] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Add First Result</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {draws.slice(0, 5).map((d: any) => (
                <div key={d.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {d.lottery?.name || 'Lottery'} — {d.drawNumber}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {d.prizeCount} prizes · {d.numberCount} winning numbers
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                      d.status === 'PUBLISHED'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {d.status === 'PUBLISHED' ? 'Live' : d.status}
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

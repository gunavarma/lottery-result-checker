import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  KeyRound,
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

function MiniSparkline({ heights, color }: { heights: number[]; color: string }) {
  return (
    <div className="flex h-7 items-end gap-[3px]" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full transition-all"
          style={{ height: `${Math.max(18, Math.min(100, h))}%`, backgroundColor: color }}
        />
      ))}
    </div>
  );
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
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
    0,
  );
  const deliveredCount = whatsappSnapshot?.monthlyUsage?.deliveredCount ?? 0;
  const readCount = whatsappSnapshot?.monthlyUsage?.readCount ?? 0;
  const sentCount =
    (whatsappSnapshot?.deliveryCounts?.SENT ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.ACCEPTED ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.DELIVERED ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.READ ?? 0);
  const failedCount = whatsappSnapshot?.deliveryCounts?.FAILED ?? 0;
  const queuedCount =
    (whatsappSnapshot?.deliveryCounts?.QUEUED ?? 0) +
    (whatsappSnapshot?.deliveryCounts?.SENDING ?? 0);

  const setupItems = [
    {
      label: 'Send',
      full: 'WhatsApp sending',
      ok: Boolean(whatsappSnapshot?.health?.senderConfigured),
    },
    {
      label: 'Lock',
      full: 'Phone privacy lock',
      ok: Boolean(whatsappSnapshot?.health?.encryptionConfigured),
    },
    {
      label: 'Pay',
      full: 'Razorpay payments',
      ok: Boolean(whatsappSnapshot?.health?.razorpayConfigured),
    },
    {
      label: 'Sync',
      full: 'Delivery updates',
      ok: Boolean(whatsappSnapshot?.health?.metaWebhookConfigured),
    },
  ];
  const readyCount = setupItems.filter((item) => item.ok).length;

  // Build real bar heights from the recent draws' prize/number counts (up to 7 draws)
  const chartDraws = draws.slice(0, 7).reverse();
  const maxNumbers = Math.max(
    1,
    ...chartDraws.map((d) => Number(d?.numberCount || 0)),
  );
  const trendPoints =
    chartDraws.length > 0
      ? chartDraws.map((d, idx) => ({
          label: d.drawNumber || `#${idx + 1}`,
          value: Number(d?.numberCount || 0),
          pct: Math.round((Number(d?.numberCount || 0) / maxNumbers) * 100),
        }))
      : [
          { label: 'W1', value: 0, pct: 0 },
          { label: 'W2', value: 0, pct: 0 },
          { label: 'W3', value: 0, pct: 0 },
          { label: 'W4', value: 0, pct: 0 },
        ];

  const svgWidth = 560;
  const svgHeight = 160;
  const padX = 20;
  const padY = 18;
  const usableW = svgWidth - padX * 2;
  const usableH = svgHeight - padY * 2;
  const coords = trendPoints.map((pt, idx) => {
    const x = trendPoints.length === 1 ? svgWidth / 2 : padX + (idx / (trendPoints.length - 1)) * usableW;
    const y = padY + usableH - (pt.pct / 100) * usableH;
    return { ...pt, x, y };
  });
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(svgHeight - padY).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(svgHeight - padY).toFixed(1)} Z`
      : '';
  const peakPoint = coords[coords.length - 1];

  return (
    <div className="space-y-6">
      {isDevFallback && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-semibold">
              You are using the default local password — please update it before going live.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>
        </div>
      )}

      {/* Main Reference-Inspired Asymmetric 12-Col Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (8 cols): 4 Sparkline KPIs + Area Chart + Recent Table */}
        <div className="space-y-6 lg:col-span-8">
          {/* 4 KPI Mini-Chart Cards */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => onNavigate('whatsapp', 'directory')}
              className="group rounded-2xl border border-[#E6ECE9] bg-white p-4 text-left shadow-[0_2px_10px_rgba(8,28,21,0.03)] transition-all hover:border-[#0B875B]/40 dark:border-[#1D3029] dark:bg-[#101B17] dark:hover:border-[#00C471]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <MiniSparkline heights={[42, 68, 52, 85, 62, 95, 76]} color="#0B875B" />
                <span className="text-[11px] font-bold text-[#0B875B] dark:text-[#00C471]">
                  {totalSubs > 0 ? `${Math.round((activeSubs / totalSubs) * 100)}%` : '0%'}
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                {whatsappLoading && !whatsappSnapshot ? '—' : activeSubs}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#6B7F76] dark:text-[#8BA399]">
                Active Customers
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('whatsapp', 'deliveries')}
              className="group rounded-2xl border border-[#E6ECE9] bg-white p-4 text-left shadow-[0_2px_10px_rgba(8,28,21,0.03)] transition-all hover:border-[#0B875B]/40 dark:border-[#1D3029] dark:bg-[#101B17] dark:hover:border-[#00C471]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <MiniSparkline heights={[35, 58, 72, 65, 90, 82, 96]} color="#10B981" />
                <span className="text-[11px] font-bold text-[#10B981]">
                  {deliveredCount} deliv.
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                {whatsappLoading && !whatsappSnapshot ? '—' : sentCount}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#6B7F76] dark:text-[#8BA399]">
                Alerts Sent
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('whatsapp', 'deliveries')}
              className="group rounded-2xl border border-[#E6ECE9] bg-white p-4 text-left shadow-[0_2px_10px_rgba(8,28,21,0.03)] transition-all hover:border-[#0B875B]/40 dark:border-[#1D3029] dark:bg-[#101B17] dark:hover:border-[#00C471]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <MiniSparkline heights={[60, 45, 70, 40, 55, 35, 28]} color={failedCount > 0 ? '#E11D48' : '#34D399'} />
                <span className={`text-[11px] font-bold ${failedCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#0B875B] dark:text-[#5CE8A7]'}`}>
                  {queuedCount} q
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                {whatsappLoading && !whatsappSnapshot ? '—' : failedCount}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#6B7F76] dark:text-[#8BA399]">
                Failed Alerts
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="group rounded-2xl border border-[#E6ECE9] bg-white p-4 text-left shadow-[0_2px_10px_rgba(8,28,21,0.03)] transition-all hover:border-[#0B875B]/40 dark:border-[#1D3029] dark:bg-[#101B17] dark:hover:border-[#00C471]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <MiniSparkline heights={[48, 52, 65, 78, 70, 88, 92]} color="#059669" />
                <span className="text-[11px] font-bold text-[#059669] dark:text-[#5CE8A7]">
                  {readCount} read
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                {drawsLoading && draws.length === 0 ? '—' : draws.length}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#6B7F76] dark:text-[#8BA399]">
                Published Draws
              </p>
            </button>
          </div>

          {/* Draw Volume Trend Card (Reference-inspired smooth area chart) */}
          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-6 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                  Result Publishing Activity
                </h2>
                <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
                  Winning numbers recorded across the latest published draws
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#6B7F76] dark:text-[#8BA399]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#0B875B] dark:bg-[#00C471]" />
                  Winning numbers
                </span>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#D7E0DC] bg-white px-2.5 text-xs font-semibold text-[#172821] hover:bg-[#F4F7F6] dark:border-[#243B32] dark:bg-[#13221C] dark:text-slate-200 dark:hover:bg-[#1A2D25]"
                >
                  <RefreshCw className={`h-3 w-3 ${drawsLoading || whatsappLoading ? 'animate-spin text-[#0B875B]' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            <div className="mt-5">
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="h-44 w-full overflow-visible">
                <defs>
                  <linearGradient id="kdGreenArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0B875B" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0B875B" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75, 1].map((step) => {
                  const y = padY + usableH * (1 - step);
                  return (
                    <line
                      key={step}
                      x1={padX}
                      y1={y}
                      x2={svgWidth - padX}
                      y2={y}
                      stroke="currentColor"
                      className="text-[#E9EFEC] dark:text-[#1D3029]"
                      strokeWidth="1"
                    />
                  );
                })}
                {areaPath && <path d={areaPath} fill="url(#kdGreenArea)" />}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="#0B875B"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {coords.map((c, idx) => (
                  <circle
                    key={`${c.label}-${idx}`}
                    cx={c.x}
                    cy={c.y}
                    r={idx === coords.length - 1 ? 5 : 3.5}
                    fill="#0B875B"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                ))}
                {peakPoint && (
                  <text
                    x={peakPoint.x}
                    y={Math.max(12, peakPoint.y - 12)}
                    textAnchor="end"
                    className="fill-[#0E1F19] text-[11px] font-bold dark:fill-white"
                  >
                    {peakPoint.value} nums
                  </text>
                )}
              </svg>

              <div className="mt-2 flex items-center justify-between px-4 text-[11px] font-medium text-[#6B7F76] dark:text-[#8BA399]">
                {trendPoints.map((pt, idx) => (
                  <span key={`${pt.label}-${idx}`} className="font-mono">
                    {pt.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Published Draws Table */}
          <div className="overflow-hidden rounded-2xl border border-[#E6ECE9] bg-white shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <div className="flex items-center justify-between px-6 py-4">
              <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                Recent Draws
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-semibold text-[#0B875B] hover:underline dark:text-[#00C471]"
              >
                View all
              </button>
            </div>

            {drawsLoading && draws.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-[#6B7F76] dark:text-[#8BA399]">
                Loading recent draws...
              </p>
            ) : draws.length === 0 ? (
              <div className="px-6 pb-8 pt-2 text-center space-y-3">
                <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
                  No draws published yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('entry')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B875B] px-4 text-xs font-semibold text-white hover:bg-[#096F4B]"
                >
                  <PlusCircle className="h-4 w-4" />
                  Add First Result
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-y border-[#E6ECE9] bg-[#F5F8F6] text-[11px] font-semibold text-[#6B7F76] dark:border-[#1D3029] dark:bg-[#0C1512] dark:text-[#8BA399]">
                    <tr>
                      <th className="px-6 py-3">Lottery</th>
                      <th className="px-4 py-3">Draw</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Prizes</th>
                      <th className="px-6 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#1D3029]">
                    {draws.slice(0, 5).map((d: any) => (
                      <tr key={d.id} className="transition-colors hover:bg-[#F7FAF8] dark:hover:bg-[#14231D]">
                        <td className="px-6 py-3.5 font-semibold text-[#0E1F19] dark:text-white">
                          {d.lottery?.name || 'Lottery'}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#0E1F19] dark:text-[#D5E6DE]">
                          {d.drawNumber}
                        </td>
                        <td className="px-4 py-3.5 text-[#6B7F76] dark:text-[#8BA399]">
                          {formatShortDate(d.drawDate)}
                        </td>
                        <td className="px-4 py-3.5 text-[#6B7F76] font-tabular dark:text-[#8BA399]">
                          {d.prizeCount} tiers · {d.numberCount} nos
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <span
                            className={`inline-flex rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                              d.status === 'PUBLISHED'
                                ? 'bg-emerald-50 text-[#0B875B] dark:bg-emerald-500/15 dark:text-[#5CE8A7]'
                                : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                            }`}
                          >
                            {d.status === 'PUBLISHED' ? 'Live' : d.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols): Vertical Capsule Readiness Card + Quick Actions List */}
        <div className="space-y-6 lg:col-span-4">
          {/* System Readiness — Reference-inspired tall rounded vertical capsule bars */}
          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-6 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                System Readiness
              </h2>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#0B875B] dark:bg-emerald-500/15 dark:text-[#5CE8A7]">
                {readyCount}/{setupItems.length}
              </span>
            </div>

            <div className="mt-8 flex h-44 items-end justify-around gap-4 px-2">
              {setupItems.map((item) => (
                <div key={item.label} className="flex h-full flex-col items-center justify-end gap-2.5" title={item.full}>
                  <div className="relative h-36 w-3 overflow-hidden rounded-full bg-[#E8F2ED] dark:bg-[#192C24]">
                    <div
                      className={`absolute bottom-0 left-0 right-0 rounded-full transition-all duration-500 ${
                        item.ok ? 'bg-[#0B875B] dark:bg-[#00C471]' : 'bg-amber-400/80'
                      }`}
                      style={{ height: item.ok ? '92%' : '26%' }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-[#6B7F76] dark:text-[#8BA399]">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-center gap-6 text-xs text-[#6B7F76] dark:text-[#8BA399]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0B875B] dark:bg-[#00C471]" />
                Connected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#E8F2ED] dark:bg-[#192C24]" />
                Target
              </span>
            </div>
          </div>

          {/* Quick Actions — Reference-inspired circular badge list */}
          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-6 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#EEF3F0] dark:border-[#1D3029]">
              <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                Quick Actions
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('whatsapp', 'directory')}
                className="text-xs font-semibold text-[#0B875B] hover:underline dark:text-[#00C471]"
              >
                Customers
              </button>
            </div>

            <div className="divide-y divide-[#EEF3F0] dark:divide-[#1D3029]">
              {[
                {
                  badge: 'R',
                  title: 'Add a Result',
                  sub: 'Publish today’s draw',
                  meta: 'Publish',
                  Icon: PlusCircle,
                  onClick: () => onNavigate('entry'),
                },
                {
                  badge: 'C',
                  title: 'Paid Customers',
                  sub: `${activeSubs} active subscribers`,
                  meta: `${totalSubs} total`,
                  Icon: Users,
                  onClick: () => onNavigate('whatsapp', 'directory'),
                },
                {
                  badge: 'W',
                  title: 'Send Draw Alert',
                  sub: 'Approved WhatsApp PDF',
                  meta: 'Send',
                  Icon: Send,
                  onClick: () => onNavigate('whatsapp', 'send'),
                },
                {
                  badge: 'P',
                  title: 'Password & Theme',
                  sub: 'Account security',
                  meta: 'Settings',
                  Icon: KeyRound,
                  onClick: () => onNavigate('security'),
                },
              ].map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.onClick}
                  className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:opacity-90"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B875B] text-white shadow-xs transition-transform group-hover:scale-105 dark:bg-[#0B875B]">
                      <item.Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-[#0E1F19] dark:text-white">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[#6B7F76] dark:text-[#8BA399]">
                        {item.sub}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#0B875B] dark:text-[#5CE8A7]">
                    {item.meta}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

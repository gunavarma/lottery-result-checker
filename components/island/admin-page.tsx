import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { withProviders } from '@/components/with-providers';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  KeyRound,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdminSidebar,
  type AdminSectionId,
  type WhatsappSectionSubTab,
} from '@/components/admin/AdminSidebar';
import {
  AdminOverviewPanel,
  type OverviewWhatsappSnapshot,
} from '@/components/admin/AdminOverviewPanel';
import {
  AdminAccountSecurityPanel,
  type AdminThemeMode,
} from '@/components/admin/AdminAccountSecurityPanel';
import { WhatsappSubscriptionsPanel } from '@/components/admin/WhatsappSubscriptionsPanel';

export const AdminPageIsland = withProviders(AdminPage);

/**
 * Sends the operator back to the login page when the session has lapsed.
 *
 * The server is the authority here: the cookie can expire between page load and
 * a save, and a stale tab would otherwise show "Unauthorized" as a generic error
 * with no way forward. `next` returns them to the panel afterwards.
 */
function sendToLogin(): void {
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/admin/login?error=session&next=${encodeURIComponent(next)}`);
}

export interface AdminPageProps {
  username?: string;
  isDevFallback?: boolean;
}

const SECTION_META: Record<AdminSectionId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Home',
    subtitle: 'Quick actions, customer counts, and system status.',
  },
  entry: {
    title: 'Add a Result',
    subtitle: 'Publish a Kerala lottery draw and its winning numbers.',
  },
  history: {
    title: 'Past Results',
    subtitle: 'Search and review draws already saved on the site.',
  },
  whatsapp: {
    title: 'WhatsApp Alerts',
    subtitle: 'Manage paid customers, send alerts, and check message delivery.',
  },
  security: {
    title: 'Password & Theme',
    subtitle: 'Update your admin login password or switch light and dark mode.',
  },
};

export default function AdminPage({
  username = 'admin',
  isDevFallback = false,
}: AdminPageProps) {
  const [lotteries, setLotteries] = useState<any[]>([]);
  const [draws, setDraws] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminSectionId>('overview');
  const [whatsappSubTab, setWhatsappSubTab] = useState<WhatsappSectionSubTab>('directory');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [themeMode, setThemeMode] = useState<AdminThemeMode>('light');
  const [overviewWhatsapp, setOverviewWhatsapp] = useState<OverviewWhatsappSnapshot | null>(null);
  const [overviewWhatsappLoading, setOverviewWhatsappLoading] = useState(false);
  const [drawSearch, setDrawSearch] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOverviewWhatsapp = useCallback(async () => {
    setOverviewWhatsappLoading(true);
    try {
      const response = await fetch('/api/admin/whatsapp-deliveries?limit=1', {
        credentials: 'same-origin',
      });
      if (response.status === 401) {
        sendToLogin();
        return;
      }
      if (!response.ok) return;
      const payload = (await response.json()) as OverviewWhatsappSnapshot & { success?: boolean };
      if (payload.success) {
        setOverviewWhatsapp(payload);
      }
    } catch {
      // Non-blocking overview widget failure
    } finally {
      setOverviewWhatsappLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('kd_admin_theme');
      if (stored === 'dark' || stored === 'light' || stored === 'system') {
        setThemeMode(stored);
      }
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (
        tabParam === 'overview' ||
        tabParam === 'entry' ||
        tabParam === 'history' ||
        tabParam === 'whatsapp' ||
        tabParam === 'security'
      ) {
        setActiveTab(tabParam);
      }
    } catch {
      // Ignore storage / URL read errors
    }

    const onThemeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: AdminThemeMode }>).detail;
      if (detail?.mode) setThemeMode(detail.mode);
    };
    window.addEventListener('kd-admin-theme-change', onThemeChange);
    return () => window.removeEventListener('kd-admin-theme-change', onThemeChange);
  }, []);

  useEffect(() => {
    void loadOverviewWhatsapp();
  }, [loadOverviewWhatsapp]);

  const handleChangeTheme = useCallback((mode: AdminThemeMode) => {
    setThemeMode(mode);
    const setter = (window as unknown as { __kdSetAdminTheme?: (m: AdminThemeMode) => void })
      .__kdSetAdminTheme;
    if (typeof setter === 'function') {
      setter(mode);
      return;
    }
    try {
      window.localStorage.setItem('kd_admin_theme', mode);
    } catch {
      // Ignore storage restrictions
    }
    const useDark =
      mode === 'dark' ||
      (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', useDark);
    document.documentElement.dataset.adminTheme = mode;
  }, []);

  const handleSelectSection = useCallback(
    (section: AdminSectionId, subTab?: WhatsappSectionSubTab) => {
      setActiveTab(section);
      if (section === 'whatsapp' && subTab) {
        setWhatsappSubTab(subTab);
      }
      setMobileMenuOpen(false);
    },
    []
  );

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
    } catch {
      // Still route to login
    }
    window.location.assign('/admin/login?loggedOut=1');
  }, [loggingOut]);

  // Form state
  const [selectedLotteryId, setSelectedLotteryId] = useState('');
  const [drawNumber, setDrawNumber] = useState('');
  const [drawDate, setDrawDate] = useState('');
  const [drawTime, setDrawTime] = useState('3:00 PM');
  const [sourceUrl, setSourceUrl] = useState('');
  const [verificationLevel, setVerificationLevel] = useState('OFFICIAL');
  const [prizes, setPrizes] = useState<any[]>([
    { category: '1st Prize', description: '', amount: '', orderIndex: 0, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
    { category: '2nd Prize', description: '', amount: '', orderIndex: 1, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
    { category: '3rd Prize', description: '', amount: '', orderIndex: 2, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
    { category: 'Consolation Prize', description: '', amount: '', orderIndex: 3, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [lotRes, drawsRes] = await Promise.all([
        fetch('/api/admin/lotteries', { credentials: 'same-origin', cache: 'no-store' }),
        fetch('/api/admin/draws', { credentials: 'same-origin', cache: 'no-store' }),
      ]);

      if (lotRes.status === 401 || drawsRes.status === 401) {
        sendToLogin();
        return;
      }

      if (!lotRes.ok || !drawsRes.ok) {
        // A silent failure here left the operator staring at an empty scheme
        // dropdown with no explanation (which is exactly what a database
        // outage looks like). Surface it instead.
        setMessage({
          type: 'error',
          text: 'Could not load admin data. Check the database connection and retry.',
        });
      }

      if (lotRes.ok) {
        const lotData = await lotRes.json();
        setLotteries(lotData.lotteries || []);
        if (lotData.lotteries?.length > 0 && !selectedLotteryId) {
          setSelectedLotteryId(lotData.lotteries[0].id);
        }
      }

      if (drawsRes.ok) {
        const dData = await drawsRes.json();
        setDraws((dData.draws || []).map((d: any) => ({
          id: d.id,
          drawNumber: d.drawNumber,
          drawDate: d.drawDate?.split('T')[0] || '',
          lottery: d.lottery,
          status: d.status,
          prizeCount: d.prizes?.length || 0,
          numberCount: d.prizes?.reduce((sum: number, p: any) => sum + (p.winningNumbers?.length || 0), 0) || 0,
        })));
      }
    } catch (e) {
      console.error('Error loading admin data:', e);
    } finally {
      setLoading(false);
    }
  }, [selectedLotteryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addPrizeTier = () => {
    const idx = prizes.length;
    setPrizes([
      ...prizes,
      { category: '', description: '', amount: '', orderIndex: idx, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
    ]);
  };

  const removePrizeTier = (index: number) => {
    if (prizes.length <= 1) return;
    setPrizes(prizes.filter((_, i) => i !== index).map((p, i) => ({ ...p, orderIndex: i })));
  };

  const addWinningNumber = (prizeIndex: number) => {
    setPrizes(prizes.map((p, i) => {
      if (i !== prizeIndex) return p;
      return { ...p, numbers: [...p.numbers, { series: '', number: '', displayNumber: '', location: '' }] };
    }));
  };

  const removeWinningNumber = (prizeIndex: number, numIndex: number) => {
    setPrizes(prizes.map((p, i) => {
      if (i !== prizeIndex) return p;
      return { ...p, numbers: p.numbers.filter((_: unknown, j: number) => j !== numIndex) };
    }));
  };

  const updateWinningNumber = (prizeIndex: number, numIndex: number, field: string, value: string) => {
    setPrizes(prizes.map((p, i) => {
      if (i !== prizeIndex) return p;
      const updated = [...p.numbers];
      updated[numIndex] = { ...updated[numIndex], [field]: value };
      if (field !== 'displayNumber' && !updated[numIndex].displayNumber && updated[numIndex].series && updated[numIndex].number) {
        updated[numIndex].displayNumber = `${updated[numIndex].series} ${updated[numIndex].number}`;
      }
      return { ...p, numbers: updated };
    }));
  };

  const updatePrize = (index: number, field: string, value: string | number) => {
    setPrizes(prizes.map((p, i) => i === index ? { ...p, [field]: value } : p));
  };

  const selectedLottery = lotteries.find((l) => l.id === selectedLotteryId);
  const filteredDraws = useMemo(() => {
    const query = drawSearch.trim().toLowerCase();
    if (!query) return draws;
    return draws.filter((d: any) => {
      const code = String(d.lottery?.code || '').toLowerCase();
      const name = String(d.lottery?.name || '').toLowerCase();
      const num = String(d.drawNumber || '').toLowerCase();
      return code.includes(query) || name.includes(query) || num.includes(query);
    });
  }, [draws, drawSearch]);

  const activeMeta = SECTION_META[activeTab];
  const activeSubscribersCount =
    typeof overviewWhatsapp?.membershipCounts?.ACTIVE === 'number'
      ? overviewWhatsapp.membershipCounts.ACTIVE
      : null;

  const refreshAll = useCallback(() => {
    void loadData();
    void loadOverviewWhatsapp();
  }, [loadData, loadOverviewWhatsapp]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    if (!selectedLotteryId) {
      setMessage({ type: 'error', text: 'Please select a lottery scheme.' });
      return;
    }
    if (!drawNumber.trim()) {
      setMessage({ type: 'error', text: 'Please enter a draw number (e.g., KN-638).' });
      return;
    }
    if (!drawDate) {
      setMessage({ type: 'error', text: 'Please select a draw date.' });
      return;
    }

    const validPrizes = prizes.filter((p) => p.category.trim() && p.amount.trim());
    if (validPrizes.length === 0) {
      setMessage({ type: 'error', text: 'Please add at least one prize tier.' });
      return;
    }

    for (const prize of validPrizes) {
      const validNumbers = prize.numbers.filter((n: any) => n.displayNumber.trim());
      if (validNumbers.length === 0) {
        setMessage({ type: 'error', text: `Please add winning numbers to "${prize.category}".` });
        return;
      }
    }

    setSaving(true);
    try {
      const body: any = {
        lotteryId: selectedLotteryId,
        drawNumber: drawNumber.trim(),
        drawDate,
        drawTime: drawTime || '3:00 PM',
        sourceUrl: sourceUrl.trim() || undefined,
        verificationLevel,
        prizes: validPrizes.map((p: any) => ({
          category: p.category.trim(),
          description: p.description.trim() || undefined,
          amount: parseInt(p.amount.trim(), 10),
          orderIndex: p.orderIndex,
          numbers: p.numbers
            .filter((n: any) => n.displayNumber.trim())
            .map((n: any) => ({
              series: n.series.trim() || undefined,
              number: n.number.trim() || undefined,
              displayNumber: n.displayNumber.trim(),
              location: n.location.trim() || undefined,
            })),
        })),
      };

      const res = await fetch('/api/admin/results', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        sendToLogin();
        return;
      }

      const data = await res.json();

      if (data.success) {
        setMessage({ type: 'success', text: `Result ${drawNumber} published successfully! ${data.draw.prizes?.length || 0} prize tiers with ${data.draw.prizes?.reduce((s: number, p: any) => s + (p.winningNumbers?.length || 0), 0) || 0} winning numbers.` });
        setDrawNumber('');
        setDrawDate('');
        setSourceUrl('');
        setPrizes([
          { category: '1st Prize', description: '', amount: '', orderIndex: 0, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
          { category: '2nd Prize', description: '', amount: '', orderIndex: 1, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
          { category: '3rd Prize', description: '', amount: '', orderIndex: 2, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
          { category: 'Consolation Prize', description: '', amount: '', orderIndex: 3, numbers: [{ series: '', number: '', displayNumber: '', location: '' }] },
        ]);
        loadData();
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to create result.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Network error saving result.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F6F8F7] text-[#111816] transition-colors dark:bg-[#090E0D] dark:text-[#ECF3EE]">
      <AdminSidebar
        activeSection={activeTab}
        whatsappSubTab={whatsappSubTab}
        onSelectSection={handleSelectSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        username={username}
        isDevFallback={isDevFallback}
        drawCount={draws.length}
        activeSubscribers={activeSubscribersCount}
        themeMode={themeMode}
        onChangeTheme={handleChangeTheme}
        loggingOut={loggingOut}
        onLogout={() => void handleLogout()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0C1311]/80">
          <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-4 px-5 sm:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-slate-50 lg:hidden dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                aria-label="Open admin sidebar"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[17px] sm:text-[18px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {activeMeta.title}
                </h1>
                <p className="hidden sm:block truncate text-[12px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                  {activeMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 text-[12px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                aria-label={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {themeMode === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-slate-600" />
                    <span className="hidden sm:inline">Dark</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSelectSection('security')}
                className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold transition-colors ${
                  activeTab === 'security'
                    ? 'border-[#0B3B32] bg-[#0B3B32] text-white shadow-sm shadow-[#0B3B32]/20 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'border-slate-200/80 bg-white text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Password</span>
              </button>

              <button
                type="button"
                onClick={refreshAll}
                disabled={loading}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 text-[12px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                title="Refresh dashboard data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Refresh</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-5 py-7 sm:px-8 space-y-6">
          <p className="text-xs text-slate-500 sm:hidden dark:text-slate-400">
            {activeMeta.subtitle}
          </p>
          {isDevFallback && activeTab !== 'security' && activeTab !== 'overview' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleSelectSection('security')}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Using default password — change it</span>
              </button>
            </div>
          )}

          {/* Messages */}
          {message && (
            <div
              className={`p-4 rounded-2xl text-xs flex items-start gap-3 border ${
                message.type === 'success'
                  ? 'bg-[#16845B]/10 text-[#16845B] border-[#16845B]/20 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <strong className="block font-bold">
                  {message.type === 'success' ? 'Success' : 'Error'}
                </strong>
                <span>{message.text}</span>
              </div>
              <button
                onClick={() => setMessage(null)}
                className="ml-auto p-1 hover:bg-black/5 rounded-lg dark:hover:bg-white/10"
                aria-label="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'overview' ? (
            <AdminOverviewPanel
              draws={draws}
              drawsLoading={loading}
              whatsappSnapshot={overviewWhatsapp}
              whatsappLoading={overviewWhatsappLoading}
              isDevFallback={isDevFallback}
              onRefresh={refreshAll}
              onNavigate={handleSelectSection}
            />
          ) : activeTab === 'security' ? (
            <AdminAccountSecurityPanel
              initialUsername={username}
              themeMode={themeMode}
              onChangeTheme={handleChangeTheme}
              onUnauthorized={sendToLogin}
            />
          ) : activeTab === 'entry' ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
          {/* Main Entry Form */}
          <div className="xl:col-span-2 space-y-6">
            {/* Lottery Selection */}
            <div className="bg-white rounded-2xl p-6 border border-[#E2E7E3] shadow-xs space-y-4 dark:bg-slate-900 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                  1
                </span>
                <h2 className="text-sm font-extrabold text-[#17201D] flex items-center gap-2 dark:text-white">
                  <span>Pick Lottery Scheme</span>
                </h2>
              </div>
              <select
                value={selectedLotteryId}
                onChange={(e) => setSelectedLotteryId(e.target.value)}
                className="w-full bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-4 py-3 text-sm text-[#17201D] focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] font-medium dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
              >
                {lotteries.map((l: any) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.code}) — {l.drawDay} {l.isBumper ? '• Bumper' : ''}
                  </option>
                ))}
              </select>
              {selectedLottery && (
                <div className="flex gap-4 text-xs text-[#68736E] font-medium dark:text-slate-400">
                  <span>Ticket: ₹{selectedLottery.ticketPrice}</span>
                  <span>Draw: {selectedLottery.drawDay}</span>
                  <span>Time: {selectedLottery.drawTime}</span>
                </div>
              )}
            </div>

            {/* Draw Details */}
            <div className="bg-white rounded-2xl p-6 border border-[#E2E7E3] shadow-xs space-y-4 dark:bg-slate-900 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                  2
                </span>
                <h2 className="text-sm font-extrabold text-[#17201D] flex items-center gap-2 dark:text-white">
                  <span>Draw Number & Date</span>
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-[#17201D] text-xs block dark:text-slate-300">Draw Number</label>
                  <input
                    type="text"
                    placeholder={selectedLottery ? `${selectedLottery.code}-XXX` : 'e.g. KN-638, SS-534'}
                    value={drawNumber}
                    onChange={(e) => setDrawNumber(e.target.value.toUpperCase())}
                    className="w-full bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2.5 text-xs text-[#17201D] font-mono font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] uppercase tracking-wider dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[#17201D] text-xs block dark:text-slate-300">Draw Date</label>
                  <input
                    type="date"
                    value={drawDate}
                    onChange={(e) => setDrawDate(e.target.value)}
                    className="w-full bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2.5 text-xs text-[#17201D] font-mono focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[#17201D] text-xs block dark:text-slate-300">Draw Time</label>
                  <input
                    type="text"
                    placeholder="3:00 PM"
                    value={drawTime}
                    onChange={(e) => setDrawTime(e.target.value)}
                    className="w-full bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2.5 text-xs text-[#17201D] font-mono font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[#17201D] text-xs block dark:text-slate-300">Source URL</label>
                  <input
                    type="url"
                    placeholder="https://official-source.gov.in/..."
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="w-full bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2.5 text-xs text-[#17201D] focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-2 bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2 cursor-pointer hover:bg-[#F1F4F2] transition-colors dark:bg-slate-950/70 dark:border-slate-700 dark:hover:bg-slate-800">
                  <input
                    type="radio"
                    name="verification"
                    value="OFFICIAL"
                    checked={verificationLevel === 'OFFICIAL'}
                    onChange={() => setVerificationLevel('OFFICIAL')}
                    className="accent-[#0B3B32] dark:accent-emerald-500"
                  />
                  <span className="font-bold text-[#17201D] dark:text-slate-100">OFFICIAL</span>
                  <span className="text-[#68736E] text-[10px] dark:text-slate-400">Certified draw</span>
                </label>
                <label className="flex items-center gap-2 bg-[#F7F7F4] border border-[#E2E7E3] rounded-xl px-3.5 py-2 cursor-pointer hover:bg-[#F1F4F2] transition-colors dark:bg-slate-950/70 dark:border-slate-700 dark:hover:bg-slate-800">
                  <input
                    type="radio"
                    name="verification"
                    value="PROVISIONAL"
                    checked={verificationLevel === 'PROVISIONAL'}
                    onChange={() => setVerificationLevel('PROVISIONAL')}
                    className="accent-[#0B3B32] dark:accent-emerald-500"
                  />
                  <span className="font-bold text-[#17201D] dark:text-slate-100">PROVISIONAL</span>
                  <span className="text-[#68736E] text-[10px] dark:text-slate-400">Pending confirmation</span>
                </label>
              </div>
            </div>

            {/* Prize Tiers */}
            <div className="bg-white rounded-2xl p-6 border border-[#E2E7E3] shadow-xs space-y-4 dark:bg-slate-900 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                    3
                  </span>
                  <h2 className="text-sm font-extrabold text-[#17201D] flex items-center gap-2 dark:text-white">
                    <span>Prizes & Winning Numbers</span>
                  </h2>
                </div>
                <button
                  onClick={addPrizeTier}
                  disabled={prizes.length >= 10}
                  className="p-2 rounded-xl bg-[#0B3B32] text-white hover:bg-[#10201D] transition-colors disabled:opacity-40 disabled:cursor-not-allowed dark:bg-emerald-600 dark:hover:bg-emerald-500"
                  title="Add prize tier"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                {prizes.map((prize, prizeIdx) => (
                  <div
                    key={prizeIdx}
                    className={`border rounded-2xl p-4 transition-colors ${
                      prize.category.trim()
                        ? 'border-[#E2E7E3] bg-[#F7F7F4] dark:border-slate-800 dark:bg-slate-950/60'
                        : 'border-dashed border-[#C5C9C3] bg-transparent dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[10px] font-tabular font-bold text-[#68736E] uppercase dark:text-slate-400">
                        Tier {prizeIdx + 1}
                      </span>
                      {prizes.length > 1 && (
                        <button
                          onClick={() => removePrizeTier(prizeIdx)}
                          className="p-1.5 rounded-lg text-[#68736E] hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-30 dark:text-slate-400 dark:hover:bg-red-950/40"
                          disabled={prizes.length <= 1}
                          aria-label="Remove tier"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                      <div className="space-y-1.5">
                        <label className="font-bold text-[#17201D] text-[10px] block dark:text-slate-300">Category</label>
                        <input
                          type="text"
                          placeholder="1st Prize"
                          value={prize.category}
                          onChange={(e) => updatePrize(prizeIdx, 'category', e.target.value)}
                          className="w-full bg-white border border-[#E2E7E3] rounded-xl px-3 py-2 text-xs text-[#17201D] font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-bold text-[#17201D] text-[10px] block dark:text-slate-300">Amount (₹)</label>
                        <input
                          type="number"
                          placeholder="70,00,000"
                          value={prize.amount}
                          onChange={(e) => updatePrize(prizeIdx, 'amount', e.target.value)}
                          className="w-full bg-white border border-[#E2E7E3] rounded-xl px-3 py-2 text-xs text-[#17201D] font-mono font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-bold text-[#17201D] text-[10px] block dark:text-slate-300">Description</label>
                        <input
                          type="text"
                          placeholder="FOR TICKETS ENDING WITH..."
                          value={prize.description}
                          onChange={(e) => updatePrize(prizeIdx, 'description', e.target.value)}
                          className="w-full bg-white border border-[#E2E7E3] rounded-xl px-3 py-2 text-xs text-[#17201D] focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Winning Numbers */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#68736E] uppercase tracking-wider dark:text-slate-400">
                          Winning Numbers
                        </span>
                        <button
                          onClick={() => addWinningNumber(prizeIdx)}
                          className="text-[10px] font-bold text-[#0B3B32] hover:underline flex items-center gap-1 dark:text-emerald-300"
                        >
                          <Plus className="w-3 h-3" />
                          Add number
                        </button>
                      </div>

                      <div className="space-y-2">
                        {prize.numbers.map((num: any, numIdx: number) => (
                          <div
                            key={numIdx}
                            className="flex items-center gap-2 bg-white rounded-xl px-3 py-2 border border-[#E2E7E3] text-xs dark:bg-slate-900 dark:border-slate-700"
                          >
                            <input
                              type="text"
                              placeholder="PS"
                              maxLength={3}
                              value={num.series}
                              onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'series', e.target.value.toUpperCase())}
                              className="w-14 bg-transparent border-none text-[#17201D] font-mono font-bold text-center focus:outline-hidden focus:ring-0 uppercase dark:text-slate-100"
                            />
                            <span className="text-[#68736E] shrink-0 dark:text-slate-500">+</span>
                            <input
                              type="text"
                              placeholder="6 digits"
                              maxLength={6}
                              value={num.number}
                              onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'number', e.target.value)}
                              className="w-20 bg-transparent border-none text-[#17201D] font-mono font-bold tracking-wider focus:outline-hidden focus:ring-0 dark:text-slate-100"
                            />
                            <span className="text-[#68736E] text-[10px] dark:text-slate-500">→</span>
                            <input
                              type="text"
                              placeholder="PS 320327"
                              value={num.displayNumber}
                              onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'displayNumber', e.target.value)}
                              className="flex-1 bg-[#F7F7F4] border border-[#E2E7E3] rounded-lg px-2.5 py-1.5 text-[#17201D] font-mono font-bold tracking-wider focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32] dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100 dark:focus:ring-emerald-500"
                            />
                            <button
                              onClick={() => removeWinningNumber(prizeIdx, numIdx)}
                              className="p-1.5 rounded-lg text-[#68736E] hover:text-red-500 hover:bg-red-50 transition-colors dark:text-slate-400 dark:hover:bg-red-950/40"
                              aria-label="Remove number"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="w-full bg-[#0B3B32] hover:bg-[#10201D] disabled:bg-[#68736E] text-white py-3.5 rounded-2xl font-bold text-sm shadow-xs transition-colors flex items-center justify-center gap-2 font-tabular dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Publish Result</span>
                </>
              )}
            </button>
          </div>

          {/* Entry Sidebar */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-6 border border-[#E2E7E3] shadow-xs space-y-4 dark:bg-slate-900 dark:border-slate-800">
              <h2 className="text-sm font-extrabold text-[#17201D] flex items-center gap-2 dark:text-slate-100">
                <Calendar className="w-4 h-4 text-[#C8A45D]" />
                Entry Guide
              </h2>
              <div className="space-y-3 text-xs text-[#68736E] dark:text-slate-400">
                <div className="flex gap-3">
                  <span className="text-[#0B3B32] font-bold shrink-0 mt-0.5 dark:text-emerald-400">1.</span>
                  <p>Select the lottery scheme from the dropdown.</p>
                </div>
                <div className="flex gap-3">
                  <span className="text-[#0B3B32] font-bold shrink-0 mt-0.5 dark:text-emerald-400">2.</span>
                  <p>Enter the draw number in the format <code className="bg-[#F7F7F4] px-1 rounded text-[10px] font-mono dark:bg-slate-800 dark:text-slate-200">CODE-NNN</code>.</p>
                </div>
                <div className="flex gap-3">
                  <span className="text-[#0B3B32] font-bold shrink-0 mt-0.5 dark:text-emerald-400">3.</span>
                  <p>Set the official draw date and time.</p>
                </div>
                <div className="flex gap-3">
                  <span className="text-[#0B3B32] font-bold shrink-0 mt-0.5 dark:text-emerald-400">4.</span>
                  <p>Add each prize tier with its amount and winning numbers.</p>
                </div>
                <div className="flex gap-3">
                  <span className="text-[#0B3B32] font-bold shrink-0 mt-0.5 dark:text-emerald-400">5.</span>
                  <p>Click <strong>Publish Result</strong> to save to the database.</p>
                </div>
              </div>
            </div>

            <div className="bg-[#F7F7F4] rounded-2xl p-6 border border-[#E2E7E3] space-y-3 text-xs dark:bg-slate-900 dark:border-slate-800">
              <div className="flex items-center gap-2 text-[#68736E] dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-[#C8A45D]" />
                <span className="font-bold text-[#17201D] dark:text-slate-100">Verification Levels</span>
              </div>
              <p className="text-[#68736E] leading-relaxed dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">OFFICIAL</strong> — Results are treated as certified and take priority over any pending provisional entries.
              </p>
              <p className="text-[#68736E] leading-relaxed dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">PROVISIONAL</strong> — Awaiting gazette confirmation. Provisional entries never overwrite an existing OFFICIAL record.
              </p>
            </div>
          </div>
        </div>
      ) : activeTab === 'whatsapp' ? (
        <WhatsappSubscriptionsPanel
          onUnauthorized={sendToLogin}
          initialSubTab={whatsappSubTab}
          onSubTabChange={setWhatsappSubTab}
        />
      ) : (
        /* History Tab */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E7E3] pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-extrabold text-[#17201D] dark:text-slate-100">
                Recent Draw Records
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Showing {filteredDraws.length} of {draws.length} records
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={drawSearch}
                  onChange={(e) => setDrawSearch(e.target.value)}
                  placeholder="Filter draw number or code..."
                  className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>
              <button
                onClick={loadData}
                disabled={loading}
                className="p-2.5 rounded-xl bg-white border border-[#E2E7E3] hover:bg-[#F7F7F4] text-[#17201D] transition-colors disabled:opacity-40 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#0B3B32] dark:text-emerald-400' : ''}`} />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-[#E2E7E3] space-y-3 dark:bg-slate-900/90 dark:border-slate-800">
              <RefreshCw className="w-6 h-6 animate-spin text-[#0B3B32] mx-auto dark:text-emerald-400" />
              <p className="text-xs text-[#68736E] dark:text-slate-400">Loading draw records...</p>
            </div>
          ) : filteredDraws.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-[#E2E7E3] space-y-4 dark:bg-slate-900/90 dark:border-slate-800">
              <div className="w-12 h-12 rounded-2xl bg-[#F7F7F4] text-[#0B3B32] flex items-center justify-center mx-auto dark:bg-slate-800 dark:text-emerald-300">
                <Database className="w-6 h-6 text-[#C8A45D]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#17201D] dark:text-slate-100">
                  {draws.length === 0 ? 'No Draw Records' : 'No Matching Draws'}
                </h3>
                <p className="text-xs text-[#68736E] max-w-sm mx-auto dark:text-slate-400">
                  {draws.length === 0
                    ? 'When you publish results manually, they will appear here for review.'
                    : 'Clear the search filter or add a new draw entry.'}
                </p>
              </div>
              <button
                onClick={() => handleSelectSection('entry')}
                className="mt-2 px-6 py-2.5 rounded-xl bg-[#0B3B32] text-white text-xs font-bold hover:bg-[#10201D] transition-colors dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Plus className="w-4 h-4 inline mr-1.5" />
                Enter New Result
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDraws.map((d: any) => (
                <div
                  key={d.id}
                  className="bg-white rounded-2xl p-5 border border-[#E2E7E3] hover:border-[#0B3B32]/30 transition-colors shadow-xs dark:bg-slate-900/90 dark:border-slate-800 dark:hover:border-emerald-500/40"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold bg-[#F1F4F2] text-[#0B3B32] px-2 py-0.5 rounded border border-[#E2E7E3] dark:bg-slate-800 dark:text-emerald-300 dark:border-slate-700">
                          {d.lottery?.code}
                        </span>
                        <span className="text-sm font-bold text-[#17201D] dark:text-slate-100">{d.lottery?.name}</span>
                      </div>
                      <div className="flex items-baseline gap-2 text-sm">
                        <span className="text-lg font-black font-mono tracking-wider text-[#17201D] dark:text-slate-100">
                          {d.drawNumber}
                        </span>
                        <span className="text-[#68736E] text-xs dark:text-slate-500">—</span>
                        <span className="text-xs text-[#68736E] font-medium dark:text-slate-400">
                          {d.drawDate && new Date(d.drawDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-[#68736E] dark:text-slate-400">
                        <span className="font-tabular">{d.prizeCount} prize tiers</span>
                        <span className="font-tabular">{d.numberCount} winning numbers</span>
                        <span className={`px-2 py-0.5 rounded-full font-tabular ${
                          d.status === 'PUBLISHED'
                            ? 'bg-[#16845B]/10 text-[#16845B] dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-[#F7F7F4] text-[#68736E] dark:bg-slate-800 dark:text-slate-300'
                        }`}>
                          {d.status}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#68736E] mt-1 shrink-0 dark:text-slate-500" />
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            onClick={() => handleSelectSection('entry')}
            className="w-full py-3.5 rounded-2xl bg-[#0B3B32] text-white text-sm font-bold hover:bg-[#10201D] transition-colors flex items-center justify-center gap-2 font-tabular dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Plus className="w-4 h-4" />
            Enter New Result
          </button>
        </div>
      )}
        </main>
      </div>
    </div>
  );
}

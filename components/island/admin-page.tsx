import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { withProviders } from '@/components/with-providers';
import {
  AlertCircle,
  AlertTriangle,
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

  // Shared admin design primitives. Every screen uses the same card, field and
  // label treatment so the panel feels like one product from end to end.
  const adminCard =
    'rounded-2xl border border-[#E6ECE9] bg-white shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]';
  const adminField =
    'w-full rounded-lg border border-[#D7E0DC] bg-[#F4F7F6] px-3.5 py-2.5 text-xs text-[#0E1F19] placeholder:text-[#6B7F76]/70 focus:border-[#0B875B] focus:bg-white focus:outline-hidden dark:border-[#243B32] dark:bg-[#0B1411] dark:text-white dark:focus:border-[#00C471]';
  const adminLabel =
    'block text-[11px] font-semibold text-[#4E635A] dark:text-[#A6BEB3]';
  const publishedDrawCount = draws.filter((d: any) => d.status === 'PUBLISHED').length;
  const totalWinningNumbers = draws.reduce(
    (sum: number, d: any) => sum + Number(d.numberCount || 0),
    0,
  );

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
    <div className="flex min-h-screen bg-[#F2F6F4] text-[#0E1F19] transition-colors dark:bg-[#0B1411] dark:text-[#ECF3EE]">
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
        {/* Reference-Inspired Greeting Top Header */}
        <header className="sticky top-0 z-30 border-b border-[#E6ECE9] bg-white/95 backdrop-blur-md dark:border-[#1D3029] dark:bg-[#0E1814]/95">
          <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D7E0DC] bg-white text-[#172821] hover:bg-[#F4F7F6] lg:hidden dark:border-[#243B32] dark:bg-[#13221C] dark:text-slate-200"
                aria-label="Open admin sidebar"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[18px] sm:text-[20px] font-medium tracking-tight text-[#4E635A] dark:text-[#A6BEB3] leading-tight">
                  {activeTab === 'overview' ? (
                    <>
                      Welcome back,{' '}
                      <strong className="font-extrabold text-[#0E1F19] dark:text-white">
                        {username}!
                      </strong>
                    </>
                  ) : (
                    <strong className="font-extrabold text-[#0E1F19] dark:text-white">
                      {activeMeta.title}
                    </strong>
                  )}
                </h1>
                <p className="hidden sm:block truncate text-[12px] text-[#6B7F76] dark:text-[#8BA399] mt-0.5">
                  {activeTab === 'overview'
                    ? 'Nice to see you again — here is your KeralaDraws summary.'
                    : activeMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleSelectSection('entry')}
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E9F6F0] px-4 text-[12px] font-bold text-[#0B875B] transition-colors hover:bg-[#D6EFE4] dark:bg-[#0B875B]/20 dark:text-[#5CE8A7] dark:hover:bg-[#0B875B]/30"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Result</span>
              </button>

              <div className="hidden md:flex items-center gap-2.5 pl-2 border-l border-[#E6ECE9] dark:border-[#1D3029]">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0B875B] text-xs font-extrabold text-white shadow-xs">
                  {(username || 'AD').slice(0, 2).toUpperCase()}
                </span>
                <div className="leading-tight">
                  <p className="text-[12px] font-bold text-[#0E1F19] dark:text-white">{username}</p>
                  <p className="text-[11px] text-[#6B7F76] dark:text-[#8BA399]">Administrator</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2F6F4] text-[#4E635A] transition-colors hover:bg-[#E4ECE8] dark:bg-[#13221C] dark:text-[#A6BEB3] dark:hover:bg-[#1A2D25]"
                aria-label={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {themeMode === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => handleSelectSection('security')}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  activeTab === 'security'
                    ? 'bg-[#0B875B] text-white'
                    : 'bg-[#F2F6F4] text-[#4E635A] hover:bg-[#E4ECE8] dark:bg-[#13221C] dark:text-[#A6BEB3] dark:hover:bg-[#1A2D25]'
                }`}
                aria-label="Password & Theme"
                title="Password & Theme"
              >
                <KeyRound className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={refreshAll}
                disabled={loading}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2F6F4] text-[#4E635A] transition-colors hover:bg-[#E4ECE8] disabled:opacity-50 dark:bg-[#13221C] dark:text-[#A6BEB3] dark:hover:bg-[#1A2D25]"
                aria-label="Refresh data"
                title="Refresh dashboard data"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#0B875B]' : ''}`} />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-5 py-6 sm:px-7 space-y-5">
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
                  ? 'bg-[#096F4B]/10 text-[#096F4B] border-[#096F4B]/20 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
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
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Main entry form */}
              <div className="space-y-6 xl:col-span-8">
                {/* Step 1 — Scheme */}
                <section className={`${adminCard} space-y-5 p-6`}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[12px] font-extrabold text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                      1
                    </span>
                    <div>
                      <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                        Pick Lottery Scheme
                      </h2>
                      <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
                        Choose which weekly or bumper draw to publish.
                      </p>
                    </div>
                  </div>
                  <select
                    aria-label="Lottery scheme"
                    value={selectedLotteryId}
                    onChange={(e) => setSelectedLotteryId(e.target.value)}
                    className={`${adminField} h-11 text-[13px] font-semibold`}
                  >
                    {lotteries.map((l: any) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.code}) — {l.drawDay} {l.isBumper ? '• Bumper' : ''}
                      </option>
                    ))}
                  </select>
                  {selectedLottery && (
                    <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-[#4E635A] dark:text-[#A6BEB3]">
                      <span className="rounded-md border border-[#E6ECE9] bg-[#F4F7F6] px-2.5 py-1 dark:border-[#243B32] dark:bg-[#0B1411]">
                        Ticket: ₹{selectedLottery.ticketPrice}
                      </span>
                      <span className="rounded-md border border-[#E6ECE9] bg-[#F4F7F6] px-2.5 py-1 dark:border-[#243B32] dark:bg-[#0B1411]">
                        Draw: {selectedLottery.drawDay}
                      </span>
                      <span className="rounded-md border border-[#E6ECE9] bg-[#F4F7F6] px-2.5 py-1 dark:border-[#243B32] dark:bg-[#0B1411]">
                        Time: {selectedLottery.drawTime}
                      </span>
                    </div>
                  )}
                </section>

                {/* Step 2 — Draw details */}
                <section className={`${adminCard} space-y-5 p-6`}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[12px] font-extrabold text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                      2
                    </span>
                    <div>
                      <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                        Draw Number &amp; Date
                      </h2>
                      <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
                        Match the details printed on the official result.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className={adminLabel}>Draw Number</label>
                      <input
                        type="text"
                        placeholder={selectedLottery ? `${selectedLottery.code}-XXX` : 'e.g. KN-638, SS-534'}
                        value={drawNumber}
                        onChange={(e) => setDrawNumber(e.target.value.toUpperCase())}
                        className={`${adminField} font-mono font-bold uppercase tracking-wider`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className={adminLabel}>Draw Date</label>
                      <input
                        type="date"
                        value={drawDate}
                        onChange={(e) => setDrawDate(e.target.value)}
                        className={`${adminField} font-mono`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className={adminLabel}>Draw Time</label>
                      <input
                        type="text"
                        placeholder="3:00 PM"
                        value={drawTime}
                        onChange={(e) => setDrawTime(e.target.value)}
                        className={`${adminField} font-mono font-bold`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className={adminLabel}>Source URL</label>
                      <input
                        type="url"
                        placeholder="https://official-source.gov.in/..."
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        className={adminField}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className={adminLabel}>Verification level</span>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D7E0DC] bg-[#F4F7F6] px-3.5 py-2 transition-colors hover:bg-[#EAF1EE] dark:border-[#243B32] dark:bg-[#0B1411] dark:hover:bg-[#14231D]">
                        <input
                          type="radio"
                          name="verification"
                          value="OFFICIAL"
                          checked={verificationLevel === 'OFFICIAL'}
                          onChange={() => setVerificationLevel('OFFICIAL')}
                          className="accent-[#0B875B] dark:accent-[#00C471]"
                        />
                        <span className="font-bold text-[#0E1F19] dark:text-slate-100">OFFICIAL</span>
                        <span className="text-[10px] text-[#6B7F76] dark:text-[#8BA399]">Certified draw</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D7E0DC] bg-[#F4F7F6] px-3.5 py-2 transition-colors hover:bg-[#EAF1EE] dark:border-[#243B32] dark:bg-[#0B1411] dark:hover:bg-[#14231D]">
                        <input
                          type="radio"
                          name="verification"
                          value="PROVISIONAL"
                          checked={verificationLevel === 'PROVISIONAL'}
                          onChange={() => setVerificationLevel('PROVISIONAL')}
                          className="accent-[#0B875B] dark:accent-[#00C471]"
                        />
                        <span className="font-bold text-[#0E1F19] dark:text-slate-100">PROVISIONAL</span>
                        <span className="text-[10px] text-[#6B7F76] dark:text-[#8BA399]">Pending confirmation</span>
                      </label>
                    </div>
                  </div>
                </section>

                {/* Step 3 — Prizes */}
                <section className={`${adminCard} space-y-5 p-6`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[12px] font-extrabold text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                        3
                      </span>
                      <div>
                        <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                          Prizes &amp; Winning Numbers
                        </h2>
                        <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
                          Add every prize tier and its winning numbers.
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={addPrizeTier}
                      disabled={prizes.length >= 10}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0B875B] bg-white px-3 text-xs font-semibold text-[#0B875B] transition-colors hover:bg-[#EDF6F2] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#00C471]/60 dark:bg-[#13221C] dark:text-[#5CE8A7] dark:hover:bg-[#1A2D25]"
                      title="Add prize tier"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add tier
                    </button>
                  </div>

                  <div className="space-y-4">
                    {prizes.map((prize, prizeIdx) => (
                      <div
                        key={prizeIdx}
                        className={`rounded-xl border p-4 transition-colors sm:p-5 ${
                          prize.category.trim()
                            ? 'border-[#E6ECE9] bg-[#F7FAF8] dark:border-[#1D3029] dark:bg-[#0B1411]'
                            : 'border-dashed border-[#C5C9C3] bg-transparent dark:border-[#243B32]'
                        }`}
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <span className="rounded-md bg-[#E9F6F0] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                            Tier {prizeIdx + 1}
                          </span>
                          {prizes.length > 1 && (
                            <button
                              onClick={() => removePrizeTier(prizeIdx)}
                              className="rounded-lg p-1.5 text-[#6B7F76] transition-colors hover:bg-red-50 hover:text-red-500 disabled:opacity-30 dark:text-[#8BA399] dark:hover:bg-red-950/40"
                              disabled={prizes.length <= 1}
                              aria-label="Remove tier"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="space-y-1.5">
                            <label className={adminLabel}>Category</label>
                            <input
                              type="text"
                              placeholder="1st Prize"
                              value={prize.category}
                              onChange={(e) => updatePrize(prizeIdx, 'category', e.target.value)}
                              className={`${adminField} bg-white font-bold dark:bg-[#101B17]`}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className={adminLabel}>Amount (₹)</label>
                            <input
                              type="number"
                              placeholder="7000000"
                              value={prize.amount}
                              onChange={(e) => updatePrize(prizeIdx, 'amount', e.target.value)}
                              className={`${adminField} bg-white font-mono font-bold dark:bg-[#101B17]`}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className={adminLabel}>Description</label>
                            <input
                              type="text"
                              placeholder="FOR TICKETS ENDING WITH..."
                              value={prize.description}
                              onChange={(e) => updatePrize(prizeIdx, 'description', e.target.value)}
                              className={`${adminField} bg-white dark:bg-[#101B17]`}
                            />
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B7F76] dark:text-[#8BA399]">
                              Winning Numbers
                            </span>
                            <button
                              onClick={() => addWinningNumber(prizeIdx)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B875B] hover:underline dark:text-[#5CE8A7]"
                            >
                              <Plus className="h-3 w-3" />
                              Add number
                            </button>
                          </div>

                          <div className="space-y-2">
                            {prize.numbers.map((num: any, numIdx: number) => (
                              <div
                                key={numIdx}
                                className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E6ECE9] bg-white px-3 py-2 text-xs dark:border-[#243B32] dark:bg-[#101B17]"
                              >
                                <input
                                  type="text"
                                  placeholder="PS"
                                  maxLength={3}
                                  value={num.series}
                                  onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'series', e.target.value.toUpperCase())}
                                  className="w-14 border-none bg-transparent text-center font-mono font-bold uppercase text-[#0E1F19] focus:outline-hidden focus:ring-0 dark:text-slate-100"
                                />
                                <span className="shrink-0 text-[#6B7F76] dark:text-slate-500">+</span>
                                <input
                                  type="text"
                                  placeholder="6 digits"
                                  maxLength={6}
                                  value={num.number}
                                  onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'number', e.target.value)}
                                  className="w-20 border-none bg-transparent font-mono font-bold tracking-wider text-[#0E1F19] focus:outline-hidden focus:ring-0 dark:text-slate-100"
                                />
                                <span className="text-[10px] text-[#6B7F76] dark:text-slate-500">→</span>
                                <input
                                  type="text"
                                  placeholder="PS 320327"
                                  value={num.displayNumber}
                                  onChange={(e) => updateWinningNumber(prizeIdx, numIdx, 'displayNumber', e.target.value)}
                                  className={`${adminField} min-w-[130px] flex-1 py-1.5 font-mono font-bold tracking-wider`}
                                />
                                <button
                                  onClick={() => removeWinningNumber(prizeIdx, numIdx)}
                                  className="rounded-lg p-1.5 text-[#6B7F76] transition-colors hover:bg-red-50 hover:text-red-500 dark:text-[#8BA399] dark:hover:bg-red-950/40"
                                  aria-label="Remove number"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <button
                  onClick={handleSubmit}
                  disabled={saving}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0B875B] px-6 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[#096F4B] disabled:opacity-50 sm:w-auto"
                >
                  {saving ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Publish Result</span>
                    </>
                  )}
                </button>
              </div>

              {/* Entry sidebar */}
              <div className="space-y-6 xl:col-span-4">
                <div className={`${adminCard} space-y-4 p-6`}>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                      <Calendar className="h-4 w-4" />
                    </span>
                    <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                      Entry Guide
                    </h2>
                  </div>
                  <ol className="space-y-3 text-xs text-[#6B7F76] dark:text-[#8BA399]">
                    {[
                      'Select the lottery scheme from the dropdown.',
                      'Enter the draw number in the format CODE-NNN.',
                      'Set the official draw date and time.',
                      'Add each prize tier with its amount and winning numbers.',
                      'Click Publish Result to save it to the database.',
                    ].map((step, index) => (
                      <li key={step} className="flex gap-3">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[10px] font-bold text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                          {index + 1}
                        </span>
                        <p className="leading-relaxed">{step}</p>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className={`${adminCard} space-y-4 p-6 text-xs`}>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                      <Clock className="h-4 w-4" />
                    </span>
                    <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                      Verification Levels
                    </h2>
                  </div>
                  <p className="leading-relaxed text-[#6B7F76] dark:text-[#8BA399]">
                    <strong className="font-bold text-[#0E1F19] dark:text-white">OFFICIAL</strong> — Results are treated as certified and take priority over any pending provisional entries.
                  </p>
                  <p className="leading-relaxed text-[#6B7F76] dark:text-[#8BA399]">
                    <strong className="font-bold text-[#0E1F19] dark:text-white">PROVISIONAL</strong> — Awaiting gazette confirmation. Provisional entries never overwrite an existing OFFICIAL record.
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
            /* History tab */
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className={`${adminCard} p-5`}>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7F76] dark:text-[#8BA399]">
                    Total Draws
                  </span>
                  <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                    {loading && draws.length === 0 ? '—' : draws.length}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7F76] dark:text-[#8BA399]">Saved draw records</p>
                </div>
                <div className={`${adminCard} p-5`}>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7F76] dark:text-[#8BA399]">
                    Live Results
                  </span>
                  <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#0B875B] font-tabular dark:text-[#5CE8A7]">
                    {loading && draws.length === 0 ? '—' : publishedDrawCount}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7F76] dark:text-[#8BA399]">Published and visible</p>
                </div>
                <div className={`${adminCard} p-5`}>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7F76] dark:text-[#8BA399]">
                    Winning Numbers
                  </span>
                  <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#0E1F19] font-tabular dark:text-white">
                    {loading && draws.length === 0 ? '—' : totalWinningNumbers}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7F76] dark:text-[#8BA399]">Across all saved draws</p>
                </div>
              </div>

              {loading ? (
                <div className={`${adminCard} space-y-3 p-12 text-center`}>
                  <RefreshCw className="mx-auto h-6 w-6 animate-spin text-[#0B875B]" />
                  <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">Loading draw records...</p>
                </div>
              ) : filteredDraws.length === 0 ? (
                <div className={`${adminCard} space-y-4 p-12 text-center`}>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E9F6F0] text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
                    <Database className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#0E1F19] dark:text-white">
                      {draws.length === 0 ? 'No Draw Records' : 'No Matching Draws'}
                    </h3>
                    <p className="mx-auto max-w-sm text-xs text-[#6B7F76] dark:text-[#8BA399]">
                      {draws.length === 0
                        ? 'When you publish results manually, they will appear here for review.'
                        : 'Clear the search filter or add a new draw entry.'}
                    </p>
                  </div>
                  <button
                    onClick={() => handleSelectSection('entry')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B875B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#096F4B]"
                  >
                    <Plus className="h-4 w-4" />
                    Enter New Result
                  </button>
                </div>
              ) : (
                <div className={`${adminCard} overflow-hidden`}>
                  <div className="flex flex-col gap-3 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                        Recent Draw Records
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6B7F76] dark:text-[#8BA399]">
                        Showing {filteredDraws.length} of {draws.length} records
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="relative min-w-[240px] flex-1 sm:flex-none">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7F76] dark:text-[#8BA399]" />
                        <input
                          type="search"
                          value={drawSearch}
                          onChange={(e) => setDrawSearch(e.target.value)}
                          placeholder="Filter draw number or code..."
                          className={`${adminField} h-9 py-0 pl-9`}
                        />
                      </label>
                      <button
                        onClick={loadData}
                        disabled={loading}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D7E0DC] bg-white text-[#4E635A] transition-colors hover:bg-[#F4F7F6] disabled:opacity-40 dark:border-[#243B32] dark:bg-[#13221C] dark:text-[#A6BEB3] dark:hover:bg-[#1A2D25]"
                        title="Refresh"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#0B875B]' : ''}`} />
                      </button>
                      <button
                        onClick={() => handleSelectSection('entry')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B875B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#096F4B]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Enter New Result
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-y border-[#E6ECE9] bg-[#F4F7F6] text-[11px] font-semibold text-[#6B7F76] dark:border-[#1D3029] dark:bg-[#0C1512] dark:text-[#8BA399]">
                        <tr>
                          <th className="px-6 py-3">Lottery</th>
                          <th className="px-4 py-3">Draw Number</th>
                          <th className="px-4 py-3">Draw Date</th>
                          <th className="px-4 py-3">Prizes &amp; Numbers</th>
                          <th className="px-6 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#1D3029]">
                        {filteredDraws.map((d: any) => (
                          <tr key={d.id} className="transition-colors hover:bg-[#F7FAF8] dark:hover:bg-[#14231D]">
                            <td className="px-6 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <span className="inline-flex h-6 items-center rounded-md bg-[#E9F6F0] px-2 font-mono text-[11px] font-bold text-[#0B875B] dark:bg-[#132920] dark:text-[#5CE8A7]">
                                  {d.lottery?.code}
                                </span>
                                <span className="text-[13px] font-semibold text-[#0E1F19] dark:text-white">
                                  {d.lottery?.name}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#0E1F19] dark:text-white">
                              {d.drawNumber}
                            </td>
                            <td className="px-4 py-3.5 text-[12px] text-[#6B7F76] dark:text-[#8BA399]">
                              {d.drawDate
                                ? new Date(d.drawDate).toLocaleDateString('en-IN', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })
                                : '—'}
                            </td>
                            <td className="px-4 py-3.5 text-[12px] text-[#6B7F76] font-tabular dark:text-[#8BA399]">
                              {d.prizeCount} tiers · {d.numberCount} numbers
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                                  d.status === 'PUBLISHED'
                                    ? 'bg-emerald-50 text-[#0B875B] dark:bg-emerald-500/15 dark:text-[#5CE8A7]'
                                    : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                }`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${d.status === 'PUBLISHED' ? 'bg-[#00C471]' : 'bg-amber-500'}`} />
                                {d.status === 'PUBLISHED' ? 'Live' : d.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

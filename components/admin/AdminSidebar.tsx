import React from 'react';
import {
  FileClock,
  ExternalLink,
  Home,
  KeyRound,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Send,
  ShieldAlert,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { AdminThemeMode } from './AdminAccountSecurityPanel';

export type AdminSectionId = 'overview' | 'entry' | 'history' | 'whatsapp' | 'security';
export type WhatsappSectionSubTab = 'directory' | 'send' | 'deliveries';

interface AdminSidebarProps {
  activeSection: AdminSectionId;
  whatsappSubTab: WhatsappSectionSubTab;
  onSelectSection: (section: AdminSectionId, subTab?: WhatsappSectionSubTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  username: string;
  isDevFallback?: boolean;
  drawCount: number;
  activeSubscribers?: number | null;
  themeMode: AdminThemeMode;
  onChangeTheme: (mode: AdminThemeMode) => void;
  loggingOut: boolean;
  onLogout: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeSection,
  whatsappSubTab,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  username,
  isDevFallback = false,
  drawCount,
  activeSubscribers = null,
  themeMode,
  onChangeTheme,
  loggingOut,
  onLogout,
}) => {
  const initials = (username || 'AD').slice(0, 2).toUpperCase();

  const navItemClass = (isActive: boolean, compact: boolean) =>
    `group relative flex h-10 w-full items-center gap-3 rounded-xl text-left text-[13px] font-medium transition-all duration-150 ${
      compact ? 'justify-center px-0' : 'px-3.5'
    } ${
      isActive
        ? 'bg-[#0B3B32] text-white font-semibold shadow-sm shadow-[#0B3B32]/20 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-1 dark:ring-inset dark:ring-emerald-500/30 dark:shadow-none'
        : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100'
    }`;

  const renderBadge = (value: number | string, active: boolean, tone: 'neutral' | 'emerald' = 'neutral') => (
    <span
      className={`ml-auto inline-flex h-5 min-w-[22px] items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-semibold font-tabular ${
        active
          ? 'bg-white/20 text-white dark:bg-emerald-400/20 dark:text-emerald-200'
          : tone === 'emerald'
            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/70 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
            : 'bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300'
      }`}
    >
      {value}
    </span>
  );

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const compact = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col justify-between bg-white dark:bg-[#0C1311]">
        {/* Brand Header */}
        <div className="flex flex-col">
          <div
            className={`flex h-16 items-center border-b border-slate-200/80 dark:border-white/[0.07] ${
              compact ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            <a
              href="/admin"
              className="flex items-center gap-3 min-w-0 group"
              title="KeralaDraws Admin"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B3B32] to-[#16654E] shadow-sm shadow-[#0B3B32]/25 ring-1 ring-inset ring-white/10">
                <img src="/logo.svg" alt="" width="20" height="20" className="h-5 w-5" />
              </span>
              {!compact && (
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-bold tracking-tight text-slate-900 dark:text-white">
                      KeralaDraws
                    </span>
                    <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Pro
                    </span>
                  </div>
                  <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Admin Console
                  </span>
                </div>
              )}
            </a>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            ) : !compact ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {compact && !isMobileDrawer && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.08] dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Navigation */}
          <nav aria-label="Admin navigation" className="space-y-6 px-3 py-5">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                aria-current={activeSection === 'overview' ? 'page' : undefined}
                title={compact ? 'Home' : undefined}
                className={navItemClass(activeSection === 'overview', compact)}
              >
                <Home className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Home</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-slate-500">
                  Lottery Results
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('entry')}
                aria-current={activeSection === 'entry' ? 'page' : undefined}
                title={compact ? 'Add a Result' : undefined}
                className={navItemClass(activeSection === 'entry', compact)}
              >
                <PlusCircle className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Add a Result</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('history')}
                aria-current={activeSection === 'history' ? 'page' : undefined}
                title={compact ? 'Past Results' : undefined}
                className={navItemClass(activeSection === 'history', compact)}
              >
                <FileClock className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Past Results</span>}
                {!compact && renderBadge(drawCount, activeSection === 'history')}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-slate-500">
                  WhatsApp Alerts
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'directory')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'directory'
                    ? 'page'
                    : undefined
                }
                title={compact ? 'Customers' : undefined}
                className={navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'directory',
                  compact
                )}
              >
                <Users className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Customers</span>}
                {!compact &&
                  typeof activeSubscribers === 'number' &&
                  renderBadge(
                    activeSubscribers,
                    activeSection === 'whatsapp' && whatsappSubTab === 'directory',
                    'emerald'
                  )}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'send')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'send' ? 'page' : undefined
                }
                title={compact ? 'Send Alert' : undefined}
                className={navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'send',
                  compact
                )}
              >
                <Send className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Send Alert</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'deliveries')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'deliveries'
                    ? 'page'
                    : undefined
                }
                title={compact ? 'Message Log' : undefined}
                className={navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'deliveries',
                  compact
                )}
              >
                <MessageSquare className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Message Log</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-slate-500">
                  Account
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('security')}
                aria-current={activeSection === 'security' ? 'page' : undefined}
                title={compact ? 'Password & Theme' : undefined}
                className={navItemClass(activeSection === 'security', compact)}
              >
                <KeyRound className="h-[18px] w-[18px] shrink-0" />
                {!compact && <span className="truncate">Password & Theme</span>}
                {!compact && isDevFallback && (
                  <span
                    className="ml-auto inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                    title="Default local password is active"
                  >
                    <ShieldAlert className="h-3 w-3" />
                    Setup
                  </span>
                )}
              </button>
            </div>
          </nav>
        </div>

        {/* Footer Controls */}
        <div className="border-t border-slate-200/80 p-3 space-y-2.5 dark:border-white/[0.07]">
          {!compact ? (
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-white/[0.04]">
              {(
                [
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'system', label: 'Auto', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTheme(id)}
                    aria-pressed={selected}
                    className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-all ${
                      selected
                        ? 'bg-white text-slate-900 font-semibold shadow-xs dark:bg-white/[0.12] dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onChangeTheme(themeMode === 'dark' ? 'light' : 'dark')}
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.06]"
              aria-label="Toggle dark mode"
              title="Toggle dark mode"
            >
              {themeMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}

          <div
            className={`flex items-center rounded-xl border border-slate-200/80 bg-slate-50/90 p-2.5 dark:border-white/[0.07] dark:bg-white/[0.03] ${
              compact ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#0B3B32] to-[#16845B] text-[11px] font-bold text-white shadow-xs">
                {initials}
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-[#0C1311]" />
              </span>
              {!compact && (
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white leading-tight">
                    {username}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    Administrator
                  </p>
                </div>
              )}
            </div>

            {!compact && (
              <button
                type="button"
                onClick={onLogout}
                disabled={loggingOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {!compact && (
            <a
              href="/"
              className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white text-[12px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.03)] transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/[0.05]"
            >
              <span>View Website</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-slate-200/80 transition-[width] duration-200 dark:border-white/[0.07] ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[272px] max-w-[85vw] flex-col border-r border-slate-200 shadow-2xl dark:border-white/[0.08]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

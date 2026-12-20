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
  Sparkles,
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

  const navItemClass = (isActive: boolean) =>
    `group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all ${
      isActive
        ? 'bg-[#0B3B32] text-white shadow-xs dark:bg-emerald-600 dark:text-white'
        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
    }`;

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const compact = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900">
        {/* Top Brand Header */}
        <div>
          <div
            className={`flex h-16 items-center border-b border-slate-200 px-4 dark:border-slate-800 ${
              compact ? 'justify-center' : 'justify-between'
            }`}
          >
            <a
              href="/admin"
              className="flex items-center gap-2.5 min-w-0"
              title="KeralaDraws Admin"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3B32] text-white">
                <Sparkles className="w-4 h-4 text-[#F0D58E]" />
              </span>
              {!compact && (
                <div className="min-w-0">
                  <span className="block truncate text-sm font-extrabold text-slate-900 dark:text-white">
                    KeralaDraws
                  </span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    Admin Panel
                  </span>
                </div>
              )}
            </a>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            ) : !compact ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            ) : null}
          </div>

          {compact && !isMobileDrawer && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={onToggleCollapse}
                className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Clean, Flat Navigation */}
          <nav aria-label="Admin navigation" className="space-y-6 px-3 py-5">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                aria-current={activeSection === 'overview' ? 'page' : undefined}
                title={compact ? 'Home' : undefined}
                className={`${navItemClass(activeSection === 'overview')} ${compact ? 'justify-center px-2' : ''}`}
              >
                <Home className="w-4 h-4 shrink-0" />
                {!compact && <span>Home</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Lottery Results
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('entry')}
                aria-current={activeSection === 'entry' ? 'page' : undefined}
                title={compact ? 'Add a Result' : undefined}
                className={`${navItemClass(activeSection === 'entry')} ${compact ? 'justify-center px-2' : ''}`}
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                {!compact && <span>Add a Result</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('history')}
                aria-current={activeSection === 'history' ? 'page' : undefined}
                title={compact ? 'Past Results' : undefined}
                className={`${navItemClass(activeSection === 'history')} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <FileClock className="w-4 h-4 shrink-0" />
                  {!compact && <span>Past Results</span>}
                </span>
                {!compact && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      activeSection === 'history'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {drawCount}
                  </span>
                )}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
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
                className={`${navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'directory'
                )} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Users className="w-4 h-4 shrink-0" />
                  {!compact && <span>Customers</span>}
                </span>
                {!compact && typeof activeSubscribers === 'number' && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      activeSection === 'whatsapp' && whatsappSubTab === 'directory'
                        ? 'bg-white/20 text-white'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                    }`}
                  >
                    {activeSubscribers}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'send')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'send' ? 'page' : undefined
                }
                title={compact ? 'Send Alert' : undefined}
                className={`${navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'send'
                )} ${compact ? 'justify-center px-2' : ''}`}
              >
                <Send className="w-4 h-4 shrink-0" />
                {!compact && <span>Send Alert</span>}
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
                className={`${navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'deliveries'
                )} ${compact ? 'justify-center px-2' : ''}`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                {!compact && <span>Message Log</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Account
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('security')}
                aria-current={activeSection === 'security' ? 'page' : undefined}
                title={compact ? 'Password & Theme' : undefined}
                className={`${navItemClass(activeSection === 'security')} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  {!compact && <span>Password & Theme</span>}
                </span>
                {!compact && isDevFallback && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
                    title="You are using the default local password"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    Setup
                  </span>
                )}
              </button>
            </div>
          </nav>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 p-3 space-y-3 dark:border-slate-800">
          {!compact ? (
            <div className="rounded-xl bg-slate-100 p-1 grid grid-cols-3 gap-1 dark:bg-slate-950">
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
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                      selected
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onChangeTheme(themeMode === 'dark' ? 'light' : 'dark')}
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle dark mode"
              title="Toggle dark mode"
            >
              {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          <div
            className={`flex items-center rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950 ${
              compact ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0B3B32] text-xs font-bold text-white dark:bg-emerald-600">
                {initials}
              </span>
              {!compact && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {username}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    Signed in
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
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-red-950/60 dark:hover:text-red-300"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            )}
          </div>

          {!compact && (
            <a
              href="/"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>View Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-slate-200 transition-[width] duration-200 dark:border-slate-800 ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 shadow-2xl dark:border-slate-800">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

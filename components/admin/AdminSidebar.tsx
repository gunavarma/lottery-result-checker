import React from 'react';
import {
  Database,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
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
    `group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-all ${
      isActive
        ? 'bg-[#0B3B32] text-white shadow-xs dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-1 dark:ring-emerald-500/40'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
    }`;

  const subItemClass = (isActive: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-[11px] font-semibold transition-colors ${
      isActive
        ? 'bg-emerald-50 text-[#0B3B32] dark:bg-emerald-500/15 dark:text-emerald-300'
        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
    }`;

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const compact = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900">
        {/* Top: Brand + Collapse */}
        <div>
          <div
            className={`flex h-16 items-center border-b border-slate-200/80 px-4 dark:border-slate-800 ${
              compact ? 'justify-center' : 'justify-between'
            }`}
          >
            <a
              href="/admin"
              className="flex items-center gap-2.5 min-w-0"
              title="KeralaDraws Admin Console"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B3B32] to-[#16845B] text-white shadow-xs">
                <Sparkles className="w-4 h-4 text-[#F0D58E]" />
              </span>
              {!compact && (
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                      KeralaDraws
                    </span>
                    <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B3B32] dark:bg-emerald-500/20 dark:text-emerald-300">
                      Admin
                    </span>
                  </div>
                  <span className="block truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Operations Studio
                  </span>
                </div>
              )}
            </a>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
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
                className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Navigation Groups */}
          <nav aria-label="Admin navigation" className="space-y-6 px-3 py-5">
            {/* Group 1: Operations */}
            <div className="space-y-1">
              {!compact && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Workspace
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                aria-current={activeSection === 'overview' ? 'page' : undefined}
                title={compact ? 'Overview' : undefined}
                className={`${navItemClass(activeSection === 'overview')} ${compact ? 'justify-center px-2' : ''}`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                {!compact && <span className="truncate">Overview</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('entry')}
                aria-current={activeSection === 'entry' ? 'page' : undefined}
                title={compact ? 'Publish Result' : undefined}
                className={`${navItemClass(activeSection === 'entry')} ${compact ? 'justify-center px-2' : ''}`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                {!compact && <span className="truncate">Publish Result</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('history')}
                aria-current={activeSection === 'history' ? 'page' : undefined}
                title={compact ? 'Recent Draws' : undefined}
                className={`${navItemClass(activeSection === 'history')} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Database className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">Recent Draws</span>}
                </span>
                {!compact && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      activeSection === 'history'
                        ? 'bg-white/20 text-white dark:bg-emerald-400/20 dark:text-emerald-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {drawCount}
                  </span>
                )}
              </button>
            </div>

            {/* Group 2: Messaging & Subscribers */}
            <div className="space-y-1">
              {!compact && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Messaging & Billing
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'directory')}
                aria-current={activeSection === 'whatsapp' ? 'page' : undefined}
                title={compact ? 'WhatsApp & Subscriptions' : undefined}
                className={`${navItemClass(activeSection === 'whatsapp')} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">WhatsApp Center</span>}
                </span>
                {!compact && typeof activeSubscribers === 'number' && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      activeSection === 'whatsapp'
                        ? 'bg-white/20 text-white dark:bg-emerald-400/20 dark:text-emerald-200'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {activeSubscribers}
                  </span>
                )}
              </button>

              {!compact && (
                <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-2.5 pt-0.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onSelectSection('whatsapp', 'directory')}
                    className={subItemClass(
                      activeSection === 'whatsapp' && whatsappSubTab === 'directory'
                    )}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Subscriber Directory</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSection('whatsapp', 'send')}
                    className={subItemClass(
                      activeSection === 'whatsapp' && whatsappSubTab === 'send'
                    )}
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>Safe Manual Send</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSection('whatsapp', 'deliveries')}
                    className={subItemClass(
                      activeSection === 'whatsapp' && whatsappSubTab === 'deliveries'
                    )}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>Deliveries & Audit</span>
                  </button>
                </div>
              )}
            </div>

            {/* Group 3: Account & Security */}
            <div className="space-y-1">
              {!compact && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Account & Security
                </p>
              )}

              <button
                type="button"
                onClick={() => onSelectSection('security')}
                aria-current={activeSection === 'security' ? 'page' : undefined}
                title={compact ? 'Change Password & Security' : undefined}
                className={`${navItemClass(activeSection === 'security')} ${compact ? 'justify-center px-2' : 'justify-between'}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">Change Password</span>}
                </span>
                {!compact && isDevFallback && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                    title="Development fallback password is active"
                  >
                    <ShieldAlert className="w-2.5 h-2.5" />
                    Default
                  </span>
                )}
              </button>
            </div>
          </nav>
        </div>

        {/* Bottom: Theme Switch + Public link + Operator + Sign Out */}
        <div className="border-t border-slate-200/80 p-3 space-y-3 dark:border-slate-800">
          {!compact ? (
            <div className="rounded-xl bg-slate-100/90 p-1 grid grid-cols-3 gap-1 dark:bg-slate-950/80">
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
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                      selected
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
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
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle dark mode"
              title="Toggle dark mode"
            >
              {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          <div
            className={`flex items-center rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60 ${
              compact ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0B3B32] text-xs font-extrabold text-white dark:bg-emerald-600">
                {initials}
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-slate-900" />
              </span>
              {!compact && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    {username}
                  </p>
                  <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    Authenticated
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
                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>

          {!compact && (
            <a
              href="/"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>Open Public Site</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-slate-200/80 transition-[width] duration-200 dark:border-slate-800 ${
          collapsed ? 'lg:w-20' : 'lg:w-72'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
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

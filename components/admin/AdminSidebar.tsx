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

  // Reference-inspired ultra-minimal dark sidebar: no noisy active boxes,
  // clean bright green icon + label highlight on the active item.
  const navItemClass = (isActive: boolean, compact: boolean) =>
    `group relative flex h-10 items-center gap-3.5 text-left text-[13px] transition-colors duration-150 ${
      compact
        ? 'mx-auto w-10 justify-center rounded-lg px-0'
        : 'mx-3 w-[calc(100%-24px)] rounded-lg px-3.5'
    } ${
      isActive
        ? 'text-[#00C471] font-semibold'
        : 'text-[#8F9E96] font-normal hover:bg-white/[0.04] hover:text-white'
    }`;

  const renderBadge = (value: number | string, active: boolean) => (
    <span
      className={`ml-auto text-[11px] font-mono font-semibold font-tabular ${
        active ? 'text-[#00C471]' : 'text-[#67776F]'
      }`}
    >
      {value}
    </span>
  );

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const compact = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col justify-between bg-[#161B19] text-white">
        {/* Top Wordmark — clean & borderless like the reference */}
        <div>
          <div
            className={`flex h-20 items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-5'
            }`}
          >
            <a href="/admin" className="flex items-center gap-2.5 min-w-0" title="KeralaDraws Admin">
              <img src="/logo.svg" alt="KeralaDraws" width="24" height="24" className="h-6 w-6 shrink-0" />
              {!compact && (
                <span className="truncate text-[17px] font-extrabold tracking-tight text-white">
                  Kerala<span className="text-[#F2C14E]">Draws</span>
                </span>
              )}
            </a>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#8F9E96] hover:bg-white/10 hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            ) : !compact ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#67776F] transition-colors hover:bg-white/10 hover:text-white"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {compact && !isMobileDrawer && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#8F9E96] hover:bg-white/10 hover:text-white"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Clean Minimal Navigation Groups */}
          <nav aria-label="Admin navigation" className="space-y-6 pt-2 pb-6">
            <div className="space-y-1">
              {!compact && (
                <p className="px-5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F6F67]">
                  Admin Control
                </p>
              )}
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                aria-current={activeSection === 'overview' ? 'page' : undefined}
                title={compact ? 'Home' : undefined}
                className={navItemClass(activeSection === 'overview', compact)}
              >
                <Home className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Home</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F6F67]">
                  Results
                </p>
              )}
              <button
                type="button"
                onClick={() => onSelectSection('entry')}
                aria-current={activeSection === 'entry' ? 'page' : undefined}
                title={compact ? 'Add a Result' : undefined}
                className={navItemClass(activeSection === 'entry', compact)}
              >
                <PlusCircle className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Add a Result</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('history')}
                aria-current={activeSection === 'history' ? 'page' : undefined}
                title={compact ? 'Past Results' : undefined}
                className={navItemClass(activeSection === 'history', compact)}
              >
                <FileClock className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Past Results</span>}
                {!compact && renderBadge(drawCount, activeSection === 'history')}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F6F67]">
                  WhatsApp
                </p>
              )}
              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'directory')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'directory' ? 'page' : undefined
                }
                title={compact ? 'Customers' : undefined}
                className={navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'directory',
                  compact,
                )}
              >
                <Users className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Customers</span>}
                {!compact &&
                  typeof activeSubscribers === 'number' &&
                  renderBadge(
                    activeSubscribers,
                    activeSection === 'whatsapp' && whatsappSubTab === 'directory',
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
                  compact,
                )}
              >
                <Send className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Send Alert</span>}
              </button>

              <button
                type="button"
                onClick={() => onSelectSection('whatsapp', 'deliveries')}
                aria-current={
                  activeSection === 'whatsapp' && whatsappSubTab === 'deliveries' ? 'page' : undefined
                }
                title={compact ? 'Message Log' : undefined}
                className={navItemClass(
                  activeSection === 'whatsapp' && whatsappSubTab === 'deliveries',
                  compact,
                )}
              >
                <MessageSquare className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Message Log</span>}
              </button>
            </div>

            <div className="space-y-1">
              {!compact && (
                <p className="px-5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F6F67]">
                  Settings
                </p>
              )}
              <button
                type="button"
                onClick={() => onSelectSection('security')}
                aria-current={activeSection === 'security' ? 'page' : undefined}
                title={compact ? 'Password & Theme' : undefined}
                className={navItemClass(activeSection === 'security', compact)}
              >
                <KeyRound className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">Password & Theme</span>}
                {!compact && isDevFallback && (
                  <ShieldAlert className="ml-auto h-3.5 w-3.5 text-amber-400" />
                )}
              </button>
            </div>
          </nav>
        </div>

        {/* Subtle Minimal Footer */}
        <div className="border-t border-white/[0.06] px-4 py-4 space-y-3">
          {!compact ? (
            <div className="flex items-center justify-between gap-1 rounded-full bg-white/[0.05] p-1">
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
                    className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-full text-[11px] font-medium transition-colors ${
                      selected
                        ? 'bg-[#00C471] text-[#081C15] font-bold'
                        : 'text-[#8F9E96] hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onChangeTheme(themeMode === 'dark' ? 'light' : 'dark')}
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[#8F9E96] hover:bg-white/10 hover:text-white"
              aria-label="Toggle dark mode"
            >
              {themeMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}

          <div className={`flex items-center ${compact ? 'justify-center' : 'justify-between gap-2 px-1'}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#00C471]/20 text-[10px] font-bold text-[#00C471]">
                {initials}
              </span>
              {!compact && (
                <span className="truncate text-[12px] font-medium text-[#C5D1CA]">
                  {username}
                </span>
              )}
            </div>

            {!compact && (
              <div className="flex items-center gap-1">
                <a
                  href="/"
                  title="View website"
                  aria-label="View website"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#67776F] hover:bg-white/10 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onLogout}
                  disabled={loggingOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#67776F] hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 transition-[width] duration-200 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-[244px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[264px] max-w-[85vw] flex-col shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

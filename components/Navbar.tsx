import React, { useState } from 'react';
import Link from '@/components/Link';
import Image from '@/components/Image';
import { usePathname } from '@/hooks/use-pathname';
import { lazy } from '@/components/lazy';
import {
  Menu,
  X,
  Search,
  Bell,
  Clock,
  ShieldCheck,
  ChevronRight,
  Ticket,
  Calendar,
  Home,
  Award,
  Newspaper,
  ScanLine,
} from 'lucide-react';
import { LanguageSelector } from './LanguageSelector';
import { useLanguage } from '@/context/LanguageContext';
import { withLocale } from '@/lib/i18n/client-path';
import { WhatsAppLogo } from '@/components/WhatsAppLogo';

const SearchModal = lazy(() => import('./SearchModal').then((mod) => mod.SearchModal));
const NotificationModal = lazy(() =>
  import('./NotificationModal').then((mod) => mod.NotificationModal)
);

export function Navbar({
  pathname: pathnameProp,
  todayLabel,
}: {
  pathname?: string;
  /**
   * Today's date in IST, formatted by the server. Passed in rather than read on
   * the client so the top bar cannot render two different dates during
   * hydration (a tab left open over midnight would otherwise disagree with the
   * server-rendered HTML).
   */
  todayLabel?: string;
}) {
  const pathnameFromBrowser = usePathname();
  const pathname = pathnameProp ?? pathnameFromBrowser;
  const { t, language } = useLanguage();

  // Internal links keep the reader in the language they are already in. A bare
  // `/results` on `/ml/...` would silently switch the site back to English —
  // which is exactly what made the selector look broken after the first click.
  const href = (path: string) => withLocale(path, language);
  // Active state compares the path without its locale prefix, because the path
  // the server hands the island is `/ml/results` on a localized page.
  const pathForActive = pathname.replace(/^\/(?:ml|ta|hi)(?=\/|$)/, '') || '/';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);

  const navLinks = [
    { label: t('nav.today', 'Today'), href: '/' },
    { label: t('nav.results', 'Results'), href: '/results' },
    { label: t('nav.archive', 'Archive'), href: '/previous-results' },
    { label: t('nav.check_ticket', 'Check Ticket'), href: '/ticket-checker' },
    { label: 'WhatsApp Alerts', href: '/checkout' },
    { label: t('nav.upcoming', 'Upcoming'), href: '/lottery-calendar' },
    { label: t('nav.news', 'News'), href: '/news' },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 bg-white border-b border-[#E3E7E4]">
        {/* Scrolling WhatsApp alert promotion in the top information bar. */}
        <div className="bg-[#0B3B32] text-white/90 text-[11px] py-1.5 px-4 font-medium">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <a href={href('/checkout')} className="kd-alert-marquee group flex min-w-0 flex-1 items-center gap-2 sm:max-w-[65%]" aria-label="WhatsApp alerts: get lottery results and saved-ticket checks. View plans">
              <WhatsAppLogo className="h-4 w-4 shrink-0" />
              <span className="kd-alert-marquee-window min-w-0 flex-1">
                <span className="kd-alert-marquee-track tracking-wide text-[11px] font-semibold group-hover:[animation-play-state:paused]">
                  <span>WhatsApp Alerts · Get verified Kerala lottery results and saved-ticket checks · View plans</span>
                  <span aria-hidden="true">WhatsApp Alerts · Get verified Kerala lottery results and saved-ticket checks · View plans</span>
                </span>
              </span>
            </a>
            <div className="hidden sm:flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-white/80">
                <Clock className="w-3.5 h-3.5 text-[#C8A45D]" />
                <span className="text-[11px] font-medium">
                  {t('ui.daily_draw_time', 'Daily Draw: 3:00 PM IST')}
                </span>
              </span>
              {todayLabel && (
                <span className="flex items-center gap-1.5 text-white/80">
                  <Calendar className="w-3.5 h-3.5 text-[#C8A45D]" />
                  <span className="text-[11px] font-medium font-tabular">{todayLabel}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Main Header */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14 sm:h-16 gap-2 xl:gap-4">
            {/* Brand — smaller logo, tighter layout. `min-w-0` lets the text
                truncate on a narrow phone instead of pushing the icon cluster
                past the viewport edge. */}
            <Link href={href('/')} className="group flex min-w-0 items-center gap-2.5 shrink-0">
              <div className="w-9 h-9 flex items-center justify-center p-0.5 rounded-xl bg-[#0B3B32] ring-1 ring-[#C8A45D]/30">
                <Image
                  src="/logo.svg"
                  alt="KeralaDraws Logo"
                  width={36}
                  height={36}
                  className="w-full h-full object-contain"
                  priority
                />
              </div>
              <div className="leading-tight">
                <span className="text-base font-extrabold text-[#17201D] tracking-tight block leading-none">
                  KeralaDraws
                </span>
                <span className="text-[10px] text-[#0B3B32] font-bold tracking-widest uppercase block mt-0.5 font-tabular">
                  Results, Checker & Alerts
                </span>
              </div>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1">
              {navLinks.map((item) => {
                const isActive =
                  pathForActive === item.href ||
                  (item.href !== '/' && pathForActive.startsWith(item.href));
                const isWhatsApp = item.href === '/checkout';

                return (
                  <Link
                    key={item.href}
                    href={href(item.href)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`h-9 inline-flex items-center gap-1.5 px-2.5 xl:px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#0B3B32] text-white'
                        : 'text-[#161D1A] hover:text-[#0B3B32] hover:bg-[#F4F5F2]'
                    }`}
                  >
                    {isWhatsApp && <WhatsAppLogo className="h-4 w-4 shrink-0" />}
                    <span>
                      {isWhatsApp ? (
                        <>
                          WhatsApp <span className="hidden xl:inline">Alerts</span>
                        </>
                      ) : (
                        item.label
                      )}
                    </span>
                  </Link>
                );
              })}
            </nav>

            {/* Right Actions */}
            <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 shrink-0">
              <Link
                href={href('/ticket-checker')}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#0B3B32] bg-[#EDF3F0] px-3 xl:px-3.5 text-xs font-bold text-[#0B3B32] transition-colors hover:bg-[#0B3B32] hover:text-white whitespace-nowrap shrink-0"
              >
                <ScanLine className="w-3.5 h-3.5 shrink-0" />
                <span>{t('chrome.scan_ticket')}</span>
              </Link>

              <button
                onClick={() => setSearchModalOpen(true)}
                aria-label="Search database"
                className="h-9 inline-flex items-center gap-1.5 xl:gap-2 px-2.5 xl:px-3 rounded-xl text-xs font-semibold text-[#68736E] hover:text-[#17201D] bg-[#F7F7F4] hover:bg-[#F1F4F2] border border-[#E2E7E3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#68736E] shrink-0" />
                <span>{t('nav.search', 'Search')}</span>
                <kbd className="hidden xl:inline text-[10px] font-mono text-[#68736E] bg-white px-1.5 py-0.5 rounded border border-[#E2E7E3]">
                  ⌘K
                </kbd>
              </button>

              <LanguageSelector variant="header" />

              <button
                onClick={() => setNotificationModalOpen(true)}
                aria-label="Notification Preferences"
                className="h-9 w-9 inline-flex items-center justify-center rounded-xl text-[#17201D] hover:text-[#0B3B32] hover:bg-[#F7F7F4] transition-colors shrink-0 cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
              </button>
            </div>

            {/* Mobile Right Icons.
                The compact language selector is hidden on very narrow phones:
                with the brand block beside it, the cluster overflowed a 390px
                viewport by ~30px, and the drawer inside the menu already offers
                the same switch one tap away. */}
            <div className="flex shrink-0 items-center gap-1 lg:hidden">
              <span className="hidden min-[430px]:inline-flex">
                <LanguageSelector variant="compact" />
              </span>
              <button
                onClick={() => setSearchModalOpen(true)}
                aria-label="Open search"
                className="p-2 rounded-xl text-[#17201D] hover:bg-[#F7F7F4]"
              >
                <Search className="w-5 h-5" />
              </button>
              <button
                onClick={() => setNotificationModalOpen(true)}
                aria-label="Notifications"
                className="p-2 rounded-xl text-[#17201D] hover:bg-[#F7F7F4]"
              >
                <Bell className="w-5 h-5" />
              </button>
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Toggle navigation menu"
                className="p-2 rounded-xl text-[#17201D] hover:bg-[#F7F7F4]"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#E3E7E4] bg-white px-4 pt-3 pb-6 space-y-1">
            <div className="pb-3 border-b border-[#E3E7E4] mb-1">
              <LanguageSelector variant="drawer" />
            </div>
            <div className="space-y-0.5">
              {navLinks.map((item) => {
                const isActive = pathForActive === item.href;
                return (
                  <Link
                    key={item.href}
                    href={href(item.href)}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-lg text-sm font-bold transition-colors ${
                      isActive
                        ? 'bg-[#0B3B32] text-white'
                        : 'text-[#161D1A] hover:bg-[#F4F5F2]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {item.href === '/checkout' && <WhatsAppLogo className="h-5 w-5" />}
                      {item.label}
                    </span>
                    <ChevronRight className={`w-4 h-4 ${isActive ? 'text-white/80' : 'text-[#57635E]'}`} />
                  </Link>
                );
              })}
            </div>
            <Link
              href={href('/ticket-checker')}
              onClick={() => setMobileMenuOpen(false)}
              className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-[#0B3B32] hover:bg-[#082B24] px-4 py-3 text-sm font-bold text-white transition-colors"
            >
              <ScanLine className="w-4 h-4" />
              <span>{t('chrome.scan_ticket')}</span>
            </Link>
            <div className="pt-3 mt-2 border-t border-[#E3E7E4] flex items-center gap-1.5 text-xs text-[#57635E] px-2">
              <ShieldCheck className="w-4 h-4 text-[#0B5D45]" />
              <span>{t('chrome.lotis_sync_short')}</span>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#E3E7E4] py-2 px-3 flex items-center justify-around lg:hidden"
      >
        <Link
          href={href('/')}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-bold ${
            pathForActive === '/' ? 'text-[#0B5D45]' : 'text-[#5F6B66] hover:text-[#0B5D45]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>{t('nav.today', 'Today')}</span>
        </Link>
        <Link
          href={href('/results')}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-bold ${
            pathForActive.startsWith('/result')
              ? 'text-[#0B5D45]'
              : 'text-[#5F6B66] hover:text-[#0B5D45]'
          }`}
        >
          <Award className="w-5 h-5" />
          <span>{t('nav.results', 'Results')}</span>
        </Link>
        <Link
          href={href('/ticket-checker')}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-bold ${
            pathForActive === '/ticket-checker' || pathForActive === '/check-ticket'
              ? 'text-[#0B5D45]'
              : 'text-[#5F6B66] hover:text-[#0B5D45]'
          }`}
        >
          <Ticket className="w-5 h-5" />
          <span>{t('ui.check', 'Check')}</span>
        </Link>
        <Link
          href={href('/lottery-calendar')}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-bold ${
            pathForActive.startsWith('/lottery-calendar')
              ? 'text-[#0B5D45]'
              : 'text-[#5F6B66] hover:text-[#0B5D45]'
          }`}
        >
          <Calendar className="w-5 h-5" />
          <span>{t('nav.upcoming', 'Upcoming')}</span>
        </Link>
        <Link
          href={href('/news')}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-bold ${
            pathForActive.startsWith('/news')
              ? 'text-[#0B5D45]'
              : 'text-[#5F6B66] hover:text-[#0B5D45]'
          }`}
        >
          <Newspaper className="w-5 h-5" />
          <span>{t('nav.news', 'News')}</span>
        </Link>
      </nav>

      {searchModalOpen && (
        <SearchModal isOpen onClose={() => setSearchModalOpen(false)} />
      )}

      {notificationModalOpen && (
        <NotificationModal isOpen onClose={() => setNotificationModalOpen(false)} />
      )}
    </>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, FileText, X } from 'lucide-react';
import { WhatsAppLogo } from '@/components/WhatsAppLogo';
import type { Language } from '@/lib/translations';
import { WHATSAPP_OFFER_COPY } from '@/lib/whatsapp/offer-copy';
import { trackEvent, trackWhatsAppSubscriptionClick } from '@/lib/analytics';
import { withLocale } from '@/lib/i18n/client-path';

const SHOWN_KEY = 'kd_whatsapp_offer_shown_this_visit';

function isEligiblePath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return !/^\/(?:[a-z]{2}\/)?(?:checkout(?:\/|$)|admin(?:\/|$)|notification-settings(?:\/|$)|my-tickets(?:\/|$)|my-lotteries(?:\/|$)|whatsapp-subscription\/welcome(?:\/|$))/.test(normalized);
}

export function WhatsAppOfferPopup({ locale = 'en', pathname = '/' }: { locale?: Language; pathname?: string }) {
  const copy = WHATSAPP_OFFER_COPY[locale] || WHATSAPP_OFFER_COPY.en;
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isEligiblePath(pathname)) return;

    try {
      // Show again on a fresh visit/tab. Keep it to one display per tab session
      // so closing the dialog does not make it reopen on every page transition.
      if (sessionStorage.getItem(SHOWN_KEY) === '1') return;
    } catch {
      // Continue without persistence when browser storage is unavailable.
    }

    let elapsed = false;
    const showOffer = () => {
      if (!elapsed || document.visibilityState !== 'visible') return;
      try { sessionStorage.setItem(SHOWN_KEY, '1'); } catch { /* private browsing */ }
      trackEvent('whatsapp_offer_impression', { locale });
      setOpen(true);
      document.removeEventListener('visibilitychange', showOffer);
    };
    const timer = window.setTimeout(() => {
      elapsed = true;
      showOffer();
    }, 1800);
    document.addEventListener('visibilitychange', showOffer);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', showOffer);
    };
  }, [locale, pathname]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
    // dismiss is defined below and intentionally stable for this open cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const dismiss = () => {
    try {
      trackEvent('whatsapp_offer_dismissal', { locale });
    } catch {
      // analytics should never block dismissal
    }
    setOpen(false);
  };

  const checkoutHref = withLocale('/checkout', locale);
  const goToCheckout = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    trackWhatsAppSubscriptionClick({ plan: 'offer_popup' }, () => window.location.assign(checkoutHref));
  };

  const billingUnit = copy.offerPeriod.replace(/^per\s+/i, '');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#10201D]/60 p-3 sm:p-4"
      onMouseDown={(event) => { if (event.target === event.currentTarget) dismiss(); }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-offer-title"
        aria-describedby="whatsapp-offer-description whatsapp-offer-price"
        className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-[520px] overflow-y-auto rounded-2xl border border-[#E3E7E4] bg-white shadow-xl sm:max-h-[calc(100dvh-2rem)]"
      >
        {/* Clean Forest-Green Header */}
        <div className="relative bg-[#0B3B32] px-5 pb-5 pt-5 text-white sm:px-7 sm:pb-6 sm:pt-6">
          <button
            ref={closeRef}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
            aria-label={copy.close}
            className="absolute right-4 top-4 z-20 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#082B24] text-white transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
          >
            <X size={18} />
          </button>

          {/* 1. Offer Badge & Brand Eyebrow */}
          <div className="flex flex-wrap items-center gap-2.5 pr-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C69A3A]/50 bg-[#FAF6ED] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#161D1A]">
              {copy.offerBadge}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#D3DFD9]">
              <WhatsAppLogo className="h-4 w-4 shrink-0" />
              {copy.eyebrow}
            </span>
          </div>

          {/* 2. Benefit Headline */}
          <h2
            id="whatsapp-offer-title"
            className="mt-3.5 max-w-md pr-8 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-[28px]"
          >
            {copy.title}
          </h2>

          {/* 3. Main Visual Focus: Pricing Stage */}
          <div
            id="whatsapp-offer-price"
            className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 rounded-xl border border-white/15 bg-[#082B24] px-4 py-3.5 sm:px-5"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div className="flex items-baseline gap-1.5">
                <span className="font-tabular text-3xl font-black leading-none tracking-tight text-white sm:text-4xl">
                  {copy.offerPrice}
                </span>
                <span className="text-sm font-semibold text-white/90 sm:text-base">
                  / {billingUnit}
                </span>
              </div>

              <del className="font-tabular inline-flex items-baseline gap-1 text-sm font-medium text-white/75 line-through decoration-2 sm:text-base">
                <span>{copy.offerOriginalPrice}</span>
                <span className="text-xs sm:text-sm">/ {billingUnit}</span>
              </del>
            </div>
          </div>

          {/* 4. Supporting Header Copy */}
          <p
            id="whatsapp-offer-description"
            className="mt-3 max-w-md text-xs leading-relaxed text-white/85 sm:text-sm"
          >
            {copy.description}
          </p>
        </div>

        {/* Lower Body */}
        <div className="space-y-4 px-5 py-4 sm:px-7 sm:py-6">
          <p className="flex items-start gap-2.5 text-xs leading-5 text-[#161D1A] sm:text-sm sm:leading-6">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EDF3F0] text-[#0B3B32]">
              <Check size={13} strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span>{copy.savedTickets}</span>
          </p>

          {/* Neat WhatsApp Chat Card Preview */}
          <div className="rounded-xl border border-[#E3E7E4] bg-[#FAFAF8] p-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-[#57635E]">
              <WhatsAppLogo className="h-4 w-4 shrink-0" />
              <span>{copy.previewLabel}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-[#D7DDD8] bg-[#EAE5DA]">
              <div className="flex items-center gap-2 bg-[#0B3B32] px-3 py-1.5 text-white">
                <WhatsAppLogo className="h-5 w-5 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold leading-tight">KeralaDraws</p>
                  <p className="text-[10px] leading-tight text-white/75">WhatsApp</p>
                </div>
              </div>
              <div className="space-y-1.5 p-2.5">
                <div className="max-w-[92%] rounded-lg rounded-tl-sm bg-white px-3 py-1.5 text-[11px] leading-4 text-[#161D1A] border border-[#E3E7E4]/60 sm:text-xs">
                  <p className="font-bold">{copy.previewDraw}</p>
                  <p className="text-[#57635E]">{copy.previewVerified}</p>
                </div>
                <div className="max-w-[92%] rounded-lg rounded-tl-sm bg-white px-3 py-1.5 text-[11px] leading-4 text-[#161D1A] border border-[#E3E7E4]/60 sm:text-xs">
                  <p>{copy.previewNumber}</p>
                  <p className="mt-0.5 font-semibold text-[#0B5D45]">{copy.previewTicket}</p>
                </div>
                <div className="inline-flex max-w-[92%] items-center gap-2 rounded-lg rounded-tl-sm bg-white px-3 py-1.5 text-[11px] font-semibold leading-4 text-[#161D1A] border border-[#E3E7E4]/60 sm:text-xs">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EDF3F0] text-[#0B3B32]">
                    <FileText size={13} aria-hidden="true" />
                  </span>
                  <span>{copy.previewPdf}</span>
                </div>
              </div>
            </div>
            <p className="mt-1.5 text-[10px] leading-4 text-[#57635E]">{copy.previewNote}</p>
          </div>

          {/* Primary & Secondary Actions */}
          <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:items-center">
            <a
              href={checkoutHref}
              onClick={goToCheckout}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B3B32] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#082B24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B3B32] motion-reduce:transition-none"
            >
              <span>{copy.cta}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={dismiss}
              className="min-h-11 cursor-pointer rounded-xl px-4 py-2.5 text-sm font-medium text-[#57635E] transition-colors hover:bg-[#F4F5F2] hover:text-[#161D1A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B3B32] motion-reduce:transition-none"
            >
              {copy.dismiss}
            </button>
          </div>

          <p className="text-[11px] leading-4 text-[#57635E]">{copy.note}</p>
        </div>
      </div>
    </div>
  );
}

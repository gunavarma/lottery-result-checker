import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { WhatsAppLogo } from '@/components/WhatsAppLogo';
import type { Language } from '@/lib/translations';
import {
  WHATSAPP_CARD_COPY,
  WHATSAPP_CHECKER_PROMPT_COPY,
} from '@/lib/whatsapp/offer-copy';
import { withLocale } from '@/lib/i18n/client-path';
import { trackWhatsAppSubscriptionClick } from '@/lib/analytics';

export interface WhatsAppAlertCardProps {
  /** Page or component language */
  locale?: Language;
  /**
   * Card variation:
   * - `standard`: default compact card for result list, homepage, and archive.
   * - `ticket-checker`: contextual prompt shown after ticket check evaluation.
   */
  variant?: 'standard' | 'ticket-checker';
  /** Optional lottery scheme context for attribution in analytics */
  lotteryName?: string;
  /** Optional container style overrides */
  className?: string;
}

export function WhatsAppAlertCard({
  locale = 'en',
  variant = 'standard',
  lotteryName,
  className = '',
}: WhatsAppAlertCardProps) {
  const isChecker = variant === 'ticket-checker';
  const copy = isChecker
    ? (WHATSAPP_CHECKER_PROMPT_COPY[locale] || WHATSAPP_CHECKER_PROMPT_COPY.en)
    : (WHATSAPP_CARD_COPY[locale] || WHATSAPP_CARD_COPY.en);

  const checkoutHref = withLocale('/checkout', locale);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    trackWhatsAppSubscriptionClick(
      {
        plan: isChecker ? 'ticket_checker_prompt' : 'inline_card',
        lotteryName,
      },
      () => {
        window.location.assign(checkoutHref);
      }
    );
  };

  return (
    <aside
      aria-label={copy.eyebrow}
      className={`rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/80 via-white to-white p-5 sm:p-6 text-slate-900 shadow-[0_4px_16px_-6px_rgba(6,78,59,0.1)] ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 sm:gap-6">
        {/* Content area */}
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100/80 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#064E3B]">
            <WhatsAppLogo className="h-4 w-4 shrink-0" />
            <span className="truncate">{copy.eyebrow}</span>
          </div>

          <h3 className="text-base sm:text-lg font-extrabold text-slate-950 tracking-tight leading-snug pt-0.5">
            {copy.title}
          </h3>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
            {copy.description}
          </p>

          <p className="text-[11px] text-slate-500 leading-normal pt-0.5">
            {copy.note}
          </p>
        </div>

        {/* Action CTA */}
        <div className="shrink-0 flex items-center">
          <a
            href={checkoutHref}
            onClick={handleClick}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 py-3 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#043B2C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B]"
          >
            <WhatsAppLogo className="h-4 w-4 shrink-0" />
            <span>{copy.cta}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </a>
        </div>
      </div>
    </aside>
  );
}

export default WhatsAppAlertCard;

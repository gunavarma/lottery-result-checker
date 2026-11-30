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
      className={`rounded-2xl sm:rounded-3xl border border-[#0B3B32]/20 bg-gradient-to-r from-[#0B3B32] via-[#0D463B] to-[#082E26] p-5 sm:p-6 text-white shadow-sm transition-shadow motion-reduce:transition-none ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5 sm:gap-6">
        {/* Content area */}
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#A7F3D0]">
            <WhatsAppLogo className="h-4 w-4 shrink-0" />
            <span className="truncate">{copy.eyebrow}</span>
          </div>

          <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight leading-snug">
            {copy.title}
          </h3>

          <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-2xl">
            {copy.description}
          </p>

          <p className="text-[11px] text-white/60 leading-normal pt-0.5">
            {copy.note}
          </p>
        </div>

        {/* Action CTA */}
        <div className="shrink-0 flex items-center">
          <a
            href={checkoutHref}
            onClick={handleClick}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-xs sm:text-sm font-extrabold text-[#073629] shadow-md transition-colors hover:bg-[#20BD5A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366]"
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

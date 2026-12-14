import React from 'react';
import { formatINR } from '@/lib/format';
import Link from "@/components/Link";

import { PrizeTable } from '@/components/PrizeTable';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { OfficialSourceBadge } from '@/components/OfficialSourceBadge';
import { ResultShareBar } from '@/components/ResultShareBar';
import { NotificationBanner } from '@/components/NotificationBanner';
import { StructuredData } from '@/components/StructuredData';
import { constructMetadata, getBreadcrumbSchema, getFAQSchema } from '@/lib/seo';
import { getRelatedNewsForLottery } from '@/lib/news';
import { NewsCard } from '@/components/NewsComponents';
import { format } from 'date-fns';
import type { Language } from '@/lib/translations';
import { WhatsAppAlertCard } from '@/components/WhatsAppAlertCard';
import {
  Award,
  Calendar,
  Clock,
  MapPin,
  ArrowLeft,
  ArrowRight,
  Ticket,
  FileText,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';

// A single historical draw is immutable once published, so this is cached with
// background revalidation rather than re-rendered on every request.

export default function PermanentResultPage({
  slug,
  drawNumber,
  data,
  locale = 'en',
}: {
  slug: string;
  drawNumber: string;
  data: any;
  locale?: Language;
}) {
  // The Astro route returns an authentic 404 when the draw is unknown.
  if (!data || !data.draw) return null;

  const { draw, previousDraw, nextDraw, relatedDraws } = data;
  const drawDateFormatted = format(new Date(draw.drawDate), 'dd MMMM yyyy');
  const relatedNews = getRelatedNewsForLottery(draw.lottery.slug);

  const breadcrumbs = [
    { name: 'Home', url: '/' },
    { name: 'Results', url: '/results' },
    { name: draw.lottery.name, url: `/lotteries/${draw.lottery.slug}` },
    { name: draw.drawNumber, url: `/results/${draw.lottery.slug}/${draw.drawNumber.toLowerCase()}` },
  ];

  const firstPrize = draw.prizes?.find((p: any) => p.orderIndex === 0);
  const firstWinner = firstPrize?.winningNumbers?.[0];

  const faqs = [
    {
      question: `What is the 1st prize winning number for ${draw.lottery.name} ${draw.drawNumber}?`,
      answer: firstWinner
        ? `The official 1st prize winning ticket for ${draw.lottery.name} (${draw.drawNumber}) held on ${drawDateFormatted} is ${firstWinner.displayNumber} (${formatINR(firstPrize.amount)}).`
        : `Results are certified and published officially on LOTIS.`,
    },
    {
      question: `How do I claim my prize for ${draw.drawNumber}?`,
      answer: `Prizes up to ₹5,000 can be claimed at any authorized lottery shop in Kerala. Prizes between ₹5,000 and ₹1 Lakh must be claimed at District Lottery Offices. Prizes exceeding ₹1 Lakh must be presented to the Directorate of State Lotteries in Thiruvananthapuram or through a nationalized bank within 90 days.`,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-10">
      <StructuredData data={[getBreadcrumbSchema(breadcrumbs), getFAQSchema(faqs)]} />

      <Breadcrumbs
        items={[
          { label: 'Results', href: '/results' },
          { label: draw.lottery.name, href: `/lotteries/${draw.lottery.slug}` },
          { label: draw.drawNumber },
        ]}
      />

      {/* Header Banner */}
      <div className="bg-white rounded-[1.5rem] p-5 sm:p-8 border border-[#DDE5DE] shadow-[0_4px_18px_rgba(24,35,29,0.045)] space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-slate-100 pb-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-3 py-1 rounded-full border border-slate-200">
                {draw.drawNumber}
              </span>
              <span className="font-bold text-xs bg-[#064E3B] text-white px-3 py-1 rounded-full">
                OFFICIAL RESULT
              </span>
            </div>
            <h1 className="text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.12] font-bold text-[#18231D] tracking-[-0.045em]">
              {draw.lottery.name} ({draw.drawNumber}) Lottery Result
            </h1>
            <p className="text-sm sm:text-base leading-7 text-[#5E6B63]">
              Held on <strong>{drawDateFormatted}</strong> at Gorky Bhavan, Thiruvananthapuram. Synchronized directly with official LOTIS gazette.
            </p>
            <div className="pt-1">
              <OfficialSourceBadge
                sourceUrl={draw.sourceDocumentUrl}
                drawNumber={draw.drawNumber}
                drawDate={drawDateFormatted}
              />
            </div>
          </div>

          {firstWinner && (
            <div className="bg-[#EAF3EC] text-[#18231D] rounded-2xl p-5 sm:p-6 text-center shrink-0 min-w-[240px] border border-[#DDE5DE]">
              <span className="text-xs font-bold text-[#21664D] uppercase tracking-wider block font-tabular">
                1st Prize · {formatINR(firstPrize.amount)}
              </span>
              <span className="text-3xl sm:text-4xl font-bold font-mono tracking-wider text-[#18231D] block mt-2">
                {firstWinner.displayNumber}
              </span>
              {firstWinner.location && (
                <span className="text-xs text-[#5E6B63] flex items-center justify-center gap-1 mt-2">
                  <MapPin className="w-3.5 h-3.5 text-[#21664D]" />
                  <span>{firstWinner.location}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/check-ticket?lottery=${draw.lotteryId}&draw=${draw.drawNumber}`}
              className="inline-flex items-center gap-2 bg-[#064E3B] hover:bg-[#043B2C] text-white px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors"
            >
              <Ticket className="w-4 h-4 text-amber-300" />
              <span>Verify Ticket in this Draw</span>
            </Link>
            <Link
              href={`/lotteries/${draw.lottery.slug}`}
              className="inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors"
            >
              <span>{draw.lottery.name} Hub</span>
            </Link>
          </div>

          <ResultShareBar
            title={`${draw.lottery.name} (${draw.drawNumber}) Result`}
            url={`/results/${draw.lottery.slug}/${draw.drawNumber.toLowerCase()}`}
          />
        </div>
      </div>

      {/* Previous / Next Draw Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {previousDraw ? (
          <Link
            href={`/results/${previousDraw.lottery.slug}/${previousDraw.drawNumber.toLowerCase()}`}
            className="bg-white rounded-2xl p-4 border border-[#E2E7E3] hover:border-[#0B3B32]/30 transition-all flex items-center justify-between group shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#F7F7F4] flex items-center justify-center text-[#0B3B32] group-hover:bg-[#0B3B32] group-hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-[#68736E] uppercase block font-tabular">Previous Draw</span>
                <span className="text-xs font-extrabold text-[#17201D] group-hover:text-[#0B3B32] transition-colors">{previousDraw.drawNumber}</span>
              </div>
            </div>
            <span className="text-[11px] text-[#68736E] font-tabular">{format(new Date(previousDraw.drawDate), 'dd MMM yyyy')}</span>
          </Link>
        ) : (
          <div className="bg-[#F7F7F4]/60 rounded-2xl p-4 border border-[#E2E7E3]/60 text-xs text-[#68736E] flex items-center">
            First recorded draw for this scheme
          </div>
        )}

        {nextDraw ? (
          <Link
            href={`/results/${nextDraw.lottery.slug}/${nextDraw.drawNumber.toLowerCase()}`}
            className="bg-white rounded-2xl p-4 border border-[#E2E7E3] hover:border-[#0B3B32]/30 transition-all flex items-center justify-between group shadow-xs"
          >
            <div>
              <span className="text-[10px] font-bold text-[#68736E] uppercase block font-tabular">Next Draw</span>
              <span className="text-xs font-extrabold text-[#17201D] group-hover:text-[#0B3B32] transition-colors">{nextDraw.drawNumber}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[#68736E] font-tabular">{format(new Date(nextDraw.drawDate), 'dd MMM yyyy')}</span>
              <div className="w-8 h-8 rounded-xl bg-[#F7F7F4] flex items-center justify-center text-[#0B3B32] group-hover:bg-[#0B3B32] group-hover:text-white transition-colors">
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </Link>
        ) : (
          <div className="bg-[#F7F7F4]/60 rounded-2xl p-4 border border-[#E2E7E3]/60 text-xs text-[#68736E] flex items-center justify-end">
            Latest published draw
          </div>
        )}
      </div>

      {/* Full Official Prize Breakdown Table */}
      <div className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#17201D]">
          Official Prize Breakdown & Winning Numbers
        </h2>
        <PrizeTable
          lotteryName={draw.lottery.name}
          drawNumber={draw.drawNumber}
          prizes={draw.prizes}
        />
      </div>

      {/* WhatsApp Result Alert Subscription Card */}
      <WhatsAppAlertCard locale={locale} lotteryName={draw.lottery.name} />

      {/* Push Notification Banner */}
      <NotificationBanner
        lotteryId={draw.lotteryId}
        lotteryName={draw.lottery.name}
      />

      {/* Related Draws */}
      {relatedDraws.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#17201D]">
            More {draw.lottery.name} Results
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedDraws.map((d: any) => (
              <Link
                key={d.id}
                href={`/results/${d.lottery.slug}/${d.drawNumber.toLowerCase()}`}
                className="bg-white rounded-2xl p-4 border border-[#E2E7E3] hover:border-[#0B3B32] transition-colors space-y-2 block group shadow-xs"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#17201D] group-hover:text-[#0B3B32]">{d.drawNumber}</span>
                  <span className="text-[#68736E] font-tabular">{format(new Date(d.drawDate), 'dd MMM yyyy')}</span>
                </div>
                <div className="text-[11px] text-[#68736E] flex items-center justify-between pt-1 border-t border-[#E2E7E3]">
                  <span>1st Prize</span>
                  <span className="font-mono font-bold text-[#16845B]">{d.prizes?.[0]?.winningNumbers?.[0]?.displayNumber || 'Published'}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Frequently Asked Questions */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2E7E3] space-y-6">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#0B3B32]" />
          <h2 className="text-lg sm:text-xl font-extrabold text-[#17201D]">
            Frequently Asked Questions: {draw.lottery.name} ({draw.drawNumber})
          </h2>
        </div>
        <div className="space-y-4 text-xs sm:text-sm">
          {faqs.map((faq, idx) => (
            <div key={idx} className="bg-[#F7F7F4] p-4 sm:p-5 rounded-2xl border border-[#E2E7E3] space-y-1.5">
              <h3 className="font-bold text-[#17201D] text-sm sm:text-base">{faq.question}</h3>
              <p className="text-[#68736E] leading-relaxed">{faq.answer}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Related News & Guides */}
      {relatedNews.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#17201D]">
            Related News & Gazette Releases
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {relatedNews.map((article) => (
              <NewsCard key={article.id} article={article} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

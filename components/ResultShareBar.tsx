import React, { useState, useEffect } from 'react';
import { Share2, MessageCircle, Send, Link as LinkIcon, Check } from 'lucide-react';
import { trackResultShare } from '@/lib/analytics';

interface ResultShareBarProps {
  title: string;
  url: string;
}

export function ResultShareBar({ title, url }: ResultShareBarProps) {
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Pre-mount fallback only: once mounted we always use the real browser origin,
  // which is what a shared link must point at. A build-time env value cannot be
  // trusted here (it may be a development origin), so this is the production
  // origin literal rather than another env read.
  const baseOrigin = 'https://www.keraladraws.com';
  const fullUrl = mounted && typeof window !== 'undefined'
    ? `${window.location.origin}${url}`
    : `${baseOrigin}${url}`;

  // The clipboard write is separated from the click handler that reports it so
  // that `handleNativeShare`'s no-Web-Share fallback cannot fire `result_share`
  // twice for a single tap (once as native, once as copy).
  const copyLink = () => {
    const shareLink = typeof window !== 'undefined' ? `${window.location.origin}${url}` : fullUrl;
    navigator.clipboard.writeText(shareLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyLink = () => {
    trackResultShare({ method: 'copy_link' });
    copyLink();
  };

  const handleNativeShare = () => {
    if (navigator.share) {
      const shareLink = typeof window !== 'undefined' ? `${window.location.origin}${url}` : fullUrl;
      trackResultShare({ method: 'native_share' });
      navigator.share({
        title,
        text: `${title} — Official Kerala State Lotteries winning numbers`,
        url: shareLink,
      }).catch(() => {});
    } else {
      handleCopyLink();
    }
  };

  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${title}\n${fullUrl}`)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(fullUrl)}&text=${encodeURIComponent(title)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(fullUrl)}`;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold text-slate-600 flex items-center gap-1.5 mr-1">
        <Share2 className="w-3.5 h-3.5 text-slate-500" />
        <span>Share:</span>
      </span>

      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackResultShare({ method: 'whatsapp' })}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-900 font-semibold flex items-center gap-1.5 transition-colors"
      >
        <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
        <span>WhatsApp</span>
      </a>

      <a
        href={telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackResultShare({ method: 'telegram' })}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1.5 transition-colors"
      >
        <Send className="w-3.5 h-3.5 text-slate-500" />
        <span>Telegram</span>
      </a>

      <a
        href={facebookUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackResultShare({ method: 'facebook' })}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1.5 transition-colors hidden sm:flex"
      >
        <svg className="w-3.5 h-3.5 fill-current text-slate-500" viewBox="0 0 24 24">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
        </svg>
        <span>Facebook</span>
      </a>

      <button
        onClick={handleCopyLink}
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <LinkIcon className="w-3.5 h-3.5 text-slate-500" />}
        <span>{copied ? 'Copied' : 'Copy link'}</span>
      </button>

      <button
        onClick={handleNativeShare}
        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors sm:hidden cursor-pointer"
        title="Share via device"
      >
        <Share2 className="w-4 h-4" />
      </button>
    </div>
  );
}

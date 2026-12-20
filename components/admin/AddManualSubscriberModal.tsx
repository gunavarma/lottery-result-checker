import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, UserPlus, X } from 'lucide-react';

type Props = {
  onClose: () => void;
  onUnauthorized: () => void;
  onCreated: (maskedPhone: string) => void;
};

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function AddManualSubscriberModal({ onClose, onUnauthorized, onCreated }: Props) {
  const defaults = useMemo(() => {
    const start = new Date();
    const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
    return {
      startDate: toDateInputValue(start),
      paidThroughDate: toDateInputValue(end),
    };
  }, []);

  const [phone, setPhone] = useState('+91');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [paidThroughDate, setPaidThroughDate] = useState(defaults.paidThroughDate);
  const [adminNote, setAdminNote] = useState('');
  const [explicitConsent, setExplicitConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdMaskedPhone, setCreatedMaskedPhone] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedPhone = phone.trim().replace(/[\s().-]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(cleanedPhone)) {
      setError('Enter a valid WhatsApp number with country code (for example, +919876543210).');
      return;
    }

    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${paidThroughDate}T23:59:59.999Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setError('Please enter valid start and paid-through dates.');
      return;
    }
    if (end <= start) {
      setError('Paid-through date must be after the subscription start date.');
      return;
    }
    if (!explicitConsent) {
      setError('Please confirm that the customer explicitly agreed to receive WhatsApp result messages.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/whatsapp-subscribers', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          phone: cleanedPhone,
          name: name.trim() || undefined,
          email: email.trim() || undefined,
          startDate: start.toISOString(),
          paidThroughDate: end.toISOString(),
          adminNote: adminNote.trim() || undefined,
          explicitConsent: true,
        }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || 'Could not add subscriber.');
        return;
      }

      const masked = data.subscriber?.maskedPhone || 'Subscriber';
      setCreatedMaskedPhone(masked);
      onCreated(masked);
    } catch {
      setError('Network error while adding subscriber. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-manual-subscriber-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E2E7E3] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E7E3] bg-[#0B3B32] px-5 py-4 text-white dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-[#F0D58E]" />
            <div>
              <h3 id="add-manual-subscriber-title" className="text-base font-extrabold">
                Add Subscriber Manually
              </h3>
              <p className="text-xs text-white/80">
                Marked as Manual — no Razorpay subscription ID attached.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/20 p-1.5 text-white hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdMaskedPhone ? (
          <div className="p-6 space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-extrabold text-[#17201D] dark:text-white">
                Manual subscriber added
              </h4>
              <p className="text-xs text-[#5F6B66] dark:text-slate-400">
                Saved <strong className="font-mono text-[#17201D] dark:text-slate-200">{createdMaskedPhone}</strong> with encrypted phone storage and recorded consent.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#0B3B32] px-5 py-2 text-sm font-bold text-white hover:bg-[#16845B] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <label className="block space-y-1">
              <span className="font-bold text-[#17201D] dark:text-slate-200">
                WhatsApp number (with country code) <span className="text-rose-600">*</span>
              </span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2.5 font-mono text-sm text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              />
              <span className="block text-[11px] text-[#5F6B66] dark:text-slate-400">
                Stored encrypted at rest and hidden by default after saving.
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-bold text-[#17201D] dark:text-slate-200">
                  Subscriber name <span className="font-normal text-[#68736E]">(optional)</span>
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Customer name"
                  className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-[#17201D] dark:text-slate-200">
                  Email <span className="font-normal text-[#68736E]">(optional)</span>
                </span>
                <input
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-bold text-[#17201D] dark:text-slate-200">
                  Subscription start date <span className="text-rose-600">*</span>
                </span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-[#17201D] dark:text-slate-200">
                  Paid-through date <span className="text-rose-600">*</span>
                </span>
                <input
                  type="date"
                  required
                  value={paidThroughDate}
                  min={startDate}
                  onChange={(e) => setPaidThroughDate(e.target.value)}
                  className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-bold text-[#17201D] dark:text-slate-200">
                Admin note <span className="font-normal text-[#68736E]">(optional)</span>
              </span>
              <textarea
                rows={2}
                maxLength={500}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="e.g. Paid via UPI directly on 20 Dec"
                className="w-full rounded-xl border border-[#D8E0DB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#17201D] focus:border-[#0B3B32] focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              />
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#DCE7DF] bg-[#F7FAF8] p-3 cursor-pointer dark:border-slate-700 dark:bg-slate-950">
              <input
                type="checkbox"
                checked={explicitConsent}
                onChange={(e) => setExplicitConsent(e.target.checked)}
                className="mt-0.5 accent-[#0B3B32] dark:accent-emerald-500"
              />
              <span className="text-xs leading-relaxed text-[#17201D] dark:text-slate-200">
                <strong>Required:</strong> I confirm this customer explicitly agreed to receive WhatsApp lottery result messages and can opt out at any time.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E7E3] dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-[#D8E0DB] bg-white px-4 py-2 font-bold text-[#17201D] hover:bg-[#F7F7F4] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B32] px-5 py-2 font-bold text-white hover:bg-[#16845B] disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5" />
                    Add subscriber
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';

export type AdminThemeMode = 'light' | 'dark' | 'system';

interface PasswordStatusResponse {
  success: boolean;
  username?: string;
  source?: 'database' | 'environment' | 'dev-fallback' | 'unconfigured';
  envConfigured?: boolean;
  devFallback?: boolean;
  customPasswordSet?: boolean;
  rotatedAt?: string | null;
  minLength?: number;
  error?: string;
}

interface AdminAccountSecurityPanelProps {
  initialUsername?: string;
  themeMode: AdminThemeMode;
  onChangeTheme: (mode: AdminThemeMode) => void;
  onUnauthorized?: () => void;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Never rotated in database';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function evaluatePasswordChecks(password: string, minLength: number) {
  return {
    length: password.length >= minLength,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
}

export const AdminAccountSecurityPanel: React.FC<AdminAccountSecurityPanelProps> = ({
  initialUsername = 'admin',
  themeMode,
  onChangeTheme,
  onUnauthorized,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [accountInfo, setAccountInfo] = useState<PasswordStatusResponse | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const minLength = accountInfo?.minLength ?? 16;
  const username = accountInfo?.username || initialUsername;

  const loadAccountStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await fetch('/api/admin/password', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (response.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = (await response.json()) as PasswordStatusResponse;
      if (!response.ok || !data.success) {
        setStatusError(data.error || 'Could not load admin credential status.');
        return;
      }
      setAccountInfo(data);
    } catch {
      setStatusError('Network error while checking credential status.');
    } finally {
      setStatusLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadAccountStatus();
  }, [loadAccountStatus]);

  const checks = useMemo(
    () => evaluatePasswordChecks(newPassword, minLength),
    [newPassword, minLength]
  );

  const strengthScore = useMemo(() => {
    let score = 0;
    if (checks.length) score += 2;
    if (checks.upper) score += 1;
    if (checks.lower) score += 1;
    if (checks.digit) score += 1;
    if (checks.symbol) score += 1;
    return score;
  }, [checks]);

  const passwordsMatch =
    confirmPassword.length > 0 && newPassword.length > 0 && newPassword === confirmPassword;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!currentPassword) {
      setFeedback({ type: 'error', text: 'Enter your current password first.' });
      return;
    }
    if (newPassword.length < minLength) {
      setFeedback({
        type: 'error',
        text: `New password must be at least ${minLength} characters long.`,
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      if (response.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = (await response.json()) as {
        success?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !data.success) {
        setFeedback({
          type: 'error',
          text: data.error || 'Unable to update admin password.',
        });
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setConfirmReset(false);
      setFeedback({
        type: 'success',
        text:
          data.message ||
          'Admin password updated. Earlier browser sessions have been invalidated.',
      });
      await loadAccountStatus();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating password.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetToEnv = async () => {
    setFeedback(null);
    setResetting(true);
    try {
      const response = await fetch('/api/admin/password', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (response.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = (await response.json()) as {
        success?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !data.success) {
        setFeedback({
          type: 'error',
          text: data.error || 'Could not reset password to environment setting.',
        });
        return;
      }

      setConfirmReset(false);
      setFeedback({
        type: 'success',
        text:
          data.message ||
          'Reverted to deployment environment password. Earlier sessions invalidated.',
      });
      await loadAccountStatus();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while reverting password.' });
    } finally {
      setResetting(false);
    }
  };

  const sourceBadge = (() => {
    const src = accountInfo?.source;
    if (src === 'database') {
      return {
        label: 'Database-rotated credential',
        tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    }
    if (src === 'environment') {
      return {
        label: 'Environment variable credential',
        tone: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
      };
    }
    if (src === 'dev-fallback') {
      return {
        label: 'Development fallback active',
        tone: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
      };
    }
    return {
      label: 'Checking credential status',
      tone: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  })();

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      {accountInfo?.source === 'dev-fallback' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="text-xs leading-relaxed">
            <p className="font-bold">Development fallback password is active</p>
            <p className="mt-0.5 opacity-90">
              Set a strong custom password below to replace the local development fallback immediately.
            </p>
          </div>
        </div>
      )}

      {statusError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{statusError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAccountStatus()}
            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:hover:bg-red-900/60"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main column: Password Change Form */}
        <div className="lg:col-span-2 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B3B32]/10 text-[#0B3B32] dark:bg-emerald-500/15 dark:text-emerald-300">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  Change Admin Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Updates sign-in credentials with salted PBKDF2-SHA256 hashing and rotates active session timestamps.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadAccountStatus()}
              disabled={statusLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {feedback && (
            <div
              className={`mt-5 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
              }`}
              role="status"
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-5">
            <div>
              <label
                htmlFor="admin-current-password"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Current Password
              </label>
              <div className="relative">
                <input
                  id="admin-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current admin password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B32] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32]/20 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950 dark:focus:ring-emerald-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="admin-new-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="admin-new-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={minLength}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={`At least ${minLength} characters`}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B32] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32]/20 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950 dark:focus:ring-emerald-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="admin-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={minLength}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B32] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0B3B32]/20 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950 dark:focus:ring-emerald-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    aria-label={showConfirm ? 'Hide confirmed password' : 'Show confirmed password'}
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Password Guidance & Strength Bar */}
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Password strength & requirements
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {newPassword.length} / {minLength}+ chars
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((slot) => (
                  <div
                    key={slot}
                    className={`h-1.5 rounded-full transition-colors ${
                      strengthScore >= slot
                        ? strengthScore >= 5
                          ? 'bg-emerald-500'
                          : strengthScore >= 3
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
                <span
                  className={
                    checks.length
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {checks.length ? '✓' : '•'} Minimum {minLength} characters
                </span>
                <span
                  className={
                    checks.upper && checks.lower
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {checks.upper && checks.lower ? '✓' : '•'} Upper & lowercase
                </span>
                <span
                  className={
                    checks.digit
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {checks.digit ? '✓' : '•'} Number
                </span>
                <span
                  className={
                    checks.symbol
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {checks.symbol ? '✓' : '•'} Symbol
                </span>
                <span
                  className={
                    passwordsMatch
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {passwordsMatch ? '✓ Passwords match' : '• Confirmation matches'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Your current tab receives a refreshed cookie; other open admin sessions are signed out automatically.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B3B32] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-all hover:bg-[#10201D] disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Update Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right column: Operator Profile + Theme Appearance */}
        <div className="space-y-6">
          {/* Operator Identity & Source */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Operator Session
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signed in as <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{username}</span>
                </p>
              </div>
            </div>

            <div className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${sourceBadge.tone}`}>
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{sourceBadge.label}</span>
            </div>

            <dl className="space-y-2.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Last rotated</dt>
                <dd className="font-semibold text-slate-800 dark:text-slate-200">
                  {statusLoading ? 'Checking...' : formatDateTime(accountInfo?.rotatedAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Minimum length</dt>
                <dd className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {minLength} chars
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Machine secret</dt>
                <dd className="font-semibold text-slate-800 dark:text-slate-200">Isolated</dd>
              </div>
            </dl>

            {accountInfo?.source === 'database' && accountInfo?.envConfigured && (
              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revert to Environment Password</span>
                  </button>
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 space-y-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
                    <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                      Clear the database override and switch back to the deployment environment password?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResetToEnv()}
                        disabled={resetting}
                        className="flex-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {resetting ? 'Reverting...' : 'Confirm Revert'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        disabled={resetting}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Appearance / Theme Mode Selector */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Dashboard Appearance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Preference is saved in this browser for the admin console only.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'system', label: 'System', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTheme(id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-3 py-3 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#0B3B32] bg-[#0B3B32]/8 text-[#0B3B32] ring-1 ring-[#0B3B32]/20 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                        : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

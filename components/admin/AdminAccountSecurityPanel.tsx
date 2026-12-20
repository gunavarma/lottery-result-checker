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
  if (!value) return 'Not changed yet';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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
        setStatusError(data.error || 'Could not load your account details.');
        return;
      }
      setAccountInfo(data);
    } catch {
      setStatusError('Could not connect. Please try again.');
    } finally {
      setStatusLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadAccountStatus();
  }, [loadAccountStatus]);

  const hasMinLength = newPassword.length >= minLength;
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;

  const passwordSourceLabel = useMemo(() => {
    if (accountInfo?.source === 'database') return 'Custom password saved in panel';
    if (accountInfo?.source === 'environment') return 'Server password';
    if (accountInfo?.source === 'dev-fallback') return 'Default local password';
    return 'Loading...';
  }, [accountInfo?.source]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!currentPassword) {
      setFeedback({ type: 'error', text: 'Please enter your current password.' });
      return;
    }
    if (!hasMinLength) {
      setFeedback({
        type: 'error',
        text: `Your new password must be at least ${minLength} characters long.`,
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'The two new password boxes do not match.' });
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
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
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
          text: data.error || 'Could not update your password.',
        });
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setConfirmReset(false);
      setFeedback({
        type: 'success',
        text: 'Password saved! You stay signed in here, and any other open admin tabs were signed out.',
      });
      await loadAccountStatus();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while saving your password.' });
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
      };
      if (!response.ok || !data.success) {
        setFeedback({
          type: 'error',
          text: data.error || 'Could not reset to the server password.',
        });
        return;
      }

      setConfirmReset(false);
      setFeedback({
        type: 'success',
        text: 'Switched back to your server password.',
      });
      await loadAccountStatus();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while resetting password.' });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {accountInfo?.source === 'dev-fallback' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-bold">You are using the default local password</p>
            <p className="text-xs mt-0.5 text-amber-800 dark:text-amber-200">
              Fill in the form below to set your own private password.
            </p>
          </div>
        </div>
      )}

      {statusError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{statusError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAccountStatus()}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-bold hover:bg-red-50 dark:border-red-800 dark:bg-red-950"
          >
            Try again
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Password Change Card */}
        <div className="lg:col-span-2 rounded-2xl border border-[#E6ECE9] bg-white p-6 sm:p-7 space-y-5 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E9F6F0] text-[#0B875B] dark:bg-[#0B875B]/20 dark:text-[#00C471]">
              <KeyRound className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
                Change Your Password
              </h2>
              <p className="text-sm text-[#6B7F76] dark:text-[#8BA399]">
                Use a memorable password that is at least {minLength} characters long.
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-sm font-medium ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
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

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-current-password"
                className="block text-[12px] font-semibold text-[#172821] dark:text-slate-200 mb-1.5"
              >
                Current password
              </label>
              <div className="relative">
                <input
                  id="admin-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full rounded-lg border border-[#D7E0DC] bg-white px-4 py-2.5 pr-11 text-[13px] text-[#0E1F19] placeholder:text-slate-400 focus:border-[#0B875B] focus:outline-hidden focus:ring-2 focus:ring-[#0B875B]/20 dark:border-[#243B32] dark:bg-[#0B1411] dark:text-white dark:focus:border-[#00C471]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B7F76] hover:bg-[#EAF1EE] dark:text-[#8BA399] dark:hover:bg-[#14231D]"
                  aria-label={showCurrent ? 'Hide password' : 'Show password'}
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-new-password"
                className="block text-[12px] font-semibold text-[#172821] dark:text-slate-200 mb-1.5"
              >
                New password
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
                  placeholder={`Type at least ${minLength} characters`}
                  className="w-full rounded-lg border border-[#D7E0DC] bg-white px-4 py-2.5 pr-11 text-[13px] text-[#0E1F19] placeholder:text-slate-400 focus:border-[#0B875B] focus:outline-hidden focus:ring-2 focus:ring-[#0B875B]/20 dark:border-[#243B32] dark:bg-[#0B1411] dark:text-white dark:focus:border-[#00C471]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B7F76] hover:bg-[#EAF1EE] dark:text-[#8BA399] dark:hover:bg-[#14231D]"
                  aria-label={showNew ? 'Hide password' : 'Show password'}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p
                className={`mt-1.5 text-xs ${
                  hasMinLength
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'text-[#6B7F76] dark:text-[#8BA399]'
                }`}
              >
                {hasMinLength
                  ? `✓ Long enough (${newPassword.length} characters)`
                  : `${newPassword.length} of ${minLength} characters needed`}
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-confirm-password"
                className="block text-[12px] font-semibold text-[#172821] dark:text-slate-200 mb-1.5"
              >
                Type new password again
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
                  placeholder="Repeat your new password"
                  className="w-full rounded-lg border border-[#D7E0DC] bg-white px-4 py-2.5 pr-11 text-[13px] text-[#0E1F19] placeholder:text-slate-400 focus:border-[#0B875B] focus:outline-hidden focus:ring-2 focus:ring-[#0B875B]/20 dark:border-[#243B32] dark:bg-[#0B1411] dark:text-white dark:focus:border-[#00C471]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B7F76] hover:bg-[#EAF1EE] dark:text-[#8BA399] dark:hover:bg-[#14231D]"
                  aria-label={showConfirm ? 'Hide password' : 'Show password'}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className={`mt-1.5 text-xs ${
                    passwordsMatch
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'font-semibold text-red-600 dark:text-red-400'
                  }`}
                >
                  {passwordsMatch ? '✓ Passwords match' : 'Passwords do not match yet'}
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full sm:w-auto h-10 items-center justify-center gap-2 rounded-lg bg-[#0B875B] px-6 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[#096F4B] disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Save New Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Side: Account Summary + Theme */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-6 space-y-4 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <h3 className="text-[15px] font-bold tracking-tight text-[#0E1F19] dark:text-white">
              Theme
            </h3>
            <p className="text-xs text-[#6B7F76] dark:text-[#8BA399]">
              Choose how the admin panel looks on this device. This does not change the public website.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'system', label: 'Auto', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTheme(id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border px-3 py-3 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#0B875B] bg-[#0B875B] text-white dark:border-[#00C471] dark:bg-[#0B875B]'
                        : 'border-[#E6ECE9] bg-[#F4F7F6] text-[#4E635A] hover:bg-[#EAF1EE] dark:border-[#243B32] dark:bg-[#0B1411] dark:text-slate-300 dark:hover:bg-[#14231D]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-6 space-y-3 shadow-[0_2px_10px_rgba(8,28,21,0.03)] dark:border-[#1D3029] dark:bg-[#101B17]">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-[#0B875B] dark:text-emerald-400" />
              <h3 className="text-sm font-extrabold text-[#0E1F19] dark:text-white">
                Your Login Info
              </h3>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#6B7F76] dark:text-[#8BA399]">Username</dt>
                <dd className="font-bold text-[#0E1F19] dark:text-white">{username}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6B7F76] dark:text-[#8BA399]">Password type</dt>
                <dd className="font-semibold text-right text-[#0E1F19] dark:text-white">
                  {statusLoading ? 'Checking...' : passwordSourceLabel}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6B7F76] dark:text-[#8BA399]">Last changed</dt>
                <dd className="font-semibold text-right text-[#0E1F19] dark:text-white">
                  {statusLoading ? 'Checking...' : formatDateTime(accountInfo?.rotatedAt)}
                </dd>
              </div>
            </dl>

            {accountInfo?.source === 'database' && accountInfo?.envConfigured && (
              <div className="border-t border-slate-100 pt-3 dark:border-[#1D3029]">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D7E0DC] px-3 py-2 text-xs font-semibold text-[#4E635A] hover:bg-[#F4F7F6] dark:border-[#243B32] dark:text-slate-300 dark:hover:bg-[#14231D]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Go back to server password</span>
                  </button>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2 dark:border-amber-800 dark:bg-amber-950/40">
                    <p className="text-xs text-amber-900 dark:text-amber-200">
                      Switch back to your original server password?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResetToEnv()}
                        disabled={resetting}
                        className="flex-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {resetting ? 'Switching...' : 'Yes, switch back'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        disabled={resetting}
                        className="rounded-lg border border-[#D7E0DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#4E635A] dark:border-[#243B32] dark:bg-[#101B17] dark:text-slate-200"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

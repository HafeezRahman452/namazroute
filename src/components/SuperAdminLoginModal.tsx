import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Shield, User, X } from 'lucide-react';
import { setSessionToken } from '../lib/firebase';
import { AuthSuccessPayload } from './AuthModal';
import { UserAlarmInfo, UserIftarSettingsInfo, UserProfile } from '../types/masjid';

interface SuperAdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
}

export const SuperAdminLoginModal: React.FC<SuperAdminLoginModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [isConfigured, setIsConfigured] = useState(true);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setCheckingStatus(true);

    fetch('/api/admin/auth/status')
      .then((res) => (res.ok ? res.json() : { configured: true }))
      .then((data: { configured?: boolean }) => {
        if (!active) return;
        setIsConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (active) setIsConfigured(true);
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isConfigured && password.trim() !== confirmPassword.trim()) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = isConfigured ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        sessionToken?: string;
        user?: UserProfile;
        favouriteIds?: string[];
        iftarSettings?: UserIftarSettingsInfo;
        alarms?: UserAlarmInfo[];
      };

      if (!res.ok || !data.user || !data.sessionToken) {
        setError(data.error || 'Invalid Super Admin login or password.');
        return;
      }

      setSessionToken(data.sessionToken);
      onAuthenticated({
        user: data.user,
        favouriteIds: data.favouriteIds,
        iftarSettings: data.iftarSettings,
        alarms: data.alarms,
      });
      onClose();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-slate-900/65 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="super-admin-login-title"
      onClick={onClose}
    >
      <div
        className="safe-bottom w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="h-5 w-5 shrink-0 text-[#063827] dark:text-emerald-400" />
              <h2
                id="super-admin-login-title"
                className="font-display-serif truncate text-base sm:text-lg font-bold text-[#082E20] dark:text-white"
              >
                {isConfigured ? 'Super Admin Login' : 'Set Super Admin Password'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
          {isConfigured
            ? 'Restricted portal. Only authorised Super Admin credentials can unlock system controls.'
            : 'First-time setup: claim your Super Admin login and password. Once saved, it is locked and encrypted on the server.'}
        </p>

        {checkingStatus ? (
          <div className="py-10 text-center text-xs text-slate-500">Checking admin access...</div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="super-admin-username"
                className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
              >
                Admin Login
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="super-admin-username"
                  type="text"
                  autoComplete="username"
                  required
                  placeholder="admin"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="super-admin-password"
                className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="super-admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isConfigured ? 'current-password' : 'new-password'}
                  required
                  minLength={isConfigured ? 1 : 6}
                  placeholder={isConfigured ? 'Enter Super Admin password' : 'Choose admin password (min 6 chars)'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-10 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {!isConfigured && (
              <div>
                <label
                  htmlFor="super-admin-confirm"
                  className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                >
                  Confirm Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="super-admin-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    placeholder="Re-enter admin password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 text-sm font-bold text-white shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Shield className="h-4 w-4" />
              <span>
                {loading
                  ? 'Verifying...'
                  : isConfigured
                  ? 'Unlock Super Admin'
                  : 'Save & Open Super Admin'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

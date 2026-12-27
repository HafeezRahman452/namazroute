import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogIn,
  Phone,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { setSessionToken } from '../lib/firebase';
import { UserAlarmInfo, UserIftarSettingsInfo, UserProfile } from '../types/masjid';

export interface AuthSuccessPayload {
  user: UserProfile;
  favouriteIds?: string[];
  iftarSettings?: UserIftarSettingsInfo;
  alarms?: UserAlarmInfo[];
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'register' | 'login' | 'recover';
  currentArea?: string;
  currentCity?: string;
  onClose: () => void;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
  onGoogleSignIn?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'register',
  currentArea = '',
  currentCity = '',
  onClose,
  onAuthSuccess,
  onGoogleSignIn,
}) => {
  const [mode, setMode] = useState<'register' | 'login' | 'recover'>(initialMode);
  const [mobileNumber, setMobileNumber] = useState('');
  const [pin, setPin] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<{
    userCode: string;
    recoveryCode: string;
    message: string;
    payload: AuthSuccessPayload;
  } | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setSuccessReceipt(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await fetch('/api/auth/register-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobileNumber,
            pin,
            area: currentArea,
            city: currentCity,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          sessionToken?: string;
          recoveryCode?: string;
          user?: UserProfile;
          favouriteIds?: string[];
          iftarSettings?: UserIftarSettingsInfo;
          alarms?: UserAlarmInfo[];
        };
        if (!res.ok || !data.user || !data.sessionToken) {
          setError(data.error || 'Could not create account.');
          return;
        }
        setSessionToken(data.sessionToken);
        setSuccessReceipt({
          userCode: data.user.userCode,
          recoveryCode: data.recoveryCode || '',
          message: 'Account created! Save your Unique User ID and 6-digit Recovery Code.',
          payload: {
            user: data.user,
            favouriteIds: data.favouriteIds,
            iftarSettings: data.iftarSettings,
            alarms: data.alarms,
          },
        });
      } else if (mode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobileNumber,
            pin,
            area: currentArea,
            city: currentCity,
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
          setError(data.error || 'Invalid mobile number or 4-digit PIN.');
          return;
        }
        setSessionToken(data.sessionToken);
        onAuthSuccess({
          user: data.user,
          favouriteIds: data.favouriteIds,
          iftarSettings: data.iftarSettings,
          alarms: data.alarms,
        });
        onClose();
      } else {
        const res = await fetch('/api/auth/recover-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobileNumber,
            recoveryCode,
            newPin: pin,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          sessionToken?: string;
          newRecoveryCode?: string;
          user?: UserProfile;
          favouriteIds?: string[];
          iftarSettings?: UserIftarSettingsInfo;
          alarms?: UserAlarmInfo[];
        };
        if (!res.ok || !data.user || !data.sessionToken) {
          setError(data.error || 'PIN recovery failed.');
          return;
        }
        setSessionToken(data.sessionToken);
        setSuccessReceipt({
          userCode: data.user.userCode,
          recoveryCode: data.newRecoveryCode || '',
          message: 'PIN updated securely! Save your new 6-digit Recovery Code.',
          payload: {
            user: data.user,
            favouriteIds: data.favouriteIds,
            iftarSettings: data.iftarSettings,
            alarms: data.alarms,
          },
        });
      }
    } catch {
      setError('Network error. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="safe-bottom w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="auth-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
            {mode === 'register'
              ? 'Register as User'
              : mode === 'login'
              ? 'Sign In with Mobile & PIN'
              : 'Recover 4-Digit PIN'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {successReceipt ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                {successReceipt.message}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl bg-white dark:bg-slate-900 p-3 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-[11px] font-medium text-slate-500">Your Unique User ID</p>
                  <p className="mt-0.5 font-mono-tabular text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {successReceipt.userCode}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 p-3 border border-amber-200 dark:border-amber-800">
                  <p className="text-[11px] font-medium text-slate-500">PIN Recovery Code</p>
                  <p className="mt-0.5 font-mono-tabular text-base font-bold text-amber-700 dark:text-amber-400">
                    {successReceipt.recoveryCode}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                Please write down or screenshot your recovery code. Your 4-digit PIN is encrypted and never stored in plain text.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onAuthSuccess(successReceipt.payload);
                onClose();
              }}
              className="min-h-[48px] w-full rounded-2xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Continue to Smart Masjid Finder
            </button>
          </div>
        ) : (
          <>
            {/* Mode Switcher */}
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[36px] rounded-lg cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[36px] rounded-lg cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('recover');
                  setError(null);
                }}
                className={`min-h-[36px] rounded-lg cursor-pointer ${
                  mode === 'recover'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Reset PIN
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Mobile Number
                </label>
                <div className="relative mt-1.5">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    required
                    placeholder="Enter 10-digit mobile number"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    className="h-12 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 font-mono-tabular text-base text-slate-900 dark:text-white focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Simple registration — only mobile number and 4-digit PIN required.
                </p>
              </div>

              {mode === 'recover' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    6-Digit Recovery Code
                  </label>
                  <div className="relative mt-1.5">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="6-digit code from registration"
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="h-12 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 font-mono-tabular text-base tracking-widest text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {mode === 'recover' ? 'New 4-Digit PIN' : '4-Digit Password / PIN'}
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    placeholder="••••"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-12 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 font-mono-tabular text-lg tracking-[0.4em] text-slate-900 dark:text-white focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {mode === 'register' ? (
                  <>
                    <UserPlus className="h-4.5 w-4.5" />
                    <span>{loading ? 'Creating Account...' : 'Create Account (Auto User ID)'}</span>
                  </>
                ) : mode === 'login' ? (
                  <>
                    <LogIn className="h-4.5 w-4.5" />
                    <span>{loading ? 'Signing In...' : 'Sign In'}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4.5 w-4.5" />
                    <span>{loading ? 'Resetting PIN...' : 'Update 4-Digit PIN'}</span>
                  </>
                )}
              </button>
            </form>

            {onGoogleSignIn && (
              <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onGoogleSignIn();
                    onClose();
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Super Admin / Google Sign-In</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

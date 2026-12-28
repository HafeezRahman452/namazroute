import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { authFetch, clearSessionToken, setSessionToken, signInWithGoogle } from '../lib/firebase';
import { UserAlarmInfo, UserIftarSettingsInfo, UserProfile } from '../types/masjid';

export interface AuthSuccessPayload {
  user: UserProfile;
  favouriteIds?: string[];
  iftarSettings?: UserIftarSettingsInfo;
  alarms?: UserAlarmInfo[];
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'register' | 'login' | 'forgot' | 'recover';
  currentArea?: string;
  currentCity?: string;
  onClose: () => void;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
  onGoogleSignIn?: () => void;
}

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'h-4.5 w-4.5' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.45c-.28 1.48-1.12 2.74-2.38 3.59v2.98h3.85c2.25-2.08 3.57-5.14 3.57-8.81z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.92l-3.85-2.98c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.08C3.24 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.25 14.28A7.22 7.22 0 0 1 4.88 12c0-.79.14-1.56.37-2.28V6.64H1.27A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.27 5.36l3.98-3.08z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.24 2.7 1.27 6.64l3.98 3.08c.95-2.85 3.61-4.97 6.75-4.97z"
    />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  currentArea = '',
  currentCity = '',
  onClose,
  onAuthSuccess,
  onGoogleSignIn,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'recover'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleResetLoading, setGoogleResetLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<{
    recoveryCode: string;
    message: string;
    payload: AuthSuccessPayload;
  } | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setInfoMessage(null);
      setSuccessReceipt(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await fetch('/api/auth/register-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: fullName.trim(),
            identifier: identifier.trim(),
            password: password.trim(),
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
          recoveryCode: data.recoveryCode || '',
          message: 'Account created successfully! Save your 6-digit Recovery Code.',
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
            identifier: identifier.trim(),
            password: password.trim(),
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
          setError(data.error || 'Invalid email/mobile or password/PIN.');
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
      } else if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: identifier.trim() }),
        });
        const data = (await res.json()) as { message?: string; error?: string };
        if (!res.ok) {
          setError(data.error || 'Could not process request.');
          return;
        }
        setInfoMessage(
          data.message ||
            'Reset request logged. Use Recover Account with your 6-digit Recovery Code or verify with Google below.'
        );
      } else {
        const res = await fetch('/api/auth/recover-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: identifier.trim(),
            recoveryCode: recoveryCode.trim(),
            newPassword: password.trim(),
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
          setError(data.error || 'Account recovery failed.');
          return;
        }
        setSessionToken(data.sessionToken);
        setSuccessReceipt({
          recoveryCode: data.newRecoveryCode || '',
          message: 'Account recovered! Save your new 6-digit Recovery Code.',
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

  const handleForgotGoogleReset = async () => {
    setError(null);
    if (password.trim().length < 4) {
      setError('Enter your new password or 4-digit PIN (min 4 characters) first.');
      return;
    }
    setGoogleResetLoading(true);
    try {
      clearSessionToken();
      await signInWithGoogle();
      const res = await authFetch('/api/auth/set-password-google', {
        method: 'POST',
        body: JSON.stringify({ newPassword: password.trim() }),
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
        setError(data.error || 'Could not reset password via Google.');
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
    } catch {
      setError('Google verification was cancelled or blocked.');
    } finally {
      setGoogleResetLoading(false);
    }
  };

  const isSubPage = mode === 'forgot' || mode === 'recover';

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
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (isSubPage) {
                  setMode('login');
                  setError(null);
                  setInfoMessage(null);
                } else {
                  onClose();
                }
              }}
              aria-label="Back"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <h2
              id="auth-modal-title"
              className="font-display-serif truncate text-base sm:text-lg font-bold text-[#082E20] dark:text-white"
            >
              {mode === 'login'
                ? 'Existing Login'
                : mode === 'register'
                ? 'New User'
                : mode === 'forgot'
                ? 'Forgot Password / PIN'
                : 'Recover Account'}
            </h2>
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

        {successReceipt ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                {successReceipt.message}
              </p>
              {successReceipt.recoveryCode && (
                <div className="mt-4 rounded-xl bg-white dark:bg-slate-900 p-3.5 border border-amber-200 dark:border-amber-800">
                  <p className="text-[11px] font-medium text-slate-500">
                    6-Digit Account Recovery Code
                  </p>
                  <p className="mt-1 font-mono-tabular text-xl font-bold tracking-widest text-amber-700 dark:text-amber-400">
                    {successReceipt.recoveryCode}
                  </p>
                </div>
              )}
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                Save this recovery code in case you ever forget your password or PIN.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onAuthSuccess(successReceipt.payload);
                onClose();
              }}
              className="min-h-[48px] w-full rounded-2xl bg-[#063827] hover:bg-[#042A1D] text-sm font-bold text-white cursor-pointer"
            >
              Continue to Smart Masjid Finder
            </button>
          </div>
        ) : (
          <>
            {/* Tabs ONLY for Login / New User — Forgot & Recover are separate dedicated views */}
            {!isSubPage && (
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-[#E6DEC8] dark:border-slate-700 bg-[#F4EFE4] dark:bg-slate-800 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[38px] rounded-xl cursor-pointer transition-all ${
                    mode === 'login'
                      ? 'bg-[#063827] text-white shadow-xs'
                      : 'text-[#3F4E47] dark:text-slate-300'
                  }`}
                >
                  Existing Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[38px] rounded-xl cursor-pointer transition-all ${
                    mode === 'register'
                      ? 'bg-[#063827] text-white shadow-xs'
                      : 'text-[#3F4E47] dark:text-slate-300'
                  }`}
                >
                  New User
                </button>
              </div>
            )}

            {/* Google button ONLY inside New User tab (NOT in Existing Login) */}
            {onGoogleSignIn && mode === 'register' && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => {
                    onGoogleSignIn();
                    onClose();
                  }}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span>Continue with Google (Gmail)</span>
                </button>
                <div className="my-3.5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                  <span className="text-[11px] font-medium text-slate-400">
                    or register with Email / Mobile
                  </span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-3.5 space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-[#082E20] dark:text-slate-300">
                    Full Name
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      autoComplete="name"
                      placeholder="Enter your name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#082E20] dark:text-slate-300">
                  Email or Mobile Number
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    placeholder="name@gmail.com or 10-digit mobile"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              {mode === 'recover' && (
                <div>
                  <label className="block text-xs font-bold text-[#082E20] dark:text-slate-300">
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
                      onChange={(e) =>
                        setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-3 font-mono-tabular text-sm tracking-widest text-slate-900 dark:text-white focus:border-[#063827] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <label className="block text-xs font-bold text-[#082E20] dark:text-slate-300">
                    {mode === 'recover' ? 'New Password or 4-Digit PIN' : 'Password or 4-Digit PIN'}
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      minLength={4}
                      maxLength={64}
                      required
                      placeholder="Min 4 characters or 4-digit PIN"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-10 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {infoMessage && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1.5">
                  <p>{infoMessage}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('recover');
                      setInfoMessage(null);
                    }}
                    className="font-bold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
                  >
                    Open Recover Account →
                  </button>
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
                {mode === 'register' ? (
                  <>
                    <UserPlus className="h-4.5 w-4.5" />
                    <span>{loading ? 'Creating Account...' : 'Create User Account'}</span>
                  </>
                ) : mode === 'login' ? (
                  <>
                    <LogIn className="h-4.5 w-4.5" />
                    <span>{loading ? 'Signing In...' : 'Sign In'}</span>
                  </>
                ) : mode === 'forgot' ? (
                  <>
                    <span>{loading ? 'Checking Account...' : 'Request Password Reset'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4.5 w-4.5" />
                    <span>{loading ? 'Recovering...' : 'Recover & Sign In'}</span>
                  </>
                )}
              </button>

              {mode === 'login' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="text-xs font-semibold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
                  >
                    Forgot Password / PIN?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('recover');
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="text-xs font-semibold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
                  >
                    Recover Account
                  </button>
                </div>
              )}
            </form>

            {mode === 'forgot' && (
              <div className="mt-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <label className="block text-xs font-bold text-[#082E20] dark:text-slate-300">
                  Gmail user? Set a new password via Google
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  minLength={4}
                  maxLength={64}
                  placeholder="Enter new password or 4-digit PIN"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-[#063827] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleForgotGoogleReset}
                  disabled={googleResetLoading}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span>
                    {googleResetLoading ? 'Verifying Google...' : 'Verify with Google & Reset'}
                  </span>
                </button>
              </div>
            )}

            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#EAE1CE] dark:border-slate-800 bg-[#F7F3EA] dark:bg-slate-800/60 px-3 py-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#063827] dark:text-emerald-400" />
              <p className="text-[11px] leading-snug text-[#42524B] dark:text-slate-300">
                General users can view timings, navigate, and set personal alarms. Masjid info is managed only by verified Masjid members.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { setSessionToken } from '../lib/firebase';
import type { UserAlarmInfo, UserIftarSettingsInfo, UserMembership, UserProfile } from '../types/masjid';

export interface StaffAuthSuccessPayload {
  sessionToken?: string;
  user: UserProfile;
  favouriteIds?: string[];
  memberships?: UserMembership[];
  iftarSettings?: UserIftarSettingsInfo | null;
  alarms?: UserAlarmInfo[];
  primaryMasjidId?: number | null;
}

interface PendingRequestSummary {
  id: number;
  requestType: string;
  masjidId: number | null;
  masjidName: string;
  area: string;
  city: string;
  applicantRole: string;
  status: string;
  reviewNotes: string;
  createdAt: string;
}

interface MasjidStaffAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStaffAuthenticated: (payload: StaffAuthSuccessPayload, targetMasjidId: number | null) => void;
  onOpenRegisterMasjid?: () => void;
}

type StaffAuthView = 'login' | 'forgot' | 'pending' | 'reset_done';

export const MasjidStaffAuthModal: React.FC<MasjidStaffAuthModalProps> = ({
  isOpen,
  onClose,
  onStaffAuthenticated,
  onOpenRegisterMasjid,
}) => {
  const [view, setView] = useState<StaffAuthView>('login');
  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);

  // Forgot / Reset PIN state
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<StaffAuthSuccessPayload | null>(null);
  const [pendingRequests, setPendingRequests] = useState<PendingRequestSummary[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setForgotNotice(null);
    setPin('');
    setNewPin('');
    setConfirmNewPin('');
    setRecoveryCode('');
    setView('login');
    onClose();
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Enter your registered 10-digit mobile number.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('Enter your 4-digit numeric PIN.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/masjid-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber: digits, pin: pin.trim() }),
      });
      const data = (await res.json()) as StaffAuthSuccessPayload & {
        error?: string;
        accessStatus?: 'active' | 'pending_approval';
        pendingRequests?: PendingRequestSummary[];
      };

      if (!res.ok) {
        setError(data.error || 'Invalid mobile number or 4-digit PIN.');
        return;
      }

      if (data.sessionToken) {
        setSessionToken(data.sessionToken);
      }

      if (data.accessStatus === 'pending_approval') {
        setPendingPayload(data);
        setPendingRequests(data.pendingRequests ?? []);
        setView('pending');
        return;
      }

      onStaffAuthenticated(data, data.primaryMasjidId ?? data.user.memberships?.[0]?.masjidId ?? null);
      resetAndClose();
    } catch {
      setError('Network error while connecting to Masjid Staff Login. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestForgotPin = async () => {
    setError(null);
    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Enter your 10-digit registered mobile number first.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/masjid-auth/forgot-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber: digits }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not log Forgot PIN request.');
        return;
      }
      setForgotNotice(
        data.message ||
          'Enter your 6-digit Recovery Code below to immediately set a new 4-digit PIN.'
      );
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Enter your registered 10-digit mobile number.');
      return;
    }
    if (!/^\d{6}$/.test(recoveryCode.trim())) {
      setError('Enter the 6-digit Recovery Code given when your account was created.');
      return;
    }
    if (!/^\d{4}$/.test(newPin.trim())) {
      setError('New PIN must be exactly 4 digits.');
      return;
    }
    if (newPin.trim() !== confirmNewPin.trim()) {
      setError('New 4-digit PIN and Confirm PIN do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/masjid-auth/reset-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: digits,
          recoveryCode: recoveryCode.trim(),
          newPin: newPin.trim(),
        }),
      });
      const data = (await res.json()) as StaffAuthSuccessPayload & {
        error?: string;
        newRecoveryCode?: string;
        pendingRequests?: PendingRequestSummary[];
      };
      if (!res.ok) {
        setError(data.error || 'Invalid mobile number or recovery code.');
        return;
      }

      if (data.sessionToken) {
        setSessionToken(data.sessionToken);
      }
      setNewRecoveryCode(data.newRecoveryCode ?? null);
      setPendingPayload(data);
      setPendingRequests(data.pendingRequests ?? []);
      setView('reset_done');
    } catch {
      setError('Network error during PIN reset. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const roleLabel = (role: string) =>
    role === 'committee_member'
      ? 'Committee Member'
      : role === 'imam'
      ? 'Imam'
      : role === 'muazzin'
      ? 'Muazzin'
      : role.replace('_', ' ');

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F5132] to-[#166534] px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-[#FDE68A]" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">
                {view === 'forgot'
                  ? 'Reset Masjid Staff PIN'
                  : view === 'pending'
                  ? 'Approval Pending'
                  : view === 'reset_done'
                  ? 'PIN Updated Securely'
                  : 'Masjid Staff Login'}
              </h2>
              <p className="text-[11px] text-emerald-100">
                Imam • Muazzin • Committee Member (Mobile + 4-Digit PIN)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* VIEW 1: MOBILE + 4-DIGIT PIN LOGIN */}
          {view === 'login' && (
            <form onSubmit={handleStaffLogin} className="space-y-4">
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-[11px] text-emerald-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F5132] shrink-0" />
                <span>
                  Direct access to your isolated Masjid Dashboard. Strictly limited to the 2 authorised members per Masjid.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Registered Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))}
                    placeholder="10-digit mobile number"
                    autoComplete="tel"
                    className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-gray-700">4-Digit PIN</label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setView('forgot');
                    }}
                    className="text-xs font-semibold text-[#0F5132] hover:underline"
                  >
                    Forgot PIN?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full pl-10 pr-10 py-3 rounded-xl border border-gray-200 text-base font-bold tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 rounded-xl bg-[#0F5132] hover:bg-[#0B3D25] disabled:opacity-60 text-white text-sm font-bold shadow-md transition-colors"
              >
                {busy ? 'Verifying Credentials...' : 'Login to Masjid Dashboard'}
              </button>

              {onOpenRegisterMasjid && (
                <div className="pt-2 border-t border-gray-100 text-center">
                  <p className="text-xs text-gray-500 mb-1.5">
                    New Imam, Muazzin, or Committee Member?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      resetAndClose();
                      onOpenRegisterMasjid();
                    }}
                    className="text-xs font-bold text-[#0F5132] hover:underline"
                  >
                    Register New Masjid or Join Existing Masjid →
                  </button>
                </div>
              )}
            </form>
          )}

          {/* VIEW 2: FORGOT / RESET 4-DIGIT PIN */}
          {view === 'forgot' && (
            <form onSubmit={handleResetPin} className="space-y-3.5">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-[#0F5132]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Staff Login
              </button>

              {forgotNotice && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  {forgotNotice}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Registered Mobile Number
                </label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))}
                    placeholder="10-digit mobile"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30"
                  />
                  <button
                    type="button"
                    onClick={handleRequestForgotPin}
                    disabled={busy}
                    className="px-3 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-800 whitespace-nowrap"
                  >
                    Log Request
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  6-Digit Recovery Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    New 4-Digit PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-bold tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Confirm PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={confirmNewPin}
                    onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-bold tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#0F5132] hover:bg-[#0B3D25] disabled:opacity-60 text-white text-sm font-bold shadow-md"
              >
                {busy ? 'Resetting PIN...' : 'Verify & Set New 4-Digit PIN'}
              </button>
            </form>
          )}

          {/* VIEW 3: PENDING APPROVAL STATUS */}
          {view === 'pending' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-center">
                <Clock className="w-9 h-9 text-amber-600 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-amber-950">
                  Masjid Access Awaiting Approval
                </h3>
                <p className="text-xs text-amber-800 mt-1">
                  Your account is verified, and your Masjid registration/join request is pending approval by the Super Admin or Masjid Committee Member.
                </p>
              </div>

              {pendingRequests.length > 0 && (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {pendingRequests.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-gray-900">{r.masjidName}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                          {r.status}
                        </span>
                      </div>
                      <p className="text-gray-600 mt-0.5">
                        {r.area}, {r.city} • Role: {roleLabel(r.applicantRole)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (pendingPayload) {
                    onStaffAuthenticated(pendingPayload, null);
                  }
                  resetAndClose();
                }}
                className="w-full py-3 rounded-xl bg-[#0F5132] text-white text-sm font-bold"
              >
                Continue to App
              </button>
            </div>
          )}

          {/* VIEW 4: PIN RESET COMPLETE */}
          {view === 'reset_done' && (
            <div className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-[#0F5132] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">4-Digit PIN Updated</h3>
                <p className="text-xs text-gray-600 mt-1">
                  All older sessions were revoked. Please save your new 6-digit Recovery Code below.
                </p>
              </div>
              {newRecoveryCode && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    New 6-Digit Recovery Code
                  </p>
                  <p className="text-2xl font-mono font-extrabold tracking-[0.25em] text-amber-950 mt-1">
                    {newRecoveryCode}
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (pendingPayload) {
                    onStaffAuthenticated(
                      pendingPayload,
                      pendingPayload.primaryMasjidId ??
                        pendingPayload.user.memberships?.[0]?.masjidId ??
                        null
                    );
                  }
                  resetAndClose();
                }}
                className="w-full py-3 rounded-xl bg-[#0F5132] text-white text-sm font-bold"
              >
                {pendingPayload?.primaryMasjidId ? 'Open Masjid Dashboard' : 'Continue'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

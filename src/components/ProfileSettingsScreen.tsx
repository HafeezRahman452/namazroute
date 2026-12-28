import React from 'react';
import {
  AlarmClock,
  Bell,
  Building2,
  Compass,
  Globe,
  HelpCircle,
  Info,
  LogIn,
  LogOut,
  Moon,
  RotateCcw,
  Settings,
  Shield,
  Sun,
  User,
  UserPlus,
} from 'lucide-react';
import { AppLanguage, UserPreferences, UserProfile } from '../types/masjid';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileSettingsScreenProps {
  userProfile: UserProfile | null;
  authLoading: boolean;
  onOpenAuthModal: (mode: 'register' | 'login') => void;
  onOpenRegisterMasjid: () => void;
  onOpenIftarAlarms: () => void;
  onOpenQibla: () => void;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onOpenSuperAdminDashboard: () => void;
  onOpenSuperAdminLogin: () => void;
  onOpenMasjidDashboard: (masjidId: number) => void;
  onReplayOnboarding: () => void;
}

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
];

export const ProfileSettingsScreen: React.FC<ProfileSettingsScreenProps> = ({
  userProfile,
  authLoading,
  onOpenAuthModal,
  onOpenRegisterMasjid,
  onOpenIftarAlarms,
  onOpenQibla,
  onGoogleSignIn,
  onSignOut,
  preferences,
  onUpdatePreferences,
  onOpenSuperAdminDashboard,
  onOpenSuperAdminLogin,
  onOpenMasjidDashboard,
  onReplayOnboarding,
}) => {
  const isSuperAdmin = userProfile?.role === 'super_admin';
  const memberships = userProfile?.memberships ?? [];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-4 pb-24 lg:pb-10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Profile &amp; Settings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Account ID, Masjid Management access, Iftar &amp; Prayer Alarms, language, and travel settings.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Account, User ID & Role Access Card */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
              <User className="h-6 w-6" />
            </div>
            <div>
              {userProfile ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {userProfile.displayName}
                    </h2>
                    {userProfile.userCode && (
                      <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        {userProfile.userCode}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {userProfile.mobileNumber || userProfile.email} ·{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 capitalize">
                      {userProfile.role.replace('_', ' ')}
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Guest User
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Register with just your Mobile Number &amp; 4-digit PIN, or register a Masjid.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={onOpenSuperAdminDashboard}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Shield className="h-4 w-4" />
                <span>Super Admin Dashboard</span>
              </button>
            )}

            {userProfile ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('register')}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Register</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('login')}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <LogIn className="h-4 w-4 text-emerald-600" />
                  <span>Sign In</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Authorised Masjid Memberships (Committee Member / Imam / Muazzin) */}
        {memberships.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Your Authorised Masjid Dashboard Access
            </p>
            {memberships.map((mem) => (
              <div
                key={mem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {mem.masjidName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {mem.masjidArea}, {mem.masjidCity} · Role:{' '}
                    <strong className="capitalize text-emerald-700 dark:text-emerald-400">
                      {mem.memberRole.replace('_', ' ')}
                    </strong>{' '}
                    · Slots: {mem.slotsUsed}/{mem.slotsMax}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenMasjidDashboard(mem.masjidId)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                  <span>Open Masjid Dashboard</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Quick Action Shortcuts */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <button
            type="button"
            onClick={onOpenQibla}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 px-4 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 cursor-pointer"
          >
            <Compass className="h-4.5 w-4.5" />
            <span>Qibla Direction (Worldwide)</span>
          </button>

          <button
            type="button"
            onClick={onOpenIftarAlarms}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 px-4 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/60 cursor-pointer"
          >
            <AlarmClock className="h-4.5 w-4.5" />
            <span>GPS Iftar &amp; Prayer Alarms</span>
          </button>

          <button
            type="button"
            onClick={onOpenRegisterMasjid}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-emerald-300 cursor-pointer"
          >
            <Building2 className="h-4.5 w-4.5 text-emerald-600" />
            <span>Register a Masjid</span>
          </button>
        </div>
      </section>

      {/* Appearance & Language */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="h-4.5 w-4.5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Language</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => onUpdatePreferences({ language: l.code })}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                  preferences.language === l.code
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <p className="text-xs font-bold">{l.native}</p>
                <p className="text-[11px] opacity-75">{l.label}</p>
              </button>
            ))}
          </div>

          {/* Light / Dark Theme Switch */}
          <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex items-center gap-2">
              {preferences.darkMode ? (
                <Moon className="h-4.5 w-4.5 text-emerald-400" />
              ) : (
                <Sun className="h-4.5 w-4.5 text-amber-500" />
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Theme</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {preferences.darkMode ? 'Dark theme active' : 'Light emerald & white theme'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdatePreferences({ darkMode: !preferences.darkMode })}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer"
            >
              {preferences.darkMode ? 'Switch to Light' : 'Switch to Dark'}
            </button>
          </div>
        </section>

        {/* Travel & Map Preferences */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="h-4.5 w-4.5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Travel &amp; Distance Preferences
            </h3>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              Passed-Mosque Hide Threshold (While Travelling)
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {([0.5, 1, 2] as const).map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => onUpdatePreferences({ passedHideThresholdKm: km })}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    preferences.passedHideThresholdKm === km
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {km < 1 ? '500 m' : `${km} km`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Starting Soon Window
              </label>
              <select
                value={preferences.startingSoonWindowMin}
                onChange={(e) =>
                  onUpdatePreferences({ startingSoonWindowMin: Number(e.target.value) })
                }
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value={10}>10 minutes</option>
                <option value={15}>15 minutes</option>
                <option value={20}>20 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Jamaat Active Window
              </label>
              <select
                value={preferences.jamaatDurationMin}
                onChange={(e) =>
                  onUpdatePreferences({ jamaatDurationMin: Number(e.target.value) })
                }
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value={8}>8 minutes</option>
                <option value={10}>10 minutes</option>
                <option value={15}>15 minutes</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* Smart Notifications Settings */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Bell className="h-4.5 w-4.5 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Smart Travel Notification Preferences
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              City Mode Alerts
            </span>
            <input
              type="checkbox"
              checked={preferences.notifyCityMode}
              onChange={(e) => onUpdatePreferences({ notifyCityMode: e.target.checked })}
              className="h-4.5 w-4.5 accent-emerald-600"
            />
          </label>
          <label className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Highway Mode Alerts
            </span>
            <input
              type="checkbox"
              checked={preferences.notifyHighwayMode}
              onChange={(e) => onUpdatePreferences({ notifyHighwayMode: e.target.checked })}
              className="h-4.5 w-4.5 accent-emerald-600"
            />
          </label>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Alert Distance
            </span>
            <select
              value={preferences.notifyDistanceKm}
              onChange={(e) => onUpdatePreferences({ notifyDistanceKm: Number(e.target.value) })}
              className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-white"
            >
              <option value={0.5}>500 m</option>
              <option value={1}>1 km</option>
              <option value={2}>2 km</option>
              <option value={5}>5 km</option>
            </select>
          </div>
        </div>
      </section>

      {/* Privacy, About & Setup Replay */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Info className="h-4.5 w-4.5 text-emerald-600" />
          <span>About &amp; Privacy</span>
        </div>
        <p>
          <strong>Smart Masjid Finder</strong> uses strict role-based verification: only up to two
          authorised management members per Masjid (Committee Member, Imam, or Muazzin) approved by
          Super Admin can edit Masjid timings, Taraweeh, Eid venues, Events, or Daily Madarsa.
          Your GPS coordinates are used solely for nearby discovery and exact local Iftar timing.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onReplayOnboarding}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay Onboarding &amp; GPS Setup</span>
            </button>
            {!isSuperAdmin && (
              <button
                type="button"
                onClick={onOpenSuperAdminLogin}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-300 cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5 text-emerald-600" />
                <span>Super Admin Login</span>
              </button>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <HelpCircle className="h-3.5 w-3.5" />
            All Masjid edits are logged with timestamp and authorised role.
          </span>
        </div>
      </section>
    </div>
  );
};

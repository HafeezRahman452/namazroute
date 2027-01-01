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
  onOpenMasjidStaffLogin?: () => void;
  onOpenMasjidDashboard: (masjidId: number) => void;
  onReplayOnboarding: () => void;
  isGuest?: boolean;
}

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
];

export const ProfileSettingsScreen: React.FC<ProfileSettingsScreenProps> = ({
  userProfile,
  onOpenAuthModal,
  onOpenRegisterMasjid,
  onOpenIftarAlarms,
  onOpenQibla,
  onSignOut,
  preferences,
  onUpdatePreferences,
  onOpenSuperAdminDashboard,
  onOpenSuperAdminLogin,
  onOpenMasjidStaffLogin,
  onOpenMasjidDashboard,
  onReplayOnboarding,
  isGuest = false,
}) => {
  const isSuperAdmin = userProfile?.role === 'super_admin';
  const memberships = userProfile?.memberships ?? [];

  return (
    <div className="screen-pattern-circles min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-5 pb-28 lg:pb-12">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display-serif text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
              Account &amp; Settings
            </h1>
            <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
              Account access, Masjid management, Iftar alarms, language, and travel settings.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        {/* Account & Role Access Card */}
        <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 shadow-xs space-y-4 backdrop-blur-[2px]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300">
                <User className="h-6 w-6" />
              </div>
              <div>
                {userProfile ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        {userProfile.displayName}
                      </h2>
                      <span className="rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                        Active
                      </span>
                    </div>
                    <p className="text-xs text-[#55635C] dark:text-slate-400">
                      {userProfile.mobileNumber || userProfile.email} &bull;{' '}
                      <span className="font-semibold text-[#063B2C] dark:text-emerald-300 capitalize">
                        {userProfile.role.replace('_', ' ')}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        Guest User
                      </h2>
                      {isGuest && (
                        <span className="rounded-full bg-[#F6F2E9] dark:bg-[#132922] border border-[#C8D3CD] dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C] dark:text-emerald-300">
                          Guest Mode
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#55635C] dark:text-slate-400">
                      Full access to Masjids, Qibla, Alarms &amp; Timings. Sign in anytime to sync or register a Masjid.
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
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                >
                  <Shield className="h-4 w-4 text-[#F3C46B]" />
                  <span>Super Admin Dashboard</span>
                </button>
              )}

              {userProfile ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#FCE2E0] dark:bg-rose-950/60 px-4 text-xs font-bold text-[#B91C1C] dark:text-rose-300 hover:bg-[#F9CECA] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('login')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('register')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-4 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>New User</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Authorised Masjid Memberships */}
          {memberships.length > 0 && (
            <div className="border-t border-[#E6EBE8] dark:border-emerald-900/50 pt-4 space-y-2.5">
              <p className="text-xs font-bold text-[#141A17] dark:text-slate-200">
                Your Authorised Masjid Dashboard Access
              </p>
              {memberships.map((mem) => (
                <div
                  key={mem.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5"
                >
                  <div>
                    <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                      {mem.masjidName}
                    </p>
                    <p className="text-xs text-[#55635C] dark:text-slate-300">
                      {mem.masjidArea}, {mem.masjidCity} &bull;{' '}
                      <strong className="capitalize text-[#063B2C] dark:text-emerald-300">
                        {mem.memberRole.replace('_', ' ')}
                      </strong>{' '}
                      &bull; Slots: {mem.slotsUsed}/{mem.slotsMax}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMasjidDashboard(mem.masjidId)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                  >
                    <Settings className="h-4 w-4" />
                    <span>Open Masjid Dashboard</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Quick Action Shortcuts (Register a Masjid hidden for Guest users) */}
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              isGuest || !userProfile ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
            } border-t border-[#E6EBE8] dark:border-emerald-900/50 pt-4`}
          >
            <button
              type="button"
              onClick={onOpenQibla}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
            >
              <Compass className="h-4 w-4 text-[#F3C46B]" />
              <span>Qibla Direction</span>
            </button>

            <button
              type="button"
              onClick={onOpenIftarAlarms}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-4 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer"
            >
              <AlarmClock className="h-4 w-4" />
              <span>Iftar &amp; Prayer Alarms</span>
            </button>

            {userProfile && !isGuest && (
              <button
                type="button"
                onClick={onOpenRegisterMasjid}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-4 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
              >
                <Building2 className="h-4 w-4" />
                <span>Register a Masjid</span>
              </button>
            )}
          </div>
        </section>

        {/* Appearance & Language */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 space-y-4 backdrop-blur-[2px]">
            <div className="flex items-center gap-2">
              <Globe className="h-4.5 w-4.5 text-[#063B2C] dark:text-emerald-400" />
              <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                Language
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => onUpdatePreferences({ language: l.code })}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                    preferences.language === l.code
                      ? 'border-[#063B2C] bg-[#063B2C] text-white'
                      : 'border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
                  }`}
                >
                  <p className="text-xs font-bold">{l.native}</p>
                  <p className="text-[11px] opacity-80">{l.label}</p>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-[#E6EBE8] dark:border-emerald-900/50 pt-4">
              <div className="flex items-center gap-2.5">
                {preferences.darkMode ? (
                  <Moon className="h-4.5 w-4.5 text-[#F3C46B]" />
                ) : (
                  <Sun className="h-4.5 w-4.5 text-[#9A6B16]" />
                )}
                <div>
                  <p className="text-sm font-semibold text-[#141A17] dark:text-white">Theme</p>
                  <p className="text-xs text-[#55635C] dark:text-slate-400">
                    {preferences.darkMode ? 'Dark emerald theme' : 'Light emerald & sand theme'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ darkMode: !preferences.darkMode })}
                className="min-h-[38px] rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 cursor-pointer"
              >
                {preferences.darkMode ? 'Switch to Light' : 'Switch to Dark'}
              </button>
            </div>
          </section>

          {/* Travel & Map Preferences */}
          <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 space-y-4 backdrop-blur-[2px]">
            <div className="flex items-center gap-2">
              <Compass className="h-4.5 w-4.5 text-[#063B2C] dark:text-emerald-400" />
              <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                Travel &amp; Distance
              </h3>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#55635C] dark:text-slate-400">
                Passed-Mosque Hide Threshold
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {([0.5, 1, 2] as const).map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onUpdatePreferences({ passedHideThresholdKm: km })}
                    className={`min-h-[40px] rounded-xl text-xs font-bold cursor-pointer ${
                      preferences.passedHideThresholdKm === km
                        ? 'bg-[#063B2C] text-white'
                        : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
                    }`}
                  >
                    {km < 1 ? '500 m' : `${km} km`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#55635C] dark:text-slate-400">
                  Starting Soon Window
                </label>
                <select
                  value={preferences.startingSoonWindowMin}
                  onChange={(e) =>
                    onUpdatePreferences({ startingSoonWindowMin: Number(e.target.value) })
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-semibold text-[#141A17] dark:text-white"
                >
                  <option value={10}>10 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={20}>20 minutes</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#55635C] dark:text-slate-400">
                  Jamaat Active Window
                </label>
                <select
                  value={preferences.jamaatDurationMin}
                  onChange={(e) =>
                    onUpdatePreferences({ jamaatDurationMin: Number(e.target.value) })
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-semibold text-[#141A17] dark:text-white"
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
        <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 space-y-3.5 backdrop-blur-[2px]">
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-[#063B2C] dark:text-emerald-400" />
            <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
              Smart Travel Notifications
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 cursor-pointer">
              <span className="text-xs font-semibold text-[#141A17] dark:text-slate-100">
                City Mode Alerts
              </span>
              <input
                type="checkbox"
                checked={preferences.notifyCityMode}
                onChange={(e) => onUpdatePreferences({ notifyCityMode: e.target.checked })}
                className="h-4.5 w-4.5 accent-[#063B2C]"
              />
            </label>
            <label className="flex items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 cursor-pointer">
              <span className="text-xs font-semibold text-[#141A17] dark:text-slate-100">
                Highway Mode Alerts
              </span>
              <input
                type="checkbox"
                checked={preferences.notifyHighwayMode}
                onChange={(e) => onUpdatePreferences({ notifyHighwayMode: e.target.checked })}
                className="h-4.5 w-4.5 accent-[#063B2C]"
              />
            </label>
            <div className="flex items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5">
              <span className="text-xs font-semibold text-[#141A17] dark:text-slate-100">
                Alert Distance
              </span>
              <select
                value={preferences.notifyDistanceKm}
                onChange={(e) =>
                  onUpdatePreferences({ notifyDistanceKm: Number(e.target.value) })
                }
                className="rounded-lg border border-[#C8D3CD] bg-white dark:bg-[#0C1F19] px-2 py-1 text-xs font-semibold text-[#141A17] dark:text-white"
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
        <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 space-y-3 text-xs text-[#55635C] dark:text-slate-300 backdrop-blur-[2px]">
          <div className="flex items-center gap-2 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
            <Info className="h-4.5 w-4.5 text-[#063B2C] dark:text-emerald-400" />
            <span>About &amp; Security</span>
          </div>
          <p>
            <strong>Smart Masjid Finder</strong> uses strict role-based verification: only up to two
            authorised management members per Masjid approved by Super Admin can edit Masjid timings,
            Taraweeh, Eid venues, Events, or Daily Madarsa.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onReplayOnboarding}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 px-3.5 text-xs font-semibold text-[#141A17] dark:text-slate-200 hover:bg-[#F6F2E9] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Replay Onboarding</span>
              </button>
              {onOpenMasjidStaffLogin && (
                <button
                  type="button"
                  onClick={onOpenMasjidStaffLogin}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#08523D] cursor-pointer"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Masjid Staff Login (PIN)</span>
                </button>
              )}
              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={onOpenSuperAdminLogin}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Super Admin Login</span>
                </button>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[#55635C]/80">
              <HelpCircle className="h-3.5 w-3.5" />
              All Masjid edits are audit-logged.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};

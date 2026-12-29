import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  Building2,
  Check,
  ChevronRight,
  Sunset,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  EnrichedMasjid,
  UserAlarmInfo,
  UserIftarSettingsInfo,
  UserLocationState,
} from '../types/masjid';
import { SolarPrayerTimes } from '../utils/solarIftar';
import { formatTime12h, minutesToTime24, timeToMinutes } from '../utils/time';
import { playAlarmPreviewTone } from './IftarAndAlarmsModal';

interface AlarmsScreenProps {
  userLocation: UserLocationState;
  solarTimes: SolarPrayerTimes;
  iftarSettings: UserIftarSettingsInfo;
  alarms: UserAlarmInfo[];
  nearbyMasjids: EnrichedMasjid[];
  onOpenIftarModal: () => void;
  onUpdateAlarms: (next: UserAlarmInfo[]) => void;
  onBack?: () => void;
}

interface QuickAlarmPrefs {
  preferredMasjidId: string;
  azaanAlertEnabled: boolean;
  jamaatLeadMinutes: 5 | 10 | 15;
  fajrWakeEnabled: boolean;
  fajrWakeTime: string;
}

const QUICK_ALARMS_KEY = 'smf_quick_alarm_prefs_v1';

const DEFAULT_QUICK_PREFS: QuickAlarmPrefs = {
  preferredMasjidId: '',
  azaanAlertEnabled: true,
  jamaatLeadMinutes: 10,
  fajrWakeEnabled: true,
  fajrWakeTime: '04:50',
};

function loadQuickPrefs(): QuickAlarmPrefs {
  try {
    const raw = window.localStorage.getItem(QUICK_ALARMS_KEY);
    return raw ? { ...DEFAULT_QUICK_PREFS, ...(JSON.parse(raw) as Partial<QuickAlarmPrefs>) } : DEFAULT_QUICK_PREFS;
  } catch {
    return DEFAULT_QUICK_PREFS;
  }
}

export const AlarmsScreen: React.FC<AlarmsScreenProps> = ({
  userLocation,
  solarTimes,
  iftarSettings,
  alarms,
  nearbyMasjids,
  onOpenIftarModal,
  onUpdateAlarms,
  onBack,
}) => {
  const [quickPrefs, setQuickPrefs] = useState<QuickAlarmPrefs>(loadQuickPrefs);
  const [choosingMasjid, setChoosingMasjid] = useState(false);

  const preferredMasjid = useMemo(() => {
    if (quickPrefs.preferredMasjidId) {
      const found = nearbyMasjids.find((m) => m.id === quickPrefs.preferredMasjidId);
      if (found) return found;
    }
    return nearbyMasjids[0] ?? null;
  }, [nearbyMasjids, quickPrefs.preferredMasjidId]);

  const updateQuickPrefs = (patch: Partial<QuickAlarmPrefs>) => {
    setQuickPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(QUICK_ALARMS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Sync Fajr wake-up offset label against preferred masjid's Fajr Azaan
  const fajrOffsetLabel = useMemo(() => {
    const fajrAzaan = preferredMasjid?.timings?.Fajr?.azaan || solarTimes.fajr || '05:15';
    const diff = timeToMinutes(fajrAzaan) - timeToMinutes(quickPrefs.fajrWakeTime);
    if (diff > 0 && diff <= 120) {
      return `${diff} minutes before Fajr Azaan`;
    }
    return `Fajr Azaan at ${formatTime12h(fajrAzaan)}`;
  }, [preferredMasjid, solarTimes.fajr, quickPrefs.fajrWakeTime]);

  // Keep default Fajr wake time sensible if user hasn't customized it
  useEffect(() => {
    if (!quickPrefs.fajrWakeTime && solarTimes.fajr) {
      const mins = Math.max(180, timeToMinutes(solarTimes.fajr) - 25);
      updateQuickPrefs({ fajrWakeTime: minutesToTime24(mins) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solarTimes.fajr]);

  const handleToggleAlarm = (id: number) => {
    onUpdateAlarms(
      alarms.map((a) => (a.id === id ? { ...a, isEnabled: !a.isEnabled } : a))
    );
  };

  const handleDeleteAlarm = (id: number) => {
    onUpdateAlarms(alarms.filter((a) => a.id !== id));
  };

  return (
    <div className="screen-pattern-bells min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-5 pb-28 lg:pb-12">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Go back"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900/70 bg-white/90 dark:bg-[#0C1F19] text-[#141A17] dark:text-white hover:bg-[#F6F2E9] cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>
            )}
            <div>
              <h1 className="font-display-serif text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
                Alarms &amp; Reminders
              </h1>
              <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                Synced with your preferred Masjid
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => playAlarmPreviewTone(iftarSettings.sound || 'adhan_soft')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white/95 dark:bg-[#0C1F19] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Test Tone</span>
          </button>
        </div>

        {/* 1. Preferred Masjid Card */}
        <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#55635C] dark:text-slate-400">
                Preferred Masjid
              </p>
              <h2 className="mt-0.5 truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                {preferredMasjid
                  ? preferredMasjid.name
                  : `Masjids in ${userLocation.locality}`}
              </h2>
              {preferredMasjid && (
                <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
                  {preferredMasjid.area}, {preferredMasjid.city}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setChoosingMasjid((v) => !v)}
              className="shrink-0 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] dark:hover:bg-[#18352B] transition-colors cursor-pointer"
            >
              {choosingMasjid ? 'Done' : 'Change'}
            </button>
          </div>

          {choosingMasjid && (
            <div className="mt-3 max-h-52 space-y-1.5 overflow-y-auto border-t border-[#E6DEC8] dark:border-emerald-900/60 pt-3">
              {nearbyMasjids.length === 0 ? (
                <p className="text-xs text-[#55635C] dark:text-slate-400">
                  No nearby Masjids loaded yet for {userLocation.locality}.
                </p>
              ) : (
                nearbyMasjids.slice(0, 12).map((m) => {
                  const selected = preferredMasjid?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        updateQuickPrefs({ preferredMasjidId: m.id });
                        setChoosingMasjid(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#063B2C] text-white font-semibold'
                          : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-100 hover:bg-[#ECE5D5]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Building2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <span className="truncate">{m.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px] opacity-80">{m.area}</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>

        {/* 2. Jamaat & Azaan Alerts Card */}
        <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px] space-y-4">
          <h2 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
            Jamaat &amp; Azaan Alerts
          </h2>

          {/* Azaan Time Alert Row */}
          <button
            type="button"
            onClick={() => updateQuickPrefs({ azaanAlertEnabled: !quickPrefs.azaanAlertEnabled })}
            className="flex w-full items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-4 py-3.5 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm font-semibold text-[#141A17] dark:text-white">
              Azaan Time Alert
            </span>
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                quickPrefs.azaanAlertEnabled
                  ? 'bg-[#063B2C] text-white'
                  : 'border border-[#C8D3CD] bg-white dark:bg-slate-900 text-transparent'
              }`}
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
          </button>

          {/* Jamaat Reminder Lead Time */}
          <div>
            <p className="text-xs font-medium text-[#55635C] dark:text-slate-400">
              Jamaat Reminder Lead Time
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              {([5, 10, 15] as const).map((mins) => {
                const active = quickPrefs.jamaatLeadMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => updateQuickPrefs({ jamaatLeadMinutes: mins })}
                    className={`min-h-[42px] rounded-xl font-mono-tabular text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#063B2C] text-white shadow-xs'
                        : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5]'
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. Fajr Wake-Up Alarm Card */}
        <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
              Fajr Wake-Up Alarm
            </h2>
            <button
              type="button"
              role="switch"
              aria-checked={quickPrefs.fajrWakeEnabled}
              aria-label="Toggle Fajr Wake-Up Alarm"
              onClick={() => updateQuickPrefs({ fajrWakeEnabled: !quickPrefs.fajrWakeEnabled })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                quickPrefs.fajrWakeEnabled ? 'bg-[#063B2C]' : 'bg-[#C8D3CD] dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                  quickPrefs.fajrWakeEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="font-mono-tabular text-3xl font-bold tracking-tight text-[#063B2C] dark:text-[#F3C46B]">
                {formatTime12h(quickPrefs.fajrWakeTime)}
              </p>
              <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400">
                {fajrOffsetLabel}
              </p>
            </div>
            <label className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 cursor-pointer">
              <AlarmClock className="h-3.5 w-3.5" />
              <span>Edit Time</span>
              <input
                type="time"
                value={quickPrefs.fajrWakeTime}
                onChange={(e) => {
                  if (e.target.value) updateQuickPrefs({ fajrWakeTime: e.target.value });
                }}
                aria-label="Change Fajr wake-up alarm time"
                className="sr-only"
              />
            </label>
          </div>
        </section>

        {/* 4. Iftar Time & Alarm Hero Card (Opens full Iftar Time & Alarm modal) */}
        <section className="rounded-[20px] bg-[#063B2C] p-5 text-white shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sunset className="h-4 w-4 text-[#F3C46B]" />
                <span className="text-xs font-semibold text-emerald-100/90">
                  Today&apos;s Iftar • {userLocation.locality}
                </span>
              </div>
              <p className="mt-1.5 font-mono-tabular text-3xl font-bold text-[#F3C46B]">
                {formatTime12h(solarTimes.iftar)}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-100/80">
                {iftarSettings.enabled
                  ? 'Automatic GPS Iftar alarm active'
                  : 'Automatic Iftar alarm paused'}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                iftarSettings.enabled
                  ? 'bg-[#86EFAC] text-[#063B2C]'
                  : 'bg-white/15 text-emerald-100'
              }`}
            >
              {iftarSettings.enabled ? 'Active' : 'Off'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenIftarModal}
            className="mt-4 flex min-h-[44px] w-full items-center justify-between rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <span>Configure Iftar Time &amp; Custom Alarms</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </section>

        {/* 5. Saved Custom Prayer Alarms */}
        {alarms.length > 0 && (
          <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                Custom Saved Alarms ({alarms.length})
              </h2>
              <button
                type="button"
                onClick={onOpenIftarModal}
                className="text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:underline cursor-pointer"
              >
                + Add Alarm
              </button>
            </div>
            {alarms.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#141A17] dark:text-white">
                    <Bell className="h-3.5 w-3.5 text-[#063B2C] dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{a.label}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#55635C] dark:text-slate-400">
                    {a.prayerName} {a.alarmType.replace('_', ' ')}
                    {a.alarmTime ? ` • ${formatTime12h(a.alarmTime)}` : ''}
                    {a.offsetMinutes > 0 ? ` • ${a.offsetMinutes}m before` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={a.isEnabled}
                    onClick={() => handleToggleAlarm(a.id)}
                    className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors cursor-pointer ${
                      a.isEnabled ? 'bg-[#063B2C]' : 'bg-[#C8D3CD] dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        a.isEnabled ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAlarm(a.id)}
                    aria-label={`Delete ${a.label}`}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  Pencil,
  Plus,
  Sunset,
  Trash2,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import {
  EnrichedMasjid,
  UserAlarmInfo,
  UserIftarSettingsInfo,
  UserLocationState,
} from '../types/masjid';
import {
  ALARM_SOUND_OPTIONS,
  computeNextAlarmOccurrence,
  findSoonestUpcomingAlarm,
  formatRepeatSummary,
  OsAlarmScheduleReport,
  parse24To12Parts,
  parts12To24,
  SNOOZE_OPTIONS,
  WEEKDAYS,
} from '../utils/alarmEngine';
import {
  isAlarmAudioPlaying,
  playAlarmPreview,
  stopAllAlarmAudio,
  unlockAlarmAudio,
} from '../utils/alarmAudio';
import { SolarPrayerTimes } from '../utils/solarIftar';
import { formatTime12h, minutesToTime24, timeToMinutes } from '../utils/time';

export interface PersonalAlarmDraft {
  label: string;
  alarmTime: string; // 24h "HH:MM"
  repeatDays: string[]; // [] = One Time, ['Mon'..'Sun'] = Every Day, subset = specific days
  vibrate: boolean;
  sound: string;
  snoozeMinutes: number;
  isEnabled: boolean;
}

interface AlarmsScreenProps {
  userLocation: UserLocationState;
  solarTimes: SolarPrayerTimes;
  iftarSettings: UserIftarSettingsInfo;
  alarms: UserAlarmInfo[];
  nearbyMasjids: EnrichedMasjid[];
  osScheduleReport: OsAlarmScheduleReport;
  onRequestNotificationPermission: () => Promise<void>;
  onOpenIftarModal: () => void;
  onSavePersonalAlarm: (draft: PersonalAlarmDraft, editId?: number) => Promise<void>;
  onToggleAlarm: (alarm: UserAlarmInfo) => Promise<void>;
  onDeleteAlarm: (alarmId: number) => Promise<void>;
  onBack?: () => void;
}

export interface QuickAlarmPrefs {
  preferredMasjidId: string;
  azaanAlertEnabled: boolean;
  jamaatLeadMinutes: 5 | 10 | 15;
  fajrWakeEnabled: boolean;
  fajrWakeTime: string;
}

export const QUICK_ALARMS_KEY = 'smf_quick_alarm_prefs_v1';

export const DEFAULT_QUICK_PREFS: QuickAlarmPrefs = {
  preferredMasjidId: '',
  azaanAlertEnabled: true,
  jamaatLeadMinutes: 10,
  fajrWakeEnabled: true,
  fajrWakeTime: '04:50',
};

export function loadQuickPrefs(): QuickAlarmPrefs {
  try {
    const raw = window.localStorage.getItem(QUICK_ALARMS_KEY);
    return raw
      ? { ...DEFAULT_QUICK_PREFS, ...(JSON.parse(raw) as Partial<QuickAlarmPrefs>) }
      : DEFAULT_QUICK_PREFS;
  } catch {
    return DEFAULT_QUICK_PREFS;
  }
}

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i);

export const AlarmsScreen: React.FC<AlarmsScreenProps> = ({
  userLocation,
  solarTimes,
  iftarSettings,
  alarms,
  nearbyMasjids,
  osScheduleReport,
  onRequestNotificationPermission,
  onOpenIftarModal,
  onSavePersonalAlarm,
  onToggleAlarm,
  onDeleteAlarm,
  onBack,
}) => {
  const [quickPrefs, setQuickPrefs] = useState<QuickAlarmPrefs>(loadQuickPrefs);
  const [choosingMasjid, setChoosingMasjid] = useState(false);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [previewingSoundId, setPreviewingSoundId] = useState<string | null>(null);

  // Create / Edit Personal Alarm sheet state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAlarmId, setEditingAlarmId] = useState<number | null>(null);
  const [hour12, setHour12] = useState<number>(6);
  const [minute, setMinute] = useState<number>(30);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');
  const [titleInput, setTitleInput] = useState<string>('');
  const [repeatDays, setRepeatDays] = useState<string[]>([...WEEKDAYS]);
  const [vibrate, setVibrate] = useState<boolean>(true);
  const [sound, setSound] = useState<string>('adhan_soft');
  const [snoozeMinutes, setSnoozeMinutes] = useState<number>(10);
  const [savingAlarm, setSavingAlarm] = useState<boolean>(false);

  // Tick every 1s so device clock & "Next Upcoming Alarm" countdown stay exact to the second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowDate(new Date());
      if (previewingSoundId && !isAlarmAudioPlaying(previewingSoundId)) {
        setPreviewingSoundId(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [previewingSoundId]);

  useEffect(() => {
    return () => {
      stopAllAlarmAudio();
    };
  }, []);

  const handleTogglePreview = async (soundId: string) => {
    unlockAlarmAudio();
    const playing = await playAlarmPreview(soundId);
    setPreviewingSoundId(playing ? soundId : null);
  };

  const liveClockLabel = useMemo(() => {
    return nowDate.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }, [nowDate]);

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

  useEffect(() => {
    if (!quickPrefs.fajrWakeTime && solarTimes.fajr) {
      const mins = Math.max(180, timeToMinutes(solarTimes.fajr) - 25);
      updateQuickPrefs({ fajrWakeTime: minutesToTime24(mins) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solarTimes.fajr]);

  // Sorted alarms by time of day for a clean clock list
  const sortedAlarms = useMemo(() => {
    return [...alarms].sort(
      (a, b) => timeToMinutes(a.alarmTime) - timeToMinutes(b.alarmTime)
    );
  }, [alarms]);

  // Soonest upcoming personal alarm
  const nextUpcoming = useMemo(() => {
    return findSoonestUpcomingAlarm(alarms, nowDate);
  }, [alarms, nowDate]);

  const openCreateAlarm = () => {
    unlockAlarmAudio();
    const soon = new Date(Date.now() + 60000);
    const soon24 = `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes()).padStart(2, '0')}`;
    const parsed = parse24To12Parts(soon24);
    setEditingAlarmId(null);
    setHour12(parsed.hour12);
    setMinute(parsed.minute);
    setPeriod(parsed.period);
    setTitleInput('');
    setRepeatDays([...WEEKDAYS]);
    setVibrate(true);
    setSound('adhan_soft');
    setSnoozeMinutes(10);
    setEditorOpen(true);
  };

  const openEditAlarm = (alarm: UserAlarmInfo) => {
    const parsed = parse24To12Parts(alarm.alarmTime || '06:30');
    setEditingAlarmId(alarm.id);
    setHour12(parsed.hour12);
    setMinute(parsed.minute);
    setPeriod(parsed.period);
    setTitleInput(alarm.label || '');
    setRepeatDays(Array.isArray(alarm.repeatDays) ? [...alarm.repeatDays] : []);
    setVibrate(alarm.vibrate !== false);
    setSound(alarm.sound || 'adhan_soft');
    setSnoozeMinutes(typeof alarm.snoozeMinutes === 'number' ? alarm.snoozeMinutes : 10);
    setEditorOpen(true);
  };

  const toggleRepeatDay = (day: string) => {
    setRepeatDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const isEveryDay = repeatDays.length === 7;
  const isOneTime = repeatDays.length === 0;

  const handleSubmitEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAlarmAudio();
    stopAllAlarmAudio();
    setPreviewingSoundId(null);
    setSavingAlarm(true);
    try {
      const alarmTime = parts12To24(hour12, minute, period);
      const existing = editingAlarmId
        ? alarms.find((a) => a.id === editingAlarmId)
        : undefined;
      await onSavePersonalAlarm(
        {
          label: titleInput.trim() || 'Personal Alarm',
          alarmTime,
          repeatDays,
          vibrate,
          sound,
          snoozeMinutes,
          isEnabled: existing ? existing.isEnabled : true,
        },
        editingAlarmId ?? undefined
      );
      setEditorOpen(false);
    } finally {
      setSavingAlarm(false);
    }
  };

  const getSoundLabel = (soundId: string) =>
    ALARM_SOUND_OPTIONS.find((s) => s.id === soundId)?.label ?? 'Makkah Azaan Tone';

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
                Personal alarms &amp; automatic prayer alerts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleTogglePreview('adhan_soft')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
              previewingSoundId === 'adhan_soft'
                ? 'border-[#063B2C] bg-[#063B2C] text-white'
                : 'border-[#C8D3CD] dark:border-emerald-900 bg-white/95 dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9]'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{previewingSoundId === 'adhan_soft' ? 'Stop Azaan' : 'Test Azaan'}</span>
          </button>
        </div>

        {/* NEXT UPCOMING PERSONAL ALARM SUMMARY */}
        <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9A6B16] dark:text-[#F3C46B]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>Next Upcoming Alarm</span>
                </p>
                <span className="rounded-lg bg-[#F6F2E9] dark:bg-[#132922] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#063B2C] dark:text-emerald-300">
                  Now: {liveClockLabel}
                </span>
              </div>
              {nextUpcoming ? (
                <>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <span className="font-mono-tabular text-2xl font-bold text-[#063B2C] dark:text-white">
                      {formatTime12h(nextUpcoming.effectiveTime24)}
                    </span>
                    <span className="truncate text-sm font-semibold text-[#141A17] dark:text-slate-200">
                      — {nextUpcoming.alarm.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                    {nextUpcoming.relativeLabel} • Rings {nextUpcoming.countdownLabel} •{' '}
                    {formatRepeatSummary(nextUpcoming.alarm.repeatDays)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400">
                  No personal alarms active. Tap &ldquo;+ New Alarm&rdquo; below to schedule one.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={openCreateAlarm}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#042C21] transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Alarm</span>
            </button>
          </div>

          {/* Honest OS / Notification Scheduling Status Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2.5 text-[11px]">
            <div className="flex min-w-0 flex-1 items-start gap-2 text-[#55635C] dark:text-slate-300">
              {osScheduleReport.statusMode === 'os_confirmed' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#063B2C] dark:text-emerald-400" />
              ) : osScheduleReport.statusMode === 'permission_required' ? (
                <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A6B16] dark:text-[#F3C46B]" />
              ) : (
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#063B2C] dark:text-emerald-300" />
              )}
              <span className="leading-snug">{osScheduleReport.statusText}</span>
            </div>
            {osScheduleReport.statusMode === 'permission_required' &&
              osScheduleReport.permission !== 'denied' && (
                <button
                  type="button"
                  onClick={() => void onRequestNotificationPermission()}
                  className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-[#063B2C] px-2.5 text-[11px] font-bold text-white hover:bg-[#042C21] cursor-pointer"
                >
                  <Bell className="h-3 w-3" />
                  <span>Allow Alerts</span>
                </button>
              )}
          </div>
        </section>

        {/* PERSONAL ALARMS LIST (Independent from Prayer Timings) */}
        <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                Personal Alarms ({sortedAlarms.length})
              </h2>
              <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                Works independently of prayer timings • Saved on this device
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateAlarm}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] dark:hover:bg-[#18352B] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>

          {sortedAlarms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C8D3CD] dark:border-emerald-900/70 bg-[#F6F2E9]/70 dark:bg-[#132922]/50 px-4 py-6 text-center">
              <AlarmClock className="mx-auto h-7 w-7 text-[#063B2C]/60 dark:text-emerald-400/70" />
              <p className="mt-2 text-sm font-semibold text-[#141A17] dark:text-white">
                No personal alarms yet
              </p>
              <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                Create custom morning, office, Tahajjud, or personal reminder alarms with repeat days and snooze.
              </p>
              <button
                type="button"
                onClick={openCreateAlarm}
                className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create First Alarm</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedAlarms.map((alarm) => {
                const occ = alarm.isEnabled ? computeNextAlarmOccurrence(alarm) : null;
                return (
                  <div
                    key={alarm.id}
                    className={`rounded-2xl border px-3.5 py-3 transition-colors ${
                      alarm.isEnabled
                        ? 'border-[#D6DFDA] dark:border-emerald-900/70 bg-[#F6F2E9] dark:bg-[#132922]'
                        : 'border-[#E6EBE8] dark:border-emerald-950/60 bg-[#F6F2E9]/55 dark:bg-[#0E201A]/60 opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span
                            className={`font-mono-tabular text-2xl font-bold tracking-tight ${
                              alarm.isEnabled
                                ? 'text-[#063B2C] dark:text-[#F3C46B]'
                                : 'text-[#55635C] dark:text-slate-400'
                            }`}
                          >
                            {formatTime12h(alarm.alarmTime)}
                          </span>
                          <span className="truncate text-sm font-bold text-[#141A17] dark:text-white">
                            {alarm.label}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#55635C] dark:text-slate-400">
                          <span className="font-semibold text-[#063B2C] dark:text-emerald-300">
                            {formatRepeatSummary(alarm.repeatDays)}
                          </span>
                          <span>• {getSoundLabel(alarm.sound)}</span>
                          {alarm.vibrate !== false && (
                            <span className="inline-flex items-center gap-0.5">
                              • <Vibrate className="h-3 w-3" /> Vibrate
                            </span>
                          )}
                          <span>
                            • Snooze {alarm.snoozeMinutes > 0 ? `${alarm.snoozeMinutes}m` : 'Off'}
                          </span>
                        </div>

                        {occ && (
                          <p className="mt-1 text-[11px] font-medium text-[#9A6B16] dark:text-[#F3C46B]">
                            Next: {occ.relativeLabel} ({occ.countdownLabel})
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleTogglePreview(alarm.sound || 'adhan_soft')}
                          aria-label={`Preview sound for ${alarm.label}`}
                          title="Preview alarm sound"
                          className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                            previewingSoundId === (alarm.sound || 'adhan_soft')
                              ? 'border-[#063B2C] bg-[#063B2C] text-white'
                              : 'border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5]'
                          }`}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditAlarm(alarm)}
                          aria-label={`Edit ${alarm.label}`}
                          title="Edit alarm"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteAlarm(alarm.id)}
                          aria-label={`Delete ${alarm.label}`}
                          title="Delete alarm"
                          className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={alarm.isEnabled}
                          aria-label={`Toggle ${alarm.label}`}
                          onClick={() => void onToggleAlarm(alarm)}
                          className={`relative ml-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            alarm.isEnabled ? 'bg-[#063B2C]' : 'bg-[#C8D3CD] dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                              alarm.isEnabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION DIVIDER FOR AUTOMATIC PRAYER ALARMS */}
        <div className="pt-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#55635C] dark:text-slate-400">
            Automatic Prayer &amp; Iftar Alarms
          </p>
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

        {/* 3. Fajr Wake-Up Alarm Card (Separate Automatic Prayer Alarm) */}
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

        {/* 4. Iftar Time & Alarm Hero Card (Separate Automatic Prayer Alarm) */}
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
            <span>Configure Iftar Time &amp; Alarm</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </section>
      </div>

      {/* CREATE / EDIT PERSONAL ALARM MODAL (Exact Ainul Connect Design) */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-[1140] flex items-end sm:items-center justify-center bg-[#061812]/60 p-0 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="alarm-editor-title"
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="safe-top safe-bottom flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 bg-white dark:bg-[#0C1F19] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-[#DCE4DF] dark:border-emerald-900/60 px-5 py-3.5">
              <div>
                <h2
                  id="alarm-editor-title"
                  className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white"
                >
                  {editingAlarmId ? 'Edit Alarm' : 'New Personal Alarm'}
                </h2>
                <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                  12-hour time picker • Custom days &amp; ringtone
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close alarm editor"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-white hover:bg-[#ECE5D5] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <form
              onSubmit={(e) => void handleSubmitEditor(e)}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
            >
              {/* 12-Hour Time Picker */}
              <div className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#55635C] dark:text-slate-400">
                  Select Time (12-Hour)
                </p>
                <div className="mt-2.5 grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                  <select
                    aria-label="Alarm hour"
                    value={hour12}
                    onChange={(e) => setHour12(Number(e.target.value))}
                    className="h-12 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3 text-center font-mono-tabular text-xl font-bold text-[#063B2C] dark:text-[#F3C46B] focus:border-[#063B2C] focus:outline-none"
                  >
                    {HOURS_12.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}
                      </option>
                    ))}
                  </select>

                  <span className="font-mono-tabular text-2xl font-bold text-[#063B2C] dark:text-[#F3C46B]">
                    :
                  </span>

                  <select
                    aria-label="Alarm minute"
                    value={minute}
                    onChange={(e) => setMinute(Number(e.target.value))}
                    className="h-12 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3 text-center font-mono-tabular text-xl font-bold text-[#063B2C] dark:text-[#F3C46B] focus:border-[#063B2C] focus:outline-none"
                  >
                    {MINUTES_60.map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-rows-2 gap-1">
                    {(['AM', 'PM'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPeriod(p)}
                        className={`min-w-[52px] rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                          period === p
                            ? 'bg-[#063B2C] text-white'
                            : 'bg-white dark:bg-[#081712] text-[#55635C] dark:text-slate-300 border border-[#C8D3CD] dark:border-emerald-900'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Alarm Title / Label */}
              <div>
                <label
                  htmlFor="alarm-label-input"
                  className="block text-xs font-bold text-[#141A17] dark:text-slate-200"
                >
                  Alarm Label / Title
                </label>
                <input
                  id="alarm-label-input"
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Morning Alarm, Office Alarm, Fajr Wake Up"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-sm text-[#141A17] dark:text-white placeholder:text-[#55635C]/70 focus:border-[#063B2C] focus:outline-none"
                />
              </div>

              {/* Repeat Days: Every Day / One Time / Mon-Sun */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#141A17] dark:text-slate-200">
                    Repeat
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRepeatDays([...WEEKDAYS])}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        isEveryDay
                          ? 'bg-[#063B2C] text-white'
                          : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-300'
                      }`}
                    >
                      Every Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatDays([])}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        isOneTime
                          ? 'bg-[#063B2C] text-white'
                          : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-300'
                      }`}
                    >
                      One Time
                    </button>
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-7 gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const selected = repeatDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleRepeatDay(day)}
                        aria-pressed={selected}
                        className={`min-h-[38px] rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#063B2C] text-white shadow-xs'
                            : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-300 hover:bg-[#ECE5D5]'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-[#55635C] dark:text-slate-400">
                  Selected: <strong className="text-[#063B2C] dark:text-emerald-300">{formatRepeatSummary(repeatDays)}</strong>
                </p>
              </div>

              {/* Ringtone / Sound + Preview */}
              <div>
                <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                  Alarm Ringtone / Sound
                </label>
                <div className="mt-1.5 flex gap-2">
                  <select
                    value={sound}
                    onChange={(e) => setSound(e.target.value)}
                    className="h-11 flex-1 rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  >
                    {ALARM_SOUND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleTogglePreview(sound)}
                    aria-label="Preview selected alarm ringtone"
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      previewingSoundId === sound
                        ? 'border-[#063B2C] bg-[#063B2C] text-white'
                        : 'bg-[#F6F2E9] dark:bg-[#132922] border-[#C8D3CD] dark:border-emerald-900 text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5]'
                    }`}
                  >
                    <Volume2 className="h-4.5 w-4.5" />
                  </button>
                </div>
              </div>

              {/* Vibration Toggle & Snooze Duration */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-xs font-bold text-[#141A17] dark:text-white">
                    <Vibrate className="h-4 w-4 text-[#063B2C] dark:text-emerald-400" />
                    <span>Vibration</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={vibrate}
                    aria-label="Toggle alarm vibration"
                    onClick={() => setVibrate((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      vibrate ? 'bg-[#063B2C]' : 'bg-[#C8D3CD] dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        vibrate ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="alarm-snooze-select"
                    className="sr-only"
                  >
                    Snooze duration
                  </label>
                  <select
                    id="alarm-snooze-select"
                    value={snoozeMinutes}
                    onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                    className="h-11 w-full rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-xs font-bold text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  >
                    {SNOOZE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        Snooze: {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="min-h-[46px] flex-1 rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] text-xs font-bold text-[#141A17] dark:text-slate-200 hover:bg-[#F6F2E9] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAlarm}
                  className="min-h-[46px] flex-[1.5] rounded-2xl bg-[#063B2C] text-xs font-bold text-white hover:bg-[#042C21] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {savingAlarm
                    ? 'Saving...'
                    : editingAlarmId
                    ? 'Update Alarm'
                    : 'Save Alarm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

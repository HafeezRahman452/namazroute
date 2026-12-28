import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  MapPin,
  Plus,
  Sunset,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  EnrichedMasjid,
  PrayerName,
  UserAlarmInfo,
  UserIftarSettingsInfo,
  UserLocationState,
  UserProfile,
} from '../types/masjid';
import { SolarPrayerTimes } from '../utils/solarIftar';
import { formatTime12h } from '../utils/time';

interface IftarAndAlarmsModalProps {
  isOpen: boolean;
  userLocation: UserLocationState;
  solarTimes: SolarPrayerTimes;
  currentUser: UserProfile | null;
  iftarSettings: UserIftarSettingsInfo;
  alarms: UserAlarmInfo[];
  nearbyMasjids: EnrichedMasjid[];
  onClose: () => void;
  onChangeLocation: () => void;
  onUpdateIftarSettings: (next: UserIftarSettingsInfo) => void;
  onUpdateAlarms: (next: UserAlarmInfo[]) => void;
}

const ALARM_SOUNDS = [
  { id: 'adhan_soft', label: 'Soft Adhan Chime' },
  { id: 'bell_clear', label: 'Clear Masjid Bell' },
  { id: 'gentle_tone', label: 'Gentle Wake Tone' },
  { id: 'vibrate_only', label: 'Silent / Notification Only' },
];

export function playAlarmPreviewTone(soundId: string): void {
  if (soundId === 'vibrate_only') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs =
      soundId === 'adhan_soft'
        ? [523.25, 659.25, 783.99]
        : soundId === 'bell_clear'
        ? [880, 659.25]
        : [440, 554.37];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.18);
      gain.gain.setValueAtTime(0.001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.36);
    });
  } catch {
    // Audio playback blocked by browser autoplay policy
  }
}

export const IftarAndAlarmsModal: React.FC<IftarAndAlarmsModalProps> = ({
  isOpen,
  userLocation,
  solarTimes,
  currentUser,
  iftarSettings,
  alarms,
  nearbyMasjids,
  onClose,
  onChangeLocation,
  onUpdateIftarSettings,
  onUpdateAlarms,
}) => {
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [draftIftar, setDraftIftar] = useState<UserIftarSettingsInfo>(iftarSettings);
  const [savingIftar, setSavingIftar] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // New Personal Alarm form
  const [alarmType, setAlarmType] = useState<UserAlarmInfo['alarmType']>('jamaat');
  const [prayerName, setPrayerName] = useState<PrayerName>('Zohar');
  const [masjidId, setMasjidId] = useState<string>('');
  const [label, setLabel] = useState('');
  const [alarmTime, setAlarmTime] = useState('13:05');
  const [offsetMinutes, setOffsetMinutes] = useState(10);
  const [sound, setSound] = useState('adhan_soft');
  const [snoozeMinutes, setSnoozeMinutes] = useState(5);
  const [creatingAlarm, setCreatingAlarm] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraftIftar(iftarSettings);
      if (typeof Notification !== 'undefined') {
        setNotifPermission(Notification.permission);
      }
      setStatusMsg(null);
    }
  }, [isOpen, iftarSettings]);

  if (!isOpen) return null;

  const isNotifGranted = notifPermission === 'granted';

  const handleRequestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      setStatusMsg('Notifications are not supported in this browser.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        playAlarmPreviewTone(draftIftar.sound);
        setStatusMsg('Notifications enabled! Your Iftar & Prayer Alarms are now active.');
      } else {
        setStatusMsg('Notification permission was not granted. Alarms cannot sound until allowed.');
      }
    } catch {
      setStatusMsg('Could not request notification permission in this context.');
    }
  };

  const handleSaveIftar = async () => {
    setSavingIftar(true);
    setStatusMsg(null);
    try {
      onUpdateIftarSettings(draftIftar);
      if (currentUser) {
        await authFetch('/api/me/iftar-settings', {
          method: 'PUT',
          body: JSON.stringify(draftIftar),
        });
      }
      setStatusMsg('Iftar alarm preferences saved!');
    } catch {
      setStatusMsg('Saved locally. Sync will resume when online.');
    } finally {
      setSavingIftar(false);
    }
  };

  const handleCreateAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAlarm(true);
    setStatusMsg(null);
    const chosenMasjid = nearbyMasjids.find((m) => String(m.dbId) === masjidId);
    const computedLabel =
      label.trim() ||
      (alarmType === 'fajr_wakeup'
        ? 'Fajr Wake-up Alarm'
        : alarmType === 'iftar'
        ? `Iftar Alarm (${userLocation.locality})`
        : alarmType === 'jamaat'
        ? `${prayerName} Jamaat${chosenMasjid ? ` — ${chosenMasjid.name}` : ''}`
        : `${prayerName} Azaan Reminder`);

    const payload = {
      alarmType,
      prayerName,
      preferredMasjidId: chosenMasjid?.dbId ?? null,
      label: computedLabel,
      alarmTime,
      offsetMinutes,
      repeatDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      sound,
      snoozeMinutes,
      isEnabled: true,
    };

    try {
      if (currentUser) {
        const res = await authFetch('/api/me/alarms', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const body = (await res.json()) as { alarm?: UserAlarmInfo };
          if (body.alarm) {
            onUpdateAlarms([body.alarm, ...alarms]);
            setLabel('');
            setStatusMsg(`Personal alarm "${computedLabel}" added!`);
            return;
          }
        }
      }
      // Guest/local fallback
      const localAlarm: UserAlarmInfo = {
        id: Date.now(),
        ...payload,
      };
      onUpdateAlarms([localAlarm, ...alarms]);
      setLabel('');
      setStatusMsg(`Personal alarm "${computedLabel}" saved on this device.`);
    } finally {
      setCreatingAlarm(false);
    }
  };

  const handleToggleAlarm = async (alarm: UserAlarmInfo) => {
    const updated = alarms.map((a) =>
      a.id === alarm.id ? { ...a, isEnabled: !a.isEnabled } : a
    );
    onUpdateAlarms(updated);
    if (currentUser) {
      await authFetch(`/api/me/alarms/${alarm.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isEnabled: !alarm.isEnabled }),
      }).catch(() => {});
    }
  };

  const handleDeleteAlarm = async (alarmId: number) => {
    onUpdateAlarms(alarms.filter((a) => a.id !== alarmId));
    if (currentUser) {
      await authFetch(`/api/me/alarms/${alarmId}`, { method: 'DELETE' }).catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iftar-alarms-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <div className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
              <Sunset className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="iftar-alarms-title" className="truncate text-base font-bold text-slate-900 dark:text-white">
                Location Iftar &amp; Prayer Alarms
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                GPS-calculated sunset Iftar &amp; personal reminders
              </p>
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
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* HONEST NOTIFICATION PERMISSION BANNER */}
          {!isNotifGranted ? (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <BellOff className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
                <div className="text-xs">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Notification Permission Required for Alarms
                  </p>
                  <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                    Your Iftar &amp; Prayer Alarms are currently paused because browser notification
                    permission is not enabled yet. Allow notifications below to activate live alerts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRequestNotificationPermission()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span>Allow Notifications Now</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/35 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Browser notifications granted — Active alarms will trigger while the app is open or installed as a PWA.</span>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}

          {/* 1. LOCATION-BASED GPS IFTAR CARD */}
          <section className="rounded-3xl bg-emerald-700 p-5 text-white shadow-md islamic-pattern-bg space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-100">
                  Today&apos;s Exact GPS Iftar Time (Local Solar Sunset)
                </p>
                <p className="mt-1 font-mono-tabular text-3xl font-bold text-white">
                  {formatTime12h(solarTimes.iftar)}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-emerald-100">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>
                    {userLocation.locality}, {userLocation.city} ({userLocation.lat.toFixed(4)},{' '}
                    {userLocation.lng.toFixed(4)}) · {solarTimes.timezone}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onChangeLocation}
                className="min-h-[36px] rounded-xl bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 cursor-pointer shrink-0"
              >
                Change Area
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-white/15 pt-3 text-xs">
              <div>
                <p className="text-emerald-200">Sehri / Fajr</p>
                <p className="font-mono-tabular font-bold">{formatTime12h(solarTimes.fajr)}</p>
              </div>
              <div>
                <p className="text-emerald-200">Sunrise</p>
                <p className="font-mono-tabular font-bold">{formatTime12h(solarTimes.sunrise)}</p>
              </div>
              <div>
                <p className="text-emerald-200">Iftar / Maghrib</p>
                <p className="font-mono-tabular font-bold">{formatTime12h(solarTimes.iftar)}</p>
              </div>
            </div>
          </section>

          {/* 2. DEFAULT IFTAR ALARM SETTINGS */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Default Iftar Alarm Settings
                </h3>
                <p className="text-xs text-slate-500">
                  Status:{' '}
                  <strong className={isNotifGranted && draftIftar.enabled ? 'text-emerald-700' : 'text-amber-700'}>
                    {!isNotifGranted
                      ? 'Inactive (Allow notifications above)'
                      : draftIftar.enabled
                      ? 'Active for current GPS location'
                      : 'Disabled'}
                  </strong>
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftIftar.enabled}
                  onChange={(e) => setDraftIftar((p) => ({ ...p, enabled: e.target.checked }))}
                  className="h-5 w-5 accent-emerald-600"
                />
                <span>Enable</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs font-semibold cursor-pointer">
                <span>At Iftar Time</span>
                <input
                  type="checkbox"
                  checked={draftIftar.alarmAtIftar}
                  onChange={(e) => setDraftIftar((p) => ({ ...p, alarmAtIftar: e.target.checked }))}
                  className="h-4.5 w-4.5 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs font-semibold cursor-pointer">
                <span>5 min before</span>
                <input
                  type="checkbox"
                  checked={draftIftar.remind5Min}
                  onChange={(e) => setDraftIftar((p) => ({ ...p, remind5Min: e.target.checked }))}
                  className="h-4.5 w-4.5 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs font-semibold cursor-pointer">
                <span>10 min before</span>
                <input
                  type="checkbox"
                  checked={draftIftar.remind10Min}
                  onChange={(e) => setDraftIftar((p) => ({ ...p, remind10Min: e.target.checked }))}
                  className="h-4.5 w-4.5 accent-emerald-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Custom Early Reminder (Minutes Before)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={draftIftar.customReminderMin}
                  onChange={(e) =>
                    setDraftIftar((p) => ({ ...p, customReminderMin: Number(e.target.value) }))
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Alarm Sound</label>
                <div className="mt-1 flex gap-2">
                  <select
                    value={draftIftar.sound}
                    onChange={(e) => setDraftIftar((p) => ({ ...p, sound: e.target.value }))}
                    className="h-10 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                  >
                    {ALARM_SOUNDS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => playAlarmPreviewTone(draftIftar.sound)}
                    aria-label="Preview alarm sound"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingIftar}
              onClick={() => void handleSaveIftar()}
              className="min-h-[42px] rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              {savingIftar ? 'Saving...' : 'Save Iftar Alarm Settings'}
            </button>
          </section>

          {/* 3. PERSONAL PRAYER ALARMS & REMINDERS */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <AlarmClock className="h-4.5 w-4.5 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Personal Prayer Notifications &amp; Alarms
              </h3>
            </div>

            <form onSubmit={handleCreateAlarm} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Alarm Type</label>
                <select
                  value={alarmType}
                  onChange={(e) => setAlarmType(e.target.value as UserAlarmInfo['alarmType'])}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  <option value="jamaat">Jamaat Reminder (5 / 10 / 15 min before)</option>
                  <option value="azaan">Azaan Notification</option>
                  <option value="fajr_wakeup">Fajr Wake-Up Alarm</option>
                  <option value="iftar">Custom Iftar Reminder</option>
                  <option value="custom">Custom Personal Alarm</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Prayer</label>
                <select
                  value={prayerName}
                  onChange={(e) => setPrayerName(e.target.value as PrayerName)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  <option value="Fajr">Fajr</option>
                  <option value="Zohar">Zohar</option>
                  <option value="Asr">Asar</option>
                  <option value="Maghrib">Maghrib</option>
                  <option value="Isha">Isha</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Preferred Masjid (Optional)
                </label>
                <select
                  value={masjidId}
                  onChange={(e) => setMasjidId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  <option value="">Any Nearby Masjid</option>
                  {nearbyMasjids
                    .filter((m) => Boolean(m.dbId))
                    .slice(0, 15)
                    .map((m) => (
                      <option key={m.id} value={String(m.dbId)}>
                        {m.name} ({m.area})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Alarm Time</label>
                  <input
                    type="time"
                    required
                    value={alarmTime}
                    onChange={(e) => setAlarmTime(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Before (min)</label>
                  <select
                    value={offsetMinutes}
                    onChange={(e) => setOffsetMinutes(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-xs"
                  >
                    <option value={0}>Exact time</option>
                    <option value={5}>5 min before</option>
                    <option value={10}>10 min before</option>
                    <option value={15}>15 min before</option>
                    <option value={30}>30 min before</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Custom Label</label>
                <input
                  placeholder="e.g. Leave home for Zohar Jamaat"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Sound</label>
                  <select
                    value={sound}
                    onChange={(e) => setSound(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-xs"
                  >
                    {ALARM_SOUNDS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Snooze (min)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={snoozeMinutes}
                    onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono-tabular text-xs"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={creatingAlarm}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{creatingAlarm ? 'Adding...' : 'Add Personal Prayer Alarm'}</span>
                </button>
              </div>
            </form>

            {/* Saved Alarms List */}
            <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
              {alarms.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No personal prayer alarms added yet. Create one above for Azaan, Jamaat, or Fajr wake-up.
                </p>
              ) : (
                alarms.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {a.label}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                        {formatTime12h(a.alarmTime)}
                        {a.offsetMinutes > 0 ? ` (${a.offsetMinutes} min early)` : ''} · Snooze{' '}
                        {a.snoozeMinutes}m
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="checkbox"
                        checked={a.isEnabled}
                        onChange={() => void handleToggleAlarm(a)}
                        aria-label={`Toggle ${a.label}`}
                        className="h-4.5 w-4.5 accent-emerald-600 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => void handleDeleteAlarm(a.id)}
                        aria-label={`Delete ${a.label}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-[11px] text-slate-500 dark:text-slate-400">
              <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>
                Tip for Android &amp; iOS: Install Smart Masjid Finder to your home screen (PWA) and keep
                notifications allowed for reliable Iftar and Jamaat alerts.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

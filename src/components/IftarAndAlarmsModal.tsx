import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  MapPin,
  Plus,
  Trash2,
  Volume2,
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
  { id: 'adhan_soft', label: 'Makkah Azaan Tone' },
  { id: 'bell_clear', label: 'Clear Masjid Bell' },
  { id: 'gentle_tone', label: 'Gentle Wake Tone' },
  { id: 'classic_chime', label: 'Classic Alarm Chime' },
  { id: 'vibrate_only', label: 'Silent / Vibrate Only' },
];

export function playAlarmPreviewTone(soundId: string): void {
  if (soundId === 'vibrate_only') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs =
      soundId === 'adhan_soft'
        ? [523.25, 659.25, 783.99]
        : soundId === 'bell_clear'
        ? [880, 659.25]
        : soundId === 'classic_chime'
        ? [783.99, 987.77, 1174.66]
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
  const [showCustomAlarmSection, setShowCustomAlarmSection] = useState(false);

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
        setStatusMsg('Notification permission was not granted.');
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
      setStatusMsg('Iftar alarm saved successfully!');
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
      className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center bg-[#061812]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iftar-alarms-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom screen-pattern-lanterns flex max-h-[95dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Screenshot 11: Circular Back + Playfair Serif Title) */}
        <header className="flex items-center gap-3 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/92 dark:bg-[#081712]/95 px-4 py-3.5 backdrop-blur-md">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#141A17] dark:text-white hover:bg-[#F6F2E9] cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2
              id="iftar-alarms-title"
              className="truncate font-display-serif text-xl font-bold text-[#141A17] dark:text-white"
            >
              Iftar Time &amp; Alarm
            </h2>
            <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
              Location-based sunset &amp; Maghrib alarm
            </p>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 1. HERITAGE EMERALD HERO IFTAR CARD (Exact Screenshot 11) */}
          <section className="rounded-[24px] bg-[#063B2C] p-5 text-white shadow-md">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 font-semibold text-emerald-50">
                <MapPin className="h-3.5 w-3.5 text-[#F3C46B]" />
                <span>
                  Area: {userLocation.locality}, {userLocation.city}
                </span>
              </span>
              <span className="font-mono-tabular text-[11px] font-medium text-emerald-100/80">
                {solarTimes.timezone}
              </span>
            </div>

            <div className="mt-5 text-center">
              <p className="text-xs font-medium text-emerald-100/85">Today&apos;s Iftar Time</p>
              <p className="mt-1 font-mono-tabular text-5xl font-bold tracking-tight text-[#F3C46B]">
                {formatTime12h(solarTimes.iftar)}
              </p>
              <p className="mt-1.5 text-[11px] text-emerald-100/75">
                Auto-calculated from your live GPS location
              </p>
            </div>

            <button
              type="button"
              onClick={onChangeLocation}
              className="mt-5 flex min-h-[42px] w-full items-center justify-center rounded-2xl border border-white/25 bg-white/8 text-xs font-bold text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              Change Area Manually
            </button>
          </section>

          {/* Notification Permission Notice (compact) */}
          {!isNotifGranted ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6DEC8] dark:border-amber-900/60 bg-[#FEF6EB] dark:bg-[#1B170E] px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-[#141A17] dark:text-amber-100">
                <BellOff className="h-4 w-4 shrink-0 text-[#9A6B16]" />
                <span>Allow notifications so alarms can ring on time.</span>
              </div>
              <button
                type="button"
                onClick={() => void handleRequestNotificationPermission()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-[11px] font-bold text-white cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Allow</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl bg-[#86EFAC]/30 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-[#063B2C] dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Notifications active for Iftar &amp; Prayer Alarms</span>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] border border-[#C8D3CD] dark:border-emerald-800 px-4 py-2.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300">
              {statusMsg}
            </div>
          )}

          {/* 2. AUTOMATIC IFTAR ALARM SETTINGS CARD (Exact Screenshot 11) */}
          <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 shadow-xs space-y-4 backdrop-blur-[2px]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                  Automatic Iftar Alarm
                </h3>
                <p className="text-xs text-[#55635C] dark:text-slate-400">
                  {draftIftar.enabled
                    ? 'Active for your current location'
                    : 'Paused — toggle on to activate'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftIftar.enabled}
                aria-label="Toggle Automatic Iftar Alarm"
                onClick={() => setDraftIftar((p) => ({ ...p, enabled: !p.enabled }))}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  draftIftar.enabled ? 'bg-[#063B2C]' : 'bg-[#C8D3CD] dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    draftIftar.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Warm Cream Check Rows */}
            <div className="space-y-2.5">
              {(
                [
                  { key: 'alarmAtIftar', label: 'At exact Iftar time' },
                  { key: 'remind5Min', label: '5 minutes before Iftar' },
                  { key: 'remind10Min', label: '10 minutes before Iftar' },
                ] as const
              ).map((item) => {
                const checked = draftIftar[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setDraftIftar((p) => ({ ...p, [item.key]: !p[item.key] }))}
                    className="flex w-full items-center justify-between rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] px-4 py-3.5 text-left transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#141A17] dark:text-white">
                      {item.label}
                    </span>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                        checked
                          ? 'bg-[#063B2C] text-white'
                          : 'border border-[#C8D3CD] bg-white dark:bg-slate-900 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Alarm Sound Selector */}
            <div>
              <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                Alarm Sound
              </label>
              <div className="mt-1.5 flex gap-2">
                <select
                  value={draftIftar.sound}
                  onChange={(e) => setDraftIftar((p) => ({ ...p, sound: e.target.value }))}
                  className="h-11 flex-1 rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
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
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer"
                >
                  <Volume2 className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={savingIftar}
              onClick={() => void handleSaveIftar()}
              className="min-h-[48px] w-full rounded-2xl bg-[#063B2C] px-5 text-sm font-bold text-white hover:bg-[#042C21] transition-colors cursor-pointer"
            >
              {savingIftar ? 'Saving...' : 'Save Iftar Alarm'}
            </button>
          </section>

          {/* 3. EXPANDABLE CUSTOM PERSONAL PRAYER ALARMS */}
          <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs space-y-3 backdrop-blur-[2px]">
            <button
              type="button"
              onClick={() => setShowCustomAlarmSection((v) => !v)}
              className="flex w-full items-center justify-between text-left cursor-pointer"
            >
              <span className="flex items-center gap-2 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                <AlarmClock className="h-4.5 w-4.5 text-[#063B2C] dark:text-emerald-400" />
                <span>Custom Prayer Alarms ({alarms.length})</span>
              </span>
              <span className="rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1 text-xs font-bold text-[#063B2C] dark:text-emerald-300">
                {showCustomAlarmSection ? 'Hide' : '+ Add / Manage'}
              </span>
            </button>

            {showCustomAlarmSection && (
              <div className="space-y-4 border-t border-[#E6EBE8] dark:border-emerald-900/60 pt-3">
                <form onSubmit={handleCreateAlarm} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#55635C]">Alarm Type</label>
                    <select
                      value={alarmType}
                      onChange={(e) => setAlarmType(e.target.value as UserAlarmInfo['alarmType'])}
                      className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 text-xs text-[#141A17] dark:text-white"
                    >
                      <option value="jamaat">Jamaat Reminder</option>
                      <option value="azaan">Azaan Notification</option>
                      <option value="fajr_wakeup">Fajr Wake-Up Alarm</option>
                      <option value="iftar">Custom Iftar Reminder</option>
                      <option value="custom">Custom Personal Alarm</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#55635C]">Prayer</label>
                    <select
                      value={prayerName}
                      onChange={(e) => setPrayerName(e.target.value as PrayerName)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 text-xs text-[#141A17] dark:text-white"
                    >
                      <option value="Fajr">Fajr</option>
                      <option value="Zohar">Zohar</option>
                      <option value="Asr">Asar</option>
                      <option value="Maghrib">Maghrib</option>
                      <option value="Isha">Isha</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#55635C]">
                      Preferred Masjid
                    </label>
                    <select
                      value={masjidId}
                      onChange={(e) => setMasjidId(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 text-xs text-[#141A17] dark:text-white"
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
                      <label className="block text-xs font-semibold text-[#55635C]">Time</label>
                      <input
                        type="time"
                        required
                        value={alarmTime}
                        onChange={(e) => setAlarmTime(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2 font-mono-tabular text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#55635C]">Before</label>
                      <select
                        value={offsetMinutes}
                        onChange={(e) => setOffsetMinutes(Number(e.target.value))}
                        className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2 text-xs"
                      >
                        <option value={0}>Exact</option>
                        <option value={5}>5 min</option>
                        <option value={10}>10 min</option>
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#55635C]">Label</label>
                    <input
                      placeholder="e.g. Leave for Jamaat"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#55635C]">Sound</label>
                      <select
                        value={sound}
                        onChange={(e) => setSound(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2 text-xs"
                      >
                        {ALARM_SOUNDS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#55635C]">Snooze</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={snoozeMinutes}
                        onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                        className="mt-1 h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-2 font-mono-tabular text-xs"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={creatingAlarm}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{creatingAlarm ? 'Adding...' : 'Add Personal Alarm'}</span>
                    </button>
                  </div>
                </form>

                {alarms.length > 0 && (
                  <div className="space-y-2">
                    {alarms.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#141A17] dark:text-white">
                            {a.label}
                          </p>
                          <p className="font-mono-tabular text-[11px] font-semibold text-[#063B2C] dark:text-emerald-300">
                            {formatTime12h(a.alarmTime)}
                            {a.offsetMinutes > 0 ? ` (${a.offsetMinutes}m early)` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="checkbox"
                            checked={a.isEnabled}
                            onChange={() => void handleToggleAlarm(a)}
                            aria-label={`Toggle ${a.label}`}
                            className="h-4.5 w-4.5 accent-[#063B2C] cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => void handleDeleteAlarm(a.id)}
                            aria-label={`Delete ${a.label}`}
                            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

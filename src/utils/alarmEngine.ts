import { UserAlarmInfo } from '../types/masjid';
import { formatTime12h, minutesToTime24, timeToMinutes } from './time';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type WeekdayCode = (typeof WEEKDAYS)[number];

const JS_DAY_TO_CODE: WeekdayCode[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ALARM_SOUND_OPTIONS = [
  { id: 'adhan_soft', label: 'Makkah Azaan (Full Audio)' },
  { id: 'bell_clear', label: 'Clear Masjid Bell' },
  { id: 'gentle_tone', label: 'Gentle Wake Tone' },
  { id: 'classic_chime', label: 'Classic Alarm Ring' },
  { id: 'vibrate_only', label: 'Silent / Vibrate Only' },
] as const;

export const SNOOZE_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 15, label: '15 min' },
  { value: 20, label: '20 min' },
  { value: 30, label: '30 min' },
] as const;

const VIBRATE_MAP_KEY = 'smf_alarm_vibrate_v1';

export function loadVibrateMap(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(VIBRATE_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveVibratePref(alarmId: number, vibrate: boolean): void {
  try {
    const map = loadVibrateMap();
    map[String(alarmId)] = vibrate;
    window.localStorage.setItem(VIBRATE_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function hydrateAlarmVibrate(alarms: UserAlarmInfo[]): UserAlarmInfo[] {
  const map = loadVibrateMap();
  return alarms.map((a) => ({
    ...a,
    vibrate: typeof a.vibrate === 'boolean' ? a.vibrate : (map[String(a.id)] ?? true),
  }));
}

/** Convert 24h "HH:MM" into 12-hour parts for explicit Hour/Minute/AM-PM picker */
export function parse24To12Parts(hhmm: string): {
  hour12: number;
  minute: number;
  period: 'AM' | 'PM';
} {
  const [rawH, rawM] = hhmm.split(':').map(Number);
  const h = Number.isFinite(rawH) ? ((rawH % 24) + 24) % 24 : 6;
  const m = Number.isFinite(rawM) ? Math.min(59, Math.max(0, rawM)) : 0;
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return { hour12, minute: m, period };
}

/** Convert 12-hour picker values back to "HH:MM" 24-hour string */
export function parts12To24(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  const clampedH = Math.min(12, Math.max(1, Math.round(hour12)));
  const clampedM = Math.min(59, Math.max(0, Math.round(minute)));
  let h24 = clampedH % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(clampedM).padStart(2, '0')}`;
}

export function formatRepeatSummary(repeatDays: string[]): string {
  if (!Array.isArray(repeatDays) || repeatDays.length === 0) return 'One Time';
  if (repeatDays.length >= 7) return 'Every Day';
  const set = new Set(repeatDays);
  if (
    repeatDays.length === 5 &&
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].every((d) => set.has(d))
  ) {
    return 'Weekdays';
  }
  if (repeatDays.length === 2 && set.has('Sat') && set.has('Sun')) {
    return 'Weekends';
  }
  return WEEKDAYS.filter((d) => set.has(d)).join(', ');
}

export function getTodayWeekdayCode(date: Date = new Date()): WeekdayCode {
  return JS_DAY_TO_CODE[date.getDay()];
}

export interface NextAlarmOccurrence {
  alarm: UserAlarmInfo;
  triggerDate: Date;
  effectiveTime24: string;
  relativeLabel: string;
  countdownLabel: string;
}

/**
 * Calculates the exact next firing Date for an alarm based on its time, offset, and repeatDays (Mon..Sun or One Time).
 */
export function computeNextAlarmOccurrence(
  alarm: UserAlarmInfo,
  now: Date = new Date()
): NextAlarmOccurrence | null {
  if (!alarm.isEnabled || !alarm.alarmTime) return null;

  const baseMins = timeToMinutes(alarm.alarmTime) - (alarm.offsetMinutes || 0);
  const effectiveTime24 = minutesToTime24(baseMins);
  const [targetH, targetM] = effectiveTime24.split(':').map(Number);

  const repeatSet = new Set(Array.isArray(alarm.repeatDays) ? alarm.repeatDays : []);
  const isOneTime = repeatSet.size === 0;

  let chosen: Date | null = null;
  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + dayOffset);
    candidate.setHours(targetH, targetM, 0, 0);

    if (candidate.getTime() <= now.getTime()) continue;

    if (isOneTime) {
      chosen = candidate;
      break;
    }

    const dayCode = JS_DAY_TO_CODE[candidate.getDay()];
    if (repeatSet.has(dayCode)) {
      chosen = candidate;
      break;
    }
  }

  if (!chosen) return null;

  const diffMs = chosen.getTime() - now.getTime();
  const totalMin = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins}m`);

  const todayMidnight = new Date(now);
  todayMidnight.setHours(0, 0, 0, 0);
  const chosenMidnight = new Date(chosen);
  chosenMidnight.setHours(0, 0, 0, 0);
  const calDayDiff = Math.round(
    (chosenMidnight.getTime() - todayMidnight.getTime()) / 86400000
  );

  let relativeLabel: string = JS_DAY_TO_CODE[chosen.getDay()];
  if (calDayDiff === 0) relativeLabel = 'Today';
  else if (calDayDiff === 1) relativeLabel = 'Tomorrow';

  return {
    alarm,
    triggerDate: chosen,
    effectiveTime24,
    relativeLabel,
    countdownLabel: `in ${parts.join(' ')}`,
  };
}

export function findSoonestUpcomingAlarm(
  alarms: UserAlarmInfo[],
  now: Date = new Date()
): NextAlarmOccurrence | null {
  let best: NextAlarmOccurrence | null = null;
  for (const alarm of alarms) {
    const occ = computeNextAlarmOccurrence(alarm, now);
    if (!occ) continue;
    if (!best || occ.triggerDate.getTime() < best.triggerDate.getTime()) {
      best = occ;
    }
  }
  return best;
}

export interface OsAlarmScheduleReport {
  permission: NotificationPermission | 'unsupported';
  osTriggerSupported: boolean;
  osConfirmedCount: number;
  statusMode: 'os_confirmed' | 'web_active_tab' | 'permission_required' | 'unsupported';
  statusText: string;
}

/**
 * Registers the Service Worker and attempts real OS-level scheduled notifications (TimestampTrigger)
 * when supported by the platform. Never falsely claims OS-level scheduling succeeded unless the OS confirms it.
 */
export async function syncOsAlarmSchedules(
  alarms: UserAlarmInfo[]
): Promise<OsAlarmScheduleReport> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return {
      permission: 'unsupported',
      osTriggerSupported: false,
      osConfirmedCount: 0,
      statusMode: 'unsupported',
      statusText: 'Notifications are not supported in this browser.',
    };
  }

  const permission = Notification.permission;
  if (permission !== 'granted') {
    return {
      permission,
      osTriggerSupported: 'TimestampTrigger' in window,
      osConfirmedCount: 0,
      statusMode: 'permission_required',
      statusText:
        permission === 'denied'
          ? 'Notification permission is blocked in browser settings. Enable it to receive alarm alerts.'
          : 'Allow notification permission so alarms can alert you on time.',
    };
  }

  const enabledAlarms = alarms.filter((a) => a.isEnabled);
  const TimestampTriggerCtor = (
    window as unknown as { TimestampTrigger?: new (ts: number) => unknown }
  ).TimestampTrigger;

  let osConfirmedCount = 0;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/alarm-sw.js');
      await navigator.serviceWorker.ready;

      // Clear previous scheduled alarm tags if getNotifications is available
      if (typeof reg.getNotifications === 'function') {
        const existing = await reg.getNotifications({ includeTriggered: true } as NotificationOptions & {
          includeTriggered?: boolean;
        });
        for (const n of existing) {
          if (n.tag && n.tag.startsWith('ainul-alarm-')) {
            n.close();
          }
        }
      }

      if (typeof TimestampTriggerCtor === 'function') {
        const now = new Date();
        for (const alarm of enabledAlarms) {
          const next = computeNextAlarmOccurrence(alarm, now);
          if (!next) continue;
          try {
            await reg.showNotification(alarm.label, {
              body: `Alarm · ${formatTime12h(alarm.alarmTime)} (${formatRepeatSummary(alarm.repeatDays)})`,
              tag: `ainul-alarm-${alarm.id}`,
              requireInteraction: true,
              silent: alarm.sound === 'vibrate_only',
              showTrigger: new TimestampTriggerCtor(next.triggerDate.getTime()),
            } as NotificationOptions & { showTrigger?: unknown });
            osConfirmedCount++;
          } catch {
            // OS rejected trigger scheduling; do not count as confirmed
          }
        }
      }
    } catch {
      // Service worker registration unavailable in this preview frame
    }
  }

  if (typeof TimestampTriggerCtor === 'function' && (enabledAlarms.length === 0 || osConfirmedCount > 0)) {
    return {
      permission,
      osTriggerSupported: true,
      osConfirmedCount,
      statusMode: 'os_confirmed',
      statusText:
        osConfirmedCount > 0
          ? `${osConfirmedCount} alarm${osConfirmedCount === 1 ? '' : 's'} confirmed with device notification scheduler.`
          : 'Device notification scheduler ready.',
    };
  }

  return {
    permission,
    osTriggerSupported: false,
    osConfirmedCount: 0,
    statusMode: 'web_active_tab',
    statusText:
      'Alarms saved persistently on this device. This web browser does not expose OS background exact-alarm triggers — keep the app tab open for live ringing & sound.',
  };
}

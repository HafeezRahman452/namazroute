import { JamaatStatusInfo, PrayerName } from '../types/masjid';
import { calculateLocationSolarTimes } from './solarIftar';
import { timeToMinutes } from './time';

export interface CalculatedPrayerWindow {
  prayer: PrayerName;
  startTime: string; // 24h "HH:MM"
  endTime: string;   // 24h "HH:MM"
  methodNote: string;
}

/**
 * GPS-accurate local prayer timetable computed from exact astronomical solar position
 * for the user's latitude and longitude.
 * Strictly distinct from mosque-specific Jamaat timings!
 */
export function getCalculatedIndiaTimetable(lat: number, lng = 78.4867): CalculatedPrayerWindow[] {
  const solar = calculateLocationSolarTimes(lat, lng, new Date());

  return [
    {
      prayer: 'Fajr',
      startTime: solar.fajr,
      endTime: solar.sunrise,
      methodNote: 'GPS Solar Fajr start to Sunrise',
    },
    {
      prayer: 'Zohar',
      startTime: solar.zohar,
      endTime: solar.asr,
      methodNote: 'GPS Solar Zawal end to Asr start',
    },
    {
      prayer: 'Asr',
      startTime: solar.asr,
      endTime: solar.maghrib,
      methodNote: 'GPS Solar Asr start to Sunset',
    },
    {
      prayer: 'Maghrib',
      startTime: solar.maghrib,
      endTime: solar.isha,
      methodNote: 'GPS Solar Sunset (Iftar) to Twilight end',
    },
    {
      prayer: 'Isha',
      startTime: solar.isha,
      endTime: '23:59',
      methodNote: 'GPS Solar Isha start to Midnight',
    },
  ];
}

/**
 * Detects the currently active prayer strictly from the calculated local prayer timetable.
 */
export function detectCurrentActivePrayer(
  currentTime24: string,
  timetable: CalculatedPrayerWindow[]
): {
  prayer: PrayerName;
  window: CalculatedPrayerWindow;
  statusText: string;
  isFridayJumuahWindow: boolean;
} {
  const nowMin = timeToMinutes(currentTime24);
  const isFriday = new Date().getDay() === 5;

  for (const w of timetable) {
    const start = timeToMinutes(w.startTime);
    const end = timeToMinutes(w.endTime);
    const inWindow = w.prayer === 'Isha' ? nowMin >= start && nowMin <= end : nowMin >= start && nowMin < end;
    if (inWindow) {
      const isFridayJumuahWindow = isFriday && w.prayer === 'Zohar';
      const displayLabel = w.prayer === 'Asr' ? 'Asar' : w.prayer;
      return {
        prayer: w.prayer,
        window: w,
        statusText: isFridayJumuahWindow
          ? "Jumu'ah / Zohar Time Active"
          : `${displayLabel} Time Active`,
        isFridayJumuahWindow,
      };
    }
  }

  const zohar = timetable.find((t) => t.prayer === 'Zohar') ?? timetable[1];
  const fajr = timetable[0];

  if (nowMin < timeToMinutes(fajr.startTime)) {
    return {
      prayer: 'Fajr',
      window: fajr,
      statusText: 'Upcoming Fajr Prayer',
      isFridayJumuahWindow: false,
    };
  }

  return {
    prayer: 'Zohar',
    window: zohar,
    statusText: isFriday ? "Upcoming Jumu'ah / Zohar" : 'Upcoming Zohar Prayer',
    isFridayJumuahWindow: isFriday,
  };
}

/**
 * Given a mosque's verified prayer timings and the current 24h time, returns the best
 * prayer slot to highlight on nearby Masjid cards:
 * - Uses the currently active prayer if its Jamaat is upcoming, starting soon, or happening now.
 * - If the current prayer's Jamaat at this Masjid has already passed (e.g., Zohar ended at 1:30 PM
 *   and it is now 2:30 PM), automatically rolls forward to the next upcoming prayer with a timing
 *   (Asr -> Maghrib -> Isha -> Fajr) so cards never stay stuck on an old passed Zohar timing!
 */
export function selectBestMasjidPrayer(
  currentTime24: string,
  activePrayer: PrayerName,
  timings: Record<PrayerName, { azaan: string | null; jamaat: string | null; isVerified: boolean }>,
  jamaatDurationMin = 10
): { prayer: PrayerName; rolledForward: boolean } {
  const order: PrayerName[] = ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha'];
  const nowMin = timeToMinutes(currentTime24);
  const activeTiming = timings[activePrayer];

  if (!activeTiming?.jamaat) {
    return { prayer: activePrayer, rolledForward: false };
  }

  const activeJamaatMin = timeToMinutes(activeTiming.jamaat);
  // Keep active prayer while Jamaat hasn't ended yet (or within active Fajr pre-sunrise)
  if (nowMin <= activeJamaatMin + jamaatDurationMin) {
    return { prayer: activePrayer, rolledForward: false };
  }

  // Active prayer's Jamaat has already finished -> advance to the next upcoming prayer today
  const startIdx = order.indexOf(activePrayer);
  for (let i = startIdx + 1; i < order.length; i++) {
    const nextP = order[i];
    const nextTiming = timings[nextP];
    if (nextTiming?.jamaat) {
      const nextJamaatMin = timeToMinutes(nextTiming.jamaat);
      if (nowMin <= nextJamaatMin + jamaatDurationMin) {
        return { prayer: nextP, rolledForward: true };
      }
    }
  }

  // After Isha Jamaat has passed late at night, keep Isha if before midnight, else Fajr
  return { prayer: activePrayer, rolledForward: false };
}

/**
 * Computes the upcoming Next Prayer and its start time for the Home Screen summary.
 */
export function getNextPrayerInfo(
  currentTime24: string,
  timetable: CalculatedPrayerWindow[]
): { prayer: PrayerName; startTime: string; minutesRemaining: number } {
  const nowMin = timeToMinutes(currentTime24);
  for (const w of timetable) {
    const startMin = timeToMinutes(w.startTime);
    if (startMin > nowMin) {
      return {
        prayer: w.prayer,
        startTime: w.startTime,
        minutesRemaining: startMin - nowMin,
      };
    }
  }
  const fajr = timetable[0];
  const minsUntilMidnight = 1440 - nowMin;
  return {
    prayer: fajr.prayer,
    startTime: fajr.startTime,
    minutesRemaining: minsUntilMidnight + timeToMinutes(fajr.startTime),
  };
}

/**
 * Evaluates a single mosque's exact Jamaat status using its verified Jamaat time and configurable durations.
 * Strictly returns the 5 spec labels:
 * - Jamaat Happening Now
 * - Starting Soon
 * - Upcoming Jamaat
 * - Jamaat Time Passed
 * - Timing Not Available
 */
export function evaluateMosqueJamaatStatus(
  currentTime24: string,
  jamaatTime24: string | null,
  driveEtaMin: number,
  startingSoonWindowMin = 15,
  jamaatDurationMin = 10
): JamaatStatusInfo {
  if (!jamaatTime24) {
    return {
      code: 'unavailable',
      label: 'Timing Not Available',
      detail: 'Unverified mosque — tap to submit timing',
      minutesDelta: null,
      canReachBeforeFinish: false,
    };
  }

  const nowMin = timeToMinutes(currentTime24);
  const jamaatMin = timeToMinutes(jamaatTime24);
  const diffFromNow = jamaatMin - nowMin; // positive = in future, negative = started ago
  const arrivalMin = nowMin + driveEtaMin;
  const jamaatEndMin = jamaatMin + jamaatDurationMin;
  const canReachBeforeFinish = arrivalMin <= jamaatEndMin - 1;

  // Happening now: started 0..jamaatDurationMin ago, or starting within 2 mins
  if (diffFromNow <= 2 && diffFromNow >= -jamaatDurationMin) {
    return {
      code: 'happening_now',
      label: 'Jamaat Happening Now',
      detail:
        diffFromNow > 0
          ? `Starting in ${diffFromNow} min`
          : diffFromNow === 0
          ? 'Standing now'
          : `Started ${Math.abs(diffFromNow)} min ago`,
      minutesDelta: diffFromNow,
      canReachBeforeFinish,
    };
  }

  // Passed
  if (diffFromNow < -jamaatDurationMin) {
    return {
      code: 'passed',
      label: 'Jamaat Time Passed',
      detail: `Ended ${Math.abs(diffFromNow + jamaatDurationMin)} min ago`,
      minutesDelta: diffFromNow,
      canReachBeforeFinish: false,
    };
  }

  // Starting Soon (within configurable window, e.g. 3..15 min)
  if (diffFromNow <= startingSoonWindowMin) {
    const spareAfterDrive = jamaatMin - arrivalMin;
    return {
      code: 'starting_soon',
      label: 'Starting Soon',
      detail:
        spareAfterDrive >= 0
          ? `In ${diffFromNow} min · Reach ${spareAfterDrive} min early`
          : `In ${diffFromNow} min · Tight drive (${driveEtaMin} min)`,
      minutesDelta: diffFromNow,
      canReachBeforeFinish,
    };
  }

  // Upcoming Jamaat
  const spareAfterDrive = jamaatMin - arrivalMin;
  return {
    code: 'upcoming',
    label: 'Upcoming Jamaat',
    detail: `In ${diffFromNow} min · ${Math.max(0, spareAfterDrive)} min to spare`,
    minutesDelta: diffFromNow,
    canReachBeforeFinish,
  };
}

export function getFormattedDates(): { gregorian: string; hijri: string } {
  const now = new Date();
  const gregorian = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  let hijri = '';
  try {
    hijri = new Intl.DateTimeFormat('en-TN-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(now);
  } catch {
    hijri = 'Islamic Hijri Calendar';
  }

  return { gregorian, hijri };
}

export function getCurrentLocalTime24(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getCurrentTime24InTimezone(timezone?: string): string {
  const now = new Date();
  if (!timezone) return getCurrentLocalTime24();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const rawH = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const rawM = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const h = rawH === '24' ? '00' : rawH.padStart(2, '0');
    return `${h}:${rawM.padStart(2, '0')}`;
  } catch {
    return getCurrentLocalTime24();
  }
}

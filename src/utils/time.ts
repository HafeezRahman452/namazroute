import { AppMode, PrayerName } from '../types/masjid';

export const PRAYERS: PrayerName[] = ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha'];

export const JAMAAT_DURATION_MIN = 10;

/**
 * Converts 24-hour "HH:MM" string to total minutes from midnight.
 */
export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/**
 * Converts total minutes from midnight to 24-hour "HH:MM".
 */
export function minutesToTime24(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats 24-hour "HH:MM" into crisp 12-hour string like "1:00 PM" or "12:45 PM".
 */
export function formatTime12h(hhmm: string): string {
  const mins = timeToMinutes(hhmm);
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Estimates drive time (minutes) based on mode (city traffic vs highway cruise).
 */
export function estimateDriveMinutes(distanceKm: number, mode: AppMode): number {
  const avgSpeedKmh = mode === 'highway' ? 56 : 24;
  return Math.max(1, Math.round((distanceKm / avgSpeedKmh) * 60));
}

/**
 * Estimates walking time (minutes) at 4.8 km/h.
 */
export function estimateWalkMinutes(distanceKm: number): number {
  return Math.max(1, Math.round((distanceKm / 4.8) * 60));
}

export function suggestDefaultTimeForPrayer(prayer: PrayerName): string {
  switch (prayer) {
    case 'Fajr':
      return '05:30';
    case 'Zohar':
      return '13:00';
    case 'Asr':
      return '16:45';
    case 'Maghrib':
      return '18:05';
    case 'Isha':
      return '20:00';
  }
}

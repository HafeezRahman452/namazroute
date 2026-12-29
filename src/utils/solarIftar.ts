/**
 * Astronomical NOAA solar position calculator for location-accurate Sunrise, Sunset (Iftar/Maghrib),
 * Fajr, Dhuhr (Zohar), Asr (Hanafi/Standard), and Isha timings for ANY GPS coordinate (lat, lng).
 * Ensures Iftar time dynamically reflects the user's exact GPS coordinates rather than a fixed city-wide time.
 */

export interface SolarPrayerTimes {
  dateYmd: string;
  timezone: string;
  lat: number;
  lng: number;
  fajr: string;       // HH:MM 24h
  sunrise: string;    // HH:MM 24h
  zohar: string;      // HH:MM 24h
  asr: string;        // HH:MM 24h
  maghrib: string;    // HH:MM 24h (Sunset / Iftar)
  iftar: string;      // HH:MM 24h (exact sunset)
  isha: string;       // HH:MM 24h
  calculationSource: string;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function toJulianDay(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    B -
    1524.5
  );
}

function getTimezoneOffsetMinutes(timezone: string, date: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
    const h = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
    return Math.round((asUtc - date.getTime()) / 60000);
  } catch {
    return 330; // Asia/Kolkata fallback (+05:30)
  }
}

export function getDateYmdInTimezone(timezone: string, date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function hourAngleForDepression(latDeg: number, declDeg: number, altitudeDeg: number): number {
  const latR = latDeg * DEG2RAD;
  const declR = declDeg * DEG2RAD;
  const altR = altitudeDeg * DEG2RAD;
  const cosH =
    (Math.sin(altR) - Math.sin(latR) * Math.sin(declR)) /
    (Math.cos(latR) * Math.cos(declR));
  const clamped = Math.max(-1, Math.min(1, cosH));
  return Math.acos(clamped) * RAD2DEG;
}

/**
 * Estimates local IANA timezone for India and global coordinates.
 */
export function inferTimezoneForCoords(lat: number, lng: number, fallback?: string): string {
  if (lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5) {
    return 'Asia/Kolkata';
  }
  if (fallback) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: fallback });
      return fallback;
    } catch {
      // ignore invalid fallback
    }
  }
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) return resolved;
  } catch {
    // ignore
  }
  return 'Asia/Kolkata';
}

/**
 * Calculates local astronomical solar times (Karachi 18° Fajr/Isha, Standard Asr, NOAA Sunset/Iftar).
 */
export function calculateLocationSolarTimes(
  lat: number,
  lng: number,
  date = new Date(),
  timezone?: string
): SolarPrayerTimes {
  const tz = inferTimezoneForCoords(lat, lng, timezone);
  const dateYmd = getDateYmdInTimezone(tz, date);
  const [year, month, day] = dateYmd.split('-').map(Number);

  const tzOffsetMin = getTimezoneOffsetMinutes(tz, date);
  const jd = toJulianDay(year, month, day);
  const T = (jd - 2451545.0) / 36525.0;

  // Geometric mean longitude & anomaly of sun (degrees)
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) % 360;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

  const C =
    Math.sin(M * DEG2RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * DEG2RAD) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * DEG2RAD) * 0.000289;

  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD);

  const meanObliq = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const obliqCorr = meanObliq + 0.00256 * Math.cos(omega * DEG2RAD);

  const sinDecl = Math.sin(obliqCorr * DEG2RAD) * Math.sin(lambda * DEG2RAD);
  const declDeg = Math.asin(sinDecl) * RAD2DEG;

  const y = Math.tan((obliqCorr / 2) * DEG2RAD) ** 2;
  const eqTimeMin =
    4 *
    RAD2DEG *
    (y * Math.sin(2 * L0 * DEG2RAD) -
      2 * e * Math.sin(M * DEG2RAD) +
      4 * e * y * Math.sin(M * DEG2RAD) * Math.cos(2 * L0 * DEG2RAD) -
      0.5 * y * y * Math.sin(4 * L0 * DEG2RAD) -
      1.25 * e * e * Math.sin(2 * M * DEG2RAD));

  // Solar noon in local minutes from midnight
  const solarNoonMin = 720 - 4 * lng - eqTimeMin + tzOffsetMin;

  // Sunrise & Sunset (-0.833° atmospheric refraction + solar radius)
  const sunsetHA = hourAngleForDepression(lat, declDeg, -0.833);
  const sunriseMin = solarNoonMin - sunsetHA * 4;
  const sunsetMin = solarNoonMin + sunsetHA * 4;

  // Fajr & Isha (Karachi / University of Islamic Sciences — 18° depression, standard in India)
  const fajrHA = hourAngleForDepression(lat, declDeg, -18.0);
  const ishaHA = hourAngleForDepression(lat, declDeg, -18.0);
  const fajrMin = solarNoonMin - fajrHA * 4;
  const ishaMin = solarNoonMin + ishaHA * 4;

  // Zohar (+2 min precautionary Zawal margin) & Standard Asr (shadow factor 1)
  const zoharMin = solarNoonMin + 2;
  const asrAltDeg = Math.atan(1 / (1 + Math.tan(Math.abs(lat - declDeg) * DEG2RAD))) * RAD2DEG;
  const asrHA = hourAngleForDepression(lat, declDeg, asrAltDeg);
  const asrMin = solarNoonMin + asrHA * 4;

  // Iftar = exact local sunset + 1 min precautionary margin
  const iftarMin = sunsetMin + 1;

  return {
    dateYmd,
    timezone: tz,
    lat,
    lng,
    fajr: formatMinutesToHHMM(fajrMin),
    sunrise: formatMinutesToHHMM(sunriseMin),
    zohar: formatMinutesToHHMM(zoharMin),
    asr: formatMinutesToHHMM(asrMin),
    maghrib: formatMinutesToHHMM(iftarMin),
    iftar: formatMinutesToHHMM(iftarMin),
    isha: formatMinutesToHHMM(ishaMin),
    calculationSource: 'GPS Astronomical Solar Calculation (Karachi 18° / Local Sunset)',
  };
}

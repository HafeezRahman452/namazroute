// Exact spherical trigonometry Qibla calculator (works worldwide for any lat/lng)

export const KAABA_LAT = 21.422487;
export const KAABA_LNG = 39.826206;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371.0088;

export interface QiblaInfo {
  /** Clockwise bearing from True North in degrees [0, 360) */
  bearingDeg: number;
  /** Rounded display bearing (0..359) */
  bearingRounded: number;
  /** Cardinal direction label (e.g. WNW, ENE, SSW) */
  cardinal: string;
  /** Full human-readable direction name (e.g. West-North-West) */
  cardinalFull: string;
  /** Great-circle distance to the Holy Kaaba in kilometers */
  distanceKm: number;
  /** True when user is right inside Masjid al-Haram (< 250m from Kaaba) */
  isAtKaaba: boolean;
}

const CARDINALS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

const CARDINAL_FULL_16 = [
  'North',
  'North-North-East',
  'North-East',
  'East-North-East',
  'East',
  'East-South-East',
  'South-East',
  'South-South-East',
  'South',
  'South-South-West',
  'South-West',
  'West-South-West',
  'West',
  'West-North-West',
  'North-West',
  'North-North-West',
] as const;

export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Computes exact initial great-circle bearing from (lat, lng) to the Holy Kaaba in Makkah.
 * Formula: atan2(sin(dLon), cos(lat1)*tan(lat2) - sin(lat1)*cos(dLon))
 */
export function calculateQiblaDirection(lat: number, lng: number): QiblaInfo {
  const phi1 = lat * DEG_TO_RAD;
  const phi2 = KAABA_LAT * DEG_TO_RAD;
  const deltaLambda = (KAABA_LNG - lng) * DEG_TO_RAD;

  const y = Math.sin(deltaLambda);
  const x = Math.cos(phi1) * Math.tan(phi2) - Math.sin(phi1) * Math.cos(deltaLambda);
  const bearingDeg = normalizeDegrees(Math.atan2(y, x) * RAD_TO_DEG);
  const bearingRounded = Math.round(bearingDeg) % 360;

  // Great-circle distance (Haversine)
  const dLat = (KAABA_LAT - lat) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  const distanceKm = EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const cardinalIdx = Math.round(bearingDeg / 22.5) % 16;

  return {
    bearingDeg,
    bearingRounded,
    cardinal: CARDINALS_16[cardinalIdx],
    cardinalFull: CARDINAL_FULL_16[cardinalIdx],
    distanceKm,
    isAtKaaba: distanceKm < 0.25,
  };
}

/**
 * Shortest signed angular difference from `currentHeading` to `targetBearing` in (-180, +180].
 * Positive = turn right (clockwise); Negative = turn left (counter-clockwise).
 */
export function getShortestAngleDelta(currentHeading: number, targetBearing: number): number {
  let diff = normalizeDegrees(targetBearing - currentHeading);
  if (diff > 180) diff -= 360;
  return diff;
}

/**
 * Computes a destination point along a great-circle path starting at (lat, lng)
 * with given initial bearing (degrees) and distance (km). Used to draw an accurate Qibla ray on the map.
 */
export function getDestinationPoint(
  lat: number,
  lng: number,
  bearingDeg: number,
  distanceKm: number
): { lat: number; lng: number } {
  const angularDist = distanceKm / EARTH_RADIUS_KM;
  const brng = bearingDeg * DEG_TO_RAD;
  const phi1 = lat * DEG_TO_RAD;
  const lambda1 = lng * DEG_TO_RAD;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(angularDist) +
    Math.cos(phi1) * Math.sin(angularDist) * Math.cos(brng);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));

  const y = Math.sin(brng) * Math.sin(angularDist) * Math.cos(phi1);
  const x = Math.cos(angularDist) - Math.sin(phi1) * Math.sin(phi2);
  const lambda2 = lambda1 + Math.atan2(y, x);

  return {
    lat: phi2 * RAD_TO_DEG,
    lng: normalizeDegrees(lambda2 * RAD_TO_DEG + 180) - 180,
  };
}

export const WORLD_QIBLA_PRESETS: Array<{
  label: string;
  country: string;
  lat: number;
  lng: number;
}> = [
  { label: 'Hyderabad', country: 'India', lat: 17.385, lng: 78.4867 },
  { label: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777 },
  { label: 'New Delhi', country: 'India', lat: 28.6139, lng: 77.209 },
  { label: 'Dubai', country: 'UAE', lat: 25.2048, lng: 55.2708 },
  { label: 'Riyadh', country: 'Saudi Arabia', lat: 24.7136, lng: 46.6753 },
  { label: 'London', country: 'UK', lat: 51.5074, lng: -0.1278 },
  { label: 'New York', country: 'USA', lat: 40.7128, lng: -74.006 },
  { label: 'Jakarta', country: 'Indonesia', lat: -6.2088, lng: 106.8456 },
  { label: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093 },
];

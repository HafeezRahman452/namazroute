// Exact spherical trigonometry Qibla calculator + WMM-2025 Magnetic Declination model
// Works dynamically worldwide for any latitude/longitude.

export const KAABA_LAT = 21.4225;
export const KAABA_LNG = 39.8262;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371.0088;

export interface QiblaInfo {
  /** Clockwise bearing from True Geographic North in degrees [0, 360) */
  bearingDeg: number;
  /** Rounded display bearing (0..359) */
  bearingRounded: number;
  /** Cardinal direction label (e.g. WNW, ENE, SSW) */
  cardinal: string;
  /** Full human-readable direction name (e.g. West-North-West) */
  cardinalFull: string;
  /** Great-circle distance to the Holy Kaaba in kilometers */
  distanceKm: number;
  /** Estimated local magnetic declination in degrees (East positive, West negative) */
  magneticDeclinationDeg: number;
  /** Equivalent magnetic bearing if using an uncorrected magnetic needle */
  magneticBearingDeg: number;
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

export function getCardinalForDegrees(deg: number): { short: string; full: string } {
  const idx = Math.round(normalizeDegrees(deg) / 22.5) % 16;
  return {
    short: CARDINALS_16[idx],
    full: CARDINAL_FULL_16[idx],
  };
}

/**
 * Estimates Earth's local magnetic declination (in degrees, East positive / West negative)
 * using WMM-2025 Schmidt semi-normalized spherical harmonics (degrees n = 1..4) with secular variation.
 * Converts Magnetic North sensor readings into True Geographic North:
 *   trueHeading = normalizeDegrees(magneticHeading + declinationDeg)
 */
export function estimateMagneticDeclination(
  latDeg: number,
  lngDeg: number,
  date: Date = new Date()
): number {
  // Clamp poles slightly to avoid sin(colatitude) = 0 singularity
  const safeLat = Math.max(-89.5, Math.min(89.5, latDeg));
  const phi = safeLat * DEG_TO_RAD;
  const lambda = lngDeg * DEG_TO_RAD;
  const theta = Math.PI / 2 - phi; // colatitude
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  // Fractional years since WMM-2025 epoch (2025.0)
  const yearFraction =
    date.getUTCFullYear() +
    (date.getUTCMonth() * 30.4375 + date.getUTCDate()) / 365.25;
  const dt = Math.max(-5, Math.min(10, yearFraction - 2025.0));

  // WMM2025 main field coefficients g_nm, h_nm (nT) and annual secular variation dg, dh (nT/yr) up to degree 4
  // Source: NOAA/NCEI World Magnetic Model 2025 (WMM2025)
  const coeffs: Array<[number, number, number, number, number, number]> = [
    // [n, m, g, h, dg, dh]
    [1, 0, -29351.8, 0.0, 12.0, 0.0],
    [1, 1, -1410.8, 4545.4, 9.7, -21.5],
    [2, 0, -2556.6, 0.0, -11.6, 0.0],
    [2, 1, 2951.1, -3133.6, -5.2, -27.7],
    [2, 2, 1649.3, -815.1, -8.0, -12.1],
    [3, 0, 1361.0, 0.0, -1.3, 0.0],
    [3, 1, -2404.1, -56.6, -4.2, 4.0],
    [3, 2, 1243.8, 237.5, 0.4, -0.3],
    [3, 3, 453.6, -549.5, -15.6, -4.1],
    [4, 0, 895.0, 0.0, -1.6, 0.0],
    [4, 1, 799.5, 278.6, -2.4, -1.1],
    [4, 2, 55.7, -133.9, -6.0, 4.1],
    [4, 3, -281.1, 212.0, 5.6, 1.6],
    [4, 4, 12.1, -375.6, -7.0, -4.4],
  ];

  // Schmidt semi-normalized associated Legendre polynomials P[n][m] and derivatives dP/dtheta
  const P: number[][] = Array.from({ length: 5 }, () => Array(5).fill(0));
  const dP: number[][] = Array.from({ length: 5 }, () => Array(5).fill(0));

  P[0][0] = 1;
  dP[0][0] = 0;

  P[1][0] = cosT;
  dP[1][0] = -sinT;
  P[1][1] = sinT;
  dP[1][1] = cosT;

  for (let n = 2; n <= 4; n++) {
    // Diagonal m = n
    const snn = Math.sqrt((2 * n - 1) / (2 * n));
    P[n][n] = sinT * snn * P[n - 1][n - 1];
    dP[n][n] = snn * (sinT * dP[n - 1][n - 1] + cosT * P[n - 1][n - 1]);

    // Sub-diagonal m = n - 1
    const sn1 = Math.sqrt(2 * n - 1);
    P[n][n - 1] = cosT * sn1 * P[n - 1][n - 1];
    dP[n][n - 1] = sn1 * (cosT * dP[n - 1][n - 1] - sinT * P[n - 1][n - 1]);

    // Remaining m = 0 .. n - 2
    for (let m = 0; m <= n - 2; m++) {
      const k = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
      const c1 = (2 * n - 1) / Math.sqrt(n * n - m * m);
      const c2 = Math.sqrt(((n - 1) * (n - 1) - m * m) / (n * n - m * m));
      // Use Schmidt recurrence directly:
      // sqrt(n^2-m^2) P_n^m = (2n-1) cosT P_{n-1}^m - sqrt((n-1)^2-m^2) P_{n-2}^m
      void k;
      P[n][m] = c1 * cosT * P[n - 1][m] - c2 * P[n - 2][m];
      dP[n][m] = c1 * (cosT * dP[n - 1][m] - sinT * P[n - 1][m]) - c2 * dP[n - 2][m];
    }
  }

  let bx = 0; // Northward component = -B_theta
  let by = 0; // Eastward component = B_phi

  for (const [n, m, g0, h0, dg, dh] of coeffs) {
    const g = g0 + dg * dt;
    const h = h0 + dh * dt;
    const cosML = Math.cos(m * lambda);
    const sinML = Math.sin(m * lambda);
    const term = g * cosML + h * sinML;
    const dTerm = m * (-g * sinML + h * cosML);

    // At Earth surface r = a, so (a/r)^(n+2) = 1
    // B_north = -B_theta = +(1/r) dV/dtheta = +sum( term * dP_n^m )
    bx += term * dP[n][m];
    // B_east = -(1/sinT) * dV/dlambda = -sum( dTerm * P_n^m ) / sinT
    by -= (dTerm * P[n][m]) / sinT;
  }

  const declinationRad = Math.atan2(by, bx);
  return Math.round(declinationRad * RAD_TO_DEG * 10) / 10;
}

/**
 * Computes exact initial great-circle bearing from (lat, lng) to the Holy Kaaba in Makkah.
 * Uses True Geographic North.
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
  const magneticDeclinationDeg = estimateMagneticDeclination(lat, lng);
  const magneticBearingDeg = normalizeDegrees(bearingDeg - magneticDeclinationDeg);

  return {
    bearingDeg,
    bearingRounded,
    cardinal: CARDINALS_16[cardinalIdx],
    cardinalFull: CARDINAL_FULL_16[cardinalIdx],
    distanceKm,
    magneticDeclinationDeg,
    magneticBearingDeg,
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

/**
 * Computes tilt-compensated compass heading (clockwise degrees from Magnetic North, [0, 360))
 * from W3C DeviceOrientationEvent intrinsic Z-X'-Y'' angles (alpha, beta, gamma).
 * Remains accurate whether the phone is laid flat (beta ~ 0°) or held naturally tilted/upright (beta 30°–110°).
 */
export function computeTiltCompensatedHeading(
  alphaDeg: number,
  betaDeg: number | null,
  gammaDeg: number | null,
  screenAngleDeg = 0
): number {
  const alpha = alphaDeg * DEG_TO_RAD;
  const beta = (betaDeg ?? 0) * DEG_TO_RAD;
  const gamma = (gammaDeg ?? 0) * DEG_TO_RAD;

  const cA = Math.cos(alpha);
  const sA = Math.sin(alpha);
  const cB = Math.cos(beta);
  const sB = Math.sin(beta);
  const cG = Math.cos(gamma);
  const sG = Math.sin(gamma);

  // Device +Y (top of screen) in World ENU (East, North)
  const topE = -sA * cB;
  const topN = cA * cB;

  // Device -Z (back of phone / camera forward) in World ENU (East, North)
  const backE = -cA * sG - sA * sB * cG;
  const backN = -sA * sG + cA * sB * cG;

  // Smoothly blend +Y when flat (beta ~ 0°) and -Z when held upright (beta ~ 90°),
  // avoiding gimbal singularity and 180° flip past vertical.
  const flatWeight = Math.max(0, cB);
  const uprightWeight = Math.max(0, sB);

  let east = flatWeight * topE + uprightWeight * backE;
  let north = flatWeight * topN + uprightWeight * backN;

  // Fallback if phone is tilted upside-down (beta < 0)
  if (east * east + north * north < 1e-6) {
    east = topE;
    north = topN;
  }

  const headingRad = Math.atan2(east, north);
  return normalizeDegrees(headingRad * RAD_TO_DEG + screenAngleDeg);
}

/**
 * Computes tilt-compensated compass heading (clockwise degrees from Magnetic North, [0, 360))
 * from W3C AbsoluteOrientationSensor unit quaternion [qx, qy, qz, qw] (device -> ENU world frame).
 */
export function computeQuaternionHeading(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  screenAngleDeg = 0
): number {
  // Column 2 (+Y device top) in ENU world coordinates:
  const topE = 2 * (qx * qy - qw * qz);
  const topN = 1 - 2 * (qx * qx + qz * qz);
  const topU = 2 * (qy * qz + qw * qx);

  // Negated Column 3 (-Z camera forward) in ENU world coordinates:
  const backE = -2 * (qx * qz + qw * qy);
  const backN = -2 * (qy * qz - qw * qx);
  const screenU = 1 - 2 * (qx * qx + qy * qy);

  // When flat: screenU ~ +1, topU ~ 0 -> use +Y (top of phone)
  // When upright: screenU ~ 0, topU ~ +1 -> use -Z (back of phone)
  const flatWeight = Math.max(0, screenU);
  const uprightWeight = Math.max(0, topU);

  let east = flatWeight * topE + uprightWeight * backE;
  let north = flatWeight * topN + uprightWeight * backN;

  if (east * east + north * north < 1e-6) {
    east = topE;
    north = topN;
  }

  const headingRad = Math.atan2(east, north);
  return normalizeDegrees(headingRad * RAD_TO_DEG + screenAngleDeg);
}

export const WORLD_QIBLA_PRESETS: Array<{
  area: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
}> = [
  { area: 'Charminar', city: 'Hyderabad', country: 'India', lat: 17.3616, lng: 78.4747 },
  { area: 'Bandra', city: 'Mumbai', country: 'India', lat: 19.0596, lng: 72.8295 },
  { area: 'Jama Masjid', city: 'New Delhi', country: 'India', lat: 28.6507, lng: 77.2334 },
  { area: 'Shivajinagar', city: 'Bengaluru', country: 'India', lat: 12.9857, lng: 77.6057 },
  { area: 'Downtown', city: 'Dubai', country: 'UAE', lat: 25.2048, lng: 55.2708 },
  { area: 'Olaya', city: 'Riyadh', country: 'Saudi Arabia', lat: 24.7136, lng: 46.6753 },
  { area: 'Central', city: 'London', country: 'UK', lat: 51.5074, lng: -0.1278 },
  { area: 'Manhattan', city: 'New York', country: 'USA', lat: 40.7128, lng: -74.006 },
  { area: 'Central', city: 'Jakarta', country: 'Indonesia', lat: -6.2088, lng: 106.8456 },
  { area: 'CBD', city: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093 },
];

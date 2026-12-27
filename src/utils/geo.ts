import { RouteWaypoint, UserLocationState } from '../types/masjid';

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateBearing(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const lambda1 = toRad(lng1);
  const lambda2 = toRad(lng2);

  const y = Math.sin(lambda2 - lambda1) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda2 - lambda1);

  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

export function angularDifference(bearingA: number, bearingB: number): number {
  const diff = Math.abs(bearingA - bearingB) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function isTargetAhead(
  userLat: number,
  userLng: number,
  headingDeg: number,
  targetLat: number,
  targetLng: number,
  maxConeHalfAngleDeg = 80
): boolean {
  const dist = haversineDistanceKm(userLat, userLng, targetLat, targetLng);
  if (dist < 0.25) return true;
  const bearingToTarget = calculateBearing(userLat, userLng, targetLat, targetLng);
  return angularDifference(headingDeg, bearingToTarget) <= maxConeHalfAngleDeg;
}

export function isTargetBehind(
  userLat: number,
  userLng: number,
  headingDeg: number,
  targetLat: number,
  targetLng: number
): boolean {
  const dist = haversineDistanceKm(userLat, userLng, targetLat, targetLng);
  if (dist < 0.15) return false;
  const bearingToTarget = calculateBearing(userLat, userLng, targetLat, targetLng);
  return angularDifference(headingDeg, bearingToTarget) > 105;
}

export function getRoutePositionAtProgress(
  waypoints: RouteWaypoint[],
  progress: number
): UserLocationState {
  const clamped = Math.max(0, Math.min(1, progress));
  const cumulative: number[] = [0];

  for (let i = 1; i < waypoints.length; i++) {
    const prev = waypoints[i - 1];
    const curr = waypoints[i];
    const segKm = haversineDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng);
    cumulative.push(cumulative[i - 1] + segKm);
  }

  const totalRouteKm = cumulative[cumulative.length - 1] || 1;
  const targetKm = clamped * totalRouteKm;

  let segIndex = 0;
  for (let i = 0; i < cumulative.length - 1; i++) {
    if (targetKm >= cumulative[i] && targetKm <= cumulative[i + 1]) {
      segIndex = i;
      break;
    }
    if (i === cumulative.length - 2) {
      segIndex = i;
    }
  }

  const startWp = waypoints[segIndex];
  const endWp = waypoints[segIndex + 1] ?? startWp;
  const segStartKm = cumulative[segIndex];
  const segLenKm = (cumulative[segIndex + 1] ?? segStartKm) - segStartKm;
  const localT = segLenKm > 0 ? (targetKm - segStartKm) / segLenKm : 0;

  const lat = startWp.lat + (endWp.lat - startWp.lat) * localT;
  const lng = startWp.lng + (endWp.lng - startWp.lng) * localT;
  const headingDeg = calculateBearing(startWp.lat, startWp.lng, endWp.lat, endWp.lng);
  const activeWp = localT > 0.55 ? endWp : startWp;

  return {
    lat,
    lng,
    headingDeg,
    speedKmh: activeWp.isHighwayStretch ? 58 : 26,
    locality: activeWp.locality,
    city: 'Hyderabad',
    roadLabel: activeWp.roadLabel,
    isHighwayStretch: activeWp.isHighwayStretch,
    distanceFromStartKm: targetKm,
    totalRouteKm,
    source: 'simulated',
  };
}

export function formatDistanceKm(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

import { MasjidRecord, PrayerName } from '../types/masjid';
import { formatDistanceKm, haversineDistanceKm } from './geo';

export type NearbyRadiusKm = 2 | 5 | 10;

export const NEARBY_RADIUS_OPTIONS: Array<{ value: NearbyRadiusKm; label: string }> = [
  { value: 2, label: '2 KM' },
  { value: 5, label: '5 KM (Default)' },
  { value: 10, label: '10 KM' },
];

export interface RawOsmMasjid {
  id: string;
  osmType?: 'node' | 'way' | 'relation';
  osmId?: number;
  name: string;
  lat: number;
  lng: number;
  address: string;
  area?: string;
  city?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  denomination?: string;
  facilities?: string[];
}

export interface ActualPrayerTimings {
  Fajr?: string;
  Dhuhr?: string;
  Asr?: string;
  Maghrib?: string;
  Isha?: string;
}

export interface NearbyMasjidItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceKm: number;
  distanceLabel: string;
  address: string;
  hasActualTimings: boolean;
  actualTimings: ActualPrayerTimings | null;
  mergedWithPrayerMarker: boolean;
  source: 'database' | 'osm' | 'merged';
  matchedRecord?: MasjidRecord;
  phone?: string;
  website?: string;
  openingHours?: string;
  denomination?: string;
  facilities?: string[];
}

const DUPLICATE_MERGE_RADIUS_METERS = 50;
const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes to respect public Overpass rate limits

const PUBLIC_OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const clientOsmCache = new Map<string, { expiresAt: number; items: RawOsmMasjid[] }>();
const inflightOsmRequests = new Map<string, Promise<{ items: RawOsmMasjid[]; ok: boolean }>>();

/**
 * Exact Google Maps external directions URL format required by specification.
 */
export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat.toFixed(6)},${lng.toFixed(6)}`
  )}`;
}

/**
 * Extract ONLY actual verified prayer timings from an existing prayer-time Masjid record.
 * Never returns calculated, estimated, or fake timings.
 */
export function extractActualPrayerTimings(record?: MasjidRecord | null): ActualPrayerTimings | null {
  if (!record || record.source === 'osm' || !record.timings) {
    return null;
  }

  const pickTime = (prayer: PrayerName): string | undefined => {
    const slot = record.timings[prayer];
    if (!slot) return undefined;
    const val = (slot.jamaat || slot.azaan || '').trim();
    return val || undefined;
  };

  const timings: ActualPrayerTimings = {};
  const fajr = pickTime('Fajr');
  const dhuhr = pickTime('Zohar');
  const asr = pickTime('Asr');
  const maghrib = pickTime('Maghrib');
  const isha = pickTime('Isha');

  if (fajr) timings.Fajr = fajr;
  if (dhuhr) timings.Dhuhr = dhuhr;
  if (asr) timings.Asr = asr;
  if (maghrib) timings.Maghrib = maghrib;
  if (isha) timings.Isha = isha;

  return Object.keys(timings).length > 0 ? timings : null;
}

function buildOsmAddress(tags: Record<string, string>): string {
  if (tags['addr:full']) return tags['addr:full'].trim();
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
    tags['addr:postcode'],
  ]
    .map((p) => (p ? p.trim() : ''))
    .filter(Boolean);
  return parts.join(', ');
}

function parseOverpassElements(
  elements: Array<{
    type?: 'node' | 'way' | 'relation';
    id: number;
    lat?: number;
    lon?: number;
    center?: { lat: number; lon: number };
    tags?: Record<string, string>;
  }>
): RawOsmMasjid[] {
  const seen = new Set<string>();
  const items: RawOsmMasjid[] = [];

  for (const el of elements) {
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }

    const typePrefix = el.type || 'node';
    const uid = `osm-${typePrefix}-${el.id}`;
    if (seen.has(uid)) continue;
    seen.add(uid);

    const tags = el.tags ?? {};
    const rawName =
      tags['name'] ||
      tags['name:en'] ||
      tags['name:ur'] ||
      tags['name:ar'] ||
      tags['official_name'] ||
      '';
    const name = rawName.trim() || 'Local Masjid';
    const address = buildOsmAddress(tags);
    const facilities: string[] = [];
    if (tags['wheelchair'] === 'yes') facilities.push('Wheelchair Access');
    if (tags['toilets'] === 'yes') facilities.push('Wudu & Washroom');

    items.push({
      id: uid,
      osmType: el.type,
      osmId: el.id,
      name,
      lat,
      lng,
      address,
      area: tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:street'] || '',
      city: tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || '',
      phone: tags['phone'] || tags['contact:phone'] || '',
      website: tags['website'] || tags['contact:website'] || '',
      openingHours: tags['opening_hours'] || '',
      denomination: tags['denomination'] || '',
      facilities,
    });
  }

  return items;
}

async function fetchDirectFromPublicOverpass(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<{ items: RawOsmMasjid[]; ok: boolean }> {
  const latStr = lat.toFixed(5);
  const lngStr = lng.toFixed(5);
  const nameFallbackClause =
    radiusMeters <= 5600
      ? `nwr["name"~"(^|[^a-z])(masjid|mosque|eidgah|idgah|musalla)($|[^a-z])",i][!"highway"][!"shop"][!"route"][!"public_transport"][!"railway"][!"natural"][!"waterway"][!"amenity"~"^(restaurant|cafe|fast_food|bank|atm|pharmacy|hospital|school|bus_station|parking|fuel)$"](around:${radiusMeters},${latStr},${lngStr});`
      : '';
  const query = `[out:json][timeout:15];(nwr["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${radiusMeters},${latStr},${lngStr});nwr["building"="mosque"](around:${radiusMeters},${latStr},${lngStr});nwr["amenity"="mosque"](around:${radiusMeters},${latStr},${lngStr});nwr["amenity"="place_of_worship"]["name"~"masjid|mosque|jamia|jama|eidgah|idgah|musalla",i](around:${radiusMeters},${latStr},${lngStr});${nameFallbackClause});out center;`;

  for (const endpoint of PUBLIC_OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        elements?: Array<{
          type?: 'node' | 'way' | 'relation';
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      return {
        items: parseOverpassElements(json.elements ?? []),
        ok: true,
      };
    } catch {
      window.clearTimeout(timer);
      // Try next public Overpass mirror
    }
  }

  return { items: [], ok: false };
}

/**
 * Fetch nearby Masjids from Overpass API (via server failover proxy + direct public mirror fallback).
 * Cached by rounded location + radius to avoid unnecessary repeated requests.
 */
export async function fetchNearbyOsmMasjids(
  lat: number,
  lng: number,
  radiusKm: NearbyRadiusKm,
  options?: { forceRefresh?: boolean }
): Promise<{ items: RawOsmMasjid[]; ok: boolean }> {
  const gridLat = Math.round(lat * 200) / 200; // ~550m grid bucket
  const gridLng = Math.round(lng * 200) / 200;
  const cacheKey = `${gridLat.toFixed(3)},${gridLng.toFixed(3)},${radiusKm}`;

  if (!options?.forceRefresh) {
    const cached = clientOsmCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { items: cached.items, ok: true };
    }
    const pending = inflightOsmRequests.get(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const task = (async (): Promise<{ items: RawOsmMasjid[]; ok: boolean }> => {
    try {
      const res = await fetch(
        `/api/masjids/nearby-osm?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&radiusKm=${radiusKm}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          masjids?: RawOsmMasjid[];
        };
        if (data.ok && Array.isArray(data.masjids)) {
          clientOsmCache.set(cacheKey, {
            expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
            items: data.masjids,
          });
          return { items: data.masjids, ok: true };
        }
      }
    } catch {
      // Fall through to direct public Overpass fallback
    }

    const fallback = await fetchDirectFromPublicOverpass(lat, lng, radiusKm * 1000);
    if (fallback.ok) {
      clientOsmCache.set(cacheKey, {
        expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        items: fallback.items,
      });
    }
    return fallback;
  })();

  inflightOsmRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightOsmRequests.delete(cacheKey);
  }
}

/**
 * Combine existing prayer-time Masjids and Overpass OSM Masjids using local Haversine distance.
 * Enforces the 50-metre duplicate merge rule:
 * - Within 50m of an existing prayer-time marker -> merged into ONE entry preserving prayer timings, name & address.
 * - Beyond 50m -> shown as a separate Masjid marker with mosque icon (no fake timings).
 * Sorted strictly by nearest distance first.
 */
export function mergeNearbyMasjids(
  originLat: number,
  originLng: number,
  radiusKm: number,
  existingRecords: MasjidRecord[],
  osmMasjids: RawOsmMasjid[]
): NearbyMasjidItem[] {
  // 1. Start with existing non-OSM (database/prayer-time) Masjids inside the selected radius
  const dbMasjidsWithinRadius: NearbyMasjidItem[] = existingRecords
    .filter((r) => r.source !== 'osm')
    .map((r) => {
      const distKm = haversineDistanceKm(originLat, originLng, r.lat, r.lng);
      const actualTimings = extractActualPrayerTimings(r);
      const cleanAddress = (r.address || [r.area, r.city].filter(Boolean).join(', ')).trim();
      return {
        id: r.id,
        name: r.name.trim() || 'Local Masjid',
        lat: r.lat,
        lng: r.lng,
        distanceKm: distKm,
        distanceLabel: formatDistanceKm(distKm),
        address: cleanAddress,
        hasActualTimings: Boolean(actualTimings),
        actualTimings,
        mergedWithPrayerMarker: false,
        source: 'database' as const,
        matchedRecord: r,
        phone: r.contactPhone || undefined,
        facilities: r.facilities?.length ? r.facilities : undefined,
      };
    })
    .filter((item) => item.distanceKm <= radiusKm);

  // 2. Process every Overpass Masjid: merge if <= 50m of an existing prayer-time marker, else add separately
  const standaloneOsmItems: NearbyMasjidItem[] = [];

  for (const osm of osmMasjids) {
    const distFromOriginKm = haversineDistanceKm(originLat, originLng, osm.lat, osm.lng);
    if (distFromOriginKm > radiusKm) continue;

    // Check distance against all existing prayer-time markers (50m threshold)
    let closestExisting: NearbyMasjidItem | null = null;
    let closestMeters = Infinity;

    for (const existing of dbMasjidsWithinRadius) {
      const meters = haversineDistanceKm(existing.lat, existing.lng, osm.lat, osm.lng) * 1000;
      if (meters <= DUPLICATE_MERGE_RADIUS_METERS && meters < closestMeters) {
        closestMeters = meters;
        closestExisting = existing;
      }
    }

    if (closestExisting) {
      // Merge into the single existing marker: preserve prayer timings, Masjid name, and enrich address if missing
      closestExisting.mergedWithPrayerMarker = true;
      closestExisting.source = 'merged';
      if (!closestExisting.address && osm.address) {
        closestExisting.address = osm.address;
      }
      if ((!closestExisting.name || closestExisting.name === 'Local Masjid') && osm.name !== 'Local Masjid') {
        closestExisting.name = osm.name;
      }
      if (!closestExisting.phone && osm.phone) {
        closestExisting.phone = osm.phone;
      }
      if (!closestExisting.website && osm.website) {
        closestExisting.website = osm.website;
      }
      continue;
    }

    // Also avoid exact duplicate OSM node+way pairs at the same coordinates (< 20m & identical name)
    const duplicateOsm = standaloneOsmItems.find((other) => {
      const meters = haversineDistanceKm(other.lat, other.lng, osm.lat, osm.lng) * 1000;
      if (meters > 20) return false;
      const a = other.name.toLowerCase().trim();
      const b = osm.name.toLowerCase().trim();
      return a === b || a === 'local masjid' || b === 'local masjid';
    });

    if (duplicateOsm) {
      if (duplicateOsm.name === 'Local Masjid' && osm.name !== 'Local Masjid') {
        duplicateOsm.name = osm.name;
      }
      if (!duplicateOsm.address && osm.address) {
        duplicateOsm.address = osm.address;
      }
      continue;
    }

    standaloneOsmItems.push({
      id: osm.id,
      name: osm.name.trim() || 'Local Masjid',
      lat: osm.lat,
      lng: osm.lng,
      distanceKm: distFromOriginKm,
      distanceLabel: formatDistanceKm(distFromOriginKm),
      address: osm.address.trim(),
      hasActualTimings: false,
      actualTimings: null,
      mergedWithPrayerMarker: false,
      source: 'osm',
      phone: osm.phone || undefined,
      website: osm.website || undefined,
      openingHours: osm.openingHours || undefined,
      denomination: osm.denomination || undefined,
      facilities: osm.facilities?.length ? osm.facilities : undefined,
    });
  }

  return [...dbMasjidsWithinRadius, ...standaloneOsmItems].sort(
    (a, b) => a.distanceKm - b.distanceKm
  );
}

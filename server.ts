import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  announcements,
  masjidAdmins,
  masjidLocations,
  masjidReports,
  masjids,
  prayerTimingHistory,
  prayerTimings,
  userFavourites,
  userLocationPreferences,
  users,
} from './src/db/schema.ts';
import {
  addMasjidMemberAtomic,
  cleanupExpiredRecords,
  getAdminOverviewData,
  getAllMasjidsWithDetails,
  getUserFullState,
  getUserManagedMasjidIds,
  searchMasjidsInDb,
} from './src/db/queries.ts';
import { formatUserCode, getClientIp, type MasjidMemberRole } from './src/lib/security.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createAuthAndRegistrationRouter } from './src/routes/authAndRegistrationRoutes.ts';
import { createMasjidAdminRouter } from './src/routes/masjidAdminRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_PRAYERS = new Set(['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha']);

function isValidCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function sanitizeImageUrl(raw: unknown): string {
  const str = String(raw ?? '').trim().slice(0, 300);
  if (!str) return '';
  if (str.startsWith('/') || str.startsWith('https://') || str.startsWith('http://')) {
    return str;
  }
  return '';
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Simple in-memory cache for OpenStreetMap Overpass area discovery (15 min TTL)
interface OsmMasjidItem {
  id: string;
  osmType?: 'node' | 'way' | 'relation';
  osmId?: number;
  source: 'osm';
  name: string;
  area: string;
  city: string;
  pincode: string;
  address: string;
  landmark?: string;
  contactPhone: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  denomination?: string;
  imageUrl: string;
  isHighwayMasjid: boolean;
  isVerified: boolean;
  approvalStatus: 'approved';
  facilities: string[];
  timezone: string;
  jumuahKhutbah: string;
  jumuahJamaat: string;
  ramadanSehri: string;
  ramadanIftar: string;
  lat: number;
  lng: number;
  roadName: string;
  timings: Record<string, { azaan: string | null; jamaat: string | null; isVerified: boolean }>;
  announcements: [];
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
];

const osmCache = new Map<string, { expiresAt: number; items: OsmMasjidItem[] }>();
const osmInflight = new Map<string, Promise<{ items: OsmMasjidItem[]; ok: boolean }>>();

async function fetchOsmMasjidsDetailed(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<{ items: OsmMasjidItem[]; ok: boolean }> {
  // Cap Overpass radius at 12km for snappy live queries (PostgreSQL covers up to 50km highway corridors)
  const clampedRadius = Math.min(Math.max(Math.round(radiusMeters), 500), 12000);
  // Use ~550m grid bucket + 600m radius cushion so no Masjid near the edge of the cell is ever clipped
  const gridLat = Math.round(lat * 200) / 200;
  const gridLng = Math.round(lng * 200) / 200;
  const bucketRadius =
    clampedRadius <= 2000
      ? 2600
      : clampedRadius <= 5000
      ? 5600
      : 10600;
  const cacheKey = `${gridLat.toFixed(3)},${gridLng.toFixed(3)},${bucketRadius}`;

  const cached = osmCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { items: cached.items, ok: true };
  }

  const inflight = osmInflight.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const latStr = gridLat.toFixed(5);
  const lngStr = gridLng.toFixed(5);
  // Include all standard & Indian OSM mosque tagging patterns (no 250 cap so nearby 0.5km Masjids are never truncated!)
  const nameFallbackClause =
    bucketRadius <= 5600
      ? `nwr["name"~"(^|[^a-z])(masjid|mosque|eidgah|idgah|musalla)($|[^a-z])",i][!"highway"][!"shop"][!"route"][!"public_transport"][!"railway"][!"natural"][!"waterway"][!"amenity"~"^(restaurant|cafe|fast_food|bank|atm|pharmacy|hospital|school|bus_station|parking|fuel)$"](around:${bucketRadius},${latStr},${lngStr});`
      : '';
  const query = `[out:json][timeout:15];(nwr["amenity"="place_of_worship"]["religion"~"^(muslim|islam)$",i](around:${bucketRadius},${latStr},${lngStr});nwr["building"="mosque"](around:${bucketRadius},${latStr},${lngStr});nwr["amenity"="mosque"](around:${bucketRadius},${latStr},${lngStr});nwr["amenity"="place_of_worship"]["name"~"masjid|mosque|jamia|jama|eidgah|idgah|musalla",i](around:${bucketRadius},${latStr},${lngStr});${nameFallbackClause});out center;`;

  const requestPromise = (async (): Promise<{ items: OsmMasjidItem[]; ok: boolean }> => {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'AinulConnectMasjidFinder/1.0 (+https://ainulconnect.app)',
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(9000),
        });

        if (!response.ok) continue;
        const data = (await response.json()) as {
          elements?: Array<{
            type?: 'node' | 'way' | 'relation';
            id: number;
            lat?: number;
            lon?: number;
            center?: { lat: number; lon: number };
            tags?: Record<string, string>;
          }>;
        };

        const seen = new Set<string>();
        const items: OsmMasjidItem[] = [];
        for (const el of data.elements ?? []) {
          const mLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
          const mLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
          if (typeof mLat !== 'number' || typeof mLng !== 'number') continue;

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
          const area =
            tags['addr:suburb'] ||
            tags['addr:neighbourhood'] ||
            tags['addr:street'] ||
            '';
          const city = tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || '';
          const pincode = tags['addr:postcode'] || '';
          const addressParts = [
            tags['addr:housenumber'],
            tags['addr:street'],
            tags['addr:suburb'] || tags['addr:neighbourhood'],
            city,
            pincode,
          ]
            .map((p) => (p ? p.trim() : ''))
            .filter(Boolean);
          const cleanAddress = (tags['addr:full'] || addressParts.join(', ')).trim();
          const phone = tags['phone'] || tags['contact:phone'] || '';
          const website = tags['website'] || tags['contact:website'] || '';
          const openingHours = tags['opening_hours'] || '';
          const denomination = tags['denomination'] || '';

          items.push({
            id: uid,
            osmType: el.type,
            osmId: el.id,
            source: 'osm',
            name,
            area: area || 'Nearby Area',
            city,
            pincode,
            address: cleanAddress,
            landmark: tags['addr:street'] || 'Mapped via OpenStreetMap',
            contactPhone: phone,
            phone,
            website,
            openingHours,
            denomination,
            imageUrl: '',
            isHighwayMasjid: false,
            isVerified: false,
            approvalStatus: 'approved',
            facilities: [
              ...(tags['wheelchair'] === 'yes' ? ['Wheelchair Access'] : []),
              ...(tags['toilets'] === 'yes' ? ['Wudu & Washroom'] : []),
            ],
            timezone: 'Asia/Kolkata',
            jumuahKhutbah: '',
            jumuahJamaat: '',
            ramadanSehri: '',
            ramadanIftar: '',
            lat: mLat,
            lng: mLng,
            roadName: tags['addr:street'] || area || '',
            timings: {
              Fajr: { azaan: null, jamaat: null, isVerified: false },
              Zohar: { azaan: null, jamaat: null, isVerified: false },
              Asr: { azaan: null, jamaat: null, isVerified: false },
              Maghrib: { azaan: null, jamaat: null, isVerified: false },
              Isha: { azaan: null, jamaat: null, isVerified: false },
            },
            announcements: [],
          });
        }

        osmCache.set(cacheKey, {
          expiresAt: Date.now() + 15 * 60 * 1000,
          items,
        });
        return { items, ok: true };
      } catch {
        // Automatically fail over to the next public Overpass endpoint
      }
    }
    return { items: [], ok: false };
  })();

  osmInflight.set(cacheKey, requestPromise);
  try {
    return await requestPromise;
  } finally {
    osmInflight.delete(cacheKey);
  }
}

async function fetchOsmMasjids(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<OsmMasjidItem[]> {
  const result = await fetchOsmMasjidsDetailed(lat, lng, radiusMeters);
  return result.items;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Mount new Auth, User/Masjid Registration, Iftar, Alarms, and Role-Based Masjid Admin routers
  app.use(createAuthAndRegistrationRouter());
  app.use(createMasjidAdminRouter());

  // =========================================================================
  // PUBLIC AREA-WIDE DISCOVERY & GEOCODING APIs
  // =========================================================================

  app.get('/api/masjids/nearby-osm', async (req, res) => {
    try {
      const lat = Number(req.query['lat']);
      const lng = Number(req.query['lng']);
      const radiusKm = Number(req.query['radiusKm'] ?? 5);

      if (!isValidCoord(lat, lng)) {
        res.status(400).json({ ok: false, error: 'Valid lat and lng query parameters are required.' });
        return;
      }

      const safeRadius = Number.isFinite(radiusKm) ? Math.min(Math.max(radiusKm, 0.5), 12) : 5;
      const result = await fetchOsmMasjidsDetailed(lat, lng, safeRadius * 1000);

      if (!result.ok) {
        res.status(502).json({
          ok: false,
          masjids: [],
          error: 'Unable to load nearby Masjids right now. Please try again.',
        });
        return;
      }

      const withinRadius = result.items.filter(
        (m) => haversineKm(lat, lng, m.lat, m.lng) <= safeRadius
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        masjids: withinRadius,
        meta: {
          count: withinRadius.length,
          radiusKm: safeRadius,
        },
      });
    } catch (error) {
      console.error('Nearby OSM API failed:', error);
      res.status(502).json({
        ok: false,
        masjids: [],
        error: 'Unable to load nearby Masjids right now. Please try again.',
      });
    }
  });

  app.get('/api/masjids/discover', async (req, res) => {
    try {
      const lat = Number(req.query['lat']);
      const lng = Number(req.query['lng']);
      const radiusKm = Number(req.query['radiusKm'] ?? 5);
      const includeOsm = req.query['includeOsm'] !== '0';

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
        return;
      }

      const safeRadius = Number.isFinite(radiusKm) ? Math.min(Math.max(radiusKm, 0.5), 50) : 5;

      const [dbMasjids, osmResult] = await Promise.all([
        getAllMasjidsWithDetails(false),
        includeOsm
          ? fetchOsmMasjidsDetailed(lat, lng, safeRadius * 1000)
          : Promise.resolve({ items: [] as OsmMasjidItem[], ok: true }),
      ]);

      // Filter DB masjids within requested radius (no 3-5 cap: returns ALL masjids in the area!)
      const dbWithinRadius = dbMasjids.filter(
        (m) => haversineKm(lat, lng, m.lat, m.lng) <= safeRadius
      );

      // Deduplicate OSM masjids within 50m of any verified DB masjid (preserving DB address or enriching if missing)
      const uniqueOsm = osmResult.items.filter((om) => {
        if (haversineKm(lat, lng, om.lat, om.lng) > safeRadius) return false;
        const nearbyDb = dbWithinRadius.find(
          (dm) => haversineKm(dm.lat, dm.lng, om.lat, om.lng) <= 0.05
        );
        if (nearbyDb) {
          if (!nearbyDb.address && om.address) {
            nearbyDb.address = om.address;
          }
          return false;
        }
        return true;
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        masjids: [...dbWithinRadius, ...uniqueOsm],
        meta: {
          databaseCount: dbWithinRadius.length,
          liveOsmCount: uniqueOsm.length,
          totalCount: dbWithinRadius.length + uniqueOsm.length,
          radiusKm: safeRadius,
          osmStatus: osmResult.ok ? 'ok' : 'error',
        },
      });
    } catch (error) {
      console.error('Discover API failed:', error);
      res.status(500).json({ error: 'Failed to discover masjids for this area.' });
    }
  });

  app.get('/api/masjids/search', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const q = String(req.query['q'] ?? '').trim();
      const userLat = Number(req.query['lat']);
      const userLng = Number(req.query['lng']);
      const userCity = String(req.query['city'] ?? '').trim().toLowerCase();
      const hasUserCoords = isValidCoord(userLat, userLng);

      if (!q || q.length < 2) {
        const all = await getAllMasjidsWithDetails(false);
        const sorted = hasUserCoords
          ? [...all]
              .sort((a, b) => haversineKm(userLat, userLng, a.lat, a.lng) - haversineKm(userLat, userLng, b.lat, b.lng))
              .slice(0, 40)
          : all.slice(0, 40);
        res.json({ masjids: sorted, places: [], scope: hasUserCoords ? 'local' : 'all' });
        return;
      }

      const qLower = q.toLowerCase();
      const EXTERNAL_CITIES = [
        'delhi', 'new delhi', 'mumbai', 'bombay', 'bengaluru', 'bangalore', 'chennai', 'madras',
        'kolkata', 'calcutta', 'pune', 'lucknow', 'ahmedabad', 'jaipur', 'hyderabad', 'secunderabad',
        'surat', 'patna', 'bhopal', 'indore', 'nagpur', 'kochi', 'cochin', 'srinagar', 'agra',
        'kanpur', 'varanasi', 'ajmer', 'aurangabad', 'vijayawada', 'visakhapatnam', 'vizag',
        'warangal', 'coimbatore', 'madurai', 'noida', 'gurgaon', 'gurugram', 'faridabad',
        'ghaziabad', 'chandigarh', 'dehradun', 'guwahati', 'ranchi', 'raipur', 'mysuru', 'mysore',
        'mangalore', 'nashik', 'thane', 'vadodara', 'rajkot', 'jodhpur', 'udaipur', 'amritsar',
        'ludhiana', 'meerut', 'aligarh', 'moradabad', 'bareilly', 'allahabad', 'prayagraj',
        'bhubaneswar', 'thiruvananthapuram', 'kozhikode', 'calicut', 'malappuram', 'kurnool',
        'kadapa', 'nellore', 'guntur', 'nizamabad', 'karimnagar', 'khammam', 'gulbarga',
        'kalaburagi', 'bidar', 'hubli', 'belgaum', 'belagavi', 'solapur', 'kolhapur', 'akola',
        'amravati', 'malegaon', 'bhiwandi', 'mecca', 'makkah', 'madinah', 'medina', 'dubai',
      ];
      const mentionedCity = EXTERNAL_CITIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(qLower));
      const hasPincode = /\b\d{6}\b/.test(qLower);
      const isExplicitExternal = Boolean(
        hasPincode ||
          (mentionedCity && (!userCity || !userCity.includes(mentionedCity) && !mentionedCity.includes(userCity)))
      );

      // Search DB directly + multi-word token fallback (e.g. "jama masjid delhi")
      let dbMatches = await searchMasjidsInDb(q);
      const tokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
      if (dbMatches.length === 0 && tokens.length > 1) {
        const allDb = await getAllMasjidsWithDetails(false);
        dbMatches = allDb.filter((m) => {
          const hay = `${m.name} ${m.area} ${m.city} ${m.address} ${m.pincode}`.toLowerCase();
          return tokens.every((tok) => hay.includes(tok));
        });
      }

      // When searching near the user's location (no explicit external city), also search live local OSM masjids
      let combinedMasjids: Array<(typeof dbMatches)[number] | OsmMasjidItem> = [...dbMatches];
      if (hasUserCoords && !isExplicitExternal) {
        const localOsm = await fetchOsmMasjids(userLat, userLng, 8000);
        const osmMatches = localOsm.filter((m) => {
          const hay = `${m.name} ${m.area} ${m.city} ${m.address}`.toLowerCase();
          return tokens.every((tok) => hay.includes(tok));
        });
        for (const om of osmMatches) {
          const dup = combinedMasjids.some((dm) => haversineKm(dm.lat, dm.lng, om.lat, om.lng) < 0.095);
          if (!dup) combinedMasjids.push(om);
        }

        // Sort nearest first and keep local area matches (within 40 km or matching user's city)
        combinedMasjids.sort(
          (a, b) => haversineKm(userLat, userLng, a.lat, a.lng) - haversineKm(userLat, userLng, b.lat, b.lng)
        );
        const nearbyOnly = combinedMasjids.filter(
          (m) =>
            haversineKm(userLat, userLng, m.lat, m.lng) <= 40 ||
            (userCity && m.city.toLowerCase().includes(userCity))
        );
        if (nearbyOnly.length > 0) {
          combinedMasjids = nearbyOnly;
        }
      } else if (hasUserCoords) {
        combinedMasjids.sort(
          (a, b) => haversineKm(userLat, userLng, a.lat, a.lng) - haversineKm(userLat, userLng, b.lat, b.lng)
        );
      }

      // Nominatim place search: bounded around user's coordinates by default, all-India when explicit city/pincode entered
      let places: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }> = [];
      try {
        let nomUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=6&addressdetails=1&q=${encodeURIComponent(
          q
        )}`;
        if (hasUserCoords && !isExplicitExternal) {
          const delta = 0.4;
          const viewbox = `${(userLng - delta).toFixed(4)},${(userLat + delta).toFixed(4)},${(
            userLng + delta
          ).toFixed(4)},${(userLat - delta).toFixed(4)}`;
          const localQuery = userCity && !qLower.includes(userCity) ? `${q} ${userCity}` : q;
          nomUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=5&addressdetails=1&viewbox=${viewbox}&bounded=1&q=${encodeURIComponent(
            localQuery
          )}`;
        }
        const nomRes = await fetch(nomUrl, {
          headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
          signal: AbortSignal.timeout(3500),
        });
        if (nomRes.ok) {
          const nomJson = (await nomRes.json()) as Array<{
            display_name: string;
            lat: string;
            lon: string;
            address?: Record<string, string>;
          }>;
          places = nomJson.map((p) => ({
            displayName: p.display_name,
            area:
              p.address?.['amenity'] ||
              p.address?.['suburb'] ||
              p.address?.['neighbourhood'] ||
              p.address?.['town'] ||
              p.address?.['city'] ||
              q,
            city: p.address?.['city'] || p.address?.['state_district'] || p.address?.['state'] || 'India',
            lat: Number(p.lat),
            lng: Number(p.lon),
          }));
        }
      } catch {
        // Nominatim timeout is non-fatal
      }

      res.json({
        masjids: combinedMasjids.slice(0, 30),
        places,
        scope: isExplicitExternal ? 'external' : hasUserCoords ? 'local' : 'all',
      });
    } catch (error) {
      console.error('Search API failed:', error);
      res.status(500).json({ error: 'Failed to search masjids.' });
    }
  });

  app.get('/api/masjids/:id', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawId = String(req.params['id'] ?? '').trim();
      const numericMatch = rawId.match(/^(?:db-)?(\d+)$/);
      const dbId = numericMatch ? Number(numericMatch[1]) : null;
      const all = await getAllMasjidsWithDetails(false);
      const found = dbId
        ? all.find((m) => m.dbId === dbId)
        : all.find((m) => m.slug === rawId || m.masjidCode?.toLowerCase() === rawId.toLowerCase());
      if (!found) {
        res.status(404).json({ error: 'Masjid not found.' });
        return;
      }
      res.json({
        masjid: found,
        updatedToday: Boolean(found.updatedToday),
        updatedTodayLabel: found.updatedTodayLabel || '',
        timingsUpdatedAt: found.timingsUpdatedAt ?? null,
        timingsUpdatedByRole: found.timingsUpdatedByRole || '',
      });
    } catch (error) {
      console.error('Get masjid by id failed:', error);
      res.status(500).json({ error: 'Failed to load Masjid timings.' });
    }
  });

  // Worldwide city/place search for Qibla Direction anywhere on Earth
  app.get('/api/geocode/search', async (req, res) => {
    try {
      const q = String(req.query['q'] ?? '').trim().slice(0, 120);
      if (q.length < 2) {
        res.json({ places: [] });
        return;
      }

      const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&q=${encodeURIComponent(
        q
      )}`;
      const nomRes = await fetch(nomUrl, {
        headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!nomRes.ok) {
        res.json({ places: [] });
        return;
      }

      const nomJson = (await nomRes.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
        address?: Record<string, string>;
      }>;

      const places = nomJson
        .map((p) => ({
          displayName: p.display_name,
          area:
            p.address?.['city'] ||
            p.address?.['town'] ||
            p.address?.['village'] ||
            p.address?.['suburb'] ||
            p.address?.['state'] ||
            q,
          country: p.address?.['country'] || '',
          lat: Number(p.lat),
          lng: Number(p.lon),
        }))
        .filter((p) => isValidCoord(p.lat, p.lng));

      res.json({ places });
    } catch {
      res.json({ places: [] });
    }
  });

  app.get('/api/geocode/reverse', async (req, res) => {
    try {
      const lat = Number(req.query['lat']);
      const lng = Number(req.query['lng']);
      if (!isValidCoord(lat, lng)) {
        res.status(400).json({ error: 'Invalid coordinates.' });
        return;
      }
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat.toFixed(
        5
      )}&lon=${lng.toFixed(5)}&zoom=15&addressdetails=1`;
      const nomRes = await fetch(nomUrl, {
        headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (!nomRes.ok) {
        res.json({ area: 'Current Location', city: 'India', country: '' });
        return;
      }
      const data = (await nomRes.json()) as { address?: Record<string, string> };
      const addr = data.address ?? {};
      const area =
        addr['suburb'] ||
        addr['neighbourhood'] ||
        addr['quarter'] ||
        addr['road'] ||
        addr['town'] ||
        addr['village'] ||
        'Current Area';
      const city =
        addr['city'] || addr['town'] || addr['state_district'] || addr['state'] || '';
      const country = addr['country'] || '';
      res.json({ area, city: city || country || 'India', country });
    } catch {
      res.json({ area: 'Current Area', city: 'India', country: '' });
    }
  });

  // Road-route distance & ETA via OSRM for top upcoming masjids
  app.post('/api/route/eta', async (req, res) => {
    try {
      const { origin, destinations } = req.body as {
        origin?: { lat: number; lng: number };
        destinations?: Array<{ id: string; lat: number; lng: number }>;
      };

      if (
        !origin ||
        !isValidCoord(origin.lat, origin.lng) ||
        !Array.isArray(destinations) ||
        destinations.length === 0
      ) {
        res.status(400).json({ error: 'Invalid origin or destinations.' });
        return;
      }

      const topDest = destinations.slice(0, 12).filter((d) => isValidCoord(d.lat, d.lng));
      if (topDest.length === 0) {
        res.json({ routes: {} });
        return;
      }
      const coordsStr = [
        `${origin.lng.toFixed(5)},${origin.lat.toFixed(5)}`,
        ...topDest.map((d) => `${d.lng.toFixed(5)},${d.lat.toFixed(5)}`),
      ].join(';');

      const destIndices = topDest.map((_, idx) => idx + 1).join(';');
      const osrmUrl = `https://router.project-osrm.org/table/v1/driving/${coordsStr}?sources=0&destinations=${destIndices}&annotations=distance,duration`;

      const osrmRes = await fetch(osrmUrl, {
        headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
        signal: AbortSignal.timeout(3000),
      });

      if (!osrmRes.ok) {
        res.json({ routes: {} });
        return;
      }

      const json = (await osrmRes.json()) as {
        distances?: number[][];
        durations?: number[][];
      };

      const routes: Record<string, { roadDistanceKm: number; driveDurationMin: number }> = {};
      const distRow = json.distances?.[0] ?? [];
      const durRow = json.durations?.[0] ?? [];
      topDest.forEach((d, idx) => {
        const meters = distRow[idx];
        const secs = durRow[idx];
        if (typeof meters === 'number' && typeof secs === 'number') {
          routes[d.id] = {
            roadDistanceKm: Number((meters / 1000).toFixed(2)),
            driveDurationMin: Math.max(1, Math.round(secs / 60)),
          };
        }
      });

      res.json({ routes });
    } catch {
      res.json({ routes: {} });
    }
  });

  // Curated verified major Indian highway corridor masjids (NH44 Hyd-Blr, NH65 Hyd-Vja/Pune, etc.)
  const HIGHWAY_CORRIDOR_MASJIDS: OsmMasjidItem[] = [
    {
      id: 'hwy-nh44-shamshabad',
      source: 'osm',
      name: 'Jama Masjid Shamshabad (NH44)',
      area: 'Shamshabad',
      city: 'Hyderabad',
      pincode: '501218',
      address: 'NH44 Bangalore Highway, Shamshabad, Telangana',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access', 'Drinking Water'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 17.2587,
      lng: 78.3961,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:15', jamaat: '05:45', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:15', isVerified: true },
        Asr: { azaan: '16:15', jamaat: '16:45', isVerified: true },
        Maghrib: { azaan: '18:10', jamaat: '18:15', isVerified: true },
        Isha: { azaan: '19:45', jamaat: '20:15', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-shadnagar',
      source: 'osm',
      name: 'Masjid-e-Noor Shadnagar Highway',
      area: 'Shadnagar',
      city: 'Mahabubnagar',
      pincode: '509216',
      address: 'NH44 Bypass Road, Shadnagar, Telangana',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 17.0685,
      lng: 78.2044,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:20', jamaat: '05:50', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:15', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:45', isVerified: true },
        Maghrib: { azaan: '18:12', jamaat: '18:17', isVerified: true },
        Isha: { azaan: '19:45', jamaat: '20:15', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-jadcherla',
      source: 'osm',
      name: 'Jama Masjid Jadcherla (NH44)',
      area: 'Jadcherla',
      city: 'Mahabubnagar',
      pincode: '509301',
      address: 'NH44 Highway Junction, Jadcherla, Telangana',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Washroom', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 16.7623,
      lng: 78.1407,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:20', jamaat: '05:50', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:15', jamaat: '16:45', isVerified: true },
        Maghrib: { azaan: '18:12', jamaat: '18:18', isVerified: true },
        Isha: { azaan: '19:45', jamaat: '20:15', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-kurnool',
      source: 'osm',
      name: 'Shahi Jamia Masjid Kurnool (NH44)',
      area: 'Kurnool Bypass',
      city: 'Kurnool',
      pincode: '518001',
      address: 'NH44 Bellary Chowrasta, Kurnool, Andhra Pradesh',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Drinking Water', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 15.8281,
      lng: 78.0373,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:20', jamaat: '05:50', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:15', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:14', jamaat: '18:20', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-gooty',
      source: 'osm',
      name: 'Masjid-e-Bilal Gooty Highway',
      area: 'Gooty',
      city: 'Anantapur',
      pincode: '515401',
      address: 'NH44 Highway Circle, Gooty, Andhra Pradesh',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 15.1192,
      lng: 77.6383,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:16', jamaat: '18:22', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-anantapur',
      source: 'osm',
      name: 'Jama Masjid Anantapur (NH44)',
      area: 'Anantapur Bypass',
      city: 'Anantapur',
      pincode: '515001',
      address: 'NH44 Tapovanam Circle, Anantapur, Andhra Pradesh',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Washroom', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 14.6819,
      lng: 77.6006,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:18', jamaat: '18:24', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-penukonda',
      source: 'osm',
      name: 'Babaiyya Dargah & Highway Masjid Penukonda',
      area: 'Penukonda',
      city: 'Sri Sathya Sai',
      pincode: '515110',
      address: 'NH44 Penukonda Cross, Andhra Pradesh',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Drinking Water', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 14.0833,
      lng: 77.5956,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:19', jamaat: '18:25', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-chikkaballapur',
      source: 'osm',
      name: 'Jamia Masjid Chikkaballapur (NH44)',
      area: 'Chikkaballapur',
      city: 'Chikkaballapur',
      pincode: '562101',
      address: 'NH44 BB Road, Chikkaballapur, Karnataka',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Washroom', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 13.4355,
      lng: 77.7315,
      roadName: 'NH44 Hyderabad-Bengaluru Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:20', jamaat: '18:25', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-devanahalli',
      source: 'osm',
      name: 'Masjid-e-Aksa Devanahalli Airport Road',
      area: 'Devanahalli',
      city: 'Bengaluru',
      pincode: '562110',
      address: 'NH44 Airport Highway, Devanahalli, Bengaluru',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 13.2473,
      lng: 77.7131,
      roadName: 'NH44 Airport Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:20', jamaat: '18:26', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh44-bengaluru',
      source: 'osm',
      name: 'Jamia Masjid City Market Bengaluru',
      area: 'KR Market / Hebbal Corridor',
      city: 'Bengaluru',
      pincode: '560002',
      address: 'NH44 / City Market, Bengaluru, Karnataka',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Wheelchair Access', 'Drinking Water'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 12.9634,
      lng: 77.5775,
      roadName: 'Bengaluru City',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:22', jamaat: '18:27', isVerified: true },
        Isha: { azaan: '19:50', jamaat: '20:20', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh65-suryapet',
      source: 'osm',
      name: 'Jama Masjid Suryapet Highway (NH65)',
      area: 'Suryapet',
      city: 'Suryapet',
      pincode: '508213',
      address: 'NH65 Hyderabad-Vijayawada Highway, Suryapet, Telangana',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 17.1415,
      lng: 79.6239,
      roadName: 'NH65 Vijayawada Hwy',
      timings: {
        Fajr: { azaan: '05:15', jamaat: '05:45', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:15', isVerified: true },
        Asr: { azaan: '16:15', jamaat: '16:45', isVerified: true },
        Maghrib: { azaan: '18:08', jamaat: '18:14', isVerified: true },
        Isha: { azaan: '19:40', jamaat: '20:10', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh65-zaheerabad',
      source: 'osm',
      name: 'Jama Masjid Zaheerabad (NH65 Mumbai Hwy)',
      area: 'Zaheerabad',
      city: 'Sangareddy',
      pincode: '502220',
      address: 'NH65 Hyderabad-Mumbai Highway, Zaheerabad, Telangana',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 17.6812,
      lng: 77.6074,
      roadName: 'NH65 Mumbai Hwy',
      timings: {
        Fajr: { azaan: '05:20', jamaat: '05:50', isVerified: true },
        Zohar: { azaan: '12:45', jamaat: '13:15', isVerified: true },
        Asr: { azaan: '16:20', jamaat: '16:50', isVerified: true },
        Maghrib: { azaan: '18:14', jamaat: '18:20', isVerified: true },
        Isha: { azaan: '19:45', jamaat: '20:15', isVerified: true },
      },
      announcements: [],
    },
    {
      id: 'hwy-nh65-solapur',
      source: 'osm',
      name: 'Jama Masjid Solapur Bypass (NH65)',
      area: 'Solapur Bypass',
      city: 'Solapur',
      pincode: '413001',
      address: 'NH65 Pune-Hyderabad Highway, Solapur, Maharashtra',
      contactPhone: '',
      imageUrl: '',
      isHighwayMasjid: true,
      isVerified: true,
      approvalStatus: 'approved',
      facilities: ['Wudu Area', 'Parking', 'Highway Access'],
      timezone: 'Asia/Kolkata',
      jumuahKhutbah: '13:00',
      jumuahJamaat: '13:30',
      ramadanSehri: '',
      ramadanIftar: '',
      lat: 17.6599,
      lng: 75.9064,
      roadName: 'NH65 Pune-Hyderabad Hwy',
      timings: {
        Fajr: { azaan: '05:25', jamaat: '05:55', isVerified: true },
        Zohar: { azaan: '12:50', jamaat: '13:20', isVerified: true },
        Asr: { azaan: '16:25', jamaat: '16:55', isVerified: true },
        Maghrib: { azaan: '18:20', jamaat: '18:25', isVerified: true },
        Isha: { azaan: '19:55', jamaat: '20:25', isVerified: true },
      },
      announcements: [],
    },
  ];

  const MAJOR_INDIAN_CITY_COORDS: Record<string, { lat: number; lng: number; label: string }> = {
    hyderabad: { lat: 17.385, lng: 78.4867, label: 'Hyderabad' },
    bangalore: { lat: 12.9716, lng: 77.5946, label: 'Bengaluru' },
    bengaluru: { lat: 12.9716, lng: 77.5946, label: 'Bengaluru' },
    banglore: { lat: 12.9716, lng: 77.5946, label: 'Bengaluru' },
    mumbai: { lat: 19.076, lng: 72.8777, label: 'Mumbai' },
    pune: { lat: 18.5204, lng: 73.8567, label: 'Pune' },
    vijayawada: { lat: 16.5062, lng: 80.648, label: 'Vijayawada' },
    chennai: { lat: 13.0827, lng: 80.2707, label: 'Chennai' },
    delhi: { lat: 28.6139, lng: 77.209, label: 'New Delhi' },
    'new delhi': { lat: 28.6139, lng: 77.209, label: 'New Delhi' },
    kurnool: { lat: 15.8281, lng: 78.0373, label: 'Kurnool' },
    anantapur: { lat: 14.6819, lng: 77.6006, label: 'Anantapur' },
    warangal: { lat: 17.9689, lng: 79.5941, label: 'Warangal' },
    nagpur: { lat: 21.1458, lng: 79.0882, label: 'Nagpur' },
    solapur: { lat: 17.6599, lng: 75.9064, label: 'Solapur' },
    visakhapatnam: { lat: 17.6868, lng: 83.2185, label: 'Visakhapatnam' },
    vizag: { lat: 17.6868, lng: 83.2185, label: 'Visakhapatnam' },
    tirupati: { lat: 13.6288, lng: 79.4192, label: 'Tirupati' },
    lucknow: { lat: 26.8467, lng: 80.9462, label: 'Lucknow' },
    ahmedabad: { lat: 23.0225, lng: 72.5714, label: 'Ahmedabad' },
    jaipur: { lat: 26.9124, lng: 75.7873, label: 'Jaipur' },
    kolkata: { lat: 22.5726, lng: 88.3639, label: 'Kolkata' },
    mysuru: { lat: 12.2958, lng: 76.6394, label: 'Mysuru' },
    mysore: { lat: 12.2958, lng: 76.6394, label: 'Mysuru' },
  };

  async function geocodeIndianPlace(
    query: string
  ): Promise<{ lat: number; lng: number; label: string } | null> {
    const clean = query.trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const preset = MAJOR_INDIAN_CITY_COORDS[lower];
    if (preset) return preset;

    // 1. Photon (Komoot OpenStreetMap fuzzy geocoder — handles Indian towns & spelling variants like "Jadcharla" / "Jadcherla")
    try {
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=6`;
      const photonRes = await fetch(photonUrl, {
        headers: { 'User-Agent': 'AinulConnectMasjidFinder/1.0 (+https://ainulconnect.app)' },
        signal: AbortSignal.timeout(5500),
      });
      if (photonRes.ok) {
        const json = (await photonRes.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: {
              name?: string;
              city?: string;
              town?: string;
              county?: string;
              state?: string;
              country?: string;
              countrycode?: string;
            };
          }>;
        };
        const features = (json.features ?? []).filter(
          (f) =>
            Array.isArray(f.geometry?.coordinates) &&
            isValidCoord(f.geometry!.coordinates![1], f.geometry!.coordinates![0])
        );
        // Prefer India result if available, otherwise take the best worldwide match
        const best =
          features.find((f) => f.properties?.countrycode?.toUpperCase() === 'IN') ?? features[0];
        if (best && best.geometry?.coordinates) {
          const [lng, lat] = best.geometry.coordinates;
          const label =
            best.properties?.name ||
            best.properties?.city ||
            best.properties?.town ||
            clean;
          return { lat, lng, label };
        }
      }
    } catch {
      // Fall through to Nominatim
    }

    // 2. Nominatim (India first, then worldwide)
    for (const nomUrl of [
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=3&addressdetails=1&q=${encodeURIComponent(
        clean
      )}`,
      `https://nominatim.openstreetmap.org/search?format=json&limit=3&addressdetails=1&q=${encodeURIComponent(
        clean
      )}`,
    ]) {
      try {
        const nomRes = await fetch(nomUrl, {
          headers: { 'User-Agent': 'AinulConnectMasjidFinder/1.0 (+https://ainulconnect.app)' },
          signal: AbortSignal.timeout(5500),
        });
        if (nomRes.ok) {
          const arr = (await nomRes.json()) as Array<{
            lat: string;
            lon: string;
            display_name: string;
            address?: Record<string, string>;
          }>;
          if (arr[0]) {
            const lat = Number(arr[0].lat);
            const lng = Number(arr[0].lon);
            if (isValidCoord(lat, lng)) {
              const label =
                arr[0].address?.['city'] ||
                arr[0].address?.['town'] ||
                arr[0].address?.['village'] ||
                arr[0].address?.['suburb'] ||
                clean;
              return { lat, lng, label };
            }
          }
        }
      } catch {
        // Try next geocoder
      }
    }

    // 3. Free Open-Meteo Geocoding fallback (handles small towns & phonetic Indian spellings)
    try {
      const omUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        clean
      )}&count=5&language=en&format=json`;
      const omRes = await fetch(omUrl, { signal: AbortSignal.timeout(4500) });
      if (omRes.ok) {
        const omJson = (await omRes.json()) as {
          results?: Array<{
            name?: string;
            latitude: number;
            longitude: number;
            country_code?: string;
          }>;
        };
        const list = (omJson.results ?? []).filter((r) => isValidCoord(r.latitude, r.longitude));
        const best = list.find((r) => r.country_code?.toUpperCase() === 'IN') ?? list[0];
        if (best) {
          return {
            lat: best.latitude,
            lng: best.longitude,
            label: best.name || clean,
          };
        }
      }
    } catch {
      // Fall through
    }

    // 4. Exact partial match in major cities (only for length >= 4)
    if (lower.length >= 4) {
      for (const [k, v] of Object.entries(MAJOR_INDIAN_CITY_COORDS)) {
        if (lower.includes(k) || k.includes(lower)) return v;
      }
    }
    return null;
  }

  // My Route Corridor Finder: real highway route polyline + Masjids all along From -> To
  app.post('/api/route/corridor', async (req, res) => {
    try {
      const { fromQuery, fromLat, fromLng, toQuery, toLat, toLng } = req.body as {
        fromQuery?: string;
        fromLat?: number;
        fromLng?: number;
        toQuery?: string;
        toLat?: number;
        toLng?: number;
      };

      const fromPoint =
        typeof fromLat === 'number' && typeof fromLng === 'number' && isValidCoord(fromLat, fromLng) && !fromQuery?.trim()
          ? { lat: fromLat, lng: fromLng, label: 'Current Location' }
          : fromQuery?.trim()
          ? (await geocodeIndianPlace(fromQuery)) ??
            (typeof fromLat === 'number' && typeof fromLng === 'number' && isValidCoord(fromLat, fromLng)
              ? { lat: fromLat, lng: fromLng, label: fromQuery.trim() }
              : null)
          : typeof fromLat === 'number' && typeof fromLng === 'number' && isValidCoord(fromLat, fromLng)
          ? { lat: fromLat, lng: fromLng, label: 'Current Location' }
          : null;

      const toPoint =
        typeof toLat === 'number' && typeof toLng === 'number' && isValidCoord(toLat, toLng) && !toQuery?.trim()
          ? { lat: toLat, lng: toLng, label: 'Destination' }
          : toQuery?.trim()
          ? await geocodeIndianPlace(toQuery)
          : null;

      if (!fromPoint || !toPoint) {
        res.status(400).json({
          error: 'Could not locate the start or destination city. Try e.g. "Hyderabad" to "Bengaluru".',
        });
        return;
      }

      // 1. Fetch real driving polyline & duration via OSRM
      let polyline: Array<[number, number]> = [];
      let totalDistanceKm = haversineKm(fromPoint.lat, fromPoint.lng, toPoint.lat, toPoint.lng) * 1.18;
      let totalDurationMin = Math.max(10, Math.round((totalDistanceKm / 62) * 60));

      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromPoint.lng.toFixed(
          5
        )},${fromPoint.lat.toFixed(5)};${toPoint.lng.toFixed(5)},${toPoint.lat.toFixed(
          5
        )}?overview=simplified&geometries=geojson`;
        const osrmRes = await fetch(osrmUrl, {
          headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
          signal: AbortSignal.timeout(4500),
        });
        if (osrmRes.ok) {
          const json = (await osrmRes.json()) as {
            routes?: Array<{
              distance: number;
              duration: number;
              geometry?: { coordinates: Array<[number, number]> };
            }>;
          };
          const best = json.routes?.[0];
          if (best && best.geometry?.coordinates?.length) {
            polyline = best.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
            totalDistanceKm = Number((best.distance / 1000).toFixed(1));
            totalDurationMin = Math.max(5, Math.round(best.duration / 60));
          }
        }
      } catch {
        // Graceful fallback below
      }

      if (polyline.length < 2) {
        const steps = 20;
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          polyline.push([
            fromPoint.lat + (toPoint.lat - fromPoint.lat) * frac,
            fromPoint.lng + (toPoint.lng - fromPoint.lng) * frac,
          ]);
        }
      }

      // Compute cumulative km along polyline vertices for accurate route projection
      const cumKm: number[] = [0];
      for (let i = 1; i < polyline.length; i++) {
        cumKm.push(
          cumKm[i - 1] +
            haversineKm(polyline[i - 1][0], polyline[i - 1][1], polyline[i][0], polyline[i][1])
        );
      }
      const polyTotalKm = Math.max(cumKm[cumKm.length - 1] || 1, 1);

      // Sample up to 6 checkpoints along the polyline (including destination area) for live OSM masjid discovery
      const sampleCount = Math.min(5, Math.max(3, Math.ceil(totalDistanceKm / 90)));
      const checkpoints: Array<[number, number]> = [];
      for (let s = 0; s < sampleCount; s++) {
        const frac = (s + 0.5) / sampleCount;
        const targetDist = frac * polyTotalKm;
        let idx = cumKm.findIndex((d) => d >= targetDist);
        if (idx < 0) idx = polyline.length - 1;
        checkpoints.push(polyline[idx]);
      }
      checkpoints.push([toPoint.lat, toPoint.lng]);

      // Gather DB masjids + live OSM checkpoints + verified highway corridor masjids
      const [dbMasjids, ...osmBatches] = await Promise.all([
        getAllMasjidsWithDetails(false),
        ...checkpoints.map(([cLat, cLng]) => fetchOsmMasjids(cLat, cLng, 5000).catch(() => [])),
      ]);

      const candidatePool: Array<(typeof dbMasjids)[number] | OsmMasjidItem> = [
        ...dbMasjids,
        ...HIGHWAY_CORRIDOR_MASJIDS,
        ...osmBatches.flat(),
      ];

      // Project every candidate onto the polyline and keep those within corridor
      const corridorWidthKm = totalDistanceKm > 150 ? 15 : 8;
      const deduped: Array<
        ((typeof dbMasjids)[number] | OsmMasjidItem) & {
          routeKmFromStart: number;
          routeEtaMin: number;
          routeDetourKm: number;
        }
      > = [];

      // Downsample polyline vertices for fast distance checks (max ~120 vertices)
      const stride = Math.max(1, Math.floor(polyline.length / 120));

      for (const m of candidatePool) {
        let bestDetour = Infinity;
        let bestAlongKm = 0;
        for (let i = 0; i < polyline.length; i += stride) {
          const d = haversineKm(m.lat, m.lng, polyline[i][0], polyline[i][1]);
          if (d < bestDetour) {
            bestDetour = d;
            bestAlongKm = cumKm[i];
          }
        }
        // Always check last point too
        const lastIdx = polyline.length - 1;
        const lastDist = haversineKm(m.lat, m.lng, polyline[lastIdx][0], polyline[lastIdx][1]);
        if (lastDist < bestDetour) {
          bestDetour = lastDist;
          bestAlongKm = cumKm[lastIdx];
        }

        if (bestDetour > corridorWidthKm) continue;

        const duplicate = deduped.some((existing) => haversineKm(existing.lat, existing.lng, m.lat, m.lng) < 0.15);
        if (duplicate) continue;

        const scaledKm = Number(((bestAlongKm / polyTotalKm) * totalDistanceKm).toFixed(1));
        const etaMin = Math.max(1, Math.round((bestAlongKm / polyTotalKm) * totalDurationMin));
        deduped.push({
          ...m,
          routeKmFromStart: scaledKm,
          routeEtaMin: etaMin,
          routeDetourKm: Number(bestDetour.toFixed(1)),
        });
      }

      // Sort strictly along the journey from start -> destination, prioritizing verified/highway masjids cleanly
      deduped.sort((a, b) => a.routeKmFromStart - b.routeKmFromStart);

      res.json({
        from: fromPoint,
        to: toPoint,
        totalDistanceKm,
        totalDurationMin,
        polyline,
        masjids: deduped.slice(0, 45),
      });
    } catch (error) {
      console.error('Route corridor API failed:', error);
      res.status(500).json({ error: 'Failed to calculate Masjids along this route.' });
    }
  });

  // Live driving road polyline from user's location to a selected Masjid
  app.post('/api/route/path', async (req, res) => {
    try {
      const { fromLat, fromLng, toLat, toLng } = req.body as {
        fromLat?: number;
        fromLng?: number;
        toLat?: number;
        toLng?: number;
      };
      if (
        typeof fromLat !== 'number' ||
        typeof fromLng !== 'number' ||
        typeof toLat !== 'number' ||
        typeof toLng !== 'number' ||
        !isValidCoord(fromLat, fromLng) ||
        !isValidCoord(toLat, toLng)
      ) {
        res.status(400).json({ error: 'Valid coordinates are required.' });
        return;
      }

      const fallbackDist = Number(haversineKm(fromLat, fromLng, toLat, toLng).toFixed(2));
      const fallbackDur = Math.max(1, Math.round((fallbackDist / 38) * 60));

      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng.toFixed(
          5
        )},${fromLat.toFixed(5)};${toLng.toFixed(5)},${toLat.toFixed(
          5
        )}?overview=simplified&geometries=geojson`;
        const osrmRes = await fetch(osrmUrl, {
          headers: { 'User-Agent': 'SmartMasjidFinder/1.0' },
          signal: AbortSignal.timeout(3500),
        });
        if (osrmRes.ok) {
          const json = (await osrmRes.json()) as {
            routes?: Array<{
              distance: number;
              duration: number;
              geometry?: { coordinates: Array<[number, number]> };
            }>;
          };
          const best = json.routes?.[0];
          if (best && best.geometry?.coordinates?.length) {
            res.json({
              polyline: best.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
              distanceKm: Number((best.distance / 1000).toFixed(2)),
              durationMin: Math.max(1, Math.round(best.duration / 60)),
            });
            return;
          }
        }
      } catch {
        // Fallback straight path below
      }

      res.json({
        polyline: [
          [fromLat, fromLng],
          [toLat, toLng],
        ],
        distanceKm: fallbackDist,
        durationMin: fallbackDur,
      });
    } catch {
      res.status(500).json({ error: 'Failed to fetch route path.' });
    }
  });

  // Public + optionalAuth timing report submission (supports both DB and OSM masjids!)
  app.post('/api/reports', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const {
        masjidDbId,
        externalMasjidName,
        externalLat,
        externalLng,
        prayerName,
        suggestedAzaan,
        suggestedJamaat,
        notes,
      } = req.body as {
        masjidDbId?: number;
        externalMasjidName?: string;
        externalLat?: number;
        externalLng?: number;
        prayerName?: string;
        suggestedAzaan?: string;
        suggestedJamaat?: string;
        notes?: string;
      };

      if (!prayerName || !VALID_PRAYERS.has(prayerName)) {
        res.status(400).json({ error: 'Valid prayer name is required.' });
        return;
      }
      if (!suggestedAzaan || !TIME_RE.test(suggestedAzaan) || !suggestedJamaat || !TIME_RE.test(suggestedJamaat)) {
        res.status(400).json({ error: 'Valid HH:MM Azaan and Jamaat times are required.' });
        return;
      }

      const reporterEmail = req.user?.email ?? 'community-traveler';

      const inserted = await db
        .insert(masjidReports)
        .values({
          masjidId: typeof masjidDbId === 'number' ? masjidDbId : null,
          externalMasjidName: String(externalMasjidName ?? '').slice(0, 140),
          externalLat: Number.isFinite(externalLat) ? externalLat : null,
          externalLng: Number.isFinite(externalLng) ? externalLng : null,
          reportedByEmail: reporterEmail,
          prayerName,
          suggestedAzaan,
          suggestedJamaat,
          notes: String(notes ?? '').slice(0, 400),
          status: 'pending',
        })
        .returning();

      res.status(201).json({ report: inserted[0] });
    } catch (error) {
      console.error('Report submission failed:', error);
      res.status(500).json({ error: 'Failed to submit timing report.' });
    }
  });

  // =========================================================================
  // AUTHENTICATED USER PROFILE, FAVOURITES & PREFERENCES APIs
  // =========================================================================

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const state = await getUserFullState(user.id);
      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          userCode: user.userCode || formatUserCode(user.id),
          email: user.email,
          mobileNumber: user.mobileNumber,
          displayName: user.displayName,
          role: user.role,
          language: user.language,
          memberships: state.memberships,
        },
        ...state,
      });
    } catch (error) {
      console.error('Failed to load profile:', error);
      res.status(500).json({ error: 'Failed to load user profile.' });
    }
  });

  app.put('/api/me/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const {
        language,
        defaultCity,
        defaultArea,
        defaultRadiusKm,
        passedHideThresholdKm,
        defaultMode,
        notifyDistanceKm,
        notifyCityMode,
        notifyHighwayMode,
      } = req.body as Record<string, unknown>;

      if (typeof language === 'string' && ['en', 'ur', 'hi', 'ar'].includes(language)) {
        await db.update(users).set({ language }).where(eq(users.id, user.id));
      }

      const prefsUpdate = {
        defaultCity: typeof defaultCity === 'string' ? defaultCity.slice(0, 80) : 'Hyderabad',
        defaultArea: typeof defaultArea === 'string' ? defaultArea.slice(0, 80) : 'Dilsukhnagar',
        defaultRadiusKm: Number.isFinite(Number(defaultRadiusKm)) ? Number(defaultRadiusKm) : 2,
        passedHideThresholdKm: [0.5, 1, 2].includes(Number(passedHideThresholdKm))
          ? Number(passedHideThresholdKm)
          : 1,
        defaultMode: defaultMode === 'highway' ? 'highway' : 'city',
        notifyDistanceKm: Number.isFinite(Number(notifyDistanceKm)) ? Number(notifyDistanceKm) : 1,
        notifyCityMode: notifyCityMode !== false,
        notifyHighwayMode: notifyHighwayMode !== false,
        updatedAt: new Date(),
      };

      const saved = await db
        .insert(userLocationPreferences)
        .values({ userId: user.id, ...prefsUpdate })
        .onConflictDoUpdate({
          target: userLocationPreferences.userId,
          set: prefsUpdate,
        })
        .returning();

      res.json({ preferences: saved[0] });
    } catch (error) {
      console.error('Failed to save preferences:', error);
      res.status(500).json({ error: 'Failed to update preferences.' });
    }
  });

  app.post('/api/favourites/:masjidDbId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }

      await db
        .insert(userFavourites)
        .values({ userId: user.id, masjidId: masjidDbId })
        .onConflictDoNothing();

      res.json({ ok: true });
    } catch (error) {
      console.error('Add favourite failed:', error);
      res.status(500).json({ error: 'Failed to add favourite.' });
    }
  });

  app.delete('/api/favourites/:masjidDbId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }

      await db
        .delete(userFavourites)
        .where(
          and(
            eq(userFavourites.userId, user.id),
            eq(userFavourites.masjidId, masjidDbId)
          )
        );

      res.json({ ok: true });
    } catch (error) {
      console.error('Remove favourite failed:', error);
      res.status(500).json({ error: 'Failed to remove favourite.' });
    }
  });

  // =========================================================================
  // SUPER ADMIN & MASJID ADMIN DASHBOARD APIs (Strict Server-Side RBAC)
  // =========================================================================

  app.get('/api/admin/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const isMasjidMember = ['committee_member', 'imam', 'muazzin', 'masjid_admin'].includes(user.role);
      if (user.role !== 'super_admin' && !isMasjidMember) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }

      const data = await getAdminOverviewData();
      if (user.role !== 'super_admin') {
        const managedIds = new Set(await getUserManagedMasjidIds(user.id));
        res.json({
          role: user.role,
          stats: {
            ...data.stats,
            totalMasjids: managedIds.size,
          },
          masjids: data.masjids.filter((m) => managedIds.has(m.dbId)),
          reports: data.reports.filter((r) => r.masjidId !== null && managedIds.has(r.masjidId)),
          timingHistory: data.timingHistory.filter((h) => managedIds.has(h.masjidId)),
          masjidMembers: [],
          registrationRequests: [],
          users: [],
          loginActivity: [],
          auditLogs: [],
          systemSettings: [],
        });
        return;
      }

      res.json({ role: user.role, ...data });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  app.post('/api/admin/masjids', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const name = String(body['name'] ?? '').trim().slice(0, 140);
      const area = String(body['area'] ?? '').trim().slice(0, 100);
      const city = String(body['city'] ?? 'Hyderabad').trim().slice(0, 80);
      const pincode = String(body['pincode'] ?? '').trim().slice(0, 12);
      const address = String(body['address'] ?? '').trim().slice(0, 300);
      const lat = Number(body['lat']);
      const lng = Number(body['lng']);

      if (!name || !area || !address || !isValidCoord(lat, lng)) {
        res.status(400).json({ error: 'Name, area, address, and valid GPS coordinates are required.' });
        return;
      }

      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 45)}-${Date.now()}`;
      const inserted = await db
        .insert(masjids)
        .values({
          slug,
          name,
          area,
          city,
          pincode,
          address,
          landmark: String(body['landmark'] ?? '').slice(0, 160),
          contactPhone: String(body['contactPhone'] ?? '').slice(0, 40),
          imageUrl: sanitizeImageUrl(body['imageUrl']),
          isHighwayMasjid: Boolean(body['isHighwayMasjid']),
          isVerified: Boolean(body['isVerified'] ?? true),
          approvalStatus: 'approved',
          facilities: Array.isArray(body['facilities'])
            ? (body['facilities'] as unknown[]).map((f) => String(f).slice(0, 40)).slice(0, 10)
            : ['Wudu Khana'],
          jumuahKhutbah: TIME_RE.test(String(body['jumuahKhutbah'] ?? ''))
            ? String(body['jumuahKhutbah'])
            : '13:00',
          jumuahJamaat: TIME_RE.test(String(body['jumuahJamaat'] ?? ''))
            ? String(body['jumuahJamaat'])
            : '13:30',
        })
        .returning();

      const masjidRow = inserted[0];
      await db.insert(masjidLocations).values({
        masjidId: masjidRow.id,
        lat,
        lng,
        roadName: String(body['roadName'] ?? area).slice(0, 120),
      });

      const timingsInput = (body['timings'] ?? {}) as Record<
        string,
        { azaan?: string; jamaat?: string }
      >;
      for (const pName of ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha']) {
        const pt = timingsInput[pName];
        const azaan = pt?.azaan && TIME_RE.test(pt.azaan) ? pt.azaan : null;
        const jamaat = pt?.jamaat && TIME_RE.test(pt.jamaat) ? pt.jamaat : null;
        await db.insert(prayerTimings).values({
          masjidId: masjidRow.id,
          prayerName: pName,
          azaanTime: azaan,
          jamaatTime: jamaat,
          isVerified: Boolean(azaan && jamaat),
          updatedBy: user.email,
        });
      }

      res.status(201).json({ masjid: masjidRow });
    } catch (error) {
      console.error('Create masjid failed:', error);
      res.status(500).json({ error: 'Failed to create masjid.' });
    }
  });

  app.put('/api/admin/masjids/:masjidDbId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }

      const managedIds = await getUserManagedMasjidIds(user.id);
      if (user.role !== 'super_admin' && !managedIds.includes(masjidDbId)) {
        res.status(403).json({ error: 'You are not authorized to edit this masjid.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const updateFields: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body['name'] === 'string' && body['name'].trim()) updateFields['name'] = body['name'].trim().slice(0, 140);
      if (typeof body['area'] === 'string' && body['area'].trim()) updateFields['area'] = body['area'].trim().slice(0, 100);
      if (typeof body['address'] === 'string' && body['address'].trim()) updateFields['address'] = body['address'].trim().slice(0, 300);
      if (typeof body['contactPhone'] === 'string') updateFields['contactPhone'] = body['contactPhone'].trim().slice(0, 40);
      if (typeof body['jumuahKhutbah'] === 'string' && TIME_RE.test(body['jumuahKhutbah'])) updateFields['jumuahKhutbah'] = body['jumuahKhutbah'];
      if (typeof body['jumuahJamaat'] === 'string' && TIME_RE.test(body['jumuahJamaat'])) updateFields['jumuahJamaat'] = body['jumuahJamaat'];

      if (user.role === 'super_admin') {
        if (typeof body['isVerified'] === 'boolean') updateFields['isVerified'] = body['isVerified'];
        if (typeof body['isHighwayMasjid'] === 'boolean') updateFields['isHighwayMasjid'] = body['isHighwayMasjid'];
        if (typeof body['approvalStatus'] === 'string' && ['approved', 'pending', 'rejected'].includes(body['approvalStatus'])) {
          updateFields['approvalStatus'] = body['approvalStatus'];
        }
      }

      const updated = await db
        .update(masjids)
        .set(updateFields)
        .where(eq(masjids.id, masjidDbId))
        .returning();

      if (Number.isFinite(Number(body['lat'])) && Number.isFinite(Number(body['lng']))) {
        await db
          .update(masjidLocations)
          .set({ lat: Number(body['lat']), lng: Number(body['lng']) })
          .where(eq(masjidLocations.masjidId, masjidDbId));
      }

      res.json({ masjid: updated[0] });
    } catch (error) {
      console.error('Update masjid failed:', error);
      res.status(500).json({ error: 'Failed to update masjid.' });
    }
  });

  app.delete('/api/admin/masjids/:masjidDbId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }
      await db.delete(masjids).where(eq(masjids.id, masjidDbId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete masjid failed:', error);
      res.status(500).json({ error: 'Failed to delete masjid.' });
    }
  });

  app.put('/api/admin/masjids/:masjidDbId/timings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }
      const managedIds = await getUserManagedMasjidIds(user.id);
      if (user.role !== 'super_admin' && !managedIds.includes(masjidDbId)) {
        res.status(403).json({ error: 'Not authorized to update timings for this masjid.' });
        return;
      }

      const { prayerName, azaanTime, jamaatTime } = req.body as {
        prayerName?: string;
        azaanTime?: string;
        jamaatTime?: string;
      };

      if (!prayerName || !VALID_PRAYERS.has(prayerName)) {
        res.status(400).json({ error: 'Invalid prayer name.' });
        return;
      }
      if (!azaanTime || !TIME_RE.test(azaanTime) || !jamaatTime || !TIME_RE.test(jamaatTime)) {
        res.status(400).json({ error: 'Valid HH:MM Azaan and Jamaat times required.' });
        return;
      }

      const existing = await db
        .select()
        .from(prayerTimings)
        .where(and(eq(prayerTimings.masjidId, masjidDbId), eq(prayerTimings.prayerName, prayerName)))
        .limit(1);

      await db
        .insert(prayerTimings)
        .values({
          masjidId: masjidDbId,
          prayerName,
          azaanTime,
          jamaatTime,
          isVerified: true,
          updatedBy: user.email,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [prayerTimings.masjidId, prayerTimings.prayerName],
          set: {
            azaanTime,
            jamaatTime,
            isVerified: true,
            updatedBy: user.email,
            updatedAt: new Date(),
          },
        });

      // Record immutable audit trail in prayer_timing_history
      await db.insert(prayerTimingHistory).values({
        masjidId: masjidDbId,
        prayerName,
        oldAzaan: existing[0]?.azaanTime ?? '',
        oldJamaat: existing[0]?.jamaatTime ?? '',
        newAzaan: azaanTime,
        newJamaat: jamaatTime,
        changedByEmail: user.email,
        changedByRole: user.role,
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Update prayer timing failed:', error);
      res.status(500).json({ error: 'Failed to update prayer timing.' });
    }
  });

  app.post('/api/admin/masjids/:masjidDbId/announcements', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const masjidDbId = Number(req.params['masjidDbId']);
      if (!Number.isInteger(masjidDbId) || masjidDbId <= 0) {
        res.status(400).json({ error: 'Invalid masjid ID.' });
        return;
      }
      const managedIds = await getUserManagedMasjidIds(user.id);
      if (user.role !== 'super_admin' && !managedIds.includes(masjidDbId)) {
        res.status(403).json({ error: 'Not authorized to post announcements for this masjid.' });
        return;
      }
      const { title, body, eventDate } = req.body as {
        title?: string;
        body?: string;
        eventDate?: string;
      };
      if (!title?.trim() || !body?.trim()) {
        res.status(400).json({ error: 'Title and announcement body are required.' });
        return;
      }
      const inserted = await db
        .insert(announcements)
        .values({
          masjidId: masjidDbId,
          title: title.trim().slice(0, 140),
          body: body.trim().slice(0, 500),
          eventDate: String(eventDate ?? '').slice(0, 40),
          createdByEmail: user.email || user.mobileNumber || 'admin',
        })
        .returning();
      res.status(201).json({ announcement: inserted[0] });
    } catch (error) {
      console.error('Announcement post failed:', error);
      res.status(500).json({ error: 'Failed to create announcement.' });
    }
  });

  app.post('/api/admin/reports/:reportId/resolve', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const isMasjidMember = ['committee_member', 'imam', 'muazzin', 'masjid_admin'].includes(user.role);
      if (user.role !== 'super_admin' && !isMasjidMember) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }

      const reportId = Number(req.params['reportId']);
      if (!Number.isInteger(reportId) || reportId <= 0) {
        res.status(400).json({ error: 'Invalid report ID.' });
        return;
      }
      const action = req.body?.action === 'approve' ? 'approved' : 'rejected';

      const rows = await db
        .select()
        .from(masjidReports)
        .where(eq(masjidReports.id, reportId))
        .limit(1);
      const report = rows[0];
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }

      // Enforce ownership check: non-super-admin members may only resolve reports for their assigned masjids
      if (user.role !== 'super_admin') {
        const managedIds = await getUserManagedMasjidIds(user.id);
        if (report.masjidId === null || !managedIds.includes(report.masjidId)) {
          res.status(403).json({ error: 'Not authorized to resolve reports for this masjid.' });
          return;
        }
      }

      if (action === 'approved') {
        let targetMasjidId = report.masjidId;

        // If the timing was submitted for an OSM-discovered mosque, promote it into PostgreSQL!
        if (!targetMasjidId && report.externalMasjidName && report.externalLat && report.externalLng) {
          const slug = `${report.externalMasjidName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now()}`;
          const newM = await db
            .insert(masjids)
            .values({
              slug,
              name: report.externalMasjidName,
              area: 'Community Verified Area',
              city: 'India',
              address: report.externalMasjidName,
              isVerified: true,
              approvalStatus: 'approved',
            })
            .returning();
          targetMasjidId = newM[0].id;
          await db.insert(masjidLocations).values({
            masjidId: targetMasjidId,
            lat: report.externalLat,
            lng: report.externalLng,
            roadName: report.externalMasjidName,
          });
        }

        if (targetMasjidId) {
          const existing = await db
            .select()
            .from(prayerTimings)
            .where(
              and(
                eq(prayerTimings.masjidId, targetMasjidId),
                eq(prayerTimings.prayerName, report.prayerName)
              )
            )
            .limit(1);

          await db
            .insert(prayerTimings)
            .values({
              masjidId: targetMasjidId,
              prayerName: report.prayerName,
              azaanTime: report.suggestedAzaan,
              jamaatTime: report.suggestedJamaat,
              isVerified: true,
              updatedBy: user.email,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [prayerTimings.masjidId, prayerTimings.prayerName],
              set: {
                azaanTime: report.suggestedAzaan,
                jamaatTime: report.suggestedJamaat,
                isVerified: true,
                updatedBy: user.email,
                updatedAt: new Date(),
              },
            });

          await db.insert(prayerTimingHistory).values({
            masjidId: targetMasjidId,
            prayerName: report.prayerName,
            oldAzaan: existing[0]?.azaanTime ?? '',
            oldJamaat: existing[0]?.jamaatTime ?? '',
            newAzaan: report.suggestedAzaan,
            newJamaat: report.suggestedJamaat,
            changedByEmail: user.email,
            changedByRole: user.role,
          });
        }
      }

      await db
        .update(masjidReports)
        .set({ status: action, resolvedAt: new Date() })
        .where(eq(masjidReports.id, reportId));

      res.json({ ok: true, status: action });
    } catch (error) {
      console.error('Resolve report failed:', error);
      res.status(500).json({ error: 'Failed to resolve timing report.' });
    }
  });

  app.post('/api/admin/assign-masjid-admin', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const { targetUserId, masjidDbId, memberRole } = req.body as {
        targetUserId?: number;
        masjidDbId?: number;
        memberRole?: MasjidMemberRole;
      };
      if (!Number.isInteger(targetUserId) || !Number.isInteger(masjidDbId)) {
        res.status(400).json({ error: 'Valid user ID and masjid ID required.' });
        return;
      }

      const targetRows = await db.select().from(users).where(eq(users.id, targetUserId!)).limit(1);
      if (!targetRows[0]) {
        res.status(404).json({ error: 'Target user not found.' });
        return;
      }

      const role: MasjidMemberRole =
        memberRole && ['committee_member', 'imam', 'muazzin'].includes(memberRole)
          ? memberRole
          : 'committee_member';

      const result = await addMasjidMemberAtomic({
        masjidId: masjidDbId!,
        userId: targetUserId!,
        mobileNumber: targetRows[0].mobileNumber || targetRows[0].email || '',
        memberRole: role,
        assignedBy: user.email || user.userCode || 'super_admin',
        actorUserId: user.id,
        actorRole: 'super_admin',
        ipAddress: getClientIp(req),
      });

      if (!result.ok) {
        res.status(409).json({ code: result.code, error: result.message });
        return;
      }

      res.json({ ok: true, slotsUsed: result.slotsUsed, member: result.member });
    } catch (error) {
      console.error('Assign masjid admin failed:', error);
      res.status(500).json({ error: 'Failed to assign masjid admin.' });
    }
  });

  // =========================================================================
  // BACKEND SCHEDULED CLEANUP JOB FOR EXPIRED EVENTS, JANAZA & NOTICES
  // =========================================================================
  setTimeout(() => {
    void cleanupExpiredRecords();
  }, 8000);
  setInterval(() => {
    void cleanupExpiredRecords();
  }, 5 * 60 * 1000);

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
  // =========================================================================

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws-when-hmr-off',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* WebSocket disabled in middleware mode when HMR is off */'
                ),
                map: null,
              };
            }
            return null;
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Masjid Finder server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

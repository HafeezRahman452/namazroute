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
  source: 'osm';
  name: string;
  area: string;
  city: string;
  pincode: string;
  address: string;
  landmark: string;
  contactPhone: string;
  imageUrl: string;
  isHighwayMasjid: boolean;
  isVerified: false;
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
  timings: Record<string, { azaan: null; jamaat: null; isVerified: false }>;
  announcements: [];
}

const osmCache = new Map<string, { expiresAt: number; items: OsmMasjidItem[] }>();

async function fetchOsmMasjids(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<OsmMasjidItem[]> {
  // Cap Overpass radius at 12km for snappy live queries (PostgreSQL covers up to 50km highway corridors)
  const clampedRadius = Math.min(Math.max(radiusMeters, 500), 12000);
  const gridLat = Math.round(lat * 50) / 50;
  const gridLng = Math.round(lng * 50) / 50;
  const bucketRadius = clampedRadius <= 2500 ? 2500 : clampedRadius <= 5500 ? 5500 : 12000;
  const cacheKey = `${gridLat},${gridLng},${bucketRadius}`;

  const cached = osmCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const query = `[out:json][timeout:6];(node["amenity"="place_of_worship"]["religion"="muslim"](around:${bucketRadius},${lat.toFixed(
    5
  )},${lng.toFixed(5)});way["amenity"="place_of_worship"]["religion"="muslim"](around:${bucketRadius},${lat.toFixed(
    5
  )},${lng.toFixed(5)}););out center 120;`;

  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'SmartMasjidFinder/1.0 (https://smartmasjidfinder.app)',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(4500),
    });

    if (!response.ok) return [];
    const data = (await response.json()) as {
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }>;
    };

    const items: OsmMasjidItem[] = [];
    for (const el of data.elements ?? []) {
      const mLat = el.lat ?? el.center?.lat;
      const mLng = el.lon ?? el.center?.lon;
      if (typeof mLat !== 'number' || typeof mLng !== 'number') continue;

      const tags = el.tags ?? {};
      const name = tags['name'] || tags['name:en'] || tags['name:ur'] || 'Local Masjid';
      const area =
        tags['addr:suburb'] ||
        tags['addr:neighbourhood'] ||
        tags['addr:street'] ||
        'Nearby Area';
      const city = tags['addr:city'] || '';
      const pincode = tags['addr:postcode'] || '';
      const addressParts = [
        tags['addr:housenumber'],
        tags['addr:street'],
        tags['addr:suburb'],
        tags['addr:city'],
        tags['addr:postcode'],
      ].filter(Boolean);

      items.push({
        id: `osm-${el.id}`,
        source: 'osm',
        name,
        area,
        city,
        pincode,
        address: addressParts.length > 0 ? addressParts.join(', ') : `${area}${city ? `, ${city}` : ''}`,
        landmark: tags['addr:street'] || 'Mapped via OpenStreetMap',
        contactPhone: tags['phone'] || tags['contact:phone'] || '',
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
        roadName: tags['addr:street'] || area,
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
    return items;
  } catch {
    return [];
  }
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

      const [dbMasjids, osmMasjids] = await Promise.all([
        getAllMasjidsWithDetails(false),
        includeOsm ? fetchOsmMasjids(lat, lng, safeRadius * 1000) : Promise.resolve([]),
      ]);

      // Filter DB masjids within requested radius (no 3-5 cap: returns ALL masjids in the area!)
      const dbWithinRadius = dbMasjids.filter(
        (m) => haversineKm(lat, lng, m.lat, m.lng) <= safeRadius
      );

      // Deduplicate OSM masjids within 95m of any verified DB masjid
      const uniqueOsm = osmMasjids.filter((om) => {
        if (haversineKm(lat, lng, om.lat, om.lng) > safeRadius) return false;
        return !dbWithinRadius.some((dm) => haversineKm(dm.lat, dm.lng, om.lat, om.lng) < 0.095);
      });

      res.json({
        masjids: [...dbWithinRadius, ...uniqueOsm],
        meta: {
          databaseCount: dbWithinRadius.length,
          liveOsmCount: uniqueOsm.length,
          totalCount: dbWithinRadius.length + uniqueOsm.length,
          radiusKm: safeRadius,
        },
      });
    } catch (error) {
      console.error('Discover API failed:', error);
      res.status(500).json({ error: 'Failed to discover masjids for this area.' });
    }
  });

  app.get('/api/masjids/search', async (req, res) => {
    try {
      const q = String(req.query['q'] ?? '').trim();
      if (!q || q.length < 2) {
        const all = await getAllMasjidsWithDetails(false);
        res.json({ masjids: all, places: [] });
        return;
      }

      const dbMatches = await searchMasjidsInDb(q);

      // Also search Indian areas / cities / PIN codes via Nominatim (allowlisted host)
      let places: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }> = [];
      try {
        const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=5&addressdetails=1&q=${encodeURIComponent(
          q
        )}`;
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

      res.json({ masjids: dbMatches, places });
    } catch (error) {
      console.error('Search API failed:', error);
      res.status(500).json({ error: 'Failed to search masjids.' });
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
        res.json({ area: 'Current Location', city: 'India' });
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
        'Current Area';
      const city = addr['city'] || addr['state_district'] || addr['state'] || 'India';
      res.json({ area, city });
    } catch {
      res.json({ area: 'Current Area', city: 'India' });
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
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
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

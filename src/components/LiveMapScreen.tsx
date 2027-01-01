import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowRight,
  Building2,
  Crosshair,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Route,
  Search,
  X,
} from 'lucide-react';
import {
  AppMode,
  EnrichedMasjid,
  MasjidRecord,
  PrayerName,
  RouteWaypoint,
  UserLocationState,
} from '../types/masjid';
import { formatDistanceKm, haversineDistanceKm } from '../utils/geo';
import {
  detectCurrentActivePrayer,
  evaluateMosqueJamaatStatus,
  getCalculatedIndiaTimetable,
  selectBestMasjidPrayer,
} from '../utils/prayerEngine';
import {
  estimateWalkMinutes,
  formatTime12h,
  minutesToTime24,
  timeToMinutes,
} from '../utils/time';
import {
  buildGoogleMapsDirectionsUrl,
  fetchNearbyOsmMasjids,
  mergeNearbyMasjids,
  NearbyMasjidItem,
  NearbyRadiusKm,
  RawOsmMasjid,
} from '../utils/nearbyMasjidFinder';
import { DrivingSimulatorBar } from './DrivingSimulatorBar';
import { NearbyMasjidListPanel } from './NearbyMasjidListPanel';

interface LiveMapScreenProps {
  userLocation: UserLocationState;
  masjids: EnrichedMasjid[];
  allDbMasjids?: EnrichedMasjid[];
  activePrayer: PrayerName;
  currentTime: string;
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  radiusKm: number;
  onChangeRadius: (km: number) => void;
  passedHideThresholdKm: 0.5 | 1 | 2;
  onChangePassedHideThreshold: (km: 0.5 | 1 | 2) => void;
  routeWaypoints: RouteWaypoint[];
  routeProgress: number;
  isSimulating: boolean;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onResetRoute: () => void;
  onSeekRoute: (progress: number) => void;
  onRequestRealGps: () => void;
  onOpenLocationPicker?: () => void;
  gpsUnavailable?: boolean;
  gpsStatusMessage: string | null;
  nextHighwayMasjid: EnrichedMasjid | null;
  onOpenDetails: (masjid: EnrichedMasjid) => void;
}

interface CorridorMasjidRaw extends MasjidRecord {
  routeKmFromStart: number;
  routeEtaMin: number;
  routeDetourKm: number;
}

interface ActiveCorridorRoute {
  from: { lat: number; lng: number; label: string };
  to: { lat: number; lng: number; label: string };
  totalDistanceKm: number;
  totalDurationMin: number;
  polyline: Array<[number, number]>;
  rawMasjids: CorridorMasjidRaw[];
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDurationHrMin(totalMin: number): string {
  if (totalMin < 60) return `${totalMin} min`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

// 1) City mode filters: 0.5 km | 1 km | 2 km | 5 km | All
const CITY_RADIUS_FILTERS = [
  { label: '0.5 km', value: 0.5 },
  { label: '1 km', value: 1 },
  { label: '2 km', value: 2 },
  { label: '5 km', value: 5 },
  { label: 'All', value: 25 },
];

// 2) Highway mode filters: 5 km | 10 km | My Route
const HIGHWAY_RADIUS_FILTERS = [
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
];

const QUICK_DESTINATIONS = ['Bengaluru', 'Vijayawada', 'Mumbai', 'Pune', 'Chennai'];

function buildNearbyMasjidPopupHtml(item: NearbyMasjidItem): string {
  const safeName = escapeHtml(item.name || 'Local Masjid');
  const safeDist = escapeHtml(item.distanceLabel);
  const safeAddress = item.address ? escapeHtml(item.address) : '';
  const directionsUrl = escapeHtml(buildGoogleMapsDirectionsUrl(item.lat, item.lng));

  let timingsHtml = '';
  if (item.hasActualTimings && item.actualTimings) {
    const slots: Array<{ label: string; value?: string }> = [
      { label: 'Fajr', value: item.actualTimings.Fajr },
      { label: 'Dhuhr', value: item.actualTimings.Dhuhr },
      { label: 'Asr', value: item.actualTimings.Asr },
      { label: 'Maghrib', value: item.actualTimings.Maghrib },
      { label: 'Isha', value: item.actualTimings.Isha },
    ].filter((s) => Boolean(s.value));

    if (slots.length > 0) {
      const cells = slots
        .map(
          (s) => `
            <div style="background:#F6F2E9;border:1px solid #DCE4DF;border-radius:8px;padding:4px 3px;text-align:center;">
              <div style="font-size:9px;font-weight:700;color:#55635C;">${escapeHtml(s.label)}</div>
              <div style="font-size:10px;font-weight:800;color:#063B2C;font-family:'JetBrains Mono',monospace;">${escapeHtml(
                formatTime12h(s.value!)
              )}</div>
            </div>
          `
        )
        .join('');

      timingsHtml = `
        <div style="margin-top:10px;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#063B2C;margin-bottom:5px;">
            Prayer Timings
          </div>
          <div style="display:grid;grid-template-columns:repeat(${Math.min(
            slots.length,
            5
          )},minmax(0,1fr));gap:4px;">
            ${cells}
          </div>
        </div>
      `;
    }
  }

  return `
    <div style="padding:12px 13px;font-family:'Plus Jakarta Sans',sans-serif;" dir="ltr">
      <div style="display:flex;align-items:flex-start;gap:8px;padding-right:18px;">
        <span style="font-size:18px;line-height:1.1;flex-shrink:0;">🕌</span>
        <div style="min-width:0;flex:1;">
          <div style="font-size:13.5px;font-weight:800;line-height:1.25;color:#141A17;word-break:break-word;">
            ${safeName}
          </div>
          <div style="margin-top:3px;font-size:11px;font-weight:700;color:#063B2C;">
            ${safeDist} away
          </div>
        </div>
      </div>
      ${
        safeAddress
          ? `<div style="margin-top:7px;font-size:11px;line-height:1.35;color:#55635C;">${safeAddress}</div>`
          : ''
      }
      ${timingsHtml}
      <div style="margin-top:11px;">
        <a
          href="${directionsUrl}"
          target="_blank"
          rel="noopener noreferrer"
          style="display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:8px 10px;border-radius:10px;background:#063B2C;color:#ffffff;font-size:12px;font-weight:700;text-decoration:none;box-sizing:border-box;"
        >
          <span>Get Directions</span>
        </a>
      </div>
    </div>
  `;
}

export const LiveMapScreen: React.FC<LiveMapScreenProps> = ({
  userLocation,
  masjids,
  allDbMasjids,
  activePrayer,
  currentTime,
  mode,
  onChangeMode,
  radiusKm,
  onChangeRadius,
  passedHideThresholdKm,
  onChangePassedHideThreshold,
  routeWaypoints,
  routeProgress,
  isSimulating,
  onTogglePlay,
  onStepForward,
  onResetRoute,
  onSeekRoute,
  onRequestRealGps,
  onOpenLocationPicker,
  gpsUnavailable = false,
  gpsStatusMessage,
  nextHighwayMasjid,
  onOpenDetails,
}) => {
  const mapWrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const masjidLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const pendingOpenPopupIdRef = useRef<string | null>(null);
  const lastOsmQueryRef = useRef<{ lat: number; lng: number; radiusKm: NearbyRadiusKm } | null>(null);
  const selectedRouteLineRef = useRef<L.Polyline | null>(null);
  const corridorLineRef = useRef<L.Polyline | null>(null);
  const corridorEndMarkersRef = useRef<L.LayerGroup | null>(null);

  const [viewType, setViewType] = useState<'map' | 'list'>('map');
  const [followUser, setFollowUser] = useState(true);
  const [pinnedMasjidId, setPinnedMasjidId] = useState<string | null>(null);
  const [selectedNearbyId, setSelectedNearbyId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSimulator, setShowSimulator] = useState(false);

  // Dedicated Nearby Masjid Finder state (Overpass API + 2 / 5 / 10 KM search radius)
  const [finderRadiusKm, setFinderRadiusKm] = useState<NearbyRadiusKm>(() =>
    radiusKm === 2 || radiusKm === 5 || radiusKm === 10 ? radiusKm : 5
  );
  const [osmMasjids, setOsmMasjids] = useState<RawOsmMasjid[]>([]);
  const [osmLoading, setOsmLoading] = useState<boolean>(false);
  const [osmError, setOsmError] = useState<string | null>(null);
  const [osmRetryTick, setOsmRetryTick] = useState<number>(0);

  // My Route state (Highway mode -> My Route, e.g. Hyderabad to Bengaluru)
  const [myRouteOpen, setMyRouteOpen] = useState(false);
  const [myRouteEditing, setMyRouteEditing] = useState(true);
  const [routeFromInput, setRouteFromInput] = useState('');
  const [routeToInput, setRouteToInput] = useState('');
  const [corridorLoading, setCorridorLoading] = useState(false);
  const [corridorError, setCorridorError] = useState<string | null>(null);
  const [activeCorridor, setActiveCorridor] = useState<ActiveCorridorRoute | null>(null);

  // Live driving route polyline to the currently selected Masjid
  const [selectedMasjidPath, setSelectedMasjidPath] = useState<{
    masjidId: string;
    polyline: Array<[number, number]>;
    distanceKm: number;
    durationMin: number;
  } | null>(null);

  // Sync finderRadiusKm when user clicks 2 km / 5 km / 10 km in existing mode filter pills
  useEffect(() => {
    if (radiusKm === 2 || radiusKm === 5 || radiusKm === 10) {
      setFinderRadiusKm(radiusKm);
    }
  }, [radiusKm]);

  // Fetch ALL nearby Masjids from Overpass API ONLY when selected location or search radius changes (never on zoom/pan/drag)
  useEffect(() => {
    const prev = lastOsmQueryRef.current;
    const isRetry = osmRetryTick > 0;
    if (
      !isRetry &&
      prev &&
      prev.radiusKm === finderRadiusKm &&
      haversineDistanceKm(prev.lat, prev.lng, userLocation.lat, userLocation.lng) < 0.08
    ) {
      return;
    }

    let cancelled = false;
    setOsmLoading(true);
    setOsmError(null);
    lastOsmQueryRef.current = {
      lat: userLocation.lat,
      lng: userLocation.lng,
      radiusKm: finderRadiusKm,
    };

    void fetchNearbyOsmMasjids(userLocation.lat, userLocation.lng, finderRadiusKm, {
      forceRefresh: isRetry,
    }).then((res) => {
      if (cancelled) return;
      setOsmLoading(false);
      if (!res.ok) {
        setOsmError('Unable to load nearby Masjids right now. Please try again.');
        return;
      }
      setOsmMasjids(res.items);
    });

    return () => {
      cancelled = true;
    };
  }, [userLocation.lat, userLocation.lng, finderRadiusKm, osmRetryTick]);

  const handleChangeFinderRadius = (nextRadius: NearbyRadiusKm) => {
    setFinderRadiusKm(nextRadius);
    onChangeRadius(nextRadius);
  };

  const formatPrayerLabel = (p: PrayerName) => (p === 'Asr' ? 'Asar' : p);

  // Enrich My Route corridor masjids dynamically with exact prayer time at arrival & current time
  const corridorEnrichedMasjids = useMemo<EnrichedMasjid[]>(() => {
    if (!activeCorridor) return [];
    const nowMin = timeToMinutes(currentTime);

    return activeCorridor.rawMasjids.map((m) => {
      const arrivalTime24 = minutesToTime24(nowMin + m.routeEtaMin);
      const localTimetable = getCalculatedIndiaTimetable(m.lat, m.lng);
      // Compute prayer active at the traveler's arrival time at this highway Masjid
      const arrivalPrayerInfo = detectCurrentActivePrayer(arrivalTime24, localTimetable);
      const { prayer: displayPrayer } = selectBestMasjidPrayer(
        arrivalTime24,
        arrivalPrayerInfo.prayer,
        m.timings,
        10
      );
      const rawSlot = m.timings[displayPrayer] ?? {
        azaan: null,
        jamaat: null,
        isVerified: false,
      };
      // Never fabricate approximate timings: show only actual Masjid timings if available
      const isEstimatedTiming = !rawSlot.jamaat && !rawSlot.azaan;
      const selectedTiming = rawSlot;

      const jamaatStatus = evaluateMosqueJamaatStatus(
        arrivalTime24,
        selectedTiming.jamaat,
        0,
        15,
        10
      );

      const straightDist = haversineDistanceKm(userLocation.lat, userLocation.lng, m.lat, m.lng);
      return {
        ...m,
        straightDistanceKm: straightDist,
        distanceKm: m.routeKmFromStart,
        isRoadDistance: true,
        driveEtaMin: m.routeEtaMin,
        walkEtaMin: estimateWalkMinutes(m.routeKmFromStart),
        bearingDeg: 0,
        isAhead: true,
        isBehind: false,
        displayPrayer,
        selectedTiming,
        jamaatStatus,
        isEstimatedTiming,
        routeKmFromStart: m.routeKmFromStart,
        routeEtaMin: m.routeEtaMin,
        routeDetourKm: m.routeDetourKm,
      };
    });
  }, [activeCorridor, currentTime, userLocation.lat, userLocation.lng]);

  const isMyRouteActive = mode === 'highway' && Boolean(activeCorridor);

  const sourceMasjids = useMemo(
    () => (isMyRouteActive ? corridorEnrichedMasjids : masjids),
    [isMyRouteActive, corridorEnrichedMasjids, masjids]
  );

  const filteredMasjids = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return sourceMasjids;
    return sourceMasjids.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.area.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q)
    );
  }, [sourceMasjids, searchTerm]);

  // Existing prayer-time Masjids lookup for preserving prayer badges & 50m duplicate merging
  const existingDbEnriched = useMemo(() => {
    const pool = allDbMasjids && allDbMasjids.length > 0 ? allDbMasjids : masjids;
    return pool.filter((m) => m.source !== 'osm');
  }, [allDbMasjids, masjids]);

  const enrichedDbById = useMemo(() => {
    const map = new Map<string, EnrichedMasjid>();
    for (const m of existingDbEnriched) {
      map.set(m.id, m);
    }
    return map;
  }, [existingDbEnriched]);

  // Merged, deduplicated (<= 50m), nearest-first Nearby Masjids (includes EVERY OSM Masjid even without prayer timings!)
  // Respects 0.5 km / 1 km if selected in City mode pills, otherwise uses the Nearby Radius dropdown (2 / 5 / 10 KM)
  const effectiveNearbyRadiusKm =
    mode === 'city' && (radiusKm === 0.5 || radiusKm === 1) ? radiusKm : finderRadiusKm;

  const nearbyMasjidItems = useMemo<NearbyMasjidItem[]>(() => {
    const merged = mergeNearbyMasjids(
      userLocation.lat,
      userLocation.lng,
      effectiveNearbyRadiusKm,
      existingDbEnriched,
      osmMasjids
    );
    const q = searchTerm.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q)
    );
  }, [userLocation.lat, userLocation.lng, effectiveNearbyRadiusKm, existingDbEnriched, osmMasjids, searchTerm]);

  const handleViewNearbyOnMap = (item: NearbyMasjidItem) => {
    setSelectedNearbyId(item.id);
    if (item.matchedRecord) {
      setPinnedMasjidId(item.id);
    } else {
      setPinnedMasjidId(null);
    }
    setFollowUser(false);

    if (viewType !== 'map') {
      pendingOpenPopupIdRef.current = item.id;
      setViewType('map');
      return;
    }

    const map = mapRef.current;
    if (map) {
      map.setView([item.lat, item.lng], Math.max(map.getZoom(), 17), { animate: true });
      const marker = markersByIdRef.current.get(item.id);
      if (marker) {
        marker.openPopup();
      } else {
        pendingOpenPopupIdRef.current = item.id;
      }
    }

    if (window.innerWidth < 1024 && mapWrapperRef.current) {
      mapWrapperRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Bottom featured card reflects clicked Masjid
  const featuredMasjid = useMemo(() => {
    if (pinnedMasjidId) {
      const found = filteredMasjids.find((m) => m.id === pinnedMasjidId);
      if (found) return found;
    }
    if (mode === 'highway' && !isMyRouteActive && nextHighwayMasjid) {
      const matchInFiltered = filteredMasjids.find((m) => m.id === nextHighwayMasjid.id);
      if (matchInFiltered) return matchInFiltered;
    }
    return filteredMasjids[0] ?? null;
  }, [filteredMasjids, pinnedMasjidId, mode, isMyRouteActive, nextHighwayMasjid]);

  const handleFindMyRoute = async (overrideTo?: string) => {
    const destination = (overrideTo ?? routeToInput).trim();
    const originText = routeFromInput.trim();
    if (!destination) {
      setCorridorError('Enter your destination city (e.g. Bengaluru).');
      return;
    }

    setCorridorLoading(true);
    setCorridorError(null);
    try {
      const res = await fetch('/api/route/corridor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromQuery: originText || undefined,
          fromLat: userLocation.lat,
          fromLng: userLocation.lng,
          toQuery: destination,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        from?: { lat: number; lng: number; label: string };
        to?: { lat: number; lng: number; label: string };
        totalDistanceKm?: number;
        totalDurationMin?: number;
        polyline?: Array<[number, number]>;
        masjids?: CorridorMasjidRaw[];
      };

      if (!res.ok || !data.from || !data.to || !data.polyline) {
        setCorridorError(data.error || 'Could not calculate this route. Please check city names.');
        return;
      }

      setActiveCorridor({
        from: data.from,
        to: data.to,
        totalDistanceKm: data.totalDistanceKm ?? 0,
        totalDurationMin: data.totalDurationMin ?? 0,
        polyline: data.polyline,
        rawMasjids: data.masjids ?? [],
      });
      setRouteToInput(destination);
      setMyRouteEditing(false);
      setPinnedMasjidId(data.masjids?.[0]?.id ?? null);
      setFollowUser(false);
    } catch {
      setCorridorError('Network error while fetching route. Please try again.');
    } finally {
      setCorridorLoading(false);
    }
  };

  // Whenever the user clicks/selects a Masjid, fetch the exact driving road route to that Masjid
  useEffect(() => {
    const target = pinnedMasjidId
      ? filteredMasjids.find((m) => m.id === pinnedMasjidId) ?? null
      : null;

    if (!target) {
      setSelectedMasjidPath(null);
      return;
    }

    let cancelled = false;
    const fromLat = isMyRouteActive && activeCorridor ? activeCorridor.from.lat : userLocation.lat;
    const fromLng = isMyRouteActive && activeCorridor ? activeCorridor.from.lng : userLocation.lng;

    fetch('/api/route/path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromLat,
        fromLng,
        toLat: target.lat,
        toLng: target.lng,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            polyline?: Array<[number, number]>;
            distanceKm?: number;
            durationMin?: number;
          } | null
        ) => {
          if (cancelled || !data?.polyline?.length) return;
          setSelectedMasjidPath({
            masjidId: target.id,
            polyline: data.polyline,
            distanceKm: data.distanceKm ?? target.distanceKm,
            durationMin: data.durationMin ?? target.driveEtaMin,
          });
        }
      )
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    pinnedMasjidId,
    isMyRouteActive,
    activeCorridor,
    userLocation.lat,
    userLocation.lng,
    filteredMasjids,
  ]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (viewType !== 'map') return;
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [userLocation.lat, userLocation.lng],
      zoom: mode === 'highway' ? 12 : 14,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);

    const routeCoords = routeWaypoints.map((w) => [w.lat, w.lng] as L.LatLngExpression);
    L.polyline(routeCoords, {
      color: '#063B2C',
      weight: 2.5,
      opacity: 0.2,
      dashArray: '6 8',
    }).addTo(map);

    corridorEndMarkersRef.current = L.layerGroup().addTo(map);
    masjidLayerRef.current = L.layerGroup().addTo(map);

    map.on('dragstart', () => setFollowUser(false));
    mapRef.current = map;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapContainerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      radiusCircleRef.current = null;
      masjidLayerRef.current = null;
      selectedRouteLineRef.current = null;
      corridorLineRef.current = null;
      corridorEndMarkersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewType]);

  useEffect(() => {
    if (isSimulating) {
      setFollowUser(true);
      setShowSimulator(true);
    }
  }, [isSimulating]);

  // Render full My Route Corridor polyline & Start/End markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (corridorLineRef.current && map.hasLayer(corridorLineRef.current)) {
      map.removeLayer(corridorLineRef.current);
      corridorLineRef.current = null;
    }
    corridorEndMarkersRef.current?.clearLayers();

    if (isMyRouteActive && activeCorridor && activeCorridor.polyline.length >= 2) {
      corridorLineRef.current = L.polyline(activeCorridor.polyline, {
        color: '#063B2C',
        weight: 5,
        opacity: 0.78,
      }).addTo(map);

      const mkBadge = (label: string, bg: string) =>
        L.divIcon({
          className: '',
          iconSize: [110, 28],
          iconAnchor: [55, 14],
          html: `<div style="background:${bg};color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:9999px;text-align:center;box-shadow:0 3px 10px rgba(0,0,0,0.25);white-space:nowrap;border:2px solid #fff;">${escapeHtml(
            label
          )}</div>`,
        });

      if (corridorEndMarkersRef.current) {
        L.marker([activeCorridor.from.lat, activeCorridor.from.lng], {
          icon: mkBadge(`Start: ${activeCorridor.from.label}`, '#063B2C'),
          zIndexOffset: 900,
        }).addTo(corridorEndMarkersRef.current);

        L.marker([activeCorridor.to.lat, activeCorridor.to.lng], {
          icon: mkBadge(`Dest: ${activeCorridor.to.label}`, '#9A6B16'),
          zIndexOffset: 900,
        }).addTo(corridorEndMarkersRef.current);
      }

      map.fitBounds(corridorLineRef.current.getBounds(), { padding: [48, 48] });
    }
  }, [isMyRouteActive, activeCorridor, viewType]);

  // Update User Marker, Radius Circle & Active Route Line to Selected Masjid
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const latLng: L.LatLngExpression = [userLocation.lat, userLocation.lng];
    const rot = Math.round(userLocation.headingDeg);

    const userIcon = L.divIcon({
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      html: `
        <div class="nr-user-marker" title="Your live GPS location">
          <div class="nr-user-pulse"></div>
          <div style="position:absolute;inset:0;transform:rotate(${rot}deg);display:flex;align-items:center;justify-content:center;">
            <div class="nr-user-heading"></div>
          </div>
          <div class="nr-user-core"></div>
        </div>
      `,
    });

    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker(latLng, { icon: userIcon, zIndexOffset: 1000 }).addTo(map);
    } else {
      userMarkerRef.current.setLatLng(latLng);
      userMarkerRef.current.setIcon(userIcon);
    }

    if (!isMyRouteActive && radiusKm <= 10) {
      const meters = radiusKm * 1000;
      if (!radiusCircleRef.current) {
        radiusCircleRef.current = L.circle(latLng, {
          radius: meters,
          color: '#063B2C',
          weight: 1.5,
          opacity: 0.45,
          dashArray: '6 6',
          fillColor: '#063B2C',
          fillOpacity: 0.05,
          interactive: false,
        }).addTo(map);
      } else {
        radiusCircleRef.current.setLatLng(latLng);
        radiusCircleRef.current.setRadius(meters);
        if (!map.hasLayer(radiusCircleRef.current)) radiusCircleRef.current.addTo(map);
      }
    } else if (radiusCircleRef.current && map.hasLayer(radiusCircleRef.current)) {
      map.removeLayer(radiusCircleRef.current);
    }

    // Draw road route polyline to the selected Masjid!
    if (selectedMasjidPath && selectedMasjidPath.polyline.length >= 2) {
      if (!selectedRouteLineRef.current) {
        selectedRouteLineRef.current = L.polyline(selectedMasjidPath.polyline, {
          color: isMyRouteActive ? '#D97706' : '#063B2C',
          weight: 4.5,
          opacity: 0.92,
          dashArray: isMyRouteActive ? undefined : '8 6',
        }).addTo(map);
      } else {
        selectedRouteLineRef.current.setLatLngs(selectedMasjidPath.polyline);
        selectedRouteLineRef.current.setStyle({
          color: isMyRouteActive ? '#D97706' : '#063B2C',
          dashArray: isMyRouteActive ? undefined : '8 6',
        });
        if (!map.hasLayer(selectedRouteLineRef.current)) selectedRouteLineRef.current.addTo(map);
      }
    } else if (selectedRouteLineRef.current && map.hasLayer(selectedRouteLineRef.current)) {
      map.removeLayer(selectedRouteLineRef.current);
    }

    if (followUser && !isMyRouteActive) {
      map.panTo(latLng, { animate: true, duration: 0.4 });
    }
  }, [userLocation, mode, radiusKm, followUser, isMyRouteActive, selectedMasjidPath]);

  // Render interactive Masjid markers:
  // - In My Route corridor mode: preserve corridor prayer-time markers
  // - In Nearby Map mode: render EVERY nearby Masjid (existing prayer-time markers merged <= 50m + dedicated 🕌 OSM markers) with clean Information Popups
  useEffect(() => {
    const layer = masjidLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    markersByIdRef.current.clear();

    if (isMyRouteActive) {
      const activeSelectedId = featuredMasjid?.id ?? pinnedMasjidId;
      filteredMasjids.forEach((m) => {
        const isSelected = m.id === activeSelectedId;
        const hasRealTiming = Boolean(!m.isEstimatedTiming && (m.selectedTiming.jamaat || m.selectedTiming.azaan));
        let icon: L.DivIcon;

        if (hasRealTiming) {
          const statusClass =
            m.jamaatStatus.code === 'happening_now'
              ? 'status-now'
              : m.jamaatStatus.code === 'starting_soon'
              ? 'status-soon'
              : m.jamaatStatus.code === 'upcoming'
              ? 'status-upcoming'
              : 'status-passed';

          const pShort = formatPrayerLabel(m.displayPrayer ?? activePrayer);
          const actualTime = m.selectedTiming.jamaat || m.selectedTiming.azaan;
          const badgeLabel = actualTime
            ? `${pShort} ${formatTime12h(actualTime)}`
            : formatDistanceKm(m.distanceKm);

          icon = L.divIcon({
            className: '',
            iconSize: [132, 38],
            iconAnchor: [66, 38],
            html: `
              <div class="nr-masjid-pin-wrap ${statusClass} ${isSelected ? 'is-selected' : ''}" dir="ltr" title="${escapeHtml(
                m.name
              )} — ${escapeHtml(badgeLabel)}">
                <div class="nr-masjid-pin-badge">
                  <span aria-hidden="true">🕌</span>
                  <span>${escapeHtml(badgeLabel)}</span>
                </div>
                <div class="nr-masjid-pin-tip"></div>
              </div>
            `,
          });
        } else {
          // Corridor Masjid without prayer timings: clean mosque icon only (no fake/approximate times)
          icon = L.divIcon({
            className: '',
            iconSize: [36, 42],
            iconAnchor: [18, 42],
            popupAnchor: [0, -38],
            html: `
              <div class="nr-osm-masjid-pin ${isSelected ? 'is-selected' : ''}" dir="ltr" title="${escapeHtml(
                m.name
              )} (${escapeHtml(formatDistanceKm(m.distanceKm))})">
                <div class="nr-osm-masjid-circle" aria-label="${escapeHtml(m.name)}">🕌</div>
                <div class="nr-osm-masjid-tip"></div>
              </div>
            `,
          });
        }

        const marker = L.marker([m.lat, m.lng], {
          icon,
          zIndexOffset: isSelected ? 950 : hasRealTiming ? 700 : 580,
        });

        const popupItem: NearbyMasjidItem = {
          id: m.id,
          name: m.name || 'Local Masjid',
          lat: m.lat,
          lng: m.lng,
          distanceKm: m.distanceKm,
          distanceLabel: formatDistanceKm(m.distanceKm),
          address: (m.address || [m.area, m.city].filter(Boolean).join(', ')).trim(),
          hasActualTimings: hasRealTiming,
          actualTimings: hasRealTiming
            ? {
                Fajr: m.timings.Fajr?.jamaat || m.timings.Fajr?.azaan || undefined,
                Dhuhr: m.timings.Zohar?.jamaat || m.timings.Zohar?.azaan || undefined,
                Asr: m.timings.Asr?.jamaat || m.timings.Asr?.azaan || undefined,
                Maghrib: m.timings.Maghrib?.jamaat || m.timings.Maghrib?.azaan || undefined,
                Isha: m.timings.Isha?.jamaat || m.timings.Isha?.azaan || undefined,
              }
            : null,
          mergedWithPrayerMarker: false,
          source: m.source === 'osm' ? 'osm' : 'database',
        };
        marker.bindPopup(buildNearbyMasjidPopupHtml(popupItem), {
          maxWidth: 280,
          minWidth: 235,
          className: 'nr-masjid-popup',
          autoPanPadding: [24, 24],
        });

        marker.on('click', () => {
          setPinnedMasjidId(m.id);
          setFollowUser(false);
          mapRef.current?.panTo([m.lat, m.lng], { animate: true, duration: 0.35 });
        });

        marker.addTo(layer);
        markersByIdRef.current.set(m.id, marker);
      });
      return;
    }

    const activeSelectedId = selectedNearbyId ?? pinnedMasjidId;

    nearbyMasjidItems.forEach((item) => {
      const isSelected = item.id === activeSelectedId;
      const enrichedDb = enrichedDbById.get(item.id);
      let icon: L.DivIcon;

      if (item.hasActualTimings && enrichedDb) {
        // Existing prayer-time marker (including merged <= 50m OSM matches) — preserves status colors + mosque icon
        const statusClass =
          enrichedDb.jamaatStatus.code === 'happening_now'
            ? 'status-now'
            : enrichedDb.jamaatStatus.code === 'starting_soon'
            ? 'status-soon'
            : enrichedDb.jamaatStatus.code === 'upcoming'
            ? 'status-upcoming'
            : 'status-passed';

        const pShort = formatPrayerLabel(enrichedDb.displayPrayer ?? activePrayer);
        const rawSlot = enrichedDb.timings[enrichedDb.displayPrayer ?? activePrayer];
        const actualTime = rawSlot?.jamaat || rawSlot?.azaan;
        const badgeLabel = actualTime
          ? `${pShort} ${formatTime12h(actualTime)}`
          : item.distanceLabel;

        icon = L.divIcon({
          className: '',
          iconSize: [134, 38],
          iconAnchor: [67, 38],
          html: `
            <div class="nr-masjid-pin-wrap ${statusClass} ${isSelected ? 'is-selected' : ''}" dir="ltr" title="${escapeHtml(
              item.name
            )} — ${escapeHtml(badgeLabel)}">
              <div class="nr-masjid-pin-badge">
                <span aria-hidden="true">🕌</span>
                <span>${escapeHtml(badgeLabel)}</span>
              </div>
              <div class="nr-masjid-pin-tip"></div>
            </div>
          `,
        });
      } else {
        // Dedicated 🕌 mosque icon marker for nearby Masjids without verified prayer timings
        icon = L.divIcon({
          className: '',
          iconSize: [36, 42],
          iconAnchor: [18, 42],
          popupAnchor: [0, -38],
          html: `
            <div class="nr-osm-masjid-pin ${isSelected ? 'is-selected' : ''}" dir="ltr" title="${escapeHtml(
              item.name
            )} (${escapeHtml(item.distanceLabel)})">
              <div class="nr-osm-masjid-circle" aria-label="${escapeHtml(item.name)}">🕌</div>
              <div class="nr-osm-masjid-tip"></div>
            </div>
          `,
        });
      }

      const marker = L.marker([item.lat, item.lng], {
        icon,
        zIndexOffset: isSelected ? 960 : item.hasActualTimings ? 720 : 580,
      });

      marker.bindPopup(buildNearbyMasjidPopupHtml(item), {
        maxWidth: 280,
        minWidth: 235,
        className: 'nr-masjid-popup',
        autoPanPadding: [24, 24],
      });

      marker.on('click', () => {
        setSelectedNearbyId(item.id);
        if (item.matchedRecord) {
          setPinnedMasjidId(item.id);
        } else {
          setPinnedMasjidId(null);
        }
        setFollowUser(false);
      });

      marker.addTo(layer);
      markersByIdRef.current.set(item.id, marker);
    });

    // If user clicked "View on Map" while switching from List view or before markers rendered, open popup now
    if (pendingOpenPopupIdRef.current) {
      const targetId = pendingOpenPopupIdRef.current;
      const targetItem = nearbyMasjidItems.find((x) => x.id === targetId);
      const targetMarker = markersByIdRef.current.get(targetId);
      if (targetItem && targetMarker && mapRef.current) {
        pendingOpenPopupIdRef.current = null;
        mapRef.current.setView([targetItem.lat, targetItem.lng], Math.max(mapRef.current.getZoom(), 17), {
          animate: true,
        });
        targetMarker.openPopup();
      }
    }
  }, [
    isMyRouteActive,
    filteredMasjids,
    nearbyMasjidItems,
    enrichedDbById,
    pinnedMasjidId,
    selectedNearbyId,
    featuredMasjid?.id,
    activePrayer,
    viewType,
  ]);

  return (
    <div className="relative flex min-h-[calc(100dvh-64px)] lg:h-[calc(100dvh-64px)] w-full flex-col lg:overflow-hidden bg-white dark:bg-[#081712]">
      {/* Top Nearby Masjids Header + Warm Cream Search Bar + Mode & Filters */}
      <div className="z-[520] shrink-0 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#081712]/95 px-4 pt-3 pb-2.5 backdrop-blur-md space-y-2.5">
        <div className="mx-auto max-w-6xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="min-w-0 truncate font-display-serif text-lg sm:text-xl font-bold tracking-tight text-[#141A17] dark:text-white">
              {isMyRouteActive && activeCorridor
                ? `${activeCorridor.from.label} → ${activeCorridor.to.label}`
                : 'Nearby Masjids'}
            </h1>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {onOpenLocationPicker && (
                <button
                  type="button"
                  onClick={onOpenLocationPicker}
                  title="Select location manually"
                  className="hidden sm:inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 py-1 text-[11px] font-bold text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5] cursor-pointer"
                >
                  <MapPin className="h-3 w-3 text-[#063B2C] dark:text-emerald-400" />
                  <span className="max-w-[120px] truncate">{userLocation.locality}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRequestRealGps}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  userLocation.source === 'gps'
                    ? 'bg-[#86EFAC] text-[#063B2C]'
                    : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300'
                }`}
              >
                {userLocation.source === 'gps' ? 'GPS Live' : 'Enable GPS'}
              </button>
              <div className="flex shrink-0 items-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewType('map')}
                  className={`flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-lg px-2 sm:px-2.5 text-xs font-semibold cursor-pointer ${
                    viewType === 'map'
                      ? 'bg-[#063B2C] text-white'
                      : 'text-[#55635C] dark:text-slate-300'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewType('list')}
                  className={`flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-lg px-2 sm:px-2.5 text-xs font-semibold cursor-pointer ${
                    viewType === 'list'
                      ? 'bg-[#063B2C] text-white'
                      : 'text-[#55635C] dark:text-slate-300'
                  }`}
                >
                  <List className="h-3.5 w-3.5 shrink-0" />
                  <span>List ({isMyRouteActive ? filteredMasjids.length : nearbyMasjidItems.length})</span>
                </button>
              </div>
            </div>
          </div>

          {/* Warm Cream Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#063B2C] dark:text-emerald-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isMyRouteActive
                  ? 'Filter Masjids along your route...'
                  : `Search Masjid or area (e.g., ${userLocation.locality})`
              }
              className="h-11 w-full rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#0F241D] pl-10 pr-9 text-sm text-[#141A17] dark:text-white placeholder:text-[#728078] focus:border-[#063B2C] focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#55635C] hover:text-[#141A17] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mode & Radius Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setMyRouteOpen(false);
                  setActiveCorridor(null);
                  setPinnedMasjidId(null);
                  onChangeMode('city');
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  mode === 'city'
                    ? 'bg-[#063B2C] text-white'
                    : 'text-[#55635C] dark:text-slate-300'
                }`}
              >
                <Building2 className="h-3 w-3" />
                <span>City</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeMode('highway');
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  mode === 'highway'
                    ? 'bg-[#063B2C] text-white'
                    : 'text-[#55635C] dark:text-slate-300'
                }`}
              >
                <Route className="h-3 w-3" />
                <span>Highway</span>
              </button>
            </div>

            {/* City: 0.5 km | 1 km | 2 km | 5 km | All  ---  Highway: 5 km | 10 km | My Route */}
            <div className="flex items-center gap-1 overflow-x-auto" dir="ltr">
              {mode === 'city' ? (
                CITY_RADIUS_FILTERS.map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => onChangeRadius(f.value)}
                    className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      radiusKm === f.value
                        ? 'bg-[#063B2C] text-white'
                        : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))
              ) : (
                <>
                  {HIGHWAY_RADIUS_FILTERS.map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => {
                        setMyRouteOpen(false);
                        setActiveCorridor(null);
                        onChangeRadius(f.value);
                      }}
                      className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        !myRouteOpen && !activeCorridor && radiusKm === f.value
                          ? 'bg-[#063B2C] text-white'
                          : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setMyRouteOpen(true);
                      if (!routeFromInput) {
                        setRouteFromInput(userLocation.city || userLocation.locality);
                      }
                      if (!activeCorridor) setMyRouteEditing(true);
                    }}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-3 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      myRouteOpen || activeCorridor
                        ? 'bg-[#063B2C] text-[#F3C46B]'
                        : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300 border border-[#C8D3CD] dark:border-emerald-800'
                    }`}
                  >
                    <Route className="h-3.5 w-3.5" />
                    <span>My Route</span>
                  </button>
                </>
              )}
            </div>

            <div className="hidden md:flex items-center gap-2 text-[11px] text-[#55635C] dark:text-slate-400">
              {!isMyRouteActive && (
                <label className="flex items-center gap-1">
                  <span>Hide passed &gt;</span>
                  <select
                    dir="ltr"
                    value={passedHideThresholdKm}
                    onChange={(e) =>
                      onChangePassedHideThreshold(Number(e.target.value) as 0.5 | 1 | 2)
                    }
                    className="h-7 rounded-lg border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-1.5 text-[11px] font-semibold text-[#141A17] dark:text-white cursor-pointer"
                  >
                    <option value={0.5}>0.5 km</option>
                    <option value={1}>1 km</option>
                    <option value={2}>2 km</option>
                  </select>
                </label>
              )}
              <button
                type="button"
                onClick={() => setShowSimulator((v) => !v)}
                className="rounded-lg border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-2.5 py-1 font-semibold text-[#063B2C] dark:text-emerald-300 cursor-pointer"
              >
                {showSimulator ? 'Hide Drive Bar' : 'Drive Simulator'}
              </button>
            </div>
          </div>

          {/* MY ROUTE PLANNER BAR (e.g. Hyderabad -> Bengaluru) */}
          {mode === 'highway' && (myRouteOpen || activeCorridor) && (
            <div className="rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9]/90 dark:bg-[#0F241D] p-3 space-y-2.5">
              {activeCorridor && !myRouteEditing ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#063B2C] text-[#F3C46B]">
                      <Route className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#141A17] dark:text-white">
                        {activeCorridor.from.label} &rarr; {activeCorridor.to.label}
                      </p>
                      <p className="text-[11px] text-[#55635C] dark:text-slate-300" dir="ltr">
                        {activeCorridor.totalDistanceKm} km &bull;{' '}
                        {formatDurationHrMin(activeCorridor.totalDurationMin)} &bull;{' '}
                        <span className="font-bold text-[#063B2C] dark:text-emerald-300">
                          {corridorEnrichedMasjids.length} Masjids on route
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMyRouteEditing(true)}
                      className="min-h-[32px] rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-white dark:bg-[#0C1F19] px-3 text-[11px] font-semibold text-[#063B2C] dark:text-emerald-300 cursor-pointer"
                    >
                      Change Route
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCorridor(null);
                        setMyRouteOpen(false);
                        setPinnedMasjidId(null);
                      }}
                      aria-label="Close My Route"
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-white dark:bg-[#0C1F19] text-[#55635C] hover:text-[#141A17] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleFindMyRoute();
                  }}
                  className="space-y-2"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="relative sm:col-span-4">
                      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#063B2C] dark:text-emerald-400" />
                      <input
                        type="text"
                        value={routeFromInput}
                        onChange={(e) => setRouteFromInput(e.target.value)}
                        placeholder={`From (${userLocation.city || 'Current Location'})`}
                        className="h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] pl-8 pr-3 text-xs text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                      />
                    </div>
                    <div className="relative sm:col-span-5">
                      <Navigation className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A6B16] dark:text-[#F3C46B]" />
                      <input
                        type="text"
                        value={routeToInput}
                        onChange={(e) => setRouteToInput(e.target.value)}
                        placeholder="To destination (e.g. Bengaluru, Mumbai)"
                        className="h-10 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] pl-8 pr-3 text-xs text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-1.5 sm:col-span-3">
                      <button
                        type="submit"
                        disabled={corridorLoading}
                        className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-bold text-white hover:bg-[#042C21] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        <span>{corridorLoading ? 'Finding...' : 'Show Route'}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeCorridor) {
                            setMyRouteEditing(false);
                          } else {
                            setMyRouteOpen(false);
                          }
                        }}
                        aria-label="Cancel route"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#55635C] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Quick highway destination chips */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#55635C] dark:text-slate-400 font-medium">Popular:</span>
                    {QUICK_DESTINATIONS.map((dest) => (
                      <button
                        key={dest}
                        type="button"
                        onClick={() => {
                          setRouteToInput(dest);
                          void handleFindMyRoute(dest);
                        }}
                        className="rounded-full border border-[#C8D3CD] dark:border-emerald-800 bg-white dark:bg-[#0C1F19] px-2.5 py-0.5 font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#063B2C] hover:text-white transition-colors cursor-pointer"
                      >
                        {dest}
                      </button>
                    ))}
                  </div>

                  {corridorError && (
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      {corridorError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area: Responsive Map + Synchronized Nearby Masjid List (side-by-side on desktop, stacked on mobile) OR Full List */}
      {viewType === 'map' ? (
        <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden pb-24 lg:pb-0">
          {/* Left / Top: Leaflet Map + Optional Verified Masjid Featured Card */}
          <div className="flex flex-1 flex-col lg:overflow-hidden">
            <div
              ref={mapWrapperRef}
              className="relative h-[46dvh] min-h-[290px] max-h-[420px] shrink-0 lg:shrink lg:h-auto lg:max-h-none lg:flex-1 overflow-hidden"
            >
              <div ref={mapContainerRef} className="h-full w-full" aria-label="Live Masjid Map" />

              {/* Subtle map loading overlay while Overpass API searches nearby Masjids */}
              {!isMyRouteActive && osmLoading && (
                <div
                  role="status"
                  className="pointer-events-none absolute left-3 top-3 z-[490] inline-flex items-center gap-2 rounded-full border border-[#C8D3CD] bg-white/95 dark:bg-[#0C1F19]/95 px-3.5 py-1.5 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 shadow-lg backdrop-blur-sm"
                >
                  <span className="h-3 w-3 rounded-full border-2 border-[#063B2C] dark:border-emerald-300 border-t-transparent animate-spin" />
                  <span>Finding nearby Masjids...</span>
                </div>
              )}

              {/* Map Right Controls */}
              <div className="absolute right-3 top-24 z-[470] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isMyRouteActive && corridorLineRef.current) {
                      mapRef.current?.fitBounds(corridorLineRef.current.getBounds(), {
                        padding: [48, 48],
                      });
                      return;
                    }
                    setFollowUser(true);
                    mapRef.current?.setView(
                      [userLocation.lat, userLocation.lng],
                      mode === 'highway' ? 12 : 14,
                      { animate: true }
                    );
                  }}
                  aria-label="Recenter map"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C8D3CD] bg-white/95 text-[#063B2C] shadow-md hover:bg-[#F6F2E9] cursor-pointer"
                >
                  <Crosshair className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  onClick={onRequestRealGps}
                  aria-label="Use live GPS"
                  className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-md cursor-pointer ${
                    userLocation.source === 'gps'
                      ? 'border-[#063B2C] bg-[#063B2C] text-white'
                      : 'border-[#C8D3CD] bg-white/95 text-[#063B2C]'
                  }`}
                >
                  <LocateFixed className="h-4.5 w-4.5" />
                </button>
              </div>

              {gpsStatusMessage && (
                <div className="pointer-events-none absolute right-14 top-36 z-[470] max-w-[240px] rounded-xl bg-[#063B2C] px-3 py-2 text-xs font-medium text-white shadow-lg">
                  {gpsStatusMessage}
                </div>
              )}

              {showSimulator && (
                <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[480] flex justify-center lg:justify-start">
                  <DrivingSimulatorBar
                    progress={routeProgress}
                    isPlaying={isSimulating}
                    userLocation={userLocation}
                    onTogglePlay={onTogglePlay}
                    onStepForward={onStepForward}
                    onReset={onResetRoute}
                    onSeek={onSeekRoute}
                  />
                </div>
              )}
            </div>

            {/* Existing Bottom Featured Masjid Card (shown for My Route or verified prayer-time Masjid selection) */}
            {featuredMasjid && (isMyRouteActive || featuredMasjid.source !== 'osm') && (
              <div className="screen-pattern-waves shrink-0 border-t border-[#DCE4DF] dark:border-emerald-900/60 px-4 py-3">
                <div className="mx-auto max-w-xl">
                  <div className="rounded-[18px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-3.5 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate font-display-serif text-sm sm:text-base font-bold text-[#141A17] dark:text-white">
                          🕌 {featuredMasjid.name}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-300" dir="ltr">
                          <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-white">
                            {formatDistanceKm(
                              selectedMasjidPath?.masjidId === featuredMasjid.id
                                ? selectedMasjidPath.distanceKm
                                : featuredMasjid.distanceKm
                            )}
                          </span>{' '}
                          &bull;{' '}
                          {isMyRouteActive
                            ? `${formatDurationHrMin(
                                selectedMasjidPath?.masjidId === featuredMasjid.id
                                  ? selectedMasjidPath.durationMin
                                  : featuredMasjid.driveEtaMin
                              )} drive`
                            : `${featuredMasjid.walkEtaMin} min walk`}
                          {!featuredMasjid.isEstimatedTiming && featuredMasjid.selectedTiming.jamaat && (
                            <>
                              {' '}
                              &bull; {formatPrayerLabel(featuredMasjid.displayPrayer ?? activePrayer)}{' '}
                              Jamaat{' '}
                              <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-emerald-300">
                                {formatTime12h(featuredMasjid.selectedTiming.jamaat)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      {featuredMasjid.isVerified && (
                        <span className="shrink-0 rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                          Verified
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <a
                        href={buildGoogleMapsDirectionsUrl(featuredMasjid.lat, featuredMasjid.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-semibold text-white hover:bg-[#042C21]"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>Get Directions</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenDetails(featuredMasjid)}
                        className="min-h-[40px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                      >
                        View Masjid
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right (Desktop) / Below Map (Mobile): Synchronized Nearby Masjid List */}
          {!isMyRouteActive && (
            <NearbyMasjidListPanel
              items={nearbyMasjidItems}
              selectedId={selectedNearbyId ?? pinnedMasjidId}
              radiusKm={finderRadiusKm}
              onChangeRadius={handleChangeFinderRadius}
              loading={osmLoading}
              errorMessage={osmError}
              onRetry={() => setOsmRetryTick((n) => n + 1)}
              gpsUnavailable={gpsUnavailable}
              locationLabel={`${userLocation.locality}${userLocation.city ? `, ${userLocation.city}` : ''}`}
              locationSource={userLocation.source}
              onRequestRealGps={onRequestRealGps}
              onOpenLocationPicker={onOpenLocationPicker}
              onViewOnMap={handleViewNearbyOnMap}
              onOpenMasjidDetails={(item) => {
                const enriched = enrichedDbById.get(item.id);
                if (enriched) {
                  onOpenDetails(enriched);
                }
              }}
            />
          )}
        </div>
      ) : (
        /* Full List View (My Route Corridor OR Nearby Masjid Finder List) */
        <div className="screen-pattern-waves flex-1 lg:overflow-y-auto p-4 pb-28 lg:pb-12">
          <div className="mx-auto max-w-3xl space-y-3">
            {!isMyRouteActive ? (
              <div className="overflow-hidden rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] shadow-xs">
                <NearbyMasjidListPanel
                  items={nearbyMasjidItems}
                  selectedId={selectedNearbyId ?? pinnedMasjidId}
                  radiusKm={finderRadiusKm}
                  onChangeRadius={handleChangeFinderRadius}
                  loading={osmLoading}
                  errorMessage={osmError}
                  onRetry={() => setOsmRetryTick((n) => n + 1)}
                  gpsUnavailable={gpsUnavailable}
                  locationLabel={`${userLocation.locality}${userLocation.city ? `, ${userLocation.city}` : ''}`}
                  locationSource={userLocation.source}
                  onRequestRealGps={onRequestRealGps}
                  onOpenLocationPicker={onOpenLocationPicker}
                  onViewOnMap={handleViewNearbyOnMap}
                  onOpenMasjidDetails={(item) => {
                    const enriched = enrichedDbById.get(item.id);
                    if (enriched) {
                      onOpenDetails(enriched);
                    }
                  }}
                  fullWidth
                />
              </div>
            ) : filteredMasjids.length === 0 ? (
              <div className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-8 text-center">
                <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                  No Masjids found in this view
                </p>
                <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400">
                  Expand your distance filter or plan a route in Highway &rarr; My Route.
                </p>
              </div>
            ) : (
              filteredMasjids.map((m, idx) => {
                const etaArrival =
                  typeof m.routeEtaMin === 'number'
                    ? formatTime12h(minutesToTime24(timeToMinutes(currentTime) + m.routeEtaMin))
                    : null;
                return (
                  <div
                    key={m.id}
                    className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedMasjidId(m.id);
                          setViewType('map');
                          setFollowUser(false);
                          window.setTimeout(() => {
                            mapRef.current?.panTo([m.lat, m.lng], { animate: true, duration: 0.4 });
                          }, 120);
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#063B2C] font-mono-tabular text-[10px] font-bold text-white">
                            {idx + 1}
                          </span>
                          <p className="truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                            🕌 {m.name}
                          </p>
                          {m.isVerified && (
                            <span className="shrink-0 rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                              Verified
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400" dir="ltr">
                          <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                            {formatDistanceKm(m.distanceKm)}
                          </span>{' '}
                          &bull; {formatDurationHrMin(m.driveEtaMin)} drive &bull; {m.area}
                          {etaArrival ? ` • Reach ~${etaArrival}` : ''}
                        </p>
                      </button>
                      {!m.isEstimatedTiming && m.selectedTiming.jamaat && (
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-[#55635C] dark:text-slate-400">
                            {formatPrayerLabel(m.displayPrayer ?? activePrayer)} Jamaat
                          </p>
                          <p
                            className="font-mono-tabular text-base font-bold text-[#063B2C] dark:text-emerald-300"
                            dir="ltr"
                          >
                            {formatTime12h(m.selectedTiming.jamaat)}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedMasjidId(m.id);
                          setViewType('map');
                          setFollowUser(false);
                        }}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 cursor-pointer"
                      >
                        <Route className="h-3.5 w-3.5" />
                        <span>View on Map</span>
                      </button>
                      <a
                        href={buildGoogleMapsDirectionsUrl(m.lat, m.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#063B2C] px-2.5 text-xs font-semibold text-white hover:bg-[#042C21]"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>Get Directions</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenDetails(m)}
                        className="min-h-[40px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-2.5 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

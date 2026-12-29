import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowRight,
  Building2,
  Clock,
  Crosshair,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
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
import { calculateLocationSolarTimes } from '../utils/solarIftar';
import {
  estimateDriveMinutes,
  estimateWalkMinutes,
  formatTime12h,
  minutesToTime24,
  timeToMinutes,
} from '../utils/time';
import { DrivingSimulatorBar } from './DrivingSimulatorBar';

interface LiveMapScreenProps {
  userLocation: UserLocationState;
  masjids: EnrichedMasjid[];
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

export const LiveMapScreen: React.FC<LiveMapScreenProps> = ({
  userLocation,
  masjids,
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
  gpsStatusMessage,
  nextHighwayMasjid,
  onOpenDetails,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const masjidLayerRef = useRef<L.LayerGroup | null>(null);
  const selectedRouteLineRef = useRef<L.Polyline | null>(null);
  const corridorLineRef = useRef<L.Polyline | null>(null);
  const corridorEndMarkersRef = useRef<L.LayerGroup | null>(null);

  const [viewType, setViewType] = useState<'map' | 'list'>('map');
  const [followUser, setFollowUser] = useState(true);
  const [pinnedMasjidId, setPinnedMasjidId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSimulator, setShowSimulator] = useState(false);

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

  const formatPrayerLabel = (p: PrayerName) => (p === 'Asr' ? 'Asar' : p);

  // Enrich My Route corridor masjids dynamically with exact prayer time at arrival & current time
  const corridorEnrichedMasjids = useMemo<EnrichedMasjid[]>(() => {
    if (!activeCorridor) return [];
    const nowMin = timeToMinutes(currentTime);

    return activeCorridor.rawMasjids.map((m) => {
      const arrivalTime24 = minutesToTime24(nowMin + m.routeEtaMin);
      const localTimetable = getCalculatedIndiaTimetable(m.lat, m.lng);
      const localSolar = calculateLocationSolarTimes(m.lat, m.lng, new Date());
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
      const solarFallbackStart =
        displayPrayer === 'Fajr'
          ? localSolar.fajr
          : displayPrayer === 'Zohar'
          ? localSolar.zohar
          : displayPrayer === 'Asr'
          ? localSolar.asr
          : displayPrayer === 'Maghrib'
          ? localSolar.maghrib
          : localSolar.isha;
      const isEstimatedTiming = !rawSlot.jamaat;
      const selectedTiming = isEstimatedTiming
        ? {
            azaan: rawSlot.azaan ?? solarFallbackStart,
            jamaat: minutesToTime24(
              timeToMinutes(solarFallbackStart) + (displayPrayer === 'Maghrib' ? 5 : 15)
            ),
            isVerified: false,
          }
        : rawSlot;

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

  // Clicking ANY Masjid pin updates BOTH the floating Highway card AND the bottom featured card!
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

  // Active card shown in the floating Highway banner — ALWAYS reflects clicked/selected Masjid!
  const activeHighwayCardMasjid = useMemo(() => {
    if (mode !== 'highway') return null;
    if (pinnedMasjidId) {
      const clicked = filteredMasjids.find((m) => m.id === pinnedMasjidId);
      if (clicked) return clicked;
    }
    if (isMyRouteActive) {
      return filteredMasjids[0] ?? null;
    }
    return nextHighwayMasjid ?? filteredMasjids[0] ?? null;
  }, [mode, pinnedMasjidId, filteredMasjids, isMyRouteActive, nextHighwayMasjid]);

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
      : mode === 'highway'
      ? activeHighwayCardMasjid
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
    activeHighwayCardMasjid?.id,
    mode,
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

  // Render interactive Masjid markers showing prayer time according to current/arrival time
  useEffect(() => {
    const layer = masjidLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const activeSelectedId = featuredMasjid?.id ?? pinnedMasjidId;

    filteredMasjids.forEach((m) => {
      const isSelected = m.id === activeSelectedId;
      const statusClass =
        m.jamaatStatus.code === 'happening_now'
          ? 'status-now'
          : m.jamaatStatus.code === 'starting_soon'
          ? 'status-soon'
          : m.jamaatStatus.code === 'upcoming'
          ? 'status-upcoming'
          : 'status-passed';

      const pShort = formatPrayerLabel(m.displayPrayer ?? activePrayer);
      const badgeLabel = m.selectedTiming.jamaat
        ? `${pShort} ${formatTime12h(m.selectedTiming.jamaat)}`
        : formatDistanceKm(m.distanceKm);

      const icon = L.divIcon({
        className: '',
        iconSize: [124, 38],
        iconAnchor: [62, 38],
        html: `
          <div class="nr-masjid-pin-wrap ${statusClass} ${isSelected ? 'is-selected' : ''}" dir="ltr" title="${escapeHtml(
            m.name
          )} — ${escapeHtml(badgeLabel)}">
            <div class="nr-masjid-pin-badge">
              <span>${escapeHtml(badgeLabel)}</span>
            </div>
            <div class="nr-masjid-pin-tip"></div>
          </div>
        `,
      });

      const marker = L.marker([m.lat, m.lng], {
        icon,
        zIndexOffset: isSelected ? 950 : 600,
      });

      marker.on('click', () => {
        setPinnedMasjidId(m.id);
        setFollowUser(false);
        mapRef.current?.panTo([m.lat, m.lng], { animate: true, duration: 0.35 });
      });

      marker.addTo(layer);
    });
  }, [filteredMasjids, pinnedMasjidId, featuredMasjid?.id, activePrayer]);

  const displayedRouteOriginLat =
    isMyRouteActive && activeCorridor ? activeCorridor.from.lat : userLocation.lat;
  const displayedRouteOriginLng =
    isMyRouteActive && activeCorridor ? activeCorridor.from.lng : userLocation.lng;

  const isPinnedInHighway = Boolean(
    pinnedMasjidId && activeHighwayCardMasjid && activeHighwayCardMasjid.id === pinnedMasjidId
  );

  const activeCardDistanceKm =
    activeHighwayCardMasjid && selectedMasjidPath?.masjidId === activeHighwayCardMasjid.id
      ? selectedMasjidPath.distanceKm
      : activeHighwayCardMasjid?.distanceKm ?? 0;

  const activeCardDriveMin =
    activeHighwayCardMasjid && selectedMasjidPath?.masjidId === activeHighwayCardMasjid.id
      ? selectedMasjidPath.durationMin
      : activeHighwayCardMasjid?.driveEtaMin ??
        estimateDriveMinutes(activeCardDistanceKm, mode);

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
                  <span>List ({filteredMasjids.length})</span>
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

      {/* Main Content Area: Map + Waves Bottom Card OR List */}
      {viewType === 'map' ? (
        <div className="flex flex-1 flex-col lg:overflow-hidden pb-24 lg:pb-0">
          <div className="relative h-[44dvh] min-h-[260px] max-h-[380px] shrink-0 lg:shrink lg:h-auto lg:max-h-none lg:flex-1 overflow-hidden">
            <div ref={mapContainerRef} className="h-full w-full" aria-label="Live Masjid Map" />

            {/* Highway / My Route Floating Card — Dynamically Updates Whenever Any Masjid Pin Is Selected! */}
            {mode === 'highway' && activeHighwayCardMasjid && (
              <div className="pointer-events-auto absolute left-3 top-3 z-[480] w-[calc(100%-4.5rem)] max-w-md rounded-2xl border border-[#C8D3CD] dark:border-emerald-800 bg-white/95 dark:bg-[#0C1F19]/95 p-3.5 shadow-xl backdrop-blur-md">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenDetails(activeHighwayCardMasjid)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-[11px] font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                      {isPinnedInHighway
                        ? isMyRouteActive
                          ? 'Selected Masjid on Your Route'
                          : 'Selected Highway Masjid'
                        : isMyRouteActive
                        ? 'Next Masjid on Your Route'
                        : 'Upcoming Highway Masjid Ahead'}
                    </p>
                    <h3 className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                      {activeHighwayCardMasjid.name}
                    </h3>
                    <p
                      className="mt-0.5 text-xs text-[#55635C] dark:text-slate-300"
                      dir="ltr"
                    >
                      <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-white">
                        {formatDistanceKm(activeCardDistanceKm)}
                      </span>{' '}
                      &bull; {formatDurationHrMin(activeCardDriveMin)} drive
                      {activeHighwayCardMasjid.area ? ` • ${activeHighwayCardMasjid.area}` : ''}
                    </p>
                    {isMyRouteActive && typeof activeHighwayCardMasjid.routeEtaMin === 'number' && (
                      <p
                        className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-[#063B2C] dark:text-emerald-300"
                        dir="ltr"
                      >
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>
                          Est. Arrival:{' '}
                          {formatTime12h(
                            minutesToTime24(
                              timeToMinutes(currentTime) + activeHighwayCardMasjid.routeEtaMin
                            )
                          )}
                        </span>
                      </p>
                    )}
                    {activeHighwayCardMasjid.contactPhone && (
                      <p
                        className="mt-0.5 flex items-center gap-1 text-[11px] text-[#55635C]"
                        dir="ltr"
                      >
                        <Phone className="h-3 w-3 shrink-0" />{' '}
                        <span>{activeHighwayCardMasjid.contactPhone}</span>
                      </p>
                    )}
                  </button>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-semibold text-[#55635C] dark:text-slate-400">
                      {formatPrayerLabel(activeHighwayCardMasjid.displayPrayer ?? activePrayer)}{' '}
                      {activeHighwayCardMasjid.isEstimatedTiming ? '(Est.)' : 'Jamaat'}
                    </p>
                    <p
                      className="font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-emerald-300"
                      dir="ltr"
                    >
                      {activeHighwayCardMasjid.selectedTiming.jamaat
                        ? formatTime12h(activeHighwayCardMasjid.selectedTiming.jamaat)
                        : 'N/A'}
                    </p>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${displayedRouteOriginLat},${displayedRouteOriginLng}&destination=${activeHighwayCardMasjid.lat},${activeHighwayCardMasjid.lng}&travelmode=driving`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 rounded-lg bg-[#063B2C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#042C21]"
                    >
                      <Navigation className="h-3 w-3" /> Go
                    </a>
                  </div>
                </div>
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

          {/* Bottom Featured Masjid Card (Always synced with clicked Masjid pin + route info) */}
          {featuredMasjid && (
            <div className="screen-pattern-waves shrink-0 border-t border-[#DCE4DF] dark:border-emerald-900/60 px-4 py-3.5">
              <div className="mx-auto max-w-xl space-y-3">
                <div className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        {featuredMasjid.name}
                      </h2>
                      <p className="mt-1 text-xs text-[#55635C] dark:text-slate-300" dir="ltr">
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
                          : `${featuredMasjid.walkEtaMin} min walk`}{' '}
                        &bull; {formatPrayerLabel(featuredMasjid.displayPrayer ?? activePrayer)}{' '}
                        {featuredMasjid.isEstimatedTiming ? '(Est.)' : 'Jamaat'}{' '}
                        <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-emerald-300">
                          {featuredMasjid.selectedTiming.jamaat
                            ? formatTime12h(featuredMasjid.selectedTiming.jamaat)
                            : 'N/A'}
                        </span>
                      </p>
                    </div>
                    {featuredMasjid.isVerified ? (
                      <span className="shrink-0 rounded-full bg-[#86EFAC] px-3 py-0.5 text-[11px] font-bold text-[#063B2C]">
                        Verified
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2.5 py-0.5 text-[10px] font-semibold text-[#55635C] dark:text-slate-300">
                        OSM
                      </span>
                    )}
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${displayedRouteOriginLat},${displayedRouteOriginLng}&destination=${featuredMasjid.lat},${featuredMasjid.lng}&travelmode=driving`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-[#063B2C] px-3 text-xs font-semibold text-white hover:bg-[#042C21]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Start Navigation</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenDetails(featuredMasjid)}
                      className="min-h-[44px] rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                    >
                      View Masjid
                    </button>
                  </div>
                </div>

                {/* Mobile Scrollable Nearby Masjids List right below the featured card */}
                {filteredMasjids.length > 1 && (
                  <div className="space-y-2 pt-1 lg:hidden">
                    <div className="flex items-center justify-between px-0.5">
                      <p className="text-xs font-bold text-[#55635C] dark:text-slate-300">
                        {isMyRouteActive ? 'More Masjids on Your Route' : 'More Nearby Masjids'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setViewType('list')}
                        className="text-xs font-semibold text-[#063B2C] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                      >
                        View all ({filteredMasjids.length})
                      </button>
                    </div>
                    <div className="space-y-2">
                      {filteredMasjids
                        .filter((m) => m.id !== featuredMasjid.id)
                        .slice(0, 6)
                        .map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 px-3.5 py-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setPinnedMasjidId(m.id);
                                setFollowUser(false);
                                mapRef.current?.panTo([m.lat, m.lng], { animate: true, duration: 0.4 });
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <p className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                                {m.name}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#55635C] dark:text-slate-400" dir="ltr">
                                <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                                  {formatDistanceKm(m.distanceKm)}
                                </span>{' '}
                                &bull; {isMyRouteActive ? `${formatDurationHrMin(m.driveEtaMin)} drive` : `${m.walkEtaMin} min walk`}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenDetails(m)}
                              className="shrink-0 text-right cursor-pointer"
                            >
                              <p className="text-[10px] font-medium text-[#55635C] dark:text-slate-400">
                                {formatPrayerLabel(m.displayPrayer ?? activePrayer)}
                              </p>
                              <p className="font-mono-tabular text-xs font-bold text-[#063B2C] dark:text-emerald-300" dir="ltr">
                                {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : 'N/A'}
                              </p>
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Route List View */
        <div className="screen-pattern-waves flex-1 lg:overflow-y-auto p-4 pb-28 lg:pb-12">
          <div className="mx-auto max-w-3xl space-y-3">
            {filteredMasjids.length === 0 ? (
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
                  isMyRouteActive && typeof m.routeEtaMin === 'number'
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
                          {isMyRouteActive && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#063B2C] font-mono-tabular text-[10px] font-bold text-white">
                              {idx + 1}
                            </span>
                          )}
                          <p className="truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                            {m.name}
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
                          &bull;{' '}
                          {isMyRouteActive
                            ? `${formatDurationHrMin(m.driveEtaMin)} drive`
                            : `${m.walkEtaMin} min walk`}{' '}
                          &bull; {m.area}
                          {etaArrival ? ` • Reach ~${etaArrival}` : ''}
                        </p>
                      </button>
                      <div className="text-right shrink-0">
                        <p className="text-[10px] text-[#55635C] dark:text-slate-400">
                          {formatPrayerLabel(m.displayPrayer ?? activePrayer)}{' '}
                          {m.isEstimatedTiming ? '(Est.)' : 'Jamaat'}
                        </p>
                        <p
                          className="font-mono-tabular text-base font-bold text-[#063B2C] dark:text-emerald-300"
                          dir="ltr"
                        >
                          {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : 'N/A'}
                        </p>
                      </div>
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
                        <span>Show Route</span>
                      </button>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&origin=${displayedRouteOriginLat},${displayedRouteOriginLng}&destination=${m.lat},${m.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#063B2C] px-2.5 text-xs font-semibold text-white hover:bg-[#042C21]"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>Navigate</span>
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

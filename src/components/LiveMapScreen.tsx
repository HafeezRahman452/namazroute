import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Building2,
  Crosshair,
  List,
  LocateFixed,
  Map as MapIcon,
  Navigation,
  Phone,
  Route,
  X,
} from 'lucide-react';
import {
  AppMode,
  EnrichedMasjid,
  PrayerName,
  RouteWaypoint,
  UserLocationState,
} from '../types/masjid';
import { formatDistanceKm } from '../utils/geo';
import { formatTime12h } from '../utils/time';
import { DrivingSimulatorBar } from './DrivingSimulatorBar';

interface LiveMapScreenProps {
  userLocation: UserLocationState;
  masjids: EnrichedMasjid[];
  activePrayer: PrayerName;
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

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CITY_RADIUS_FILTERS = [
  { label: '500m', value: 0.5 },
  { label: '1 km', value: 1 },
  { label: '2 km', value: 2 },
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: 'All', value: 25 },
];

const HIGHWAY_RADIUS_FILTERS = [
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '20 km', value: 20 },
  { label: '50 km', value: 50 },
];

export const LiveMapScreen: React.FC<LiveMapScreenProps> = ({
  userLocation,
  masjids,
  activePrayer,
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
  const highwayLineRef = useRef<L.Polyline | null>(null);

  const [viewType, setViewType] = useState<'map' | 'list'>('map');
  const [followUser, setFollowUser] = useState(true);
  const [pinnedMasjidId, setPinnedMasjidId] = useState<string | null>(null);

  const pinnedMasjid = pinnedMasjidId
    ? masjids.find((m) => m.id === pinnedMasjidId) ?? null
    : null;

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
      color: '#059669',
      weight: 3,
      opacity: 0.3,
      dashArray: '6 8',
    }).addTo(map);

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
      highwayLineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewType]);

  useEffect(() => {
    if (isSimulating) setFollowUser(true);
  }, [isSimulating]);

  // Update User Marker, Radius Circle & Highway Line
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

    if (mode === 'city' && radiusKm <= 10) {
      const meters = radiusKm * 1000;
      if (!radiusCircleRef.current) {
        radiusCircleRef.current = L.circle(latLng, {
          radius: meters,
          color: '#059669',
          weight: 1.5,
          opacity: 0.5,
          dashArray: '6 6',
          fillColor: '#059669',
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

    if (mode === 'highway' && nextHighwayMasjid) {
      const coords: L.LatLngExpression[] = [
        [userLocation.lat, userLocation.lng],
        [nextHighwayMasjid.lat, nextHighwayMasjid.lng],
      ];
      if (!highwayLineRef.current) {
        highwayLineRef.current = L.polyline(coords, {
          color: '#059669',
          weight: 3.5,
          opacity: 0.85,
          dashArray: '10 6',
        }).addTo(map);
      } else {
        highwayLineRef.current.setLatLngs(coords);
        if (!map.hasLayer(highwayLineRef.current)) highwayLineRef.current.addTo(map);
      }
    } else if (highwayLineRef.current && map.hasLayer(highwayLineRef.current)) {
      map.removeLayer(highwayLineRef.current);
    }

    if (followUser) {
      map.panTo(latLng, { animate: true, duration: 0.4 });
    }
  }, [userLocation, mode, radiusKm, followUser, nextHighwayMasjid]);

  // Render 4-color Jamaat status markers (Green=Now, Orange=Soon, Blue=Upcoming, Grey=Passed/Unavailable)
  useEffect(() => {
    const layer = masjidLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    masjids.forEach((m) => {
      const isSelected = m.id === pinnedMasjidId;
      const statusClass =
        m.jamaatStatus.code === 'happening_now'
          ? 'status-now'
          : m.jamaatStatus.code === 'starting_soon'
          ? 'status-soon'
          : m.jamaatStatus.code === 'upcoming'
          ? 'status-upcoming'
          : 'status-passed';

      const badgeLabel = m.selectedTiming.jamaat
        ? formatTime12h(m.selectedTiming.jamaat)
        : 'No time';

      const icon = L.divIcon({
        className: '',
        iconSize: [96, 38],
        iconAnchor: [48, 38],
        html: `
          <div class="nr-masjid-pin-wrap ${statusClass} ${isSelected ? 'is-selected' : ''}" title="${escapeHtml(
            m.name
          )} — ${escapeHtml(m.jamaatStatus.label)}">
            <div class="nr-masjid-pin-badge">
              <span>${escapeHtml(badgeLabel)}</span>
            </div>
            <div class="nr-masjid-pin-tip"></div>
          </div>
        `,
      });

      const marker = L.marker([m.lat, m.lng], {
        icon,
        zIndexOffset:
          isSelected
            ? 950
            : m.jamaatStatus.code === 'happening_now'
            ? 850
            : m.jamaatStatus.code === 'starting_soon'
            ? 750
            : m.jamaatStatus.code === 'upcoming'
            ? 600
            : 200,
      });

      marker.on('click', () => {
        setPinnedMasjidId(m.id);
        setFollowUser(false);
        mapRef.current?.panTo([m.lat, m.lng], { animate: true, duration: 0.35 });
      });

      marker.addTo(layer);
    });
  }, [masjids, pinnedMasjidId]);

  const activeFilters = mode === 'city' ? CITY_RADIUS_FILTERS : HIGHWAY_RADIUS_FILTERS;

  return (
    <div className="relative flex h-[calc(100dvh-124px)] lg:h-[calc(100dvh-64px)] w-full flex-col overflow-hidden">
      {/* Top Map Toolbar: City/Highway Mode, Radius Filters, Passed-Hide Threshold, Map/List Toggle */}
      <div className="z-[520] shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* City vs Highway Toggle */}
          <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => onChangeMode('city')}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'city'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>City Mode</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('highway')}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'highway'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Highway Mode</span>
            </button>
          </div>

          {/* Radius Filter Buttons */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {activeFilters.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => onChangeRadius(f.value)}
                className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  radiusKm === f.value
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Hide-Behind Threshold + Map/List Toggle */}
          <div className="flex items-center gap-2">
            <label className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>Hide passed &gt;</span>
              <select
                value={passedHideThresholdKm}
                onChange={(e) =>
                  onChangePassedHideThreshold(Number(e.target.value) as 0.5 | 1 | 2)
                }
                aria-label="Passed mosque hide threshold"
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
              >
                <option value={0.5}>500m</option>
                <option value={1}>1 km</option>
                <option value={2}>2 km</option>
              </select>
            </label>

            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setViewType('map')}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                  viewType === 'map'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Map</span>
              </button>
              <button
                type="button"
                onClick={() => setViewType('list')}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                  viewType === 'list'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List ({masjids.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean 4-Color Legend Bar */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Happening Now
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-orange-600" /> Starting Soon
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" /> Upcoming
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" /> Passed / No Time
          </span>
          <span className="ml-auto font-mono-tabular text-slate-500">
            {masjids.length} active on route
          </span>
        </div>
      </div>

      {/* Main Content Area: Full Map OR Route List */}
      {viewType === 'map' ? (
        <div className="relative flex-1 overflow-hidden">
          <div ref={mapContainerRef} className="h-full w-full" aria-label="Live Masjid Map" />

          {/* Highway Mode Upcoming Masjid Floating Card */}
          {mode === 'highway' && nextHighwayMasjid && (
            <div className="pointer-events-auto absolute left-3 top-3 z-[480] w-[calc(100%-4.5rem)] max-w-md rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white/95 dark:bg-slate-900/95 p-3.5 shadow-xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenDetails(nextHighwayMasjid)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Upcoming Highway Masjid Ahead
                  </p>
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {nextHighwayMasjid.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-mono-tabular font-semibold">
                      {formatDistanceKm(nextHighwayMasjid.distanceKm)}
                    </span>{' '}
                    · <span className="font-mono-tabular">{nextHighwayMasjid.driveEtaMin} min</span>{' '}
                    arrival · {nextHighwayMasjid.area}
                  </p>
                  {nextHighwayMasjid.contactPhone && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                      <Phone className="h-3 w-3" /> {nextHighwayMasjid.contactPhone}
                    </p>
                  )}
                </button>
                <div className="text-right shrink-0">
                  <p className="text-[10px] text-slate-500">{activePrayer} Jamaat</p>
                  <p className="font-mono-tabular text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {nextHighwayMasjid.selectedTiming.jamaat
                      ? formatTime12h(nextHighwayMasjid.selectedTiming.jamaat)
                      : 'N/A'}
                  </p>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${nextHighwayMasjid.lat},${nextHighwayMasjid.lng}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <Navigation className="h-3 w-3" /> Go
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Map Right Controls: Recenter & Live GPS */}
          <div className="absolute right-3 top-24 z-[470] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setFollowUser(true);
                mapRef.current?.setView([userLocation.lat, userLocation.lng], mode === 'highway' ? 12 : 14, {
                  animate: true,
                });
              }}
              aria-label="Recenter map"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-slate-700 shadow-md hover:text-emerald-700 cursor-pointer"
            >
              <Crosshair className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={onRequestRealGps}
              aria-label="Toggle live GPS"
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-md cursor-pointer ${
                userLocation.source === 'gps'
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white/95 text-slate-700 hover:text-blue-700'
              }`}
            >
              <LocateFixed className="h-4.5 w-4.5" />
            </button>
          </div>

          {gpsStatusMessage && (
            <div className="pointer-events-none absolute right-14 top-36 z-[470] max-w-[240px] rounded-xl bg-slate-900/90 px-3 py-2 text-xs font-medium text-white shadow-lg">
              {gpsStatusMessage}
            </div>
          )}

          {/* Selected Pin Bottom Information Card */}
          {pinnedMasjid ? (
            <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-[510] mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {pinnedMasjid.jamaatStatus.label} · {formatDistanceKm(pinnedMasjid.distanceKm)}
                  </p>
                  <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
                    {pinnedMasjid.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {activePrayer} Jamaat:{' '}
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {pinnedMasjid.selectedTiming.jamaat
                        ? formatTime12h(pinnedMasjid.selectedTiming.jamaat)
                        : 'Timing Not Available'}
                    </span>{' '}
                    · {pinnedMasjid.driveEtaMin} min drive
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinnedMasjidId(null)}
                  aria-label="Close pin card"
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDetails(pinnedMasjid)}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-white hover:border-emerald-300 cursor-pointer"
                >
                  View Details
                </button>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${pinnedMasjid.lat},${pinnedMasjid.lng}&travelmode=driving`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Get Directions</span>
                </a>
              </div>
            </div>
          ) : (
            /* Compact Floating Driving Simulator Bar */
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
      ) : (
        /* Route List View */
        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] dark:bg-slate-950 p-4 pb-24">
          <div className="mx-auto max-w-3xl space-y-2.5">
            {masjids.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenDetails(m)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {m.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                      {formatDistanceKm(m.distanceKm)}
                    </span>{' '}
                    · {m.driveEtaMin} min drive · {m.area}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {m.jamaatStatus.label}
                  </p>
                </button>
                <div className="text-right shrink-0">
                  <p className="font-mono-tabular text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : 'N/A'}
                  </p>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    <Navigation className="h-3 w-3" /> Directions
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

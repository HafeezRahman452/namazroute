import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  LocateFixed,
  Map as MapIcon,
  RotateCw,
  X,
} from 'lucide-react';
import {
  calculateQiblaDirection,
  getDestinationPoint,
  getShortestAngleDelta,
  normalizeDegrees,
} from '../utils/qibla';

interface QiblaCompassModalProps {
  initialLat: number;
  initialLng: number;
  initialLabel: string;
  onClose: () => void;
}

interface QiblaLocation {
  lat: number;
  lng: number;
  label: string;
  isLiveGps: boolean;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const screenAngle = window.screen?.orientation?.angle;
  if (typeof screenAngle === 'number') return screenAngle;
  const legacyAngle = (window as unknown as { orientation?: number }).orientation;
  return typeof legacyAngle === 'number' ? legacyAngle : 0;
}

function supportsIosPermissionRequest(): boolean {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return false;
  return (
    typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission === 'function'
  );
}

export const QiblaCompassModal: React.FC<QiblaCompassModalProps> = ({
  initialLat,
  initialLng,
  initialLabel,
  onClose,
}) => {
  const [location, setLocation] = useState<QiblaLocation>({
    lat: initialLat,
    lng: initialLng,
    label: initialLabel,
    isLiveGps: false,
  });
  const [viewMode, setViewMode] = useState<'compass' | 'map'>('compass');
  const [gpsLoading, setGpsLoading] = useState(false);

  // Live phone compass sensor state
  const [sensorStatus, setSensorStatus] = useState<
    'idle' | 'needs_ios_permission' | 'active' | 'denied' | 'unavailable'
  >(() => (supportsIosPermissionRequest() ? 'needs_ios_permission' : 'idle'));
  const [deviceHeading, setDeviceHeading] = useState<number>(0);
  const [smoothDialHeading, setSmoothDialHeading] = useState<number>(0);

  const smoothHeadingRef = useRef<number>(0);
  const sensorHeardRef = useRef<boolean>(false);
  const lastAlignedRef = useRef<boolean>(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  const qibla = useMemo(
    () => calculateQiblaDirection(location.lat, location.lng),
    [location.lat, location.lng]
  );

  const isLiveSensor = sensorStatus === 'active';
  // When live compass sensor is active, rotate dial smoothly with device heading.
  // When no magnetometer is present (e.g. desktop), lock North (0°) cleanly to the top so the golden Kaaba needle points directly to the exact Qibla direction automatically!
  const dialRotationDeg = isLiveSensor ? -smoothDialHeading : 0;
  const angleDelta = isLiveSensor ? getShortestAngleDelta(deviceHeading, qibla.bearingDeg) : 0;
  const absDelta = Math.abs(Math.round(angleDelta));
  const isAligned = qibla.isAtKaaba || (isLiveSensor && absDelta <= 5);

  // Automatic live GPS detection as soon as Qibla opens (zero manual selection required!)
  const detectLiveGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let label = `${lat.toFixed(3)}°, ${lng.toFixed(3)}°`;
        try {
          const r = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
          if (r.ok) {
            const d = (await r.json()) as { area?: string; city?: string };
            const parts = [d.area, d.city].filter(Boolean);
            if (parts.length > 0) label = parts.join(', ');
          }
        } catch {
          // Coordinates fallback is fine
        }
        setLocation({ lat, lng, label, isLiveGps: true });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }, []);

  useEffect(() => {
    detectLiveGps();
  }, [detectLiveGps]);

  // Gentle haptic buzz on mobile when phone faces exact Qibla
  useEffect(() => {
    if (isLiveSensor && isAligned && !lastAlignedRef.current) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(35);
      }
    }
    lastAlignedRef.current = isAligned;
  }, [isAligned, isLiveSensor]);

  const handleOrientationReading = useCallback((event: DeviceOrientationEvent) => {
    const iosEvent = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
    let trueHeading: number | null = null;

    if (
      typeof iosEvent.webkitCompassHeading === 'number' &&
      !Number.isNaN(iosEvent.webkitCompassHeading)
    ) {
      trueHeading = normalizeDegrees(iosEvent.webkitCompassHeading);
    } else if (typeof event.alpha === 'number' && !Number.isNaN(event.alpha)) {
      const screenAngle = getScreenOrientationAngle();
      trueHeading = normalizeDegrees(360 - event.alpha + screenAngle);
    }

    if (trueHeading === null) return;

    sensorHeardRef.current = true;
    setSensorStatus('active');
    setDeviceHeading(trueHeading);

    const prev = smoothHeadingRef.current;
    const step = getShortestAngleDelta(normalizeDegrees(prev), trueHeading);
    const nextSmooth = prev + step * 0.35;
    smoothHeadingRef.current = nextSmooth;
    setSmoothDialHeading(nextSmooth);
  }, []);

  const attachSensorListeners = useCallback(() => {
    sensorHeardRef.current = false;
    const win = window as unknown as {
      addEventListener: (
        type: string,
        listener: EventListener,
        options?: boolean | AddEventListenerOptions
      ) => void;
      removeEventListener: (
        type: string,
        listener: EventListener,
        options?: boolean | AddEventListenerOptions
      ) => void;
    };

    const absoluteListener = (e: Event) => handleOrientationReading(e as DeviceOrientationEvent);
    const fallbackListener = (e: Event) => {
      const doe = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (doe.absolute || typeof doe.webkitCompassHeading === 'number' || !sensorHeardRef.current) {
        handleOrientationReading(doe);
      }
    };

    win.addEventListener('deviceorientationabsolute', absoluteListener, true);
    win.addEventListener('deviceorientation', fallbackListener, true);

    const detectTimer = window.setTimeout(() => {
      if (!sensorHeardRef.current) {
        setSensorStatus((prev) => (prev === 'active' ? prev : 'unavailable'));
      }
    }, 1200);

    return () => {
      window.clearTimeout(detectTimer);
      win.removeEventListener('deviceorientationabsolute', absoluteListener, true);
      win.removeEventListener('deviceorientation', fallbackListener, true);
    };
  }, [handleOrientationReading]);

  useEffect(() => {
    if (supportsIosPermissionRequest()) {
      setSensorStatus('needs_ios_permission');
      return;
    }
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setSensorStatus('unavailable');
      return;
    }
    return attachSensorListeners();
  }, [attachSensorListeners]);

  const handleRequestIosCompass = async () => {
    try {
      const reqPerm = (
        DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      ).requestPermission;
      if (typeof reqPerm === 'function') {
        const res = await reqPerm();
        if (res === 'granted') {
          attachSensorListeners();
          setSensorStatus('active');
        } else {
          setSensorStatus('denied');
        }
      }
    } catch {
      setSensorStatus('denied');
    }
  };

  // Street-level Qibla Map Line (automatic from live GPS)
  useEffect(() => {
    if (viewMode !== 'map' || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [location.lat, location.lng],
      zoom: 17,
      zoomControl: true,
      attributionControl: true,
    });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const userIcon = L.divIcon({
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;position:relative;">
        <span style="position:absolute;width:28px;height:28px;border-radius:9999px;background:rgba(5,150,105,0.28);"></span>
        <span style="width:14px;height:14px;border-radius:9999px;background:#059669;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
      </div>`,
    });
    L.marker([location.lat, location.lng], { icon: userIcon }).addTo(map);

    if (!qibla.isAtKaaba) {
      const rayPoints: L.LatLngExpression[] = [
        [location.lat, location.lng],
        ...[0.15, 0.5, 2, 10, 50].map((distKm) => {
          const pt = getDestinationPoint(location.lat, location.lng, qibla.bearingDeg, distKm);
          return [pt.lat, pt.lng] as L.LatLngExpression;
        }),
      ];

      L.polyline(rayPoints, {
        color: '#065f46',
        weight: 7,
        opacity: 0.35,
      }).addTo(map);
      L.polyline(rayPoints, {
        color: '#d97706',
        weight: 3.5,
        opacity: 0.95,
        dashArray: '10 6',
      }).addTo(map);

      const badgePt = getDestinationPoint(location.lat, location.lng, qibla.bearingDeg, 0.14);
      const kaabaIcon = L.divIcon({
        className: '',
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        html: `<div style="width:42px;height:42px;border-radius:14px;background:#064e3b;border:2.5px solid #f59e0b;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,0.32);">
          <div style="width:20px;height:20px;background:#111827;border:1.5px solid #fbbf24;border-radius:3px;position:relative;">
            <div style="position:absolute;top:4px;left:0;right:0;height:2.5px;background:#fbbf24;"></div>
          </div>
        </div>`,
      });
      L.marker([badgePt.lat, badgePt.lng], { icon: kaabaIcon })
        .addTo(map)
        .bindTooltip(`Qibla · ${qibla.bearingRounded}° ${qibla.cardinal}`, {
          permanent: true,
          direction: 'top',
          offset: [0, -20],
        });
    }

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [
    viewMode,
    location.lat,
    location.lng,
    qibla.bearingDeg,
    qibla.bearingRounded,
    qibla.cardinal,
    qibla.isAtKaaba,
  ]);

  const degreeTicks = useMemo(() => Array.from({ length: 36 }, (_, i) => i * 10), []);

  return (
    <div
      dir="ltr"
      role="dialog"
      aria-modal="true"
      aria-label="Qibla Direction"
      className="fixed inset-0 z-[1300] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4"
    >
      <div className="flex max-h-[95dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        {/* TOP BAR */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Go back"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
                Qibla Direction
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {gpsLoading ? 'Detecting exact GPS...' : location.label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={detectLiveGps}
              disabled={gpsLoading}
              title="Refresh exact GPS location"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <LocateFixed className={`h-4 w-4 ${gpsLoading ? 'animate-spin' : ''}`} />
              <span>{gpsLoading ? 'GPS...' : location.isLiveGps ? 'GPS Live' : 'Refresh GPS'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Qibla compass"
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* MODE SWITCH: Auto Compass | Street Map Qibla Line */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setViewMode('compass')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'compass'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Compass className="h-4 w-4" />
              <span>Qibla Compass</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MapIcon className="h-4 w-4" />
              <span>Map Qibla Line</span>
            </button>
          </div>

          {/* EXACT QIBLA READOUT */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 px-4 py-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Exact Qibla Angle
              </p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                {qibla.bearingRounded}°{' '}
                <span className="text-emerald-600 dark:text-emerald-400">{qibla.cardinal}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Distance to Kaaba
              </p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                {Math.round(qibla.distanceKm).toLocaleString()} km
              </p>
            </div>
          </div>

          {viewMode === 'compass' ? (
            <div className="flex flex-col items-center">
              {/* AUTOMATIC EXACT DIRECTION BANNER */}
              <div
                className={`mb-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  isAligned || !isLiveSensor
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/70'
                }`}
              >
                {qibla.isAtKaaba ? (
                  <>
                    <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                    <span>You are at Masjid al-Haram, Makkah!</span>
                  </>
                ) : isLiveSensor ? (
                  isAligned ? (
                    <>
                      <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                      <span>Facing Qibla — Aligned with Makkah</span>
                    </>
                  ) : (
                    <>
                      <RotateCw
                        className={`h-4 w-4 shrink-0 ${angleDelta < 0 ? '-scale-x-100' : ''}`}
                      />
                      <span>
                        {angleDelta > 0 ? `Turn Right ${absDelta}°` : `Turn Left ${absDelta}°`}
                      </span>
                    </>
                  )
                ) : (
                  <>
                    <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                    <span>
                      Qibla Auto-Set: {qibla.bearingRounded}° {qibla.cardinalFull}
                    </span>
                  </>
                )}
              </div>

              {/* FIXED TOP ALIGNMENT INDICATOR (shown when live phone compass is active) */}
              {isLiveSensor && (
                <div className="mb-1 flex flex-col items-center" aria-hidden="true">
                  <div
                    className={`h-0 w-0 border-x-[8px] border-x-transparent border-t-[11px] transition-colors ${
                      isAligned ? 'border-t-emerald-500' : 'border-t-amber-500'
                    }`}
                  />
                </div>
              )}

              {/* AUTOMATIC ISLAMIC COMPASS DIAL */}
              <div
                className={`relative flex h-64 w-64 sm:h-72 sm:w-72 items-center justify-center rounded-full p-2 transition-shadow duration-300 ${
                  isAligned
                    ? 'bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-[0_0_36px_rgba(16,185,129,0.45)]'
                    : 'bg-gradient-to-b from-[#0a4e3a] to-[#052d21] shadow-xl'
                }`}
              >
                {/* Compass Rose + Auto-Pointed Golden Kaaba Arrow */}
                <div
                  className="relative h-full w-full rounded-full border-2 border-[#DFBA5C]/60 bg-[#063829] transition-transform duration-75 ease-out will-change-transform"
                  style={{ transform: `rotate(${dialRotationDeg}deg)` }}
                >
                  {degreeTicks.map((deg) => {
                    const isMajor = deg % 90 === 0;
                    const isMid = deg % 30 === 0;
                    return (
                      <div
                        key={deg}
                        className="absolute inset-0 flex justify-center"
                        style={{ transform: `rotate(${deg}deg)` }}
                      >
                        <div
                          className={
                            isMajor
                              ? 'mt-1.5 h-3 w-0.5 rounded-full bg-[#F2D479]'
                              : isMid
                                ? 'mt-1.5 h-2 w-0.5 rounded-full bg-white/45'
                                : 'mt-1.5 h-1.5 w-px bg-white/20'
                          }
                        />
                      </div>
                    );
                  })}

                  {/* Cardinal Directions */}
                  <span className="absolute left-1/2 top-5 -translate-x-1/2 text-xs font-extrabold tracking-wider text-rose-400">
                    N
                  </span>
                  <span className="absolute right-5 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-100/80">
                    E
                  </span>
                  <span className="absolute bottom-5 left-1/2 -translate-x-1/2 text-xs font-bold text-emerald-100/80">
                    S
                  </span>
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-100/80">
                    W
                  </span>

                  {/* EXACT KAABA DIRECTION NEEDLE (Automatically locked to Qibla angle) */}
                  <div
                    className="absolute inset-0 flex flex-col items-center"
                    style={{ transform: `rotate(${qibla.bearingDeg}deg)` }}
                  >
                    <div className="mt-3 flex flex-col items-center">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border-2 shadow-lg transition-transform ${
                          isAligned
                            ? 'border-amber-300 bg-emerald-500 scale-110'
                            : 'border-[#E6C15A] bg-[#04241a]'
                        }`}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <rect
                            x="4"
                            y="5"
                            width="16"
                            height="15"
                            rx="2"
                            fill="#111827"
                            stroke="#F4D372"
                            strokeWidth="1.6"
                          />
                          <rect x="4" y="9" width="16" height="2.6" fill="#F4D372" />
                          <rect x="13.5" y="13.5" width="3" height="5.5" rx="0.5" fill="#F4D372" />
                        </svg>
                      </div>
                      <div className="h-16 sm:h-20 w-1 rounded-full bg-gradient-to-b from-[#F4D372] via-[#D4A63B] to-transparent" />
                    </div>
                  </div>
                </div>

                {/* Center Hub */}
                <div className="pointer-events-none absolute flex h-24 w-24 sm:h-28 sm:w-28 flex-col items-center justify-center rounded-full border border-[#DFBA5C]/45 bg-[#04281d]/95 text-center shadow-lg">
                  <span className="text-[10px] font-semibold tracking-wide text-emerald-200/80">
                    QIBLA
                  </span>
                  <span className="font-mono-tabular text-2xl font-bold text-white leading-tight">
                    {qibla.bearingRounded}°
                  </span>
                  <span className="text-[11px] font-bold text-[#F2D479]">{qibla.cardinal}</span>
                </div>
              </div>

              {/* BOTTOM DIRECT GUIDANCE (No manual slider — completely automatic!) */}
              <div className="mt-4 w-full rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5 text-center space-y-2.5">
                {sensorStatus === 'needs_ios_permission' ? (
                  <button
                    type="button"
                    onClick={handleRequestIosCompass}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Compass className="h-4 w-4" />
                    <span>Enable Live Phone Compass</span>
                  </button>
                ) : isLiveSensor ? (
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Live compass active — hold your phone flat and turn until the Kaaba aligns at the top.
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Golden Kaaba arrow points directly to exact Qibla (
                      <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {qibla.bearingRounded}° {qibla.cardinalFull}
                      </strong>
                      ) from True North.
                    </p>
                    <button
                      type="button"
                      onClick={() => setViewMode('map')}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      <span>View Exact Qibla Line on Street Map</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* STREET-LEVEL MAP QIBLA LINE VIEW */
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-inner">
                <div ref={mapContainerRef} className="h-72 sm:h-80 w-full" />
              </div>
              <p className="text-center text-xs text-slate-600 dark:text-slate-300">
                Auto-set Qibla line pointing straight to Makkah (
                <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {qibla.bearingRounded}° {qibla.cardinalFull}
                </strong>
                ). Line up with your street or building for exact direction anywhere in the world.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Vibrate,
} from 'lucide-react';
import { UserLocationState } from '../types/masjid';
import {
  calculateQiblaDirection,
  computeQuaternionHeading,
  computeTiltCompensatedHeading,
  getCardinalForDegrees,
  getDestinationPoint,
  getShortestAngleDelta,
  normalizeDegrees,
} from '../utils/qibla';
import { QiblaLocationPickerModal, QiblaPickedLocation } from './QiblaLocationPickerModal';

interface QiblaFinderScreenProps {
  userLocation: UserLocationState;
  onSyncAppLocation?: (loc: {
    locality: string;
    city: string;
    lat: number;
    lng: number;
    source: 'gps' | 'manual';
  }) => void;
}

type SensorStatus =
  | 'detecting'
  | 'needs_ios_permission'
  | 'active'
  | 'permission_denied'
  | 'unavailable'
  | 'relative_only';

type CalibrationState = 'good' | 'needs_calibration' | 'tilt_warning';

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const screenAngle = window.screen?.orientation?.angle;
  if (typeof screenAngle === 'number') return screenAngle;
  const legacyAngle = (window as unknown as { orientation?: number }).orientation;
  return typeof legacyAngle === 'number' ? legacyAngle : 0;
}

function supportsIosOrientationPermission(): boolean {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return false;
  return (
    typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission === 'function'
  );
}

/** Crisp Kaaba SVG icon used inside the compass & header */
export const KaabaIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="4.5"
      width="17"
      height="16"
      rx="2.5"
      fill="#111827"
      stroke="#F3C46B"
      strokeWidth="1.6"
    />
    <rect x="3.5" y="8.5" width="17" height="2.6" fill="#F3C46B" />
    <rect x="13.5" y="13.5" width="3.2" height="5.5" rx="0.6" fill="#F3C46B" />
    <circle cx="8.5" cy="14.5" r="1.2" fill="#F3C46B" opacity="0.85" />
  </svg>
);

export const QiblaFinderScreen: React.FC<QiblaFinderScreenProps> = ({
  userLocation,
  onSyncAppLocation,
}) => {
  // Location state initialized from the app's current location and auto-upgraded with real GPS on mount
  const [location, setLocation] = useState<QiblaPickedLocation>({
    lat: userLocation.lat,
    lng: userLocation.lng,
    area: userLocation.locality,
    city: userLocation.city,
    country: 'India',
    label:
      userLocation.locality && userLocation.city && userLocation.locality !== userLocation.city
        ? `${userLocation.locality}, ${userLocation.city}`
        : userLocation.city || userLocation.locality || 'Hyderabad, India',
    source: userLocation.source === 'gps' ? 'gps' : 'manual',
  });

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'granted' | 'denied' | 'error'>(
    userLocation.source === 'gps' ? 'granted' : 'idle'
  );
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'compass' | 'map'>('compass');
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [showCalibrationGuide, setShowCalibrationGuide] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);

  // Real device compass sensor state
  const [sensorEnabled, setSensorEnabled] = useState<boolean>(
    () => !supportsIosOrientationPermission()
  );
  const [sensorStatus, setSensorStatus] = useState<SensorStatus>(() =>
    supportsIosOrientationPermission() ? 'needs_ios_permission' : 'detecting'
  );
  const [calibrationState, setCalibrationState] = useState<CalibrationState>('good');
  const [compassAccuracyDeg, setCompassAccuracyDeg] = useState<number | null>(null);
  const [trueHeadingDeg, setTrueHeadingDeg] = useState<number | null>(null);
  const [smoothDialHeading, setSmoothDialHeading] = useState<number>(0);
  const [listenerVersion, setListenerVersion] = useState<number>(0);

  // Internal sensor smoothing, rAF loop & spike-detection refs (cleared cleanly on unmount or recalibrate)
  const targetHeadingRef = useRef<number | null>(null);
  const smoothHeadingRef = useRef<number | null>(null);
  const lastRawHeadingRef = useRef<number | null>(null);
  const spikeCountRef = useRef<number>(0);
  const absoluteReceivedRef = useRef<boolean>(false);
  const relativeReceivedRef = useRef<boolean>(false);
  const lastAlignedRef = useRef<boolean>(false);
  const declinationRef = useRef<number>(0);
  const lastHeadingUiUpdateRef = useRef<number>(0);

  // Map Qibla line refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  // Sync if user changed location elsewhere in the app while Qibla wasn't overridden manually here
  useEffect(() => {
    setLocation((prev) => {
      if (Math.abs(prev.lat - userLocation.lat) < 0.0005 && Math.abs(prev.lng - userLocation.lng) < 0.0005) {
        return prev;
      }
      const nextLabel =
        userLocation.locality && userLocation.city && userLocation.locality !== userLocation.city
          ? `${userLocation.locality}, ${userLocation.city}`
          : userLocation.city || userLocation.locality;
      return {
        lat: userLocation.lat,
        lng: userLocation.lng,
        area: userLocation.locality,
        city: userLocation.city,
        country: prev.country,
        label: nextLabel,
        source: userLocation.source === 'gps' ? 'gps' : 'manual',
      };
    });
  }, [userLocation.lat, userLocation.lng, userLocation.locality, userLocation.city, userLocation.source]);

  // Exact dynamic spherical bearing to Kaaba (21.4225, 39.8262) + WMM-2025 magnetic declination
  const qibla = useMemo(
    () => calculateQiblaDirection(location.lat, location.lng),
    [location.lat, location.lng]
  );

  // Keep declinationRef fresh for the real-time sensor callback without re-attaching listeners
  useEffect(() => {
    declinationRef.current = qibla.magneticDeclinationDeg;
  }, [qibla.magneticDeclinationDeg]);

  // Automatic real GPS location detection
  const detectLiveGps = useCallback(
    (isUserTriggered = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('error');
        setGpsMessage('GPS is not supported in this browser. Choose your city manually.');
        return;
      }

      setGpsStatus('locating');
      setGpsMessage(null);

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          let area = '';
          let city = '';
          let country = '';
          let label = `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`;

          try {
            const res = await fetch(
              `/api/geocode/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`
            );
            if (res.ok) {
              const data = (await res.json()) as {
                area?: string;
                city?: string;
                country?: string;
              };
              area = data.area ?? '';
              city = data.city ?? '';
              country = data.country ?? '';
              const parts = [area, city, country].filter(
                (p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx
              );
              if (parts.length > 0) label = parts.join(', ');
            }
          } catch {
            // Coordinate label fallback remains clean
          }

          setLocation({
            lat,
            lng,
            area: area || city || 'Current Area',
            city: city || country || 'Current Location',
            country,
            label,
            source: 'gps',
          });
          setGpsStatus('granted');
          setGpsMessage(null);

          if (onSyncAppLocation) {
            onSyncAppLocation({
              locality: area || city || 'Current Area',
              city: city || country || 'India',
              lat,
              lng,
              source: 'gps',
            });
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setGpsStatus('denied');
            setGpsMessage(
              'Location permission was denied. Tap "Change Location" to select your city or pin your spot on the map.'
            );
          } else if (isUserTriggered) {
            setGpsStatus('error');
            setGpsMessage(
              'Could not acquire GPS signal right now. Try moving near a window or choose your location manually.'
            );
          } else {
            setGpsStatus('idle');
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: isUserTriggered ? 0 : 5000 }
      );
    },
    [onSyncAppLocation]
  );

  // Check & automatically request live GPS when the Qibla Finder screen opens
  useEffect(() => {
    detectLiveGps(false);
  }, [detectLiveGps]);

  // Shared helper to ingest a verified True North compass heading from any hardware sensor
  const ingestTrueHeading = useCallback((computedTrueHeading: number) => {
    absoluteReceivedRef.current = true;

    if (lastRawHeadingRef.current !== null) {
      const jump = Math.abs(getShortestAngleDelta(lastRawHeadingRef.current, computedTrueHeading));
      if (jump > 55) {
        spikeCountRef.current = Math.min(10, spikeCountRef.current + 2);
      } else {
        spikeCountRef.current = Math.max(0, spikeCountRef.current - 1);
      }
      if (spikeCountRef.current >= 6) {
        setCalibrationState('needs_calibration');
      }
    }

    lastRawHeadingRef.current = computedTrueHeading;
    targetHeadingRef.current = computedTrueHeading;
    setSensorStatus((prev) => (prev === 'active' ? prev : 'active'));

    // Throttle numeric text readout updates to ~15fps while dial rotates at 60fps via rAF
    const now = performance.now();
    if (now - lastHeadingUiUpdateRef.current >= 65) {
      lastHeadingUiUpdateRef.current = now;
      setTrueHeadingDeg(computedTrueHeading);
    }
  }, []);

  // Real-time DeviceOrientationEvent handler (iOS webkitCompassHeading + Android tilt-compensated absolute)
  const handleOrientationEvent = useCallback(
    (event: DeviceOrientationEvent, isFromAbsoluteEvent: boolean) => {
      const iosEvent = event as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };

      const hasIosHeading =
        typeof iosEvent.webkitCompassHeading === 'number' &&
        !Number.isNaN(iosEvent.webkitCompassHeading) &&
        iosEvent.webkitCompassHeading >= 0;

      const hasAbsoluteAlpha =
        (isFromAbsoluteEvent || event.absolute === true) &&
        typeof event.alpha === 'number' &&
        !Number.isNaN(event.alpha);

      if (!hasIosHeading && !hasAbsoluteAlpha) {
        // Non-absolute deviceorientation (gyroscope-only relative heading):
        // Never treat as true North! Record that only relative data arrived.
        if (typeof event.alpha === 'number' && !Number.isNaN(event.alpha)) {
          relativeReceivedRef.current = true;
        }
        return;
      }

      const screenAngle = getScreenOrientationAngle();
      let computedTrueHeading: number;

      if (hasIosHeading) {
        // iOS Safari webkitCompassHeading is clockwise from Magnetic North (0..360)
        // Adjust for landscape orientation and local WMM-2025 magnetic declination to True North
        const magneticHeading = normalizeDegrees(iosEvent.webkitCompassHeading! + screenAngle);
        computedTrueHeading = normalizeDegrees(magneticHeading + declinationRef.current);

        if (typeof iosEvent.webkitCompassAccuracy === 'number') {
          setCompassAccuracyDeg(Math.round(iosEvent.webkitCompassAccuracy));
          if (iosEvent.webkitCompassAccuracy < 0 || iosEvent.webkitCompassAccuracy > 20) {
            setCalibrationState('needs_calibration');
          } else {
            setCalibrationState('good');
          }
        }
      } else {
        // Android / W3C deviceorientationabsolute:
        // Use 3D tilt-compensated rotation matrix so heading stays accurate whether flat OR tilted in hand
        const magneticHeading = computeTiltCompensatedHeading(
          event.alpha as number,
          event.beta,
          event.gamma,
          screenAngle
        );
        computedTrueHeading = normalizeDegrees(magneticHeading + declinationRef.current);

        // Warn only on extreme sideways roll or upside-down hold where magnetometer degrades
        const beta = typeof event.beta === 'number' ? event.beta : 0;
        const gamma = typeof event.gamma === 'number' ? Math.abs(event.gamma) : 0;
        if (beta < -35 || beta > 135 || gamma > 65) {
          setCalibrationState('tilt_warning');
        } else if (spikeCountRef.current < 6) {
          setCalibrationState('good');
        }
      }

      ingestTrueHeading(computedTrueHeading);
    },
    [ingestTrueHeading]
  );

  // 60fps liquid-damped unwrapped compass rotation loop (zero 359° -> 0° wraparound snap)
  useEffect(() => {
    if (!sensorEnabled) return;
    let rafId = 0;

    const tick = () => {
      const target = targetHeadingRef.current;
      if (target !== null) {
        if (smoothHeadingRef.current === null) {
          smoothHeadingRef.current = target;
          setSmoothDialHeading(target);
        } else {
          const prev = smoothHeadingRef.current;
          const delta = getShortestAngleDelta(normalizeDegrees(prev), target);
          if (Math.abs(delta) > 0.08) {
            const next = prev + delta * 0.22;
            smoothHeadingRef.current = next;
            setSmoothDialHeading(next);
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sensorEnabled]);

  // Activate real device compass sensors ONLY while QiblaFinderScreen is mounted
  // Note: sensorStatus is intentionally NOT in dependencies so receiving readings never tears down listeners!
  useEffect(() => {
    if (typeof window === 'undefined' || !sensorEnabled) return;

    absoluteReceivedRef.current = false;
    relativeReceivedRef.current = false;

    type AbsoluteSensorCtor = new (opts?: { frequency?: number; referenceFrame?: string }) => {
      quaternion?: number[];
      addEventListener: (type: string, listener: EventListener) => void;
      removeEventListener: (type: string, listener: EventListener) => void;
      start: () => void;
      stop: () => void;
    };

    const win = window as unknown as {
      AbsoluteOrientationSensor?: AbsoluteSensorCtor;
      ondeviceorientationabsolute?: unknown;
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

    let activeQuatSensor: InstanceType<AbsoluteSensorCtor> | null = null;
    let quatReadingActive = false;

    // Priority 1: Hardware-fused W3C AbsoluteOrientationSensor (quaternion, Android Chrome)
    if (typeof win.AbsoluteOrientationSensor === 'function') {
      try {
        const sensor = new win.AbsoluteOrientationSensor({
          frequency: 60,
          referenceFrame: 'device',
        });
        const onQuatReading = () => {
          const q = sensor.quaternion;
          if (!q || q.length < 4) return;
          quatReadingActive = true;
          const screenAngle = getScreenOrientationAngle();
          const magneticHeading = computeQuaternionHeading(q[0], q[1], q[2], q[3], screenAngle);
          const trueHeading = normalizeDegrees(magneticHeading + declinationRef.current);
          if (spikeCountRef.current < 6) {
            setCalibrationState('good');
          }
          ingestTrueHeading(trueHeading);
        };
        sensor.addEventListener('reading', onQuatReading);
        sensor.addEventListener('error', () => {
          // Silently fall back to deviceorientationabsolute / deviceorientation below
          try {
            sensor.stop();
          } catch {
            // ignore
          }
        });
        sensor.start();
        activeQuatSensor = sensor;
      } catch {
        activeQuatSensor = null;
      }
    }

    // Priority 2/3: DeviceOrientation events (never mix absolute + standard when both exist on Android!)
    const hasAbsoluteSupport = 'ondeviceorientationabsolute' in window;
    const onAbsolute = (e: Event) => {
      if (quatReadingActive) return;
      handleOrientationEvent(e as DeviceOrientationEvent, true);
    };
    const onStandard = (e: Event) => {
      if (quatReadingActive) return;
      handleOrientationEvent(e as DeviceOrientationEvent, false);
    };

    if ('DeviceOrientationEvent' in window) {
      if (hasAbsoluteSupport) {
        win.addEventListener('deviceorientationabsolute', onAbsolute, true);
      } else {
        win.addEventListener('deviceorientation', onStandard, true);
      }
    } else if (!activeQuatSensor) {
      setSensorStatus('unavailable');
      return;
    }

    const detectTimer = window.setTimeout(() => {
      if (!absoluteReceivedRef.current) {
        setSensorStatus(relativeReceivedRef.current ? 'relative_only' : 'unavailable');
      }
    }, 2200);

    return () => {
      window.clearTimeout(detectTimer);
      if (activeQuatSensor) {
        try {
          activeQuatSensor.stop();
        } catch {
          // ignore
        }
      }
      if (hasAbsoluteSupport) {
        win.removeEventListener('deviceorientationabsolute', onAbsolute, true);
      } else {
        win.removeEventListener('deviceorientation', onStandard, true);
      }
    };
  }, [sensorEnabled, listenerVersion, handleOrientationEvent, ingestTrueHeading]);

  const handleRequestIosCompass = async () => {
    try {
      const req = (
        DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      ).requestPermission;
      if (typeof req === 'function') {
        const result = await req();
        if (result === 'granted') {
          setSensorStatus('detecting');
          setSensorEnabled(true);
          setListenerVersion((v) => v + 1);
        } else {
          setSensorStatus('permission_denied');
          setSensorEnabled(false);
        }
      }
    } catch {
      setSensorStatus('permission_denied');
      setSensorEnabled(false);
    }
  };

  const handleRecalibrate = () => {
    targetHeadingRef.current = null;
    smoothHeadingRef.current = null;
    lastRawHeadingRef.current = null;
    spikeCountRef.current = 0;
    setCalibrationState('good');
    setShowCalibrationGuide(true);
    if (sensorStatus === 'needs_ios_permission' || sensorStatus === 'permission_denied') {
      void handleRequestIosCompass();
    } else {
      setSensorStatus('detecting');
      setSensorEnabled(true);
      setListenerVersion((v) => v + 1);
    }
  };

  const isLiveCompass = sensorStatus === 'active' && trueHeadingDeg !== null;
  const headingRounded = trueHeadingDeg !== null ? Math.round(trueHeadingDeg) % 360 : null;
  const headingCardinal = headingRounded !== null ? getCardinalForDegrees(headingRounded) : null;

  // Dial rotates by -smoothDialHeading when real magnetometer is active;
  // when no compass sensor is available, True North stays fixed at top (0°) so the Kaaba marker still shows the true geometric angle clearly without faking live heading.
  const dialRotationDeg = isLiveCompass ? -smoothDialHeading : 0;
  const angleDelta =
    isLiveCompass && trueHeadingDeg !== null
      ? getShortestAngleDelta(trueHeadingDeg, qibla.bearingDeg)
      : null;
  const absDelta = angleDelta !== null ? Math.abs(Math.round(angleDelta)) : null;
  const isFacingQibla =
    qibla.isAtKaaba || (isLiveCompass && absDelta !== null && absDelta <= 5);

  // Vibration feedback once upon entering exact Qibla alignment (if supported & enabled)
  useEffect(() => {
    if (isLiveCompass && isFacingQibla && !lastAlignedRef.current && hapticsEnabled) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([45, 35, 45]);
        } catch {
          // Ignore browsers blocking vibration without gesture
        }
      }
    }
    lastAlignedRef.current = isFacingQibla;
  }, [isFacingQibla, isLiveCompass, hapticsEnabled]);

  // Street-level Map Qibla Line (Leaflet)
  useEffect(() => {
    if (viewMode !== 'map' || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [location.lat, location.lng],
      zoom: 17,
      zoomControl: true,
    });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const userDot = L.divIcon({
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;position:relative;">
        <span style="position:absolute;width:28px;height:28px;border-radius:9999px;background:rgba(6,59,44,0.22);"></span>
        <span style="width:14px;height:14px;border-radius:9999px;background:#063B2C;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
      </div>`,
    });
    L.marker([location.lat, location.lng], { icon: userDot }).addTo(map);

    if (!qibla.isAtKaaba) {
      const rayPoints: L.LatLngExpression[] = [
        [location.lat, location.lng],
        ...[0.15, 0.5, 2, 10, 50].map((distKm) => {
          const pt = getDestinationPoint(location.lat, location.lng, qibla.bearingDeg, distKm);
          return [pt.lat, pt.lng] as L.LatLngExpression;
        }),
      ];

      L.polyline(rayPoints, {
        color: '#063B2C',
        weight: 7,
        opacity: 0.3,
      }).addTo(map);
      L.polyline(rayPoints, {
        color: '#D97706',
        weight: 3.5,
        opacity: 0.95,
        dashArray: '10 6',
      }).addTo(map);

      const badgePt = getDestinationPoint(location.lat, location.lng, qibla.bearingDeg, 0.14);
      const kaabaMarker = L.divIcon({
        className: '',
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        html: `<div style="width:42px;height:42px;border-radius:14px;background:#063B2C;border:2.5px solid #F3C46B;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,0.3);">
          <div style="width:20px;height:20px;background:#111827;border:1.5px solid #F3C46B;border-radius:3px;position:relative;">
            <div style="position:absolute;top:4px;left:0;right:0;height:2.5px;background:#F3C46B;"></div>
          </div>
        </div>`,
      });
      L.marker([badgePt.lat, badgePt.lng], { icon: kaabaMarker })
        .addTo(map)
        .bindTooltip(`Qibla · ${qibla.bearingRounded}° ${qibla.cardinal}`, {
          permanent: true,
          direction: 'top',
          offset: [0, -22],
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

  const degreeTicks = useMemo(() => Array.from({ length: 72 }, (_, i) => i * 5), []);
  const supportsVibration =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  const declinationLabel = `${qibla.magneticDeclinationDeg >= 0 ? '+' : ''}${qibla.magneticDeclinationDeg.toFixed(1)}°`;

  return (
    <div className="screen-pattern-waves min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-4 pb-28 lg:pb-12">
        {/* TOP SUMMARY HEADER: Your Qibla Direction + Location + Actions */}
        <section className="rounded-[24px] border border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-5 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#063B2C] shadow-xs border border-[#F3C46B]/40">
                  <KaabaIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h1 className="font-display-serif text-xl sm:text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
                    Your Qibla Direction
                  </h1>
                  <p className="text-xs sm:text-sm text-[#55635C] dark:text-slate-300">
                    Qibla:{' '}
                    <strong className="font-mono-tabular text-[#063B2C] dark:text-emerald-300">
                      {qibla.bearingRounded}° from North
                    </strong>{' '}
                    <span aria-hidden="true">·</span> {qibla.cardinalFull}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-[#55635C] dark:text-slate-400">
                <span className="inline-flex items-center gap-1 font-medium text-[#141A17] dark:text-slate-200">
                  <MapPin className="h-3.5 w-3.5 text-[#063B2C] dark:text-emerald-400 shrink-0" />
                  <span>Location: {location.label}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {Math.round(qibla.distanceKm).toLocaleString()} km to Makkah
                </span>
                <span aria-hidden="true">·</span>
                <span>{location.source === 'gps' ? 'Live GPS' : 'Manual location'}</span>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => detectLiveGps(true)}
                disabled={gpsStatus === 'locating'}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] dark:hover:bg-[#1A382E] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LocateFixed
                  className={`h-4 w-4 shrink-0 ${gpsStatus === 'locating' ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{gpsStatus === 'locating' ? 'Detecting GPS...' : 'Use Current GPS'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLocationPicker(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] transition-colors cursor-pointer whitespace-nowrap"
              >
                <MapPin className="h-4 w-4 text-[#F3C46B] shrink-0" aria-hidden="true" />
                <span>Change Location</span>
              </button>
            </div>
          </div>

          {gpsMessage && (
            <div className="mt-3.5 flex flex-col gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{gpsMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowLocationPicker(true)}
                className="min-h-[36px] shrink-0 self-start sm:self-auto rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer whitespace-nowrap"
              >
                Select Manually
              </button>
            </div>
          )}
        </section>

        {/* MAIN 2-COLUMN WORKSPACE ON DESKTOP, STACKED ON MOBILE */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* LEFT / PRIMARY COLUMN: COMPASS OR MAP QIBLA LINE */}
          <section className="rounded-[24px] border border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-5 shadow-xs lg:col-span-7 space-y-5">
            {/* Segmented Mode Switch: Compass | Map Line */}
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-1">
              <button
                type="button"
                onClick={() => setViewMode('compass')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'compass'
                    ? 'bg-[#063B2C] text-white shadow-xs'
                    : 'text-[#55635C] dark:text-slate-300 hover:text-[#141A17]'
                }`}
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Qibla Compass</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'map'
                    ? 'bg-[#063B2C] text-white shadow-xs'
                    : 'text-[#55635C] dark:text-slate-300 hover:text-[#141A17]'
                }`}
              >
                <MapIcon className="h-4 w-4" aria-hidden="true" />
                <span>Map Qibla Line</span>
              </button>
            </div>

            {viewMode === 'compass' ? (
              <div className="flex flex-col items-center">
                {/* LIVE DIRECTION / ALIGNMENT / SENSOR STATUS BANNER */}
                {qibla.isAtKaaba ? (
                  <div className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-emerald-600/20">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <span>You are at Masjid al-Haram, Makkah</span>
                  </div>
                ) : isLiveCompass ? (
                  isFacingQibla ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition-colors"
                    >
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <span>You are facing Qibla</span>
                    </div>
                  ) : (
                    <div className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-4 py-3 text-sm font-bold text-[#063B2C] dark:text-emerald-200">
                      <RotateCw
                        className={`h-4 w-4 shrink-0 ${angleDelta !== null && angleDelta < 0 ? '-scale-x-100' : ''}`}
                      />
                      <span>
                        {angleDelta !== null && angleDelta > 0
                          ? `Rotate Right ${absDelta}° toward Kaaba`
                          : `Rotate Left ${absDelta}° toward Kaaba`}
                      </span>
                    </div>
                  )
                ) : sensorStatus === 'needs_ios_permission' ? (
                  <div className="mb-4 flex w-full flex-col items-center gap-2.5 rounded-2xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9]/90 dark:bg-[#132922] p-3.5 text-center">
                    <p className="text-xs font-medium text-[#141A17] dark:text-slate-200">
                      Tap below to allow access to your phone&apos;s compass sensor for real-time Qibla rotation.
                    </p>
                    <button
                      type="button"
                      onClick={handleRequestIosCompass}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#063B2C] px-5 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                    >
                      <Compass className="h-4 w-4 text-[#F3C46B]" />
                      <span>Enable Compass Sensor</span>
                    </button>
                  </div>
                ) : sensorStatus === 'permission_denied' ? (
                  <div className="mb-4 flex w-full flex-col gap-2 rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs text-rose-900 dark:text-rose-200">
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>
                        Compass sensor permission was denied. Enable Motion &amp; Orientation access in your browser settings, or use the Map Qibla Line tab to align with nearby streets.
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleRequestIosCompass}
                        className="min-h-[38px] rounded-xl bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
                      >
                        Try Again
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('map')}
                        className="min-h-[38px] rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-[#0C1F19] px-3.5 text-xs font-semibold text-rose-800 dark:text-rose-200 cursor-pointer"
                      >
                        Open Map Qibla Line
                      </button>
                    </div>
                  </div>
                ) : sensorStatus === 'detecting' ? (
                  <div className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900 bg-[#F6F2E9]/70 dark:bg-[#132922] px-4 py-2.5 text-xs font-semibold text-[#55635C] dark:text-slate-300">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#063B2C] dark:text-emerald-400" />
                    <span>Connecting to device compass sensor...</span>
                  </div>
                ) : (
                  <div className="mb-4 flex w-full flex-col gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        {sensorStatus === 'relative_only'
                          ? 'This device only provides relative motion without a true North magnetometer. Live compass heading is unavailable — use the Map Qibla Line to verify direction.'
                          : 'No compass sensor was detected on this device. Showing exact True North Qibla bearing below — switch to Map Qibla Line to align with your surroundings.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewMode('map')}
                      className="inline-flex min-h-[38px] self-start items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                    >
                      <MapIcon className="h-3.5 w-3.5 text-[#F3C46B]" />
                      <span>View Map Qibla Line</span>
                    </button>
                  </div>
                )}

                {/* TOP ALIGNMENT POINTER (Indicates top edge of phone) */}
                <div className="mb-1.5 flex flex-col items-center" aria-hidden="true">
                  <span
                    className={`mb-1 text-[10px] font-bold tracking-wider uppercase ${
                      isFacingQibla
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[#55635C] dark:text-slate-400'
                    }`}
                  >
                    {isLiveCompass ? 'Phone Top' : 'True North'}
                  </span>
                  <div
                    className={`h-0 w-0 border-x-[9px] border-x-transparent border-t-[12px] transition-colors ${
                      isFacingQibla
                        ? 'border-t-emerald-500'
                        : isLiveCompass
                          ? 'border-t-[#063B2C] dark:border-t-[#F3C46B]'
                          : 'border-t-rose-500'
                    }`}
                  />
                </div>

                {/* LARGE CIRCULAR ISLAMIC QIBLA COMPASS */}
                <div
                  className={`relative flex h-72 w-72 sm:h-80 sm:w-80 items-center justify-center rounded-full p-2.5 transition-shadow duration-300 ${
                    isFacingQibla
                      ? 'bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-[0_0_40px_rgba(16,185,129,0.42)] ring-4 ring-emerald-400/40'
                      : 'bg-gradient-to-b from-[#0A4E3A] to-[#052D21] shadow-xl ring-1 ring-[#063B2C]/20'
                  }`}
                >
                  {/* Rotating Compass Rose (rotates smoothly by -trueHeadingDeg when live sensor active) */}
                  <div
                    className="relative h-full w-full rounded-full border-2 border-[#E6C15A]/75 bg-white dark:bg-[#07241B] will-change-transform"
                    style={{ transform: `rotate(${dialRotationDeg}deg)` }}
                  >
                    {/* Subtle Islamic 8-point geometric filigree */}
                    <svg
                      viewBox="0 0 200 200"
                      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07] dark:opacity-[0.12]"
                      aria-hidden="true"
                    >
                      <circle cx="100" cy="100" r="78" fill="none" stroke="#063B2C" strokeWidth="1" />
                      <circle cx="100" cy="100" r="54" fill="none" stroke="#063B2C" strokeWidth="1" />
                      <rect
                        x="54"
                        y="54"
                        width="92"
                        height="92"
                        fill="none"
                        stroke="#063B2C"
                        strokeWidth="1"
                      />
                      <rect
                        x="54"
                        y="54"
                        width="92"
                        height="92"
                        fill="none"
                        stroke="#063B2C"
                        strokeWidth="1"
                        transform="rotate(45 100 100)"
                      />
                    </svg>

                    {/* 72 Degree Ticks (every 5°) */}
                    {degreeTicks.map((deg) => {
                      const isCardinal = deg % 90 === 0;
                      const isMajor = deg % 30 === 0;
                      const isMid = deg % 15 === 0;
                      return (
                        <div
                          key={deg}
                          className="absolute inset-0 flex justify-center"
                          style={{ transform: `rotate(${deg}deg)` }}
                        >
                          <div
                            className={
                              isCardinal
                                ? 'mt-1.5 h-3.5 w-1 rounded-full bg-[#063B2C] dark:bg-[#F3C46B]'
                                : isMajor
                                  ? 'mt-1.5 h-2.5 w-0.5 rounded-full bg-[#063B2C]/65 dark:bg-emerald-200/70'
                                  : isMid
                                    ? 'mt-1.5 h-2 w-px bg-[#55635C]/45 dark:bg-emerald-200/40'
                                    : 'mt-1.5 h-1.5 w-px bg-[#55635C]/25 dark:bg-emerald-200/20'
                            }
                          />
                        </div>
                      );
                    })}

                    {/* Cardinal & Intercardinal Direction Labels */}
                    <span className="absolute left-1/2 top-6 -translate-x-1/2 text-sm font-extrabold tracking-wider text-rose-600 dark:text-rose-400">
                      N
                    </span>
                    <span className="absolute right-6 top-1/2 -translate-y-1/2 text-xs font-extrabold text-[#063B2C] dark:text-emerald-200">
                      E
                    </span>
                    <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs font-extrabold text-[#063B2C] dark:text-emerald-200">
                      S
                    </span>
                    <span className="absolute left-6 top-1/2 -translate-y-1/2 text-xs font-extrabold text-[#063B2C] dark:text-emerald-200">
                      W
                    </span>

                    <span className="absolute right-[21%] top-[21%] text-[10px] font-semibold text-[#55635C]/75 dark:text-emerald-200/55">
                      NE
                    </span>
                    <span className="absolute right-[21%] bottom-[21%] text-[10px] font-semibold text-[#55635C]/75 dark:text-emerald-200/55">
                      SE
                    </span>
                    <span className="absolute left-[21%] bottom-[21%] text-[10px] font-semibold text-[#55635C]/75 dark:text-emerald-200/55">
                      SW
                    </span>
                    <span className="absolute left-[21%] top-[21%] text-[10px] font-semibold text-[#55635C]/75 dark:text-emerald-200/55">
                      NW
                    </span>

                    {/* QIBLA DIRECTION INDICATOR + KAABA MARKER (Locked to exact calculated bearingDeg) */}
                    <div
                      className="absolute inset-0 flex flex-col items-center"
                      style={{ transform: `rotate(${qibla.bearingDeg}deg)` }}
                    >
                      <div className="mt-2.5 flex flex-col items-center">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-2xl border-2 shadow-lg transition-transform ${
                            isFacingQibla
                              ? 'border-white bg-emerald-600 scale-110'
                              : 'border-[#E6C15A] bg-[#063B2C]'
                          }`}
                        >
                          <KaabaIcon className="h-6 w-6" />
                        </div>
                        {/* Tapered pointer ray from Kaaba toward center */}
                        <div
                          className={`h-20 sm:h-24 w-1.5 rounded-full ${
                            isFacingQibla
                              ? 'bg-gradient-to-b from-emerald-500 via-emerald-400 to-transparent'
                              : 'bg-gradient-to-b from-[#063B2C] via-[#D4A63B] to-transparent dark:from-[#F3C46B] dark:via-emerald-400'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Center Degree Readout Hub */}
                  <div
                    className={`pointer-events-none absolute flex h-24 w-24 sm:h-28 sm:w-28 flex-col items-center justify-center rounded-full border-2 text-center shadow-lg transition-colors ${
                      isFacingQibla
                        ? 'border-emerald-300 bg-emerald-700 text-white'
                        : 'border-[#DFBA5C]/70 bg-[#063B2C] text-white'
                    }`}
                  >
                    <span className="text-[10px] font-semibold tracking-wider text-emerald-100/85">
                      QIBLA
                    </span>
                    <span className="font-mono-tabular text-2xl sm:text-3xl font-bold leading-tight text-white">
                      {qibla.bearingRounded}°
                    </span>
                    <span className="text-[11px] font-bold text-[#F3C46B]">{qibla.cardinal}</span>
                  </div>
                </div>

                {/* CLEAN NUMERIC TELEMETRY STRIP BELOW COMPASS */}
                <div className="mt-5 grid w-full grid-cols-2 gap-3 border-t border-[#DCE4DF] dark:border-emerald-900/60 pt-4">
                  <div className="rounded-2xl bg-[#F6F2E9]/70 dark:bg-[#132922] px-4 py-3">
                    <p className="text-[11px] font-medium text-[#55635C] dark:text-slate-400">
                      Device Heading
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#141A17] dark:text-white">
                      {headingRounded !== null && headingCardinal
                        ? `${headingRounded}° ${headingCardinal.short}`
                        : 'Sensor unavailable'}
                    </p>
                    <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                      {isLiveCompass
                        ? `True North · Decl. ${declinationLabel}`
                        : 'Requires phone magnetometer'}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#F6F2E9]/70 dark:bg-[#132922] px-4 py-3 text-right">
                    <p className="text-[11px] font-medium text-[#55635C] dark:text-slate-400">
                      Qibla from North
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#063B2C] dark:text-emerald-300">
                      {qibla.bearingRounded}° {qibla.cardinal}
                    </p>
                    <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                      Kaaba 21.4225°N, 39.8262°E
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* MAP QIBLA LINE VIEW */
              <div className="space-y-3">
                <div className="overflow-hidden rounded-2xl border border-[#C8D3CD] dark:border-emerald-900">
                  <div
                    ref={mapContainerRef}
                    className="h-80 sm:h-96 w-full"
                    aria-label="Map showing great-circle Qibla line toward Makkah"
                  />
                </div>
                <p className="text-center text-xs text-[#55635C] dark:text-slate-300">
                  The gold great-circle line points straight from{' '}
                  <strong className="text-[#141A17] dark:text-white">{location.label}</strong> to the
                  Holy Kaaba (
                  <strong className="font-mono-tabular text-[#063B2C] dark:text-emerald-300">
                    {qibla.bearingRounded}° from North
                  </strong>
                  ). Align your prayer mat with nearby streets or walls shown on the map.
                </p>
              </div>
            )}
          </section>

          {/* RIGHT / SECONDARY COLUMN: CALIBRATION, ACCURACY & CONTROLS */}
          <div className="space-y-4 lg:col-span-5">
            {/* CALIBRATION WARNING & FIGURE-8 RECALIBRATION CARD */}
            <section
              className={`rounded-[24px] border p-5 shadow-xs ${
                calibrationState !== 'good'
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50/95 dark:bg-amber-950/35'
                  : 'border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                    {calibrationState === 'needs_calibration'
                      ? 'Compass Calibration Needed'
                      : calibrationState === 'tilt_warning'
                        ? 'Hold Phone Flat'
                        : 'Compass Calibration'}
                  </h2>
                  <p className="mt-1 text-xs text-[#55635C] dark:text-slate-300">
                    {calibrationState === 'needs_calibration'
                      ? `Compass interference detected${compassAccuracyDeg !== null && compassAccuracyDeg > 0 ? ` (±${compassAccuracyDeg}°)` : ''}. Move your phone in a figure-eight (∞) motion to restore accuracy.`
                      : calibrationState === 'tilt_warning'
                        ? 'Your phone is tilted steeply. Lay it flat parallel to the ground for accurate magnetic readings.'
                        : 'If the needle drifts or jumps, wave your phone smoothly in a figure-eight motion and tap Recalibrate.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRecalibrate}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#F3C46B]" aria-hidden="true" />
                  <span>Recalibrate</span>
                </button>
              </div>

              {(calibrationState !== 'good' || showCalibrationGuide) && (
                <div className="mt-4 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-white/90 dark:bg-[#081712]/80 p-4 space-y-3">
                  {/* Visual Figure-Eight Motion Diagram */}
                  <div className="flex items-center justify-center py-1">
                    <svg
                      viewBox="0 0 220 90"
                      className="h-20 w-48"
                      role="img"
                      aria-label="Move your phone in a figure-eight motion"
                    >
                      <path
                        d="M 110 45 C 145 10, 195 15, 195 45 C 195 75, 145 80, 110 45 C 75 10, 25 15, 25 45 C 25 75, 75 80, 110 45 Z"
                        fill="none"
                        stroke="#063B2C"
                        strokeWidth="4"
                        strokeDasharray="8 5"
                        className="dark:stroke-emerald-400"
                      />
                      <circle cx="110" cy="45" r="7" fill="#F3C46B" stroke="#063B2C" strokeWidth="2.5" />
                      <polygon points="154,18 164,22 155,28" fill="#063B2C" className="dark:fill-emerald-300" />
                      <polygon points="66,72 56,68 65,62" fill="#063B2C" className="dark:fill-emerald-300" />
                    </svg>
                  </div>

                  <ol className="space-y-1.5 text-xs text-[#141A17] dark:text-slate-200 list-decimal list-inside">
                    <li>Hold your phone comfortably in front of you away from metal surfaces.</li>
                    <li>Slowly trace a figure-eight (∞) in the air 2 to 3 times while rotating your wrist.</li>
                    <li>Hold the phone flat and level, then face toward the Kaaba marker.</li>
                  </ol>

                  {showCalibrationGuide && calibrationState === 'good' && (
                    <button
                      type="button"
                      onClick={() => setShowCalibrationGuide(false)}
                      className="text-xs font-semibold text-[#063B2C] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                    >
                      Done calibrating
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* HAPTIC FEEDBACK & TRUE NORTH INFO */}
            <section className="rounded-[24px] border border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300">
                    <Vibrate className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#141A17] dark:text-white">
                      Alignment Vibration
                    </p>
                    <p className="text-xs text-[#55635C] dark:text-slate-400">
                      {supportsVibration
                        ? 'Gentle vibration when facing Qibla'
                        : 'Vibration is not supported on this browser'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hapticsEnabled && supportsVibration}
                  disabled={!supportsVibration}
                  onClick={() => setHapticsEnabled((prev) => !prev)}
                  className={`min-h-[40px] rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    hapticsEnabled && supportsVibration
                      ? 'bg-[#063B2C] text-white'
                      : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-300'
                  }`}
                >
                  {hapticsEnabled && supportsVibration ? 'On' : 'Off'}
                </button>
              </div>

              <div className="border-t border-[#DCE4DF] dark:border-emerald-900/60 pt-3.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#55635C] dark:text-slate-400">Coordinates</p>
                  <p className="mt-0.5 font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                    {location.lat.toFixed(4)}°, {location.lng.toFixed(4)}°
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[#55635C] dark:text-slate-400">Magnetic Declination</p>
                  <p className="mt-0.5 font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                    {declinationLabel} (True North)
                  </p>
                </div>
              </div>
            </section>

            {/* MANDATORY ACCURACY & INTERFERENCE NOTE */}
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-[#F6F2E9]/70 dark:bg-[#0F241D] px-4 py-3.5 text-xs text-[#55635C] dark:text-slate-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
              <p>
                Keep your phone away from magnetic objects and electronic interference for better compass accuracy.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* MANUAL LOCATION PICKER (Search + Map Pin + Current GPS) */}
      <QiblaLocationPickerModal
        isOpen={showLocationPicker}
        currentLat={location.lat}
        currentLng={location.lng}
        currentLabel={location.label}
        onClose={() => setShowLocationPicker(false)}
        onSelectLocation={(picked) => {
          setLocation(picked);
          setGpsMessage(null);
          if (onSyncAppLocation) {
            onSyncAppLocation({
              locality: picked.area || picked.city,
              city: picked.city || picked.country || 'Selected Location',
              lat: picked.lat,
              lng: picked.lng,
              source: picked.source,
            });
          }
        }}
        onUseCurrentGps={() => detectLiveGps(true)}
      />
    </div>
  );
};

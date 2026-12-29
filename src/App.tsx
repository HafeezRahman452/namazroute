import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  Building2,
  Compass,
  Heart,
  Home,
  Map,
  Shield,
  User,
} from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AlarmsScreen } from './components/AlarmsScreen';
import { AuthModal, AuthSuccessPayload } from './components/AuthModal';
import { BismillahSplashScreen } from './components/BismillahSplashScreen';
import { FavouritesScreen } from './components/FavouritesScreen';
import { HomeScreen } from './components/HomeScreen';
import { IftarAndAlarmsModal, playAlarmPreviewTone } from './components/IftarAndAlarmsModal';
import { LiveMapScreen } from './components/LiveMapScreen';
import { LocationPickerModal } from './components/LocationPickerModal';
import { MasjidAdminDashboardModal } from './components/MasjidAdminDashboardModal';
import { MasjidDetailsScreen } from './components/MasjidDetailsScreen';
import { MasjidRegistrationModal } from './components/MasjidRegistrationModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrayerTimetableScreen } from './components/PrayerTimetableScreen';
import { ProfileSettingsScreen } from './components/ProfileSettingsScreen';
import { QiblaCompassModal } from './components/QiblaCompassModal';
import { ReportTimingModal } from './components/ReportTimingModal';
import { SearchScreen } from './components/SearchScreen';
import {
  SelectedLocationPreset,
  SplashAndOnboarding,
} from './components/SplashAndOnboarding';
import { SuperAdminLoginModal } from './components/SuperAdminLoginModal';
import { HYDERABAD_ROUTE_WAYPOINTS } from './data/hyderabadRoute';
import { isRtlLanguage, TRANSLATIONS } from './i18n/translations';
import {
  auth,
  authFetch,
  clearSessionToken,
  getSessionToken,
  logOut,
  signInWithGoogle,
} from './lib/firebase';
import {
  AppMode,
  AppTab,
  EnrichedMasjid,
  MasjidRecord,
  SmartNotificationItem,
  UserAlarmInfo,
  UserIftarSettingsInfo,
  UserLocationState,
  UserPreferences,
  UserProfile,
} from './types/masjid';
import {
  calculateBearing,
  formatDistanceKm,
  getRoutePositionAtProgress,
  haversineDistanceKm,
  isTargetAhead,
  isTargetBehind,
} from './utils/geo';
import {
  detectCurrentActivePrayer,
  evaluateMosqueJamaatStatus,
  getCalculatedIndiaTimetable,
  getCurrentLocalTime24,
  getCurrentTime24InTimezone,
  getNextPrayerInfo,
  selectBestMasjidPrayer,
} from './utils/prayerEngine';
import { calculateLocationSolarTimes } from './utils/solarIftar';
import {
  estimateDriveMinutes,
  estimateWalkMinutes,
  formatTime12h,
  minutesToTime24,
  timeToMinutes,
} from './utils/time';

const ONBOARDING_KEY = 'smf_onboarded_v2';
const SPLASH_GUARD_KEY = 'smf_splash_started_ts';
const PREFS_KEY = 'smf_prefs_v1';
const FAVS_KEY = 'smf_favs_v1';
const IFTAR_PREFS_KEY = 'smf_iftar_prefs_v1';
const LOCAL_ALARMS_KEY = 'smf_local_alarms_v1';

const DEFAULT_PREFS: UserPreferences = {
  language: 'en',
  darkMode: false,
  defaultRadiusKm: 5,
  passedHideThresholdKm: 1,
  defaultMode: 'city',
  notifyDistanceKm: 1,
  notifyFrequencyMin: 5,
  notifyCityMode: true,
  notifyHighwayMode: true,
  startingSoonWindowMin: 15,
  jamaatDurationMin: 10,
};

const DEFAULT_IFTAR_SETTINGS: UserIftarSettingsInfo = {
  enabled: true,
  alarmAtIftar: true,
  remind5Min: true,
  remind10Min: false,
  customReminderMin: 0,
  sound: 'adhan_soft',
};

function loadPrefs(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw
      ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<UserPreferences>) }
      : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadLocalFavs(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function loadLocalIftar(): UserIftarSettingsInfo {
  try {
    const raw = window.localStorage.getItem(IFTAR_PREFS_KEY);
    return raw
      ? { ...DEFAULT_IFTAR_SETTINGS, ...(JSON.parse(raw) as Partial<UserIftarSettingsInfo>) }
      : DEFAULT_IFTAR_SETTINGS;
  } catch {
    return DEFAULT_IFTAR_SETTINGS;
  }
}

function loadLocalAlarms(): UserAlarmInfo[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ALARMS_KEY);
    return raw ? (JSON.parse(raw) as UserAlarmInfo[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  // Entry flow state: Bismillah Loading Splash (strictly ONCE) -> Onboarding/Choice/Location or Home
  const [showLaunchSplash, setShowLaunchSplash] = useState<boolean>(() => {
    try {
      const lastTs = Number(window.sessionStorage.getItem(SPLASH_GUARD_KEY) || '0');
      const now = Date.now();
      // If a service worker or fast double-boot reloaded within 15s, do NOT replay splash a 2nd time
      if (lastTs > 0 && now - lastTs < 15000) {
        return false;
      }
      window.sessionStorage.setItem(SPLASH_GUARD_KEY, String(now));
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const [onboardingStep, setOnboardingStep] = useState<
    'splash' | 'simulator' | 'onboarding' | 'choice' | 'permission' | null
  >(() => (window.localStorage.getItem(ONBOARDING_KEY) ? null : 'simulator'));
  const pendingOnboardingActionRef = useRef<'register_user' | 'register_masjid' | 'login' | null>(
    null
  );

  // Core navigation & settings state (default to Live Map so logged-in users immediately see nearby Masjids on map)
  const [activeTab, setActiveTab] = useState<AppTab>('map');
  const [tabHistory, setTabHistory] = useState<AppTab[]>([]);

  const navigateToTab = useCallback((nextTab: AppTab) => {
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        setTabHistory((hist) => [...hist.slice(-15), prev]);
      }
      return nextTab;
    });
  }, []);

  const handleHeaderBack = useCallback(() => {
    if (tabHistory.length > 0) {
      const previous = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      setActiveTab(previous);
      return;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      return;
    }
    // On Home screen (testing mode): step back cleanly to Location Setup / Onboarding flow
    setOnboardingStep('permission');
  }, [activeTab, tabHistory]);
  const [preferences, setPreferences] = useState<UserPreferences>(loadPrefs);
  const [currentTime, setCurrentTime] = useState<string>(() =>
    getCurrentTime24InTimezone('Asia/Kolkata')
  );
  const [isManualTimeOverride, setIsManualTimeOverride] = useState<boolean>(false);
  const [mode, setMode] = useState<AppMode>('city');
  const [radiusKm, setRadiusKm] = useState<number>(5);

  // Location & live travel tracking state
  const [routeProgress, setRouteProgress] = useState<number>(0.015);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [overrideLocation, setOverrideLocation] = useState<UserLocationState | null>(null);
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);

  // Live PostgreSQL + OpenStreetMap area masjids
  const [rawMasjids, setRawMasjids] = useState<MasjidRecord[]>([]);
  const [loadingArea, setLoadingArea] = useState<boolean>(true);
  const [areaMeta, setAreaMeta] = useState({ databaseCount: 0, liveOsmCount: 0, totalCount: 0 });
  const [roadRoutes, setRoadRoutes] = useState<
    Record<string, { roadDistanceKm: number; driveDurationMin: number }>
  >({});
  const lastDiscoverAnchorRef = useRef<{ lat: number; lng: number; radiusKm: number } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Auth, favourites, Iftar & alarms, modals, notifications
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [favouriteIds, setFavouriteIds] = useState<string[]>(loadLocalFavs);
  const [iftarSettings, setIftarSettings] = useState<UserIftarSettingsInfo>(loadLocalIftar);
  const [personalAlarms, setPersonalAlarms] = useState<UserAlarmInfo[]>(loadLocalAlarms);
  const [selectedMasjidId, setSelectedMasjidId] = useState<string | null>(null);
  const [reportingMasjid, setReportingMasjid] = useState<EnrichedMasjid | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [showSuperAdminLogin, setShowSuperAdminLogin] = useState(false);
  const [masjidAdminTargetId, setMasjidAdminTargetId] = useState<number | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'register' | 'login' | 'recover'>('register');
  const [showMasjidRegModal, setShowMasjidRegModal] = useState(false);
  const [showIftarAlarmsModal, setShowIftarAlarmsModal] = useState(false);
  const [showQiblaModal, setShowQiblaModal] = useState(false);
  const [notifications, setNotifications] = useState<SmartNotificationItem[]>([]);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const triggeredAlarmsRef = useRef<Set<string>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const t = TRANSLATIONS[preferences.language];

  // Sync dark mode and RTL direction on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.darkMode);
    document.documentElement.dir = isRtlLanguage(preferences.language) ? 'rtl' : 'ltr';
    document.documentElement.lang = preferences.language;
  }, [preferences.darkMode, preferences.language]);

  const hydrateAuthenticatedUser = useCallback((payload: AuthSuccessPayload) => {
    setUserProfile(payload.user);
    if (Array.isArray(payload.favouriteIds) && payload.favouriteIds.length > 0) {
      setFavouriteIds((prev) => Array.from(new Set([...prev, ...payload.favouriteIds!])));
    }
    if (payload.iftarSettings) {
      setIftarSettings(payload.iftarSettings);
      window.localStorage.setItem(IFTAR_PREFS_KEY, JSON.stringify(payload.iftarSettings));
    }
    if (Array.isArray(payload.alarms)) {
      setPersonalAlarms(payload.alarms);
      window.localStorage.setItem(LOCAL_ALARMS_KEY, JSON.stringify(payload.alarms));
    }
  }, []);

  // Hydrate existing Mobile/Email session token on initial load AND sync Firebase Google auth
  useEffect(() => {
    let active = true;

    const hydrateCustomSession = async () => {
      if (!getSessionToken()) {
        if (active) setAuthChecked(true);
        return;
      }
      try {
        const res = await authFetch('/api/me');
        if (res.ok && active) {
          const data = (await res.json()) as AuthSuccessPayload;
          hydrateAuthenticatedUser(data);
        } else if (res.status === 401) {
          clearSessionToken();
        }
      } catch {
        // Non-fatal if offline
      } finally {
        if (active) setAuthChecked(true);
      }
    };
    void hydrateCustomSession();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        if (!getSessionToken() && active) {
          setUserProfile(null);
          setAuthChecked(true);
        }
        return;
      }
      try {
        const res = await authFetch('/api/me');
        if (res.ok && active) {
          const data = (await res.json()) as AuthSuccessPayload;
          hydrateAuthenticatedUser(data);
        }
      } catch {
        // Non-fatal if offline
      } finally {
        if (active) setAuthChecked(true);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [hydrateAuthenticatedUser]);

  const stopGpsWatch = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
  }, []);

  useEffect(() => () => stopGpsWatch(), [stopGpsWatch]);

  // Active User Location
  const simulatedLocation = useMemo(
    () => getRoutePositionAtProgress(HYDERABAD_ROUTE_WAYPOINTS, routeProgress),
    [routeProgress]
  );
  const userLocation: UserLocationState = overrideLocation ?? simulatedLocation;

  // GPS-accurate solar Iftar + calculated local prayer timetable
  const solarTimes = useMemo(
    () => calculateLocationSolarTimes(userLocation.lat, userLocation.lng, new Date()),
    [userLocation.lat, userLocation.lng]
  );
  const calculatedTimetable = useMemo(
    () => getCalculatedIndiaTimetable(userLocation.lat, userLocation.lng),
    [userLocation.lat, userLocation.lng]
  );
  const activePrayerInfo = useMemo(
    () => detectCurrentActivePrayer(currentTime, calculatedTimetable),
    [currentTime, calculatedTimetable]
  );
  const nextPrayerInfo = useMemo(
    () => getNextPrayerInfo(currentTime, calculatedTimetable),
    [currentTime, calculatedTimetable]
  );

  // Keep currentTime synced to the real live clock of the user's active location
  useEffect(() => {
    if (isManualTimeOverride) return;
    const syncLiveClock = () => {
      const liveNow = getCurrentTime24InTimezone(solarTimes.timezone);
      setCurrentTime((prev) => (prev === liveNow ? prev : liveNow));
    };
    syncLiveClock();
    const timer = window.setInterval(syncLiveClock, 15000);
    return () => window.clearInterval(timer);
  }, [solarTimes.timezone, isManualTimeOverride]);

  // Sync user's latest GPS area/city/timezone to backend when signed in (debounced)
  useEffect(() => {
    if (!userProfile) return;
    const timer = window.setTimeout(() => {
      void authFetch('/api/me/location', {
        method: 'POST',
        body: JSON.stringify({
          lat: userLocation.lat,
          lng: userLocation.lng,
          area: userLocation.locality,
          city: userLocation.city,
          timezone: solarTimes.timezone,
        }),
      }).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    userProfile,
    userLocation.lat,
    userLocation.lng,
    userLocation.locality,
    userLocation.city,
    solarTimes.timezone,
  ]);

  // Real-time local alarm runner (checks GPS Iftar & Personal Alarms every 30s)
  useEffect(() => {
    const checkAlarms = () => {
      const notifGranted =
        typeof Notification !== 'undefined' && Notification.permission === 'granted';
      if (!notifGranted) return;

      const now24 = getCurrentLocalTime24();
      const todayKey = new Date().toISOString().slice(0, 10);

      const fireAlert = (
        dedupeKey: string,
        notifType: 'iftar' | 'alarm',
        title: string,
        body: string,
        soundId: string
      ) => {
        if (triggeredAlarmsRef.current.has(dedupeKey)) return;
        triggeredAlarmsRef.current.add(dedupeKey);
        try {
          new Notification(title, { body });
        } catch {
          // Notification constructor unavailable
        }
        playAlarmPreviewTone(soundId);
        setNotifications((prev) => [
          {
            id: dedupeKey,
            masjidId: 'alarm',
            type: notifType,
            title,
            body,
            timestamp: formatTime12h(now24),
            isRead: false,
          },
          ...prev,
        ]);
      };

      // 1. Default Location-Based Iftar Alarm
      if (iftarSettings.enabled) {
        const iftarMin = timeToMinutes(solarTimes.iftar);
        const triggers: Array<{ offset: number; label: string }> = [];
        if (iftarSettings.alarmAtIftar) triggers.push({ offset: 0, label: 'Iftar Time Now!' });
        if (iftarSettings.remind5Min) triggers.push({ offset: 5, label: 'Iftar in 5 Minutes' });
        if (iftarSettings.remind10Min) triggers.push({ offset: 10, label: 'Iftar in 10 Minutes' });
        if (iftarSettings.customReminderMin > 0) {
          triggers.push({
            offset: iftarSettings.customReminderMin,
            label: `Iftar in ${iftarSettings.customReminderMin} Minutes`,
          });
        }
        for (const trig of triggers) {
          const target24 = minutesToTime24(iftarMin - trig.offset);
          if (target24 === now24) {
            fireAlert(
              `iftar-${todayKey}-${trig.offset}`,
              'iftar',
              trig.label,
              `Local Iftar for ${userLocation.locality} is at ${formatTime12h(solarTimes.iftar)}.`,
              iftarSettings.sound
            );
          }
        }
      }

      // 2. Personal Prayer Alarms
      for (const alarm of personalAlarms) {
        if (!alarm.isEnabled) continue;
        const targetMin = timeToMinutes(alarm.alarmTime) - (alarm.offsetMinutes || 0);
        const target24 = minutesToTime24(targetMin);
        if (target24 === now24) {
          fireAlert(
            `alarm-${alarm.id}-${todayKey}-${target24}`,
            'alarm',
            alarm.label,
            `Scheduled prayer alarm for ${formatTime12h(alarm.alarmTime)}.`,
            alarm.sound
          );
        }
      }
    };

    const interval = window.setInterval(checkAlarms, 30000);
    return () => window.clearInterval(interval);
  }, [iftarSettings, personalAlarms, solarTimes.iftar, userLocation.locality]);

  // Discover ALL masjids in the user's current area (PostgreSQL + Live OpenStreetMap)
  useEffect(() => {
    const queryRadius = Math.max(radiusKm, mode === 'highway' ? 25 : 5);
    const prev = lastDiscoverAnchorRef.current;
    if (
      prev &&
      haversineDistanceKm(prev.lat, prev.lng, userLocation.lat, userLocation.lng) < 0.65 &&
      prev.radiusKm >= queryRadius &&
      refreshTick === 0
    ) {
      return;
    }

    let cancelled = false;
    setLoadingArea(true);
    lastDiscoverAnchorRef.current = {
      lat: userLocation.lat,
      lng: userLocation.lng,
      radiusKm: queryRadius,
    };

    fetch(
      `/api/masjids/discover?lat=${userLocation.lat.toFixed(5)}&lng=${userLocation.lng.toFixed(
        5
      )}&radiusKm=${queryRadius}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            masjids?: MasjidRecord[];
            meta?: { databaseCount: number; liveOsmCount: number; totalCount: number };
          } | null
        ) => {
          if (cancelled || !data) return;
          setRawMasjids(data.masjids ?? []);
          if (data.meta) setAreaMeta(data.meta);
        }
      )
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingArea(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userLocation.lat, userLocation.lng, radiusKm, mode, refreshTick]);

  // Fetch OSRM Road-Route Distance & ETA for top nearest masjids
  useEffect(() => {
    if (rawMasjids.length === 0) return;
    const nearest = [...rawMasjids]
      .sort(
        (a, b) =>
          haversineDistanceKm(userLocation.lat, userLocation.lng, a.lat, a.lng) -
          haversineDistanceKm(userLocation.lat, userLocation.lng, b.lat, b.lng)
      )
      .slice(0, 10)
      .map((m) => ({ id: m.id, lat: m.lat, lng: m.lng }));

    const timer = window.setTimeout(() => {
      fetch('/api/route/eta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: { lat: userLocation.lat, lng: userLocation.lng },
          destinations: nearest,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            data: {
              routes?: Record<string, { roadDistanceKm: number; driveDurationMin: number }>;
            } | null
          ) => {
            if (data?.routes) setRoadRoutes(data.routes);
          }
        )
        .catch(() => {});
    }, 500);

    return () => window.clearTimeout(timer);
  }, [rawMasjids, userLocation.lat, userLocation.lng]);

  // Enrich all discovered masjids with distance, road ETA, bearing, and 5-state Jamaat status
  const allEnrichedMasjids = useMemo<EnrichedMasjid[]>(() => {
    return rawMasjids
      .map((m) => {
        const straightDistanceKm = haversineDistanceKm(
          userLocation.lat,
          userLocation.lng,
          m.lat,
          m.lng
        );
        const route = roadRoutes[m.id];
        const distanceKm = route ? route.roadDistanceKm : straightDistanceKm;
        const driveEtaMin = route
          ? route.driveDurationMin
          : estimateDriveMinutes(distanceKm, mode);
        const walkEtaMin = estimateWalkMinutes(distanceKm);
        const bearingDeg = calculateBearing(userLocation.lat, userLocation.lng, m.lat, m.lng);
        const isAhead = isTargetAhead(
          userLocation.lat,
          userLocation.lng,
          userLocation.headingDeg,
          m.lat,
          m.lng
        );
        const isBehind = isTargetBehind(
          userLocation.lat,
          userLocation.lng,
          userLocation.headingDeg,
          m.lat,
          m.lng
        );
        const { prayer: displayPrayer } = selectBestMasjidPrayer(
          currentTime,
          activePrayerInfo.prayer,
          m.timings,
          preferences.jamaatDurationMin
        );
        const rawSlot = m.timings[displayPrayer] ?? {
          azaan: null,
          jamaat: null,
          isVerified: false,
        };
        // If an OSM masjid has no committee-entered Jamaat yet, use local solar prayer start time so time is always accurate
        const solarFallbackStart =
          displayPrayer === 'Fajr'
            ? solarTimes.fajr
            : displayPrayer === 'Zohar'
            ? solarTimes.zohar
            : displayPrayer === 'Asr'
            ? solarTimes.asr
            : displayPrayer === 'Maghrib'
            ? solarTimes.maghrib
            : solarTimes.isha;
        const isEstimatedTiming = !rawSlot.jamaat;
        const selectedTiming = isEstimatedTiming
          ? {
              azaan: rawSlot.azaan ?? solarFallbackStart,
              jamaat: minutesToTime24(timeToMinutes(solarFallbackStart) + (displayPrayer === 'Maghrib' ? 5 : 15)),
              isVerified: false,
            }
          : rawSlot;
        const jamaatStatus = evaluateMosqueJamaatStatus(
          currentTime,
          selectedTiming.jamaat,
          driveEtaMin,
          preferences.startingSoonWindowMin,
          preferences.jamaatDurationMin
        );

        return {
          ...m,
          straightDistanceKm,
          distanceKm,
          isRoadDistance: Boolean(route),
          driveEtaMin,
          walkEtaMin,
          bearingDeg,
          isAhead,
          isBehind,
          displayPrayer,
          selectedTiming,
          jamaatStatus,
          isEstimatedTiming,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [
    rawMasjids,
    userLocation,
    roadRoutes,
    mode,
    activePrayerInfo.prayer,
    solarTimes,
    currentTime,
    preferences.startingSoonWindowMin,
    preferences.jamaatDurationMin,
  ]);

  // Auto-detect Highway stretch when travelling outside city
  useEffect(() => {
    if (userLocation.isHighwayStretch && mode === 'city') {
      setMode('highway');
      setRadiusKm(10);
    }
  }, [userLocation.isHighwayStretch, mode]);

  // Active filtered masjids for Home & Map
  const visibleMasjids = useMemo(() => {
    const isMoving = isSimulating || userLocation.source === 'gps';
    return allEnrichedMasjids.filter((m) => {
      if (m.straightDistanceKm > radiusKm) return false;
      if (mode === 'highway') {
        return m.isAhead || m.straightDistanceKm <= 2;
      }
      if (isMoving && m.isBehind && m.straightDistanceKm > preferences.passedHideThresholdKm) {
        return false;
      }
      return true;
    });
  }, [
    allEnrichedMasjids,
    radiusKm,
    mode,
    isSimulating,
    userLocation.source,
    preferences.passedHideThresholdKm,
  ]);

  const nextHighwayMasjid = useMemo(() => {
    const ahead = allEnrichedMasjids.filter(
      (m) => m.isAhead && m.straightDistanceKm <= Math.max(radiusKm, 25)
    );
    return ahead[0] ?? allEnrichedMasjids[0] ?? null;
  }, [allEnrichedMasjids, radiusKm]);

  // Smart Deduplicated Notifications Generator
  useEffect(() => {
    const alertsAllowed =
      mode === 'city' ? preferences.notifyCityMode : preferences.notifyHighwayMode;
    if (!alertsAllowed || visibleMasjids.length === 0) return;

    const newAlerts: SmartNotificationItem[] = [];
    for (const m of visibleMasjids) {
      if (m.distanceKm > preferences.notifyDistanceKm && mode === 'city') continue;

      if (m.jamaatStatus.code === 'happening_now') {
        const pLabel = m.displayPrayer === 'Asr' ? 'Asar' : m.displayPrayer;
        const key = `${m.id}-now-${m.displayPrayer}`;
        if (!notifiedKeysRef.current.has(key)) {
          notifiedKeysRef.current.add(key);
          newAlerts.push({
            id: key,
            masjidId: m.id,
            type: 'happening_now',
            title: `Jamaat Happening Now — ${m.name}`,
            body: `${pLabel} Jamaat at ${formatTime12h(
              m.selectedTiming.jamaat!
            )} (${formatDistanceKm(m.distanceKm)} away).`,
            timestamp: formatTime12h(currentTime),
            isRead: false,
          });
        }
      } else if (m.jamaatStatus.code === 'starting_soon' && m.isAhead) {
        const pLabel = m.displayPrayer === 'Asr' ? 'Asar' : m.displayPrayer;
        const key = `${m.id}-soon-${m.displayPrayer}`;
        if (!notifiedKeysRef.current.has(key)) {
          notifiedKeysRef.current.add(key);
          newAlerts.push({
            id: key,
            masjidId: m.id,
            type: 'starting_soon',
            title: `Jamaat Starting Soon — ${m.name}`,
            body: `${pLabel} at ${formatTime12h(
              m.selectedTiming.jamaat!
            )} · ${formatDistanceKm(m.distanceKm)} ahead.`,
            timestamp: formatTime12h(currentTime),
            isRead: false,
          });
        }
      }
    }

    if (newAlerts.length > 0) {
      setNotifications((prev) => [...newAlerts, ...prev].slice(0, 30));
    }
  }, [
    visibleMasjids,
    mode,
    preferences.notifyCityMode,
    preferences.notifyHighwayMode,
    preferences.notifyDistanceKm,
    activePrayerInfo.prayer,
    currentTime,
  ]);

  // Smooth Driving Simulator Loop
  useEffect(() => {
    if (!isSimulating) return;
    const timer = window.setInterval(() => {
      setRouteProgress((prev) => {
        const next = prev + 0.0026;
        if (next >= 1) {
          setIsSimulating(false);
          return 1;
        }
        return next;
      });
    }, 80);
    return () => window.clearInterval(timer);
  }, [isSimulating]);

  // Auto-dismiss transient toasts
  useEffect(() => {
    if (!toastMessage) return;
    const tmr = window.setTimeout(() => setToastMessage(null), 3800);
    return () => window.clearTimeout(tmr);
  }, [toastMessage]);

  useEffect(() => {
    if (!gpsStatusMessage) return;
    const tmr = window.setTimeout(() => setGpsStatusMessage(null), 4000);
    return () => window.clearTimeout(tmr);
  }, [gpsStatusMessage]);

  const showToast = useCallback((msg: string) => setToastMessage(msg), []);

  const handleUpdatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPreferences((prev) => {
        const next = { ...prev, ...patch };
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
        if (userProfile) {
          void authFetch('/api/me/preferences', {
            method: 'PUT',
            body: JSON.stringify(next),
          }).catch(() => {});
        }
        return next;
      });
    },
    [userProfile]
  );

  const handleSelectLocationPreset = useCallback(
    (preset: SelectedLocationPreset) => {
      stopGpsWatch();
      setIsSimulating(false);
      lastDiscoverAnchorRef.current = null;
      if (preset.source === 'simulated') {
        setOverrideLocation(null);
        setRouteProgress(0.015);
      } else {
        setOverrideLocation({
          lat: preset.lat,
          lng: preset.lng,
          headingDeg: 90,
          speedKmh: 0,
          locality: preset.locality,
          city: preset.city,
          roadLabel: `${preset.locality}, ${preset.city}`,
          isHighwayStretch: false,
          distanceFromStartKm: 0,
          totalRouteKm: 30,
          source: preset.source,
        });
      }
      showToast(`Discovering all masjids around ${preset.locality}, ${preset.city}`);
    },
    [stopGpsWatch, showToast]
  );

  const handleRequestRealGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatusMessage('Geolocation is not supported in this browser.');
      return;
    }

    if (gpsWatchIdRef.current !== null) {
      stopGpsWatch();
      setOverrideLocation(null);
      setGpsStatusMessage('Switched back to route simulator.');
      return;
    }

    setGpsStatusMessage('Starting live GPS tracking...');
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude, heading, speed } = pos.coords;
        let locality = 'Live GPS Area';
        let city = 'India';
        try {
          const r = await fetch(`/api/geocode/reverse?lat=${latitude}&lng=${longitude}`);
          if (r.ok) {
            const d = (await r.json()) as { area?: string; city?: string };
            if (d.area) locality = d.area;
            if (d.city) city = d.city;
          }
        } catch {
          // Keep default label
        }

        setIsSimulating(false);
        setOverrideLocation({
          lat: latitude,
          lng: longitude,
          headingDeg: typeof heading === 'number' && !Number.isNaN(heading) ? heading : 90,
          speedKmh: typeof speed === 'number' && !Number.isNaN(speed) ? Math.round(speed * 3.6) : 0,
          locality,
          city,
          roadLabel: `${locality}, ${city}`,
          isHighwayStretch: false,
          distanceFromStartKm: 0,
          totalRouteKm: 30,
          source: 'gps',
        });
        setGpsStatusMessage(`Live GPS active — ${locality}`);
      },
      () => {
        stopGpsWatch();
        setGpsStatusMessage(
          'Please enable your location to find nearby Masjids, or select your area manually.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 }
    );
    gpsWatchIdRef.current = watchId;
  }, [stopGpsWatch]);

  const handleToggleFavourite = useCallback(
    async (masjid: EnrichedMasjid) => {
      const exists = favouriteIds.includes(masjid.id);
      const next = exists
        ? favouriteIds.filter((id) => id !== masjid.id)
        : [...favouriteIds, masjid.id];
      setFavouriteIds(next);
      window.localStorage.setItem(FAVS_KEY, JSON.stringify(next));
      showToast(
        exists ? `Removed ${masjid.name} from favourites` : `Saved ${masjid.name} to favourites`
      );

      if (userProfile && masjid.dbId) {
        try {
          await authFetch(`/api/favourites/${masjid.dbId}`, {
            method: exists ? 'DELETE' : 'POST',
          });
        } catch {
          // Local favourite kept
        }
      }
    },
    [favouriteIds, userProfile, showToast]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      showToast('Signed in successfully.');
    } catch {
      showToast('Sign-in was cancelled or blocked.');
    } finally {
      setAuthLoading(false);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    if (getSessionToken()) {
      await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      clearSessionToken();
    }
    await logOut().catch(() => {});
    setUserProfile(null);
    window.localStorage.removeItem(ONBOARDING_KEY);
    setOnboardingStep('choice');
    showToast('Signed out securely.');
  }, [showToast]);

  const alertsEnabled =
    preferences.notifyCityMode || preferences.notifyHighwayMode || iftarSettings.enabled;

  const handleToggleAlerts = useCallback(async () => {
    const nextEnabled = !alertsEnabled;
    if (nextEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore browser permission rejection
      }
    }
    handleUpdatePreferences({
      notifyCityMode: nextEnabled,
      notifyHighwayMode: nextEnabled,
    });
    setIftarSettings((prev) => {
      const next = { ...prev, enabled: nextEnabled };
      window.localStorage.setItem(IFTAR_PREFS_KEY, JSON.stringify(next));
      return next;
    });
    showToast(
      nextEnabled
        ? 'Prayer & Iftar alerts turned ON.'
        : 'Prayer & Iftar alerts turned OFF.'
    );
  }, [alertsEnabled, handleUpdatePreferences, showToast]);

  // Show luxury Bismillah loading screen with full audio on app launch
  if (showLaunchSplash) {
    return (
      <BismillahSplashScreen
        isDataReady={!loadingArea && authChecked}
        onFinished={() => setShowLaunchSplash(false)}
      />
    );
  }

  // Strict registration/login gate (desktop & mobile): no unauthenticated user can enter the main app
  const requiresAuthGate = !userProfile;
  const effectiveOnboardingStep = onboardingStep ?? (requiresAuthGate ? 'choice' : null);

  if (effectiveOnboardingStep) {
    return (
      <>
        <SplashAndOnboarding
          initialStep={effectiveOnboardingStep}
          currentUser={userProfile}
          onAuthSuccess={(payload) => {
            hydrateAuthenticatedUser(payload);
            pendingOnboardingActionRef.current = null;
            showToast(`Welcome, ${payload.user.displayName}!`);
          }}
          onChooseRegisterUser={() => {
            pendingOnboardingActionRef.current = 'register_user';
          }}
          onChooseRegisterMasjid={() => {
            pendingOnboardingActionRef.current = 'register_masjid';
            setShowMasjidRegModal(true);
          }}
          onChooseSignIn={() => {
            pendingOnboardingActionRef.current = 'login';
          }}
          onClearChoice={() => {
            pendingOnboardingActionRef.current = null;
          }}
          onComplete={(loc) => {
            if (!userProfile) {
              setOnboardingStep('choice');
              return;
            }
            window.localStorage.setItem(ONBOARDING_KEY, '1');
            setOnboardingStep(null);
            handleSelectLocationPreset(loc);
            // Immediately land on Live Map with nearby Masjids searched & Live Map selected
            setActiveTab('map');
            setTabHistory([]);
            pendingOnboardingActionRef.current = null;
          }}
        />

        <MasjidRegistrationModal
          isOpen={showMasjidRegModal}
          currentUser={userProfile}
          defaultLat={userLocation.lat}
          defaultLng={userLocation.lng}
          defaultArea={userLocation.locality}
          defaultCity={userLocation.city}
          onClose={() => setShowMasjidRegModal(false)}
          onRegistered={(msg, newUser) => {
            if (newUser) {
              setUserProfile(newUser);
              setOnboardingStep('permission');
            }
            setShowMasjidRegModal(false);
            showToast(msg);
            lastDiscoverAnchorRef.current = null;
            setRefreshTick((n) => n + 1);
          }}
        />
      </>
    );
  }

  const selectedMasjid = selectedMasjidId
    ? allEnrichedMasjids.find((m) => m.id === selectedMasjidId) ?? null
    : null;

  const favouriteMasjids = allEnrichedMasjids.filter((m) => favouriteIds.includes(m.id));
  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const isSuperAdmin = userProfile?.role === 'super_admin';
  const primaryMembership = userProfile?.memberships?.[0] ?? null;
  const iftarAlarmActive =
    iftarSettings.enabled &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted';

  const canManageSelectedMasjid = Boolean(
    selectedMasjid?.dbId &&
      userProfile &&
      (userProfile.role === 'super_admin' ||
        userProfile.memberships?.some((mem) => mem.masjidId === selectedMasjid.dbId))
  );

  return (
    <div className="flex min-h-dvh w-full flex-col bg-white dark:bg-[#081712] text-[#141A17] dark:text-slate-100">
      {/* TOP HEADER */}
      <header className="safe-top sticky top-0 z-[600] border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#081712]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4">
          {/* Left: Circular Back Button + Heritage Emerald Brand */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handleHeaderBack}
              aria-label="Go back"
              title="Go back"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-white hover:bg-[#ECE5D5] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigateToTab('home')}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#063B2C] text-white shadow-xs border border-[#F3C46B]/40">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 3.5c-2.6 1.7-4.5 4.1-4.5 6.8v7.2h9v-7.2c0-2.7-1.9-5.1-4.5-6.8Z"
                    fill="#ffffff"
                  />
                  <path d="M10.3 17.5v-3.8c0-.95.75-1.7 1.7-1.7s1.7.75 1.7 1.7v3.8h-3.4Z" fill="#063B2C" />
                  <circle cx="12" cy="2.3" r="0.9" fill="#F3C46B" />
                </svg>
              </span>
              <span className="hidden sm:inline font-display-serif text-base font-bold tracking-tight text-[#141A17] dark:text-white whitespace-nowrap">
                {t.appName}
              </span>
            </button>
          </div>

          {/* Desktop Nav Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-[#55635C] dark:text-slate-300">
            {(
              [
                { id: 'home', label: t.home },
                { id: 'map', label: 'Live Map' },
                { id: 'search', label: t.search },
                { id: 'favourites', label: t.favourites },
                { id: 'alarms', label: 'Alarms' },
                { id: 'profile', label: 'Account' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === item.id
                    ? 'text-[#063B2C] dark:text-emerald-300 underline decoration-2 underline-offset-8'
                    : 'hover:text-[#141A17] dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right: Super Admin / Masjid Admin Shortcut, Qibla (desktop), Notification Bell, Account */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isSuperAdmin ? (
              <button
                type="button"
                onClick={() => setShowAdminDashboard(true)}
                aria-label="Open Super Admin Dashboard"
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-semibold text-white hover:bg-[#042C21] cursor-pointer whitespace-nowrap"
              >
                <Shield className="h-3.5 w-3.5 text-[#F3C46B]" />
                <span>Super Admin</span>
              </button>
            ) : primaryMembership ? (
              <button
                type="button"
                onClick={() => setMasjidAdminTargetId(primaryMembership.masjidId)}
                aria-label="Open My Masjid Dashboard"
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-semibold text-white hover:bg-[#042C21] cursor-pointer whitespace-nowrap"
              >
                <Building2 className="h-3.5 w-3.5 text-[#F3C46B]" />
                <span>My Masjid</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setShowQiblaModal(true)}
              aria-label="Open Qibla Direction Compass"
              title="Qibla Direction"
              className="hidden lg:inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer whitespace-nowrap"
            >
              <Compass className="h-4.5 w-4.5 shrink-0" />
              <span>Qibla</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNotificationsDrawer(true)}
              aria-label="Open smart notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#141A17] dark:text-slate-300 hover:bg-[#F6F2E9] dark:hover:bg-[#132922] cursor-pointer"
            >
              <Bell className="h-5 w-5" />
              {unreadNotifCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#063B2C] px-1 font-mono-tabular text-[10px] font-bold text-white">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateToTab('profile')}
              aria-label="Open account and settings"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300'
                  : 'text-[#141A17] dark:text-slate-300 hover:bg-[#F6F2E9] dark:hover:bg-[#132922]'
              }`}
            >
              <User className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* ACTIVE SCREEN CONTENT */}
      <main className="flex-1">
        {activeTab === 'home' && (
          <HomeScreen
            t={t}
            userLocation={userLocation}
            currentTime={currentTime}
            isLiveTime={!isManualTimeOverride}
            onChangeTime={(hhmm) => {
              setIsManualTimeOverride(true);
              setCurrentTime(hhmm);
            }}
            onResetToLiveTime={() => {
              setIsManualTimeOverride(false);
              setCurrentTime(getCurrentTime24InTimezone(solarTimes.timezone));
            }}
            activePrayer={activePrayerInfo.prayer}
            activePrayerWindow={activePrayerInfo.window}
            activePrayerStatusText={activePrayerInfo.statusText}
            nextPrayer={nextPrayerInfo}
            solarTimes={solarTimes}
            iftarAlarmActive={iftarAlarmActive}
            alertsEnabled={alertsEnabled}
            onToggleAlerts={handleToggleAlerts}
            savedMasjids={favouriteMasjids}
            masjids={visibleMasjids}
            loadingArea={loadingArea}
            areaMeta={areaMeta}
            radiusKm={radiusKm}
            onChangeRadius={setRadiusKm}
            onSelectMasjid={(m) => setSelectedMasjidId(m.id)}
            onNavigateTab={navigateToTab}
            onLaunchMode={(targetMode, startTravel) => {
              setMode(targetMode);
              setRadiusKm(targetMode === 'highway' ? 10 : 2);
              navigateToTab('map');
              if (startTravel) {
                stopGpsWatch();
                setOverrideLocation(null);
                setIsSimulating(true);
              }
            }}
            onOpenTimetable={() => setShowTimetableModal(true)}
            onOpenIftarAlarms={() => setShowIftarAlarmsModal(true)}
            onOpenQibla={() => setShowQiblaModal(true)}
            onOpenRegisterMasjid={() => setShowMasjidRegModal(true)}
            onOpenLocationPicker={() => setShowLocationPicker(true)}
            onRequestLiveGps={handleRequestRealGps}
          />
        )}

        {activeTab === 'map' && (
          <LiveMapScreen
            userLocation={userLocation}
            masjids={visibleMasjids}
            activePrayer={activePrayerInfo.prayer}
            currentTime={currentTime}
            mode={mode}
            onChangeMode={(nextMode) => {
              setMode(nextMode);
              setRadiusKm(nextMode === 'highway' ? 10 : 2);
            }}
            radiusKm={radiusKm}
            onChangeRadius={setRadiusKm}
            passedHideThresholdKm={preferences.passedHideThresholdKm}
            onChangePassedHideThreshold={(km) =>
              handleUpdatePreferences({ passedHideThresholdKm: km })
            }
            routeWaypoints={HYDERABAD_ROUTE_WAYPOINTS}
            routeProgress={routeProgress}
            isSimulating={isSimulating}
            onTogglePlay={() => {
              stopGpsWatch();
              setOverrideLocation(null);
              setRouteProgress((p) => (p >= 0.995 ? 0 : p));
              setIsSimulating((p) => !p);
            }}
            onStepForward={() => {
              stopGpsWatch();
              setOverrideLocation(null);
              setIsSimulating(false);
              setRouteProgress((p) => Math.min(1, p + 0.045));
            }}
            onResetRoute={() => {
              stopGpsWatch();
              setOverrideLocation(null);
              setIsSimulating(false);
              setRouteProgress(0.015);
              setMode('city');
              setRadiusKm(2);
            }}
            onSeekRoute={(p) => {
              stopGpsWatch();
              setOverrideLocation(null);
              setRouteProgress(p);
            }}
            onRequestRealGps={handleRequestRealGps}
            gpsStatusMessage={gpsStatusMessage}
            nextHighwayMasjid={nextHighwayMasjid}
            onOpenDetails={(m) => {
              const inList = allEnrichedMasjids.some((x) => x.id === m.id);
              if (!inList) {
                setRawMasjids((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
              }
              setSelectedMasjidId(m.id);
            }}
          />
        )}

        {activeTab === 'search' && (
          <SearchScreen
            activePrayer={activePrayerInfo.prayer}
            userLocation={userLocation}
            currentAreaMasjids={allEnrichedMasjids}
            onSelectMasjid={(m) => setSelectedMasjidId(m.id)}
            onJumpToArea={(preset) => {
              handleSelectLocationPreset(preset);
              setActiveTab('map');
            }}
          />
        )}

        {activeTab === 'favourites' && (
          <FavouritesScreen
            favourites={favouriteMasjids}
            allNearbyMasjids={allEnrichedMasjids}
            favouriteIds={favouriteIds}
            activePrayer={activePrayerInfo.prayer}
            userLocation={userLocation}
            onSelectMasjid={(m) => setSelectedMasjidId(m.id)}
            onToggleFavourite={handleToggleFavourite}
            onJumpToArea={(preset) => {
              handleSelectLocationPreset(preset);
              setActiveTab('map');
            }}
          />
        )}

        {activeTab === 'alarms' && (
          <AlarmsScreen
            userLocation={userLocation}
            solarTimes={solarTimes}
            iftarSettings={iftarSettings}
            alarms={personalAlarms}
            nearbyMasjids={allEnrichedMasjids}
            onOpenIftarModal={() => setShowIftarAlarmsModal(true)}
            onUpdateAlarms={(next) => {
              setPersonalAlarms(next);
              window.localStorage.setItem(LOCAL_ALARMS_KEY, JSON.stringify(next));
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileSettingsScreen
            userProfile={userProfile}
            authLoading={authLoading}
            onOpenAuthModal={(m) => {
              setAuthModalMode(m);
              setShowAuthModal(true);
            }}
            onOpenRegisterMasjid={() => setShowMasjidRegModal(true)}
            onOpenIftarAlarms={() => setShowIftarAlarmsModal(true)}
            onOpenQibla={() => setShowQiblaModal(true)}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            onOpenSuperAdminDashboard={() => {
              if (isSuperAdmin) {
                setShowAdminDashboard(true);
              } else {
                setShowSuperAdminLogin(true);
              }
            }}
            onOpenSuperAdminLogin={() => setShowSuperAdminLogin(true)}
            onOpenMasjidDashboard={(mId) => setMasjidAdminTargetId(mId)}
            onReplayOnboarding={() => setOnboardingStep('splash')}
          />
        )}
      </main>

      {/* MOBILE 5-TAB BOTTOM NAVIGATION BAR: Home | Live Map | Alarms | Qibla | Saved (Account stays in top header) */}
      <nav
        aria-label="Bottom navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-[700] border-t border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#081712]/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center gap-1">
          {[
            {
              key: 'home',
              label: 'Home',
              icon: Home,
              active: !showQiblaModal && activeTab === 'home',
              onClick: () => {
                setShowQiblaModal(false);
                navigateToTab('home');
              },
            },
            {
              key: 'map',
              label: 'Live Map',
              icon: Map,
              active: !showQiblaModal && (activeTab === 'map' || activeTab === 'search'),
              onClick: () => {
                setShowQiblaModal(false);
                navigateToTab('map');
              },
            },
            {
              key: 'alarms',
              label: 'Alarms',
              icon: AlarmClock,
              active: !showQiblaModal && activeTab === 'alarms',
              onClick: () => {
                setShowQiblaModal(false);
                navigateToTab('alarms');
              },
            },
            {
              key: 'qibla',
              label: 'Qibla',
              icon: Compass,
              active: showQiblaModal,
              onClick: () => setShowQiblaModal(true),
            },
            {
              key: 'favourites',
              label: 'Saved',
              icon: Heart,
              active: !showQiblaModal && activeTab === 'favourites',
              onClick: () => {
                setShowQiblaModal(false);
                navigateToTab('favourites');
              },
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors cursor-pointer ${
                  item.active
                    ? 'bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300'
                    : 'text-[#55635C] dark:text-slate-400'
                }`}
              >
                <Icon className={`h-5 w-5 ${item.active ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
                <span className={`text-[10px] tracking-tight whitespace-nowrap ${item.active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MODALS & DRAWERS */}
      <MasjidDetailsScreen
        masjid={selectedMasjid}
        activePrayer={activePrayerInfo.prayer}
        userLocation={userLocation}
        isFavourite={selectedMasjid ? favouriteIds.includes(selectedMasjid.id) : false}
        canManageThisMasjid={canManageSelectedMasjid}
        onClose={() => setSelectedMasjidId(null)}
        onToggleFavourite={handleToggleFavourite}
        onOpenReportModal={(m) => setReportingMasjid(m)}
        onOpenAlarms={() => {
          setSelectedMasjidId(null);
          navigateToTab('alarms');
        }}
        onOpenMasjidDashboard={(mId) => {
          setSelectedMasjidId(null);
          setMasjidAdminTargetId(mId);
        }}
      />

      <ReportTimingModal
        masjid={reportingMasjid}
        initialPrayer={activePrayerInfo.prayer}
        onClose={() => setReportingMasjid(null)}
        onSubmitted={(msg) => showToast(msg)}
      />

      <LocationPickerModal
        isOpen={showLocationPicker}
        currentArea={userLocation.locality}
        currentCity={userLocation.city}
        onClose={() => setShowLocationPicker(false)}
        onSelectLocation={handleSelectLocationPreset}
        onRequestLiveGps={handleRequestRealGps}
      />

      <PrayerTimetableScreen
        isOpen={showTimetableModal}
        userLocation={userLocation}
        activePrayer={activePrayerInfo.prayer}
        calculatedTimetable={calculatedTimetable}
        masjids={allEnrichedMasjids}
        onClose={() => setShowTimetableModal(false)}
      />

      <NotificationsDrawer
        isOpen={showNotificationsDrawer}
        notifications={notifications}
        onClose={() => setShowNotificationsDrawer(false)}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
        }
        onSelectMasjidById={(id) => setSelectedMasjidId(id)}
      />

      <AuthModal
        isOpen={showAuthModal}
        initialMode={authModalMode}
        currentArea={userLocation.locality}
        currentCity={userLocation.city}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={(payload) => {
          hydrateAuthenticatedUser(payload);
          setActiveTab('map');
          showToast(`Welcome, ${payload.user.displayName}!`);
        }}
        onGoogleSignIn={handleGoogleSignIn}
      />

      <MasjidRegistrationModal
        isOpen={showMasjidRegModal}
        currentUser={userProfile}
        defaultLat={userLocation.lat}
        defaultLng={userLocation.lng}
        defaultArea={userLocation.locality}
        defaultCity={userLocation.city}
        onClose={() => setShowMasjidRegModal(false)}
        onRegistered={(msg, newUser) => {
          if (newUser) setUserProfile(newUser);
          showToast(msg);
          lastDiscoverAnchorRef.current = null;
          setRefreshTick((n) => n + 1);
        }}
      />

      <IftarAndAlarmsModal
        isOpen={showIftarAlarmsModal}
        userLocation={userLocation}
        solarTimes={solarTimes}
        currentUser={userProfile}
        iftarSettings={iftarSettings}
        alarms={personalAlarms}
        nearbyMasjids={allEnrichedMasjids}
        onClose={() => setShowIftarAlarmsModal(false)}
        onChangeLocation={() => {
          setShowIftarAlarmsModal(false);
          setShowLocationPicker(true);
        }}
        onUpdateIftarSettings={(next) => {
          setIftarSettings(next);
          window.localStorage.setItem(IFTAR_PREFS_KEY, JSON.stringify(next));
        }}
        onUpdateAlarms={(next) => {
          setPersonalAlarms(next);
          window.localStorage.setItem(LOCAL_ALARMS_KEY, JSON.stringify(next));
        }}
      />

      <MasjidAdminDashboardModal
        isOpen={masjidAdminTargetId !== null}
        masjidId={masjidAdminTargetId}
        onClose={() => setMasjidAdminTargetId(null)}
        onDataChanged={() => {
          lastDiscoverAnchorRef.current = null;
          setRefreshTick((n) => n + 1);
        }}
      />

      <AdminDashboardModal
        isOpen={showAdminDashboard && isSuperAdmin}
        onClose={() => setShowAdminDashboard(false)}
        onOpenMasjidDashboard={(mId) => {
          setShowAdminDashboard(false);
          setMasjidAdminTargetId(mId);
        }}
        onDataChanged={() => {
          lastDiscoverAnchorRef.current = null;
          setRefreshTick((n) => n + 1);
        }}
      />

      <SuperAdminLoginModal
        isOpen={showSuperAdminLogin}
        onClose={() => setShowSuperAdminLogin(false)}
        onAuthenticated={(payload) => {
          hydrateAuthenticatedUser(payload);
          showToast('Super Admin unlocked securely.');
          setShowAdminDashboard(true);
        }}
      />

      {showQiblaModal && (
        <QiblaCompassModal
          initialLat={userLocation.lat}
          initialLng={userLocation.lng}
          initialLabel={`${userLocation.locality}, ${userLocation.city}`}
          onClose={() => setShowQiblaModal(false)}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          className="fixed top-20 left-1/2 z-[1250] -translate-x-1/2 rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xl"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

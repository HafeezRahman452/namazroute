import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Check,
  Clock,
  Compass,
  LocateFixed,
  LogIn,
  MapPin,
  Navigation,
  Search,
  UserPlus,
} from 'lucide-react';
import { BismillahSplashScreen } from './BismillahSplashScreen';

export interface SelectedLocationPreset {
  locality: string;
  city: string;
  lat: number;
  lng: number;
  source: 'gps' | 'manual' | 'simulated';
}

interface SplashAndOnboardingProps {
  initialStep?: 'splash' | 'onboarding' | 'choice' | 'permission';
  onComplete: (location: SelectedLocationPreset) => void;
  onChooseRegisterUser: () => void;
  onChooseRegisterMasjid: () => void;
  onChooseSignIn: () => void;
  onClearChoice?: () => void;
}

const INDIA_PRESETS: Array<{ locality: string; city: string; lat: number; lng: number }> = [
  { locality: 'Dilsukhnagar', city: 'Hyderabad', lat: 17.3688, lng: 78.5268 },
  { locality: 'Wahed Nagar', city: 'Hyderabad', lat: 17.3562, lng: 78.4728 },
  { locality: 'Tolichowki', city: 'Hyderabad', lat: 17.3992, lng: 78.4148 },
  { locality: 'Bandra West', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { locality: 'Jamia Nagar', city: 'New Delhi', lat: 28.5625, lng: 77.2814 },
  { locality: 'Shivajinagar', city: 'Bengaluru', lat: 12.9857, lng: 77.6057 },
];

const ONBOARDING_SLIDES = [
  {
    icon: MapPin,
    title: 'Find Masjids Near You',
    description:
      'Discover every Masjid around your current GPS location or anywhere across India with live road distances and navigation.',
    image: '/src/assets/images/masjid_city_courtyard_1798291521851.jpg',
  },
  {
    icon: Clock,
    title: 'Accurate Azaan & Jamaat Timings',
    description:
      'See official Azaan and Jamaat timings updated directly by each Masjid’s authorised Imam, Muazzin, or Committee Member.',
    image: '/src/assets/images/masjid_emerald_sanctuary_1798291518300.jpg',
  },
  {
    icon: Compass,
    title: 'Never Miss Your Jamaat',
    description:
      'Get live Jamaat alerts, GPS-accurate Iftar times, personal prayer alarms, Taraweeh progress, Eid venues, and highway Masjid navigation.',
    image: '/src/assets/images/masjid_highway_traveler_1798291521833.jpg',
  },
];

export const SplashAndOnboarding: React.FC<SplashAndOnboardingProps> = ({
  initialStep = 'splash',
  onComplete,
  onChooseRegisterUser,
  onChooseRegisterMasjid,
  onChooseSignIn,
  onClearChoice,
}) => {
  const [phase, setPhase] = useState<'splash' | 'onboarding' | 'choice' | 'permission'>(initialStep);
  const [slideIndex, setSlideIndex] = useState(0);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [notifGranted, setNotifGranted] = useState<boolean>(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [manualQuery, setManualQuery] = useState('');
  const [manualPlaces, setManualPlaces] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);

  const handleEnableGps = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('GPS unavailable. Choose your area below.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let locality = 'Current Area';
        let city = 'India';
        try {
          const r = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
          if (r.ok) {
            const d = (await r.json()) as { area?: string; city?: string };
            if (d.area) locality = d.area;
            if (d.city) city = d.city;
          }
        } catch {
          // Use fallback labels
        }
        setGpsLoading(false);
        onComplete({ locality, city, lat, lng, source: 'gps' });
      },
      () => {
        setGpsLoading(false);
        setGpsError('Location is off. Enable GPS or choose your area below.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotifGranted(result === 'granted');
    } catch {
      // Ignore permission errors in restricted iframes
    }
  };

  const handleSearchManualPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualQuery.trim().length < 2) return;
    setSearchingPlaces(true);
    try {
      const res = await fetch(`/api/masjids/search?q=${encodeURIComponent(manualQuery.trim())}`);
      if (res.ok) {
        const data = (await res.json()) as {
          places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
        };
        setManualPlaces(data.places ?? []);
      }
    } finally {
      setSearchingPlaces(false);
    }
  };

  // =========================================================================
  // 1. BISMILLAH LOADING SPLASH SCREEN (Auto-advances when load finishes)
  // =========================================================================
  if (phase === 'splash') {
    return <BismillahSplashScreen onFinished={() => setPhase('onboarding')} />;
  }

  // =========================================================================
  // 2. THREE ONBOARDING SLIDES
  // =========================================================================
  if (phase === 'onboarding') {
    const slide = ONBOARDING_SLIDES[slideIndex];
    const SlideIcon = slide.icon;
    const isLast = slideIndex === ONBOARDING_SLIDES.length - 1;

    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F8FAFC] dark:bg-slate-950 px-5 py-8"
      >
        <div className="flex w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between px-5 pt-4">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {slideIndex + 1} / {ONBOARDING_SLIDES.length}
            </span>
            <button
              type="button"
              onClick={() => setPhase('choice')}
              className="min-h-[38px] px-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              Skip
            </button>
          </div>

          <div className="mt-3 px-5">
            <div className="overflow-hidden rounded-2xl bg-emerald-50 dark:bg-slate-800">
              <img
                src={slide.image}
                alt={slide.title}
                referrerPolicy="no-referrer"
                className="h-52 w-full object-cover"
              />
            </div>
          </div>

          <div className="px-6 pt-6 pb-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400">
              <SlideIcon className="h-6 w-6" aria-hidden="true" />
            </div>

            <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {slide.title}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {slide.description}
            </p>

            <div className="mt-6 flex items-center justify-center gap-2">
              {ONBOARDING_SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === slideIndex
                      ? 'w-7 bg-emerald-600'
                      : 'w-2 bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  setPhase('choice');
                } else {
                  setSlideIndex((prev) => prev + 1);
                }
              }}
              className="mt-6 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <span>{isLast ? 'Get Started' : 'Next'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. TWO LARGE OPTIONS: REGISTER AS USER / REGISTER A MASJID
  // =========================================================================
  if (phase === 'choice') {
    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F8FAFC] dark:bg-slate-950 px-5 py-8"
      >
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPhase('onboarding')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          </div>
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Welcome to Smart Masjid Finder
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Choose how you would like to get started
            </p>
          </div>

          <div className="space-y-3.5">
            {/* Option 1: Register as User */}
            <button
              type="button"
              onClick={() => {
                onChooseRegisterUser();
                setPhase('permission');
              }}
              className="flex w-full items-center gap-4 rounded-2xl border-2 border-emerald-600 bg-emerald-600 p-5 text-left text-white shadow-md hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                <UserPlus className="h-7 w-7 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold leading-tight">Register as User</p>
                <p className="mt-1 text-xs text-emerald-100 leading-snug">
                  Find nearby Masjids, accurate Jamaat &amp; Iftar timings, save favourites, and set personal alarms.
                </p>
              </div>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </button>

            {/* Option 2: Register a Masjid */}
            <button
              type="button"
              onClick={() => {
                onChooseRegisterMasjid();
                setPhase('permission');
              }}
              className="flex w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-5 text-left text-slate-900 dark:text-white hover:border-emerald-400 transition-colors cursor-pointer"
            >
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white">
                <Building2 className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold leading-tight text-emerald-900 dark:text-emerald-200">
                  Register a Masjid
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                  For Committee Members, Imams &amp; Muazzins to manage timings, Taraweeh, Eid, Madarsa &amp; events (max 2 authorised members).
                </p>
              </div>
              <ArrowRight className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </button>
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => {
                onChooseSignIn();
                setPhase('permission');
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogIn className="h-4 w-4 text-emerald-600" />
              <span>Already have an account? Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => setPhase('permission')}
              className="min-h-[40px] w-full text-xs font-semibold text-slate-500 hover:text-emerald-700 dark:text-slate-400 cursor-pointer"
            >
              Continue as Guest &amp; Enable Location →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. LOCATION PERMISSION & MANUAL AREA SCREEN (Clean, Concise, With Back)
  // =========================================================================
  return (
    <div
      dir="ltr"
      className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F8FAFC] dark:bg-slate-950 px-4 py-6"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl">
        {/* Top Navigation Row: Back Button */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onClearChoice?.();
              setGpsError(null);
              setPhase('choice');
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 -ml-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back</span>
          </button>
          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
            Location Setup
          </span>
        </div>

        {/* Focused Visual Header — Short & Crisp */}
        <div className="mt-2 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-100 dark:ring-emerald-900/60">
            <LocateFixed className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-3.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Enable Location
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Find nearby Masjids &amp; local prayer times.
          </p>
        </div>

        {/* Primary & Secondary Actions */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={handleEnableGps}
            disabled={gpsLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer whitespace-nowrap"
          >
            <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{gpsLoading ? 'Detecting Location...' : 'Enable GPS Location'}</span>
          </button>

          <button
            type="button"
            onClick={handleEnableNotifications}
            className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              notifGranted
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {notifGranted ? (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{notifGranted ? 'Prayer & Iftar Alerts On' : 'Allow Prayer & Iftar Alerts'}</span>
          </button>
        </div>

        {gpsError && (
          <p className="mt-3 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 px-3.5 py-2.5 text-center text-xs font-medium text-amber-800 dark:text-amber-300">
            {gpsError}
          </p>
        )}

        {/* Manual Area Picker */}
        <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-4">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Or select your area
          </p>

          <form onSubmit={handleSearchManualPlace} className="mt-2.5 flex gap-2" autoComplete="off">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                name="manual_area_search"
                autoComplete="off"
                spellCheck={false}
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Area, city, or PIN code"
                className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searchingPlaces}
              className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {searchingPlaces ? '...' : 'Find'}
            </button>
          </form>

          {manualPlaces.length > 0 && (
            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70">
              {manualPlaces.map((p, idx) => (
                <button
                  key={`${p.lat}-${p.lng}-${idx}`}
                  type="button"
                  onClick={() =>
                    onComplete({
                      locality: p.area,
                      city: p.city,
                      lat: p.lat,
                      lng: p.lng,
                      source: 'manual',
                    })
                  }
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                >
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                    {p.displayName}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {INDIA_PRESETS.map((preset) => (
              <button
                key={`${preset.locality}-${preset.city}`}
                type="button"
                onClick={() =>
                  onComplete({
                    locality: preset.locality,
                    city: preset.city,
                    lat: preset.lat,
                    lng: preset.lng,
                    source: preset.locality === 'Dilsukhnagar' ? 'simulated' : 'manual',
                  })
                }
                className="flex min-h-[44px] flex-col items-start justify-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/70 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate w-full">
                  {preset.locality}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {preset.city}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

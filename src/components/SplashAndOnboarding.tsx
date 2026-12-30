import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  KeyRound,
  LocateFixed,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react';
import { BismillahSplashScreen } from './BismillahSplashScreen';
import { LiveTravelSimulatorIntro } from './LiveTravelSimulatorIntro';
import { AuthSuccessPayload } from './AuthModal';
import { auth, authFetch, clearSessionToken, setSessionToken, signInWithGoogle } from '../lib/firebase';
import { UserAlarmInfo, UserIftarSettingsInfo, UserProfile } from '../types/masjid';
import nearbyMasjidImg from '../assets/images/onboarding_masjid_nearby_1798441513142.jpg';
import azaanJamaatImg from '../assets/images/onboarding_azaan_jamaat_1798441513251.jpg';
import prayerAlarmsImg from '../assets/images/onboarding_prayer_alarms_1798441514350.jpg';
import qiblaCompassImg from '../assets/images/onboarding_qibla_compass_1798441514578.jpg';

export interface SelectedLocationPreset {
  locality: string;
  city: string;
  lat: number;
  lng: number;
  source: 'gps' | 'manual' | 'simulated';
}

interface SplashAndOnboardingProps {
  initialStep?: 'splash' | 'simulator' | 'onboarding' | 'choice' | 'auth' | 'permission';
  currentUser?: UserProfile | null;
  isGuest?: boolean;
  onComplete: (location: SelectedLocationPreset) => void;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
  onChooseRegisterUser: () => void;
  onChooseGuest: () => void;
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
    key: 'nearby',
    icon: MapPin,
    title: 'Find Masjids Near You',
    description:
      'Discover nearby Masjids with live GPS distance, walking directions, and verified local timings wherever you travel.',
    image: nearbyMasjidImg,
    patternClass: 'onboarding-pattern-emerald',
    iconColorClass: 'border-emerald-700/20 text-[#057A55] dark:text-emerald-300',
    frameOuterClass:
      'rounded-t-[999px] rounded-b-3xl border border-emerald-900/15 bg-white p-1.5 shadow-[0_14px_32px_-14px_rgba(6,56,39,0.28)]',
    frameImgClass: 'h-48 w-44 sm:h-52 sm:w-48 rounded-t-[999px] rounded-b-2xl object-cover',
  },
  {
    key: 'timings',
    icon: Clock,
    title: 'Accurate Azaan & Jamaat',
    description:
      'View verified daily Azaan and Jamaat timings updated directly by authorised Masjid Imams, Muazzins & committees.',
    image: azaanJamaatImg,
    patternClass: 'onboarding-pattern-gold',
    iconColorClass: 'border-amber-600/25 text-[#A16207] dark:text-amber-300',
    frameOuterClass:
      'rounded-[1.75rem] border border-amber-700/20 bg-white p-1.5 shadow-[0_14px_32px_-14px_rgba(146,102,20,0.25)]',
    frameImgClass: 'h-48 w-48 sm:h-52 sm:w-52 rounded-[1.3rem] object-cover',
  },
  {
    key: 'alarms',
    icon: Bell,
    title: 'Prayer Alarms',
    description:
      'Never miss a Jamaat with smart Azaan, Jamaat, Sehri & GPS-accurate Iftar alerts tailored to your current location.',
    image: prayerAlarmsImg,
    patternClass: 'onboarding-pattern-teal',
    iconColorClass: 'border-teal-700/25 text-[#0F766E] dark:text-teal-300',
    frameOuterClass:
      'rounded-3xl border border-teal-800/20 bg-white p-1.5 shadow-[0_14px_32px_-14px_rgba(15,118,110,0.25)]',
    frameImgClass: 'h-48 w-48 sm:h-52 sm:w-52 rounded-2xl object-cover',
  },
  {
    key: 'qibla',
    icon: Compass,
    title: 'Qibla Direction',
    description:
      'Find the accurate live Kaaba compass direction automatically from anywhere in the world — indoors or outdoors.',
    image: qiblaCompassImg,
    patternClass: 'onboarding-pattern-indigo',
    iconColorClass: 'border-indigo-700/25 text-[#3730A3] dark:text-indigo-300',
    frameOuterClass:
      'rounded-full border-2 border-[#C89F3D]/70 bg-white p-1.5 shadow-[0_14px_32px_-14px_rgba(30,41,90,0.25)]',
    frameImgClass: 'h-48 w-48 sm:h-52 sm:w-52 rounded-full object-cover',
  },
] as const;

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.45c-.28 1.48-1.12 2.74-2.38 3.59v2.98h3.85c2.25-2.08 3.57-5.14 3.57-8.81z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.92l-3.85-2.98c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.08C3.24 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.25 14.28A7.22 7.22 0 0 1 4.88 12c0-.79.14-1.56.37-2.28V6.64H1.27A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.27 5.36l3.98-3.08z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.24 2.7 1.27 6.64l3.98 3.08c.95-2.85 3.61-4.97 6.75-4.97z"
    />
  </svg>
);

const MosqueCrestSvg: React.FC<{ className?: string }> = ({ className = 'h-6 w-6' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2.5c-.4 0-.7.3-.7.7v.6C9.1 4.5 7.5 6.4 7.5 8.8V10h9V8.8c0-2.4-1.6-4.3-3.8-5v-.6c0-.4-.3-.7-.7-.7zM4.5 7.5c-.6 0-1 .4-1 1V20h2V8.5c0-.6-.4-1-1-1zm15 0c-.6 0-1 .4-1 1V20h2V8.5c0-.6-.4-1-1-1zM7 11.5V20h3v-3.5c0-1.1.9-2 2-2s2 .9 2 2V20h3v-8.5H7z" />
  </svg>
);

function formatGoogleError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code ?? '')
      : err instanceof Error
      ? err.message
      : '';
  if (code.includes('popup-blocked')) {
    return 'Browser blocked the Google popup. Please allow popups or register with Email / Mobile below.';
  }
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) {
    return 'Google sign-in window was closed. Try again or register with Email / Mobile below.';
  }
  if (code.includes('unauthorized-domain')) {
    return 'Google popup is not enabled on this preview URL. Please register using Email or Mobile below.';
  }
  if (code.includes('popup-timeout')) {
    return 'Google sign-in timed out in this browser window. Please register using Email or Mobile below.';
  }
  return 'Could not connect Google account right now. You can register directly with Email or Mobile below.';
}

export const SplashAndOnboarding: React.FC<SplashAndOnboardingProps> = ({
  initialStep = 'splash',
  currentUser = null,
  isGuest = false,
  onComplete,
  onAuthSuccess,
  onChooseRegisterUser,
  onChooseGuest,
  onChooseRegisterMasjid,
  onChooseSignIn,
  onClearChoice,
}) => {
  const [phase, setPhase] = useState<
    'splash' | 'simulator' | 'onboarding' | 'choice' | 'auth' | 'forgot' | 'recover' | 'permission'
  >(initialStep);
  const [slideIndex, setSlideIndex] = useState(0);
  const [cameFromAuth, setCameFromAuth] = useState(false);

  useEffect(() => {
    setPhase(initialStep);
  }, [initialStep]);

  // Auto-advance onboarding slides every 3.5s when Next is not clicked
  useEffect(() => {
    if (phase !== 'onboarding') return;
    const timer = window.setTimeout(() => {
      setSlideIndex((prev) => (prev + 1) % ONBOARDING_SLIDES.length);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [phase, slideIndex]);

  // Screen 04: User Login (default open) & New User tab state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authConflictSuggestLogin, setAuthConflictSuggestLogin] = useState(false);

  // Dedicated Forgot Password screen state
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotGoogleLoading, setForgotGoogleLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotInfo, setForgotInfo] = useState<string | null>(null);

  // Dedicated Recover Account screen state
  const [recoverIdentifier, setRecoverIdentifier] = useState('');
  const [recoverCode, setRecoverCode] = useState('');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');
  const [showRecoverPassword, setShowRecoverPassword] = useState(false);
  const [recoverLoading, setRecoverLoading] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);

  const [recentAuthNote, setRecentAuthNote] = useState<{
    label: string;
    recoveryCode?: string;
  } | null>(null);

  // Screen 05: Location setup state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [manualPlaces, setManualPlaces] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);

  const handleGoogleConnect = async () => {
    setAuthError(null);
    setAuthConflictSuggestLogin(false);
    setGoogleLoading(true);
    try {
      clearSessionToken();
      await auth.authStateReady();
      // If browser already has an active Firebase Google session, sync immediately; otherwise open picker
      const fbUser = auth.currentUser ?? (await signInWithGoogle()).user;
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = (await res.json()) as AuthSuccessPayload;
        if (data.user) {
          onAuthSuccess(data);
          setRecentAuthNote({
            label: data.user.email || data.user.displayName || 'Gmail account connected',
          });
          setCameFromAuth(true);
          setPhase('permission');
          return;
        }
      }
      if (fbUser) {
        setRecentAuthNote({
          label: fbUser.email || fbUser.displayName || 'Gmail account connected',
        });
        setCameFromAuth(true);
        setPhase('permission');
        return;
      }
      setAuthError('Could not read your Gmail account details. Please register with Email or Mobile below.');
    } catch (err) {
      setAuthError(formatGoogleError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthConflictSuggestLogin(false);
    setGoogleLoading(false);
    setAuthLoading(true);
    try {
      if (authTab === 'register') {
        const res = await fetch('/api/auth/register-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: fullName.trim(),
            identifier: identifier.trim(),
            password: password.trim(),
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          sessionToken?: string;
          recoveryCode?: string;
          user?: UserProfile;
          favouriteIds?: string[];
          iftarSettings?: UserIftarSettingsInfo;
          alarms?: UserAlarmInfo[];
        };
        if (!res.ok || !data.user || !data.sessionToken) {
          if (res.status === 409) setAuthConflictSuggestLogin(true);
          setAuthError(data.error || 'Could not create account. Please check your details.');
          return;
        }
        setSessionToken(data.sessionToken);
        onAuthSuccess({
          user: data.user,
          favouriteIds: data.favouriteIds,
          iftarSettings: data.iftarSettings,
          alarms: data.alarms,
        });
        setRecentAuthNote({
          label: data.user.email || data.user.mobileNumber || data.user.displayName,
          recoveryCode: data.recoveryCode,
        });
        setCameFromAuth(true);
        setPhase('permission');
      } else {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: identifier.trim(),
            password: password.trim(),
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          sessionToken?: string;
          user?: UserProfile;
          favouriteIds?: string[];
          iftarSettings?: UserIftarSettingsInfo;
          alarms?: UserAlarmInfo[];
        };
        if (!res.ok || !data.user || !data.sessionToken) {
          setAuthError(data.error || 'Invalid email/mobile or password/PIN.');
          return;
        }
        setSessionToken(data.sessionToken);
        onAuthSuccess({
          user: data.user,
          favouriteIds: data.favouriteIds,
          iftarSettings: data.iftarSettings,
          alarms: data.alarms,
        });
        setRecentAuthNote({
          label: data.user.email || data.user.mobileNumber || data.user.displayName,
        });
        setCameFromAuth(true);
        setPhase('permission');
      }
    } catch {
      setAuthError('Network error. Please check your internet connection.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotInfo(null);
    setForgotLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: forgotIdentifier.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setForgotError(data.error || 'Could not process request.');
        return;
      }
      setForgotInfo(
        data.message ||
          'Reset request recorded. Use your 6-digit Recovery Code on the Recover Account page or verify with Google below.'
      );
    } catch {
      setForgotError('Network error. Please try again.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleForgotResetWithGoogle = async () => {
    setForgotError(null);
    setForgotInfo(null);
    if (forgotNewPassword.trim().length < 4) {
      setForgotError('First enter a new password or 4-digit PIN (min 4 characters) below.');
      return;
    }
    setForgotGoogleLoading(true);
    try {
      clearSessionToken();
      await signInWithGoogle();
      const res = await authFetch('/api/auth/set-password-google', {
        method: 'POST',
        body: JSON.stringify({ newPassword: forgotNewPassword.trim() }),
      });
      const data = (await res.json()) as {
        error?: string;
        sessionToken?: string;
        newRecoveryCode?: string;
        user?: UserProfile;
        favouriteIds?: string[];
        iftarSettings?: UserIftarSettingsInfo;
        alarms?: UserAlarmInfo[];
      };
      if (!res.ok || !data.user || !data.sessionToken) {
        setForgotError(data.error || 'Could not update password via Google.');
        return;
      }
      setSessionToken(data.sessionToken);
      onAuthSuccess({
        user: data.user,
        favouriteIds: data.favouriteIds,
        iftarSettings: data.iftarSettings,
        alarms: data.alarms,
      });
      setRecentAuthNote({
        label: data.user.email || data.user.displayName,
        recoveryCode: data.newRecoveryCode,
      });
      setCameFromAuth(true);
      setPhase('permission');
    } catch (err) {
      setForgotError(formatGoogleError(err));
    } finally {
      setForgotGoogleLoading(false);
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError(null);
    setRecoverLoading(true);
    try {
      const res = await fetch('/api/auth/recover-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: recoverIdentifier.trim(),
          recoveryCode: recoverCode.trim(),
          newPassword: recoverNewPassword.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        sessionToken?: string;
        newRecoveryCode?: string;
        user?: UserProfile;
        favouriteIds?: string[];
        iftarSettings?: UserIftarSettingsInfo;
        alarms?: UserAlarmInfo[];
      };
      if (!res.ok || !data.user || !data.sessionToken) {
        setRecoverError(data.error || 'Invalid account or 6-digit recovery code.');
        return;
      }
      setSessionToken(data.sessionToken);
      onAuthSuccess({
        user: data.user,
        favouriteIds: data.favouriteIds,
        iftarSettings: data.iftarSettings,
        alarms: data.alarms,
      });
      setRecentAuthNote({
        label: data.user.email || data.user.mobileNumber || data.user.displayName,
        recoveryCode: data.newRecoveryCode,
      });
      setCameFromAuth(true);
      setPhase('permission');
    } catch {
      setRecoverError('Network error. Please check your connection.');
    } finally {
      setRecoverLoading(false);
    }
  };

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
  // 1. BISMILLAH LOADING SPLASH SCREEN
  // =========================================================================
  if (phase === 'splash') {
    return <BismillahSplashScreen onFinished={() => setPhase('simulator')} />;
  }

  // =========================================================================
  // 1.5 LIVE TRAVEL SIMULATOR INTRO (Shows new users how the app works live)
  // =========================================================================
  if (phase === 'simulator') {
    return (
      <LiveTravelSimulatorIntro
        onContinue={() => {
          setSlideIndex(0);
          setPhase('onboarding');
        }}
        onSkip={() => {
          setSlideIndex(0);
          setPhase('onboarding');
        }}
      />
    );
  }

  // =========================================================================
  // 2. FOUR ONBOARDING SLIDES (Auto-advances every 3.5s)
  // =========================================================================
  if (phase === 'onboarding') {
    const slide = ONBOARDING_SLIDES[slideIndex];
    const SlideIcon = slide.icon;
    const isLast = slideIndex === ONBOARDING_SLIDES.length - 1;

    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6 sm:px-6"
      >
        <div
          className={`${slide.patternClass} flex min-h-[min(680px,90dvh)] w-full max-w-md flex-col justify-between overflow-hidden rounded-[2rem] border border-slate-200/90 dark:border-emerald-400/15 px-6 pt-5 pb-7 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)] transition-all duration-300`}
        >
          {/* Top Navigation Row: Back | 1 / 4 | Skip */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (slideIndex > 0) {
                  setSlideIndex((prev) => prev - 1);
                } else {
                  setPhase('simulator');
                }
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[#083424] dark:text-emerald-100 hover:bg-emerald-900/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>

            <span className="font-mono-tabular text-xs font-bold tracking-wide text-[#057A55] dark:text-emerald-300">
              {slideIndex + 1} / {ONBOARDING_SLIDES.length}
            </span>

            <button
              type="button"
              onClick={() => setPhase('choice')}
              className="min-h-[40px] rounded-xl px-2.5 text-xs font-semibold text-[#083424]/80 dark:text-emerald-100/80 hover:text-[#083424] dark:hover:text-white transition-colors cursor-pointer"
            >
              Skip
            </button>
          </div>

          {/* Center Composition */}
          <div className="my-auto flex flex-col items-center py-4 text-center">
            <div key={slide.key} className="animate-splash-fade flex flex-col items-center">
              <div className={slide.frameOuterClass}>
                <img src={slide.image} alt={slide.title} className={slide.frameImgClass} />
              </div>

              <div
                className={`-mt-5 relative z-10 flex h-11 w-11 items-center justify-center rounded-2xl border bg-white dark:bg-slate-900 shadow-sm ${slide.iconColorClass}`}
              >
                <SlideIcon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>

            <h2 className="font-display-serif mt-4 text-[1.7rem] sm:text-[1.85rem] font-bold leading-tight tracking-tight text-[#082E20] dark:text-white [text-wrap:balance]">
              {slide.title}
            </h2>

            <p className="mt-2.5 max-w-[300px] text-sm leading-relaxed text-[#42554C] dark:text-emerald-100/75">
              {slide.description}
            </p>
          </div>

          {/* Bottom Controls */}
          <div className="pt-2">
            <div className="flex items-center justify-center gap-2">
              {ONBOARDING_SLIDES.map((s, idx) => (
                <button
                  key={s.key}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}: ${s.title}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === slideIndex
                      ? 'w-7 bg-[#063827] dark:bg-emerald-400'
                      : 'w-2 bg-[#BFCAC3] dark:bg-emerald-900/80 hover:bg-[#99ADA2]'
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
              className="mt-6 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-6 py-3.5 text-xs sm:text-sm font-bold tracking-[0.12em] uppercase text-white shadow-[0_12px_28px_-8px_rgba(6,56,39,0.55)] transition-all active:scale-[0.99] cursor-pointer"
            >
              <span>{isLast ? 'GET STARTED' : 'NEXT'}</span>
              {!isLast && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. CHOOSE ACCOUNT TYPE
  // =========================================================================
  if (phase === 'choice') {
    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6 sm:px-6"
      >
        <div className="screen-pattern-mihrab flex min-h-[min(680px,90dvh)] w-full max-w-md flex-col justify-between rounded-[2rem] border border-[#C8D3CD] dark:border-emerald-900/60 px-6 pt-5 pb-7 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)]">
          <div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setSlideIndex(ONBOARDING_SLIDES.length - 1);
                  setPhase('onboarding');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 -ml-2 text-xs font-semibold text-[#083424] dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
            </div>

            <div className="mt-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-t-[1.25rem] rounded-b-lg border-2 border-[#C89F3D]/80 bg-[#063827] text-white shadow-sm">
                <MosqueCrestSvg className="h-6 w-6" />
              </div>

              <h2 className="font-display-serif mt-4 text-[1.75rem] font-bold leading-tight tracking-tight text-[#082E20] dark:text-white [text-wrap:balance]">
                How will you use the app?
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4E5E56] dark:text-slate-300">
                Choose one simple option to continue. You can always view nearby Masjids anytime.
              </p>
            </div>
          </div>

          <div className="my-5 space-y-3">
            {/* Option 1: Register as User -> Opens Login screen first (with New User tab right beside it) */}
            <button
              type="button"
              onClick={() => {
                onChooseRegisterUser();
                setAuthTab('login');
                setAuthError(null);
                setAuthConflictSuggestLogin(false);
                setGoogleLoading(false);
                setCameFromAuth(true);
                setPhase('auth');
              }}
              className="group flex w-full flex-col rounded-2xl border-[1.5px] border-[#063827]/80 dark:border-emerald-500/60 bg-white/95 dark:bg-slate-900/95 p-4 text-left shadow-sm transition-all hover:border-[#063827] hover:shadow-md active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F0E4] dark:bg-emerald-950/80 text-[#063827] dark:text-emerald-300">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <ArrowRight
                  className="h-5 w-5 text-[#063827] dark:text-emerald-300 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display-serif mt-3 text-lg font-bold text-[#082E20] dark:text-white">
                Register as User
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#52625B] dark:text-slate-300">
                Find nearby Masjids, view Azaan &amp; Jamaat timings, Iftar time, Qibla, and sync alarms.
              </p>
            </button>

            {/* Option 2: Continue as Guest (Full user access — no Masjid registration) */}
            <button
              type="button"
              onClick={() => {
                onChooseGuest();
                setCameFromAuth(false);
                setRecentAuthNote({ label: 'Guest User (Full User Access)' });
                setPhase('permission');
              }}
              className="group flex w-full flex-col rounded-2xl border border-[#C8D3CD] dark:border-emerald-800/80 bg-[#F6F2E9]/95 dark:bg-[#10261F]/95 p-4 text-left shadow-xs transition-all hover:border-[#063827] hover:bg-[#EFE9DC] dark:hover:bg-[#153128] active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-emerald-950/90 text-[#063827] dark:text-[#F3C46B] border border-[#D8CEB8] dark:border-emerald-800">
                  <Compass className="h-5 w-5" aria-hidden="true" />
                </div>
                <ArrowRight
                  className="h-5 w-5 text-[#063827] dark:text-emerald-300 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display-serif mt-3 text-lg font-bold text-[#082E20] dark:text-white">
                Continue as Guest
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#52625B] dark:text-slate-300">
                Instant access to Masjids, Live Map, Qibla Finder, Prayer &amp; Personal Alarms without signing up.
              </p>
            </button>

            {/* Option 3: Register a Masjid (opens Masjid Registration directly — requires account creation) */}
            <button
              type="button"
              onClick={() => {
                onChooseRegisterMasjid();
              }}
              className="group flex w-full flex-col rounded-2xl bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-800 dark:hover:bg-emerald-700 p-4 text-left text-white shadow-[0_14px_30px_-12px_rgba(6,56,39,0.55)] transition-all active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-emerald-100">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <ArrowRight
                  className="h-5 w-5 text-emerald-100 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display-serif mt-3 text-lg font-bold text-white">
                Register a Masjid
              </p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-100/85">
                For Committee Members, Imams, or Muazzins (max 2 authorised members per Masjid).
              </p>
            </button>
          </div>

          <div className="space-y-1.5 text-center">
            <p className="text-xs text-[#4E5E56] dark:text-slate-300">
              Already registered?{' '}
              <button
                type="button"
                onClick={() => {
                  onChooseSignIn();
                  setAuthTab('login');
                  setAuthError(null);
                  setAuthConflictSuggestLogin(false);
                  setGoogleLoading(false);
                  setCameFromAuth(true);
                  setPhase('auth');
                }}
                className="font-bold text-[#063827] dark:text-emerald-300 underline decoration-[#063827]/60 underline-offset-4 hover:text-[#042A1D] cursor-pointer"
              >
                Login with Email or Mobile
              </button>
            </p>
            <p className="text-[11px] text-[#55635C] dark:text-slate-400">
              Continue as Guest anytime, or sign in to sync across devices.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4A. USER LOGIN (DEFAULT OPEN, NO GOOGLE BUTTON) & NEW USER TAB
  // =========================================================================
  if (phase === 'auth') {
    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6 sm:px-6"
      >
        <div className="onboarding-pattern-gold flex min-h-[min(680px,90dvh)] w-full max-w-md flex-col justify-between rounded-[2rem] border border-slate-200/90 dark:border-slate-800 px-5 sm:px-6 pt-5 pb-6 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)]">
          <div>
            {/* Header with Circular Back Button */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setGoogleLoading(false);
                  setPhase('choice');
                }}
                aria-label="Back to account type"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#082E20] dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display-serif text-xl font-bold leading-tight text-[#082E20] dark:text-white">
                  User Account
                </h2>
                <p className="text-xs text-[#52625B] dark:text-slate-400">
                  {authTab === 'login'
                    ? 'Sign in with your registered Email or Mobile'
                    : 'Create a new account with Gmail, Email or Mobile'}
                </p>
              </div>
            </div>

            {/* Segmented Mode Toggle: Existing Login (Default Left) | New User (Right) */}
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl border border-[#E6DEC8] dark:border-slate-700 bg-[#F4EFE4] dark:bg-slate-800/90 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthError(null);
                  setAuthConflictSuggestLogin(false);
                  setGoogleLoading(false);
                }}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  authTab === 'login'
                    ? 'bg-[#063827] text-white shadow-xs'
                    : 'text-[#3F4E47] dark:text-slate-300 hover:text-[#082E20]'
                }`}
              >
                Existing Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthError(null);
                  setAuthConflictSuggestLogin(false);
                  setGoogleLoading(false);
                }}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  authTab === 'register'
                    ? 'bg-[#063827] text-white shadow-xs'
                    : 'text-[#3F4E47] dark:text-slate-300 hover:text-[#082E20]'
                }`}
              >
                New User
              </button>
            </div>

            {/* Main Bordered Card */}
            <div className="mt-4 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 p-4 sm:p-5 shadow-xs">
              {/* Continue with Google (ONLY inside New User tab — NOT inside Existing Login) */}
              {authTab === 'register' && (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGoogleConnect}
                      disabled={googleLoading}
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700/80 active:scale-[0.99] disabled:opacity-65 transition-all cursor-pointer"
                    >
                      <GoogleLogoSvg className="h-5 w-5 shrink-0" />
                      <span>
                        {googleLoading ? 'Opening Google...' : 'Continue with Google (Gmail)'}
                      </span>
                    </button>
                    {googleLoading && (
                      <button
                        type="button"
                        onClick={() => setGoogleLoading(false)}
                        className="min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Quick sign up with your device&apos;s Gmail account
                  </p>

                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      or register with Email / Mobile
                    </span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                  </div>
                </>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                {authTab === 'register' && (
                  <div>
                    <label
                      htmlFor="onb-full-name"
                      className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                    >
                      Full Name
                    </label>
                    <div className="relative mt-1.5">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="onb-full-name"
                        type="text"
                        autoComplete="name"
                        placeholder="Enter your name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="onb-identifier"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    Email or Mobile Number
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="onb-identifier"
                      type="text"
                      autoComplete="username"
                      required
                      placeholder="name@gmail.com or 10-digit mobile"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="onb-password"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    Password or 4-Digit PIN
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="onb-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                      minLength={4}
                      maxLength={64}
                      required
                      placeholder={
                        authTab === 'register'
                          ? 'Min 4 characters or 4-digit PIN'
                          : 'Enter your password or 4-digit PIN'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Encrypted securely. Never stored in plain text.
                  </p>
                </div>

                {authError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <p>{authError}</p>
                    {authConflictSuggestLogin && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('login');
                          setAuthError(null);
                          setAuthConflictSuggestLogin(false);
                        }}
                        className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#063827] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                      >
                        Go to Existing Login →
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                >
                  <span>
                    {authLoading
                      ? authTab === 'register'
                        ? 'Creating Account...'
                        : 'Signing In...'
                      : authTab === 'register'
                      ? 'Create User Account'
                      : 'Sign In'}
                  </span>
                  {!authLoading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>

                {/* Two SEPARATE links on Login tab opening dedicated Forgot & Recovery pages */}
                {authTab === 'login' && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotIdentifier(identifier);
                        setForgotError(null);
                        setForgotInfo(null);
                        setPhase('forgot');
                      }}
                      className="text-xs font-semibold text-[#063827] dark:text-emerald-300 underline underline-offset-4 hover:text-[#042A1D] cursor-pointer"
                    >
                      Forgot Password / PIN?
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRecoverIdentifier(identifier);
                        setRecoverError(null);
                        setPhase('recover');
                      }}
                      className="text-xs font-semibold text-[#063827] dark:text-emerald-300 underline underline-offset-4 hover:text-[#042A1D] cursor-pointer"
                    >
                      Recover Account
                    </button>
                  </div>
                )}
              </form>
            </div>
          </div>

          {/* Bottom Cream Shield Notice Card */}
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#EAE1CE] dark:border-slate-800 bg-[#F7F3EA] dark:bg-slate-800/70 px-3.5 py-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[#063827] dark:text-emerald-400"
              aria-hidden="true"
            />
            <p className="text-[11px] leading-relaxed text-[#42524B] dark:text-slate-300">
              General users can view timings, navigate, and set personal alarms. Masjid info is managed only by verified Masjid members.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4B. DEDICATED FORGOT PASSWORD / PIN PAGE (SEPARATE SCREEN)
  // =========================================================================
  if (phase === 'forgot') {
    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6 sm:px-6"
      >
        <div className="onboarding-pattern-teal flex min-h-[min(680px,90dvh)] w-full max-w-md flex-col justify-between rounded-[2rem] border border-slate-200/90 dark:border-slate-800 px-5 sm:px-6 pt-5 pb-6 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)]">
          <div>
            {/* Header with Circular Back Button -> returns to Login */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setForgotError(null);
                  setForgotInfo(null);
                  setAuthTab('login');
                  setPhase('auth');
                }}
                aria-label="Back to Login"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#082E20] dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display-serif text-xl font-bold leading-tight text-[#082E20] dark:text-white">
                  Forgot Password / PIN
                </h2>
                <p className="text-xs text-[#52625B] dark:text-slate-400">
                  Reset access for your Email, Mobile, or Gmail account
                </p>
              </div>
            </div>

            {/* Forgot Password Form Card */}
            <div className="mt-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-4">
              <form onSubmit={handleForgotSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="forgot-identifier"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    Registered Email or Mobile Number
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="forgot-identifier"
                      type="text"
                      required
                      placeholder="name@gmail.com or 10-digit mobile"
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 text-sm font-bold text-white shadow-sm disabled:opacity-60 transition-all cursor-pointer"
                >
                  <span>{forgotLoading ? 'Checking Account...' : 'Request Password Reset'}</span>
                  {!forgotLoading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>

              {forgotInfo && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 px-3.5 py-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-2">
                  <p className="font-medium leading-relaxed">{forgotInfo}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoverIdentifier(forgotIdentifier);
                      setRecoverError(null);
                      setPhase('recover');
                    }}
                    className="inline-flex items-center gap-1 font-bold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
                  >
                    Open Recover Account Page →
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                <span className="text-[11px] font-medium text-slate-400">
                  Gmail account? Reset with Google
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="forgot-new-pw"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    New Password or 4-Digit PIN
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="forgot-new-pw"
                      type={showForgotPassword ? 'text' : 'password'}
                      minLength={4}
                      maxLength={64}
                      placeholder="Enter new password or 4-digit PIN"
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword((prev) => !prev)}
                      aria-label={showForgotPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showForgotPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleForgotResetWithGoogle}
                  disabled={forgotGoogleLoading}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs sm:text-sm font-semibold text-slate-800 dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
                >
                  <GoogleLogoSvg className="h-4.5 w-4.5 shrink-0" />
                  <span>
                    {forgotGoogleLoading
                      ? 'Verifying Google Account...'
                      : 'Verify with Google & Set New Password'}
                  </span>
                </button>
              </div>

              {forgotError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {forgotError}
                </div>
              )}
            </div>
          </div>

          {/* Link to Separate Recover Account Page */}
          <div className="mt-4 text-center space-y-2">
            <button
              type="button"
              onClick={() => {
                setRecoverIdentifier(forgotIdentifier);
                setRecoverError(null);
                setPhase('recover');
              }}
              className="text-xs font-bold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
            >
              Have your 6-Digit Recovery Code? Go to Recover Account →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4C. DEDICATED RECOVER ACCOUNT PAGE (SEPARATE SCREEN)
  // =========================================================================
  if (phase === 'recover') {
    return (
      <div
        dir="ltr"
        className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6 sm:px-6"
      >
        <div className="onboarding-pattern-indigo flex min-h-[min(680px,90dvh)] w-full max-w-md flex-col justify-between rounded-[2rem] border border-slate-200/90 dark:border-slate-800 px-5 sm:px-6 pt-5 pb-6 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)]">
          <div>
            {/* Header with Circular Back Button -> returns to Login */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setRecoverError(null);
                  setAuthTab('login');
                  setPhase('auth');
                }}
                aria-label="Back to Login"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#082E20] dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display-serif text-xl font-bold leading-tight text-[#082E20] dark:text-white">
                  Recover Account
                </h2>
                <p className="text-xs text-[#52625B] dark:text-slate-400">
                  Restore your account with your 6-digit Recovery Code
                </p>
              </div>
            </div>

            {/* Dedicated Account Recovery Card */}
            <div className="mt-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs">
              <form onSubmit={handleRecoverSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="rec-identifier"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    Registered Email or Mobile Number
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="rec-identifier"
                      type="text"
                      required
                      placeholder="name@gmail.com or 10-digit mobile"
                      value={recoverIdentifier}
                      onChange={(e) => setRecoverIdentifier(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rec-code"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    6-Digit Recovery Code
                  </label>
                  <div className="relative mt-1.5">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="rec-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="6-digit code saved during registration"
                      value={recoverCode}
                      onChange={(e) =>
                        setRecoverCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-3 font-mono-tabular text-sm tracking-widest text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rec-password"
                    className="block text-xs font-bold text-[#082E20] dark:text-slate-200"
                  >
                    New Password or 4-Digit PIN
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="rec-password"
                      type={showRecoverPassword ? 'text' : 'password'}
                      minLength={4}
                      maxLength={64}
                      required
                      placeholder="Create a new password or 4-digit PIN"
                      value={recoverNewPassword}
                      onChange={(e) => setRecoverNewPassword(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-10 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#063827] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverPassword((prev) => !prev)}
                      aria-label={showRecoverPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showRecoverPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {recoverError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {recoverError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={recoverLoading}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#063827] hover:bg-[#042A1D] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-3 text-sm font-bold text-white shadow-sm disabled:opacity-60 transition-all cursor-pointer"
                >
                  <span>{recoverLoading ? 'Recovering Account...' : 'Recover & Sign In'}</span>
                  {!recoverLoading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setForgotIdentifier(recoverIdentifier);
                  setForgotError(null);
                  setForgotInfo(null);
                  setPhase('forgot');
                }}
                className="text-xs font-semibold text-[#063827] dark:text-emerald-300 underline underline-offset-4 cursor-pointer"
              >
                Don&apos;t have your recovery code? Go to Forgot Password / PIN →
              </button>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-[#EAE1CE] dark:border-slate-800 bg-[#F7F3EA] dark:bg-slate-800/70 px-3.5 py-3">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-[#063827] dark:text-emerald-400"
                aria-hidden="true"
              />
              <p className="text-[11px] leading-relaxed text-[#42524B] dark:text-slate-300">
                Recovering your account revokes older sessions and issues a fresh 6-digit Recovery Code automatically.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. LOCATION PERMISSION & MANUAL AREA SCREEN (AFTER USER REGISTRATION/LOGIN)
  // =========================================================================
  const signedInSummary =
    recentAuthNote?.label ||
    currentUser?.email ||
    currentUser?.mobileNumber ||
    currentUser?.displayName ||
    (isGuest ? 'Guest User (Full User Access)' : undefined);

  return (
    <div
      dir="ltr"
      className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-6"
    >
      <div className="screen-pattern-compass w-full max-w-md rounded-[2rem] border border-[#C8D3CD] dark:border-emerald-900/60 p-5 sm:p-6 shadow-xl">
        {/* Top Navigation Row: Circular Back Button */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setGpsError(null);
              if (cameFromAuth) {
                setPhase('auth');
              } else {
                onClearChoice?.();
                setPhase('choice');
              }
            }}
            aria-label="Back"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white/90 dark:bg-[#0C1F19] text-[#141A17] dark:text-white hover:bg-[#F6F2E9] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <span className="text-xs font-semibold text-[#55635C] dark:text-slate-400">
            Location Setup
          </span>
        </div>

        {/* Account Connected Confirmation Banner */}
        {signedInSummary && (
          <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-[#86EFAC] dark:border-emerald-800/70 bg-[#86EFAC]/20 dark:bg-emerald-950/50 px-3.5 py-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-[#063B2C] dark:text-emerald-200 truncate">
                {isGuest && !currentUser ? `Continuing as: ${signedInSummary}` : `Account ready: ${signedInSummary}`}
              </p>
              {recentAuthNote?.recoveryCode && (
                <p className="mt-0.5 text-[11px] text-[#063B2C]/85 dark:text-emerald-300/90">
                  Save Recovery Code:{' '}
                  <span className="font-mono-tabular font-bold">{recentAuthNote.recoveryCode}</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Focused Radar Visual Header (Screenshot 4) */}
        <div className="mt-4 flex flex-col items-center text-center">
          <div className="relative flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-[#C8D3CD]/70 dark:border-emerald-900/60" />
            <span className="absolute inset-2.5 rounded-full border border-dashed border-[#C8D3CD] dark:border-emerald-800/70" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#FDE4C8] dark:bg-amber-950/80 text-[#3B2610] dark:text-[#F3C46B]">
              <LocateFixed className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>
          <h2 className="font-display-serif mt-4 text-2xl font-bold leading-tight tracking-tight text-[#141A17] dark:text-white [text-wrap:balance]">
            Please enable your location to find nearby Masjids.
          </h2>
          <p className="mt-2 max-w-[310px] text-xs leading-relaxed text-[#55635C] dark:text-slate-400">
            GPS detects your current area, city, and timezone to calculate exact nearby Masjid distances and local Iftar timings.
          </p>
        </div>

        {/* Primary Action: Enable Location (Alerts option lives calmly on Home Screen) */}
        <div className="mt-5">
          <button
            type="button"
            onClick={handleEnableGps}
            disabled={gpsLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#063B2C] hover:bg-[#042C21] px-4 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer whitespace-nowrap"
          >
            <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{gpsLoading ? 'Detecting Location...' : 'Enable Location'}</span>
          </button>
        </div>

        {gpsError && (
          <p className="mt-3 rounded-xl border border-[#E6DEC8] dark:border-amber-900/60 bg-[#FEF6EB] dark:bg-amber-950/40 px-3.5 py-2.5 text-center text-xs font-medium text-[#9A6B16] dark:text-amber-300">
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

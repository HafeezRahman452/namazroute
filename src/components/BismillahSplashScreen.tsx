import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface BismillahSplashScreenProps {
  /** Called automatically as soon as loading & Bismillah finish */
  onFinished: () => void;
  /** Optional real background loading state; splash still finishes smoothly */
  isDataReady?: boolean;
}

const FALLBACK_PROGRESS_MS = 3200;
const FALLBACK_EXIT_MS = 4200;
const MAX_CEILING_MS = 15000;

export const BismillahSplashScreen: React.FC<BismillahSplashScreenProps> = ({
  onFinished,
}) => {
  const [progress, setProgress] = useState(0);
  const [isExiting, setIsExiting] = useState(false);
  const [audioState, setAudioState] = useState<'idle' | 'playing' | 'blocked' | 'muted' | 'ended'>(
    'idle'
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const finishedRef = useRef(false);
  const audioPlayingRef = useRef(false);
  const audioStartedOnceRef = useRef(false);
  const progressDoneRef = useRef(false);
  const fallbackTimerRef = useRef<number | null>(null);
  const onFinishedRef = useRef(onFinished);

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  const triggerFinish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    setIsExiting(true);
    window.setTimeout(() => {
      onFinishedRef.current();
    }, 220);
  }, []);

  // Play crystal-clear full Qari-style Bismillah audio to completion (iOS Safari, Android Chrome, Desktop)
  const startBismillahAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || finishedRef.current) return;
    try {
      audio.muted = false;
      audio.volume = 1.0;
      if (audio.ended || (audio.duration && audio.currentTime >= audio.duration - 0.2)) {
        audio.currentTime = 0;
      }
      await audio.play();
      audioPlayingRef.current = true;
      audioStartedOnceRef.current = true;
      // Cancel any short fallback timer so the entire Bismillah recitation finishes uninterrupted
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      setAudioState('playing');
    } catch {
      audioPlayingRef.current = false;
      setAudioState('blocked');
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleEnded = () => {
      audioPlayingRef.current = false;
      setAudioState('ended');
      setProgress(100);
      progressDoneRef.current = true;
      window.setTimeout(triggerFinish, 320);
    };

    const handleTimeUpdate = () => {
      if (audioPlayingRef.current && audio.duration && Number.isFinite(audio.duration)) {
        const pct = Math.min(100, Math.round((audio.currentTime / audio.duration) * 100));
        setProgress(pct);
        if (pct >= 99) {
          progressDoneRef.current = true;
        }
      }
    };

    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('timeupdate', handleTimeUpdate);

    // Attempt immediate automatic playback on open
    void startBismillahAudio();

    // Global first-gesture unlock in case browser autoplay policy blocked cold-link audio
    const unlockOnGesture = () => {
      if (!audioStartedOnceRef.current && !finishedRef.current) {
        void startBismillahAudio();
      }
    };
    window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true });

    // Smooth loading progress bar (tracks exact audio playback progress when playing; smooth fallback if blocked)
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      if (!audioPlayingRef.current) {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / FALLBACK_PROGRESS_MS);
        const eased = 1 - Math.pow(1 - t, 2.2);
        setProgress((prev) => Math.max(prev, Math.round(eased * 100)));
        if (t >= 1) {
          progressDoneRef.current = true;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    // Auto-advance only if browser kept autoplay blocked and user didn't tap to play
    fallbackTimerRef.current = window.setTimeout(() => {
      if (!audioPlayingRef.current && !audioStartedOnceRef.current) {
        progressDoneRef.current = true;
        setProgress(100);
        triggerFinish();
      }
    }, FALLBACK_EXIT_MS);

    // Generous safety ceiling (15s) so full ~8s audio always completes while never hanging forever
    const maxCeilingTimer = window.setTimeout(() => {
      triggerFinish();
    }, MAX_CEILING_MS);

    return () => {
      cancelAnimationFrame(rafId);
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      window.clearTimeout(maxCeilingTimer);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      window.removeEventListener('pointerdown', unlockOnGesture, { capture: true });
      window.removeEventListener('touchstart', unlockOnGesture, { capture: true });
      window.removeEventListener('keydown', unlockOnGesture, { capture: true });
      audio.pause();
    };
  }, [startBismillahAudio, triggerFinish]);

  const handleToggleAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (audioState === 'playing') {
      audio.pause();
      audioPlayingRef.current = false;
      setAudioState('muted');
      if (progressDoneRef.current) {
        triggerFinish();
      }
    } else {
      void startBismillahAudio();
    }
  };

  const isReady = progress >= 92;

  return (
    <div
      dir="ltr"
      className={`safe-top safe-bottom bismillah-splash-pattern relative flex min-h-dvh w-full flex-col items-center justify-between overflow-hidden px-5 py-8 text-white select-none transition-opacity duration-300 ${
        isExiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Real DOM audio element with playsInline for iOS Safari & mobile Chrome reliability */}
      <audio
        ref={audioRef}
        src="/audio/bismillah-makkah.mp3"
        preload="auto"
        playsInline
        className="hidden"
      />

      {/* Full-Height Delicate Gold Mihrab Arch Frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 sm:inset-5 rounded-t-[999px] rounded-b-2xl border border-[#DFBA5C]/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[18px] sm:inset-7 rounded-t-[999px] rounded-b-xl border border-[#DFBA5C]/10"
      />

      {/* Subtle Top Controls: Skip (Left) & Audio (Right) */}
      <div className="relative z-20 flex w-full max-w-md items-center justify-between">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerFinish();
          }}
          className="inline-flex min-h-[40px] items-center rounded-full border border-[#DFBA5C]/30 bg-[#052d21]/65 px-3.5 py-1.5 text-xs font-semibold text-[#EBD07A] backdrop-blur-sm hover:border-[#DFBA5C]/70 transition-colors cursor-pointer whitespace-nowrap"
        >
          Skip
        </button>

        <button
          type="button"
          onClick={handleToggleAudio}
          aria-label={audioState === 'playing' ? 'Mute Bismillah audio' : 'Play Bismillah audio'}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#DFBA5C]/35 bg-[#052d21]/75 px-3.5 py-1.5 text-xs font-medium text-[#EBD07A] backdrop-blur-sm hover:border-[#DFBA5C]/70 transition-colors cursor-pointer whitespace-nowrap"
        >
          {audioState === 'muted' ? (
            <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {audioState === 'blocked'
              ? 'Play Bismillah'
              : audioState === 'muted'
                ? 'Muted'
                : 'Audio On'}
          </span>
        </button>
      </div>

      {/* Main Centered Islamic Composition */}
      <div className="relative z-10 flex w-full max-w-md flex-1 flex-col items-center justify-evenly py-2 text-center">
        {/* 1. Animated Right-to-Left Bismillah Calligraphy */}
        <div className="flex flex-col items-center px-2">
          <div className="overflow-hidden py-1">
            <p
              dir="rtl"
              lang="ar"
              className="font-arabic-calligraphy animate-bismillah-rtl bg-gradient-to-b from-[#F6DF8F] via-[#E5BE58] to-[#C89832] bg-clip-text text-[2.15rem] sm:text-[2.6rem] leading-[1.45] font-bold text-transparent drop-shadow-[0_2px_10px_rgba(229,190,88,0.22)]"
            >
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </p>
          </div>

          {/* Gold Diamond Divider */}
          <div className="mt-2.5 flex items-center justify-center gap-2.5" aria-hidden="true">
            <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#DFBA5C]/70" />
            <span className="h-2 w-2 rotate-45 bg-[#E6C15A]" />
            <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#DFBA5C]/70" />
          </div>

          <p className="mt-2.5 text-xs sm:text-sm font-normal tracking-wide text-[#B7D3C5]">
            In the name of Allah, Most Gracious, Most Merciful
          </p>
        </div>

        {/* 2. White Mihrab Arch Mosque Emblem with Concentric Gold Rim */}
        <div className="animate-splash-fade my-3 flex items-center justify-center">
          <div className="rounded-t-[999px] rounded-b-xl border border-[#DFBA5C]/45 bg-[#063426]/65 p-3 shadow-[0_18px_50px_rgba(0,0,0,0.38)]">
            <div className="flex h-44 w-36 sm:h-48 sm:w-40 items-center justify-center rounded-t-[999px] rounded-b-lg border-2 border-[#D4AA46] bg-white px-4 pt-6 pb-5 shadow-inner">
              {/* Crisp Deep-Emerald & Warm-Gold Mosque Icon */}
              <svg
                viewBox="0 0 120 110"
                className="h-24 w-24 sm:h-28 sm:w-28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                {/* Top Crescent Finial */}
                <path
                  d="M60 11C57.5 11 55.6 13 55.6 15.4C55.6 17.8 57.5 19.8 60 19.8C61.6 19.8 63 18.9 63.8 17.6C62.9 18.1 61.9 18.2 60.8 17.9C59.1 17.4 58.1 15.6 58.6 13.9C59 12.6 60 11.7 61.2 11.3C60.8 11.1 60.4 11 60 11Z"
                  fill="#C7962E"
                />
                <rect x="59.1" y="19" width="1.8" height="6" rx="0.9" fill="#C7962E" />

                {/* Main Central Dome */}
                <path
                  d="M60 24C44.5 28.5 36.5 39 36.5 52H83.5C83.5 39 75.5 28.5 60 24Z"
                  fill="#074231"
                />
                {/* Gold Dome Collar */}
                <rect x="35.5" y="51" width="49" height="3" rx="1.5" fill="#C7962E" />

                {/* Left Minaret */}
                <path d="M23 29L18.5 40H27.5L23 29Z" fill="#C7962E" />
                <rect x="17" y="40" width="12" height="2.6" rx="1.3" fill="#074231" />
                <rect x="18.8" y="43" width="8.4" height="10" fill="#074231" />
                <rect x="16.8" y="53" width="12.4" height="2.8" rx="1.2" fill="#C7962E" />
                <rect x="18.2" y="56.5" width="9.6" height="34.5" fill="#074231" />

                {/* Right Minaret */}
                <path d="M97 29L92.5 40H101.5L97 29Z" fill="#C7962E" />
                <rect x="91" y="40" width="12" height="2.6" rx="1.3" fill="#074231" />
                <rect x="92.8" y="43" width="8.4" height="10" fill="#074231" />
                <rect x="90.8" y="53" width="12.4" height="2.8" rx="1.2" fill="#C7962E" />
                <rect x="92.2" y="56.5" width="9.6" height="34.5" fill="#074231" />

                {/* Main Mosque Facade Body */}
                <rect x="32" y="54.5" width="56" height="36.5" fill="#074231" />

                {/* Side Arched Windows */}
                <path
                  d="M40.5 68C40.5 64.8 43 62.5 45.5 62.5C48 62.5 50.5 64.8 50.5 68V79H40.5V68Z"
                  fill="#FFFFFF"
                />
                <path
                  d="M69.5 68C69.5 64.8 72 62.5 74.5 62.5C77 62.5 79.5 64.8 79.5 68V79H69.5V68Z"
                  fill="#FFFFFF"
                />

                {/* Central White Mihrab Doorway with Gold Outline */}
                <path
                  d="M52 72.5C52 66.2 55.6 61.5 60 60C64.4 61.5 68 66.2 68 72.5V91H52V72.5Z"
                  fill="#FFFFFF"
                  stroke="#C7962E"
                  strokeWidth="2.4"
                />

                {/* Gold Base Plinth */}
                <rect x="13" y="90.5" width="94" height="4.5" rx="2.25" fill="#C7962E" />
              </svg>
            </div>
          </div>
        </div>

        {/* 3. App Title & Tagline */}
        <div className="animate-splash-fade flex flex-col items-center px-2">
          <h1 className="font-display-serif text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)] [text-wrap:balance]">
            Smart Masjid Finder
          </h1>

          {/* Gold Diamond Divider */}
          <div className="mt-3 flex items-center justify-center gap-2.5" aria-hidden="true">
            <span className="h-px w-14 bg-gradient-to-r from-transparent to-[#DFBA5C]/70" />
            <span className="h-2.5 w-2.5 rotate-45 bg-[#E6C15A]" />
            <span className="h-px w-14 bg-gradient-to-l from-transparent to-[#DFBA5C]/70" />
          </div>

          <p className="mt-3 text-sm sm:text-base font-medium tracking-wide text-[#A9C9BA]">
            Verified Azaan &amp; Jamaat Timings Near You
          </p>
        </div>
      </div>

      {/* 4. Bottom Gold Loading Bar & Dynamic Status */}
      <div className="relative z-10 flex w-full max-w-xs flex-col items-center pb-3">
        {audioState === 'blocked' && (
          <button
            type="button"
            onClick={handleToggleAudio}
            className="mb-3.5 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DFBA5C]/55 bg-[#DFBA5C]/15 px-4 py-2 text-xs font-semibold text-[#F6DF8F] hover:bg-[#DFBA5C]/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Tap anywhere to play Bismillah Audio</span>
          </button>
        )}

        <div
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Loading Smart Masjid Finder"
          className="h-1.5 w-48 sm:w-56 overflow-hidden rounded-full bg-[#04241a]/90 ring-1 ring-[#DFBA5C]/20"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#C5952E] via-[#F0D57E] to-[#DDA942] shadow-[0_0_10px_rgba(235,205,112,0.55)] transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-3 text-xs font-medium tracking-wide text-[#A6C7B7]">
          {isReady ? 'Ready — Opening Smart Masjid Finder' : 'Loading nearby Masjids...'}
        </p>
      </div>
    </div>
  );
};

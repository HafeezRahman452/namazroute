import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Compass,
  MapPin,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Route,
  SkipForward,
} from 'lucide-react';

interface LiveTravelSimulatorIntroProps {
  onContinue: () => void;
  onSkip: () => void;
}

interface SimStop {
  id: string;
  name: string;
  locality: string;
  kmMark: number;
  prayerLabel: string;
  jamaatTime: string;
  mapX: number; // % along preview canvas
  mapY: number; // % along preview canvas
}

const TOTAL_KM = 30.0;

const MasjidDomeIcon: React.FC<{ className?: string }> = ({ className = 'h-3.5 w-3.5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2.2c-.4 0-.75.32-.75.72v.62C8.9 4.25 7.2 6.2 7.2 8.7V10h9.6V8.7c0-2.5-1.7-4.45-4.05-5.16v-.62c0-.4-.35-.72-.75-.72zM3.8 7.6c-.6 0-1.05.45-1.05 1.05V20.5h2.4V8.65c0-.6-.45-1.05-1.05-1.05h-.3zm16.4 0c-.6 0-1.05.45-1.05 1.05V20.5h2.4V8.65c0-.6-.45-1.05-1.05-1.05h-.3zM6.7 11.4v9.1h3.4v-3.7c0-1.05.85-1.9 1.9-1.9s1.9.85 1.9 1.9v3.7h3.4v-9.1H6.7z" />
  </svg>
);

function buildLiveSimStops(): SimStop[] {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const nowMin = h * 60 + m;

  // Pick realistic current & upcoming prayer schedule based on real local time
  let curShort = 'Asar';
  let curTimes = ['4:45 PM', '4:50 PM'];
  let nextShort = 'Maghrib';
  let nextTimes = ['6:15 PM', '6:20 PM'];

  if (nowMin < 6 * 60) {
    curShort = 'Fajr';
    curTimes = ['5:35 AM', '5:45 AM'];
    nextShort = 'Zohar';
    nextTimes = ['1:15 PM', '1:30 PM'];
  } else if (nowMin < 14 * 60 + 30) {
    curShort = 'Zohar';
    curTimes = ['1:15 PM', '1:30 PM'];
    nextShort = 'Asar';
    nextTimes = ['4:45 PM', '4:55 PM'];
  } else if (nowMin < 17 * 60 + 45) {
    curShort = 'Asar';
    curTimes = ['4:45 PM', '4:50 PM'];
    nextShort = 'Maghrib';
    nextTimes = ['6:15 PM', '6:20 PM'];
  } else if (nowMin < 19 * 60 + 15) {
    curShort = 'Maghrib';
    curTimes = ['6:15 PM', '6:20 PM'];
    nextShort = 'Isha';
    nextTimes = ['8:05 PM', '8:15 PM'];
  } else {
    curShort = 'Isha';
    curTimes = ['8:05 PM', '8:15 PM'];
    nextShort = 'Fajr';
    nextTimes = ['5:35 AM', '5:45 AM'];
  }

  return [
    {
      id: 'sim-1',
      name: 'Masjid-e-Noor',
      locality: 'Dilsukhnagar',
      kmMark: 2.2,
      prayerLabel: `${curShort} Jamaat`,
      jamaatTime: `${curShort} ${curTimes[0]}`,
      mapX: 22,
      mapY: 75,
    },
    {
      id: 'sim-2',
      name: 'Masjid-e-Umar',
      locality: 'Chaitanyapuri',
      kmMark: 8.5,
      prayerLabel: `${curShort} Jamaat`,
      jamaatTime: `${curShort} ${curTimes[1]}`,
      mapX: 43,
      mapY: 54,
    },
    {
      id: 'sim-3',
      name: 'Jama Masjid LB Nagar',
      locality: 'LB Nagar',
      kmMark: 16.4,
      prayerLabel: `${nextShort} Jamaat`,
      jamaatTime: `${nextShort} ${nextTimes[0]}`,
      mapX: 64,
      mapY: 38,
    },
    {
      id: 'sim-4',
      name: 'NH65 Highway Masjid',
      locality: 'Hayathnagar Highway',
      kmMark: 25.6,
      prayerLabel: `${nextShort} Jamaat`,
      jamaatTime: `${nextShort} ${nextTimes[1]}`,
      mapX: 81,
      mapY: 22,
    },
  ];
}

export const LiveTravelSimulatorIntro: React.FC<LiveTravelSimulatorIntroProps> = ({
  onContinue,
  onSkip,
}) => {
  const [progress, setProgress] = useState<number>(0.04);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const simStops = useMemo(() => buildLiveSimStops(), []);

  // Smooth auto-play so a new user immediately sees how the app tracks Masjids while travelling
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + 0.0045;
        if (next >= 1) return 0.02;
        return next;
      });
    }, 90);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const currentKm = Number((progress * TOTAL_KM).toFixed(1));

  const currentLocality =
    currentKm < 6
      ? 'Dilsukhnagar'
      : currentKm < 12
      ? 'Chaitanyapuri'
      : currentKm < 20
      ? 'LB Nagar'
      : 'NH65 Highway';

  const nextMasjid = useMemo(() => {
    return simStops.find((s) => s.kmMark >= currentKm - 0.3) ?? simStops[simStops.length - 1];
  }, [currentKm, simStops]);

  const remainingKm = Math.max(0.1, Number((nextMasjid.kmMark - currentKm).toFixed(1)));
  const etaMin = Math.max(1, Math.round((remainingKm / 36) * 60));

  // Position along curved preview road
  const carX = 10 + progress * 78;
  const carY = 80 - progress * 58 + Math.sin(progress * Math.PI) * 5;

  return (
    <div
      dir="ltr"
      className="safe-top safe-bottom flex min-h-dvh w-full flex-col items-center justify-center bg-[#F3F5F4] dark:bg-slate-950 px-4 py-5 sm:px-6"
    >
      <div className="screen-pattern-waves flex w-full max-w-md flex-col gap-3 overflow-hidden rounded-[2rem] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#081712] px-5 pt-5 pb-6 shadow-[0_20px_50px_-20px_rgba(6,59,44,0.22)]">
        {/* Top Row: Live Preview Header + Skip */}
        <div className="flex h-10 shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#063B2C] text-[#F3C46B] shadow-xs">
              <Route className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display-serif text-sm font-bold leading-tight text-[#141A17] dark:text-white">
                Live Travel Simulator
              </p>
              <p className="truncate text-[11px] text-[#55635C] dark:text-slate-400">
                See how the app guides you on the road
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkip}
            className="min-h-[38px] shrink-0 rounded-xl px-2.5 text-xs font-semibold text-[#063B2C]/80 dark:text-emerald-200/80 hover:text-[#063B2C] dark:hover:text-white transition-colors cursor-pointer"
          >
            Skip
          </button>
        </div>

        {/* Interactive Visual Road + Moving GPS + Live Masjid Cards (Fixed heights so zero vertical jump) */}
        <div className="space-y-3">
          {/* Stylized Live Road Map Canvas */}
          <div className="relative h-[208px] w-full shrink-0 overflow-hidden rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/70 bg-[#EEF4F0] dark:bg-[#0D211A]">
            {/* Subtle Map Grid */}
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 400 200"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <pattern id="simGrid" width="36" height="36" patternUnits="userSpaceOnUse">
                  <path
                    d="M 36 0 L 0 0 0 36"
                    fill="none"
                    stroke="rgba(6,59,44,0.08)"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="400" height="200" fill="url(#simGrid)" />

              {/* Highway Road Base */}
              <path
                d="M 28 164 Q 160 132, 230 92 T 372 34"
                fill="none"
                stroke="#CBD8D2"
                strokeWidth="14"
                strokeLinecap="round"
              />
              {/* Emerald Active Road Line */}
              <path
                d="M 28 164 Q 160 132, 230 92 T 372 34"
                fill="none"
                stroke="#063B2C"
                strokeWidth="4"
                strokeDasharray="7 6"
                strokeLinecap="round"
              />
            </svg>

            {/* Masjid Pins with Masjid Dome Symbol + Namaz Name & Time */}
            {simStops.map((stop) => {
              const isPassed = stop.kmMark < currentKm - 0.6;
              const isNext = stop.id === nextMasjid.id;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setProgress(Math.max(0.01, (stop.kmMark - 1.2) / TOTAL_KM));
                  }}
                  style={{ left: `${stop.mapX}%`, top: `${stop.mapY}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-full transition-all duration-300 cursor-pointer flex flex-col items-center ${
                    isPassed ? 'opacity-40 scale-90' : isNext ? 'z-20 scale-105' : 'z-10 opacity-95'
                  }`}
                >
                  <div
                    className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[10px] font-bold shadow-md whitespace-nowrap border ${
                      isNext
                        ? 'bg-[#063B2C] text-[#F3C46B] border-[#F3C46B]'
                        : isPassed
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700'
                        : 'bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300 border-[#C8D3CD] dark:border-emerald-800'
                    }`}
                  >
                    <MasjidDomeIcon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isNext
                          ? 'text-[#F3C46B]'
                          : isPassed
                          ? 'text-slate-400'
                          : 'text-[#063B2C] dark:text-emerald-400'
                      }`}
                    />
                    <span className="font-mono-tabular">{stop.jamaatTime}</span>
                  </div>
                  <span
                    className={`h-1.5 w-1.5 -mt-0.5 rotate-45 border-r border-b ${
                      isNext
                        ? 'bg-[#063B2C] border-[#F3C46B]'
                        : isPassed
                        ? 'bg-slate-200 border-slate-300'
                        : 'bg-white dark:bg-[#0C1F19] border-[#C8D3CD] dark:border-emerald-800'
                    }`}
                  />
                </button>
              );
            })}

            {/* Moving Traveler GPS Dot */}
            <div
              style={{ left: `${carX}%`, top: `${carY}%` }}
              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-all duration-100"
            >
              <span className="absolute -inset-2.5 animate-ping rounded-full bg-[#063B2C]/35" />
              <span className="relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#063B2C] shadow-md">
                <Navigation className="h-2.5 w-2.5 text-[#F3C46B] rotate-45" />
              </span>
            </div>

            {/* Top-left Live Area Pill (Fixed single line) */}
            <div className="absolute left-2.5 top-2.5 whitespace-nowrap rounded-xl bg-white/95 dark:bg-[#0C1F19]/95 border border-[#DCE4DF] dark:border-emerald-900 px-2.5 py-1 font-mono-tabular text-[10px] font-bold text-[#063B2C] dark:text-emerald-300 shadow-xs">
              {currentLocality} &bull; {currentKm.toFixed(1)} km
            </div>
          </div>

          {/* Dynamic Upcoming Masjid Card (Locked fixed height h-[86px] so zero jump when Masjid changes) */}
          <div className="flex h-[86px] shrink-0 items-center overflow-hidden rounded-2xl border border-[#C8D3CD] dark:border-emerald-900/70 bg-[#F6F2E9] dark:bg-[#10251E] px-3.5 py-2.5">
            <div className="flex w-full items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10px] font-bold uppercase tracking-wide text-[#9A6B16] dark:text-[#F3C46B]">
                  Upcoming Masjid Ahead
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 font-display-serif text-sm font-bold text-[#141A17] dark:text-white leading-snug">
                  <MasjidDomeIcon className="h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
                  <span className="truncate">{nextMasjid.name}</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-xs text-[#55635C] dark:text-slate-300 leading-snug">
                  <MapPin className="h-3 w-3 shrink-0 text-[#063B2C] dark:text-emerald-400" />
                  <span className="font-mono-tabular font-semibold">{remainingKm.toFixed(1)} km ahead</span>
                  <span>&bull;</span>
                  <span className="font-mono-tabular">{etaMin} min drive</span>
                </p>
              </div>
              <div className="min-w-[84px] shrink-0 rounded-xl bg-[#063B2C] px-2.5 py-1.5 text-right text-white">
                <p className="whitespace-nowrap text-[9px] font-semibold text-[#F3C46B]">
                  {nextMasjid.prayerLabel}
                </p>
                <p className="whitespace-nowrap font-mono-tabular text-xs font-bold">
                  {nextMasjid.jamaatTime.replace(/^[A-Za-z]+\s+/, '')}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Live Travel Simulator Controls (Fixed height h-[78px]) */}
          <div className="flex h-[78px] shrink-0 flex-col justify-center rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/70 bg-white dark:bg-[#0C1F19] px-3.5 py-2 shadow-xs">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold text-[#141A17] dark:text-white">
                Try Moving Along Route
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono-tabular font-semibold text-[#063B2C] dark:text-emerald-300">
                {currentKm.toFixed(1)} / {TOTAL_KM.toFixed(1)} km
              </span>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
                className={`flex h-9 min-w-[74px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  isPlaying
                    ? 'bg-[#141A17] dark:bg-slate-700 text-white'
                    : 'bg-[#063B2C] text-white hover:bg-[#042C21]'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Drive</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setProgress((p) => Math.min(1, p + 0.12));
                }}
                aria-label="Step forward"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <div className="flex flex-1 flex-col">
                <input
                  type="range"
                  min={0}
                  max={1000}
                  value={Math.round(progress * 1000)}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setProgress(Number(e.target.value) / 1000);
                  }}
                  aria-label="Slide route position"
                  className="nr-slider w-full"
                />
                <div className="mt-0.5 flex justify-between text-[9px] font-medium text-[#55635C] dark:text-slate-400">
                  <span>Dilsukhnagar</span>
                  <span>LB Nagar</span>
                  <span>Highway</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setProgress(0.02);
                  setIsPlaying(true);
                }}
                aria-label="Reset route"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 3 Compact Feature Takeaways */}
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { icon: MapPin, title: 'Auto Updates', sub: 'As you travel' },
              { icon: Clock, title: 'Live Jamaat', sub: 'Prayer & ETA' },
              { icon: Compass, title: 'City & Hwy', sub: 'Route Masjids' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-[#E6EBE8] dark:border-emerald-900/60 bg-white/90 dark:bg-[#0C1F19] px-2 py-2"
                >
                  <Icon className="mx-auto h-4 w-4 text-[#063B2C] dark:text-emerald-400" />
                  <p className="mt-1 text-[11px] font-bold text-[#141A17] dark:text-white leading-tight">
                    {item.title}
                  </p>
                  <p className="text-[10px] text-[#55635C] dark:text-slate-400 leading-tight">
                    {item.sub}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Primary CTA -> Moves cleanly into the 4-slide Find Masjids Near You onboarding */}
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#063B2C] px-6 text-sm font-bold text-white shadow-md hover:bg-[#042C21] transition-colors cursor-pointer"
        >
          <span>Continue to Features</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

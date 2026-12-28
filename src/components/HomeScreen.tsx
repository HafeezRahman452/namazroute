import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Footprints,
  Heart,
  LocateFixed,
  Map,
  MapPin,
  Navigation,
  Route,
  Search,
  ShieldCheck,
  Sunset,
} from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import {
  AppMode,
  AppTab,
  EnrichedMasjid,
  PrayerName,
  UserLocationState,
} from '../types/masjid';
import { formatDistanceKm } from '../utils/geo';
import { CalculatedPrayerWindow, getFormattedDates } from '../utils/prayerEngine';
import { SolarPrayerTimes } from '../utils/solarIftar';
import { formatTime12h } from '../utils/time';

interface HomeScreenProps {
  t: TranslationBundle;
  userLocation: UserLocationState;
  currentTime: string;
  isLiveTime?: boolean;
  onChangeTime: (hhmm: string) => void;
  onResetToLiveTime?: () => void;
  activePrayer: PrayerName;
  activePrayerWindow: CalculatedPrayerWindow;
  activePrayerStatusText: string;
  nextPrayer: { prayer: PrayerName; startTime: string; minutesRemaining: number };
  solarTimes: SolarPrayerTimes;
  iftarAlarmActive: boolean;
  savedMasjids: EnrichedMasjid[];
  masjids: EnrichedMasjid[];
  loadingArea: boolean;
  areaMeta: { databaseCount: number; liveOsmCount: number; totalCount: number };
  radiusKm: number;
  onChangeRadius: (km: number) => void;
  onSelectMasjid: (masjid: EnrichedMasjid) => void;
  onNavigateTab: (tab: AppTab) => void;
  onLaunchMode: (mode: AppMode, startTravel?: boolean) => void;
  onOpenTimetable: () => void;
  onOpenIftarAlarms: () => void;
  onOpenQibla: () => void;
  onOpenRegisterMasjid: () => void;
  onOpenLocationPicker: () => void;
  onRequestLiveGps: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  t,
  userLocation,
  currentTime,
  isLiveTime = true,
  onChangeTime,
  onResetToLiveTime,
  activePrayer,
  activePrayerWindow,
  activePrayerStatusText,
  nextPrayer,
  solarTimes,
  iftarAlarmActive,
  savedMasjids,
  masjids,
  loadingArea,
  areaMeta,
  radiusKm,
  onChangeRadius,
  onSelectMasjid,
  onNavigateTab,
  onLaunchMode,
  onOpenTimetable,
  onOpenIftarAlarms,
  onOpenQibla,
  onOpenRegisterMasjid,
  onOpenLocationPicker,
  onRequestLiveGps,
}) => {
  const [listFilter, setListFilter] = useState<'all' | 'verified' | 'active'>('all');
  const todayDates = useMemo(() => getFormattedDates(), []);

  // "Where Is Jamaat Happening Now?" — strictly masjids where Jamaat is happening right now
  const happeningNowMasjids = useMemo(
    () => masjids.filter((m) => m.jamaatStatus.code === 'happening_now'),
    [masjids]
  );

  // Filtered list of ALL masjids discovered in the area (never artificially capped to 3-5!)
  const displayedMasjids = useMemo(() => {
    if (listFilter === 'verified') {
      return masjids.filter((m) => m.isVerified);
    }
    if (listFilter === 'active') {
      return masjids.filter(
        (m) =>
          m.jamaatStatus.code === 'happening_now' ||
          m.jamaatStatus.code === 'starting_soon' ||
          m.jamaatStatus.code === 'upcoming'
      );
    }
    return masjids;
  }, [masjids, listFilter]);

  const statusColorClass = (code: EnrichedMasjid['jamaatStatus']['code']) => {
    switch (code) {
      case 'happening_now':
        return 'text-emerald-700 dark:text-emerald-400';
      case 'starting_soon':
        return 'text-orange-600 dark:text-orange-400';
      case 'upcoming':
        return 'text-blue-700 dark:text-blue-400';
      case 'passed':
      case 'unavailable':
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-4 pb-24 lg:pb-10">
      {/* LOCATION PERMISSION BANNER (When live GPS is not active) */}
      {userLocation.source !== 'gps' && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-xs">
            <LocateFixed className="h-4.5 w-4.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Please enable your location to find nearby Masjids.
              </p>
              <p className="text-amber-800/80 dark:text-amber-300/80">
                Currently showing {userLocation.locality}, {userLocation.city}. Enable GPS for live area &amp; local prayer time accuracy.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestLiveGps}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>Enable Location</span>
          </button>
        </div>
      )}

      {/* ACTIVE LOCATION SELECTOR BAR (Moved cleanly below header / Enable Location — exact same compact card look) */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenLocationPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenLocationPicker();
          }
        }}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
            <MapPin className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none">
              {t.yourLocation} · {userLocation.source === 'gps' ? 'GPS Active' : 'Area Active'}
            </p>
            <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-white">
              {userLocation.locality}, {userLocation.city}
            </p>
          </div>
        </div>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
      </div>

      {/* TOP GRID: Current Prayer + Next Prayer + GPS Iftar Hero Card + Where Is Jamaat Happening Now? */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* 1. CURRENT PRAYER, NEXT PRAYER & TODAY'S DATE */}
        <section className="relative overflow-hidden rounded-3xl bg-emerald-700 p-5 text-white shadow-lg shadow-emerald-900/15 islamic-pattern-bg lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-100 truncate">
                  {todayDates.gregorian}
                </p>
                <p className="text-[11px] text-emerald-200/90 truncate">{todayDates.hijri}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isLiveTime && onResetToLiveTime && (
                  <button
                    type="button"
                    onClick={onResetToLiveTime}
                    className="min-h-[34px] rounded-xl bg-amber-400/20 border border-amber-200/40 px-2.5 text-[11px] font-bold text-amber-100 hover:bg-amber-400/30 cursor-pointer"
                  >
                    Live
                  </button>
                )}
                <label className="relative inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/25 cursor-pointer">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono-tabular">{formatTime12h(currentTime)}</span>
                  <input
                    type="time"
                    value={currentTime}
                    onChange={(e) => {
                      if (e.target.value) onChangeTime(e.target.value);
                    }}
                    aria-label="Adjust current local time"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>

            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-100">
                  {t.currentPrayer} · {userLocation.locality}
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-white">
                  {activePrayer === 'Asr' ? 'Asar' : activePrayer}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-emerald-100">
                  {activePrayerStatusText}
                </p>
              </div>
              <div className="rounded-2xl bg-white/15 px-3.5 py-2 text-right backdrop-blur-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100">
                  Next Prayer
                </p>
                <p className="text-sm font-bold text-white">
                  {nextPrayer.prayer === 'Asr' ? 'Asar' : nextPrayer.prayer} ·{' '}
                  <span className="font-mono-tabular">{formatTime12h(nextPrayer.startTime)}</span>
                </p>
              </div>
            </div>
          </div>

          {/* TODAY'S GPS-CALCULATED IFTAR BAR */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-950/35 border border-white/15 px-3.5 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sunset className="h-5 w-5 shrink-0 text-amber-300" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-emerald-100 truncate">
                  Today&apos;s Iftar ({userLocation.locality})
                </p>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {formatTime12h(solarTimes.iftar)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenIftarAlarms}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
            >
              <AlarmClock className="h-3.5 w-3.5" />
              <span>{iftarAlarmActive ? 'Alarm On' : 'Set Alarm'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-xs">
            <div>
              <p className="text-emerald-200">Calculated Start</p>
              <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {formatTime12h(activePrayerWindow.startTime)}
              </p>
            </div>
            <div>
              <p className="text-emerald-200">Calculated End</p>
              <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {formatTime12h(activePrayerWindow.endTime)}
              </p>
            </div>
          </div>
        </section>

        {/* 2. HIGHLIGHTED SECTION: WHERE IS JAMAAT HAPPENING NOW? */}
        <section className="flex flex-col justify-between rounded-3xl border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-5 shadow-sm lg:col-span-7">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {t.whereJamaatNow}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Live {activePrayer} Jamaat standing right now within {radiusKm} km of {userLocation.locality}
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                {happeningNowMasjids.length} live
              </span>
            </div>

            {happeningNowMasjids.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 p-4">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t.noJamaatNow}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Check the upcoming {activePrayer} Jamaats below or adjust the time selector above to preview Jamaat standing live (e.g. 1:15 PM).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('nearby-masjids-list');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  <span>{t.viewAllNearby}</span>
                </button>
              </div>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {happeningNowMasjids.map((m) => {
                  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/35 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectMasjid(m)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {m.name}
                          </span>
                          {m.isVerified && (
                            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                            {activePrayer} Jamaat: {formatTime12h(m.selectedTiming.jamaat!)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular font-semibold">
                            {formatDistanceKm(m.distanceKm)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {m.jamaatStatus.label}
                          </span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectMasjid(m)}
                          className="min-h-[38px] rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                        >
                          {t.viewDetails}
                        </button>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.navigate}</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. HOME SCREEN QUICK ACTIONS */}
      <section aria-label={t.quickActions}>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t.quickActions}</h2>
        <div className="mt-2.5 grid grid-cols-3 gap-2.5 lg:grid-cols-9">
          {[
            {
              label: 'Qibla Direction',
              icon: Compass,
              onClick: onOpenQibla,
              highlight: true,
            },
            {
              label: t.liveMap,
              icon: Map,
              onClick: () => onNavigateTab('map'),
            },
            {
              label: t.searchMasjid,
              icon: Search,
              onClick: () => onNavigateTab('search'),
            },
            {
              label: 'Iftar & Alarms',
              icon: Sunset,
              onClick: onOpenIftarAlarms,
            },
            {
              label: t.travelMode,
              icon: Navigation,
              onClick: () => onLaunchMode('city', true),
            },
            {
              label: t.highwayMode,
              icon: Route,
              onClick: () => onLaunchMode('highway', true),
            },
            {
              label: t.favourites,
              icon: Heart,
              onClick: () => onNavigateTab('favourites'),
            },
            {
              label: t.prayerTimetable,
              icon: Calendar,
              onClick: onOpenTimetable,
            },
            {
              label: 'Register Masjid',
              icon: Building2,
              onClick: onOpenRegisterMasjid,
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors cursor-pointer ${
                  action.highlight
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/50 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/60'
                    : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300 hover:bg-emerald-50/50 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30'
                }`}
              >
                <Icon className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-[11px] sm:text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                  {action.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SAVED MASJIDS QUICK STRIP (If user has favourites) */}
      {savedMasjids.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Heart className="h-4 w-4 text-rose-500 fill-rose-500" />
              <span>Saved Masjids ({savedMasjids.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('favourites')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {savedMasjids.slice(0, 6).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMasjid(m)}
                className="flex min-w-[210px] shrink-0 flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-left hover:border-emerald-300 cursor-pointer"
              >
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{m.name}</p>
                <p className="truncate text-[11px] text-slate-500">{m.area}</p>
                <p className="mt-2 font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {activePrayer} Jamaat:{' '}
                  {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : 'Not Available'}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 4. NEARBY MASJIDS SECTION — ALL MASJIDS DISCOVERED IN THIS AREA */}
      <section id="nearby-masjids-list" className="space-y-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {t.nearbyMasjids} — {userLocation.locality}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {loadingArea
                ? 'Scanning area for all nearby masjids...'
                : `Showing all ${displayedMasjids.length} masjids found within ${radiusKm} km (${areaMeta.databaseCount} verified DB · ${areaMeta.liveOsmCount} live OpenStreetMap)`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              {[1, 2, 5, 10].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => onChangeRadius(km)}
                  className={`min-h-[32px] rounded-lg px-2.5 font-semibold transition-colors cursor-pointer ${
                    radiusKm === km
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: `All (${masjids.length})` },
                  { id: 'verified', label: 'Verified' },
                  { id: 'active', label: 'Upcoming' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setListFilter(tab.id)}
                  className={`min-h-[32px] rounded-lg px-2.5 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    listFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {displayedMasjids.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No masjids matched within {radiusKm} km.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Expand the search radius to 5 km or 10 km, or switch to Highway Mode.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => onChangeRadius(10)}
                className="min-h-[42px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Expand to 10 km
              </button>
              <button
                type="button"
                onClick={() => onLaunchMode('highway', false)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Open Highway Mode
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {displayedMasjids.map((m) => {
              const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
              return (
                <article
                  key={m.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div>
                    {m.imageUrl ? (
                      <div className="relative h-32 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        <img
                          src={m.imageUrl}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent px-3.5 py-2 text-xs font-medium text-white">
                          <span className="font-mono-tabular font-semibold">
                            {formatDistanceKm(m.distanceKm)}
                          </span>
                          {m.isRoadDistance && ' road'}
                          <span aria-hidden="true"> · </span>
                          <span>{m.area}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {formatDistanceKm(m.distanceKm)}
                        </span>
                        <span className="truncate">{m.area}</span>
                      </div>
                    )}

                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {m.name}
                        </h3>
                        {m.isVerified ? (
                          <ShieldCheck
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                            aria-label="Verified Masjid"
                          />
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400 shrink-0">
                            OSM
                          </span>
                        )}
                      </div>

                      <p className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Footprints className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span className="font-mono-tabular">{m.walkEtaMin} min</span> {t.walking}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{m.driveEtaMin} min {t.driving}</span>
                      </p>

                      {/* Separate Azaan & Jamaat Timings */}
                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5">
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {activePrayer} {t.azaan}
                          </p>
                          <p className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                            {m.selectedTiming.azaan ? formatTime12h(m.selectedTiming.azaan) : 'Timing Not Available'}
                          </p>
                        </div>
                        <div className="border-l border-slate-200 dark:border-slate-700 pl-2.5">
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                            {activePrayer} {t.jamaat}
                          </p>
                          <p className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-400">
                            {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : 'Timing Not Available'}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`mt-2.5 flex items-center gap-1.5 text-xs font-semibold ${statusColorClass(
                          m.jamaatStatus.code
                        )}`}
                      >
                        {m.jamaatStatus.code === 'happening_now' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : m.jamaatStatus.code === 'starting_soon' || m.jamaatStatus.code === 'upcoming' ? (
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{m.jamaatStatus.label}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onSelectMasjid(m)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-emerald-300 hover:text-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {t.viewDetails}
                    </button>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.navigate}</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  Bell,
  BellOff,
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
import { calculateQiblaDirection } from '../utils/qibla';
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
  alertsEnabled: boolean;
  onToggleAlerts: () => void;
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
  isGuest?: boolean;
}

const formatPrayerDisplay = (prayer: PrayerName): string => (prayer === 'Asr' ? 'Asar' : prayer);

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
  alertsEnabled,
  onToggleAlerts,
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
  isGuest = false,
}) => {
  const [listFilter, setListFilter] = useState<'all' | 'verified' | 'active'>('all');
  const todayDates = useMemo(() => getFormattedDates(), []);
  const homeQibla = useMemo(
    () => calculateQiblaDirection(userLocation.lat, userLocation.lng),
    [userLocation.lat, userLocation.lng]
  );

  const happeningNowMasjids = useMemo(
    () => masjids.filter((m) => m.jamaatStatus.code === 'happening_now'),
    [masjids]
  );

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
        return 'text-[#063B2C] dark:text-emerald-400';
      case 'starting_soon':
        return 'text-[#9A6B16] dark:text-[#F3C46B]';
      case 'upcoming':
        return 'text-[#063B2C] dark:text-emerald-300';
      case 'passed':
      case 'unavailable':
        return 'text-[#55635C] dark:text-slate-400';
    }
  };

  const activePrayerLabel = formatPrayerDisplay(activePrayer);

  const dailyPrayerStrip: Array<{ key: PrayerName; label: string; time: string }> = [
    { key: 'Fajr', label: 'Fajr', time: solarTimes.fajr },
    { key: 'Zohar', label: 'Zohar', time: solarTimes.zohar },
    { key: 'Asr', label: 'Asar', time: solarTimes.asr },
    { key: 'Maghrib', label: 'Maghrib', time: solarTimes.maghrib },
    { key: 'Isha', label: 'Isha', time: solarTimes.isha },
  ];

  return (
    <div className="screen-pattern-waves min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-4 pb-28 lg:pb-10">
        {/* 1. YOUR LOCATION · AREA ACTIVE BAR (Above Enable Location, never in top header) */}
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
          className="flex w-full items-center justify-between gap-3 rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 px-4 py-3 shadow-xs hover:border-[#063B2C] transition-colors cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300">
              <MapPin className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#55635C] dark:text-slate-400 leading-none">
                {t.yourLocation} &bull; {userLocation.source === 'gps' ? 'GPS Live' : 'Area Active'}
              </p>
              <p className="mt-1 truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                {userLocation.locality}, {userLocation.city}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {userLocation.source === 'gps' && (
              <span className="rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                GPS Live
              </span>
            )}
            <ChevronDown className="h-4 w-4 text-[#55635C]" aria-hidden="true" />
          </div>
        </div>

        {/* 2. ENABLE LOCATION BANNER (Directly below Your Location · Area Active when GPS is off) */}
        {userLocation.source !== 'gps' && (
          <div className="flex flex-col gap-2.5 rounded-[20px] border border-[#E6DEC8] dark:border-amber-900/60 bg-[#FEF6EB]/95 dark:bg-[#1B170E]/90 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
            <div className="flex items-center gap-3 text-xs">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FDE4C8] dark:bg-amber-950/80 text-[#9A6B16] dark:text-[#F3C46B]">
                <LocateFixed className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-amber-100">
                  Enable live GPS for exact Masjid distances
                </p>
                <p className="text-[#55635C] dark:text-amber-200/80">
                  Showing {userLocation.locality}, {userLocation.city}. Turn on GPS for live local timings.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRequestLiveGps}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>Enable Location</span>
            </button>
          </div>
        )}

        {/* 3. TOP GRID: Current Prayer + 5-Prayer Strip + GPS Iftar Hero Card + Where Is Jamaat Now */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          {/* HERITAGE EMERALD CURRENT PRAYER & IFTAR CARD */}
          <section className="relative overflow-hidden rounded-[24px] bg-[#063B2C] p-5 text-white shadow-lg shadow-[#063B2C]/20 lg:col-span-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-emerald-100/90 truncate">
                    {todayDates.gregorian}
                  </p>
                  <p className="text-[11px] text-[#F3C46B]/95 truncate">{todayDates.hijri}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!isLiveTime && onResetToLiveTime && (
                    <button
                      type="button"
                      onClick={onResetToLiveTime}
                      className="min-h-[34px] rounded-xl bg-[#F3C46B]/20 border border-[#F3C46B]/40 px-2.5 text-[11px] font-bold text-[#F3C46B] hover:bg-[#F3C46B]/30 cursor-pointer"
                    >
                      Live
                    </button>
                  )}
                  <label className="relative inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-white/12 border border-white/15 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer">
                    <Clock className="h-3.5 w-3.5 text-[#F3C46B]" aria-hidden="true" />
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

              <div className="mt-3.5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-emerald-100/85">
                    {t.currentPrayer} &bull; {userLocation.locality}
                  </p>
                  <h1 className="font-display-serif text-3xl font-bold tracking-tight text-white">
                    {activePrayerLabel}
                  </h1>
                  <p className="mt-0.5 text-xs font-medium text-emerald-100/90">
                    {activePrayerStatusText}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 border border-white/10 px-3.5 py-2 text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#F3C46B]">
                    Next Prayer
                  </p>
                  <p className="text-sm font-bold text-white">
                    {formatPrayerDisplay(nextPrayer.prayer)} &bull;{' '}
                    <span className="font-mono-tabular">{formatTime12h(nextPrayer.startTime)}</span>
                  </p>
                </div>
              </div>

              {/* 5-PRAYER TODAY'S LIVE TIMETABLE STRIP */}
              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {dailyPrayerStrip.map((item) => {
                  const isActive = item.key === activePrayer;
                  return (
                    <div
                      key={item.key}
                      className={`rounded-xl px-1 py-2 text-center transition-colors ${
                        isActive
                          ? 'bg-[#F3C46B] text-[#063B2C] shadow-xs'
                          : 'bg-white/10 text-emerald-100/90'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold ${
                          isActive ? 'text-[#063B2C]' : 'text-emerald-100/75'
                        }`}
                      >
                        {item.label}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-[10px] sm:text-[11px] font-bold leading-tight">
                        {formatTime12h(item.time).replace(' ', '')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* TODAY'S GPS-CALCULATED IFTAR BAR */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-black/20 border border-white/12 px-3.5 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sunset className="h-5 w-5 shrink-0 text-[#F3C46B]" />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-emerald-100/85 truncate">
                    Today&apos;s Iftar ({userLocation.locality})
                  </p>
                  <p className="font-mono-tabular text-lg font-bold text-[#F3C46B]">
                    {formatTime12h(solarTimes.iftar)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenIftarAlarms}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F6F2E9] px-3 text-xs font-bold text-[#063B2C] hover:bg-white cursor-pointer"
              >
                <AlarmClock className="h-3.5 w-3.5" />
                <span>{iftarAlarmActive ? 'Alarm On' : 'Set Alarm'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-white/12 pt-3 text-xs">
              <div>
                <p className="text-emerald-100/75">{activePrayerLabel} Start</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                  {formatTime12h(activePrayerWindow.startTime)}
                </p>
              </div>
              <div>
                <p className="text-emerald-100/75">{activePrayerLabel} End</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                  {formatTime12h(activePrayerWindow.endTime)}
                </p>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: WHERE IS JAMAAT HAPPENING NOW + OPTIONAL PRAYER & IFTAR ALERTS TOGGLE */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            <section className="flex-1 flex flex-col justify-between rounded-[24px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-5 shadow-xs">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display-serif text-lg font-bold tracking-tight text-[#141A17] dark:text-white">
                      {t.whereJamaatNow}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                      Live {activePrayerLabel} Jamaat standing right now within {radiusKm} km of{' '}
                      {userLocation.locality}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#86EFAC] px-3 py-0.5 font-mono-tabular text-xs font-bold text-[#063B2C] shrink-0">
                    {happeningNowMasjids.length} live
                  </span>
                </div>

                {happeningNowMasjids.length === 0 ? (
                  <div className="mt-4 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-4">
                    <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                      {t.noJamaatNow}
                    </p>
                    <p className="mt-1 text-xs text-[#55635C] dark:text-slate-300">
                      Check the upcoming Jamaats below — every nearby Masjid card automatically shows its next upcoming prayer time.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('nearby-masjids-list');
                        el?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#042C21] transition-colors cursor-pointer"
                    >
                      <span>{t.viewAllNearby}</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-3.5 space-y-2.5">
                    {happeningNowMasjids.map((m) => {
                      const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
                      const mPrayerLabel = formatPrayerDisplay(m.displayPrayer);
                      return (
                        <div
                          key={m.id}
                          className="flex flex-col gap-2.5 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectMasjid(m)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <span className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                                {m.name}
                              </span>
                              {m.isVerified && (
                                <span className="shrink-0 rounded-full bg-[#86EFAC] px-2 py-0.5 text-[10px] font-bold text-[#063B2C]">
                                  Verified
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#55635C] dark:text-slate-300">
                              <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-emerald-300">
                                {mPrayerLabel} Jamaat: {formatTime12h(m.selectedTiming.jamaat!)}
                              </span>
                              <span aria-hidden="true">&bull;</span>
                              <span className="font-mono-tabular font-semibold">
                                {formatDistanceKm(m.distanceKm)}
                              </span>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectMasjid(m)}
                              className="min-h-[38px] rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-white dark:bg-[#0C1F19] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer whitespace-nowrap"
                            >
                              {t.viewDetails}
                            </button>
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-semibold text-white hover:bg-[#042C21] whitespace-nowrap"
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

            {/* OPTIONAL PRAYER & IFTAR ALERTS CARD (User chooses On or Off on Home) */}
            <section className="flex flex-col gap-3 rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    alertsEnabled
                      ? 'bg-[#063B2C] text-[#F3C46B]'
                      : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#55635C] dark:text-slate-400'
                  }`}
                >
                  {alertsEnabled ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
                </span>
                <div className="min-w-0">
                  <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                    Prayer &amp; Iftar Alerts <span className="font-sans text-[11px] font-medium text-[#55635C] dark:text-slate-400">(Optional)</span>
                  </p>
                  <p className="text-xs text-[#55635C] dark:text-slate-400">
                    {alertsEnabled
                      ? 'Reminders are active for Jamaat and Iftar timings.'
                      : 'Turn on only if you want prayer and Iftar notifications.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenIftarAlarms}
                  className="min-h-[40px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                >
                  Customize
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={alertsEnabled}
                  onClick={onToggleAlerts}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                    alertsEnabled
                      ? 'bg-[#063B2C] text-white hover:bg-[#042C21]'
                      : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5]'
                  }`}
                >
                  <span>{alertsEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* 4. STREAMLINED CALM QUICK ACTIONS (6 balanced items) */}
        <section aria-label={t.quickActions}>
          <h2 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
            {t.quickActions}
          </h2>
          <div className="mt-2.5 grid grid-cols-3 gap-3 lg:grid-cols-6">
            {[
              {
                label: t.liveMap,
                icon: Map,
                onClick: () => onNavigateTab('map'),
                highlight: true,
              },
              {
                label: 'Qibla Finder',
                sublabel: `${homeQibla.bearingRounded}° ${homeQibla.cardinal}`,
                icon: Compass,
                onClick: onOpenQibla,
              },
              {
                label: 'Alarms & Iftar',
                icon: AlarmClock,
                onClick: onOpenIftarAlarms,
              },
              {
                label: t.prayerTimetable,
                icon: Calendar,
                onClick: onOpenTimetable,
              },
              {
                label: t.highwayMode,
                icon: Route,
                onClick: () => onLaunchMode('highway', true),
              },
              isGuest
                ? {
                    label: t.favourites,
                    icon: Heart,
                    onClick: () => onNavigateTab('favourites'),
                  }
                : {
                    label: 'Register Masjid',
                    icon: Building2,
                    onClick: onOpenRegisterMasjid,
                  },
            ].map((action) => {
              const Icon = action.icon;
              const sublabel = 'sublabel' in action ? action.sublabel : undefined;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center transition-colors cursor-pointer ${
                    action.highlight
                      ? 'border-[#063B2C] bg-[#063B2C] text-white hover:bg-[#042C21]'
                      : 'border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 text-[#141A17] dark:text-slate-100 hover:bg-[#F6F2E9] dark:hover:bg-[#132922]'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      action.highlight ? 'text-[#F3C46B]' : 'text-[#063B2C] dark:text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold leading-tight">{action.label}</span>
                  {sublabel && (
                    <span className="font-mono-tabular text-[10px] font-bold text-[#063B2C] dark:text-emerald-300 leading-none">
                      {sublabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. SAVED MASJIDS QUICK STRIP */}
        {savedMasjids.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                <Heart className="h-4 w-4 text-[#063B2C] fill-[#063B2C] dark:text-emerald-400 dark:fill-emerald-400" />
                <span>Saved Masjids ({savedMasjids.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('favourites')}
                className="text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {savedMasjids.slice(0, 6).map((m) => {
                const mPrayerLabel = formatPrayerDisplay(m.displayPrayer);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMasjid(m)}
                    className="flex min-w-[225px] shrink-0 flex-col rounded-[18px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-3.5 text-left hover:border-[#063B2C] cursor-pointer"
                  >
                    <p className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                      {m.name}
                    </p>
                    <p className="truncate text-[11px] text-[#55635C] dark:text-slate-400">{m.area}</p>
                    {m.selectedTiming.jamaat && (
                      <p className="mt-2 font-mono-tabular text-xs font-bold text-[#063B2C] dark:text-emerald-300">
                        {mPrayerLabel} Jamaat: {formatTime12h(m.selectedTiming.jamaat)}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 6. NEARBY MASJIDS SECTION */}
        <section id="nearby-masjids-list" className="space-y-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display-serif text-xl font-bold tracking-tight text-[#141A17] dark:text-white">
                {t.nearbyMasjids} &mdash; {userLocation.locality}
              </h2>
              <p className="text-xs text-[#55635C] dark:text-slate-400">
                {loadingArea
                  ? 'Scanning area for nearby Masjids...'
                  : `Showing ${displayedMasjids.length} Masjids within ${radiusKm} km (${areaMeta.databaseCount} verified · ${areaMeta.liveOsmCount} OpenStreetMap)`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] p-0.5 text-xs">
                {[1, 2, 5, 10].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeRadius(km)}
                    className={`min-h-[34px] rounded-lg px-2.5 font-semibold transition-colors cursor-pointer ${
                      radiusKm === km
                        ? 'bg-[#063B2C] text-white'
                        : 'text-[#55635C] dark:text-slate-300'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] p-0.5 text-xs">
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
                    className={`min-h-[34px] rounded-lg px-2.5 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      listFilter === tab.id
                        ? 'bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-white shadow-xs'
                        : 'text-[#55635C] dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {displayedMasjids.length === 0 ? (
            <div className="rounded-[24px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-8 text-center">
              <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                No Masjids matched within {radiusKm} km.
              </p>
              <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400">
                Expand the search radius to 10 km or switch to Highway Mode.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeRadius(10)}
                  className="min-h-[42px] rounded-xl bg-[#063B2C] px-4 text-xs font-semibold text-white hover:bg-[#042C21] cursor-pointer"
                >
                  Expand to 10 km
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchMode('highway', false)}
                  className="min-h-[42px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 px-4 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 cursor-pointer"
                >
                  Open Highway Mode
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {displayedMasjids.map((m) => {
                const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
                const mPrayerLabel = formatPrayerDisplay(m.displayPrayer);
                return (
                  <article
                    key={m.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 shadow-xs transition-shadow hover:shadow-md"
                  >
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white leading-snug">
                            {m.name}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-[#55635C] dark:text-slate-400">
                            {m.area} &bull;{' '}
                            <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                              {formatDistanceKm(m.distanceKm)}
                            </span>
                          </p>
                        </div>
                        {m.isVerified ? (
                          <span className="shrink-0 rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                            Verified
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2 py-0.5 text-[10px] font-semibold text-[#55635C] dark:text-slate-400">
                            OSM
                          </span>
                        )}
                      </div>

                      <p className="mt-1.5 flex items-center gap-2 text-xs text-[#55635C] dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Footprints className="h-3.5 w-3.5 text-[#063B2C] dark:text-emerald-400" aria-hidden="true" />
                          <span className="font-mono-tabular">{m.walkEtaMin} min</span> {t.walking}
                        </span>
                        <span aria-hidden="true">&bull;</span>
                        <span className="font-mono-tabular">
                          {m.driveEtaMin} min {t.driving}
                        </span>
                      </p>

                      {/* Separate Azaan & Jamaat Timings — ONLY shown if actual Masjid timings exist */}
                      {(m.selectedTiming.azaan || m.selectedTiming.jamaat) && (
                        <>
                          <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3">
                            <div>
                              <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                                {mPrayerLabel} {t.azaan}
                              </p>
                              <p className="font-mono-tabular text-sm font-semibold text-[#141A17] dark:text-white">
                                {m.selectedTiming.azaan ? formatTime12h(m.selectedTiming.azaan) : '—'}
                              </p>
                            </div>
                            <div className="border-l border-[#E6DEC8] dark:border-emerald-900/70 pl-2.5">
                              <p className="text-[11px] font-semibold text-[#063B2C] dark:text-emerald-400">
                                {mPrayerLabel} {t.jamaat}
                              </p>
                              <p className="font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-emerald-300">
                                {m.selectedTiming.jamaat ? formatTime12h(m.selectedTiming.jamaat) : '—'}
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
                            ) : m.jamaatStatus.code === 'starting_soon' ||
                              m.jamaatStatus.code === 'upcoming' ? (
                              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{m.jamaatStatus.label}</span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-[#E6EBE8] dark:border-emerald-900/50 px-4 py-3">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-semibold text-white hover:bg-[#042C21] transition-colors whitespace-nowrap"
                      >
                        <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.navigate}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onSelectMasjid(m)}
                        className="min-h-[42px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-3 text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        View Masjid
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

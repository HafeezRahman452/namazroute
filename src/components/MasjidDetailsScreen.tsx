import React, { useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Bookmark,
  FileText,
  Flag,
  MapPin,
  Megaphone,
  Navigation,
  Phone,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react';
import { EnrichedMasjid, PrayerName, UserLocationState } from '../types/masjid';
import { formatDistanceKm, haversineDistanceKm } from '../utils/geo';
import { formatTime12h, PRAYERS } from '../utils/time';

interface MasjidDetailsScreenProps {
  masjid: EnrichedMasjid | null;
  activePrayer: PrayerName;
  userLocation: UserLocationState;
  isFavourite: boolean;
  canManageThisMasjid?: boolean;
  onClose: () => void;
  onToggleFavourite: (masjid: EnrichedMasjid) => void;
  onOpenReportModal: (masjid: EnrichedMasjid) => void;
  onOpenAlarms?: () => void;
  onOpenMasjidDashboard?: (masjidId: number) => void;
}

export const MasjidDetailsScreen: React.FC<MasjidDetailsScreenProps> = ({
  masjid,
  activePrayer,
  userLocation,
  isFavourite,
  canManageThisMasjid = false,
  onClose,
  onToggleFavourite,
  onOpenReportModal,
  onOpenAlarms,
  onOpenMasjidDashboard,
}) => {
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  if (!masjid) return null;

  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${masjid.lat},${masjid.lng}&travelmode=driving`;

  const handleShare = async () => {
    const timingStr = masjid.selectedTiming.jamaat
      ? `${activePrayer === 'Asr' ? 'Asar' : activePrayer} Jamaat at ${formatTime12h(
          masjid.selectedTiming.jamaat
        )}`
      : 'Check latest timings on Smart Masjid Finder';
    const text = `${masjid.name} (${masjid.area}) — ${timingStr}. Directions: ${googleMapsUrl}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: masjid.name, text, url: googleMapsUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareFeedback('Copied Masjid link & timings');
        window.setTimeout(() => setShareFeedback(null), 2200);
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const jumuahAzaan = masjid.jumuahDetails?.khutbahTime || masjid.jumuahKhutbah || null;
  const jumuahJamaat = masjid.jumuahDetails?.firstJamaat || masjid.jumuahJamaat || null;

  const taraweehPct = masjid.taraweeh
    ? Math.min(
        100,
        Math.round(
          (masjid.taraweeh.completedParas / Math.max(1, masjid.taraweeh.totalParas)) * 100
        )
      )
    : 0;

  return (
    <div
      className="fixed inset-0 z-[950] flex items-end sm:items-center justify-center bg-[#061812]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-details-heading"
      onClick={onClose}
    >
      <div
        className="safe-bottom screen-pattern-arches flex max-h-[95dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Top Header (Exact Screenshot 1 layout) */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/95 dark:bg-[#081712]/95 px-4 py-3.5 backdrop-blur-md">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-white hover:bg-[#ECE5D5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>

          <div className="min-w-0 flex-1">
            <h2
              id="masjid-details-heading"
              className="truncate font-display-serif text-lg font-bold leading-tight text-[#141A17] dark:text-white"
            >
              {masjid.name}
            </h2>
            <p className="mt-0.5 truncate text-xs text-[#55635C] dark:text-slate-400">
              {masjid.area}, {masjid.city} &bull;{' '}
              <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                {formatDistanceKm(masjid.distanceKm)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canManageThisMasjid && masjid.dbId && onOpenMasjidDashboard && (
              <button
                type="button"
                onClick={() => onOpenMasjidDashboard(masjid.dbId!)}
                aria-label="Manage this Masjid"
                title="Manage This Masjid"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#063B2C] px-3 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Manage</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleShare}
              aria-label="Share masjid"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onToggleFavourite(masjid)}
              aria-label={isFavourite ? 'Remove bookmark' : 'Bookmark masjid'}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
                isFavourite
                  ? 'bg-[#063B2C] text-white'
                  : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5]'
              }`}
            >
              <Bookmark className={`h-4.5 w-4.5 ${isFavourite ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {shareFeedback && (
            <p className="rounded-xl bg-[#F6F2E9] px-3 py-2 text-center text-xs font-semibold text-[#063B2C]">
              {shareFeedback}
            </p>
          )}

          {/* Top 2-Button Action Row (Navigate + Set Reminder) */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#063B2C] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#042C21] transition-colors"
            >
              <Navigation className="h-4 w-4" />
              <span>Navigate</span>
            </a>

            <button
              type="button"
              onClick={() => {
                if (onOpenAlarms) {
                  onOpenAlarms();
                } else {
                  onToggleFavourite(masjid);
                }
              }}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white/95 dark:bg-[#0C1F19] px-4 text-sm font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] transition-colors cursor-pointer"
            >
              <AlarmClock className="h-4 w-4" />
              <span>Set Reminder</span>
            </button>
          </div>

          {/* Card 1: Today's Prayer Timings (with active highlight + Jumu'ah row) */}
          <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                Today&apos;s Prayer Timings
              </h3>
              {masjid.isVerified ? (
                <span className="rounded-full bg-[#86EFAC] px-3 py-0.5 text-[11px] font-bold text-[#063B2C]">
                  Verified
                </span>
              ) : (
                <span className="rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-3 py-0.5 text-[11px] font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                  OSM Mapped
                </span>
              )}
            </div>

            <div className="mt-3">
              {/* Table Header */}
              <div className="grid grid-cols-12 border-b border-[#DCE4DF] dark:border-emerald-900/60 pb-2 text-[11px] font-semibold text-[#55635C] dark:text-slate-400">
                <span className="col-span-4">Prayer</span>
                <span className="col-span-4 text-center">Azaan</span>
                <span className="col-span-4 text-right text-[#063B2C] dark:text-emerald-400">
                  Jamaat
                </span>
              </div>

              {/* 5 Daily Prayers */}
              <div className="mt-1.5 space-y-1">
                {PRAYERS.map((p) => {
                  const slot = masjid.timings[p];
                  const isActive = p === activePrayer;
                  return (
                    <div
                      key={p}
                      className={`grid grid-cols-12 items-center rounded-xl px-2.5 py-2.5 text-sm ${
                        isActive
                          ? 'bg-[#F6F2E9] dark:bg-[#163128] font-bold'
                          : 'bg-transparent'
                      }`}
                    >
                      <span
                        className={`col-span-4 font-display-serif font-bold ${
                          isActive
                            ? 'text-[#063B2C] dark:text-emerald-300'
                            : 'text-[#141A17] dark:text-white'
                        }`}
                      >
                        {p === 'Asr' ? 'Asar' : p}
                      </span>
                      <span className="col-span-4 text-center font-mono-tabular text-[13px] font-medium text-[#141A17] dark:text-slate-200">
                        {slot?.azaan ? formatTime12h(slot.azaan) : '—'}
                      </span>
                      <span className="col-span-4 text-right font-mono-tabular text-[13px] font-bold text-[#063B2C] dark:text-emerald-300">
                        {slot?.jamaat ? formatTime12h(slot.jamaat) : '—'}
                      </span>
                    </div>
                  );
                })}

                {/* Jumu'ah Row inside the same table (gold/ochre highlight like Screenshot 1) */}
                {(jumuahAzaan || jumuahJamaat) && (
                  <div className="mt-1 border-t border-[#DCE4DF] dark:border-emerald-900/60 pt-2">
                    <div className="grid grid-cols-12 items-center px-2.5 py-1.5 text-sm">
                      <span className="col-span-4 font-display-serif font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                        Jumu&apos;ah
                      </span>
                      <span className="col-span-4 text-center font-mono-tabular text-[13px] font-medium text-[#141A17] dark:text-slate-200">
                        {jumuahAzaan ? formatTime12h(jumuahAzaan) : '—'}
                      </span>
                      <span className="col-span-4 text-right font-mono-tabular text-[13px] font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                        {jumuahJamaat ? formatTime12h(jumuahJamaat) : '—'}
                      </span>
                    </div>
                    {(masjid.jumuahDetails?.secondJamaat ||
                      masjid.jumuahDetails?.additionalJamaat) && (
                      <p className="px-2.5 pb-1 text-right text-[11px] font-medium text-[#55635C] dark:text-slate-400">
                        {masjid.jumuahDetails?.secondJamaat &&
                          `2nd Jamaat: ${formatTime12h(masjid.jumuahDetails.secondJamaat)}`}
                        {masjid.jumuahDetails?.additionalJamaat &&
                          ` • 3rd: ${formatTime12h(masjid.jumuahDetails.additionalJamaat)}`}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Card 2: Taraweeh Progress */}
          {masjid.taraweeh && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                  Taraweeh Progress
                </h3>
                <span className="font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-emerald-300">
                  {formatTime12h(masjid.taraweeh.taraweehTime)}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#55635C] dark:text-slate-300">
                Today&apos;s Para:{' '}
                <strong className="font-mono-tabular text-[#141A17] dark:text-white">
                  {masjid.taraweeh.todayPara}
                </strong>{' '}
                &bull; Completed:{' '}
                <strong className="font-mono-tabular text-[#141A17] dark:text-white">
                  {masjid.taraweeh.completedParas} Paras
                </strong>{' '}
                &bull; Remaining:{' '}
                <strong className="font-mono-tabular text-[#141A17] dark:text-white">
                  {masjid.taraweeh.remainingParas} Paras
                </strong>
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F6F2E9] dark:bg-emerald-950">
                <div
                  className="h-full rounded-full bg-[#063B2C] dark:bg-emerald-500 transition-all"
                  style={{ width: `${taraweehPct}%` }}
                />
              </div>
              {(masjid.taraweeh.imamName || masjid.taraweeh.expectedCompletionDate) && (
                <p className="mt-2 text-[11px] text-[#55635C] dark:text-slate-400">
                  {masjid.taraweeh.imamName && `Imam: ${masjid.taraweeh.imamName}`}
                  {masjid.taraweeh.imamName && masjid.taraweeh.expectedCompletionDate ? ' • ' : ''}
                  {masjid.taraweeh.expectedCompletionDate &&
                    `Khatam: ${masjid.taraweeh.expectedCompletionDate}`}
                </p>
              )}
            </section>
          )}

          {/* Card 3: Daily Madarsa */}
          {masjid.madarsa && masjid.madarsa.isActive && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                  {masjid.madarsa.madarsaName || 'Daily Madarsa'}
                </h3>
                <span className="font-mono-tabular text-xs font-bold text-[#063B2C] dark:text-emerald-300">
                  {formatTime12h(masjid.madarsa.startTime)} –{' '}
                  {formatTime12h(masjid.madarsa.endTime)}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#55635C] dark:text-slate-300">
                {masjid.madarsa.operatingDays.length > 0 &&
                  `${masjid.madarsa.operatingDays.join(', ')}`}
                {masjid.madarsa.operatingDays.length > 0 &&
                masjid.madarsa.subjects.length > 0
                  ? ' • '
                  : ''}
                {masjid.madarsa.subjects.join(', ')}
              </p>
              {masjid.madarsa.teacherName && (
                <p className="mt-1 text-[11px] text-[#55635C] dark:text-slate-400">
                  Teacher: {masjid.madarsa.teacherName}
                  {masjid.madarsa.contactNumber ? ` • ${masjid.madarsa.contactNumber}` : ''}
                </p>
              )}
            </section>
          )}

          {/* Card 4: Upcoming Event (Warm cream inner card like Screenshot 1) */}
          {masjid.events && masjid.events.length > 0 && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px] space-y-2.5">
              <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                {masjid.events.length === 1 ? 'Upcoming Event' : 'Upcoming Events'}
              </h3>
              {masjid.events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 space-y-1"
                >
                  <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                    {ev.title}
                  </p>
                  <p className="text-[11px] font-bold text-[#063B2C] dark:text-emerald-300">
                    {ev.eventDate} &bull; {formatTime12h(ev.startTime)}
                    {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                  </p>
                  <p className="text-xs leading-relaxed text-[#55635C] dark:text-slate-300">
                    {ev.description}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Card 5: Eid Prayer Venues */}
          {masjid.eidVenues && masjid.eidVenues.length > 0 && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs space-y-2.5">
              <h3 className="flex items-center gap-1.5 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                <Sparkles className="h-4 w-4 text-[#9A6B16]" />
                <span>Eid Prayer Venues</span>
              </h3>
              {masjid.eidVenues.map((v) => {
                const distKm = haversineDistanceKm(userLocation.lat, userLocation.lng, v.lat, v.lng);
                const venueMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${v.lat},${v.lng}&travelmode=driving`;
                return (
                  <div
                    key={v.id}
                    className="flex flex-col gap-2.5 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-xs space-y-0.5">
                      <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                        {v.eidType} &bull; {v.venueName}
                      </p>
                      <p className="font-semibold text-[#063B2C] dark:text-emerald-300">
                        {v.eidDate} &bull; {formatTime12h(v.prayerTime)} &bull;{' '}
                        {formatDistanceKm(distKm)}
                      </p>
                      <p className="text-[#55635C] dark:text-slate-400">{v.venueAddress}</p>
                    </div>
                    <a
                      href={venueMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#042C21]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Navigate</span>
                    </a>
                  </div>
                );
              })}
            </section>
          )}

          {/* Card 6: Facilities Available */}
          {masjid.facilities.length > 0 && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs backdrop-blur-[2px]">
              <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                Facilities Available
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {masjid.facilities.map((f) => (
                  <span
                    key={f}
                    className="rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1.5 text-xs font-semibold text-[#141A17] dark:text-slate-200"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Janaza Announcements */}
          {masjid.janazas && masjid.janazas.length > 0 && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs space-y-2">
              <h3 className="flex items-center gap-1.5 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                <FileText className="h-4 w-4 text-[#063B2C]" />
                <span>Janaza Information</span>
              </h3>
              {masjid.janazas.map((j) => (
                <div
                  key={j.id}
                  className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5 text-xs space-y-1"
                >
                  <p className="font-bold text-[#141A17] dark:text-white">
                    {j.janazaDate} at {formatTime12h(j.janazaTime)} &bull; {j.location}
                  </p>
                  <p className="text-[#55635C] dark:text-slate-300">{j.details}</p>
                </div>
              ))}
            </section>
          )}

          {/* Notices & Announcements */}
          {((masjid.notices && masjid.notices.length > 0) ||
            (masjid.announcements && masjid.announcements.length > 0)) && (
            <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs space-y-2">
              <h3 className="flex items-center gap-1.5 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                <Megaphone className="h-4 w-4 text-[#063B2C]" />
                <span>Masjid Notices</span>
              </h3>
              {(masjid.notices ?? []).map((n) => (
                <div
                  key={`notice-${n.id}`}
                  className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#9A6B16] dark:text-[#F3C46B]">
                    {n.category}
                  </p>
                  <p className="text-xs font-bold text-[#141A17] dark:text-white">{n.title}</p>
                  <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-300">{n.body}</p>
                </div>
              ))}
              {(masjid.announcements ?? []).map((a) => (
                <div
                  key={`ann-${a.id}`}
                  className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3.5"
                >
                  <p className="text-xs font-bold text-[#141A17] dark:text-white">{a.title}</p>
                  <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-300">{a.body}</p>
                </div>
              ))}
            </section>
          )}

          {/* Address & Contact Card */}
          <section className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="flex items-start gap-2 text-[#55635C] dark:text-slate-300">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
              <span>
                {masjid.address || `${masjid.area}, ${masjid.city}`}
                {masjid.pincode ? ` — ${masjid.pincode}` : ''}
              </span>
            </p>
            {masjid.contactPhone && (
              <a
                href={`tel:${masjid.contactPhone}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1.5 font-mono-tabular font-bold text-[#063B2C] dark:text-emerald-300"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>{masjid.contactPhone}</span>
              </a>
            )}
          </section>

          {/* Bottom Centered Report Link (Exact Screenshot 1 style) */}
          <div className="pt-2 pb-3 text-center">
            <button
              type="button"
              onClick={() => onOpenReportModal(masjid)}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#B91C1C] dark:text-rose-400 underline underline-offset-4 hover:text-[#991B1B] cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Report Incorrect Timing or Info</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

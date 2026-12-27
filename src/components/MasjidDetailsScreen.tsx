import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarDays,
  Car,
  FileText,
  Flag,
  Footprints,
  Heart,
  MapPin,
  Megaphone,
  Moon,
  Navigation,
  Phone,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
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
  onOpenMasjidDashboard,
}) => {
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  if (!masjid) return null;

  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${masjid.lat},${masjid.lng}&travelmode=driving`;

  const handleShare = async () => {
    const timingStr = masjid.selectedTiming.jamaat
      ? `${activePrayer} Jamaat at ${formatTime12h(masjid.selectedTiming.jamaat)}`
      : 'Check latest timings on Smart Masjid Finder';
    const text = `${masjid.name} (${masjid.area}) — ${timingStr}. Directions: ${googleMapsUrl}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: masjid.name, text, url: googleMapsUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareFeedback('Copied to clipboard');
        window.setTimeout(() => setShareFeedback(null), 2200);
      }
    } catch {
      // User cancelled share sheet
    }
  };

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
      className="fixed inset-0 z-[950] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-details-heading"
      onClick={onClose}
    >
      <div
        className="safe-bottom flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Top Nav */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            {canManageThisMasjid && masjid.dbId && onOpenMasjidDashboard && (
              <button
                type="button"
                onClick={() => onOpenMasjidDashboard(masjid.dbId!)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Manage This Masjid</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleFavourite(masjid)}
              aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                isFavourite
                  ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900 dark:bg-rose-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Heart className={`h-4.5 w-4.5 ${isFavourite ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Share masjid"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Share2 className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Photograph */}
          <div className="relative overflow-hidden rounded-2xl bg-emerald-950">
            <img
              src={masjid.imageUrl || '/src/assets/images/masjid_city_courtyard_1798291521851.jpg'}
              alt={masjid.name}
              referrerPolicy="no-referrer"
              className="h-44 w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-4 text-white">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {masjid.isVerified ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span className="text-emerald-200">Verified Mosque Schedule</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-4 w-4 text-amber-300" />
                    <span className="text-amber-200">Unverified · Mapped via OpenStreetMap</span>
                  </>
                )}
              </div>
              <h2
                id="masjid-details-heading"
                className="mt-1 text-xl font-bold tracking-tight text-white"
              >
                {masjid.name}
              </h2>
            </div>
          </div>

          {shareFeedback && (
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {shareFeedback}
            </p>
          )}

          {/* Address, Coordinates, Distance, ETAs & Facilities */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-4">
            <p className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                {masjid.address || `${masjid.area}, ${masjid.city}`}
                {masjid.pincode ? ` — ${masjid.pincode}` : ''}
              </span>
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {formatDistanceKm(masjid.distanceKm)}
                {masjid.isRoadDistance ? ' (road)' : ''}
              </span>
              <span className="inline-flex items-center gap-1 font-medium">
                <Car className="h-3.5 w-3.5 text-emerald-600" />
                <span className="font-mono-tabular">{masjid.driveEtaMin} min</span> drive
              </span>
              <span className="inline-flex items-center gap-1 font-medium">
                <Footprints className="h-3.5 w-3.5 text-slate-500" />
                <span className="font-mono-tabular">{masjid.walkEtaMin} min</span> walk
              </span>
              {masjid.contactPhone && (
                <a
                  href={`tel:${masjid.contactPhone}`}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span className="font-mono-tabular">{masjid.contactPhone}</span>
                </a>
              )}
            </div>

            {masjid.facilities.length > 0 && (
              <div className="pt-1.5 flex flex-wrap gap-1.5">
                {masjid.facilities.map((f) => (
                  <span
                    key={f}
                    className="rounded-lg border border-emerald-200/70 dark:border-emerald-900 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {f}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Complete 5-Prayer Timetable Table (Separate Azaan & Jamaat) */}
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Today&apos;s Mosque Prayer Timetable
              </h3>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {masjid.jamaatStatus.label}
              </span>
            </div>

            <div className="mt-2.5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Prayer</th>
                    <th className="px-4 py-2.5">Azaan</th>
                    <th className="px-4 py-2.5 text-right">Jamaat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {PRAYERS.map((p) => {
                    const slot = masjid.timings[p];
                    const isActive = p === activePrayer;
                    return (
                      <tr
                        key={p}
                        className={
                          isActive
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/35 font-semibold'
                            : 'bg-white dark:bg-slate-900'
                        }
                      >
                        <td className="px-4 py-3 text-slate-900 dark:text-white">
                          {p === 'Asr' ? 'Asar' : p}
                          {isActive && (
                            <span className="ml-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              · Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono-tabular text-slate-700 dark:text-slate-300">
                          {slot?.azaan ? formatTime12h(slot.azaan) : 'Timing Not Available'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {slot?.jamaat ? formatTime12h(slot.jamaat) : 'Timing Not Available'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Friday Jumu'ah (Multi-Jamaat) & Ramadan Schedules */}
          {(masjid.jumuahDetails || masjid.jumuahJamaat || masjid.ramadanSehri) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(masjid.jumuahDetails || masjid.jumuahJamaat) && (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                    Friday Jumu&apos;ah Timings
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Khutbah:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {masjid.jumuahDetails?.khutbahTime || masjid.jumuahKhutbah
                        ? formatTime12h(masjid.jumuahDetails?.khutbahTime || masjid.jumuahKhutbah!)
                        : '—'}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    1st Jamaat:{' '}
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {formatTime12h(masjid.jumuahDetails?.firstJamaat || masjid.jumuahJamaat!)}
                    </span>
                    {masjid.jumuahDetails?.secondJamaat && (
                      <>
                        {' '}
                        · 2nd:{' '}
                        <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {formatTime12h(masjid.jumuahDetails.secondJamaat)}
                        </span>
                      </>
                    )}
                    {masjid.jumuahDetails?.additionalJamaat && (
                      <>
                        {' '}
                        · 3rd:{' '}
                        <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {formatTime12h(masjid.jumuahDetails.additionalJamaat)}
                        </span>
                      </>
                    )}
                  </p>
                  {masjid.jumuahDetails?.remarks && (
                    <p className="text-[11px] text-slate-500">{masjid.jumuahDetails.remarks}</p>
                  )}
                </div>
              )}

              {masjid.ramadanSehri && (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Masjid Ramadan Schedule
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Sehri Ends:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {formatTime12h(masjid.ramadanSehri)}
                    </span>{' '}
                    · Iftar:{' '}
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {masjid.ramadanIftar ? formatTime12h(masjid.ramadanIftar) : '—'}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TARAWEEH SCHEDULE & DAILY PARA PROGRESS */}
          {masjid.taraweeh && (
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  <Moon className="h-4 w-4 text-emerald-600" />
                  <span>Taraweeh &amp; Daily Para Progress</span>
                </h3>
                <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {formatTime12h(masjid.taraweeh.taraweehTime)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2 border border-emerald-100 dark:border-slate-800">
                  <p className="text-[10px] text-slate-500">Today&apos;s Para</p>
                  <p className="font-mono-tabular text-base font-bold text-emerald-700 dark:text-emerald-400">
                    Para {masjid.taraweeh.todayPara}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2 border border-emerald-100 dark:border-slate-800">
                  <p className="text-[10px] text-slate-500">Completed</p>
                  <p className="font-mono-tabular text-base font-bold text-slate-900 dark:text-white">
                    {masjid.taraweeh.completedParas}/{masjid.taraweeh.totalParas}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2 border border-emerald-100 dark:border-slate-800">
                  <p className="text-[10px] text-slate-500">Remaining</p>
                  <p className="font-mono-tabular text-base font-bold text-slate-900 dark:text-white">
                    {masjid.taraweeh.remainingParas}
                  </p>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${taraweehPct}%` }}
                />
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                {masjid.taraweeh.imamName && <span>Imam: {masjid.taraweeh.imamName}</span>}
                {masjid.taraweeh.expectedCompletionDate && (
                  <span>Expected Khatam: {masjid.taraweeh.expectedCompletionDate}</span>
                )}
              </div>
              {masjid.taraweeh.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300">{masjid.taraweeh.notes}</p>
              )}
            </div>
          )}

          {/* EID PRAYER VENUES */}
          {masjid.eidVenues && masjid.eidVenues.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <span>Eid Prayer Venues</span>
              </h3>
              {masjid.eidVenues.map((v) => {
                const distKm = haversineDistanceKm(userLocation.lat, userLocation.lng, v.lat, v.lng);
                const venueMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${v.lat},${v.lng}&travelmode=driving`;
                return (
                  <div
                    key={v.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-xs space-y-0.5">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {v.eidType} · {v.venueName}{' '}
                        <span className="font-normal text-slate-500">({v.venueType})</span>
                      </p>
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {v.eidDate} · Prayer at {formatTime12h(v.prayerTime)} ·{' '}
                        {formatDistanceKm(distKm)}
                      </p>
                      <p className="text-slate-500">{v.venueAddress}</p>
                      {v.instructions && (
                        <p className="text-slate-600 dark:text-slate-300">{v.instructions}</p>
                      )}
                    </div>
                    <a
                      href={venueMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Navigate</span>
                    </a>
                  </div>
                );
              })}
            </div>
          )}

          {/* DAILY MADARSA SCHEDULE */}
          {masjid.madarsa && masjid.madarsa.isActive && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-1.5 text-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-emerald-600" />
                <span>{masjid.madarsa.madarsaName || 'Daily Madarsa'}</span>
              </h3>
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                Timings: {formatTime12h(masjid.madarsa.startTime)} –{' '}
                {formatTime12h(masjid.madarsa.endTime)}
              </p>
              {masjid.madarsa.operatingDays.length > 0 && (
                <p className="text-slate-600 dark:text-slate-300">
                  Days: {masjid.madarsa.operatingDays.join(', ')}
                </p>
              )}
              {masjid.madarsa.subjects.length > 0 && (
                <p className="text-slate-600 dark:text-slate-300">
                  Subjects: {masjid.madarsa.subjects.join(' · ')}
                </p>
              )}
              {masjid.madarsa.teacherName && (
                <p className="text-slate-600 dark:text-slate-300">
                  Teacher: {masjid.madarsa.teacherName}
                  {masjid.madarsa.contactNumber ? ` · ${masjid.madarsa.contactNumber}` : ''}
                </p>
              )}
              {masjid.madarsa.notes && <p className="text-slate-500">{masjid.madarsa.notes}</p>}
            </div>
          )}

          {/* UPCOMING MASJID EVENTS (TEXT-ONLY, NON-EXPIRED) */}
          {masjid.events && masjid.events.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <CalendarDays className="h-4 w-4 text-emerald-600" />
                <span>Upcoming Masjid Events</span>
              </h3>
              {masjid.events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/25 p-3.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</p>
                    <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {ev.eventDate}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    {formatTime12h(ev.startTime)}
                    {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">{ev.description}</p>
                  {ev.additionalInfo && (
                    <p className="text-slate-500">Additional info: {ev.additionalInfo}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* JANAZA ANNOUNCEMENTS (ACTIVE ONLY) */}
          {masjid.janazas && masjid.janazas.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <span>Janaza Information</span>
              </h3>
              {masjid.janazas.map((j) => (
                <div
                  key={j.id}
                  className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs space-y-1"
                >
                  <p className="font-bold text-slate-900 dark:text-white">
                    {j.janazaDate} at {formatTime12h(j.janazaTime)} · {j.location}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">{j.details}</p>
                </div>
              ))}
            </div>
          )}

          {/* MASJID NOTICES (TEXT-ONLY) & SPECIAL ANNOUNCEMENTS */}
          {((masjid.notices && masjid.notices.length > 0) ||
            (masjid.announcements && masjid.announcements.length > 0)) && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <Megaphone className="h-4 w-4 text-emerald-600" />
                <span>Masjid Notices &amp; Announcements</span>
              </h3>
              {(masjid.notices ?? []).map((n) => (
                <div
                  key={`notice-${n.id}`}
                  className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    {n.category}
                  </p>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                </div>
              ))}
              {(masjid.announcements ?? []).map((a) => (
                <div
                  key={`ann-${a.id}`}
                  className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
                    {a.eventDate && (
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {a.eventDate}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Action Bar: Navigate, Call/Favourite, Report Incorrect Info (Read-Only for General Users!) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="col-span-2 sm:col-span-1 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
          >
            <Navigation className="h-4 w-4" />
            <span>Navigate</span>
          </a>

          {masjid.contactPhone ? (
            <a
              href={`tel:${masjid.contactPhone}`}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Phone className="h-4 w-4 text-emerald-600" />
              <span>Call Masjid</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onToggleFavourite(masjid)}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Heart className={`h-4 w-4 ${isFavourite ? 'fill-rose-500 text-rose-500' : 'text-emerald-600'}`} />
              <span>{isFavourite ? 'Saved' : 'Favourite'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenReportModal(masjid)}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-semibold text-slate-800 dark:text-white hover:border-emerald-300 hover:text-emerald-700 cursor-pointer"
          >
            <Flag className="h-4 w-4 text-emerald-600" />
            <span>Report Info</span>
          </button>
        </div>
      </div>
    </div>
  );
};

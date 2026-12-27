import React, { useState } from 'react';
import { ArrowLeft, Calendar, MapPin, ShieldCheck } from 'lucide-react';
import { EnrichedMasjid, PrayerName, UserLocationState } from '../types/masjid';
import { CalculatedPrayerWindow, getFormattedDates } from '../utils/prayerEngine';
import { formatTime12h, PRAYERS } from '../utils/time';

interface PrayerTimetableScreenProps {
  isOpen: boolean;
  userLocation: UserLocationState;
  activePrayer: PrayerName;
  calculatedTimetable: CalculatedPrayerWindow[];
  masjids: EnrichedMasjid[];
  onClose: () => void;
}

export const PrayerTimetableScreen: React.FC<PrayerTimetableScreenProps> = ({
  isOpen,
  userLocation,
  activePrayer,
  calculatedTimetable,
  masjids,
  onClose,
}) => {
  const verifiedMasjids = masjids.filter((m) => m.isVerified);
  const [selectedMasjidId, setSelectedMasjidId] = useState<string>(
    verifiedMasjids[0]?.id ?? masjids[0]?.id ?? ''
  );

  if (!isOpen) return null;

  const { gregorian, hijri } = getFormattedDates();
  const chosenMasjid =
    masjids.find((m) => m.id === selectedMasjidId) ?? verifiedMasjids[0] ?? masjids[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-[940] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="timetable-modal-title"
      onClick={onClose}
    >
      <div
        className="safe-bottom flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
            <span>Back</span>
          </button>
          <h2 id="timetable-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
            Daily Prayer Timetable
          </h2>
          <span className="w-12" />
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Date, Hijri Date & Selected Location */}
          <div className="rounded-2xl bg-emerald-700 p-4 text-white islamic-pattern-bg">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
              <MapPin className="h-3.5 w-3.5" />
              <span>
                {userLocation.locality}, {userLocation.city}
              </span>
            </div>
            <p className="mt-1.5 text-lg font-bold">{gregorian}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-emerald-100">
              <Calendar className="h-3.5 w-3.5" />
              <span>Hijri: {hijri}</span>
            </p>
          </div>

          {/* Mosque Selector to Compare Calculated Start vs Actual Mosque Jamaat */}
          <div>
            <label
              htmlFor="timetable-masjid-select"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              Compare With Specific Mosque&apos;s Actual Azaan &amp; Jamaat Schedule
            </label>
            <select
              id="timetable-masjid-select"
              value={chosenMasjid?.id ?? ''}
              onChange={(e) => setSelectedMasjidId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm font-semibold text-slate-900 dark:text-white cursor-pointer"
            >
              {masjids.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.area}){m.isVerified ? ' — Verified' : ' — Unverified'}
                </option>
              ))}
            </select>
          </div>

          {/* Clear Comparison Table: Calculated Start/End vs Mosque Actual Azaan & Jamaat */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Prayer</th>
                  <th className="px-3.5 py-2.5">Calculated Start</th>
                  <th className="px-3.5 py-2.5">Mosque Azaan</th>
                  <th className="px-3.5 py-2.5 text-right">Mosque Jamaat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PRAYERS.map((p) => {
                  const calc = calculatedTimetable.find((c) => c.prayer === p);
                  const mosqueSlot = chosenMasjid?.timings[p];
                  const isAct = p === activePrayer;
                  return (
                    <tr
                      key={p}
                      className={
                        isAct
                          ? 'bg-emerald-50/75 dark:bg-emerald-950/35 font-semibold'
                          : 'bg-white dark:bg-slate-900'
                      }
                    >
                      <td className="px-3.5 py-3 text-slate-900 dark:text-white">
                        {p === 'Asr' ? 'Asar' : p}
                      </td>
                      <td className="px-3.5 py-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                        {calc ? formatTime12h(calc.startTime) : '—'}
                      </td>
                      <td className="px-3.5 py-3 font-mono-tabular text-slate-800 dark:text-slate-200">
                        {mosqueSlot?.azaan ? formatTime12h(mosqueSlot.azaan) : 'Not Available'}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                        {mosqueSlot?.jamaat ? formatTime12h(mosqueSlot.jamaat) : 'Not Available'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Calculated prayer start times indicate when the Islamic prayer window begins for your
              latitude. Mosque Azaan and Jamaat timings reflect each masjid&apos;s verified local
              schedule.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
};

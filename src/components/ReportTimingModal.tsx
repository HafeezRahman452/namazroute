import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { EnrichedMasjid, PrayerName } from '../types/masjid';
import { formatTime12h, PRAYERS, timeToMinutes } from '../utils/time';
import { authFetch } from '../lib/firebase';

interface ReportTimingModalProps {
  masjid: EnrichedMasjid | null;
  initialPrayer: PrayerName;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

export const ReportTimingModal: React.FC<ReportTimingModalProps> = ({
  masjid,
  initialPrayer,
  onClose,
  onSubmitted,
}) => {
  const [prayer, setPrayer] = useState<PrayerName>(initialPrayer);
  const [azaan, setAzaan] = useState('12:45');
  const [jamaat, setJamaat] = useState('13:00');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!masjid) return;
    setPrayer(initialPrayer);
    const slot = masjid.timings[initialPrayer];
    setAzaan(slot?.azaan ?? '12:45');
    setJamaat(slot?.jamaat ?? '13:00');
    setNotes('');
    setError(null);
  }, [masjid, initialPrayer]);

  if (!masjid) return null;

  const handlePrayerTab = (p: PrayerName) => {
    setPrayer(p);
    const slot = masjid.timings[p];
    setAzaan(slot?.azaan ?? '12:45');
    setJamaat(slot?.jamaat ?? '13:00');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!azaan || !jamaat) {
      setError('Please enter both Azaan and Jamaat times.');
      return;
    }
    if (timeToMinutes(jamaat) < timeToMinutes(azaan)) {
      setError('Jamaat time must be at or after Azaan time.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          masjidDbId: masjid.dbId,
          externalMasjidName: masjid.source === 'osm' ? masjid.name : '',
          externalLat: masjid.source === 'osm' ? masjid.lat : undefined,
          externalLng: masjid.source === 'osm' ? masjid.lng : undefined,
          prayerName: prayer,
          suggestedAzaan: azaan,
          suggestedJamaat: jamaat,
          notes,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errBody.error || 'Could not submit timing report.');
        return;
      }

      onSubmitted(
        `${prayer} timing report submitted for ${masjid.name}. Pending Masjid Admin verification.`
      );
      onClose();
    } catch {
      setError('Network error while submitting report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1150] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-timing-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="mb-2 inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Reviewed by Authorised Masjid Members
            </p>
            <h3 id="report-timing-title" className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
              Report Incorrect Info
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {masjid.name} · {masjid.area} — General users cannot directly edit timings; your report is sent for review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {PRAYERS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePrayerTab(p)}
                className={`min-h-[34px] rounded-lg text-xs font-semibold cursor-pointer ${
                  prayer === p
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {p === 'Asr' ? 'Asar' : p}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rep-azaan" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Azaan Time
              </label>
              <input
                id="rep-azaan"
                type="time"
                value={azaan}
                onChange={(e) => setAzaan(e.target.value)}
                required
                className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white"
              />
              <p className="mt-1 text-[11px] text-slate-500">{formatTime12h(azaan)}</p>
            </div>
            <div>
              <label htmlFor="rep-jamaat" className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Jamaat Time
              </label>
              <input
                id="rep-jamaat"
                type="time"
                value={jamaat}
                onChange={(e) => setJamaat(e.target.value)}
                required
                className="mt-1.5 h-11 w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/40 px-3 font-mono-tabular text-sm font-bold text-emerald-900 dark:text-emerald-300"
              />
              <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                {formatTime12h(jamaat)}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="rep-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes (Optional)
            </label>
            <input
              id="rep-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Updated on masjid notice board today"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
            />
          </div>

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>{submitting ? 'Submitting...' : 'Submit for Review'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { EnrichedMasjid, PrayerName } from '../types/masjid';
import { formatTime12h, PRAYERS, timeToMinutes } from '../utils/time';
import { authFetch } from '../lib/firebase';

interface ReportTimingModalProps {
  masjid: EnrichedMasjid | null;
  initialPrayer: PrayerName;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

type CorrectionCategory =
  | 'Incorrect Azaan / Jamaat Timing'
  | 'Wrong Masjid Location / Address'
  | 'Facilities / Madarsa Info'
  | 'Other Issue';

const CORRECTION_OPTIONS: CorrectionCategory[] = [
  'Incorrect Azaan / Jamaat Timing',
  'Wrong Masjid Location / Address',
  'Facilities / Madarsa Info',
  'Other Issue',
];

export const ReportTimingModal: React.FC<ReportTimingModalProps> = ({
  masjid,
  initialPrayer,
  onClose,
  onSubmitted,
}) => {
  const [category, setCategory] = useState<CorrectionCategory>('Incorrect Azaan / Jamaat Timing');
  const [prayer, setPrayer] = useState<PrayerName>(initialPrayer);
  const [azaan, setAzaan] = useState('12:45');
  const [jamaat, setJamaat] = useState('13:00');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!masjid) return;
    setCategory('Incorrect Azaan / Jamaat Timing');
    setPrayer(initialPrayer);
    const slot = masjid.timings[initialPrayer];
    setAzaan(slot?.azaan ?? '12:45');
    setJamaat(slot?.jamaat ?? '13:00');
    setNotes('');
    setError(null);
  }, [masjid, initialPrayer]);

  if (!masjid) return null;

  const isTimingCorrection = category === 'Incorrect Azaan / Jamaat Timing';

  const handlePrayerTab = (p: PrayerName) => {
    setPrayer(p);
    const slot = masjid.timings[p];
    setAzaan(slot?.azaan ?? '12:45');
    setJamaat(slot?.jamaat ?? '13:00');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTimingCorrection) {
      if (!azaan || !jamaat) {
        setError('Please enter both Azaan and Jamaat times.');
        return;
      }
      if (timeToMinutes(jamaat) < timeToMinutes(azaan)) {
        setError('Jamaat time must be at or after Azaan time.');
        return;
      }
    } else if (!notes.trim()) {
      setError('Please describe what needs correction in Details for Review.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const combinedNotes = isTimingCorrection
        ? notes.trim()
        : `[${category}] ${notes.trim()}`;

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
          notes: combinedNotes,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errBody.error || 'Could not submit report.');
        return;
      }

      onSubmitted(
        `Report submitted for ${masjid.name}. Pending authorised Masjid Admin review.`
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
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-[#061812]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-timing-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom screen-pattern-hexagons flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header (Exact Screenshot 13) */}
        <header className="flex items-center gap-3 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/92 dark:bg-[#081712]/95 px-4 py-3.5 backdrop-blur-md">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#141A17] dark:text-white hover:bg-[#F6F2E9] cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h3
              id="report-timing-title"
              className="truncate font-display-serif text-xl font-bold text-[#141A17] dark:text-white"
            >
              Report Incorrect Info
            </h3>
            <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
              {masjid.name}
            </p>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 shadow-xs space-y-4 backdrop-blur-[2px]"
          >
            {/* What needs correction? */}
            <div>
              <label
                htmlFor="rep-category"
                className="block text-xs font-bold text-[#141A17] dark:text-slate-200"
              >
                What needs correction?
              </label>
              <select
                id="rep-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CorrectionCategory)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
              >
                {CORRECTION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {isTimingCorrection && (
              <>
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-[#F6F2E9] dark:bg-[#132922] p-1">
                  {PRAYERS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePrayerTab(p)}
                      className={`min-h-[34px] rounded-lg text-xs font-bold cursor-pointer ${
                        prayer === p
                          ? 'bg-[#063B2C] text-white shadow-xs'
                          : 'text-[#55635C] dark:text-slate-300'
                      }`}
                    >
                      {p === 'Asr' ? 'Asar' : p}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="rep-azaan"
                      className="block text-xs font-bold text-[#141A17] dark:text-slate-300"
                    >
                      Azaan Time
                    </label>
                    <input
                      id="rep-azaan"
                      type="time"
                      value={azaan}
                      onChange={(e) => setAzaan(e.target.value)}
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] px-3 font-mono-tabular text-sm font-semibold text-[#141A17] dark:text-white"
                    />
                    <p className="mt-1 text-[11px] text-[#55635C]">{formatTime12h(azaan)}</p>
                  </div>
                  <div>
                    <label
                      htmlFor="rep-jamaat"
                      className="block text-xs font-bold text-[#063B2C] dark:text-emerald-300"
                    >
                      Jamaat Time
                    </label>
                    <input
                      id="rep-jamaat"
                      type="time"
                      value={jamaat}
                      onChange={(e) => setJamaat(e.target.value)}
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#063B2C]/40 dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-3 font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-emerald-300"
                    />
                    <p className="mt-1 text-[11px] font-semibold text-[#063B2C] dark:text-emerald-400">
                      {formatTime12h(jamaat)}
                    </p>
                  </div>
                </div>
              </>
            )}

            {/* Details for Review */}
            <div>
              <label
                htmlFor="rep-notes"
                className="block text-xs font-bold text-[#141A17] dark:text-slate-200"
              >
                Details for Review
              </label>
              <textarea
                id="rep-notes"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Asar Jamaat changed to 5:00 PM starting this week..."
                className="mt-1.5 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] p-3 text-sm text-[#141A17] dark:text-white placeholder:text-[#728078] focus:border-[#063B2C] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#55635C] dark:text-slate-400">
                General users cannot directly edit Masjid records. Reports are sent to authorised Masjid members &amp; Super Admin for verification.
              </p>
            </div>

            {error && (
              <p className="rounded-xl bg-[#FCE2E0] px-3 py-2 text-xs font-bold text-[#B91C1C]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] w-full rounded-2xl bg-[#063B2C] px-4 text-sm font-bold text-white hover:bg-[#042C21] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Report for Review'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

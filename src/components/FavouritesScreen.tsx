import React from 'react';
import { Heart, Navigation, ShieldCheck, Trash2 } from 'lucide-react';
import { EnrichedMasjid, PrayerName, UserLocationState } from '../types/masjid';
import { formatDistanceKm } from '../utils/geo';
import { formatTime12h, PRAYERS } from '../utils/time';

interface FavouritesScreenProps {
  favourites: EnrichedMasjid[];
  activePrayer: PrayerName;
  userLocation: UserLocationState;
  onSelectMasjid: (masjid: EnrichedMasjid) => void;
  onRemoveFavourite: (masjid: EnrichedMasjid) => void;
}

export const FavouritesScreen: React.FC<FavouritesScreenProps> = ({
  favourites,
  activePrayer,
  userLocation,
  onSelectMasjid,
  onRemoveFavourite,
}) => {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-4 pb-24 lg:pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Favourite Masjids
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Quick access to your saved neighbourhood and highway mosques with full daily Jamaat schedules.
        </p>
      </div>

      {favourites.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <Heart className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
            No favourite masjids saved yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Open any masjid and tap the heart icon to save it for one-tap Jamaat checks and navigation.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {favourites.map((m) => {
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
            return (
              <article
                key={m.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectMasjid(m)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
                        {m.name}
                      </h2>
                      {m.isVerified && <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {m.address || `${m.area}, ${m.city}`} ·{' '}
                      <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                        {formatDistanceKm(m.distanceKm)}
                      </span>
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveFavourite(m)}
                    aria-label={`Remove ${m.name} from favourites`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* 5-Prayer Timetable Strip */}
                <div className="mt-3 grid grid-cols-5 gap-1.5">
                  {PRAYERS.map((p) => {
                    const isAct = p === activePrayer;
                    const jt = m.timings[p]?.jamaat;
                    return (
                      <div
                        key={p}
                        className={`rounded-xl px-1.5 py-2 text-center ${
                          isAct
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <p className={`text-[10px] font-semibold ${isAct ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          {p === 'Asr' ? 'Asar' : p}
                        </p>
                        <p className="mt-0.5 font-mono-tabular text-[11px] font-bold">
                          {jt ? formatTime12h(jt).replace(' ', '') : '—'}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectMasjid(m)}
                    className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white hover:border-emerald-300 cursor-pointer"
                  >
                    View Details
                  </button>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Navigate</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

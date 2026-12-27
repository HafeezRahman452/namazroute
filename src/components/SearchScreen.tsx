import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { EnrichedMasjid, MasjidRecord, PrayerName, UserLocationState } from '../types/masjid';
import { formatDistanceKm, haversineDistanceKm } from '../utils/geo';
import { formatTime12h } from '../utils/time';
import { SelectedLocationPreset } from './SplashAndOnboarding';

interface SearchScreenProps {
  activePrayer: PrayerName;
  userLocation: UserLocationState;
  currentAreaMasjids: EnrichedMasjid[];
  onSelectMasjid: (masjid: EnrichedMasjid) => void;
  onJumpToArea: (preset: SelectedLocationPreset) => void;
}

const HISTORY_KEY = 'smf_search_history_v1';

export const SearchScreen: React.FC<SearchScreenProps> = ({
  activePrayer,
  userLocation,
  currentAreaMasjids,
  onSelectMasjid,
  onJumpToArea,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [dbResults, setDbResults] = useState<MasjidRecord[]>([]);
  const [placeResults, setPlaceResults] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as string[]) : ['Dilsukhnagar', '500060', 'Charminar', 'Tolichowki'];
    } catch {
      return ['Dilsukhnagar', '500060', 'Charminar', 'Tolichowki'];
    }
  });

  const runSearch = async (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) {
      setDbResults([]);
      setPlaceResults([]);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/masjids/search?q=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          masjids?: MasjidRecord[];
          places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
        };
        setDbResults(data.masjids ?? []);
        setPlaceResults(data.places ?? []);
      }
      const nextHistory = [clean, ...history.filter((h) => h.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      setHistory(nextHistory);
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
    } finally {
      setLoading(false);
    }
  };

  // Debounced live search suggestions
  useEffect(() => {
    if (query.trim().length < 2) {
      setDbResults([]);
      setPlaceResults([]);
      return;
    }
    const t = window.setTimeout(() => {
      void runSearch(query);
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Local area quick filter when searching masjid names in current area
  const localMatches = query.trim().length >= 2
    ? currentAreaMasjids.filter(
        (m) =>
          m.name.toLowerCase().includes(query.toLowerCase()) ||
          m.area.toLowerCase().includes(query.toLowerCase()) ||
          m.pincode.includes(query.trim())
      )
    : [];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-4 pb-24 lg:pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Search Masjids &amp; Areas Across India
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Search by masjid name, area, city, or 6-digit PIN code to load every masjid in that area.
        </p>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="relative flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Masjid Al Noor, Tolichowki, 500060, Mumbai..."
            className="h-12 w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-10 text-sm text-slate-900 dark:text-white shadow-xs focus:border-emerald-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="min-h-[48px] rounded-2xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
        >
          {loading ? '...' : 'Search'}
        </button>
      </form>

      {/* Search History */}
      {history.length > 0 && !query && (
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Recent Searches
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {history.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-300 cursor-pointer"
              >
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>{term}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Matching Areas / Cities / PINs — Click to Discover ALL Masjids There */}
      {placeResults.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
            Discover All Masjids in These Areas
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {placeResults.map((p, idx) => (
              <button
                key={`${p.lat}-${p.lng}-${idx}`}
                type="button"
                onClick={() =>
                  onJumpToArea({
                    locality: p.area,
                    city: p.city,
                    lat: p.lat,
                    lng: p.lng,
                    source: 'manual',
                  })
                }
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 cursor-pointer"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {p.area}, {p.city}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {p.displayName}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Explore <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Matching Masjids */}
      {(dbResults.length > 0 || localMatches.length > 0) && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Matching Masjids ({dbResults.length || localMatches.length})
          </h2>
          <div className="space-y-2.5">
            {(dbResults.length > 0 ? dbResults : localMatches).map((m) => {
              const dist = haversineDistanceKm(userLocation.lat, userLocation.lng, m.lat, m.lng);
              const existingEnriched = currentAreaMasjids.find((x) => x.id === m.id);
              const jamaat = m.timings[activePrayer]?.jamaat;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (existingEnriched) {
                        onSelectMasjid(existingEnriched);
                      } else {
                        onJumpToArea({
                          locality: m.area,
                          city: m.city,
                          lat: m.lat,
                          lng: m.lng,
                          source: 'manual',
                        });
                      }
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {m.name}
                      </p>
                      {m.isVerified && <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {m.area}, {m.city} ·{' '}
                      <span className="font-mono-tabular font-semibold">
                        {formatDistanceKm(dist)}
                      </span>
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <p className="text-[10px] text-slate-400">{activePrayer}</p>
                      <p className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {jamaat ? formatTime12h(jamaat) : 'N/A'}
                      </p>
                    </div>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Navigate to ${m.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Navigation className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

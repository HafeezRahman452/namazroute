import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  MapPin,
  Navigation,
  Search,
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
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // Fallback below
    }
    return [userLocation.locality, userLocation.city, 'Jama Masjid'].filter(Boolean);
  });
  const [searchScope, setSearchScope] = useState<'local' | 'external' | 'all'>('local');

  const runSearch = async (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) {
      setDbResults([]);
      setPlaceResults([]);
      setSearchScope('local');
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        q: clean,
        lat: userLocation.lat.toFixed(5),
        lng: userLocation.lng.toFixed(5),
        city: userLocation.city,
        area: userLocation.locality,
      });
      const res = await fetch(`/api/masjids/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          masjids?: MasjidRecord[];
          places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
          scope?: 'local' | 'external' | 'all';
        };
        setDbResults(data.masjids ?? []);
        setPlaceResults(data.places ?? []);
        setSearchScope(data.scope ?? 'local');
      }
      const nextHistory = [clean, ...history.filter((h) => h.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      setHistory(nextHistory);
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
    } finally {
      setLoading(false);
    }
  };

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

  const localMatches =
    query.trim().length >= 2
      ? currentAreaMasjids.filter(
          (m) =>
            m.name.toLowerCase().includes(query.toLowerCase()) ||
            m.area.toLowerCase().includes(query.toLowerCase()) ||
            m.pincode.includes(query.trim())
        )
      : [];

  return (
    <div className="screen-pattern-waves min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-5 pb-28 lg:pb-12">
        <div>
          <h1 className="font-display-serif text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
            Search Masjids &amp; Areas
          </h1>
          <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
            {searchScope === 'external'
              ? `Searching results for "${query.trim()}".`
              : `Searching near ${userLocation.locality}, ${userLocation.city} by default. Enter a city (e.g. "Jama Masjid Delhi") to search elsewhere.`}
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
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#063B2C] dark:text-emerald-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search near ${userLocation.locality} or e.g. Jama Masjid Delhi...`}
              className="h-12 w-full rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#0F241D] pl-10 pr-10 text-sm text-[#141A17] dark:text-white placeholder:text-[#728078] focus:border-[#063B2C] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#55635C] hover:text-[#141A17] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[48px] rounded-2xl bg-[#063B2C] px-5 text-sm font-semibold text-white hover:bg-[#042C21] cursor-pointer"
          >
            {loading ? '...' : 'Search'}
          </button>
        </form>

        {/* Search History */}
        {history.length > 0 && !query && (
          <div>
            <p className="text-xs font-semibold text-[#55635C] dark:text-slate-400">
              Recent Searches
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {history.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white/95 dark:bg-[#0C1F19] px-3.5 py-1.5 text-xs font-semibold text-[#141A17] dark:text-slate-200 hover:bg-[#F6F2E9] cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5 text-[#063B2C] dark:text-emerald-400" />
                  <span>{term}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Matching Areas */}
        {placeResults.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-display-serif text-sm font-bold text-[#063B2C] dark:text-emerald-300">
              Discover Masjids in These Areas
            </h2>
            <div className="divide-y divide-[#E6EBE8] dark:divide-emerald-900/50 overflow-hidden rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92">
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
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F6F2E9] dark:hover:bg-[#132922] cursor-pointer"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
                    <div className="min-w-0">
                      <p className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                        {p.area}, {p.city}
                      </p>
                      <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
                        {p.displayName}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#063B2C] dark:text-emerald-300">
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
            <h2 className="font-display-serif text-sm font-bold text-[#141A17] dark:text-slate-200">
              Matching Masjids ({dbResults.length || localMatches.length})
            </h2>
            <div className="space-y-2.5">
              {(dbResults.length > 0 ? dbResults : localMatches).map((m) => {
                const dist = haversineDistanceKm(userLocation.lat, userLocation.lng, m.lat, m.lng);
                const existingEnriched = currentAreaMasjids.find((x) => x.id === m.id);
                const prayerKey = existingEnriched?.displayPrayer ?? activePrayer;
                const prayerLabel = prayerKey === 'Asr' ? 'Asar' : prayerKey;
                const jamaat = m.timings[prayerKey]?.jamaat;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4"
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
                      <div className="flex items-center gap-2">
                        <p className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                          {m.name}
                        </p>
                        {m.isVerified && (
                          <span className="shrink-0 rounded-full bg-[#86EFAC] px-2 py-0.5 text-[10px] font-bold text-[#063B2C]">
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#55635C] dark:text-slate-400">
                        {m.area}, {m.city} &bull;{' '}
                        <span className="font-mono-tabular font-semibold">
                          {formatDistanceKm(dist)}
                        </span>
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="text-right">
                        <p className="text-[10px] text-[#55635C] dark:text-slate-400">{prayerLabel}</p>
                        <p className="font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-emerald-300">
                          {jamaat ? formatTime12h(jamaat) : 'N/A'}
                        </p>
                      </div>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Navigate to ${m.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#063B2C] text-white hover:bg-[#042C21]"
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
    </div>
  );
};

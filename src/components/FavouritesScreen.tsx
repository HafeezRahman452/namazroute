import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  MapPin,
  Navigation,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { EnrichedMasjid, MasjidRecord, PrayerName, UserLocationState } from '../types/masjid';
import { formatDistanceKm, haversineDistanceKm } from '../utils/geo';
import { formatTime12h, PRAYERS } from '../utils/time';
import { SelectedLocationPreset } from './SplashAndOnboarding';

interface FavouritesScreenProps {
  favourites: EnrichedMasjid[];
  allNearbyMasjids: EnrichedMasjid[];
  favouriteIds: string[];
  activePrayer: PrayerName;
  userLocation: UserLocationState;
  onSelectMasjid: (masjid: EnrichedMasjid) => void;
  onToggleFavourite: (masjid: EnrichedMasjid) => void;
  onJumpToArea: (preset: SelectedLocationPreset) => void;
}

export const FavouritesScreen: React.FC<FavouritesScreenProps> = ({
  favourites,
  allNearbyMasjids,
  favouriteIds,
  activePrayer,
  userLocation,
  onSelectMasjid,
  onToggleFavourite,
  onJumpToArea,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchScope, setSearchScope] = useState<'local' | 'external' | 'all'>('local');
  const [remoteMasjids, setRemoteMasjids] = useState<MasjidRecord[]>([]);
  const [remotePlaces, setRemotePlaces] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setRemoteMasjids([]);
      setRemotePlaces([]);
      setSearchScope('local');
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({
          q: clean,
          lat: userLocation.lat.toFixed(5),
          lng: userLocation.lng.toFixed(5),
          city: userLocation.city,
          area: userLocation.locality,
        });
        const res = await fetch(`/api/masjids/search?${params.toString()}`);
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            masjids?: MasjidRecord[];
            places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
            scope?: 'local' | 'external' | 'all';
          };
          setRemoteMasjids(data.masjids ?? []);
          setRemotePlaces(data.places ?? []);
          setSearchScope(data.scope ?? 'local');
        }
      } catch {
        // Keep instant local matches if offline
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, userLocation.lat, userLocation.lng, userLocation.city, userLocation.locality]);

  const localInstantMatches = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (clean.length < 2) return [];
    const tokens = clean.split(/\s+/).filter(Boolean);
    return allNearbyMasjids.filter((m) => {
      const hay = `${m.name} ${m.area} ${m.city} ${m.address} ${m.pincode}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [allNearbyMasjids, query]);

  // Merge instant nearby results with server results without duplicates
  const combinedSearchMasjids = useMemo(() => {
    const map = new Map<string, MasjidRecord>();
    for (const m of localInstantMatches) map.set(m.id, m);
    for (const m of remoteMasjids) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        haversineDistanceKm(userLocation.lat, userLocation.lng, a.lat, a.lng) -
        haversineDistanceKm(userLocation.lat, userLocation.lng, b.lat, b.lng)
    );
  }, [localInstantMatches, remoteMasjids, userLocation.lat, userLocation.lng]);

  const isSearchingActive = query.trim().length >= 2;

  return (
    <div className="screen-pattern-arches min-h-[calc(100dvh-64px)] w-full">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-5 pb-28 lg:pb-12">
        <div>
          <h1 className="font-display-serif text-2xl font-bold tracking-tight text-[#141A17] dark:text-white">
            Saved Masjids
          </h1>
          <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
            Search Masjids near your location to save them, or type another city (e.g. &ldquo;Jama Masjid Delhi&rdquo;).
          </p>
        </div>

        {/* Location-First Masjid Search Bar */}
        <section className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-4 shadow-xs space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#063B2C] dark:text-emerald-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search Masjids near ${userLocation.locality} or enter a city...`}
              className="h-12 w-full rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#0F241D] pl-10 pr-10 text-sm text-[#141A17] dark:text-white placeholder:text-[#728078] focus:border-[#063B2C] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#55635C] hover:text-[#141A17] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-[#55635C] dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#063B2C] dark:text-emerald-400" />
              <span className="truncate">
                {searchScope === 'external'
                  ? `Showing results for "${query.trim()}"`
                  : `Prioritizing Masjids near ${userLocation.locality}, ${userLocation.city}`}
              </span>
            </span>
            {searching && <span className="shrink-0 font-semibold text-[#063B2C] dark:text-emerald-300">Searching...</span>}
          </div>

          {/* Search Results */}
          {isSearchingActive && (
            <div className="space-y-3 pt-1 border-t border-[#E6EBE8] dark:border-emerald-900/50">
              {combinedSearchMasjids.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#063B2C] dark:text-emerald-300">
                    Matching Masjids ({combinedSearchMasjids.length})
                  </p>
                  {combinedSearchMasjids.slice(0, 8).map((m) => {
                    const enriched = allNearbyMasjids.find((x) => x.id === m.id);
                    const dist = haversineDistanceKm(userLocation.lat, userLocation.lng, m.lat, m.lng);
                    const isSaved = favouriteIds.includes(m.id);
                    const prayerKey = enriched?.displayPrayer ?? activePrayer;
                    const prayerLabel = prayerKey === 'Asr' ? 'Asar' : prayerKey;
                    const jamaat = m.timings[prayerKey]?.jamaat;

                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (enriched) {
                              onSelectMasjid(enriched);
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
                          <p className="truncate font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                            {m.name}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#55635C] dark:text-slate-300">
                            {m.area}, {m.city} &bull;{' '}
                            <span className="font-mono-tabular font-semibold">
                              {formatDistanceKm(dist)}
                            </span>
                            {jamaat ? (
                              <>
                                {' '}
                                &bull; {prayerLabel}{' '}
                                <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-emerald-300">
                                  {formatTime12h(jamaat)}
                                </span>
                              </>
                            ) : null}
                          </p>
                        </button>

                        {enriched ? (
                          <button
                            type="button"
                            onClick={() => onToggleFavourite(enriched)}
                            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
                              isSaved
                                ? 'bg-[#063B2C] text-white'
                                : 'border border-[#C8D3CD] dark:border-emerald-800 bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-emerald-300'
                            }`}
                          >
                            {isSaved ? (
                              <>
                                <BookmarkCheck className="h-3.5 w-3.5" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="h-3.5 w-3.5" />
                                <span>Save</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToArea({
                                locality: m.area,
                                city: m.city,
                                lat: m.lat,
                                lng: m.lng,
                                source: 'manual',
                              })
                            }
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-[#063B2C] px-3 text-xs font-semibold text-white cursor-pointer"
                          >
                            <span>View Map</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {remotePlaces.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#55635C] dark:text-slate-400">
                    Explore on Map
                  </p>
                  {remotePlaces.slice(0, 4).map((p, idx) => (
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
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E6EBE8] dark:border-emerald-900/50 bg-white dark:bg-[#081712] px-3.5 py-2.5 text-left hover:bg-[#F6F2E9] dark:hover:bg-[#132922] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#141A17] dark:text-white">
                          {p.area}, {p.city}
                        </p>
                        <p className="truncate text-[11px] text-[#55635C] dark:text-slate-400">
                          {p.displayName}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#063B2C] dark:text-emerald-300">
                        Open Map <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {!searching && combinedSearchMasjids.length === 0 && remotePlaces.length === 0 && (
                <p className="py-2 text-center text-xs text-[#55635C] dark:text-slate-400">
                  No Masjids found near {userLocation.locality} for &ldquo;{query.trim()}&rdquo;. Try adding a city name (e.g. &ldquo;Jama Masjid Delhi&rdquo;).
                </p>
              )}
            </div>
          )}
        </section>

        {/* Bookmarked Favourites List */}
        {favourites.length === 0 ? (
          <div className="rounded-[24px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-10 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300">
              <Bookmark className="h-6 w-6" />
            </span>
            <p className="mt-3 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
              No saved Masjids yet
            </p>
            <p className="mt-1 text-xs text-[#55635C] dark:text-slate-400">
              Search a nearby Masjid above and tap Save, or bookmark any Masjid from the Live Map.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {favourites.map((m) => {
              const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${m.lat},${m.lng}&travelmode=driving`;
              const highlightPrayer = m.displayPrayer ?? activePrayer;
              return (
                <article
                  key={m.id}
                  className="rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectMasjid(m)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                          {m.name}
                        </h2>
                        {m.isVerified && (
                          <span className="shrink-0 rounded-full bg-[#86EFAC] px-2.5 py-0.5 text-[10px] font-bold text-[#063B2C]">
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                        {m.address || `${m.area}, ${m.city}`} &bull;{' '}
                        <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                          {formatDistanceKm(m.distanceKm)}
                        </span>
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleFavourite(m)}
                      aria-label={`Remove ${m.name} from favourites`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* 5-Prayer Timetable Strip */}
                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {PRAYERS.map((p) => {
                      const isAct = p === highlightPrayer;
                      const jt = m.timings[p]?.jamaat;
                      return (
                        <div
                          key={p}
                          className={`rounded-xl px-1.5 py-2 text-center ${
                            isAct
                              ? 'bg-[#063B2C] text-white'
                              : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
                          }`}
                        >
                          <p
                            className={`text-[10px] font-semibold ${
                              isAct ? 'text-[#F3C46B]' : 'text-[#55635C] dark:text-slate-400'
                            }`}
                          >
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
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] text-xs font-semibold text-white hover:bg-[#042C21]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Start Navigation</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectMasjid(m)}
                      className="min-h-[42px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-xs font-semibold text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9] cursor-pointer"
                    >
                      View Masjid
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

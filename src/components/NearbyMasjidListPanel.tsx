import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  NEARBY_RADIUS_OPTIONS,
  NearbyMasjidItem,
  NearbyRadiusKm,
} from '../utils/nearbyMasjidFinder';
import { formatTime12h } from '../utils/time';

interface NearbyMasjidListPanelProps {
  items: NearbyMasjidItem[];
  selectedId: string | null;
  radiusKm: NearbyRadiusKm;
  onChangeRadius: (radius: NearbyRadiusKm) => void;
  loading: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  gpsUnavailable: boolean;
  locationLabel: string;
  locationSource: 'gps' | 'simulated' | 'manual';
  onRequestRealGps: () => void;
  onOpenLocationPicker?: () => void;
  onViewOnMap: (item: NearbyMasjidItem) => void;
  onOpenMasjidDetails?: (item: NearbyMasjidItem) => void;
  fullWidth?: boolean;
}

const PRAYER_DISPLAY_ORDER: Array<{
  key: 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
  label: string;
}> = [
  { key: 'Fajr', label: 'Fajr' },
  { key: 'Dhuhr', label: 'Dhuhr' },
  { key: 'Asr', label: 'Asr' },
  { key: 'Maghrib', label: 'Maghrib' },
  { key: 'Isha', label: 'Isha' },
];

export const NearbyMasjidListPanel: React.FC<NearbyMasjidListPanelProps> = ({
  items,
  selectedId,
  radiusKm,
  onChangeRadius,
  loading,
  errorMessage,
  onRetry,
  gpsUnavailable,
  locationLabel,
  locationSource,
  onRequestRealGps,
  onOpenLocationPicker,
  onViewOnMap,
  onOpenMasjidDetails,
  fullWidth = false,
}) => {
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Keep selected Masjid visible in the list when user clicks a marker on the map
  useEffect(() => {
    if (!selectedId) return;
    const node = itemRefs.current[selectedId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedId]);

  return (
    <aside
      aria-label="Nearby Masjid List"
      className={
        fullWidth
          ? 'flex w-full flex-col bg-[#FAF8F4] dark:bg-[#081712]'
          : 'flex flex-col bg-[#FAF8F4] dark:bg-[#081712] lg:h-full lg:w-[390px] xl:w-[420px] lg:shrink-0 lg:border-l border-t lg:border-t-0 border-[#DCE4DF] dark:border-emerald-900/60'
      }
    >
      {/* Panel Header + Location + Search Radius Dropdown (2 KM / 5 KM / 10 KM) */}
      <div className="shrink-0 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
              <span aria-hidden="true">🕌</span>
              <span className="truncate">Nearby Masjids</span>
              <span className="ml-0.5 rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#063B2C] dark:text-emerald-300">
                {items.length}
              </span>
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-[#55635C] dark:text-slate-400">
              Around {locationLabel}
            </p>
          </div>

          <label className="flex shrink-0 items-center gap-1.5">
            <span className="sr-only">Search radius</span>
            <select
              aria-label="Nearby Masjid search radius"
              value={radiusKm}
              onChange={(e) => onChangeRadius(Number(e.target.value) as NearbyRadiusKm)}
              className="h-9 rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 focus:border-[#063B2C] focus:outline-none cursor-pointer"
            >
              {NEARBY_RADIUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Location Controls: Use GPS + Manual Location Selection */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onRequestRealGps}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              locationSource === 'gps'
                ? 'bg-[#063B2C] text-white'
                : 'border border-[#C8D3CD] dark:border-emerald-800 bg-white dark:bg-[#132922] text-[#063B2C] dark:text-emerald-300 hover:bg-[#F6F2E9]'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5 shrink-0" />
            <span>{locationSource === 'gps' ? 'Using Live GPS' : 'Use GPS'}</span>
          </button>

          {onOpenLocationPicker && (
            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-[11px] font-semibold text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5] dark:hover:bg-[#18332A] cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#063B2C] dark:text-emerald-400" />
              <span>Change Location</span>
            </button>
          )}
        </div>

        {/* Default/Simulated Location Hint */}
        {!gpsUnavailable && locationSource === 'simulated' && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE4DF] dark:border-emerald-800/70 bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1.5 text-[11px] text-[#55635C] dark:text-slate-300">
            <span>Showing default area. Tap <strong>Use GPS</strong> or <strong>Change Location</strong> for your exact spot.</span>
          </div>
        )}

        {/* GPS Unavailable Notice */}
        {gpsUnavailable && (
          <div
            role="status"
            className="flex items-start justify-between gap-2 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200"
          >
            <div className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Location access is unavailable. Please select your location manually.</span>
            </div>
            {onOpenLocationPicker && (
              <button
                type="button"
                onClick={onOpenLocationPicker}
                className="shrink-0 font-bold underline underline-offset-2 text-amber-900 dark:text-amber-200 cursor-pointer"
              >
                Select
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Masjid List Content */}
      <div className="flex-1 lg:overflow-y-auto p-3 space-y-2.5">
        {/* Loading State */}
        {loading && (
          <div
            role="status"
            className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-4 py-3.5 text-xs font-semibold text-[#063B2C] dark:text-emerald-300"
          >
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>Finding nearby Masjids...</span>
          </div>
        )}

        {/* Overpass Error State */}
        {!loading && errorMessage && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-200 space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <p className="font-medium">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Try Again</span>
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !errorMessage && items.length === 0 && (
          <div className="rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] p-6 text-center space-y-2">
            <p className="text-2xl" aria-hidden="true">
              🕌
            </p>
            <p className="text-xs font-semibold text-[#141A17] dark:text-slate-100">
              No nearby Masjids found in this area. Try increasing the search radius.
            </p>
            {radiusKm < 10 && (
              <button
                type="button"
                onClick={() => onChangeRadius(radiusKm === 2 ? 5 : 10)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#063B2C] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#042C21] cursor-pointer"
              >
                Increase to {radiusKm === 2 ? '5 KM' : '10 KM'}
              </button>
            )}
          </div>
        )}

        {/* Sorted Nearest-First Masjid Cards */}
        {items.map((item) => {
          const isSelected = selectedId === item.id;
          const availableTimings = item.actualTimings
            ? PRAYER_DISPLAY_ORDER.filter((p) => Boolean(item.actualTimings?.[p.key]))
            : [];

          return (
            <div
              key={item.id}
              ref={(el) => {
                itemRefs.current[item.id] = el;
              }}
              className={`rounded-2xl border p-3.5 transition-all ${
                isSelected
                  ? 'border-[#063B2C] dark:border-emerald-400 bg-[#F6F2E9]/90 dark:bg-[#132922] shadow-md ring-1 ring-[#063B2C]/20'
                  : 'border-[#DCE4DF] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] hover:border-[#063B2C]/40'
              }`}
            >
              {/* Top Row: Mosque Icon + Name + Distance */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#063B2C]/10 dark:bg-emerald-900/40 text-lg"
                    aria-hidden="true"
                  >
                    🕌
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display-serif text-sm font-bold leading-snug text-[#141A17] dark:text-white break-words">
                      {item.name}
                    </h3>
                    {item.address && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#55635C] dark:text-slate-400 line-clamp-2">
                        {item.address}
                      </p>
                    )}
                  </div>
                </div>

                <span
                  className="shrink-0 rounded-full bg-[#F6F2E9] dark:bg-[#132922] border border-[#DCE4DF] dark:border-emerald-800 px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[#063B2C] dark:text-emerald-300"
                  dir="ltr"
                >
                  {item.distanceLabel}
                </span>
              </div>

              {/* Prayer Timings: ONLY shown if actual verified prayer timings are available */}
              {item.hasActualTimings && availableTimings.length > 0 && (
                <div className="mt-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#081712] border border-[#DCE4DF]/80 dark:border-emerald-900/50 p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#063B2C] dark:text-emerald-400">
                      Prayer Timings
                    </span>
                    {onOpenMasjidDetails && item.matchedRecord && (
                      <button
                        type="button"
                        onClick={() => onOpenMasjidDetails(item)}
                        className="text-[10px] font-semibold text-[#063B2C] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                      >
                        Full Details
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-center" dir="ltr">
                    {availableTimings.map(({ key, label }) => (
                      <div
                        key={key}
                        className="rounded-lg bg-white dark:bg-[#0C1F19] px-1 py-1 border border-[#DCE4DF]/60 dark:border-emerald-900/40"
                      >
                        <p className="text-[9px] font-semibold text-[#55635C] dark:text-slate-400">
                          {label}
                        </p>
                        <p className="font-mono-tabular text-[10px] font-bold text-[#141A17] dark:text-white leading-tight">
                          {formatTime12h(item.actualTimings![key]!)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions: View on Map + Get Directions */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onViewOnMap(item)}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#C8D3CD] dark:border-emerald-800 bg-[#F6F2E9] dark:bg-[#132922] px-2.5 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] dark:hover:bg-[#18332A] transition-colors cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>View on Map</span>
                </button>
                <a
                  href={buildGoogleMapsDirectionsUrl(item.lat, item.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-2.5 text-xs font-bold text-white hover:bg-[#042C21] transition-colors"
                >
                  <Navigation className="h-3.5 w-3.5 shrink-0" />
                  <span>Get Directions</span>
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};

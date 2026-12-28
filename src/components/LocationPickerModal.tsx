import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { SelectedLocationPreset } from './SplashAndOnboarding';

interface LocationPickerModalProps {
  isOpen: boolean;
  currentArea: string;
  currentCity: string;
  onClose: () => void;
  onSelectLocation: (loc: SelectedLocationPreset) => void;
  onRequestLiveGps: () => void;
}

const POPULAR_INDIA_AREAS: Array<{ locality: string; city: string; lat: number; lng: number }> = [
  { locality: 'Dilsukhnagar', city: 'Hyderabad', lat: 17.3688, lng: 78.5268 },
  { locality: 'Charminar', city: 'Hyderabad', lat: 17.3616, lng: 78.4747 },
  { locality: 'Tolichowki', city: 'Hyderabad', lat: 17.3992, lng: 78.4148 },
  { locality: 'Mehdipatnam', city: 'Hyderabad', lat: 17.3950, lng: 78.4400 },
  { locality: 'LB Nagar', city: 'Hyderabad', lat: 17.3457, lng: 78.5522 },
  { locality: 'Bandra West', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { locality: 'Jamia Nagar', city: 'New Delhi', lat: 28.5625, lng: 77.2814 },
  { locality: 'Shivajinagar', city: 'Bengaluru', lat: 12.9857, lng: 77.6057 },
];

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  isOpen,
  currentArea,
  currentCity,
  onClose,
  onSelectLocation,
  onRequestLiveGps,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [places, setPlaces] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/masjids/search?q=${encodeURIComponent(query.trim())}`);
      if (res.ok) {
        const data = (await res.json()) as {
          places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
        };
        setPlaces(data.places ?? []);
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loc-picker-title"
      onClick={onClose}
    >
      <div
        className="safe-bottom w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <h3 id="loc-picker-title" className="truncate text-base font-bold text-slate-900 dark:text-white">
                Change Location
              </h3>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Current: {currentArea}, {currentCity}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location selector"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onRequestLiveGps();
            onClose();
          }}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
          <span>Use Current Live GPS</span>
        </button>

        <form onSubmit={handleSearch} className="mt-3.5 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any area, city, or PIN in India..."
              className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 text-xs font-semibold text-white cursor-pointer"
          >
            {searching ? '...' : 'Search'}
          </button>
        </form>

        {places.length > 0 && (
          <div className="mt-2.5 max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            {places.map((p, idx) => (
              <button
                key={`${p.lat}-${p.lng}-${idx}`}
                type="button"
                onClick={() => {
                  onSelectLocation({
                    locality: p.area,
                    city: p.city,
                    lat: p.lat,
                    lng: p.lng,
                    source: 'manual',
                  });
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                  {p.displayName}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              </button>
            ))}
          </div>
        )}

        <p className="mt-4 text-xs font-semibold text-slate-600 dark:text-slate-400">
          Popular Locations
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {POPULAR_INDIA_AREAS.map((a) => (
            <button
              key={`${a.locality}-${a.city}`}
              type="button"
              onClick={() => {
                onSelectLocation({
                  locality: a.locality,
                  city: a.city,
                  lat: a.lat,
                  lng: a.lng,
                  source: a.locality === 'Dilsukhnagar' ? 'simulated' : 'manual',
                });
                onClose();
              }}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2 text-left hover:border-emerald-300 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {a.locality}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{a.city}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

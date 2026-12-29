import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { calculateQiblaDirection, WORLD_QIBLA_PRESETS } from '../utils/qibla';

export interface QiblaPickedLocation {
  lat: number;
  lng: number;
  area: string;
  city: string;
  country: string;
  label: string;
  source: 'gps' | 'manual';
}

interface QiblaLocationPickerModalProps {
  isOpen: boolean;
  currentLat: number;
  currentLng: number;
  currentLabel: string;
  onClose: () => void;
  onSelectLocation: (loc: QiblaPickedLocation) => void;
  onUseCurrentGps: () => void;
}

interface GeocodeSearchItem {
  displayName: string;
  area: string;
  country: string;
  lat: number;
  lng: number;
}

export const QiblaLocationPickerModal: React.FC<QiblaLocationPickerModalProps> = ({
  isOpen,
  currentLat,
  currentLng,
  currentLabel,
  onClose,
  onSelectLocation,
  onUseCurrentGps,
}) => {
  const [tab, setTab] = useState<'search' | 'map'>('search');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<GeocodeSearchItem[]>([]);

  // Interactive map pin state
  const [pinCoords, setPinCoords] = useState<{ lat: number; lng: number }>({
    lat: currentLat,
    lng: currentLng,
  });
  const [pinMeta, setPinMeta] = useState<{ area: string; city: string; country: string }>({
    area: '',
    city: currentLabel,
    country: '',
  });
  const [resolvingPin, setResolvingPin] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPinCoords({ lat: currentLat, lng: currentLng });
    setPinMeta({ area: '', city: currentLabel, country: '' });
  }, [isOpen, currentLat, currentLng, currentLabel]);

  const pinQiblaPreview = useMemo(
    () => calculateQiblaDirection(pinCoords.lat, pinCoords.lng),
    [pinCoords.lat, pinCoords.lng]
  );

  // Reverse geocode tapped/dragged map pin
  const resolveMapPin = async (lat: number, lng: number) => {
    setResolvingPin(true);
    try {
      const res = await fetch(`/api/geocode/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`);
      if (res.ok) {
        const data = (await res.json()) as { area?: string; city?: string; country?: string };
        setPinMeta({
          area: data.area ?? '',
          city: data.city ?? '',
          country: data.country ?? '',
        });
      }
    } catch {
      setPinMeta({
        area: '',
        city: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
        country: '',
      });
    } finally {
      setResolvingPin(false);
    }
  };

  // Mount Leaflet picker map when user switches to "Pick on Map"
  useEffect(() => {
    if (!isOpen || tab !== 'map' || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [pinCoords.lat, pinCoords.lng],
      zoom: 12,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 34],
      html: `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <div style="width:28px;height:28px;border-radius:9999px;background:#063B2C;border:3px solid #F3C46B;box-shadow:0 4px 12px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
          <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div>
        </div>
      </div>`,
    });

    const marker = L.marker([pinCoords.lat, pinCoords.lng], {
      icon: pinIcon,
      draggable: true,
    }).addTo(map);
    markerRef.current = marker;

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setPinCoords({ lat: pos.lat, lng: pos.lng });
      void resolveMapPin(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      setPinCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
      void resolveMapPin(e.latlng.lat, e.latlng.lng);
    });

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize map once per modal open / tab switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (cleaned.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/geocode/search?q=${encodeURIComponent(cleaned)}`);
      if (!res.ok) {
        setSearchError('Could not search locations right now. Try selecting on the map.');
        setResults([]);
        return;
      }
      const data = (await res.json()) as { places?: GeocodeSearchItem[] };
      const list = data.places ?? [];
      setResults(list);
      if (list.length === 0) {
        setSearchError('No matching city or area found. Try another spelling or pick on the map.');
      }
    } catch {
      setSearchError('Network error while searching. You can still pick a city below or tap on the map.');
    } finally {
      setSearching(false);
    }
  };

  const confirmMapSelection = () => {
    const parts = [pinMeta.area, pinMeta.city, pinMeta.country].filter(
      (p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx
    );
    const label =
      parts.length > 0
        ? parts.join(', ')
        : `${pinCoords.lat.toFixed(4)}°, ${pinCoords.lng.toFixed(4)}°`;
    onSelectLocation({
      lat: pinCoords.lat,
      lng: pinCoords.lng,
      area: pinMeta.area || pinMeta.city || 'Selected Area',
      city: pinMeta.city || pinMeta.country || 'Selected Location',
      country: pinMeta.country,
      label,
      source: 'manual',
    });
    onClose();
  };

  const pinDisplayName = [pinMeta.area, pinMeta.city, pinMeta.country]
    .filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx)
    .join(', ');

  return (
    <div
      className="fixed inset-0 z-[1250] flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qibla-loc-title"
      onClick={onClose}
    >
      <div
        className="safe-bottom flex max-h-[92dvh] w-full sm:max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#DCE4DF] dark:border-emerald-900/70 bg-white dark:bg-[#0B1E17] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#DCE4DF] dark:border-emerald-900/60 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to Qibla Finder"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#DCE4DF] dark:border-emerald-900 bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-white hover:bg-[#ECE5D5] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h3
                id="qibla-loc-title"
                className="truncate font-display-serif text-base font-bold text-[#141A17] dark:text-white"
              >
                Change Location
              </h3>
              <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
                Current: {currentLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#55635C] dark:text-slate-400 hover:bg-[#F6F2E9] dark:hover:bg-[#132922] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Use Current GPS Button */}
          <button
            type="button"
            onClick={() => {
              onUseCurrentGps();
              onClose();
            }}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#063B2C] px-4 text-sm font-semibold text-white hover:bg-[#042C21] transition-colors cursor-pointer"
          >
            <LocateFixed className="h-4 w-4 text-[#F3C46B]" aria-hidden="true" />
            <span>Use My Current GPS Location</span>
          </button>

          {/* Segmented Switch: Search City / Area | Pick on Map */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-1">
            <button
              type="button"
              onClick={() => setTab('search')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'search'
                  ? 'bg-white dark:bg-[#081712] text-[#063B2C] dark:text-emerald-300 shadow-xs'
                  : 'text-[#55635C] dark:text-slate-300'
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Search City or Area</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'map'
                  ? 'bg-white dark:bg-[#081712] text-[#063B2C] dark:text-emerald-300 shadow-xs'
                  : 'text-[#55635C] dark:text-slate-300'
              }`}
            >
              <MapIcon className="h-4 w-4" aria-hidden="true" />
              <span>Select on Map</span>
            </button>
          </div>

          {tab === 'search' ? (
            <div className="space-y-4">
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55635C]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search any city or area worldwide..."
                    className="h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-[#F6F2E9]/70 dark:bg-[#132922] pl-10 pr-3 text-sm text-[#141A17] dark:text-white placeholder:text-[#728078] focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || query.trim().length < 2}
                  className="min-h-[44px] rounded-xl bg-[#063B2C] px-4 text-xs font-semibold text-white hover:bg-[#042C21] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {searching ? 'Searching...' : 'Search'}
                </button>
              </form>

              {searchError && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{searchError}</p>
              )}

              {results.length > 0 && (
                <div className="divide-y divide-[#DCE4DF] dark:divide-emerald-900/60 overflow-hidden rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60">
                  {results.map((item, idx) => {
                    const preview = calculateQiblaDirection(item.lat, item.lng);
                    const label = [item.area, item.country].filter(Boolean).join(', ');
                    return (
                      <button
                        key={`${item.lat}-${item.lng}-${idx}`}
                        type="button"
                        onClick={() => {
                          onSelectLocation({
                            lat: item.lat,
                            lng: item.lng,
                            area: item.area,
                            city: item.area,
                            country: item.country,
                            label: label || item.displayName,
                            source: 'manual',
                          });
                          onClose();
                        }}
                        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#F6F2E9]/80 dark:hover:bg-[#132922] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#141A17] dark:text-white">
                            {item.displayName}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#55635C] dark:text-slate-400">
                            Qibla {preview.bearingRounded}° {preview.cardinal} ·{' '}
                            {Math.round(preview.distanceKm).toLocaleString()} km
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-[#55635C] dark:text-slate-400">
                  Quick Cities
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {WORLD_QIBLA_PRESETS.map((preset) => {
                    const preview = calculateQiblaDirection(preset.lat, preset.lng);
                    return (
                      <button
                        key={`${preset.city}-${preset.country}`}
                        type="button"
                        onClick={() => {
                          onSelectLocation({
                            lat: preset.lat,
                            lng: preset.lng,
                            area: preset.area,
                            city: preset.city,
                            country: preset.country,
                            label: `${preset.city}, ${preset.country}`,
                            source: 'manual',
                          });
                          onClose();
                        }}
                        className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-white dark:bg-[#0F241D] px-3 py-2 text-left hover:border-[#063B2C] hover:bg-[#F6F2E9]/70 dark:hover:bg-[#132922] transition-colors cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-[#063B2C] dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#141A17] dark:text-white">
                              {preset.city}
                            </p>
                            <p className="truncate text-[11px] text-[#55635C] dark:text-slate-400">
                              {preset.country}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono-tabular text-[11px] font-bold text-[#063B2C] dark:text-emerald-300">
                          {preview.bearingRounded}°
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#55635C] dark:text-slate-300">
                Tap anywhere on the map or drag the pin to calculate the exact Qibla direction for that spot.
              </p>
              <div className="overflow-hidden rounded-2xl border border-[#C8D3CD] dark:border-emerald-900">
                <div ref={mapContainerRef} className="h-64 w-full" aria-label="Select location on map" />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/60 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#141A17] dark:text-white">
                    {resolvingPin ? 'Finding place name...' : pinDisplayName || 'Selected Point'}
                  </p>
                  <p className="mt-0.5 font-mono-tabular text-[11px] text-[#55635C] dark:text-slate-300">
                    {pinCoords.lat.toFixed(4)}°, {pinCoords.lng.toFixed(4)}° · Qibla{' '}
                    {pinQiblaPreview.bearingRounded}° {pinQiblaPreview.cardinal}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={confirmMapSelection}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#063B2C] px-3.5 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer whitespace-nowrap"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Use Point</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

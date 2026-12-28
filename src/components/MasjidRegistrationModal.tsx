import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Crosshair,
  LocateFixed,
  MapPin,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { authFetch, setSessionToken } from '../lib/firebase';
import { MasjidMemberRole, UserProfile } from '../types/masjid';

interface DuplicateMatch {
  dbId: number;
  masjidCode: string;
  name: string;
  area: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  slotsUsed: number;
  slotsMax: number;
  matchReason: string;
}

interface MasjidRegistrationModalProps {
  isOpen: boolean;
  currentUser: UserProfile | null;
  defaultLat: number;
  defaultLng: number;
  defaultArea: string;
  defaultCity: string;
  onClose: () => void;
  onRegistered: (msg: string, user?: UserProfile) => void;
}

const ROLES: Array<{ id: MasjidMemberRole; label: string; desc: string }> = [
  {
    id: 'committee_member',
    label: 'Committee Member',
    desc: 'Full Masjid profile, timings, Taraweeh, Eid, Events, Madarsa & facilities',
  },
  {
    id: 'imam',
    label: 'Imam',
    desc: 'Prayer timings, Taraweeh & Para progress, Eid prayer, Jumu’ah & notices',
  },
  {
    id: 'muazzin',
    label: 'Muazzin',
    desc: 'Azaan timings, Jamaat timings & daily prayer schedule',
  },
];

export const MasjidRegistrationModal: React.FC<MasjidRegistrationModalProps> = ({
  isOpen,
  currentUser,
  defaultLat,
  defaultLng,
  defaultArea,
  defaultCity,
  onClose,
  onRegistered,
}) => {
  const [applicantRole, setApplicantRole] = useState<MasjidMemberRole>('committee_member');
  const [applicantMobile, setApplicantMobile] = useState(currentUser?.mobileNumber || '');
  const [pin, setPin] = useState('');

  const [masjidName, setMasjidName] = useState('');
  const [area, setArea] = useState(defaultArea || '');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState(defaultCity || 'Hyderabad');
  const [district, setDistrict] = useState(defaultCity || 'Hyderabad');
  const [stateName, setStateName] = useState('Telangana');
  const [pincode, setPincode] = useState('');
  const [country, setCountry] = useState('India');
  const [contactPhone, setContactPhone] = useState('');
  const [lat, setLat] = useState(defaultLat);
  const [lng, setLng] = useState(defaultLng);

  const [mapQuery, setMapQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState<
    Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>
  >([]);
  const [gpsBusy, setGpsBusy] = useState(false);

  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [checkingDupes, setCheckingDupes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessRestrictedMsg, setAccessRestrictedMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    userCode?: string;
    recoveryCode?: string;
  } | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (isOpen) {
      setApplicantMobile(currentUser?.mobileNumber || '');
      setLat(defaultLat);
      setLng(defaultLng);
      if (!area) setArea(defaultArea);
      if (!city) setCity(defaultCity);
      setErrorMsg(null);
      setAccessRestrictedMsg(null);
      setSuccessInfo(null);
      setDuplicates([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Interactive Leaflet map with draggable pin for exact Masjid GPS placement
  useEffect(() => {
    if (!isOpen || successInfo) return;
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setLat(Number(pos.lat.toFixed(6)));
      setLng(Number(pos.lng.toFixed(6)));
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      setLat(Number(e.latlng.lat.toFixed(6)));
      setLng(Number(e.latlng.lng.toFixed(6)));
    });

    mapRef.current = map;
    markerRef.current = marker;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapContainerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, successInfo]);

  useEffect(() => {
    if (mapRef.current && markerRef.current && Number.isFinite(lat) && Number.isFinite(lng)) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng]);

  if (!isOpen) return null;

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('GPS is unavailable in this browser. Adjust the map pin or enter coordinates manually.');
      return;
    }
    setGpsBusy(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        try {
          const r = await fetch(`/api/geocode/reverse?lat=${nextLat}&lng=${nextLng}`);
          if (r.ok) {
            const d = (await r.json()) as { area?: string; city?: string };
            if (d.area) setArea(d.area);
            if (d.city) {
              setCity(d.city);
              setDistrict(d.city);
            }
          }
        } catch {
          // ignore
        } finally {
          setGpsBusy(false);
        }
      },
      () => {
        setGpsBusy(false);
        setErrorMsg('Could not get GPS fix. Search on the map or drag the pin manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchOnMap = async () => {
    if (mapQuery.trim().length < 2) return;
    const res = await fetch(`/api/masjids/search?q=${encodeURIComponent(mapQuery.trim())}`);
    if (res.ok) {
      const data = (await res.json()) as {
        places?: Array<{ displayName: string; area: string; city: string; lat: number; lng: number }>;
      };
      setMapSearchResults(data.places ?? []);
    }
  };

  const handleCheckDuplicates = async () => {
    if (!masjidName.trim()) {
      setErrorMsg('Enter the Masjid Name first to check for existing registrations.');
      return;
    }
    setCheckingDupes(true);
    setErrorMsg(null);
    setAccessRestrictedMsg(null);
    try {
      const res = await fetch('/api/masjids/check-duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: masjidName, area, address, lat, lng }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: DuplicateMatch[] };
        setDuplicates(data.matches ?? []);
      }
    } finally {
      setCheckingDupes(false);
    }
  };

  const submitRegistration = async (
    requestType: 'new_masjid' | 'join_existing',
    existingMasjidId?: number
  ) => {
    setErrorMsg(null);
    setAccessRestrictedMsg(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/masjids/register', {
        method: 'POST',
        body: JSON.stringify({
          requestType,
          existingMasjidId,
          applicantRole,
          applicantMobile,
          pin: currentUser ? undefined : pin,
          masjidName,
          area,
          address,
          city,
          district,
          state: stateName,
          pincode,
          country,
          contactPhone,
          lat,
          lng,
        }),
      });

      const data = (await res.json()) as {
        code?: string;
        error?: string;
        message?: string;
        matches?: DuplicateMatch[];
        duplicateMasjid?: DuplicateMatch;
        sessionToken?: string;
        recoveryCode?: string;
        user?: UserProfile;
      };

      if (!res.ok) {
        if (data.code === 'ACCESS_RESTRICTED_MAX_MEMBERS') {
          setAccessRestrictedMsg(data.error || 'Access Restricted! Maximum 2 authorised members reached.');
          if (data.duplicateMasjid) setDuplicates([data.duplicateMasjid]);
          return;
        }
        if (data.code === 'DUPLICATE_MASJID_FOUND') {
          setDuplicates(data.matches || (data.duplicateMasjid ? [data.duplicateMasjid] : []));
          setErrorMsg(data.error || 'A similar Masjid already exists at this location.');
          return;
        }
        setErrorMsg(data.error || 'Submission failed. Please check all required fields.');
        return;
      }

      if (data.sessionToken) {
        setSessionToken(data.sessionToken);
      }
      setSuccessInfo({
        message:
          data.message ||
          'Masjid registration request submitted for Super Admin verification and approval.',
        userCode: data.user?.userCode,
        recoveryCode: data.recoveryCode,
      });
      onRegistered(data.message || 'Masjid registration submitted!', data.user);
    } catch {
      setErrorMsg('Network error while submitting Masjid registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-reg-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-4">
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
            <div className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="masjid-reg-title" className="truncate text-base font-bold text-slate-900 dark:text-white">
                Register a Masjid
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Max 2 authorised members · Super Admin verified
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {successInfo ? (
            <div className="space-y-4 py-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Request Submitted for Verification
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                {successInfo.message}
              </p>
              {successInfo.recoveryCode && (
                <div className="mx-auto max-w-sm rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 p-4 text-xs">
                  <p className="font-bold text-amber-800 dark:text-amber-300">
                    Your Account Created ({successInfo.userCode})
                  </p>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">
                    Save your 6-digit PIN Recovery Code:{' '}
                    <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                      {successInfo.recoveryCode}
                    </span>
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] rounded-2xl bg-emerald-600 px-8 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitRegistration('new_masjid');
              }}
              className="space-y-5"
            >
              {/* STRICT 2-MEMBER RESTRICTION ALERT */}
              {accessRestrictedMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-4"
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-rose-800 dark:text-rose-200 whitespace-pre-line">
                        {accessRestrictedMsg}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 1: APPLICANT ROLE & MOBILE */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  1. Your Masjid Role &amp; Account
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {ROLES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setApplicantRole(r.id)}
                      className={`rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                        applicantRole === r.id
                          ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{r.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {r.desc}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Applicant Mobile Number *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      required
                      placeholder="10-digit mobile number"
                      value={applicantMobile}
                      onChange={(e) => setApplicantMobile(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  {!currentUser && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        4-Digit Login PIN *
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        placeholder="Set or enter 4-digit PIN"
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm tracking-widest text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* STEP 2: MASJID DETAILS */}
              <section className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  2. Masjid Details
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Masjid Name *
                    </label>
                    <input
                      required
                      placeholder="e.g. Jama Masjid"
                      value={masjidName}
                      onChange={(e) => setMasjidName(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Area / Locality *
                    </label>
                    <input
                      required
                      placeholder="e.g. Wahed Nagar"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Full Address *
                    </label>
                    <input
                      required
                      placeholder="House/Plot No, Street, Landmark, Locality"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      City *
                    </label>
                    <input
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      District
                    </label>
                    <input
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      State
                    </label>
                    <input
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      PIN Code
                    </label>
                    <input
                      placeholder="e.g. 500060"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Country
                    </label>
                    <input
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Masjid Contact Number
                    </label>
                    <input
                      type="tel"
                      placeholder="Public Masjid contact number"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </section>

              {/* STEP 3: GPS & INTERACTIVE MAP PIN ADJUSTMENT */}
              <section className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    3. GPS Location &amp; Map Pin
                  </h3>
                  <button
                    type="button"
                    onClick={handleUseCurrentGps}
                    disabled={gpsBusy}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    <span>{gpsBusy ? 'Detecting GPS...' : 'Use Current GPS Location'}</span>
                  </button>
                </div>

                {/* Search place on map */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search area or address to move pin on map..."
                      value={mapQuery}
                      onChange={(e) => setMapQuery(e.target.value)}
                      className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSearchOnMap()}
                    className="min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-700 px-3.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Locate
                  </button>
                </div>

                {mapSearchResults.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                    {mapSearchResults.map((p, idx) => (
                      <button
                        key={`${p.lat}-${idx}`}
                        type="button"
                        onClick={() => {
                          setLat(Number(p.lat.toFixed(6)));
                          setLng(Number(p.lng.toFixed(6)));
                          if (p.area) setArea(p.area);
                          if (p.city) setCity(p.city);
                          setMapSearchResults([]);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                      >
                        <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate text-slate-800 dark:text-slate-100">
                          {p.displayName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Draggable Leaflet Map */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                  <div ref={mapContainerRef} className="h-52 w-full" />
                  <p className="bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Crosshair className="h-3.5 w-3.5 text-emerald-600" />
                    Tap map or drag the blue pin to adjust exact Masjid coordinates before submitting.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">Latitude</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={lat}
                      onChange={(e) => setLat(Number(e.target.value))}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">Longitude</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={lng}
                      onChange={(e) => setLng(Number(e.target.value))}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </section>

              {/* DUPLICATE MASJID CHECK PANEL */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Duplicate Masjid &amp; 2-Member Slot Check
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Checks Masjid Name + GPS + Area + Address before creating a duplicate.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCheckDuplicates()}
                    disabled={checkingDupes}
                    className="min-h-[36px] rounded-xl border border-emerald-300 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    {checkingDupes ? 'Checking...' : 'Check Existing Masjid'}
                  </button>
                </div>

                {duplicates.length > 0 && (
                  <div className="space-y-2">
                    {duplicates.map((d) => {
                      const isFull = d.slotsUsed >= d.slotsMax;
                      return (
                        <div
                          key={d.dbId}
                          className="rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {d.name} – {d.area}, {d.city}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {d.address} · {d.distanceMeters}m away · {d.matchReason}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-lg px-2 py-0.5 font-mono-tabular text-xs font-bold ${
                                isFull
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              }`}
                            >
                              Slots: {d.slotsUsed}/{d.slotsMax}
                            </span>
                          </div>

                          {isFull ? (
                            <p className="flex items-start gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                              <span>
                                Access Restricted! This Masjid already has 2/2 authorised members. A third member cannot register.
                              </span>
                            </p>
                          ) : (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void submitRegistration('join_existing', d.dbId)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <UserCheck className="h-4 w-4" />
                              <span>
                                Request Access to This Masjid ({d.slotsUsed}/{d.slotsMax} slots)
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 px-5 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Masjid Registration'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

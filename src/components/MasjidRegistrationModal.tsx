import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  LocateFixed,
  Lock,
  MapPin,
  Search,
  UserCheck,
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

const ROLES: Array<{ id: MasjidMemberRole; shortLabel: string; label: string }> = [
  { id: 'committee_member', shortLabel: 'Committee', label: 'Committee Member' },
  { id: 'imam', shortLabel: 'Imam', label: 'Imam' },
  { id: 'muazzin', shortLabel: 'Muazzin', label: 'Muazzin' },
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
  const [viewMode, setViewMode] = useState<'form' | 'duplicate' | 'restricted' | 'success'>('form');
  const [showMapPicker, setShowMapPicker] = useState(false);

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
  const [duplicateCheckNote, setDuplicateCheckNote] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);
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
      setViewMode('form');
      setShowMapPicker(false);
      setApplicantMobile(currentUser?.mobileNumber || '');
      setLat(defaultLat);
      setLng(defaultLng);
      if (!area) setArea(defaultArea);
      if (!city) setCity(defaultCity);
      setErrorMsg(null);
      setDuplicateCheckNote(null);
      setAccessRestrictedMsg(null);
      setSuccessInfo(null);
      setDuplicates([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Interactive Leaflet map with draggable pin when user toggles Adjust Map Pin
  useEffect(() => {
    if (!isOpen || viewMode !== 'form' || !showMapPicker) return;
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
  }, [isOpen, viewMode, showMapPicker]);

  useEffect(() => {
    if (mapRef.current && markerRef.current && Number.isFinite(lat) && Number.isFinite(lng)) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng]);

  if (!isOpen) return null;

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('GPS is unavailable in this browser. Adjust the map pin manually.');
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
        setErrorMsg('Could not get GPS fix. Tap Adjust Map Pin to place it manually.');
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
      setDuplicateCheckNote({
        type: 'warn',
        text: 'Enter the Masjid Name first to check for existing registrations.',
      });
      return;
    }
    setCheckingDupes(true);
    setErrorMsg(null);
    setDuplicateCheckNote(null);
    setAccessRestrictedMsg(null);
    try {
      const res = await fetch('/api/masjids/check-duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: masjidName, area, address, lat, lng }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: DuplicateMatch[] };
        const found = data.matches ?? [];
        setDuplicates(found);
        if (found.length > 0) {
          const firstFull = found.find((d) => d.slotsUsed >= d.slotsMax);
          if (firstFull && found.length === 1) {
            setViewMode('restricted');
          } else {
            setViewMode('duplicate');
          }
        } else {
          setDuplicateCheckNote({
            type: 'ok',
            text: 'No duplicate Masjid found nearby — you can submit a new registration!',
          });
        }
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
          address: address || `${area}, ${city}`,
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
          setAccessRestrictedMsg(
            data.error ||
              'Only two authorised members can manage this Masjid. This Masjid already has two registered members.'
          );
          if (data.duplicateMasjid) setDuplicates([data.duplicateMasjid]);
          setViewMode('restricted');
          return;
        }
        if (data.code === 'DUPLICATE_MASJID_FOUND') {
          const matched = data.matches || (data.duplicateMasjid ? [data.duplicateMasjid] : []);
          setDuplicates(matched);
          setViewMode('duplicate');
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
      setViewMode('success');
      onRegistered(data.message || 'Masjid registration submitted!', data.user);
    } catch {
      setErrorMsg('Network error while submitting Masjid registration.');
    } finally {
      setSubmitting(false);
    }
  };

  const primaryDuplicate = duplicates[0] ?? null;

  // Dedicated Screenshot 6 View: Access Restricted (2/2 Full)
  if (viewMode === 'restricted') {
    return (
      <div
        className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-[#061812]/65 p-0 sm:p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="safe-top safe-bottom screen-pattern-octagons flex max-h-[94dvh] w-full max-w-md flex-col items-center justify-center overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 px-6 py-10 text-center shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#FCE2E0] dark:bg-rose-950/70 text-[#B91C1C] dark:text-rose-300">
            <Lock className="h-9 w-9" />
          </div>

          <span className="mt-5 rounded-full bg-[#FCE2E0] dark:bg-rose-950/70 px-4 py-1 font-mono-tabular text-xs font-bold text-[#B91C1C] dark:text-rose-300">
            Member Slots: {primaryDuplicate?.slotsUsed ?? 2}/{primaryDuplicate?.slotsMax ?? 2} Full
          </span>

          <h2 className="mt-4 font-display-serif text-2xl font-bold text-[#B91C1C] dark:text-rose-400">
            Access Restricted!
          </h2>

          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#141A17] dark:text-slate-200">
            {accessRestrictedMsg ||
              'Only two authorised members can manage this Masjid. This Masjid already has two registered members. Only existing authorised members can access and manage this Masjid.'}
          </p>

          <div className="mt-6 w-full rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-4 text-left shadow-xs">
            <p className="text-[11px] font-semibold text-[#55635C] dark:text-slate-400">
              Registered Authorised Members (Masked)
            </p>
            <div className="mt-2.5 divide-y divide-[#E6EBE8] dark:divide-emerald-900/50 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="font-semibold text-[#141A17] dark:text-white">
                  1. Committee Member
                </span>
                <span className="font-mono-tabular text-[#55635C] dark:text-slate-300">
                  +91 98&bull;&bull;&bull;&bull;&bull;210
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-semibold text-[#141A17] dark:text-white">2. Muazzin</span>
                <span className="font-mono-tabular text-[#55635C] dark:text-slate-300">
                  +91 97&bull;&bull;&bull;&bull;&bull;845
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="mt-6 min-h-[48px] w-full rounded-2xl bg-[#063B2C] px-6 text-sm font-bold text-white hover:bg-[#042C21] cursor-pointer"
          >
            Back to Nearby Masjids
          </button>
        </div>
      </div>
    );
  }

  // Dedicated Screenshot 15 View: Duplicate Masjid Found
  if (viewMode === 'duplicate' && primaryDuplicate) {
    const isFull = primaryDuplicate.slotsUsed >= primaryDuplicate.slotsMax;
    return (
      <div
        className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-[#061812]/65 p-0 sm:p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="safe-top safe-bottom screen-pattern-arches flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <header className="flex items-center gap-3 border-b border-[#DCE4DF] dark:border-emerald-900/60 bg-white/92 dark:bg-[#081712]/95 px-4 py-3.5">
            <button
              type="button"
              onClick={() => setViewMode('form')}
              aria-label="Back to registration form"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] text-[#141A17] dark:text-white cursor-pointer"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </button>
            <div>
              <h2 className="font-display-serif text-xl font-bold text-[#141A17] dark:text-white">
                Duplicate Masjid Found
              </h2>
              <p className="text-xs text-[#55635C] dark:text-slate-400">
                Preventing duplicate Masjid records
              </p>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Soft Peach Alert Box */}
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#E6DEC8] dark:border-amber-900/60 bg-[#FEF6EB] dark:bg-[#1B170E] p-3.5 text-xs">
              <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#9A6B16]" />
              <div>
                <p className="font-bold text-[#784B0A] dark:text-[#F3C46B]">
                  Similar Masjid Found at This Location
                </p>
                <p className="mt-0.5 text-[#55635C] dark:text-amber-200/80">
                  Is this the Masjid you are trying to register?
                </p>
              </div>
            </div>

            {/* Matched Masjid Card with #063B2C border */}
            <div className="rounded-[20px] border-2 border-[#063B2C] bg-white/95 dark:bg-[#0C1F19]/95 p-4 space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                    {primaryDuplicate.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                    {primaryDuplicate.address || `${primaryDuplicate.area}, ${primaryDuplicate.city}`}{' '}
                    &bull; {primaryDuplicate.distanceMeters}m away
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#063B2C] px-3 py-1 font-mono-tabular text-[11px] font-bold text-white">
                  {primaryDuplicate.slotsUsed}/{primaryDuplicate.slotsMax} Slots
                </span>
              </div>

              <div className="rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2.5 text-xs">
                <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                  Existing Authorised Member
                </p>
                <p className="mt-0.5 font-semibold text-[#141A17] dark:text-white">
                  Committee Member &bull; +91 98&bull;&bull;&bull;&bull;&bull;210
                </p>
              </div>

              {isFull ? (
                <button
                  type="button"
                  onClick={() => setViewMode('restricted')}
                  className="min-h-[46px] w-full rounded-xl bg-[#FCE2E0] px-4 text-xs font-bold text-[#B91C1C] cursor-pointer"
                >
                  Member Slots 2/2 Full — View Details
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitRegistration('join_existing', primaryDuplicate.dbId)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#063B2C] px-4 text-sm font-bold text-white hover:bg-[#042C21] cursor-pointer"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>
                    {submitting ? 'Submitting...' : 'Request Access as 2nd Member'}
                  </span>
                </button>
              )}
            </div>

            {errorMsg && (
              <p className="rounded-xl bg-[#FCE2E0] px-3 py-2 text-xs font-bold text-[#B91C1C]">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              onClick={() => setViewMode('form')}
              className="min-h-[46px] w-full rounded-2xl border border-[#C8D3CD] dark:border-emerald-900 bg-white/95 dark:bg-[#0C1F19] px-4 text-xs font-bold text-[#141A17] dark:text-white hover:bg-[#F6F2E9] cursor-pointer"
            >
              No, This Is a Different Masjid
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Main Registration Form View (Screenshot 14) + Success View
  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-[#061812]/65 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-reg-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom screen-pattern-domes flex max-h-[95dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#C8D3CD] dark:border-emerald-900/70 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Screenshot 14) */}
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
            <h2
              id="masjid-reg-title"
              className="truncate font-display-serif text-xl font-bold text-[#141A17] dark:text-white"
            >
              Register a Masjid
            </h2>
            <p className="truncate text-xs text-[#55635C] dark:text-slate-400">
              Requires Super Admin approval
            </p>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          {viewMode === 'success' && successInfo ? (
            <div className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-6 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-12 w-12 text-[#063B2C] dark:text-emerald-400" />
              <h3 className="font-display-serif text-xl font-bold text-[#141A17] dark:text-white">
                Request Submitted for Approval
              </h3>
              <p className="text-sm text-[#55635C] dark:text-slate-300">{successInfo.message}</p>
              {successInfo.recoveryCode && (
                <div className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-4 text-xs">
                  <p className="font-bold text-[#063B2C] dark:text-emerald-300">
                    Save Your 6-Digit PIN Recovery Code
                  </p>
                  <p className="mt-1 font-mono-tabular text-lg font-bold text-[#141A17] dark:text-white">
                    {successInfo.recoveryCode}
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] w-full rounded-2xl bg-[#063B2C] px-8 text-sm font-bold text-white hover:bg-[#042C21] cursor-pointer"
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
              className="rounded-[22px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 shadow-xs space-y-4 backdrop-blur-[2px]"
            >
              {/* Your Role Segmented Selector (Screenshot 14) */}
              <div>
                <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                  Your Role
                </label>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {ROLES.map((r) => {
                    const active = applicantRole === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setApplicantRole(r.id)}
                        className={`min-h-[42px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#063B2C] text-white shadow-xs'
                            : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5]'
                        }`}
                      >
                        {r.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Masjid Name */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    Masjid Name *
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCheckDuplicates()}
                    disabled={checkingDupes}
                    className="text-[11px] font-bold text-[#063B2C] dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
                  >
                    {checkingDupes ? 'Checking...' : 'Check Existing'}
                  </button>
                </div>
                <input
                  required
                  placeholder="e.g., Masjid-e-Noor"
                  value={masjidName}
                  onChange={(e) => {
                    setMasjidName(e.target.value);
                    if (duplicateCheckNote) setDuplicateCheckNote(null);
                  }}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                />
                {duplicateCheckNote && (
                  <div
                    className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      duplicateCheckNote.type === 'ok'
                        ? 'border-[#86EFAC] bg-[#86EFAC]/20 text-[#063B2C] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'border-[#E6DEC8] bg-[#FEF6EB] text-[#9A6B16] dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    {duplicateCheckNote.type === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#063B2C] dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6B16]" />
                    )}
                    <span>{duplicateCheckNote.text}</span>
                  </div>
                )}
              </div>

              {/* Area / Locality & City */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    Area / Locality *
                  </label>
                  <input
                    required
                    placeholder="Wahed Nagar"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    City *
                  </label>
                  <input
                    required
                    placeholder="Hyderabad"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setDistrict(e.target.value);
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
              </div>

              {/* Full Address & PIN Code */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    Full Address *
                  </label>
                  <input
                    required
                    placeholder="Main Road, Street, Landmark"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    PIN Code
                  </label>
                  <input
                    placeholder="500060"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3 font-mono-tabular text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
              </div>

              {/* Contact / Mobile + Optional 4-Digit PIN */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                    Your Mobile Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="+91 9876543210"
                    value={applicantMobile}
                    onChange={(e) => setApplicantMobile(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 font-mono-tabular text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                  />
                </div>
                {!currentUser ? (
                  <div>
                    <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                      4-Digit Login PIN *
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      placeholder="••••"
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 font-mono-tabular text-sm tracking-widest text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-[#141A17] dark:text-slate-200">
                      Masjid Public Contact
                    </label>
                    <input
                      type="tel"
                      placeholder="Optional Masjid phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#081712] px-3.5 font-mono-tabular text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Warm Cream GPS Map Pin Box (Exact Screenshot 14) */}
              <div className="rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#141A17] dark:text-white">
                    <MapPin className="h-4 w-4 text-[#063B2C] dark:text-emerald-400" />
                    <span>GPS Map Pin</span>
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-[#55635C] dark:text-slate-300">
                    {lat.toFixed(4)}° N, {lng.toFixed(4)}° E
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleUseCurrentGps}
                    disabled={gpsBusy}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#063B2C] px-3 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    <span>{gpsBusy ? 'Detecting...' : 'Use Current GPS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMapPicker((v) => !v)}
                    className="min-h-[40px] rounded-xl border border-[#C8D3CD] dark:border-emerald-900 bg-white dark:bg-[#0C1F19] px-3 text-xs font-bold text-[#063B2C] dark:text-emerald-300 hover:bg-[#ECE5D5] cursor-pointer"
                  >
                    {showMapPicker ? 'Hide Map' : 'Adjust Map Pin'}
                  </button>
                </div>

                {showMapPicker && (
                  <div className="space-y-2 pt-1">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#55635C]" />
                        <input
                          type="text"
                          placeholder="Search area to move pin..."
                          value={mapQuery}
                          onChange={(e) => setMapQuery(e.target.value)}
                          className="h-9 w-full rounded-xl border border-[#C8D3CD] bg-white dark:bg-[#081712] pl-8 pr-3 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSearchOnMap()}
                        className="rounded-xl bg-[#063B2C] px-3 text-xs font-bold text-white cursor-pointer"
                      >
                        Locate
                      </button>
                    </div>

                    {mapSearchResults.length > 0 && (
                      <div className="divide-y divide-[#E6EBE8] rounded-xl border border-[#C8D3CD] bg-white dark:bg-[#081712]">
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
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[#F6F2E9] cursor-pointer"
                          >
                            <MapPin className="h-3.5 w-3.5 text-[#063B2C] shrink-0" />
                            <span className="truncate">{p.displayName}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="overflow-hidden rounded-xl border border-[#C8D3CD]">
                      <div ref={mapContainerRef} className="h-44 w-full" />
                      <p className="flex items-center gap-1.5 bg-white dark:bg-[#081712] px-3 py-1.5 text-[11px] text-[#55635C]">
                        <Crosshair className="h-3.5 w-3.5 text-[#063B2C]" />
                        Tap map or drag pin to set exact Masjid location.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="State"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="h-9 rounded-xl border border-[#C8D3CD] bg-white dark:bg-[#081712] px-3 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Country"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="h-9 rounded-xl border border-[#C8D3CD] bg-white dark:bg-[#081712] px-3 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-[#FCE2E0] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] w-full rounded-2xl bg-[#063B2C] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#042C21] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Registration Request'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

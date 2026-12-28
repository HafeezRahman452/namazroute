import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  FileText,
  History,
  LayoutDashboard,
  LocateFixed,
  MapPin,
  Megaphone,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  MasjidMemberSummary,
  MasjidRecord,
  PrayerName,
} from '../types/masjid';
import { formatTime12h, PRAYERS } from '../utils/time';

interface MasjidDashboardData {
  masjid: MasjidRecord;
  loggedInRole: string;
  allowedPermissions: string[];
  slotsUsed: number;
  slotsMax: number;
  members: MasjidMemberSummary[];
  timingHistory: Array<{
    id: number;
    prayerName: string;
    oldAzaan: string;
    oldJamaat: string;
    newAzaan: string;
    newJamaat: string;
    changedByEmail: string;
    changedByRole: string;
    changedAt: string;
  }>;
  taraweehProgress: Array<{
    id: number;
    progressDate: string;
    paraNumber: number;
    completedParas: number;
    remainingParas: number;
    notes: string;
    updatedBy: string;
  }>;
  pendingReports: Array<{
    id: number;
    prayerName: string;
    suggestedAzaan: string;
    suggestedJamaat: string;
    notes: string;
    reportedByEmail: string;
  }>;
}

type SectionId =
  | 'dashboard'
  | 'profile'
  | 'location'
  | 'prayer_timings'
  | 'taraweeh'
  | 'eid_prayer'
  | 'events'
  | 'madarsa'
  | 'ramadan_iftar'
  | 'jumuah'
  | 'janaza'
  | 'notices'
  | 'facilities'
  | 'members_settings';

interface MasjidAdminDashboardModalProps {
  isOpen: boolean;
  masjidId: number | null;
  onClose: () => void;
  onDataChanged: () => void;
}

const FACILITY_OPTIONS = [
  'Wudu Area',
  'Drinking Water',
  'Washroom',
  'Parking',
  "Women's Prayer Area",
  'Wheelchair Access',
  'Daily Madarsa',
  'Air Conditioned Hall',
];

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MADARSA_SUBJECTS = ['Quran', 'Qaida', 'Tajweed', 'Islamic Studies', 'Hifz', 'Urdu / Deeniyat'];

const NAV_ITEMS: Array<{
  id: SectionId;
  label: string;
  permKey: string | null;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', permKey: null, icon: LayoutDashboard },
  { id: 'profile', label: 'My Masjid', permKey: 'profile', icon: Building2 },
  { id: 'location', label: 'Manage Location', permKey: 'location', icon: MapPin },
  { id: 'prayer_timings', label: 'Prayer Timings', permKey: 'prayer_timings', icon: Clock },
  { id: 'taraweeh', label: 'Taraweeh', permKey: 'taraweeh', icon: Moon },
  { id: 'eid_prayer', label: 'Eid Prayer', permKey: 'eid_prayer', icon: Sparkles },
  { id: 'events', label: 'Masjid Events', permKey: 'events', icon: CalendarDays },
  { id: 'madarsa', label: 'Daily Madarsa', permKey: 'madarsa', icon: BookOpen },
  { id: 'ramadan_iftar', label: 'Ramadan & Iftar', permKey: 'ramadan_iftar', icon: Calendar },
  { id: 'jumuah', label: "Jumu'ah Timings", permKey: 'jumuah', icon: Calendar },
  { id: 'janaza', label: 'Janaza Info', permKey: 'janaza', icon: FileText },
  { id: 'notices', label: 'Notices', permKey: 'notices', icon: Megaphone },
  { id: 'facilities', label: 'Masjid Facilities', permKey: 'facilities', icon: Wrench },
  { id: 'members_settings', label: 'Member Settings', permKey: 'members_settings', icon: Users },
];

export const MasjidAdminDashboardModal: React.FC<MasjidAdminDashboardModalProps> = ({
  isOpen,
  masjidId,
  onClose,
  onDataChanged,
}) => {
  const [data, setData] = useState<MasjidDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState<SectionId>('dashboard');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'eid' | 'event' | 'janaza' | 'notice';
    id: number;
    label: string;
  } | null>(null);

  // Profile Form State
  const [profName, setProfName] = useState('');
  const [profArea, setProfArea] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profCity, setProfCity] = useState('');
  const [profDistrict, setProfDistrict] = useState('');
  const [profState, setProfState] = useState('');
  const [profPincode, setProfPincode] = useState('');
  const [profCountry, setProfCountry] = useState('India');
  const [profLandmark, setProfLandmark] = useState('');
  const [profPhone, setProfPhone] = useState('');

  // Location Form State
  const [locLat, setLocLat] = useState('');
  const [locLng, setLocLng] = useState('');
  const [locRoad, setLocRoad] = useState('');

  // Prayer Timings State (all 5 prayers)
  const [timingDraft, setTimingDraft] = useState<
    Record<PrayerName, { azaan: string; jamaat: string }>
  >({
    Fajr: { azaan: '05:15', jamaat: '05:45' },
    Zohar: { azaan: '13:00', jamaat: '13:15' },
    Asr: { azaan: '16:45', jamaat: '17:00' },
    Maghrib: { azaan: '18:20', jamaat: '18:25' },
    Isha: { azaan: '19:45', jamaat: '20:15' },
  });
  const [scheduleType, setScheduleType] = useState<'daily' | 'weekly' | 'temporary'>('daily');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [timingRemarks, setTimingRemarks] = useState('');

  // Taraweeh Form State
  const [tarStartDate, setTarStartDate] = useState('');
  const [tarTime, setTarTime] = useState('20:30');
  const [tarJamaatTime, setTarJamaatTime] = useState('20:15');
  const [tarImam, setTarImam] = useState('');
  const [tarTotalParas, setTarTotalParas] = useState(30);
  const [tarTodayPara, setTarTodayPara] = useState(1);
  const [tarCompletedParas, setTarCompletedParas] = useState(1);
  const [tarExpectedDate, setTarExpectedDate] = useState('');
  const [tarNotes, setTarNotes] = useState('');

  // Eid Venue Form State
  const [eidType, setEidType] = useState<'Eid-ul-Fitr' | 'Eid-ul-Adha'>('Eid-ul-Fitr');
  const [eidVenueType, setEidVenueType] = useState<'Masjid' | 'Eidgah' | 'Open Ground' | 'Other'>(
    'Masjid'
  );
  const [eidVenueName, setEidVenueName] = useState('');
  const [eidVenueAddress, setEidVenueAddress] = useState('');
  const [eidDate, setEidDate] = useState('');
  const [eidTime, setEidTime] = useState('07:30');
  const [eidLat, setEidLat] = useState('');
  const [eidLng, setEidLng] = useState('');
  const [eidContact, setEidContact] = useState('');
  const [eidInstructions, setEidInstructions] = useState('');

  // Event Form State (TEXT-ONLY)
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evStart, setEvStart] = useState('20:30');
  const [evEnd, setEvEnd] = useState('21:30');
  const [evDesc, setEvDesc] = useState('');
  const [evExtra, setEvExtra] = useState('');

  // Madarsa Form State
  const [madName, setMadName] = useState('Daily Madarsa');
  const [madStart, setMadStart] = useState('17:00');
  const [madEnd, setMadEnd] = useState('18:30');
  const [madDays, setMadDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ]);
  const [madSubjects, setMadSubjects] = useState<string[]>(['Quran', 'Qaida', 'Tajweed']);
  const [madTeacher, setMadTeacher] = useState('');
  const [madContact, setMadContact] = useState('');
  const [madNotes, setMadNotes] = useState('');
  const [madActive, setMadActive] = useState(true);

  // Ramadan Form State
  const [ramSehri, setRamSehri] = useState('05:00');
  const [ramIftar, setRamIftar] = useState('18:25');

  // Jumuah Form State
  const [jumKhutbah, setJumKhutbah] = useState('13:00');
  const [jumFirst, setJumFirst] = useState('13:30');
  const [jumSecond, setJumSecond] = useState('');
  const [jumAdditional, setJumAdditional] = useState('');
  const [jumRemarks, setJumRemarks] = useState('');

  // Janaza Form State
  const [janDate, setJanDate] = useState('');
  const [janTime, setJanTime] = useState('13:45');
  const [janLocation, setJanLocation] = useState('');
  const [janDetails, setJanDetails] = useState('');

  // Notice Form State (TEXT-ONLY)
  const [notCategory, setNotCategory] = useState('Community Announcement');
  const [notTitle, setNotTitle] = useState('');
  const [notBody, setNotBody] = useState('');
  const [notExpiry, setNotExpiry] = useState('');

  // Facilities State
  const [facilitiesDraft, setFacilitiesDraft] = useState<string[]>([]);

  const hydrateFromData = useCallback((d: MasjidDashboardData) => {
    const m = d.masjid;
    setProfName(m.name || '');
    setProfArea(m.area || '');
    setProfAddress(m.address || '');
    setProfCity(m.city || '');
    setProfDistrict(m.district || '');
    setProfState(m.state || '');
    setProfPincode(m.pincode || '');
    setProfCountry(m.country || 'India');
    setProfLandmark(m.landmark || '');
    setProfPhone(m.contactPhone || '');

    setLocLat(String(m.lat ?? ''));
    setLocLng(String(m.lng ?? ''));
    setLocRoad(m.roadName || '');

    setTimingDraft({
      Fajr: { azaan: m.timings.Fajr?.azaan || '05:15', jamaat: m.timings.Fajr?.jamaat || '05:45' },
      Zohar: { azaan: m.timings.Zohar?.azaan || '13:00', jamaat: m.timings.Zohar?.jamaat || '13:15' },
      Asr: { azaan: m.timings.Asr?.azaan || '16:45', jamaat: m.timings.Asr?.jamaat || '17:00' },
      Maghrib: {
        azaan: m.timings.Maghrib?.azaan || '18:20',
        jamaat: m.timings.Maghrib?.jamaat || '18:25',
      },
      Isha: { azaan: m.timings.Isha?.azaan || '19:45', jamaat: m.timings.Isha?.jamaat || '20:15' },
    });

    if (m.taraweeh) {
      setTarStartDate(m.taraweeh.startDate || '');
      setTarTime(m.taraweeh.taraweehTime || '20:30');
      setTarJamaatTime(m.taraweeh.jamaatTime || '20:15');
      setTarImam(m.taraweeh.imamName || '');
      setTarTotalParas(m.taraweeh.totalParas || 30);
      setTarTodayPara(m.taraweeh.todayPara || 1);
      setTarCompletedParas(m.taraweeh.completedParas || 0);
      setTarExpectedDate(m.taraweeh.expectedCompletionDate || '');
      setTarNotes(m.taraweeh.notes || '');
    }

    setEidVenueName(m.name || '');
    setEidVenueAddress(m.address || `${m.area}, ${m.city}`);
    setEidLat(String(m.lat ?? ''));
    setEidLng(String(m.lng ?? ''));
    setEidContact(m.contactPhone || '');

    if (m.madarsa) {
      setMadName(m.madarsa.madarsaName || 'Daily Madarsa');
      setMadStart(m.madarsa.startTime || '17:00');
      setMadEnd(m.madarsa.endTime || '18:30');
      setMadDays(Array.isArray(m.madarsa.operatingDays) ? m.madarsa.operatingDays : []);
      setMadSubjects(Array.isArray(m.madarsa.subjects) ? m.madarsa.subjects : []);
      setMadTeacher(m.madarsa.teacherName || '');
      setMadContact(m.madarsa.contactNumber || '');
      setMadNotes(m.madarsa.notes || '');
      setMadActive(m.madarsa.isActive !== false);
    }

    setRamSehri(m.ramadanSehri || '05:00');
    setRamIftar(m.ramadanIftar || '18:25');

    setJumKhutbah(m.jumuahDetails?.khutbahTime || m.jumuahKhutbah || '13:00');
    setJumFirst(m.jumuahDetails?.firstJamaat || m.jumuahJamaat || '13:30');
    setJumSecond(m.jumuahDetails?.secondJamaat || '');
    setJumAdditional(m.jumuahDetails?.additionalJamaat || '');
    setJumRemarks(m.jumuahDetails?.remarks || '');

    setJanLocation(m.name || '');
    setFacilitiesDraft(Array.isArray(m.facilities) ? m.facilities : []);
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!masjidId) return;
    setLoading(true);
    setBanner(null);
    try {
      const res = await authFetch(`/api/masjid-admin/${masjidId}/dashboard`);
      const body = (await res.json().catch(() => ({}))) as MasjidDashboardData & { error?: string };
      if (!res.ok) {
        setBanner({ type: 'error', text: body.error || 'Could not load Masjid Admin Dashboard.' });
        return;
      }
      setData(body);
      hydrateFromData(body);
    } catch {
      setBanner({ type: 'error', text: 'Network error while loading Masjid Dashboard.' });
    } finally {
      setLoading(false);
    }
  }, [masjidId, hydrateFromData]);

  useEffect(() => {
    if (isOpen && masjidId) {
      setSection('dashboard');
      void loadDashboard();
    }
  }, [isOpen, masjidId, loadDashboard]);

  if (!isOpen || !masjidId) return null;

  const canAccess = (permKey: string | null) => {
    if (!permKey) return true;
    if (!data) return false;
    if (data.loggedInRole === 'super_admin') return true;
    return data.allowedPermissions.includes(permKey);
  };

  const visibleNav = NAV_ITEMS.filter((item) => canAccess(item.permKey));

  const runSave = async (url: string, method: 'PUT' | 'POST' | 'DELETE', payload?: unknown) => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await authFetch(url, {
        method,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setBanner({ type: 'error', text: json.error || 'Action failed. Please check your input.' });
        return false;
      }
      setBanner({ type: 'success', text: json.message || 'Saved successfully!' });
      onDataChanged();
      await loadDashboard();
      return true;
    } catch {
      setBanner({ type: 'error', text: 'Network error. Please try again.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const { type, id } = pendingDelete;
    const pathMap = {
      eid: `/api/masjid-admin/${masjidId}/eid-venues/${id}`,
      event: `/api/masjid-admin/${masjidId}/events/${id}`,
      janaza: `/api/masjid-admin/${masjidId}/janaza/${id}`,
      notice: `/api/masjid-admin/${masjidId}/notices/${id}`,
    };
    setPendingDelete(null);
    await runSave(pathMap[type], 'DELETE');
  };

  const handleUseDeviceGps = () => {
    if (!navigator.geolocation) {
      setBanner({ type: 'error', text: 'Device GPS is unavailable in this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocLat(pos.coords.latitude.toFixed(6));
        setLocLng(pos.coords.longitude.toFixed(6));
        setBanner({ type: 'success', text: 'Captured current GPS coordinates. Tap Save Location to apply.' });
      },
      () => setBanner({ type: 'error', text: 'Could not read GPS. Enter coordinates manually.' }),
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const roleLabel = (r?: string) => {
    if (r === 'super_admin') return 'Super Admin';
    if (r === 'committee_member') return 'Committee Member';
    if (r === 'imam') return 'Imam';
    if (r === 'muazzin') return 'Muazzin';
    return r || 'Member';
  };

  return (
    <div
      className="fixed inset-0 z-[1080] flex items-center justify-center bg-slate-900/65 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-admin-dash-title"
    >
      <div className="safe-top safe-bottom flex h-full sm:h-[94dvh] w-full max-w-6xl flex-col overflow-hidden sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl">
        {/* TOP HEADER SUMMARY BAR */}
        <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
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
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="masjid-admin-dash-title"
                    className="truncate text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                  >
                    {data ? data.masjid.name : 'Masjid Management Dashboard'}
                  </h2>
                  {data && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {roleLabel(data.loggedInRole)}
                    </span>
                  )}
                  {data && (
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono-tabular text-xs font-bold text-slate-700 dark:text-slate-200">
                      Member Slots: {data.slotsUsed}/{data.slotsMax}
                    </span>
                  )}
                </div>
                {data && (
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {data.masjid.address || `${data.masjid.area}, ${data.masjid.city}`} · Status:{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {data.masjid.isVerified ? 'Verified' : 'Pending Verification'}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadDashboard()}
                aria-label="Refresh dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Masjid Dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* BODY: SIDEBAR NAV + MAIN PANEL */}
        <div className="flex flex-1 flex-col lg:flex-row overflow-hidden">
          {/* Navigation Menu */}
          <aside className="flex lg:w-60 shrink-0 gap-1 overflow-x-auto lg:flex-col lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setBanner(null);
                  }}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Content Area */}
          <main className="flex-1 overflow-y-auto p-5 space-y-5">
            {banner && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                  banner.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {banner.type === 'success' ? (
                  <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4.5 w-4.5 shrink-0" />
                )}
                <span>{banner.text}</span>
              </div>
            )}

            {/* Inline Delete Confirmation Box */}
            {pendingDelete && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-4">
                <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
                  Confirm delete: &ldquo;{pendingDelete.label}&rdquo;? This cannot be undone.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmDelete()}
                    className="min-h-[38px] rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Yes, Delete
                  </button>
                </div>
              </div>
            )}

            {loading && !data ? (
              <div className="py-12 text-center text-sm font-semibold text-slate-500">
                Loading Masjid dashboard...
              </div>
            ) : !data ? null : (
              <>
                {/* 1. DASHBOARD OVERVIEW */}
                {section === 'dashboard' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs font-semibold text-slate-500">Today&apos;s Timings</p>
                        <div className="mt-2 space-y-1 text-xs">
                          {PRAYERS.map((p) => (
                            <div key={p} className="flex justify-between">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">{p}</span>
                              <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                                {data.masjid.timings[p]?.jamaat
                                  ? formatTime12h(data.masjid.timings[p].jamaat!)
                                  : 'Not Set'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                        <p className="text-xs font-semibold text-slate-500">Taraweeh &amp; Para Progress</p>
                        {data.masjid.taraweeh ? (
                          <>
                            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                              Para {data.masjid.taraweeh.todayPara} / {data.masjid.taraweeh.totalParas}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Completed: {data.masjid.taraweeh.completedParas} · Remaining:{' '}
                              {data.masjid.taraweeh.remainingParas}
                            </p>
                            <p className="text-xs text-slate-500">
                              Time: {formatTime12h(data.masjid.taraweeh.taraweehTime)}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-slate-500">Not configured yet.</p>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
                        <p className="text-xs font-semibold text-slate-500">Active Records</p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Upcoming Events:{' '}
                          <strong className="font-mono-tabular">{data.masjid.events?.length ?? 0}</strong>
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Eid Venues:{' '}
                          <strong className="font-mono-tabular">{data.masjid.eidVenues?.length ?? 0}</strong>
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Active Notices:{' '}
                          <strong className="font-mono-tabular">{data.masjid.notices?.length ?? 0}</strong>
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Daily Madarsa:{' '}
                          <strong>{data.masjid.madarsa?.isActive ? 'Active' : 'Not Set'}</strong>
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold">
                          Pending User Reports: {data.pendingReports.length}
                        </p>
                      </div>
                    </div>

                    {data.pendingReports.length > 0 && (
                      <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-2">
                        <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                          Pending Timing Correction Reports ({data.pendingReports.length})
                        </h3>
                        {data.pendingReports.map((rep) => (
                          <div
                            key={rep.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 p-3 text-xs border border-amber-200/70 dark:border-slate-800"
                          >
                            <div>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {rep.prayerName}
                              </span>{' '}
                              — Suggested Azaan {formatTime12h(rep.suggestedAzaan)} / Jamaat{' '}
                              {formatTime12h(rep.suggestedJamaat)}
                              {rep.notes ? ` · "${rep.notes}"` : ''}
                            </div>
                            <button
                              type="button"
                              onClick={() => setSection('prayer_timings')}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white cursor-pointer"
                            >
                              Update in Timings
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 2. MY MASJID PROFILE */}
                {section === 'profile' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/profile`, 'PUT', {
                        name: profName,
                        area: profArea,
                        address: profAddress,
                        city: profCity,
                        district: profDistrict,
                        state: profState,
                        pincode: profPincode,
                        country: profCountry,
                        landmark: profLandmark,
                        contactPhone: profPhone,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      My Masjid Profile &amp; Address
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Masjid Name *
                        </label>
                        <input
                          required
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Area / Locality *
                        </label>
                        <input
                          required
                          value={profArea}
                          onChange={(e) => setProfArea(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Full Address *
                        </label>
                        <input
                          required
                          value={profAddress}
                          onChange={(e) => setProfAddress(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          City
                        </label>
                        <input
                          value={profCity}
                          onChange={(e) => setProfCity(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          District
                        </label>
                        <input
                          value={profDistrict}
                          onChange={(e) => setProfDistrict(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          State
                        </label>
                        <input
                          value={profState}
                          onChange={(e) => setProfState(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          PIN Code
                        </label>
                        <input
                          value={profPincode}
                          onChange={(e) => setProfPincode(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Country
                        </label>
                        <input
                          value={profCountry}
                          onChange={(e) => setProfCountry(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Landmark
                        </label>
                        <input
                          value={profLandmark}
                          onChange={(e) => setProfLandmark(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Masjid Contact Phone
                        </label>
                        <input
                          value={profPhone}
                          onChange={(e) => setProfPhone(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>{saving ? 'Saving...' : 'Save Masjid Profile'}</span>
                    </button>
                  </form>
                )}

                {/* 3. MANAGE GPS LOCATION */}
                {section === 'location' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/location`, 'PUT', {
                        lat: Number(locLat),
                        lng: Number(locLng),
                        roadName: locRoad,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Manage Masjid GPS Coordinates
                        </h3>
                        <p className="text-xs text-slate-500">
                          Timezone is automatically inferred for accurate local event expiry.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleUseDeviceGps}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                      >
                        <LocateFixed className="h-4 w-4" />
                        <span>Use Current GPS</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Latitude *
                        </label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={locLat}
                          onChange={(e) => setLocLat(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Longitude *
                        </label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={locLng}
                          onChange={(e) => setLocLng(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Road / Street Name
                        </label>
                        <input
                          value={locRoad}
                          onChange={(e) => setLocRoad(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Crosshair className="h-4 w-4" />
                      <span>{saving ? 'Updating...' : 'Save GPS Location'}</span>
                    </button>
                  </form>
                )}

                {/* 4. PRAYER TIMINGS (SEPARATE AZAAN & JAMAAT + AUDIT HISTORY) */}
                {section === 'prayer_timings' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void runSave(`/api/masjid-admin/${masjidId}/timings`, 'PUT', {
                          timings: timingDraft,
                          scheduleType,
                          effectiveDate,
                          remarks: timingRemarks,
                        });
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Update 5 Daily Prayer Timings (Azaan &amp; Jamaat)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Changes publish immediately to all users and are recorded in the timing audit trail.
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        {PRAYERS.map((p) => (
                          <div
                            key={p}
                            className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 sm:grid-cols-3 sm:items-center"
                          >
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {p === 'Asr' ? 'Asar' : p}
                            </div>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              <span>Azaan Time ({formatTime12h(timingDraft[p].azaan)})</span>
                              <input
                                type="time"
                                required
                                value={timingDraft[p].azaan}
                                onChange={(e) =>
                                  setTimingDraft((prev) => ({
                                    ...prev,
                                    [p]: { ...prev[p], azaan: e.target.value },
                                  }))
                                }
                                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono-tabular text-sm font-semibold"
                              />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <span>Jamaat Time ({formatTime12h(timingDraft[p].jamaat)})</span>
                              <input
                                type="time"
                                required
                                value={timingDraft[p].jamaat}
                                onChange={(e) =>
                                  setTimingDraft((prev) => ({
                                    ...prev,
                                    [p]: { ...prev[p], jamaat: e.target.value },
                                  }))
                                }
                                className="h-11 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/40 px-3 font-mono-tabular text-sm font-bold text-emerald-900 dark:text-emerald-300"
                              />
                            </label>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                            Schedule Type
                          </label>
                          <select
                            value={scheduleType}
                            onChange={(e) =>
                              setScheduleType(e.target.value as 'daily' | 'weekly' | 'temporary')
                            }
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          >
                            <option value="daily">Daily Schedule</option>
                            <option value="weekly">Weekly Schedule</option>
                            <option value="temporary">Temporary / Seasonal</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                            Effective Date (Optional)
                          </label>
                          <input
                            type="date"
                            value={effectiveDate}
                            onChange={(e) => setEffectiveDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                            Remarks (Optional)
                          </label>
                          <input
                            placeholder="e.g. Summer shift"
                            value={timingRemarks}
                            onChange={(e) => setTimingRemarks(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="h-4.5 w-4.5" />
                        <span>{saving ? 'Saving Timings...' : 'Save & Publish Prayer Timings'}</span>
                      </button>
                    </form>

                    {/* Timing Audit History */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        <History className="h-4 w-4 text-emerald-600" />
                        <span>Recent Timing Change History</span>
                      </h4>
                      {data.timingHistory.length === 0 ? (
                        <p className="text-xs text-slate-500">No timing updates logged yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                              <tr>
                                <th className="py-2 pr-3">Prayer</th>
                                <th className="py-2 pr-3">Previous</th>
                                <th className="py-2 pr-3">Updated</th>
                                <th className="py-2">Updated By</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {data.timingHistory.slice(0, 12).map((h) => (
                                <tr key={h.id}>
                                  <td className="py-2 pr-3 font-semibold">{h.prayerName}</td>
                                  <td className="py-2 pr-3 font-mono-tabular text-slate-500">
                                    {h.oldAzaan ? formatTime12h(h.oldAzaan) : '—'} /{' '}
                                    {h.oldJamaat ? formatTime12h(h.oldJamaat) : '—'}
                                  </td>
                                  <td className="py-2 pr-3 font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                                    {formatTime12h(h.newAzaan)} / {formatTime12h(h.newJamaat)}
                                  </td>
                                  <td className="py-2 text-slate-500">{h.changedByRole}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 5. TARAWEEH MANAGEMENT & DAILY PARA PROGRESS */}
                {section === 'taraweeh' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void runSave(`/api/masjid-admin/${masjidId}/taraweeh`, 'PUT', {
                          startDate: tarStartDate,
                          taraweehTime: tarTime,
                          jamaatTime: tarJamaatTime,
                          imamName: tarImam,
                          totalParas: tarTotalParas,
                          todayPara: tarTodayPara,
                          completedParas: tarCompletedParas,
                          expectedCompletionDate: tarExpectedDate,
                          notes: tarNotes,
                        });
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Taraweeh Schedule &amp; Daily Para Progress
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Start Date</label>
                          <input
                            type="date"
                            value={tarStartDate}
                            onChange={(e) => setTarStartDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Isha Jamaat Time</label>
                          <input
                            type="time"
                            value={tarJamaatTime}
                            onChange={(e) => setTarJamaatTime(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-700">Taraweeh Start Time</label>
                          <input
                            type="time"
                            value={tarTime}
                            onChange={(e) => setTarTime(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/30 px-3 font-mono-tabular text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Imam / Hafiz Name</label>
                          <input
                            placeholder="e.g. Hafiz Maulana Abdul Rahman"
                            value={tarImam}
                            onChange={(e) => setTarImam(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Total Paras</label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={tarTotalParas}
                            onChange={(e) => setTarTotalParas(Number(e.target.value))}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-700">Today&apos;s Para</label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={tarTodayPara}
                            onChange={(e) => setTarTodayPara(Number(e.target.value))}
                            className="mt-1 h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 font-mono-tabular text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Completed Paras</label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={tarCompletedParas}
                            onChange={(e) => setTarCompletedParas(Number(e.target.value))}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Remaining Paras</label>
                          <input
                            disabled
                            value={Math.max(0, tarTotalParas - tarCompletedParas)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/50 px-3 font-mono-tabular text-sm font-bold text-slate-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Expected Khatam Date
                          </label>
                          <input
                            type="date"
                            value={tarExpectedDate}
                            onChange={(e) => setTarExpectedDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-slate-600">Notes</label>
                          <input
                            placeholder="e.g. Khatam-e-Quran Dua on 27th Night"
                            value={tarNotes}
                            onChange={(e) => setTarNotes(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        <span>{saving ? 'Updating...' : 'Save Taraweeh & Log Daily Para'}</span>
                      </button>
                    </form>

                    {data.taraweehProgress.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                        <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          Daily Para Progress Log
                        </h4>
                        <div className="space-y-1.5 text-xs">
                          {data.taraweehProgress.slice(0, 8).map((p) => (
                            <div
                              key={p.id}
                              className="flex justify-between rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2"
                            >
                              <span className="font-mono-tabular font-semibold">{p.progressDate}</span>
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                Para {p.paraNumber} ({p.completedParas} done · {p.remainingParas} left)
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 6. EID PRAYER VENUES */}
                {section === 'eid_prayer' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await runSave(`/api/masjid-admin/${masjidId}/eid-venues`, 'POST', {
                          eidType,
                          venueType: eidVenueType,
                          venueName: eidVenueName,
                          venueAddress: eidVenueAddress,
                          eidDate,
                          prayerTime: eidTime,
                          lat: Number(eidLat),
                          lng: Number(eidLng),
                          contactNumber: eidContact,
                          instructions: eidInstructions,
                        });
                        if (ok) {
                          setEidInstructions('');
                        }
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Add Eid Prayer Venue (Supports Multiple Venues &amp; Eidgahs)
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Eid Type</label>
                          <select
                            value={eidType}
                            onChange={(e) =>
                              setEidType(e.target.value as 'Eid-ul-Fitr' | 'Eid-ul-Adha')
                            }
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          >
                            <option value="Eid-ul-Fitr">Eid-ul-Fitr</option>
                            <option value="Eid-ul-Adha">Eid-ul-Adha</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Venue Type</label>
                          <select
                            value={eidVenueType}
                            onChange={(e) =>
                              setEidVenueType(
                                e.target.value as 'Masjid' | 'Eidgah' | 'Open Ground' | 'Other'
                              )
                            }
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          >
                            <option value="Masjid">Masjid</option>
                            <option value="Eidgah">Eidgah</option>
                            <option value="Open Ground">Open Ground</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Venue Name *</label>
                          <input
                            required
                            value={eidVenueName}
                            onChange={(e) => setEidVenueName(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Venue Address *</label>
                          <input
                            required
                            value={eidVenueAddress}
                            onChange={(e) => setEidVenueAddress(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Eid Date *</label>
                          <input
                            type="date"
                            required
                            value={eidDate}
                            onChange={(e) => setEidDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-700">Prayer Time *</label>
                          <input
                            type="time"
                            required
                            value={eidTime}
                            onChange={(e) => setEidTime(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 font-mono-tabular text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Contact Number</label>
                          <input
                            value={eidContact}
                            onChange={(e) => setEidContact(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Instructions</label>
                          <input
                            placeholder="e.g. Bring Janamaz, arrive 20 mins early"
                            value={eidInstructions}
                            onChange={(e) => setEidInstructions(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Add Eid Prayer Venue</span>
                      </button>
                    </form>

                    {/* Existing Eid Venues */}
                    <div className="space-y-2">
                      {(data.masjid.eidVenues ?? []).map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                        >
                          <div className="text-xs">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {v.eidType} · {v.venueName} ({v.venueType})
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              Date: {v.eidDate} · Prayer Time:{' '}
                              <strong className="text-emerald-700 dark:text-emerald-400">
                                {formatTime12h(v.prayerTime)}
                              </strong>
                            </p>
                            <p className="text-slate-500">{v.venueAddress}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({ type: 'eid', id: v.id, label: v.venueName })
                            }
                            aria-label={`Delete ${v.venueName}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 7. MASJID EVENTS (TEXT-ONLY, AUTO-EXPIRING) */}
                {section === 'events' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await runSave(`/api/masjid-admin/${masjidId}/events`, 'POST', {
                          title: evTitle,
                          eventDate: evDate,
                          startTime: evStart,
                          endTime: evEnd,
                          description: evDesc,
                          additionalInfo: evExtra,
                        });
                        if (ok) {
                          setEvTitle('');
                          setEvDate('');
                          setEvDesc('');
                          setEvExtra('');
                        }
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Publish Masjid Event (Text-Only)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Events are strictly text-only (no images) and are automatically deleted by the
                          backend after the event date passes in this Masjid&apos;s local timezone.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Event Title *</label>
                          <input
                            required
                            placeholder="e.g. Weekly Bayan & Islahi Majlis"
                            value={evTitle}
                            onChange={(e) => setEvTitle(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Event Date *</label>
                          <input
                            type="date"
                            required
                            value={evDate}
                            onChange={(e) => setEvDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">Start *</label>
                            <input
                              type="time"
                              required
                              value={evStart}
                              onChange={(e) => setEvStart(e.target.value)}
                              className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono-tabular text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">End</label>
                            <input
                              type="time"
                              value={evEnd}
                              onChange={(e) => setEvEnd(e.target.value)}
                              className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono-tabular text-sm"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Description *</label>
                          <textarea
                            required
                            rows={3}
                            placeholder="Event details, speaker name, topic..."
                            value={evDesc}
                            onChange={(e) => setEvDesc(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">
                            Additional Information (Optional)
                          </label>
                          <input
                            placeholder="e.g. Separate arrangement for sisters"
                            value={evExtra}
                            onChange={(e) => setEvExtra(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Publish Text-Only Event</span>
                      </button>
                    </form>

                    <div className="space-y-2">
                      {(data.masjid.events ?? []).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                        >
                          <div className="text-xs space-y-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</p>
                            <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {ev.eventDate} · {formatTime12h(ev.startTime)}
                              {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">{ev.description}</p>
                            {ev.additionalInfo && (
                              <p className="text-slate-500">Note: {ev.additionalInfo}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({ type: 'event', id: ev.id, label: ev.title })
                            }
                            aria-label={`Delete ${ev.title}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 8. DAILY MADARSA */}
                {section === 'madarsa' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/madarsa`, 'PUT', {
                        madarsaName: madName,
                        startTime: madStart,
                        endTime: madEnd,
                        operatingDays: madDays,
                        subjects: madSubjects,
                        teacherName: madTeacher,
                        contactNumber: madContact,
                        notes: madNotes,
                        isActive: madActive,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Daily Madarsa Schedule
                      </h3>
                      <label className="flex items-center gap-2 text-xs font-bold text-emerald-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={madActive}
                          onChange={(e) => setMadActive(e.target.checked)}
                          className="h-4.5 w-4.5 accent-emerald-600"
                        />
                        <span>Madarsa Active</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Madarsa Name</label>
                        <input
                          value={madName}
                          onChange={(e) => setMadName(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Start Time</label>
                        <input
                          type="time"
                          value={madStart}
                          onChange={(e) => setMadStart(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">End Time</label>
                        <input
                          type="time"
                          value={madEnd}
                          onChange={(e) => setMadEnd(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Teacher Name</label>
                        <input
                          value={madTeacher}
                          onChange={(e) => setMadTeacher(e.target.value)}
                          placeholder="e.g. Qari Mohammed Yusuf"
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Contact Number</label>
                        <input
                          value={madContact}
                          onChange={(e) => setMadContact(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Notes</label>
                        <input
                          value={madNotes}
                          onChange={(e) => setMadNotes(e.target.value)}
                          placeholder="e.g. Admissions open for children 5-14"
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Operating Days</p>
                      <div className="flex flex-wrap gap-2">
                        {DAYS_OF_WEEK.map((day) => {
                          const checked = madDays.includes(day);
                          return (
                            <label
                              key={day}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                                checked
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setMadDays((prev) =>
                                    prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                                  )
                                }
                                className="accent-emerald-600"
                              />
                              <span>{day.slice(0, 3)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Subjects Taught</p>
                      <div className="flex flex-wrap gap-2">
                        {MADARSA_SUBJECTS.map((subj) => {
                          const checked = madSubjects.includes(subj);
                          return (
                            <label
                              key={subj}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                                checked
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setMadSubjects((prev) =>
                                    prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
                                  )
                                }
                                className="accent-emerald-600"
                              />
                              <span>{subj}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>Save Daily Madarsa</span>
                    </button>
                  </form>
                )}

                {/* 9. RAMADAN & IFTAR (MASJID LEVEL) */}
                {section === 'ramadan_iftar' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/ramadan`, 'PUT', {
                        ramadanSehri: ramSehri,
                        ramadanIftar: ramIftar,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Masjid Ramadan Sehri &amp; Iftar Schedule
                      </h3>
                      <p className="text-xs text-slate-500">
                        Note: Each user&apos;s personal Iftar countdown is automatically calculated from their
                        exact GPS coordinates. Set your Masjid&apos;s Ramadan notice timings below.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Sehri Ends</label>
                        <input
                          type="time"
                          value={ramSehri}
                          onChange={(e) => setRamSehri(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-emerald-700">Masjid Iftar Time</label>
                        <input
                          type="time"
                          value={ramIftar}
                          onChange={(e) => setRamIftar(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 font-mono-tabular text-sm font-bold"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>Save Ramadan Info</span>
                    </button>
                  </form>
                )}

                {/* 10. JUMU'AH TIMINGS */}
                {section === 'jumuah' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/jumuah`, 'PUT', {
                        khutbahTime: jumKhutbah,
                        firstJamaat: jumFirst,
                        secondJamaat: jumSecond,
                        additionalJamaat: jumAdditional,
                        remarks: jumRemarks,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Friday Jumu&apos;ah Timings (Multiple Jamaats Supported)
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Khutbah Time</label>
                        <input
                          type="time"
                          value={jumKhutbah}
                          onChange={(e) => setJumKhutbah(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-emerald-700">1st Jamaat Time *</label>
                        <input
                          type="time"
                          required
                          value={jumFirst}
                          onChange={(e) => setJumFirst(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 font-mono-tabular text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">2nd Jamaat (Optional)</label>
                        <input
                          type="time"
                          value={jumSecond}
                          onChange={(e) => setJumSecond(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Additional Jamaat (Optional)
                        </label>
                        <input
                          type="time"
                          value={jumAdditional}
                          onChange={(e) => setJumAdditional(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600">Remarks</label>
                        <input
                          placeholder="e.g. Urdu Bayan starts at 12:45 PM"
                          value={jumRemarks}
                          onChange={(e) => setJumRemarks(e.target.value)}
                          className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>Save Jumu&apos;ah Timings</span>
                    </button>
                  </form>
                )}

                {/* 11. JANAZA INFORMATION */}
                {section === 'janaza' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await runSave(`/api/masjid-admin/${masjidId}/janaza`, 'POST', {
                          janazaDate: janDate,
                          janazaTime: janTime,
                          location: janLocation,
                          details: janDetails,
                        });
                        if (ok) {
                          setJanDate('');
                          setJanDetails('');
                        }
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Post Janaza Announcement
                        </h3>
                        <p className="text-xs text-slate-500">
                          Automatically removed after the Janaza date passes.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Date *</label>
                          <input
                            type="date"
                            required
                            value={janDate}
                            onChange={(e) => setJanDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Prayer Time *</label>
                          <input
                            type="time"
                            required
                            value={janTime}
                            onChange={(e) => setJanTime(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">
                            Namaz-e-Janaza Location *
                          </label>
                          <input
                            required
                            value={janLocation}
                            onChange={(e) => setJanLocation(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Details *</label>
                          <textarea
                            required
                            rows={2}
                            placeholder="Namaz-e-Janaza & Qabristan burial details..."
                            value={janDetails}
                            onChange={(e) => setJanDetails(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Post Janaza Info</span>
                      </button>
                    </form>

                    <div className="space-y-2">
                      {(data.masjid.janazas ?? []).map((j) => (
                        <div
                          key={j.id}
                          className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">
                              {j.janazaDate} at {formatTime12h(j.janazaTime)} · {j.location}
                            </p>
                            <p className="mt-1 text-slate-600 dark:text-slate-300">{j.details}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({ type: 'janaza', id: j.id, label: `Janaza on ${j.janazaDate}` })
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 12. NOTICES & ANNOUNCEMENTS (TEXT-ONLY) */}
                {section === 'notices' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await runSave(`/api/masjid-admin/${masjidId}/notices`, 'POST', {
                          category: notCategory,
                          title: notTitle,
                          body: notBody,
                          expiryDate: notExpiry,
                        });
                        if (ok) {
                          setNotTitle('');
                          setNotBody('');
                          setNotExpiry('');
                        }
                      }}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                    >
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Publish Masjid Notice (Text-Only)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Strictly text-only notices (no images). Optional expiry date auto-removes expired notices.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">Category</label>
                          <select
                            value={notCategory}
                            onChange={(e) => setNotCategory(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          >
                            <option value="Community Announcement">Community Announcement</option>
                            <option value="Timing Change Notice">Timing Change Notice</option>
                            <option value="Ramadan Update">Ramadan Update</option>
                            <option value="Welfare / Charity">Welfare / Charity</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Expiry Date (Optional)
                          </label>
                          <input
                            type="date"
                            value={notExpiry}
                            onChange={(e) => setNotExpiry(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Notice Title *</label>
                          <input
                            required
                            value={notTitle}
                            onChange={(e) => setNotTitle(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Notice Message *</label>
                          <textarea
                            required
                            rows={3}
                            value={notBody}
                            onChange={(e) => setNotBody(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Publish Text-Only Notice</span>
                      </button>
                    </form>

                    <div className="space-y-2">
                      {(data.masjid.notices ?? []).map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs"
                        >
                          <div>
                            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                              {n.category} {n.expiryDate ? `· Expires ${n.expiryDate}` : ''}
                            </p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                            <p className="mt-1 text-slate-600 dark:text-slate-300">{n.body}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({ type: 'notice', id: n.id, label: n.title })
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 13. MASJID FACILITIES */}
                {section === 'facilities' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSave(`/api/masjid-admin/${masjidId}/facilities`, 'PUT', {
                        facilities: facilitiesDraft,
                      });
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Masjid Facilities Checklist
                    </h3>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {FACILITY_OPTIONS.map((fac) => {
                        const checked = facilitiesDraft.includes(fac);
                        return (
                          <label
                            key={fac}
                            className={`flex items-center justify-between rounded-xl border p-3.5 text-sm font-semibold cursor-pointer ${
                              checked
                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span>{fac}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setFacilitiesDraft((prev) =>
                                  prev.includes(fac)
                                    ? prev.filter((f) => f !== fac)
                                    : [...prev, fac]
                                )
                              }
                              className="h-5 w-5 accent-emerald-600"
                            />
                          </label>
                        );
                      })}
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>Save Facilities</span>
                    </button>
                  </form>
                )}

                {/* 14. MEMBER & ACCOUNT SETTINGS (2-SLOT GOVERNANCE) */}
                {section === 'members_settings' && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Authorised Masjid Members ({data.slotsUsed}/{data.slotsMax} Slots Used)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Maximum two authorised members can manage this Masjid. Contact Super Admin to
                          remove or replace an authorised member.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {data.members.filter((m) => m.status === 'active').length === 0 ? (
                        <p className="text-xs text-slate-500">No active members assigned yet.</p>
                      ) : (
                        data.members
                          .filter((m) => m.status === 'active')
                          .map((m, idx) => (
                            <div
                              key={m.id}
                              className="flex items-center justify-between rounded-2xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/25 p-4"
                            >
                              <div>
                                <p className="text-sm font-bold text-slate-900 dark:text-white">
                                  Member Slot {idx + 1}: {roleLabel(m.memberRole)}
                                </p>
                                <p className="mt-0.5 font-mono-tabular text-xs text-slate-600 dark:text-slate-300">
                                  Mobile: {m.maskedMobile}
                                </p>
                              </div>
                              <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                                Active
                              </span>
                            </div>
                          ))
                      )}
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                      <p className="font-bold text-slate-900 dark:text-white">Your Permitted Modules:</p>
                      <p className="mt-1">
                        {data.allowedPermissions.map((p) => p.replace('_', ' ')).join(' · ')}
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};

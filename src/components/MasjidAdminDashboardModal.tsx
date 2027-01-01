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
  ChevronRight,
  Clock,
  Crosshair,
  Edit3,
  FileText,
  History,
  KeyRound,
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
  UserMinus,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  MasjidAuditLogItem,
  MasjidMemberRole,
  MasjidMemberSummary,
  MasjidRecord,
  PrayerName,
} from '../types/masjid';
import { formatTime12h, PRAYERS } from '../utils/time';

function shiftHHMM(hhmm: string, deltaMinutes: number): string {
  const m = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return hhmm;
  const total = ((Number(m[1]) * 60 + Number(m[2]) + deltaMinutes) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function iqamahGapMinutes(azaan: string, jamaat: string): number | null {
  const a = azaan.match(/^(\d{2}):(\d{2})$/);
  const j = jamaat.match(/^(\d{2}):(\d{2})$/);
  if (!a || !j) return null;
  const diff = Number(j[1]) * 60 + Number(j[2]) - (Number(a[1]) * 60 + Number(a[2]));
  return diff >= 0 && diff <= 180 ? diff : null;
}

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
  pendingJoinRequests?: Array<{
    id: number;
    requestType: string;
    applicantUserId: number;
    applicantName: string;
    applicantRole: string;
    maskedMobile: string;
    createdAt: string;
  }>;
  recentAudits?: MasjidAuditLogItem[];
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
  | 'members_settings'
  | 'audit_logs';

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

const SECTION_PATTERNS: Record<SectionId, string> = {
  dashboard: 'screen-pattern-waves',
  profile: 'screen-pattern-arches',
  location: 'screen-pattern-compass',
  prayer_timings: 'screen-pattern-arches',
  taraweeh: 'screen-pattern-lanterns',
  eid_prayer: 'screen-pattern-eid-stars',
  events: 'screen-pattern-diamonds',
  madarsa: 'screen-pattern-books',
  ramadan_iftar: 'screen-pattern-lanterns',
  jumuah: 'screen-pattern-mihrab',
  janaza: 'screen-pattern-mihrab',
  notices: 'screen-pattern-mihrab',
  facilities: 'screen-pattern-compass',
  members_settings: 'screen-pattern-circles',
  audit_logs: 'screen-pattern-waves',
};

const NAV_ITEMS: Array<{
  id: SectionId;
  label: string;
  permKey: string | null;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', permKey: null, icon: LayoutDashboard },
  { id: 'prayer_timings', label: 'Namaz & Iqamah', permKey: 'prayer_timings', icon: Clock },
  { id: 'jumuah', label: "Jumu'ah Timings", permKey: 'jumuah', icon: Calendar },
  { id: 'ramadan_iftar', label: 'Ramadan & Iftar', permKey: 'ramadan_iftar', icon: Calendar },
  { id: 'taraweeh', label: 'Taraweeh', permKey: 'taraweeh', icon: Moon },
  { id: 'eid_prayer', label: 'Eid Prayer', permKey: 'eid_prayer', icon: Sparkles },
  { id: 'notices', label: 'Announcements', permKey: 'notices', icon: Megaphone },
  { id: 'janaza', label: 'Janaza Info', permKey: 'janaza', icon: FileText },
  { id: 'events', label: 'Masjid Events', permKey: 'events', icon: CalendarDays },
  { id: 'madarsa', label: 'Daily Madarsa', permKey: 'madarsa', icon: BookOpen },
  { id: 'members_settings', label: 'Staff & PIN', permKey: 'members_settings', icon: Users },
  { id: 'profile', label: 'Masjid Profile', permKey: 'profile', icon: Building2 },
  { id: 'location', label: 'GPS Location', permKey: 'location', icon: MapPin },
  { id: 'facilities', label: 'Facilities', permKey: 'facilities', icon: Wrench },
  { id: 'audit_logs', label: 'Audit Logs', permKey: 'audit_logs', icon: History },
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
    type: 'eid' | 'event' | 'janaza' | 'notice' | 'staff';
    id: number;
    label: string;
  } | null>(null);

  // Inline Edit IDs for Eid / Events / Notices
  const [editingEidId, setEditingEidId] = useState<number | null>(null);
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [editingNoticeId, setEditingNoticeId] = useState<number | null>(null);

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
  const [ramNotes, setRamNotes] = useState('');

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

  // Staff Management & Change PIN State
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffMobile, setNewStaffMobile] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<MasjidMemberRole>('imam');
  const [staffRecoveryNotice, setStaffRecoveryNotice] = useState<string | null>(null);

  const [currentPin, setCurrentPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [confirmNextPin, setConfirmNextPin] = useState('');
  const [pinRecoveryNotice, setPinRecoveryNotice] = useState<string | null>(null);

  // Audit Log Filter State
  const [auditFilter, setAuditFilter] = useState<'all' | 'timings' | 'staff' | 'content'>('all');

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
    setRamNotes(m.ramadanNotes || '');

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
      staff: `/api/masjid-admin/${masjidId}/staff/${id}`,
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

  const cardCls =
    'rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 p-5 shadow-xs backdrop-blur-[2px]';
  const inputCls =
    'mt-1 h-11 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] px-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none';
  const labelCls = 'block text-xs font-semibold text-[#55635C] dark:text-slate-300';
  const primaryBtnCls =
    'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#063B2C] px-6 text-sm font-bold text-white shadow-xs hover:bg-[#042C21] disabled:opacity-60 transition-colors cursor-pointer';
  const dangerIconBtnCls =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] transition-colors cursor-pointer';
  const remainingParasCalc = Math.max(0, tarTotalParas - tarCompletedParas);

  return (
    <div
      className="fixed inset-0 z-[1080] flex items-center justify-center bg-slate-950/65 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masjid-admin-dash-title"
    >
      <div className="safe-top safe-bottom flex h-full sm:h-[94dvh] w-full max-w-6xl flex-col overflow-hidden sm:rounded-[28px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#081712] shadow-2xl">
        {/* TOP HERITAGE EMERALD HEADER */}
        <header className="bg-[#063B2C] px-4 sm:px-6 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {data && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/14 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#86EFAC]" />
                      {roleLabel(data.loggedInRole)}
                    </span>
                  )}
                  {data && (
                    <span className="rounded-full bg-[#F3C46B]/18 px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[#F3C46B]">
                      Slots: {data.slotsUsed}/{data.slotsMax}
                    </span>
                  )}
                  {data && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        data.masjid.isVerified
                          ? 'bg-[#86EFAC] text-[#063B2C]'
                          : 'bg-white/15 text-amber-200'
                      }`}
                    >
                      {data.masjid.isVerified ? 'Verified' : 'Pending Verification'}
                    </span>
                  )}
                  {data?.masjid.updatedToday && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 border border-emerald-300/40 px-2.5 py-0.5 text-[11px] font-bold text-[#86EFAC]">
                      <CheckCircle2 className="h-3 w-3" />
                      Updated Today
                    </span>
                  )}
                </div>
                <h2
                  id="masjid-admin-dash-title"
                  className="mt-1.5 truncate font-display-serif text-lg sm:text-2xl font-bold text-white"
                >
                  {data ? data.masjid.name : 'Masjid Management Dashboard'}
                </h2>
                {data && (
                  <p className="mt-0.5 truncate text-xs text-emerald-100/80">
                    {data.masjid.address || `${data.masjid.area}, ${data.masjid.city}`}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadDashboard()}
                aria-label="Refresh dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Masjid Dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* BODY: SIDEBAR NAV + PATTERNED MAIN PANEL */}
        <div className="flex flex-1 flex-col lg:flex-row overflow-hidden">
          <aside className="flex lg:w-60 shrink-0 gap-1.5 overflow-x-auto lg:flex-col lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[#C8D3CD] dark:border-emerald-900/60 bg-white/95 dark:bg-[#0C1F19]/95 p-2.5">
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
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#063B2C] text-white shadow-xs'
                      : 'text-[#141A17] dark:text-slate-200 hover:bg-[#F6F2E9] dark:hover:bg-[#132922]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </aside>

          <main className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 ${SECTION_PATTERNS[section]}`}>
            {banner && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                  banner.type === 'success'
                    ? 'border-[#86EFAC] bg-[#86EFAC]/25 text-[#063B2C] dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200'
                    : 'border-[#F5B7B1] bg-[#FCE2E0] text-[#B91C1C] dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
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

            {pendingDelete && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#F5B7B1] dark:border-rose-800 bg-[#FCE2E0] dark:bg-rose-950/60 p-4">
                <p className="text-sm font-bold text-[#B91C1C] dark:text-rose-200">
                  Confirm delete: &ldquo;{pendingDelete.label}&rdquo;? This cannot be undone.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="min-h-[38px] rounded-xl border border-[#C8D3CD] bg-white dark:bg-[#0C1F19] px-3.5 text-xs font-bold text-[#141A17] dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmDelete()}
                    className="min-h-[38px] rounded-xl bg-[#B91C1C] px-4 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
                  >
                    Yes, Delete
                  </button>
                </div>
              </div>
            )}

            {loading && !data ? (
              <div className="py-12 text-center text-sm font-semibold text-[#55635C] dark:text-slate-400">
                Loading Masjid dashboard...
              </div>
            ) : !data ? null : (
              <>
                {/* 1. DASHBOARD OVERVIEW */}
                {section === 'dashboard' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className={`${cardCls} lg:col-span-5`}>
                        <div className="flex items-center justify-between">
                          <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                            Today&apos;s Timings
                          </h3>
                          {canAccess('prayer_timings') && (
                            <button
                              type="button"
                              onClick={() => setSection('prayer_timings')}
                              className="text-xs font-bold text-[#063B2C] dark:text-[#F3C46B] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                        <div className="mt-3 divide-y divide-[#E6DEC8]/70 dark:divide-emerald-900/40 text-xs">
                          {PRAYERS.map((p) => (
                            <div key={p} className="flex items-center justify-between py-2">
                              <span className="font-bold text-[#141A17] dark:text-slate-200">
                                {p === 'Asr' ? 'Asar' : p}
                              </span>
                              <div className="flex items-center gap-3 font-mono-tabular">
                                <span className="text-[#55635C] dark:text-slate-400">
                                  {data.masjid.timings[p]?.azaan
                                    ? formatTime12h(data.masjid.timings[p].azaan!)
                                    : '—'}
                                </span>
                                <span className="font-bold text-[#063B2C] dark:text-[#F3C46B]">
                                  {data.masjid.timings[p]?.jamaat
                                    ? formatTime12h(data.masjid.timings[p].jamaat!)
                                    : 'Not Set'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 lg:col-span-7">
                        <button
                          type="button"
                          onClick={() => canAccess('taraweeh') && setSection('taraweeh')}
                          className={`${cardCls} text-left hover:border-[#063B2C] transition-colors cursor-pointer`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                              <Moon className="h-4.5 w-4.5" />
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#55635C]" />
                          </div>
                          <p className="mt-3 text-xs font-semibold text-[#55635C] dark:text-slate-400">
                            Taraweeh
                          </p>
                          {data.masjid.taraweeh ? (
                            <>
                              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#063B2C] dark:text-white">
                                Para {data.masjid.taraweeh.todayPara}/{data.masjid.taraweeh.totalParas}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#55635C] dark:text-slate-400">
                                {data.masjid.taraweeh.remainingParas} left ·{' '}
                                {formatTime12h(data.masjid.taraweeh.taraweehTime)}
                              </p>
                            </>
                          ) : (
                            <p className="mt-1 text-xs font-bold text-[#141A17] dark:text-slate-200">
                              Not configured
                            </p>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => canAccess('madarsa') && setSection('madarsa')}
                          className={`${cardCls} text-left hover:border-[#063B2C] transition-colors cursor-pointer`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                              <BookOpen className="h-4.5 w-4.5" />
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#55635C]" />
                          </div>
                          <p className="mt-3 text-xs font-semibold text-[#55635C] dark:text-slate-400">
                            Daily Madarsa
                          </p>
                          <p className="mt-0.5 font-display-serif text-lg font-bold text-[#063B2C] dark:text-white">
                            {data.masjid.madarsa?.isActive ? 'Active' : 'Not Set'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#55635C] dark:text-slate-400">
                            {data.masjid.madarsa?.isActive
                              ? `${formatTime12h(data.masjid.madarsa.startTime)} – ${formatTime12h(data.masjid.madarsa.endTime)}`
                              : 'Tap to configure'}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => canAccess('events') && setSection('events')}
                          className={`${cardCls} text-left hover:border-[#063B2C] transition-colors cursor-pointer`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] text-[#9A6B16] dark:text-[#F3C46B]">
                              <CalendarDays className="h-4.5 w-4.5" />
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#55635C]" />
                          </div>
                          <p className="mt-3 text-xs font-semibold text-[#55635C] dark:text-slate-400">
                            Upcoming Events
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#141A17] dark:text-white">
                            {data.masjid.events?.length ?? 0} Active
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#55635C] dark:text-slate-400">
                            {data.masjid.notices?.length ?? 0} notices posted
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => canAccess('eid_prayer') && setSection('eid_prayer')}
                          className={`${cardCls} text-left hover:border-[#063B2C] transition-colors cursor-pointer`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                              <Sparkles className="h-4.5 w-4.5" />
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#55635C]" />
                          </div>
                          <p className="mt-3 text-xs font-semibold text-[#55635C] dark:text-slate-400">
                            Eid Prayer
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#141A17] dark:text-white">
                            {data.masjid.eidVenues?.length ?? 0} Venues
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#9A6B16] dark:text-[#F3C46B]">
                            {data.pendingReports.length} pending reports
                          </p>
                        </button>
                      </div>
                    </div>

                    <div className={cardCls}>
                      <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        Manage Masjid
                      </h3>
                      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                        {visibleNav
                          .filter((item) => item.id !== 'dashboard')
                          .map((item) => {
                            const Icon = item.icon;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSection(item.id)}
                                className="flex items-center gap-2.5 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3.5 py-3 text-left text-xs font-bold text-[#141A17] dark:text-white hover:border-[#063B2C] transition-colors cursor-pointer"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-[#0C1F19] text-[#063B2C] dark:text-[#F3C46B] shadow-2xs">
                                  <Icon className="h-4 w-4" />
                                </span>
                                <span className="truncate">{item.label}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    {data.pendingReports.length > 0 && (
                      <div className="rounded-[20px] border border-[#E6DEC8] dark:border-amber-900/60 bg-[#F6F2E9] dark:bg-[#1A241E] p-4 space-y-2.5">
                        <h3 className="font-display-serif text-base font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                          Pending Timing Correction Reports ({data.pendingReports.length})
                        </h3>
                        {data.pendingReports.map((rep) => (
                          <div
                            key={rep.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C8D3CD] dark:border-emerald-900/50 bg-white dark:bg-[#0C1F19] p-3.5 text-xs"
                          >
                            <div className="text-[#141A17] dark:text-slate-200">
                              <span className="font-bold">{rep.prayerName}</span> — Suggested Azaan{' '}
                              <span className="font-mono-tabular font-semibold">
                                {formatTime12h(rep.suggestedAzaan)}
                              </span>{' '}
                              / Jamaat{' '}
                              <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-[#F3C46B]">
                                {formatTime12h(rep.suggestedJamaat)}
                              </span>
                              {rep.notes ? ` · "${rep.notes}"` : ''}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSection('prayer_timings')}
                                className="rounded-xl bg-[#063B2C] px-3 py-1.5 font-bold text-white hover:bg-[#042C21] cursor-pointer"
                              >
                                Update in Timings
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void runSave(
                                    `/api/masjid-admin/${masjidId}/reports/${rep.id}/resolve`,
                                    'POST',
                                    { action: 'resolve' }
                                  )
                                }
                                className="rounded-xl bg-[#86EFAC]/40 px-3 py-1.5 font-bold text-[#063B2C] hover:bg-[#86EFAC]/60 cursor-pointer"
                              >
                                Resolve
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void runSave(
                                    `/api/masjid-admin/${masjidId}/reports/${rep.id}/resolve`,
                                    'POST',
                                    { action: 'dismiss' }
                                  )
                                }
                                className="rounded-xl border border-[#C8D3CD] px-2.5 py-1.5 font-bold text-[#55635C] hover:bg-gray-100 cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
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
                    className={`${cardCls} space-y-4`}
                  >
                    <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                      My Masjid Profile &amp; Address
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={labelCls}>Masjid Name *</label>
                        <input
                          required
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Area / Locality *</label>
                        <input
                          required
                          value={profArea}
                          onChange={(e) => setProfArea(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Full Address *</label>
                        <input
                          required
                          value={profAddress}
                          onChange={(e) => setProfAddress(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>City</label>
                        <input
                          value={profCity}
                          onChange={(e) => setProfCity(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>District</label>
                        <input
                          value={profDistrict}
                          onChange={(e) => setProfDistrict(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>State</label>
                        <input
                          value={profState}
                          onChange={(e) => setProfState(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>PIN Code</label>
                        <input
                          value={profPincode}
                          onChange={(e) => setProfPincode(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Country</label>
                        <input
                          value={profCountry}
                          onChange={(e) => setProfCountry(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Landmark</label>
                        <input
                          value={profLandmark}
                          onChange={(e) => setProfLandmark(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Masjid Contact Phone</label>
                        <input
                          value={profPhone}
                          onChange={(e) => setProfPhone(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                    </div>
                    <button type="submit" disabled={saving} className={primaryBtnCls}>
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
                    className={`${cardCls} space-y-4`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                          Manage Masjid GPS Coordinates
                        </h3>
                        <p className="text-xs text-[#55635C] dark:text-slate-400">
                          Timezone is automatically inferred for accurate local event expiry.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleUseDeviceGps}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#C8D3CD] bg-[#F6F2E9] dark:bg-[#132922] px-3.5 text-xs font-bold text-[#063B2C] dark:text-[#F3C46B] hover:border-[#063B2C] cursor-pointer"
                      >
                        <LocateFixed className="h-4 w-4" />
                        <span>Use Current GPS</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className={labelCls}>Latitude *</label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={locLat}
                          onChange={(e) => setLocLat(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Longitude *</label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={locLng}
                          onChange={(e) => setLocLng(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Road / Street Name</label>
                        <input
                          value={locRoad}
                          onChange={(e) => setLocRoad(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <button type="submit" disabled={saving} className={primaryBtnCls}>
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
                      className={`${cardCls} space-y-4`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                            Update 5 Daily Namaz (Azan) &amp; Iqamah (Jamaat) Timings
                          </h3>
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            Changes publish immediately to Public User screens with &ldquo;Updated Today&rdquo; status and are recorded in Audit Logs.
                          </p>
                        </div>
                        {data.masjid.updatedToday && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#86EFAC]/35 px-3 py-1 text-xs font-bold text-[#063B2C] dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Updated Today
                          </span>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {PRAYERS.map((p) => {
                          const gap = iqamahGapMinutes(timingDraft[p].azaan, timingDraft[p].jamaat);
                          return (
                            <div
                              key={p}
                              className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/75 dark:bg-[#132922] p-3.5 sm:grid-cols-3 sm:items-center"
                            >
                              <div>
                                <div className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                                  {p === 'Asr' ? 'Asar' : p}
                                </div>
                                {gap !== null && (
                                  <span className="mt-0.5 inline-block rounded-full bg-white dark:bg-[#0C1F19] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#55635C] dark:text-slate-300">
                                    Iqamah +{gap}m after Azan
                                  </span>
                                )}
                              </div>
                              <label className="flex flex-col gap-1 text-xs font-semibold text-[#55635C] dark:text-slate-300">
                                <span>Azan (Namaz) · {formatTime12h(timingDraft[p].azaan)}</span>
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
                                  className="h-11 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-3 font-mono-tabular text-sm font-semibold text-[#141A17] dark:text-white"
                                />
                              </label>
                              <div className="flex flex-col gap-1 text-xs font-bold text-[#063B2C] dark:text-[#F3C46B]">
                                <div className="flex items-center justify-between gap-1">
                                  <span>Iqamah (Jamaat) · {formatTime12h(timingDraft[p].jamaat)}</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTimingDraft((prev) => ({
                                          ...prev,
                                          [p]: { ...prev[p], jamaat: shiftHHMM(prev[p].jamaat, -5) },
                                        }))
                                      }
                                      className="rounded-md border border-[#C8D3CD] bg-white dark:bg-[#0C1F19] px-1.5 py-0.5 text-[10px] font-bold text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5] cursor-pointer"
                                    >
                                      -5m
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTimingDraft((prev) => ({
                                          ...prev,
                                          [p]: { ...prev[p], jamaat: shiftHHMM(prev[p].jamaat, 5) },
                                        }))
                                      }
                                      className="rounded-md border border-[#C8D3CD] bg-white dark:bg-[#0C1F19] px-1.5 py-0.5 text-[10px] font-bold text-[#141A17] dark:text-slate-200 hover:bg-[#ECE5D5] cursor-pointer"
                                    >
                                      +5m
                                    </button>
                                  </div>
                                </div>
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
                                  className="h-11 rounded-xl border border-[#063B2C]/50 dark:border-emerald-700 bg-white dark:bg-[#0C1F19] px-3 font-mono-tabular text-sm font-bold text-[#063B2C] dark:text-[#F3C46B]"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
                        <div>
                          <label className={labelCls}>Schedule Type</label>
                          <select
                            value={scheduleType}
                            onChange={(e) =>
                              setScheduleType(e.target.value as 'daily' | 'weekly' | 'temporary')
                            }
                            className={inputCls}
                          >
                            <option value="daily">Daily Schedule</option>
                            <option value="weekly">Weekly Schedule</option>
                            <option value="temporary">Temporary / Seasonal</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Effective Date (Optional)</label>
                          <input
                            type="date"
                            value={effectiveDate}
                            onChange={(e) => setEffectiveDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Remarks (Optional)</label>
                          <input
                            placeholder="e.g. Summer shift"
                            value={timingRemarks}
                            onChange={(e) => setTimingRemarks(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Check className="h-4.5 w-4.5" />
                        <span>{saving ? 'Saving Timings...' : 'Save & Publish Prayer Timings'}</span>
                      </button>
                    </form>

                    {/* Timing Audit History */}
                    <div className={`${cardCls} space-y-3`}>
                      <h4 className="flex items-center gap-2 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        <History className="h-4 w-4 text-[#063B2C] dark:text-[#F3C46B]" />
                        <span>Recent Timing Change History</span>
                      </h4>
                      {data.timingHistory.length === 0 ? (
                        <p className="text-xs text-[#55635C] dark:text-slate-400">
                          No timing updates logged yet.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#E6DEC8] dark:border-emerald-900/50 text-[#55635C] dark:text-slate-400">
                              <tr>
                                <th className="py-2 pr-3">Prayer</th>
                                <th className="py-2 pr-3">Previous</th>
                                <th className="py-2 pr-3">Updated</th>
                                <th className="py-2">Updated By</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E6DEC8]/60 dark:divide-emerald-900/40">
                              {data.timingHistory.slice(0, 12).map((h) => (
                                <tr key={h.id}>
                                  <td className="py-2.5 pr-3 font-bold text-[#141A17] dark:text-white">
                                    {h.prayerName}
                                  </td>
                                  <td className="py-2.5 pr-3 font-mono-tabular text-[#55635C] dark:text-slate-400">
                                    {h.oldAzaan ? formatTime12h(h.oldAzaan) : '—'} /{' '}
                                    {h.oldJamaat ? formatTime12h(h.oldJamaat) : '—'}
                                  </td>
                                  <td className="py-2.5 pr-3 font-mono-tabular font-bold text-[#063B2C] dark:text-[#F3C46B]">
                                    {formatTime12h(h.newAzaan)} / {formatTime12h(h.newJamaat)}
                                  </td>
                                  <td className="py-2.5 text-[#55635C] dark:text-slate-400">
                                    {h.changedByRole}
                                  </td>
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
                    {/* Dark Heritage Emerald 3-Stat Taraweeh Hero Banner */}
                    <div className="grid grid-cols-3 gap-3 rounded-[20px] bg-[#063B2C] p-5 text-white shadow-md">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-100/75">
                          Today&apos;s Para
                        </p>
                        <p className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                          {tarTodayPara}
                        </p>
                      </div>
                      <div className="border-x border-white/15 px-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-100/75">
                          Completed
                        </p>
                        <p className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#86EFAC]">
                          {tarCompletedParas}
                        </p>
                      </div>
                      <div className="pl-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-100/75">
                          Remaining
                        </p>
                        <p className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#F3C46B]">
                          {remainingParasCalc}
                        </p>
                      </div>
                    </div>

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
                      className={`${cardCls} space-y-4`}
                    >
                      <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                        Taraweeh Schedule &amp; Daily Para Progress
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className={labelCls}>Start Date</label>
                          <input
                            type="date"
                            value={tarStartDate}
                            onChange={(e) => setTarStartDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Isha Jamaat Time</label>
                          <input
                            type="time"
                            value={tarJamaatTime}
                            onChange={(e) => setTarJamaatTime(e.target.value)}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            Taraweeh Start Time
                          </label>
                          <input
                            type="time"
                            value={tarTime}
                            onChange={(e) => setTarTime(e.target.value)}
                            className={`${inputCls} border-[#063B2C]/50 font-mono-tabular font-bold`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Imam / Hafiz Name</label>
                          <input
                            placeholder="e.g. Hafiz Maulana Abdul Rahman"
                            value={tarImam}
                            onChange={(e) => setTarImam(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Total Paras</label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={tarTotalParas}
                            onChange={(e) => setTarTotalParas(Number(e.target.value))}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            Today&apos;s Para
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={tarTodayPara}
                            onChange={(e) => setTarTodayPara(Number(e.target.value))}
                            className={`${inputCls} border-[#063B2C]/50 font-mono-tabular font-bold`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Completed Paras</label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={tarCompletedParas}
                            onChange={(e) => setTarCompletedParas(Number(e.target.value))}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Remaining Paras</label>
                          <input
                            disabled
                            value={remainingParasCalc}
                            className="mt-1 h-11 w-full rounded-xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#081712] px-3 font-mono-tabular text-sm font-bold text-[#9A6B16] dark:text-[#F3C46B]"
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Expected Khatam Date</label>
                          <input
                            type="date"
                            value={tarExpectedDate}
                            onChange={(e) => setTarExpectedDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className={labelCls}>Notes</label>
                          <input
                            placeholder="e.g. Khatam-e-Quran Dua on 27th Night"
                            value={tarNotes}
                            onChange={(e) => setTarNotes(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Check className="h-4 w-4" />
                        <span>{saving ? 'Updating...' : 'Save Taraweeh & Log Daily Para'}</span>
                      </button>
                    </form>

                    {data.taraweehProgress.length > 0 && (
                      <div className={`${cardCls} space-y-2.5`}>
                        <h4 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                          Daily Para Progress Log
                        </h4>
                        <div className="space-y-1.5 text-xs">
                          {data.taraweehProgress.slice(0, 8).map((p) => (
                            <div
                              key={p.id}
                              className="flex justify-between rounded-xl bg-[#F6F2E9] dark:bg-[#132922] px-3.5 py-2.5"
                            >
                              <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-200">
                                {p.progressDate}
                              </span>
                              <span className="font-bold text-[#063B2C] dark:text-[#F3C46B]">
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
                        const url = editingEidId
                          ? `/api/masjid-admin/${masjidId}/eid-venues/${editingEidId}`
                          : `/api/masjid-admin/${masjidId}/eid-venues`;
                        const ok = await runSave(url, editingEidId ? 'PUT' : 'POST', {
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
                          setEditingEidId(null);
                          setEidInstructions('');
                        }
                      }}
                      className={`${cardCls} space-y-4`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                          {editingEidId ? 'Edit Eid Prayer Venue' : 'Add Eid Prayer Venue'}
                        </h3>
                        {editingEidId && (
                          <button
                            type="button"
                            onClick={() => setEditingEidId(null)}
                            className="text-xs font-bold text-[#55635C] hover:underline cursor-pointer"
                          >
                            Cancel Edit
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className={labelCls}>Eid Type</label>
                          <select
                            value={eidType}
                            onChange={(e) =>
                              setEidType(e.target.value as 'Eid-ul-Fitr' | 'Eid-ul-Adha')
                            }
                            className={inputCls}
                          >
                            <option value="Eid-ul-Fitr">Eid-ul-Fitr</option>
                            <option value="Eid-ul-Adha">Eid-ul-Adha</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Venue Type</label>
                          <select
                            value={eidVenueType}
                            onChange={(e) =>
                              setEidVenueType(
                                e.target.value as 'Masjid' | 'Eidgah' | 'Open Ground' | 'Other'
                              )
                            }
                            className={inputCls}
                          >
                            <option value="Masjid">Masjid</option>
                            <option value="Eidgah">Eidgah</option>
                            <option value="Open Ground">Open Ground</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Venue Name *</label>
                          <input
                            required
                            value={eidVenueName}
                            onChange={(e) => setEidVenueName(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Venue Address *</label>
                          <input
                            required
                            value={eidVenueAddress}
                            onChange={(e) => setEidVenueAddress(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Eid Date *</label>
                          <input
                            type="date"
                            required
                            value={eidDate}
                            onChange={(e) => setEidDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            Prayer Time *
                          </label>
                          <input
                            type="time"
                            required
                            value={eidTime}
                            onChange={(e) => setEidTime(e.target.value)}
                            className={`${inputCls} border-[#063B2C]/50 font-mono-tabular font-bold`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Contact Number</label>
                          <input
                            value={eidContact}
                            onChange={(e) => setEidContact(e.target.value)}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Instructions</label>
                          <input
                            placeholder="e.g. Bring Janamaz, arrive 20 mins early"
                            value={eidInstructions}
                            onChange={(e) => setEidInstructions(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>
                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Plus className="h-4 w-4" />
                        <span>{editingEidId ? 'Save Venue Changes' : 'Add Eid Prayer Venue'}</span>
                      </button>
                    </form>

                    <div className="space-y-2.5">
                      {(data.masjid.eidVenues ?? []).map((v) => (
                        <div
                          key={v.id}
                          className={`${cardCls} flex items-center justify-between gap-3 p-4`}
                        >
                          <div className="text-xs space-y-0.5">
                            <span className="inline-block rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2.5 py-0.5 text-[11px] font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                              {v.eidType} · {v.venueType}
                            </span>
                            <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                              {v.venueName}
                            </p>
                            <p className="text-[#55635C] dark:text-slate-300">
                              Date: <span className="font-mono-tabular">{v.eidDate}</span> · Prayer Time:{' '}
                              <strong className="font-mono-tabular text-[#063B2C] dark:text-[#F3C46B]">
                                {formatTime12h(v.prayerTime)}
                              </strong>
                            </p>
                            <p className="text-[#55635C] dark:text-slate-400">{v.venueAddress}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEidId(v.id);
                                setEidType(v.eidType);
                                setEidVenueType(v.venueType);
                                setEidVenueName(v.venueName);
                                setEidVenueAddress(v.venueAddress);
                                setEidDate(v.eidDate);
                                setEidTime(v.prayerTime);
                                setEidContact(v.contactNumber || '');
                                setEidInstructions(v.instructions || '');
                              }}
                              aria-label={`Edit ${v.venueName}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] text-[#063B2C] hover:bg-[#ECE5D5] cursor-pointer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({ type: 'eid', id: v.id, label: v.venueName })
                              }
                              aria-label={`Delete ${v.venueName}`}
                              className={dangerIconBtnCls}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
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
                        const url = editingEventId
                          ? `/api/masjid-admin/${masjidId}/events/${editingEventId}`
                          : `/api/masjid-admin/${masjidId}/events`;
                        const ok = await runSave(url, editingEventId ? 'PUT' : 'POST', {
                          title: evTitle,
                          eventDate: evDate,
                          startTime: evStart,
                          endTime: evEnd,
                          description: evDesc,
                          additionalInfo: evExtra,
                        });
                        if (ok) {
                          setEditingEventId(null);
                          setEvTitle('');
                          setEvDate('');
                          setEvDesc('');
                          setEvExtra('');
                        }
                      }}
                      className={`${cardCls} space-y-4`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                            {editingEventId ? 'Edit Masjid Event' : 'Publish Masjid Event (Text-Only)'}
                          </h3>
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            Events are strictly text-only and are automatically removed after the event date passes.
                          </p>
                        </div>
                        {editingEventId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEventId(null);
                              setEvTitle('');
                              setEvDate('');
                              setEvDesc('');
                              setEvExtra('');
                            }}
                            className="text-xs font-bold text-[#55635C] hover:underline cursor-pointer"
                          >
                            Cancel Edit
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Event Title *</label>
                          <input
                            required
                            placeholder="e.g. Weekly Bayan & Islahi Majlis"
                            value={evTitle}
                            onChange={(e) => setEvTitle(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Event Date *</label>
                          <input
                            type="date"
                            required
                            value={evDate}
                            onChange={(e) => setEvDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelCls}>Start *</label>
                            <input
                              type="time"
                              required
                              value={evStart}
                              onChange={(e) => setEvStart(e.target.value)}
                              className={`${inputCls} font-mono-tabular px-2`}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>End</label>
                            <input
                              type="time"
                              value={evEnd}
                              onChange={(e) => setEvEnd(e.target.value)}
                              className={`${inputCls} font-mono-tabular px-2`}
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Description *</label>
                          <textarea
                            required
                            rows={3}
                            placeholder="Event details, speaker name, topic..."
                            value={evDesc}
                            onChange={(e) => setEvDesc(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] p-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Additional Information (Optional)</label>
                          <input
                            placeholder="e.g. Separate arrangement for sisters"
                            value={evExtra}
                            onChange={(e) => setEvExtra(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Plus className="h-4 w-4" />
                        <span>{editingEventId ? 'Save Event Changes' : 'Publish Text-Only Event'}</span>
                      </button>
                    </form>

                    <div className="space-y-2.5">
                      {(data.masjid.events ?? []).map((ev) => (
                        <div
                          key={ev.id}
                          className={`${cardCls} flex items-start justify-between gap-3 p-4`}
                        >
                          <div className="text-xs space-y-1">
                            <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                              {ev.title}
                            </p>
                            <p className="font-mono-tabular font-bold text-[#063B2C] dark:text-[#F3C46B]">
                              {ev.eventDate} · {formatTime12h(ev.startTime)}
                              {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                            </p>
                            <p className="text-[#55635C] dark:text-slate-300">{ev.description}</p>
                            {ev.additionalInfo && (
                              <p className="text-[#9A6B16] dark:text-[#F3C46B]">
                                Note: {ev.additionalInfo}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEventId(ev.id);
                                setEvTitle(ev.title);
                                setEvDate(ev.eventDate);
                                setEvStart(ev.startTime);
                                setEvEnd(ev.endTime || '');
                                setEvDesc(ev.description);
                                setEvExtra(ev.additionalInfo || '');
                              }}
                              aria-label={`Edit ${ev.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] text-[#063B2C] hover:bg-[#ECE5D5] cursor-pointer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({ type: 'event', id: ev.id, label: ev.title })
                              }
                              aria-label={`Delete ${ev.title}`}
                              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FCE2E0] px-3 text-xs font-bold text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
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
                    className={`${cardCls} space-y-4`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                        Daily Madarsa Schedule
                      </h3>
                      <label className="flex items-center gap-2 rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-3 py-1.5 text-xs font-bold text-[#063B2C] dark:text-[#F3C46B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={madActive}
                          onChange={(e) => setMadActive(e.target.checked)}
                          className="h-4 w-4 accent-[#063B2C]"
                        />
                        <span>Madarsa Active</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className={labelCls}>Madarsa Name</label>
                        <input
                          value={madName}
                          onChange={(e) => setMadName(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Start Time</label>
                        <input
                          type="time"
                          value={madStart}
                          onChange={(e) => setMadStart(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>End Time</label>
                        <input
                          type="time"
                          value={madEnd}
                          onChange={(e) => setMadEnd(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Teacher Name</label>
                        <input
                          value={madTeacher}
                          onChange={(e) => setMadTeacher(e.target.value)}
                          placeholder="e.g. Qari Mohammed Yusuf"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Contact Number</label>
                        <input
                          value={madContact}
                          onChange={(e) => setMadContact(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Notes</label>
                        <input
                          value={madNotes}
                          onChange={(e) => setMadNotes(e.target.value)}
                          placeholder="e.g. Admissions open for children 5-14"
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div>
                      <p className={`${labelCls} mb-2`}>Operating Days</p>
                      <div className="flex flex-wrap gap-2">
                        {DAYS_OF_WEEK.map((day) => {
                          const checked = madDays.includes(day);
                          return (
                            <label
                              key={day}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                checked
                                  ? 'border-[#063B2C] bg-[#063B2C] text-white'
                                  : 'border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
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
                                className="sr-only"
                              />
                              <span>{day.slice(0, 3)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className={`${labelCls} mb-2`}>Subjects Taught</p>
                      <div className="flex flex-wrap gap-2">
                        {MADARSA_SUBJECTS.map((subj) => {
                          const checked = madSubjects.includes(subj);
                          return (
                            <label
                              key={subj}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                checked
                                  ? 'border-[#063B2C] bg-[#063B2C] text-white'
                                  : 'border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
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
                                className="sr-only"
                              />
                              <span>{subj}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <button type="submit" disabled={saving} className={primaryBtnCls}>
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
                        ramadanNotes: ramNotes,
                      });
                    }}
                    className={`${cardCls} space-y-4`}
                  >
                    <div>
                      <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                        Masjid Ramadan Sehri &amp; Iftar Schedule
                      </h3>
                      <p className="text-xs text-[#55635C] dark:text-slate-400">
                        Each user&apos;s personal Iftar countdown is automatically calculated from their GPS coordinates. Set your Masjid&apos;s Ramadan notice timings and notes below.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={labelCls}>Sehri Ends</label>
                        <input
                          type="time"
                          value={ramSehri}
                          onChange={(e) => setRamSehri(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#063B2C] dark:text-[#F3C46B]">
                          Masjid Iftar Time
                        </label>
                        <input
                          type="time"
                          value={ramIftar}
                          onChange={(e) => setRamIftar(e.target.value)}
                          className={`${inputCls} border-[#063B2C]/50 font-mono-tabular font-bold`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Ramadan Announcements / Iftar Arrangement Notes</label>
                        <textarea
                          rows={2}
                          placeholder="e.g. Daily community Iftar arranged in main courtyard; Itikaf registration open."
                          value={ramNotes}
                          onChange={(e) => setRamNotes(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] p-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                        />
                      </div>
                    </div>
                    <button type="submit" disabled={saving} className={primaryBtnCls}>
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
                    className={`${cardCls} space-y-4`}
                  >
                    <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                      Friday Jumu&apos;ah Timings
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={labelCls}>Khutbah Time</label>
                        <input
                          type="time"
                          value={jumKhutbah}
                          onChange={(e) => setJumKhutbah(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                          1st Jamaat Time *
                        </label>
                        <input
                          type="time"
                          required
                          value={jumFirst}
                          onChange={(e) => setJumFirst(e.target.value)}
                          className={`${inputCls} border-[#9A6B16]/50 font-mono-tabular font-bold`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>2nd Jamaat (Optional)</label>
                        <input
                          type="time"
                          value={jumSecond}
                          onChange={(e) => setJumSecond(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Additional Jamaat (Optional)</label>
                        <input
                          type="time"
                          value={jumAdditional}
                          onChange={(e) => setJumAdditional(e.target.value)}
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Remarks</label>
                        <input
                          placeholder="e.g. Urdu Bayan starts at 12:45 PM"
                          value={jumRemarks}
                          onChange={(e) => setJumRemarks(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <button type="submit" disabled={saving} className={primaryBtnCls}>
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
                      className={`${cardCls} space-y-4`}
                    >
                      <div>
                        <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                          Post Janaza Announcement
                        </h3>
                        <p className="text-xs text-[#55635C] dark:text-slate-400">
                          Automatically removed after the Janaza date passes.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className={labelCls}>Date *</label>
                          <input
                            type="date"
                            required
                            value={janDate}
                            onChange={(e) => setJanDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Prayer Time *</label>
                          <input
                            type="time"
                            required
                            value={janTime}
                            onChange={(e) => setJanTime(e.target.value)}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Namaz-e-Janaza Location *</label>
                          <input
                            required
                            value={janLocation}
                            onChange={(e) => setJanLocation(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Details *</label>
                          <textarea
                            required
                            rows={2}
                            placeholder="Namaz-e-Janaza & Qabristan burial details..."
                            value={janDetails}
                            onChange={(e) => setJanDetails(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] p-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                          />
                        </div>
                      </div>
                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Plus className="h-4 w-4" />
                        <span>Post Janaza Info</span>
                      </button>
                    </form>

                    <div className="space-y-2.5">
                      {(data.masjid.janazas ?? []).map((j) => (
                        <div
                          key={j.id}
                          className={`${cardCls} flex items-start justify-between gap-3 p-4 text-xs`}
                        >
                          <div>
                            <p className="font-bold text-[#141A17] dark:text-white">
                              <span className="font-mono-tabular">{j.janazaDate}</span> at{' '}
                              <span className="font-mono-tabular text-[#063B2C] dark:text-[#F3C46B]">
                                {formatTime12h(j.janazaTime)}
                              </span>{' '}
                              · {j.location}
                            </p>
                            <p className="mt-1 text-[#55635C] dark:text-slate-300">{j.details}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                type: 'janaza',
                                id: j.id,
                                label: `Janaza on ${j.janazaDate}`,
                              })
                            }
                            className={dangerIconBtnCls}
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
                        const url = editingNoticeId
                          ? `/api/masjid-admin/${masjidId}/notices/${editingNoticeId}`
                          : `/api/masjid-admin/${masjidId}/notices`;
                        const ok = await runSave(url, editingNoticeId ? 'PUT' : 'POST', {
                          category: notCategory,
                          title: notTitle,
                          body: notBody,
                          expiryDate: notExpiry,
                        });
                        if (ok) {
                          setEditingNoticeId(null);
                          setNotTitle('');
                          setNotBody('');
                          setNotExpiry('');
                        }
                      }}
                      className={`${cardCls} space-y-4`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                            {editingNoticeId ? 'Edit Masjid Notice' : 'Publish Masjid Notice (Text-Only)'}
                          </h3>
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            Optional expiry date auto-removes expired notices automatically.
                          </p>
                        </div>
                        {editingNoticeId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoticeId(null);
                              setNotTitle('');
                              setNotBody('');
                              setNotExpiry('');
                            }}
                            className="text-xs font-bold text-[#55635C] hover:underline cursor-pointer"
                          >
                            Cancel Edit
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className={labelCls}>Category</label>
                          <select
                            value={notCategory}
                            onChange={(e) => setNotCategory(e.target.value)}
                            className={inputCls}
                          >
                            <option value="Community Announcement">Community Announcement</option>
                            <option value="Timing Change Notice">Timing Change Notice</option>
                            <option value="Ramadan Update">Ramadan Update</option>
                            <option value="Welfare / Charity">Welfare / Charity</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Expiry Date (Optional)</label>
                          <input
                            type="date"
                            value={notExpiry}
                            onChange={(e) => setNotExpiry(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Notice Title *</label>
                          <input
                            required
                            value={notTitle}
                            onChange={(e) => setNotTitle(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Notice Message *</label>
                          <textarea
                            required
                            rows={3}
                            value={notBody}
                            onChange={(e) => setNotBody(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] p-3 text-sm text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none"
                          />
                        </div>
                      </div>
                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <Plus className="h-4 w-4" />
                        <span>{editingNoticeId ? 'Save Notice Changes' : 'Publish Text-Only Notice'}</span>
                      </button>
                    </form>

                    <div className="space-y-2.5">
                      {(data.masjid.notices ?? []).map((n) => (
                        <div
                          key={n.id}
                          className={`${cardCls} flex items-start justify-between gap-3 p-4 text-xs`}
                        >
                          <div>
                            <p className="text-[11px] font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                              {n.category} {n.expiryDate ? `· Expires ${n.expiryDate}` : ''}
                            </p>
                            <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                              {n.title}
                            </p>
                            <p className="mt-1 text-[#55635C] dark:text-slate-300">{n.body}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoticeId(n.id);
                                setNotCategory(n.category);
                                setNotTitle(n.title);
                                setNotBody(n.body);
                                setNotExpiry(n.expiryDate || '');
                              }}
                              aria-label={`Edit ${n.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F2E9] text-[#063B2C] hover:bg-[#ECE5D5] cursor-pointer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({ type: 'notice', id: n.id, label: n.title })
                              }
                              className={dangerIconBtnCls}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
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
                    className={`${cardCls} space-y-4`}
                  >
                    <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                      Masjid Facilities Checklist
                    </h3>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {FACILITY_OPTIONS.map((fac) => {
                        const checked = facilitiesDraft.includes(fac);
                        return (
                          <label
                            key={fac}
                            className={`flex items-center justify-between rounded-2xl border p-3.5 text-sm font-bold transition-colors cursor-pointer ${
                              checked
                                ? 'border-[#063B2C] bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-white'
                                : 'border-[#E6DEC8] dark:border-emerald-900/50 bg-white/80 dark:bg-[#0C1F19] text-[#55635C] dark:text-slate-300'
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
                              className="sr-only"
                            />
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                                checked
                                  ? 'border-[#063B2C] bg-[#063B2C] text-white'
                                  : 'border-[#C8D3CD] bg-white dark:bg-transparent'
                              }`}
                            >
                              {checked && <Check className="h-3.5 w-3.5" />}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <button type="submit" disabled={saving} className={primaryBtnCls}>
                      <Check className="h-4 w-4" />
                      <span>Save Facilities</span>
                    </button>
                  </form>
                )}

                {/* 14. STAFF & PIN SETTINGS (STRICT 2-MEMBER LIMIT GOVERNANCE) */}
                {section === 'members_settings' && (
                  <div className="space-y-5">
                    <div className={`${cardCls} space-y-4`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                            Authorised Masjid Staff (2-Member Limit)
                          </h3>
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            Strictly up to two authorised members (Committee Member, Imam, or Muazzin) can manage this Masjid. All access is isolated to {data.masjid.masjidCode || `Masjid #${masjidId}`}.
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 font-mono-tabular text-xs font-bold ${
                            data.slotsUsed >= data.slotsMax
                              ? 'bg-[#FCE2E0] text-[#B91C1C]'
                              : 'bg-[#063B2C] text-white'
                          }`}
                        >
                          {data.slotsUsed}/{data.slotsMax} Slots Used
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {data.members.filter((m) => m.status === 'active').length === 0 ? (
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            No active members assigned yet.
                          </p>
                        ) : (
                          data.members
                            .filter((m) => m.status === 'active')
                            .map((m, idx) => {
                              const canManageStaff =
                                data.loggedInRole === 'committee_member' ||
                                data.loggedInRole === 'super_admin';
                              return (
                                <div
                                  key={m.id}
                                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#132922] p-4"
                                >
                                  <div>
                                    <p className="text-sm font-bold text-[#141A17] dark:text-white">
                                      Slot {idx + 1}: {m.displayName || roleLabel(m.memberRole)}
                                    </p>
                                    <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-300">
                                      {roleLabel(m.memberRole)} &bull;{' '}
                                      <span className="font-mono-tabular">{m.maskedMobile}</span>
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="rounded-full bg-[#86EFAC] px-3 py-1 text-xs font-bold text-[#063B2C]">
                                      Active
                                    </span>
                                    {canManageStaff && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPendingDelete({
                                            type: 'staff',
                                            id: m.id,
                                            label: `${m.displayName || roleLabel(m.memberRole)} (${m.maskedMobile})`,
                                          })
                                        }
                                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#FCE2E0] px-2.5 text-xs font-bold text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                                      >
                                        <UserMinus className="h-3.5 w-3.5" />
                                        <span>Remove</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                        )}
                      </div>

                      {/* Pending Join Requests for THIS Masjid (Committee Member / Super Admin) */}
                      {(data.loggedInRole === 'committee_member' ||
                        data.loggedInRole === 'super_admin') &&
                        (data.pendingJoinRequests?.length ?? 0) > 0 && (
                          <div className="rounded-2xl border border-[#E6DEC8] bg-[#FEF6EB] dark:bg-[#1A241E] p-4 space-y-2.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#9A6B16] dark:text-[#F3C46B]">
                              Pending Join Requests ({data.pendingJoinRequests!.length})
                            </h4>
                            {data.pendingJoinRequests!.map((reqItem) => (
                              <div
                                key={reqItem.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE4DF] bg-white dark:bg-[#0C1F19] p-3 text-xs"
                              >
                                <div>
                                  <p className="font-bold text-[#141A17] dark:text-white">
                                    {reqItem.applicantName} ({roleLabel(reqItem.applicantRole)})
                                  </p>
                                  <p className="font-mono-tabular text-[#55635C] dark:text-slate-400">
                                    {reqItem.maskedMobile}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={saving || data.slotsUsed >= data.slotsMax}
                                    onClick={() =>
                                      void runSave(
                                        `/api/masjid-admin/${masjidId}/join-requests/${reqItem.id}/review`,
                                        'POST',
                                        { action: 'approve' }
                                      )
                                    }
                                    className="rounded-xl bg-[#063B2C] px-3 py-1.5 font-bold text-white hover:bg-[#042C21] disabled:opacity-40 cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() =>
                                      void runSave(
                                        `/api/masjid-admin/${masjidId}/join-requests/${reqItem.id}/review`,
                                        'POST',
                                        { action: 'reject' }
                                      )
                                    }
                                    className="rounded-xl bg-[#FCE2E0] px-3 py-1.5 font-bold text-[#B91C1C] cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                      {/* Add 2nd Authorised Member (Committee Member / Super Admin) */}
                      {(data.loggedInRole === 'committee_member' ||
                        data.loggedInRole === 'super_admin') && (
                        <div className="rounded-2xl border border-[#DCE4DF] dark:border-emerald-900/50 bg-[#F6F2E9]/50 dark:bg-[#081712]/70 p-4 space-y-3">
                          <div className="flex items-center gap-2">
                            <UserPlus className="h-4 w-4 text-[#063B2C] dark:text-[#F3C46B]" />
                            <h4 className="text-sm font-bold text-[#141A17] dark:text-white">
                              Add 2nd Authorised Staff Member
                            </h4>
                          </div>
                          {data.slotsUsed >= data.slotsMax ? (
                            <p className="text-xs font-semibold text-[#B91C1C] dark:text-rose-300">
                              2/2 Member Limit Reached. Remove an existing member above before adding a replacement.
                            </p>
                          ) : (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                setStaffRecoveryNotice(null);
                                setSaving(true);
                                setBanner(null);
                                try {
                                  const res = await authFetch(`/api/masjid-admin/${masjidId}/staff`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      displayName: newStaffName,
                                      mobileNumber: newStaffMobile,
                                      pin: newStaffPin,
                                      memberRole: newStaffRole,
                                    }),
                                  });
                                  const json = (await res.json().catch(() => ({}))) as {
                                    message?: string;
                                    error?: string;
                                    recoveryCode?: string;
                                  };
                                  if (!res.ok) {
                                    setBanner({
                                      type: 'error',
                                      text: json.error || 'Could not add staff member.',
                                    });
                                    return;
                                  }
                                  setBanner({
                                    type: 'success',
                                    text: json.message || 'Authorised staff member added!',
                                  });
                                  if (json.recoveryCode) {
                                    setStaffRecoveryNotice(
                                      `New staff 6-digit PIN Recovery Code: ${json.recoveryCode} — please share securely with the staff member.`
                                    );
                                  }
                                  setNewStaffName('');
                                  setNewStaffMobile('');
                                  setNewStaffPin('');
                                  onDataChanged();
                                  await loadDashboard();
                                } finally {
                                  setSaving(false);
                                }
                              }}
                              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                            >
                              <div>
                                <label className={labelCls}>Full Name *</label>
                                <input
                                  required
                                  placeholder="e.g., Maulana Bilal"
                                  value={newStaffName}
                                  onChange={(e) => setNewStaffName(e.target.value)}
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className={labelCls}>Role *</label>
                                <select
                                  value={newStaffRole}
                                  onChange={(e) => setNewStaffRole(e.target.value as MasjidMemberRole)}
                                  className={inputCls}
                                >
                                  <option value="imam">Imam</option>
                                  <option value="muazzin">Muazzin</option>
                                  <option value="committee_member">Committee Member</option>
                                </select>
                              </div>
                              <div>
                                <label className={labelCls}>10-Digit Mobile Number *</label>
                                <input
                                  required
                                  type="tel"
                                  inputMode="numeric"
                                  placeholder="9876543210"
                                  value={newStaffMobile}
                                  onChange={(e) => setNewStaffMobile(e.target.value)}
                                  className={`${inputCls} font-mono-tabular`}
                                />
                              </div>
                              <div>
                                <label className={labelCls}>Initial 4-Digit PIN (if new account)</label>
                                <input
                                  type="password"
                                  inputMode="numeric"
                                  maxLength={4}
                                  placeholder="••••"
                                  value={newStaffPin}
                                  onChange={(e) =>
                                    setNewStaffPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                                  }
                                  className={`${inputCls} font-mono-tabular tracking-widest`}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <button type="submit" disabled={saving} className={primaryBtnCls}>
                                  <UserPlus className="h-4 w-4" />
                                  <span>{saving ? 'Adding...' : 'Add Authorised Member'}</span>
                                </button>
                              </div>
                            </form>
                          )}
                          {staffRecoveryNotice && (
                            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
                              {staffRecoveryNotice}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/70 dark:bg-[#132922] p-4 text-xs text-[#55635C] dark:text-slate-300">
                        <p className="font-bold text-[#141A17] dark:text-white">
                          Your Permitted Modules:
                        </p>
                        <p className="mt-1 capitalize">
                          {data.allowedPermissions.map((p) => p.replace('_', ' ')).join(' · ')}
                        </p>
                      </div>
                    </div>

                    {/* Change Own 4-Digit PIN */}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setPinRecoveryNotice(null);
                        if (nextPin !== confirmNextPin) {
                          setBanner({ type: 'error', text: 'New 4-digit PIN and Confirm PIN do not match.' });
                          return;
                        }
                        setSaving(true);
                        setBanner(null);
                        try {
                          const res = await authFetch(`/api/masjid-admin/${masjidId}/change-pin`, {
                            method: 'PUT',
                            body: JSON.stringify({ currentPin, newPin: nextPin }),
                          });
                          const json = (await res.json().catch(() => ({}))) as {
                            message?: string;
                            error?: string;
                            newRecoveryCode?: string;
                          };
                          if (!res.ok) {
                            setBanner({ type: 'error', text: json.error || 'Could not update PIN.' });
                            return;
                          }
                          setBanner({ type: 'success', text: json.message || 'PIN updated securely!' });
                          if (json.newRecoveryCode) {
                            setPinRecoveryNotice(
                              `Save your new 6-digit Recovery Code: ${json.newRecoveryCode}`
                            );
                          }
                          setCurrentPin('');
                          setNextPin('');
                          setConfirmNextPin('');
                          await loadDashboard();
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className={`${cardCls} space-y-4`}
                    >
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-4.5 w-4.5 text-[#063B2C] dark:text-[#F3C46B]" />
                        <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                          Change My 4-Digit Staff PIN
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className={labelCls}>Current 4-Digit PIN</label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="••••"
                            value={currentPin}
                            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            className={`${inputCls} font-mono-tabular tracking-widest`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>New 4-Digit PIN *</label>
                          <input
                            required
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="••••"
                            value={nextPin}
                            onChange={(e) => setNextPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            className={`${inputCls} font-mono-tabular tracking-widest`}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Confirm New PIN *</label>
                          <input
                            required
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="••••"
                            value={confirmNextPin}
                            onChange={(e) =>
                              setConfirmNextPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                            }
                            className={`${inputCls} font-mono-tabular tracking-widest`}
                          />
                        </div>
                      </div>
                      {pinRecoveryNotice && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
                          {pinRecoveryNotice}
                        </div>
                      )}
                      <button type="submit" disabled={saving} className={primaryBtnCls}>
                        <KeyRound className="h-4 w-4" />
                        <span>Update 4-Digit PIN</span>
                      </button>
                    </form>
                  </div>
                )}

                {/* 15. MASJID AUDIT LOGS (STRICTLY MASJID_ID ISOLATED) */}
                {section === 'audit_logs' && (
                  <div className="space-y-5">
                    <div className={`${cardCls} space-y-4`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                            Masjid Activity &amp; Audit Logs
                          </h3>
                          <p className="text-xs text-[#55635C] dark:text-slate-400">
                            Immutable change trail strictly isolated to {data.masjid.name} ({data.masjid.masjidCode || `#${masjidId}`}).
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'all', label: 'All' },
                              { id: 'timings', label: 'Timings' },
                              { id: 'staff', label: 'Staff & PIN' },
                              { id: 'content', label: 'Content' },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setAuditFilter(tab.id)}
                              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                                auditFilter === tab.id
                                  ? 'bg-[#063B2C] text-white'
                                  : 'bg-[#F6F2E9] dark:bg-[#132922] text-[#141A17] dark:text-slate-200'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(() => {
                        const logs = (data.recentAudits ?? []).filter((log) => {
                          if (auditFilter === 'all') return true;
                          const act = log.action.toLowerCase();
                          if (auditFilter === 'timings') {
                            return (
                              act.includes('timing') ||
                              act.includes('jumuah') ||
                              act.includes('ramadan') ||
                              act.includes('taraweeh') ||
                              act.includes('report')
                            );
                          }
                          if (auditFilter === 'staff') {
                            return (
                              act.includes('member') ||
                              act.includes('staff') ||
                              act.includes('join') ||
                              act.includes('pin') ||
                              act.includes('login')
                            );
                          }
                          return (
                            act.includes('eid') ||
                            act.includes('event') ||
                            act.includes('notice') ||
                            act.includes('janaza') ||
                            act.includes('madarsa') ||
                            act.includes('profile') ||
                            act.includes('location') ||
                            act.includes('facilit')
                          );
                        });

                        if (logs.length === 0) {
                          return (
                            <p className="py-6 text-center text-xs text-[#55635C] dark:text-slate-400">
                              No audit log entries recorded for this filter yet.
                            </p>
                          );
                        }

                        return (
                          <div className="divide-y divide-[#E6DEC8]/70 dark:divide-emerald-900/40">
                            {logs.map((log) => (
                              <div
                                key={log.id}
                                className="flex flex-wrap items-start justify-between gap-2 py-3 text-xs"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-lg bg-[#063B2C]/10 dark:bg-emerald-900/50 px-2 py-0.5 font-bold text-[#063B2C] dark:text-emerald-300 capitalize">
                                      {log.action.replace(/_/g, ' ')}
                                    </span>
                                    <span className="font-semibold text-[#141A17] dark:text-white capitalize">
                                      {roleLabel(log.actorRole)}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                                    Module: <span className="capitalize">{log.entityType.replace(/_/g, ' ')}</span>
                                    {log.entityId ? ` · Ref #${log.entityId}` : ''}
                                  </p>
                                </div>
                                <span className="font-mono-tabular text-[11px] text-[#55635C] dark:text-slate-400">
                                  {new Date(log.createdAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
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

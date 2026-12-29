import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Megaphone,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { MasjidMemberRole, MasjidRecord, PrayerName } from '../types/masjid';
import { formatTime12h, PRAYERS } from '../utils/time';

interface AdminOverviewResponse {
  role: string;
  stats: {
    totalMasjids: number;
    verifiedMasjids: number;
    pendingApprovals: number;
    totalUsers: number;
    activeMasjidAdmins: number;
    reportedIncorrectTimings: number;
  };
  masjids: MasjidRecord[];
  reports: Array<{
    id: number;
    masjidId: number | null;
    externalMasjidName: string;
    reportedByEmail: string;
    prayerName: string;
    suggestedAzaan: string;
    suggestedJamaat: string;
    notes: string;
    status: string;
    createdAt: string;
  }>;
  timingHistory: Array<{
    id: number;
    masjidId: number;
    prayerName: string;
    oldAzaan: string;
    oldJamaat: string;
    newAzaan: string;
    newJamaat: string;
    changedByEmail: string;
    changedByRole: string;
    changedAt: string;
  }>;
  users: Array<{
    id: number;
    userCode: string;
    email: string;
    mobileNumber: string;
    displayName: string;
    role: string;
    lastArea?: string;
    lastCity?: string;
    createdAt?: string;
  }>;
  masjidMembers?: Array<{
    id: number;
    masjidId: number;
    userId: number;
    memberRole: MasjidMemberRole;
    mobileNumber: string;
    maskedMobile: string;
    status: 'active' | 'removed';
    assignedBy: string;
    removedBy: string;
    removalReason: string;
    createdAt: string;
    removedAt: string | null;
  }>;
  registrationRequests?: Array<{
    id: number;
    requestType: 'new_masjid' | 'join_existing';
    masjidId: number | null;
    applicantUserId: number;
    applicantMobile: string;
    applicantRole: MasjidMemberRole;
    submittedName: string;
    submittedArea: string;
    submittedCity: string;
    submittedAddress: string;
    status: string;
    reviewNotes: string;
    createdAt: string;
  }>;
  loginActivity?: Array<{
    id: number;
    userId: number | null;
    identifier: string;
    authMethod: string;
    ipAddress: string;
    success: boolean;
    createdAt: string;
  }>;
  auditLogs?: Array<{
    id: number;
    actorIdentifier: string;
    actorRole: string;
    masjidId: number | null;
    action: string;
    entityType: string;
    ipAddress: string;
    createdAt: string;
  }>;
  systemSettings?: Array<{
    settingKey: string;
    settingValue: string;
    updatedBy: string;
  }>;
}

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataChanged: () => void;
  onOpenMasjidDashboard?: (masjidId: number) => void;
}

type AdminTab =
  | 'requests'
  | 'masjids'
  | 'members'
  | 'reports'
  | 'users'
  | 'history'
  | 'audit'
  | 'settings';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  onDataChanged,
  onOpenMasjidDashboard,
}) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('requests');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add New Mosque form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newCity, setNewCity] = useState('Hyderabad');
  const [newPincode, setNewPincode] = useState('500060');
  const [newAddress, setNewAddress] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newLat, setNewLat] = useState('17.3680');
  const [newLng, setNewLng] = useState('78.5320');
  const [newIsHighway, setNewIsHighway] = useState(false);
  const [newZoharAzaan, setNewZoharAzaan] = useState('13:00');
  const [newZoharJamaat, setNewZoharJamaat] = useState('13:15');

  // Inline timing editor state
  const [editingMasjidId, setEditingMasjidId] = useState<number | null>(null);
  const [editPrayer, setEditPrayer] = useState<PrayerName>('Zohar');
  const [editAzaan, setEditAzaan] = useState('13:00');
  const [editJamaat, setEditJamaat] = useState('13:15');

  // Announcement form state
  const [annMasjidId, setAnnMasjidId] = useState<number | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // Assign Masjid Member form state (2-Member Slot Manager)
  const [assignUserId, setAssignUserId] = useState('');
  const [assignMasjidId, setAssignMasjidId] = useState('');
  const [assignRole, setAssignRole] = useState<MasjidMemberRole>('committee_member');
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);
  const [removalReason, setRemovalReason] = useState('');

  // System Setting editor
  const [settingKey, setSettingKey] = useState('auto_cleanup_interval_minutes');
  const [settingValue, setSettingValue] = useState('60');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Could not load Super Admin dashboard.');
        return;
      }
      const json = (await res.json()) as AdminOverviewResponse;
      setData(json);
      if (json.role !== 'super_admin') {
        setTab('masjids');
      }
    } catch {
      setError('Failed to connect to admin API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadOverview();
    }
  }, [isOpen, loadOverview]);

  if (!isOpen) return null;

  const isSuperAdmin = data?.role === 'super_admin';

  const notify = (msg: string) => {
    setError(null);
    setStatusMsg(msg);
    onDataChanged();
    window.setTimeout(() => setStatusMsg(null), 4000);
  };

  const handleCreateMasjid = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/masjids', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        area: newArea,
        city: newCity,
        pincode: newPincode,
        address: newAddress,
        contactPhone: newPhone,
        lat: Number(newLat),
        lng: Number(newLng),
        isHighwayMasjid: newIsHighway,
        isVerified: true,
        timings: {
          Fajr: { azaan: '05:30', jamaat: '05:50' },
          Zohar: { azaan: newZoharAzaan, jamaat: newZoharJamaat },
          Asr: { azaan: '16:45', jamaat: '17:00' },
          Maghrib: { azaan: '18:08', jamaat: '18:13' },
          Isha: { azaan: '19:45', jamaat: '20:05' },
        },
      }),
    });
    if (res.ok) {
      setShowAddForm(false);
      setNewName('');
      setNewArea('');
      setNewAddress('');
      await loadOverview();
      notify('New Masjid added to PostgreSQL database.');
    }
  };

  const handleUpdateMasjidFlags = async (
    dbId: number,
    patch: { isVerified?: boolean; approvalStatus?: 'approved' | 'rejected' }
  ) => {
    const res = await authFetch(`/api/admin/masjids/${dbId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await loadOverview();
      notify('Masjid status updated.');
    }
  };

  const handleDeleteMasjid = async (dbId: number) => {
    const res = await authFetch(`/api/admin/masjids/${dbId}`, { method: 'DELETE' });
    if (res.ok) {
      await loadOverview();
      notify('Masjid removed.');
    }
  };

  const handleSaveTiming = async (dbId: number) => {
    const res = await authFetch(`/api/admin/masjids/${dbId}/timings`, {
      method: 'PUT',
      body: JSON.stringify({
        prayerName: editPrayer,
        azaanTime: editAzaan,
        jamaatTime: editJamaat,
      }),
    });
    if (res.ok) {
      setEditingMasjidId(null);
      await loadOverview();
      notify(`${editPrayer} timing updated and recorded in audit history.`);
    }
  };

  const handlePostAnnouncement = async (dbId: number) => {
    const res = await authFetch(`/api/admin/masjids/${dbId}/announcements`, {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, body: annBody, eventDate: 'Today' }),
    });
    if (res.ok) {
      setAnnMasjidId(null);
      setAnnTitle('');
      setAnnBody('');
      await loadOverview();
      notify('Announcement published.');
    }
  };

  const handleResolveReport = async (reportId: number, action: 'approve' | 'reject') => {
    const res = await authFetch(`/api/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await loadOverview();
      notify(
        action === 'approve'
          ? 'Timing report approved and applied live!'
          : 'Timing report rejected.'
      );
    }
  };

  const handleReviewRegistration = async (requestId: number, action: 'approve' | 'reject') => {
    setError(null);
    const res = await authFetch(`/api/super-admin/requests/${requestId}/review`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    if (!res.ok) {
      setError(body.error || 'Could not process registration request.');
      return;
    }
    await loadOverview();
    notify(body.message || `Request ${action}d.`);
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignUserId || !assignMasjidId) return;
    setError(null);
    const res = await authFetch('/api/super-admin/members/assign', {
      method: 'POST',
      body: JSON.stringify({
        targetUserId: Number(assignUserId),
        masjidDbId: Number(assignMasjidId),
        memberRole: assignRole,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    if (!res.ok) {
      setError(body.error || 'Could not assign member.');
      return;
    }
    await loadOverview();
    notify(body.message || 'Authorised Masjid Member assigned!');
  };

  const handleRemoveMember = async (memberId: number) => {
    setError(null);
    const res = await authFetch('/api/super-admin/members/remove', {
      method: 'POST',
      body: JSON.stringify({
        memberId,
        reason: removalReason.trim() || 'Removed by Super Admin',
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    if (!res.ok) {
      setError(body.error || 'Failed to remove member.');
      return;
    }
    setRemovingMemberId(null);
    setRemovalReason('');
    await loadOverview();
    notify(body.message || 'Member removed and slot freed.');
  };

  const handleRunCleanup = async () => {
    const res = await authFetch('/api/super-admin/cleanup-expired', { method: 'POST' });
    const body = (await res.json().catch(() => ({}))) as {
      deletedEvents?: number;
      deletedJanazas?: number;
      deletedNotices?: number;
    };
    if (res.ok) {
      await loadOverview();
      notify(
        `Expired cleanup complete: ${body.deletedEvents ?? 0} events, ${body.deletedJanazas ?? 0} Janaza, ${body.deletedNotices ?? 0} notices removed.`
      );
    }
  };

  const handleSaveSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/super-admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ settingKey, settingValue }),
    });
    if (res.ok) {
      await loadOverview();
      notify(`System setting "${settingKey}" saved.`);
    }
  };

  const pendingRegCount =
    data?.registrationRequests?.filter((r) => r.status === 'pending').length ?? 0;

  const patternCls =
    tab === 'members' || tab === 'audit' ? 'screen-pattern-crescents' : 'screen-pattern-rub';
  const cardCls =
    'rounded-[20px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white/92 dark:bg-[#0C1F19]/92 shadow-xs backdrop-blur-[2px]';
  const inputCls =
    'h-10 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/55 dark:bg-[#132922] px-3 text-xs text-[#141A17] dark:text-white focus:border-[#063B2C] focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/65 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-dash-title"
    >
      <div className="safe-top safe-bottom flex h-full sm:h-[94dvh] w-full max-w-6xl flex-col overflow-hidden sm:rounded-[28px] border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#081712] shadow-2xl">
        {/* Heritage Emerald Super Admin Header */}
        <header className="flex items-center justify-between gap-3 bg-[#063B2C] px-4 sm:px-6 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#F3C46B]">
                {isSuperAdmin ? 'Super Admin' : 'Masjid Management'}
              </p>
              <h2
                id="admin-dash-title"
                className="truncate font-display-serif text-lg sm:text-2xl font-bold text-white"
              >
                {isSuperAdmin ? 'System Approvals & Control' : 'Masjid Management Panel'}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview()}
              aria-label="Refresh admin data"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin dashboard"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 ${patternCls}`}>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[20px] border border-[#F5B7B1] bg-[#FCE2E0] dark:border-rose-900 dark:bg-rose-950/60 p-4 text-sm font-bold text-[#B91C1C] dark:text-rose-200 whitespace-pre-line"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl border border-[#86EFAC] bg-[#86EFAC]/25 dark:border-emerald-900 dark:bg-emerald-950/60 px-4 py-3 text-xs font-bold text-[#063B2C] dark:text-emerald-200">
              {statusMsg}
            </div>
          )}

          {data && (
            <>
              {/* 6 Dashboard KPI Statistics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Masjids', value: data.stats.totalMasjids, tone: 'text-[#063B2C] dark:text-[#86EFAC]' },
                  { label: 'Pending', value: data.stats.pendingApprovals, tone: 'text-[#9A6B16] dark:text-[#F3C46B]' },
                  { label: 'Users', value: data.stats.totalUsers, tone: 'text-[#141A17] dark:text-white' },
                  { label: 'Verified', value: data.stats.verifiedMasjids, tone: 'text-[#063B2C] dark:text-emerald-300' },
                  { label: 'Members', value: data.stats.activeMasjidAdmins, tone: 'text-[#063B2C] dark:text-emerald-300' },
                  { label: 'Open Reports', value: data.stats.reportedIncorrectTimings, tone: 'text-[#B91C1C] dark:text-rose-400' },
                ].map((stat) => (
                  <div key={stat.label} className={`${cardCls} p-4`}>
                    <p className="text-[11px] font-semibold text-[#55635C] dark:text-slate-400">
                      {stat.label}
                    </p>
                    <p className={`mt-1 font-mono-tabular text-2xl font-bold ${stat.tone}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/60 bg-[#F6F2E9] dark:bg-[#132922] p-1">
                  {(
                    [
                      ...(isSuperAdmin
                        ? [
                            {
                              id: 'requests' as const,
                              label: `Approvals (${pendingRegCount})`,
                            },
                          ]
                        : []),
                      { id: 'masjids' as const, label: `Masjids (${data.masjids.length})` },
                      ...(isSuperAdmin
                        ? [
                            {
                              id: 'members' as const,
                              label: `2-Slot Members (${data.stats.activeMasjidAdmins})`,
                            },
                          ]
                        : []),
                      {
                        id: 'reports' as const,
                        label: `Reports (${data.stats.reportedIncorrectTimings})`,
                      },
                      ...(isSuperAdmin
                        ? [
                            { id: 'users' as const, label: `Users (${data.users.length})` },
                            { id: 'history' as const, label: 'Timing History' },
                            { id: 'audit' as const, label: 'Audit & Logins' },
                            { id: 'settings' as const, label: 'Settings' },
                          ]
                        : [{ id: 'history' as const, label: 'Timing History' }]),
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`min-h-[36px] rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                        tab === item.id
                          ? 'bg-[#063B2C] text-white shadow-xs'
                          : 'text-[#55635C] dark:text-slate-300 hover:text-[#141A17] dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {isSuperAdmin && tab === 'masjids' && (
                  <button
                    type="button"
                    onClick={() => setShowAddForm((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add New Masjid</span>
                  </button>
                )}
              </div>

              {/* TAB: REGISTRATION & MEMBER REQUESTS QUEUE */}
              {tab === 'requests' && isSuperAdmin && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display-serif text-lg font-bold text-[#141A17] dark:text-white">
                      Pending Masjid Approvals
                    </h3>
                    <span className="font-mono-tabular text-xs font-bold text-[#9A6B16] dark:text-[#F3C46B]">
                      {pendingRegCount} pending
                    </span>
                  </div>

                  {(!data.registrationRequests || data.registrationRequests.length === 0) ? (
                    <div className={`${cardCls} p-8 text-center text-xs text-[#55635C] dark:text-slate-400`}>
                      <ClipboardCheck className="mx-auto h-8 w-8 text-[#063B2C] dark:text-[#86EFAC] mb-2" />
                      No Masjid registration or member access requests yet.
                    </div>
                  ) : (
                    data.registrationRequests.map((reqItem) => {
                      const targetMasjid = data.masjids.find((m) => m.dbId === reqItem.masjidId);
                      const slotsUsed = targetMasjid?.memberSlotsUsed ?? 0;
                      const slotsMax = targetMasjid?.memberSlotsMax ?? 2;
                      return (
                        <div
                          key={reqItem.id}
                          className={`${cardCls} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2.5 py-0.5 text-[11px] font-bold text-[#9A6B16] dark:text-[#F3C46B] uppercase">
                                {reqItem.requestType === 'new_masjid'
                                  ? 'New Masjid'
                                  : 'Join Existing'}
                              </span>
                              <span className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                                {reqItem.submittedName || targetMasjid?.name || `Masjid #${reqItem.masjidId}`}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold ${
                                  slotsUsed >= slotsMax
                                    ? 'bg-[#FCE2E0] text-[#B91C1C]'
                                    : 'bg-[#063B2C] text-white'
                                }`}
                              >
                                {slotsUsed}/{slotsMax} Slots
                              </span>
                            </div>
                            <p className="text-xs text-[#55635C] dark:text-slate-300">
                              Applicant Role:{' '}
                              <strong className="capitalize text-[#141A17] dark:text-white">
                                {reqItem.applicantRole.replace('_', ' ')}
                              </strong>{' '}
                              · Mobile: <span className="font-mono-tabular">{reqItem.applicantMobile}</span>
                            </p>
                            <p className="text-[11px] text-[#55635C] dark:text-slate-400">
                              {reqItem.submittedArea}, {reqItem.submittedCity} · {reqItem.submittedAddress} ·
                              Status: <strong className="uppercase text-[#063B2C] dark:text-[#86EFAC]">{reqItem.status}</strong>
                            </p>
                          </div>

                          {reqItem.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleReviewRegistration(reqItem.id, 'approve')}
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewRegistration(reqItem.id, 'reject')}
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FCE2E0] px-4 text-xs font-bold text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                              >
                                <XCircle className="h-4 w-4" />
                                <span>Reject</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* Quick shortcut to Members & Audit Logs (Matches Screenshot 10) */}
                  <button
                    type="button"
                    onClick={() => setTab('members')}
                    className={`${cardCls} flex w-full items-center justify-between gap-3 p-4 text-left hover:border-[#063B2C] transition-colors cursor-pointer`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                        <Users className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                          Manage Members &amp; Audit Logs
                        </p>
                        <p className="text-xs text-[#55635C] dark:text-slate-400">
                          Review 2/2 Masjid slot allocations, remove members, and inspect audit events
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[#063B2C] dark:text-[#F3C46B]" />
                  </button>
                </div>
              )}

              {/* ADD NEW MASJID FORM */}
              {showAddForm && tab === 'masjids' && (
                <form
                  onSubmit={handleCreateMasjid}
                  className={`${cardCls} grid grid-cols-1 gap-3 p-4 sm:grid-cols-3`}
                >
                  <input
                    required
                    placeholder="Masjid Name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="Area (e.g. Kothapet)"
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="City"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="Full Address"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    className={`${inputCls} sm:col-span-2`}
                  />
                  <input
                    placeholder="PIN Code"
                    value={newPincode}
                    onChange={(e) => setNewPincode(e.target.value)}
                    className={`${inputCls} font-mono-tabular`}
                  />
                  <input
                    required
                    placeholder="Latitude"
                    value={newLat}
                    onChange={(e) => setNewLat(e.target.value)}
                    className={`${inputCls} font-mono-tabular`}
                  />
                  <input
                    required
                    placeholder="Longitude"
                    value={newLng}
                    onChange={(e) => setNewLng(e.target.value)}
                    className={`${inputCls} font-mono-tabular`}
                  />
                  <input
                    placeholder="Contact Phone"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className={`${inputCls} font-mono-tabular`}
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#55635C] dark:text-slate-300">
                    <span>Zohar Azaan:</span>
                    <input
                      type="time"
                      value={newZoharAzaan}
                      onChange={(e) => setNewZoharAzaan(e.target.value)}
                      className="rounded-lg border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-2 py-1 font-mono-tabular"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#55635C] dark:text-slate-300">
                    <span>Zohar Jamaat:</span>
                    <input
                      type="time"
                      value={newZoharJamaat}
                      onChange={(e) => setNewZoharJamaat(e.target.value)}
                      className="rounded-lg border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-2 py-1 font-mono-tabular"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#141A17] dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newIsHighway}
                      onChange={(e) => setNewIsHighway(e.target.checked)}
                      className="h-4 w-4 accent-[#063B2C]"
                    />
                    <span>Highway Masjid</span>
                  </label>
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="min-h-[38px] rounded-xl border border-[#C8D3CD] px-4 text-xs font-bold text-[#55635C] dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[38px] rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                    >
                      Create Masjid
                    </button>
                  </div>
                </form>
              )}

              {/* TAB: MASJID MANAGEMENT */}
              {tab === 'masjids' && (
                <div className="space-y-3">
                  {data.masjids.map((m) => (
                    <div key={m.id} className={`${cardCls} p-4 space-y-3`}>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                              {m.name}
                            </h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                m.isVerified
                                  ? 'bg-[#86EFAC] text-[#063B2C]'
                                  : 'bg-[#F6F2E9] text-[#9A6B16]'
                              }`}
                            >
                              {m.isVerified ? 'Verified' : 'Unverified'} · {m.approvalStatus}
                            </span>
                            <span className="rounded-full bg-[#063B2C] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-white">
                              {m.memberSlotsUsed ?? 0}/{m.memberSlotsMax ?? 2} Slots
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#55635C] dark:text-slate-400">
                            {m.area}, {m.city} ({m.pincode}) · GPS{' '}
                            <span className="font-mono-tabular">
                              {m.lat.toFixed(4)}, {m.lng.toFixed(4)}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {onOpenMasjidDashboard && m.dbId && (
                            <button
                              type="button"
                              onClick={() => onOpenMasjidDashboard(m.dbId!)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#063B2C] px-3 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> Full Dashboard
                            </button>
                          )}

                          {isSuperAdmin && m.approvalStatus === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateMasjidFlags(m.dbId!, {
                                    approvalStatus: 'approved',
                                    isVerified: true,
                                  })
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#063B2C] px-3 text-xs font-bold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateMasjidFlags(m.dbId!, { approvalStatus: 'rejected' })
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#FCE2E0] px-3 text-xs font-bold text-[#B91C1C] cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </button>
                            </>
                          )}

                          {isSuperAdmin && m.approvalStatus === 'approved' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateMasjidFlags(m.dbId!, { isVerified: !m.isVerified })
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3 text-xs font-bold text-[#141A17] dark:text-slate-200 cursor-pointer"
                            >
                              <ShieldCheck className="h-3.5 w-3.5 text-[#063B2C] dark:text-[#86EFAC]" />
                              {m.isVerified ? 'Unverify' : 'Verify'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingMasjidId(editingMasjidId === m.dbId ? null : m.dbId!);
                              setEditPrayer('Zohar');
                              setEditAzaan(m.timings.Zohar?.azaan ?? '13:00');
                              setEditJamaat(m.timings.Zohar?.jamaat ?? '13:15');
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3 text-xs font-bold text-[#141A17] dark:text-slate-200 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5 text-[#063B2C] dark:text-[#F3C46B]" /> Quick Time
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setAnnMasjidId(annMasjidId === m.dbId ? null : m.dbId!)
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3 text-xs font-bold text-[#141A17] dark:text-slate-200 cursor-pointer"
                          >
                            <Megaphone className="h-3.5 w-3.5 text-[#9A6B16] dark:text-[#F3C46B]" /> Announce
                          </button>

                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMasjid(m.dbId!)}
                              aria-label={`Delete ${m.name}`}
                              className="flex h-[34px] w-[34px] items-center justify-center rounded-xl bg-[#FCE2E0] text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {editingMasjidId === m.dbId && (
                        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#132922] p-3 text-xs">
                          <select
                            value={editPrayer}
                            onChange={(e) => {
                              const p = e.target.value as PrayerName;
                              setEditPrayer(p);
                              setEditAzaan(m.timings[p]?.azaan ?? '13:00');
                              setEditJamaat(m.timings[p]?.jamaat ?? '13:15');
                            }}
                            className="h-9 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-2.5 font-bold"
                          >
                            {PRAYERS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1.5 font-semibold">
                            <span>Azaan</span>
                            <input
                              type="time"
                              value={editAzaan}
                              onChange={(e) => setEditAzaan(e.target.value)}
                              className="h-9 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-2 font-mono-tabular"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            <span>Jamaat</span>
                            <input
                              type="time"
                              value={editJamaat}
                              onChange={(e) => setEditJamaat(e.target.value)}
                              className="h-9 rounded-xl border border-[#063B2C]/50 bg-white dark:bg-[#0C1F19] px-2 font-mono-tabular font-bold"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleSaveTiming(m.dbId!)}
                            className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#063B2C] px-3.5 font-bold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Save &amp; Log
                          </button>
                        </div>
                      )}

                      {annMasjidId === m.dbId && (
                        <div className="flex flex-col gap-2 rounded-2xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9] dark:bg-[#132922] p-3 sm:flex-row">
                          <input
                            placeholder="Announcement title"
                            value={annTitle}
                            onChange={(e) => setAnnTitle(e.target.value)}
                            className="h-9 flex-1 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-3 text-xs"
                          />
                          <input
                            placeholder="Announcement details..."
                            value={annBody}
                            onChange={(e) => setAnnBody(e.target.value)}
                            className="h-9 flex-2 rounded-xl border border-[#C8D3CD] dark:border-emerald-900/60 bg-white dark:bg-[#0C1F19] px-3 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handlePostAnnouncement(m.dbId!)}
                            className="h-9 rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white cursor-pointer"
                          >
                            Post
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* TAB: 2-MEMBER SLOT GOVERNANCE MANAGER */}
              {tab === 'members' && isSuperAdmin && (
                <div className="space-y-4">
                  <form onSubmit={handleAssignMember} className={`${cardCls} p-4 space-y-3`}>
                    <div className="flex items-center gap-2 font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                      <Users className="h-4.5 w-4.5 text-[#063B2C] dark:text-[#F3C46B]" />
                      <span>Assign / Replace Authorised Member (Strict Max 2 per Masjid)</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <select
                        required
                        value={assignUserId}
                        onChange={(e) => setAssignUserId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Select User (USR ID)</option>
                        {data.users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.userCode} · {u.mobileNumber || u.email} ({u.role})
                          </option>
                        ))}
                      </select>
                      <select
                        required
                        value={assignMasjidId}
                        onChange={(e) => setAssignMasjidId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Select Masjid</option>
                        {data.masjids.map((m) => (
                          <option key={m.id} value={m.dbId}>
                            {m.name} ({m.memberSlotsUsed ?? 0}/{m.memberSlotsMax ?? 2} slots)
                          </option>
                        ))}
                      </select>
                      <select
                        value={assignRole}
                        onChange={(e) => setAssignRole(e.target.value as MasjidMemberRole)}
                        className={inputCls}
                      >
                        <option value="committee_member">Committee Member</option>
                        <option value="imam">Imam</option>
                        <option value="muazzin">Muazzin</option>
                      </select>
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-xl bg-[#063B2C] px-4 text-xs font-bold text-white hover:bg-[#042C21] cursor-pointer"
                      >
                        Assign Authorised Member
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    {(data.masjidMembers ?? []).map((mem) => {
                      const masjidObj = data.masjids.find((m) => m.dbId === mem.masjidId);
                      const userObj = data.users.find((u) => u.id === mem.userId);
                      const slotsUsed = masjidObj?.memberSlotsUsed ?? 0;
                      const slotsMax = masjidObj?.memberSlotsMax ?? 2;
                      return (
                        <div key={mem.id} className={`${cardCls} p-4 space-y-2.5`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                                  {masjidObj?.name || `Masjid #${mem.masjidId}`}
                                </p>
                                <span className="rounded-full bg-[#063B2C] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-white">
                                  {slotsUsed}/{slotsMax}
                                </span>
                                <span className="rounded-full bg-[#F6F2E9] dark:bg-[#132922] px-2.5 py-0.5 text-[11px] font-bold capitalize text-[#9A6B16] dark:text-[#F3C46B]">
                                  {mem.memberRole.replace('_', ' ')}
                                </span>
                              </div>
                              <p className="text-[#55635C] dark:text-slate-300">
                                User: <strong className="font-mono-tabular">{userObj?.userCode || `#${mem.userId}`}</strong> · Mobile:{' '}
                                <span className="font-mono-tabular">{mem.mobileNumber}</span> · Status:{' '}
                                <strong
                                  className={
                                    mem.status === 'active'
                                      ? 'text-[#063B2C] dark:text-[#86EFAC]'
                                      : 'text-slate-400'
                                  }
                                >
                                  {mem.status.toUpperCase()}
                                </strong>
                                {mem.removalReason ? ` · Reason: ${mem.removalReason}` : ''}
                              </p>
                            </div>

                            {mem.status === 'active' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRemovingMemberId(removingMemberId === mem.id ? null : mem.id)
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FCE2E0] px-3.5 text-xs font-bold text-[#B91C1C] hover:bg-[#F9CECA] cursor-pointer"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>

                          {removingMemberId === mem.id && (
                            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#FCE2E0]/75 dark:bg-rose-950/40 p-3">
                              <input
                                placeholder="Reason for removal (e.g. Left committee)"
                                value={removalReason}
                                onChange={(e) => setRemovalReason(e.target.value)}
                                className="h-9 flex-1 rounded-xl border border-[#F5B7B1] bg-white dark:bg-[#0C1F19] px-3 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleRemoveMember(mem.id)}
                                className="h-9 rounded-xl bg-[#B91C1C] px-4 text-xs font-bold text-white cursor-pointer"
                              >
                                Confirm Remove &amp; Free Slot
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB: REPORTED TIMINGS QUEUE */}
              {tab === 'reports' && (
                <div className="space-y-2.5">
                  {data.reports.length === 0 ? (
                    <p className={`${cardCls} p-6 text-center text-xs text-slate-500 dark:text-slate-400`}>
                      No timing correction reports submitted yet.
                    </p>
                  ) : (
                    data.reports.map((r) => {
                      const masjidName =
                        data.masjids.find((m) => m.dbId === r.masjidId)?.name ||
                        r.externalMasjidName ||
                        'Community Mosque';
                      return (
                        <div
                          key={r.id}
                          className={`flex flex-col gap-3 ${cardCls} p-4 sm:flex-row sm:items-center sm:justify-between`}
                        >
                          <div>
                            <p className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                              {masjidName}{' '}
                              <span className="font-sans text-xs font-semibold text-[#9A6B16] dark:text-[#F3C46B]">
                                · {r.prayerName}
                              </span>
                            </p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              Suggested Azaan:{' '}
                              <span className="font-mono-tabular font-semibold text-[#141A17] dark:text-slate-100">
                                {formatTime12h(r.suggestedAzaan)}
                              </span>{' '}
                              · Jamaat:{' '}
                              <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-[#86EFAC]">
                                {formatTime12h(r.suggestedJamaat)}
                              </span>
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              By {r.reportedByEmail} · Status:{' '}
                              <span className="font-semibold capitalize">{r.status}</span>
                              {r.notes ? ` · "${r.notes}"` : ''}
                            </p>
                          </div>

                          {r.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleResolveReport(r.id, 'approve')}
                                className="min-h-[38px] rounded-xl bg-[#063B2C] hover:bg-[#042C21] px-4 text-xs font-bold text-white cursor-pointer transition-colors"
                              >
                                Approve &amp; Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResolveReport(r.id, 'reject')}
                                className="min-h-[38px] rounded-xl bg-[#FCE2E0] hover:bg-[#FAD2CE] dark:bg-rose-950/60 dark:hover:bg-rose-900/60 px-4 text-xs font-bold text-[#B91C1C] dark:text-rose-300 cursor-pointer transition-colors"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB: REGISTERED USERS */}
              {tab === 'users' && isSuperAdmin && (
                <div className={`overflow-x-auto ${cardCls}`}>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F2E9] dark:bg-[#132922] text-[#5C6660] dark:text-emerald-200/80 border-b border-[#E6DEC8] dark:border-emerald-900/50">
                      <tr>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          User ID
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Mobile / Email
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Role
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Last Location
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DEC8]/70 dark:divide-emerald-900/40">
                      {data.users.map((u) => (
                        <tr key={u.id} className="hover:bg-[#F6F2E9]/45 dark:hover:bg-[#132922]/40">
                          <td className="px-4 py-3 font-mono-tabular font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            {u.userCode}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-[#141A17] dark:text-slate-100">
                            {u.mobileNumber || u.email}
                          </td>
                          <td className="px-4 py-3 capitalize font-semibold text-[#141A17] dark:text-slate-200">
                            {u.role.replace('_', ' ')}
                          </td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                            {[u.lastArea, u.lastCity].filter(Boolean).join(', ') || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB: TIMING AUDIT HISTORY */}
              {tab === 'history' && (
                <div className={`overflow-x-auto ${cardCls}`}>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F2E9] dark:bg-[#132922] text-[#5C6660] dark:text-emerald-200/80 border-b border-[#E6DEC8] dark:border-emerald-900/50">
                      <tr>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Masjid
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Prayer
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Previous
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Updated
                        </th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider text-[10px]">
                          Changed By
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DEC8]/70 dark:divide-emerald-900/40">
                      {data.timingHistory.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            No timing changes logged yet.
                          </td>
                        </tr>
                      ) : (
                        data.timingHistory.map((h) => (
                          <tr key={h.id} className="hover:bg-[#F6F2E9]/45 dark:hover:bg-[#132922]/40">
                            <td className="px-4 py-3 font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                              {data.masjids.find((m) => m.dbId === h.masjidId)?.name ??
                                `Masjid #${h.masjidId}`}
                            </td>
                            <td className="px-4 py-3 font-semibold text-[#141A17] dark:text-slate-200">
                              {h.prayerName}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-slate-500 dark:text-slate-400">
                              {h.oldJamaat ? formatTime12h(h.oldJamaat) : '—'}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular font-bold text-[#063B2C] dark:text-[#86EFAC]">
                              {h.newJamaat ? formatTime12h(h.newJamaat) : '—'}
                            </td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                              {h.changedByEmail} ({h.changedByRole})
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB: AUDIT LOGS & LOGIN ACTIVITY (SUPER ADMIN ONLY - INCLUDES IP) */}
              {tab === 'audit' && isSuperAdmin && (
                <div className="space-y-4">
                  <div className={`flex flex-wrap items-center justify-between gap-3 ${cardCls} p-4`}>
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                        <Activity className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                          Expired Content Auto-Cleanup
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Clears expired Events, Janaza &amp; Notices across all Masjids
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRunCleanup()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#063B2C] hover:bg-[#042C21] px-4 text-xs font-bold text-white cursor-pointer transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#F3C46B]" />
                      <span>Run Expired Cleanup Now</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className={`overflow-x-auto ${cardCls}`}>
                      <div className="border-b border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/70 dark:bg-[#132922] px-4 py-3">
                        <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                          Security Audit Trail
                        </p>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9A6B16] dark:text-[#F3C46B]">
                          Super Admin Only
                        </p>
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#F6F2E9]/40 dark:bg-[#132922]/70 text-[#5C6660] dark:text-emerald-200/70 border-b border-[#E6DEC8]/70 dark:border-emerald-900/40">
                          <tr>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              Action
                            </th>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              Actor
                            </th>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              IP
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6DEC8]/60 dark:divide-emerald-900/40">
                          {(data.auditLogs ?? []).slice(0, 20).map((a) => {
                            const upper = (a.action || '').toUpperCase();
                            const actionTone =
                              upper.includes('BLOCK') ||
                              upper.includes('REMOVE') ||
                              upper.includes('REJECT') ||
                              upper.includes('FAIL') ||
                              upper.includes('DELETE')
                                ? 'text-[#B91C1C] dark:text-rose-300'
                                : upper.includes('APPROV') || upper.includes('MEMBER')
                                ? 'text-[#9A6B16] dark:text-[#F3C46B]'
                                : 'text-[#063B2C] dark:text-[#86EFAC]';
                            return (
                              <tr key={a.id} className="hover:bg-[#F6F2E9]/45 dark:hover:bg-[#132922]/40">
                                <td className={`px-3 py-2.5 font-mono-tabular font-bold ${actionTone}`}>
                                  {a.action}
                                </td>
                                <td className="px-3 py-2.5 text-[#141A17] dark:text-slate-200">
                                  {a.actorIdentifier}{' '}
                                  <span className="text-slate-500 dark:text-slate-400">
                                    ({a.actorRole})
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 font-mono-tabular text-slate-500 dark:text-slate-400">
                                  {a.ipAddress || '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className={`overflow-x-auto ${cardCls}`}>
                      <div className="border-b border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/70 dark:bg-[#132922] px-4 py-3">
                        <p className="font-display-serif text-sm font-bold text-[#141A17] dark:text-white">
                          Login Activity &amp; IP Addresses
                        </p>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9A6B16] dark:text-[#F3C46B]">
                          Super Admin Only
                        </p>
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#F6F2E9]/40 dark:bg-[#132922]/70 text-[#5C6660] dark:text-emerald-200/70 border-b border-[#E6DEC8]/70 dark:border-emerald-900/40">
                          <tr>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              Identifier
                            </th>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              Method
                            </th>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              IP
                            </th>
                            <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px]">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6DEC8]/60 dark:divide-emerald-900/40">
                          {(data.loginActivity ?? []).slice(0, 20).map((l) => (
                            <tr key={l.id} className="hover:bg-[#F6F2E9]/45 dark:hover:bg-[#132922]/40">
                              <td className="px-3 py-2.5 font-mono-tabular text-[#141A17] dark:text-slate-100">
                                {l.identifier}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                                {l.authMethod}
                              </td>
                              <td className="px-3 py-2.5 font-mono-tabular text-slate-500 dark:text-slate-400">
                                {l.ipAddress || '—'}
                              </td>
                              <td className="px-3 py-2.5 font-mono-tabular font-bold">
                                <span
                                  className={
                                    l.success
                                      ? 'inline-block rounded-md bg-[#86EFAC]/70 dark:bg-emerald-900/60 px-2 py-0.5 text-[10px] text-[#063B2C] dark:text-[#86EFAC]'
                                      : 'inline-block rounded-md bg-[#FCE2E0] dark:bg-rose-950/70 px-2 py-0.5 text-[10px] text-[#B91C1C] dark:text-rose-300'
                                  }
                                >
                                  {l.success ? 'OK' : 'FAIL'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: SYSTEM SETTINGS */}
              {tab === 'settings' && isSuperAdmin && (
                <div className="space-y-4">
                  <form onSubmit={handleSaveSetting} className={`${cardCls} p-4 sm:p-5 space-y-3`}>
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6F2E9] dark:bg-[#132922] text-[#063B2C] dark:text-[#F3C46B]">
                        <Settings className="h-4 w-4" />
                      </span>
                      <span className="font-display-serif text-base font-bold text-[#141A17] dark:text-white">
                        System Settings
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        required
                        placeholder="Setting Key"
                        value={settingKey}
                        onChange={(e) => setSettingKey(e.target.value)}
                        className={`${inputCls} font-mono-tabular`}
                      />
                      <input
                        required
                        placeholder="Setting Value"
                        value={settingValue}
                        onChange={(e) => setSettingValue(e.target.value)}
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] rounded-xl bg-[#063B2C] hover:bg-[#042C21] px-4 text-xs font-bold text-white cursor-pointer transition-colors"
                      >
                        Save Setting
                      </button>
                    </div>
                  </form>

                  <div className={`${cardCls} p-4 sm:p-5 space-y-2 text-xs`}>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A6B16] dark:text-[#F3C46B] mb-2">
                      Saved Configuration
                    </p>
                    {(data.systemSettings ?? []).length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No custom system settings saved yet.
                      </p>
                    ) : (
                      (data.systemSettings ?? []).map((s) => (
                        <div
                          key={s.settingKey}
                          className="flex items-center justify-between rounded-xl border border-[#E6DEC8] dark:border-emerald-900/50 bg-[#F6F2E9]/70 dark:bg-[#132922] px-3.5 py-2.5"
                        >
                          <span className="font-mono-tabular font-bold text-[#063B2C] dark:text-[#F3C46B]">
                            {s.settingKey}
                          </span>
                          <span className="font-medium text-[#141A17] dark:text-slate-200">
                            {s.settingValue}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

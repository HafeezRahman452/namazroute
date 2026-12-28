import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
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

  return (
    <div
      className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-dash-title"
    >
      <div className="safe-top safe-bottom flex h-full sm:h-[94dvh] w-full max-w-6xl flex-col overflow-hidden sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl">
        {/* Top Admin Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5">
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
              <h2 id="admin-dash-title" className="truncate text-base font-bold text-slate-900 dark:text-white">
                Smart Masjid Finder —{' '}
                {isSuperAdmin ? 'Super Admin Dashboard' : 'Masjid Management Panel'}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                2-Member Governance, Registrations, Approvals, Users, Audit Trail &amp; System Controls
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              aria-label="Refresh admin data"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin dashboard"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border-2 border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/50 p-4 text-sm font-bold text-rose-800 dark:text-rose-200 whitespace-pre-line"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}

          {data && (
            <>
              {/* 6 Dashboard Statistics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Total Masjids', value: data.stats.totalMasjids },
                  { label: 'Verified Masjids', value: data.stats.verifiedMasjids },
                  { label: 'Pending Approvals', value: data.stats.pendingApprovals },
                  { label: 'Total Users', value: data.stats.totalUsers },
                  { label: 'Authorised Members', value: data.stats.activeMasjidAdmins },
                  { label: 'Open Reports', value: data.stats.reportedIncorrectTimings },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {stat.label}
                    </p>
                    <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
                  {(
                    [
                      ...(isSuperAdmin
                        ? [
                            {
                              id: 'requests' as const,
                              label: `Registrations (${pendingRegCount})`,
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
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                        tab === item.id
                          ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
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
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add New Masjid</span>
                  </button>
                )}
              </div>

              {/* TAB: REGISTRATION & MEMBER REQUESTS QUEUE */}
              {tab === 'requests' && isSuperAdmin && (
                <div className="space-y-3">
                  {(!data.registrationRequests || data.registrationRequests.length === 0) ? (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                      <ClipboardCheck className="mx-auto h-8 w-8 text-emerald-600 mb-2" />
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
                          className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">
                                {reqItem.requestType === 'new_masjid'
                                  ? 'New Masjid'
                                  : 'Join Existing Masjid'}
                              </span>
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {reqItem.submittedName || targetMasjid?.name || `Masjid #${reqItem.masjidId}`}
                              </span>
                              <span
                                className={`rounded-lg px-2 py-0.5 font-mono-tabular text-[11px] font-bold ${
                                  slotsUsed >= slotsMax
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                Slots: {slotsUsed}/{slotsMax}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Applicant Role:{' '}
                              <strong className="capitalize">
                                {reqItem.applicantRole.replace('_', ' ')}
                              </strong>{' '}
                              · Mobile: <span className="font-mono-tabular">{reqItem.applicantMobile}</span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {reqItem.submittedArea}, {reqItem.submittedCity} · {reqItem.submittedAddress} ·
                              Status: <strong className="uppercase">{reqItem.status}</strong>
                            </p>
                          </div>

                          {reqItem.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleReviewRegistration(reqItem.id, 'approve')}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewRegistration(reqItem.id, 'reject')}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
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
                </div>
              )}

              {/* ADD NEW MASJID FORM */}
              {showAddForm && tab === 'masjids' && (
                <form
                  onSubmit={handleCreateMasjid}
                  className="grid grid-cols-1 gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 sm:grid-cols-3"
                >
                  <input
                    required
                    placeholder="Masjid Name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Area (e.g. Kothapet)"
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="City"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Full Address"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white sm:col-span-2"
                  />
                  <input
                    placeholder="PIN Code"
                    value={newPincode}
                    onChange={(e) => setNewPincode(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Latitude"
                    value={newLat}
                    onChange={(e) => setNewLat(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Longitude"
                    value={newLng}
                    onChange={(e) => setNewLng(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Contact Phone"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span>Zohar Azaan:</span>
                    <input
                      type="time"
                      value={newZoharAzaan}
                      onChange={(e) => setNewZoharAzaan(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span>Zohar Jamaat:</span>
                    <input
                      type="time"
                      value={newZoharJamaat}
                      onChange={(e) => setNewZoharJamaat(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newIsHighway}
                      onChange={(e) => setNewIsHighway(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>Highway Masjid</span>
                  </label>
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="min-h-[38px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[38px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white cursor-pointer"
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
                    <div
                      key={m.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              {m.name}
                            </h3>
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {m.isVerified ? 'Verified' : 'Unverified'} · {m.approvalStatus}
                            </span>
                            <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              Slots: {m.memberSlotsUsed ?? 0}/{m.memberSlotsMax ?? 2}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {m.area}, {m.city} ({m.pincode}) · GPS {m.lat.toFixed(4)}, {m.lng.toFixed(4)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {onOpenMasjidDashboard && m.dbId && (
                            <button
                              type="button"
                              onClick={() => onOpenMasjidDashboard(m.dbId!)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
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
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateMasjidFlags(m.dbId!, { approvalStatus: 'rejected' })
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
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
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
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
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5 text-emerald-600" /> Quick Time
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setAnnMasjidId(annMasjidId === m.dbId ? null : m.dbId!)
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Megaphone className="h-3.5 w-3.5 text-emerald-600" /> Announce
                          </button>

                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMasjid(m.dbId!)}
                              aria-label={`Delete ${m.name}`}
                              className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {editingMasjidId === m.dbId && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs">
                          <select
                            value={editPrayer}
                            onChange={(e) => {
                              const p = e.target.value as PrayerName;
                              setEditPrayer(p);
                              setEditAzaan(m.timings[p]?.azaan ?? '13:00');
                              setEditJamaat(m.timings[p]?.jamaat ?? '13:15');
                            }}
                            className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-semibold"
                          >
                            {PRAYERS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1">
                            <span>Azaan</span>
                            <input
                              type="time"
                              value={editAzaan}
                              onChange={(e) => setEditAzaan(e.target.value)}
                              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono-tabular"
                            />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>Jamaat</span>
                            <input
                              type="time"
                              value={editJamaat}
                              onChange={(e) => setEditJamaat(e.target.value)}
                              className="h-9 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 px-2 font-mono-tabular font-bold"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleSaveTiming(m.dbId!)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 font-semibold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Save &amp; Log
                          </button>
                        </div>
                      )}

                      {annMasjidId === m.dbId && (
                        <div className="flex flex-col gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 sm:flex-row">
                          <input
                            placeholder="Announcement title"
                            value={annTitle}
                            onChange={(e) => setAnnTitle(e.target.value)}
                            className="h-9 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
                          />
                          <input
                            placeholder="Announcement details..."
                            value={annBody}
                            onChange={(e) => setAnnBody(e.target.value)}
                            className="h-9 flex-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handlePostAnnouncement(m.dbId!)}
                            className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white cursor-pointer"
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
                  <form
                    onSubmit={handleAssignMember}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Users className="h-4 w-4 text-emerald-600" />
                      <span>Assign / Replace Authorised Masjid Member (Strict Max 2 per Masjid)</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <select
                        required
                        value={assignUserId}
                        onChange={(e) => setAssignUserId(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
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
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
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
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                      >
                        <option value="committee_member">Committee Member</option>
                        <option value="imam">Imam</option>
                        <option value="muazzin">Muazzin</option>
                      </select>
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Assign Authorised Member
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {(data.masjidMembers ?? []).map((mem) => {
                      const masjidObj = data.masjids.find((m) => m.dbId === mem.masjidId);
                      const userObj = data.users.find((u) => u.id === mem.userId);
                      return (
                        <div
                          key={mem.id}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs">
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {masjidObj?.name || `Masjid #${mem.masjidId}`} ·{' '}
                                <span className="capitalize text-emerald-700 dark:text-emerald-400">
                                  {mem.memberRole.replace('_', ' ')}
                                </span>
                              </p>
                              <p className="text-slate-600 dark:text-slate-300">
                                User: <strong>{userObj?.userCode || `#${mem.userId}`}</strong> · Mobile:{' '}
                                <span className="font-mono-tabular">{mem.mobileNumber}</span> · Status:{' '}
                                <strong
                                  className={
                                    mem.status === 'active' ? 'text-emerald-700' : 'text-slate-400'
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
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                <span>Remove Member</span>
                              </button>
                            )}
                          </div>

                          {removingMemberId === mem.id && (
                            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3">
                              <input
                                placeholder="Reason for removal (e.g. Left committee)"
                                value={removalReason}
                                onChange={(e) => setRemovalReason(e.target.value)}
                                className="h-9 flex-1 rounded-lg border border-rose-200 bg-white dark:bg-slate-900 px-3 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleRemoveMember(mem.id)}
                                className="h-9 rounded-lg bg-rose-600 px-3.5 text-xs font-bold text-white cursor-pointer"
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
                    <p className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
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
                          className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {masjidName} · {r.prayerName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                              Suggested Azaan:{' '}
                              <span className="font-mono-tabular font-semibold">
                                {formatTime12h(r.suggestedAzaan)}
                              </span>{' '}
                              · Jamaat:{' '}
                              <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                                {formatTime12h(r.suggestedJamaat)}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              By {r.reportedByEmail} · Status: {r.status}
                              {r.notes ? ` · "${r.notes}"` : ''}
                            </p>
                          </div>

                          {r.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleResolveReport(r.id, 'approve')}
                                className="min-h-[36px] rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white cursor-pointer"
                              >
                                Approve &amp; Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResolveReport(r.id, 'reject')}
                                className="min-h-[36px] rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-600 cursor-pointer"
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
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">User ID</th>
                        <th className="px-4 py-2.5">Mobile / Email</th>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5">Last Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-2.5 font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                            {u.userCode}
                          </td>
                          <td className="px-4 py-2.5 font-mono-tabular">
                            {u.mobileNumber || u.email}
                          </td>
                          <td className="px-4 py-2.5 capitalize font-semibold">
                            {u.role.replace('_', ' ')}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">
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
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Masjid</th>
                        <th className="px-4 py-2.5">Prayer</th>
                        <th className="px-4 py-2.5">Previous</th>
                        <th className="px-4 py-2.5">Updated</th>
                        <th className="px-4 py-2.5">Changed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.timingHistory.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            No timing changes logged yet.
                          </td>
                        </tr>
                      ) : (
                        data.timingHistory.map((h) => (
                          <tr key={h.id}>
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                              {data.masjids.find((m) => m.dbId === h.masjidId)?.name ??
                                `Masjid #${h.masjidId}`}
                            </td>
                            <td className="px-4 py-3">{h.prayerName}</td>
                            <td className="px-4 py-3 font-mono-tabular text-slate-500">
                              {h.oldJamaat ? formatTime12h(h.oldJamaat) : '—'}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                              {h.newJamaat ? formatTime12h(h.newJamaat) : '—'}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="flex items-center gap-2 text-xs">
                      <Activity className="h-4 w-4 text-emerald-600" />
                      <span className="font-bold text-slate-900 dark:text-white">
                        Expired Events, Janaza &amp; Notices Auto-Cleanup Job
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRunCleanup()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Run Expired Cleanup Now</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <p className="border-b border-slate-100 dark:border-slate-800 px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">
                        Security Audit Trail (Super Admin Only)
                      </p>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Action</th>
                            <th className="px-3 py-2">Actor</th>
                            <th className="px-3 py-2">IP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(data.auditLogs ?? []).slice(0, 20).map((a) => (
                            <tr key={a.id}>
                              <td className="px-3 py-2 font-semibold">{a.action}</td>
                              <td className="px-3 py-2">
                                {a.actorIdentifier} ({a.actorRole})
                              </td>
                              <td className="px-3 py-2 font-mono-tabular text-slate-500">
                                {a.ipAddress || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <p className="border-b border-slate-100 dark:border-slate-800 px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">
                        Login Activity &amp; IP Addresses (Super Admin Only)
                      </p>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Identifier</th>
                            <th className="px-3 py-2">Method</th>
                            <th className="px-3 py-2">IP</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(data.loginActivity ?? []).slice(0, 20).map((l) => (
                            <tr key={l.id}>
                              <td className="px-3 py-2 font-mono-tabular">{l.identifier}</td>
                              <td className="px-3 py-2">{l.authMethod}</td>
                              <td className="px-3 py-2 font-mono-tabular text-slate-500">
                                {l.ipAddress || '—'}
                              </td>
                              <td className="px-3 py-2 font-bold">
                                <span className={l.success ? 'text-emerald-600' : 'text-rose-600'}>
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
                  <form
                    onSubmit={handleSaveSetting}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Settings className="h-4 w-4 text-emerald-600" />
                      <span>System Settings</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        required
                        placeholder="Setting Key"
                        value={settingKey}
                        onChange={(e) => setSettingKey(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono-tabular text-xs"
                      />
                      <input
                        required
                        placeholder="Setting Value"
                        value={settingValue}
                        onChange={(e) => setSettingValue(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white cursor-pointer"
                      >
                        Save Setting
                      </button>
                    </div>
                  </form>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 text-xs">
                    {(data.systemSettings ?? []).length === 0 ? (
                      <p className="text-slate-500">No custom system settings saved yet.</p>
                    ) : (
                      (data.systemSettings ?? []).map((s) => (
                        <div
                          key={s.settingKey}
                          className="flex justify-between rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2"
                        >
                          <span className="font-mono-tabular font-bold">{s.settingKey}</span>
                          <span>{s.settingValue}</span>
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

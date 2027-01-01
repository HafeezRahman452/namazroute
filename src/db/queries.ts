import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  announcements,
  auditLogs,
  eidPrayerVenues,
  janazaAnnouncements,
  jumuahTimings,
  loginActivity,
  madarsaSchedules,
  masjidAdmins,
  masjidEvents,
  masjidLocations,
  masjidMembers,
  masjidNotices,
  masjidReports,
  masjids,
  memberRegistrationRequests,
  notifications,
  prayerTimingHistory,
  prayerTimings,
  systemSettings,
  taraweehDailyProgress,
  taraweehSchedules,
  userAlarms,
  userFavourites,
  userIftarSettings,
  userLocationPreferences,
  users,
} from './schema.ts';
import { SEED_MASJIDS } from './seedData.ts';
import {
  formatMasjidCode,
  formatUserCode,
  maskMobile,
  ROLE_DEFAULT_PERMISSIONS,
  type MasjidMemberRole,
} from '../lib/security.ts';
import { getDateYmdInTimezone } from '../utils/solarIftar.ts';

const PRAYER_NAMES = ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha'] as const;

export const MAX_MASJID_MEMBERS = 2;

export const ACCESS_RESTRICTED_MESSAGE =
  'Access Restricted!\n\nOnly two authorised members can manage this Masjid. This Masjid already has two registered members. Only existing authorised members can access and manage this Masjid.';

let seedPromise: Promise<void> | null = null;

function haversineKmInternal(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const countRows = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(masjids);
        if ((countRows[0]?.count ?? 0) === 0) {
          for (const item of SEED_MASJIDS) {
            const inserted = await db
              .insert(masjids)
              .values({
                slug: item.slug,
                name: item.name,
                area: item.area,
                city: item.city,
                pincode: item.pincode,
                address: item.address,
                landmark: item.landmark,
                contactPhone: item.contactPhone,
                imageUrl: item.imageUrl,
                isHighwayMasjid: item.isHighwayMasjid,
                isVerified: item.isVerified,
                approvalStatus: item.approvalStatus,
                facilities: item.facilities,
                jumuahKhutbah: item.jumuahKhutbah,
                jumuahJamaat: item.jumuahJamaat,
                ramadanSehri: item.ramadanSehri,
                ramadanIftar: item.ramadanIftar,
              })
              .onConflictDoNothing()
              .returning();

            const masjidRow = inserted[0];
            if (!masjidRow) continue;

            await db
              .update(masjids)
              .set({ masjidCode: formatMasjidCode(masjidRow.id) })
              .where(eq(masjids.id, masjidRow.id));

            await db
              .insert(masjidLocations)
              .values({
                masjidId: masjidRow.id,
                lat: item.lat,
                lng: item.lng,
                roadName: item.roadName,
              })
              .onConflictDoNothing();

            for (const pName of PRAYER_NAMES) {
              const pt = item.timings[pName];
              await db
                .insert(prayerTimings)
                .values({
                  masjidId: masjidRow.id,
                  prayerName: pName,
                  azaanTime: pt.azaan,
                  jamaatTime: pt.jamaat,
                  isVerified: item.isVerified,
                  updatedBy: 'verified-seed',
                })
                .onConflictDoNothing();
            }

            if (item.announcement) {
              await db.insert(announcements).values({
                masjidId: masjidRow.id,
                title: item.announcement.title,
                body: item.announcement.body,
                eventDate: item.announcement.eventDate,
                createdByEmail: 'admin@smartmasjidfinder.in',
              });
            }
          }
        } else {
          // Backfill masjidCode for any existing rows that don't have one yet
          const missingCodes = await db
            .select({ id: masjids.id })
            .from(masjids)
            .where(sql`${masjids.masjidCode} IS NULL`);
          for (const row of missingCodes) {
            await db
              .update(masjids)
              .set({ masjidCode: formatMasjidCode(row.id) })
              .where(eq(masjids.id, row.id));
          }
        }
      } catch (error) {
        seedPromise = null;
        console.error('Failed to seed initial masjids:', error);
        throw new Error('Database initialization failed.', { cause: error });
      }
    })();
  }
  await seedPromise;
}

export async function recordAuditLog(params: {
  actorUserId?: number | null;
  actorIdentifier: string;
  actorRole: string;
  masjidId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorIdentifier: params.actorIdentifier.slice(0, 120),
      actorRole: params.actorRole.slice(0, 40),
      masjidId: params.masjidId ?? null,
      action: params.action.slice(0, 80),
      entityType: params.entityType.slice(0, 60),
      entityId: String(params.entityId ?? '').slice(0, 60),
      details: params.details ?? {},
      ipAddress: (params.ipAddress ?? '').slice(0, 64),
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function recordLoginActivity(params: {
  userId?: number | null;
  identifier: string;
  action: 'register' | 'login' | 'login_failed' | 'pin_recovery' | 'logout';
  ipAddress: string;
  userAgent: string;
  area?: string;
  city?: string;
}): Promise<void> {
  try {
    await db.insert(loginActivity).values({
      userId: params.userId ?? null,
      identifier: params.identifier.slice(0, 120),
      action: params.action,
      ipAddress: params.ipAddress.slice(0, 64),
      userAgent: params.userAgent.slice(0, 220),
      area: (params.area ?? '').slice(0, 80),
      city: (params.city ?? '').slice(0, 80),
    });
  } catch (err) {
    console.error('Login activity write failed:', err);
  }
}

/**
 * Backend scheduled cleanup job: permanently deletes expired Masjid Events,
 * expired Janaza announcements, and expired Notices from PostgreSQL
 * strictly AFTER their date has finished in each Masjid's local timezone!
 */
export async function cleanupExpiredRecords(): Promise<{
  deletedEvents: number;
  deletedJanazas: number;
  deletedNotices: number;
}> {
  let deletedEvents = 0;
  let deletedJanazas = 0;
  let deletedNotices = 0;

  try {
    const allMasjidTz = await db
      .select({ id: masjids.id, timezone: masjids.timezone })
      .from(masjids);
    const tzMap = new Map(allMasjidTz.map((m) => [m.id, m.timezone || 'Asia/Kolkata']));

    // 1. Auto-delete expired Masjid Events (only when localToday > eventDate)
    const events = await db.select().from(masjidEvents);
    for (const ev of events) {
      const tz = tzMap.get(ev.masjidId) || 'Asia/Kolkata';
      const todayYmd = getDateYmdInTimezone(tz);
      if (/^\d{4}-\d{2}-\d{2}$/.test(ev.eventDate) && todayYmd > ev.eventDate) {
        await db.delete(masjidEvents).where(eq(masjidEvents.id, ev.id));
        deletedEvents++;
        await recordAuditLog({
          actorIdentifier: 'system-scheduler',
          actorRole: 'system',
          masjidId: ev.masjidId,
          action: 'auto_delete_expired_event',
          entityType: 'masjid_event',
          entityId: ev.id,
          details: { title: ev.title, eventDate: ev.eventDate, timezone: tz, todayYmd },
        });
      }
    }

    // 2. Auto-delete expired Janaza Announcements (only when localToday > janazaDate)
    const janazas = await db.select().from(janazaAnnouncements);
    for (const j of janazas) {
      const tz = tzMap.get(j.masjidId) || 'Asia/Kolkata';
      const todayYmd = getDateYmdInTimezone(tz);
      if (/^\d{4}-\d{2}-\d{2}$/.test(j.janazaDate) && todayYmd > j.janazaDate) {
        await db.delete(janazaAnnouncements).where(eq(janazaAnnouncements.id, j.id));
        deletedJanazas++;
        await recordAuditLog({
          actorIdentifier: 'system-scheduler',
          actorRole: 'system',
          masjidId: j.masjidId,
          action: 'auto_delete_expired_janaza',
          entityType: 'janaza_announcement',
          entityId: j.id,
          details: { janazaDate: j.janazaDate, timezone: tz, todayYmd },
        });
      }
    }

    // 3. Auto-delete expired Masjid Notices if expiryDate is set and localToday > expiryDate
    const notices = await db.select().from(masjidNotices);
    for (const n of notices) {
      if (!n.expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(n.expiryDate)) continue;
      const tz = tzMap.get(n.masjidId) || 'Asia/Kolkata';
      const todayYmd = getDateYmdInTimezone(tz);
      if (todayYmd > n.expiryDate) {
        await db.delete(masjidNotices).where(eq(masjidNotices.id, n.id));
        deletedNotices++;
      }
    }
  } catch (err) {
    console.error('Expired records cleanup failed:', err);
  }

  return { deletedEvents, deletedJanazas, deletedNotices };
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const normalizedEmail = email.toLowerCase();

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing[0]) {
      // Never auto-elevate regular Google/Email sign-ins to super_admin
      const targetRole =
        existing[0].role === 'super_admin' && existing[0].uid !== 'super_admin_portal'
          ? 'user'
          : existing[0].role;
      const code = existing[0].userCode || formatUserCode(existing[0].id);
      const updated = await db
        .update(users)
        .set({
          email: normalizedEmail,
          userCode: code,
          displayName: displayName || existing[0].displayName,
          role: targetRole,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: displayName || normalizedEmail.split('@')[0] || 'Traveler',
        role: 'user',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail },
      })
      .returning();

    const userRow = inserted[0];
    const code = formatUserCode(userRow.id);
    const withCode = await db
      .update(users)
      .set({ userCode: code })
      .where(eq(users.id, userRow.id))
      .returning();

    await db
      .insert(userLocationPreferences)
      .values({ userId: userRow.id })
      .onConflictDoNothing();

    await db
      .insert(userIftarSettings)
      .values({ userId: userRow.id })
      .onConflictDoNothing();

    return withCode[0] ?? userRow;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

/**
 * Duplicate Masjid detection combining Masjid Name + GPS Coordinates + Area/Locality + Full Address.
 * Ensures e.g. "Jama Masjid - Wahed Nagar, Hyderabad" is treated separately from "Jama Masjid - Charminar, Hyderabad",
 * while catching genuine duplicates at the same location.
 */
export async function findDuplicateMasjids(params: {
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
}) {
  await ensureSeeded();
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const inputName = norm(params.name);
  const inputArea = norm(params.area);
  const inputAddr = norm(params.address);

  const allMasjids = await db.select().from(masjids);
  const allLocs = await db.select().from(masjidLocations);
  const activeMembers = await db
    .select()
    .from(masjidMembers)
    .where(eq(masjidMembers.status, 'active'));

  const locMap = new Map(allLocs.map((l) => [l.masjidId, l]));
  const memberCountMap = new Map<number, number>();
  const maskedMembersByMasjid = new Map<number, Array<{ memberRole: string; maskedMobile: string }>>();
  for (const m of activeMembers) {
    memberCountMap.set(m.masjidId, (memberCountMap.get(m.masjidId) ?? 0) + 1);
    const list = maskedMembersByMasjid.get(m.masjidId) ?? [];
    list.push({
      memberRole: m.memberRole,
      maskedMobile: maskMobile(m.mobileNumber),
    });
    maskedMembersByMasjid.set(m.masjidId, list);
  }

  const matches: Array<{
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
    maskedMembers: Array<{ memberRole: string; maskedMobile: string }>;
    matchReason: string;
  }> = [];

  for (const m of allMasjids) {
    if (m.approvalStatus === 'rejected') continue;
    const loc = locMap.get(m.id);
    if (!loc) continue;

    const distKm = haversineKmInternal(params.lat, params.lng, loc.lat, loc.lng);
    const distMeters = Math.round(distKm * 1000);
    const mName = norm(m.name);
    const mArea = norm(m.area);
    const mAddr = norm(m.address);

    const sameName =
      mName === inputName ||
      (inputName.length >= 5 && (mName.includes(inputName) || inputName.includes(mName)));
    const sameArea =
      mArea === inputArea ||
      (inputArea.length >= 4 && (mArea.includes(inputArea) || inputArea.includes(mArea)));
    const sameAddress =
      inputAddr.length >= 8 && (mAddr.includes(inputAddr) || inputAddr.includes(mAddr));

    let matchReason = '';
    if (distMeters <= 120) {
      matchReason = 'Same GPS location';
    } else if (sameName && (distMeters <= 400 || sameArea || sameAddress)) {
      matchReason = 'Same Masjid name in the same locality/location';
    }

    if (matchReason) {
      matches.push({
        dbId: m.id,
        masjidCode: m.masjidCode || formatMasjidCode(m.id),
        name: m.name,
        area: m.area,
        city: m.city,
        address: m.address,
        lat: loc.lat,
        lng: loc.lng,
        distanceMeters: distMeters,
        slotsUsed: memberCountMap.get(m.id) ?? 0,
        slotsMax: MAX_MASJID_MEMBERS,
        maskedMembers: maskedMembersByMasjid.get(m.id) ?? [],
        matchReason,
      });
    }
  }

  return matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export async function getMaskedActiveMembersForMasjid(masjidId: number) {
  const active = await db
    .select({
      memberRole: masjidMembers.memberRole,
      mobileNumber: masjidMembers.mobileNumber,
    })
    .from(masjidMembers)
    .where(and(eq(masjidMembers.masjidId, masjidId), eq(masjidMembers.status, 'active')));

  return active.map((m) => ({
    memberRole: m.memberRole,
    maskedMobile: maskMobile(m.mobileNumber),
  }));
}

export async function searchMasjidsForJoin(query: string) {
  await ensureSeeded();
  const trimmed = query.trim();

  const [allMasjids, allLocs, activeMembers] = await Promise.all([
    trimmed.length >= 2
      ? db
          .select()
          .from(masjids)
          .where(
            and(
              sql`${masjids.approvalStatus} != 'rejected'`,
              or(
                ilike(masjids.name, `%${trimmed}%`),
                ilike(masjids.area, `%${trimmed}%`),
                ilike(masjids.city, `%${trimmed}%`),
                ilike(masjids.address, `%${trimmed}%`),
                ilike(masjids.pincode, `%${trimmed}%`),
                ilike(masjids.masjidCode, `%${trimmed}%`)
              )
            )
          )
          .orderBy(desc(masjids.isVerified), masjids.name)
          .limit(25)
      : db
          .select()
          .from(masjids)
          .where(sql`${masjids.approvalStatus} != 'rejected'`)
          .orderBy(desc(masjids.isVerified), masjids.name)
          .limit(20),
    db.select().from(masjidLocations),
    db
      .select({
        masjidId: masjidMembers.masjidId,
        memberRole: masjidMembers.memberRole,
        mobileNumber: masjidMembers.mobileNumber,
      })
      .from(masjidMembers)
      .where(eq(masjidMembers.status, 'active')),
  ]);

  const locMap = new Map(allLocs.map((l) => [l.masjidId, l]));
  const membersByMasjid = new Map<number, Array<{ memberRole: string; maskedMobile: string }>>();
  for (const m of activeMembers) {
    const arr = membersByMasjid.get(m.masjidId) ?? [];
    arr.push({ memberRole: m.memberRole, maskedMobile: maskMobile(m.mobileNumber) });
    membersByMasjid.set(m.masjidId, arr);
  }

  return allMasjids.map((m) => {
    const loc = locMap.get(m.id);
    const masked = membersByMasjid.get(m.id) ?? [];
    return {
      dbId: m.id,
      masjidCode: m.masjidCode || formatMasjidCode(m.id),
      name: m.name,
      area: m.area,
      city: m.city,
      address: m.address,
      pincode: m.pincode,
      isVerified: m.isVerified,
      approvalStatus: m.approvalStatus,
      lat: loc?.lat ?? 0,
      lng: loc?.lng ?? 0,
      slotsUsed: masked.length,
      slotsMax: MAX_MASJID_MEMBERS,
      maskedMembers: masked,
    };
  });
}

/**
 * Concurrency-safe atomic transaction enforcing STRICT MAXIMUM TWO ACTIVE MEMBERS per Masjid.
 * Locks the Masjid row with SELECT ... FOR UPDATE before checking active slots and inserting.
 */
export async function addMasjidMemberAtomic(params: {
  masjidId: number;
  userId: number;
  mobileNumber: string;
  memberRole: MasjidMemberRole;
  assignedBy: string;
  actorUserId?: number | null;
  actorRole?: string;
  ipAddress?: string;
}): Promise<
  | { ok: true; member: typeof masjidMembers.$inferSelect; slotsUsed: number }
  | { ok: false; code: 'MAX_MEMBERS_REACHED' | 'ALREADY_MEMBER' | 'MASJID_NOT_FOUND'; message: string }
> {
  return db.transaction(async (tx) => {
    // 1. Row-level lock on this specific Masjid to prevent race conditions from concurrent approvals
    const lockRes = await tx.execute(
      sql`SELECT id, name FROM masjids WHERE id = ${params.masjidId} FOR UPDATE`
    );
    if (!lockRes.rows || lockRes.rows.length === 0) {
      return { ok: false, code: 'MASJID_NOT_FOUND', message: 'Masjid not found.' };
    }

    // 2. Count current active members for this Masjid
    const activeMembers = await tx
      .select()
      .from(masjidMembers)
      .where(
        and(eq(masjidMembers.masjidId, params.masjidId), eq(masjidMembers.status, 'active'))
      );

    // Prevent duplicate active membership for the same user on the same Masjid
    if (activeMembers.some((m) => m.userId === params.userId)) {
      return {
        ok: false,
        code: 'ALREADY_MEMBER',
        message: 'This user is already an authorised active member of this Masjid.',
      };
    }

    // STRICT TWO-MEMBER CAP
    if (activeMembers.length >= MAX_MASJID_MEMBERS) {
      return {
        ok: false,
        code: 'MAX_MEMBERS_REACHED',
        message: ACCESS_RESTRICTED_MESSAGE,
      };
    }

    const defaultPerms = ROLE_DEFAULT_PERMISSIONS[params.memberRole] ?? ROLE_DEFAULT_PERMISSIONS.muazzin;
    const inserted = await tx
      .insert(masjidMembers)
      .values({
        masjidId: params.masjidId,
        userId: params.userId,
        mobileNumber: params.mobileNumber,
        memberRole: params.memberRole,
        status: 'active',
        permissions: defaultPerms,
        assignedBy: params.assignedBy,
      })
      .returning();

    // Update user's primary role if currently 'user'
    const targetUser = await tx
      .select()
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    if (targetUser[0] && targetUser[0].role === 'user') {
      await tx
        .update(users)
        .set({ role: params.memberRole })
        .where(eq(users.id, params.userId));
    }

    // Also sync legacy masjid_admins table for compatibility
    await tx
      .insert(masjidAdmins)
      .values({ userId: params.userId, masjidId: params.masjidId })
      .onConflictDoNothing();

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorIdentifier: params.assignedBy,
      actorRole: params.actorRole ?? 'super_admin',
      masjidId: params.masjidId,
      action: 'masjid_member_added',
      entityType: 'masjid_member',
      entityId: String(inserted[0].id),
      details: {
        userId: params.userId,
        memberRole: params.memberRole,
        slotsUsed: activeMembers.length + 1,
      },
      ipAddress: params.ipAddress ?? '',
    });

    return { ok: true, member: inserted[0], slotsUsed: activeMembers.length + 1 };
  });
}

export async function removeMasjidMemberAtomic(params: {
  memberId: number;
  removedBy: string;
  removalReason: string;
  actorUserId?: number | null;
  actorRole?: string;
  ipAddress?: string;
}): Promise<{ ok: boolean; error?: string }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(masjidMembers)
      .where(eq(masjidMembers.id, params.memberId))
      .limit(1);
    const member = rows[0];
    if (!member) return { ok: false, error: 'Member record not found.' };
    if (member.status !== 'active') return { ok: false, error: 'Member is already removed.' };

    await tx
      .update(masjidMembers)
      .set({
        status: 'removed',
        removedBy: params.removedBy,
        removalReason: params.removalReason.slice(0, 200),
        removedAt: new Date(),
      })
      .where(eq(masjidMembers.id, member.id));

    await tx
      .delete(masjidAdmins)
      .where(and(eq(masjidAdmins.userId, member.userId), eq(masjidAdmins.masjidId, member.masjidId)));

    // If user has no other active masjid memberships and is not super_admin, downgrade back to 'user'
    const remaining = await tx
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, member.userId), eq(masjidMembers.status, 'active')));
    const userRows = await tx.select().from(users).where(eq(users.id, member.userId)).limit(1);
    if (remaining.length === 0 && userRows[0] && userRows[0].role !== 'super_admin') {
      await tx.update(users).set({ role: 'user' }).where(eq(users.id, member.userId));
    }

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorIdentifier: params.removedBy,
      actorRole: params.actorRole || 'super_admin',
      masjidId: member.masjidId,
      action: 'masjid_member_removed',
      entityType: 'masjid_member',
      entityId: String(member.id),
      details: {
        removedUserId: member.userId,
        previousRole: member.memberRole,
        reason: params.removalReason,
      },
      ipAddress: params.ipAddress ?? '',
    });

    return { ok: true };
  });
}

export async function getUserActiveMemberships(userId: number) {
  const rows = await db
    .select({
      member: masjidMembers,
      masjid: masjids,
    })
    .from(masjidMembers)
    .innerJoin(masjids, eq(masjidMembers.masjidId, masjids.id))
    .where(and(eq(masjidMembers.userId, userId), eq(masjidMembers.status, 'active')));

  const allActive = await db
    .select({ masjidId: masjidMembers.masjidId })
    .from(masjidMembers)
    .where(eq(masjidMembers.status, 'active'));

  const slotCounts = new Map<number, number>();
  for (const a of allActive) {
    slotCounts.set(a.masjidId, (slotCounts.get(a.masjidId) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.member.id,
    masjidId: r.masjid.id,
    masjidName: r.masjid.name,
    masjidArea: r.masjid.area,
    masjidCity: r.masjid.city,
    memberRole: r.member.memberRole as MasjidMemberRole,
    permissions: Array.isArray(r.member.permissions) ? r.member.permissions : [],
    slotsUsed: slotCounts.get(r.masjid.id) ?? 1,
    slotsMax: MAX_MASJID_MEMBERS,
  }));
}

export async function getUserMembershipForMasjid(userId: number, masjidId: number) {
  const rows = await db
    .select()
    .from(masjidMembers)
    .where(
      and(
        eq(masjidMembers.userId, userId),
        eq(masjidMembers.masjidId, masjidId),
        eq(masjidMembers.status, 'active')
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function getAllMasjidsWithDetails(includePending = false) {
  try {
    await ensureSeeded();

    const [
      allMasjids,
      allLocs,
      allTimings,
      allAnnouncements,
      allMembers,
      allTaraweeh,
      allEid,
      allEvents,
      allMadarsa,
      allJumuah,
      allJanaza,
      allNotices,
    ] = await Promise.all([
      includePending
        ? db.select().from(masjids).orderBy(desc(masjids.isVerified), masjids.name)
        : db
            .select()
            .from(masjids)
            .where(eq(masjids.approvalStatus, 'approved'))
            .orderBy(desc(masjids.isVerified), masjids.name),
      db.select().from(masjidLocations),
      db.select().from(prayerTimings),
      db.select().from(announcements).orderBy(desc(announcements.createdAt)),
      db.select().from(masjidMembers).where(eq(masjidMembers.status, 'active')),
      db.select().from(taraweehSchedules),
      db.select().from(eidPrayerVenues).orderBy(eidPrayerVenues.eidDate, eidPrayerVenues.prayerTime),
      db.select().from(masjidEvents).orderBy(masjidEvents.eventDate, masjidEvents.startTime),
      db.select().from(madarsaSchedules),
      db.select().from(jumuahTimings),
      db.select().from(janazaAnnouncements).orderBy(janazaAnnouncements.janazaDate, janazaAnnouncements.janazaTime),
      db.select().from(masjidNotices).orderBy(desc(masjidNotices.createdAt)),
    ]);

    const locMap = new Map(allLocs.map((l) => [l.masjidId, l]));
    const taraweehMap = new Map(allTaraweeh.map((t) => [t.masjidId, t]));
    const madarsaMap = new Map(allMadarsa.map((m) => [m.masjidId, m]));
    const jumuahMap = new Map(allJumuah.map((j) => [j.masjidId, j]));

    const groupBy = <T extends { masjidId: number }>(rows: T[]) => {
      const map = new Map<number, T[]>();
      for (const r of rows) {
        const arr = map.get(r.masjidId) ?? [];
        arr.push(r);
        map.set(r.masjidId, arr);
      }
      return map;
    };

    const timingsByMasjid = groupBy(allTimings);
    const annByMasjid = groupBy(allAnnouncements);
    const membersByMasjid = groupBy(allMembers);
    const eidByMasjid = groupBy(allEid);
    const eventsByMasjid = groupBy(allEvents);
    const janazaByMasjid = groupBy(allJanaza);
    const noticesByMasjid = groupBy(allNotices);

    return allMasjids
      .map((m) => {
        const loc = locMap.get(m.id);
        if (!loc) return null;
        const tz = m.timezone || 'Asia/Kolkata';
        const todayYmd = getDateYmdInTimezone(tz);

        const rows = timingsByMasjid.get(m.id) ?? [];
        const timingsRecord: Record<
          string,
          { azaan: string | null; jamaat: string | null; isVerified: boolean; updatedAt?: string }
        > = {};
        for (const pName of PRAYER_NAMES) {
          const found = rows.find((r) => r.prayerName === pName);
          timingsRecord[pName] = {
            azaan: found?.azaanTime ?? null,
            jamaat: found?.jamaatTime ?? null,
            isVerified: found?.isVerified ?? false,
            updatedAt: found?.updatedAt?.toISOString(),
          };
        }

        // Filter non-expired events/janazas/notices strictly in Masjid local timezone
        const activeEvents = (eventsByMasjid.get(m.id) ?? []).filter(
          (ev) => !ev.eventDate || ev.eventDate >= todayYmd
        );
        const activeJanazas = (janazaByMasjid.get(m.id) ?? []).filter(
          (j) => !j.janazaDate || j.janazaDate >= todayYmd
        );
        const activeNotices = (noticesByMasjid.get(m.id) ?? []).filter(
          (n) => !n.expiryDate || n.expiryDate >= todayYmd
        );

        // Compute real "Updated Today" status for Namaz/Azan/Iqamah updates in Masjid local timezone
        const staffUpdatedTimings = rows
          .filter((r) => r.updatedBy && r.updatedBy !== 'verified-seed' && r.updatedBy !== 'pending-registration')
          .map((r) => r.updatedAt)
          .filter((d): d is Date => d instanceof Date);
        const latestTimingUpdate: Date | null =
          m.timingsUpdatedAt instanceof Date
            ? m.timingsUpdatedAt
            : staffUpdatedTimings.length > 0
            ? staffUpdatedTimings.sort((a, b) => b.getTime() - a.getTime())[0]
            : null;
        const updatedToday = Boolean(
          latestTimingUpdate && getDateYmdInTimezone(tz, latestTimingUpdate) === todayYmd
        );

        return {
          id: `db-${m.id}`,
          dbId: m.id,
          masjidCode: m.masjidCode || formatMasjidCode(m.id),
          source: 'database' as const,
          slug: m.slug,
          name: m.name,
          area: m.area,
          city: m.city,
          district: m.district,
          state: m.state,
          pincode: m.pincode,
          country: m.country,
          address: m.address,
          landmark: m.landmark,
          contactPhone: m.contactPhone,
          imageUrl: m.imageUrl,
          isHighwayMasjid: m.isHighwayMasjid,
          isVerified: m.isVerified,
          approvalStatus: m.approvalStatus,
          facilities: Array.isArray(m.facilities) ? m.facilities : [],
          timezone: tz,
          jumuahKhutbah: m.jumuahKhutbah,
          jumuahJamaat: m.jumuahJamaat,
          ramadanSehri: m.ramadanSehri,
          ramadanIftar: m.ramadanIftar,
          ramadanNotes: m.ramadanNotes || '',
          updatedToday,
          updatedTodayLabel: updatedToday ? 'Updated Today' : '',
          timingsUpdatedAt: latestTimingUpdate ? latestTimingUpdate.toISOString() : null,
          timingsUpdatedByRole: m.timingsUpdatedByRole || '',
          lat: loc.lat,
          lng: loc.lng,
          roadName: loc.roadName,
          timings: timingsRecord,
          announcements: annByMasjid.get(m.id) ?? [],
          memberSlotsUsed: (membersByMasjid.get(m.id) ?? []).length,
          memberSlotsMax: MAX_MASJID_MEMBERS,
          taraweeh: taraweehMap.get(m.id) ?? null,
          eidVenues: eidByMasjid.get(m.id) ?? [],
          events: activeEvents,
          madarsa: madarsaMap.get(m.id) ?? null,
          jumuahDetails: jumuahMap.get(m.id) ?? null,
          janazas: activeJanazas,
          notices: activeNotices,
          updatedAt: m.updatedAt,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } catch (error) {
    console.error('Failed to query masjids:', error);
    throw new Error('Failed to load masjid records.', { cause: error });
  }
}

export async function searchMasjidsInDb(query: string) {
  try {
    await ensureSeeded();
    const q = `%${query.trim()}%`;
    const matched = await db
      .select({ id: masjids.id })
      .from(masjids)
      .where(
        and(
          eq(masjids.approvalStatus, 'approved'),
          or(
            ilike(masjids.name, q),
            ilike(masjids.area, q),
            ilike(masjids.city, q),
            ilike(masjids.pincode, q),
            ilike(masjids.address, q)
          )
        )
      );
    const idSet = new Set(matched.map((m) => m.id));
    const full = await getAllMasjidsWithDetails(false);
    return full.filter((m) => idSet.has(m.dbId));
  } catch (error) {
    console.error('Failed to search masjids:', error);
    throw new Error('Search query failed.', { cause: error });
  }
}

export async function getUserManagedMasjidIds(userId: number): Promise<number[]> {
  const [memberRows, legacyRows] = await Promise.all([
    db
      .select({ masjidId: masjidMembers.masjidId })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, userId), eq(masjidMembers.status, 'active'))),
    db
      .select({ masjidId: masjidAdmins.masjidId })
      .from(masjidAdmins)
      .where(eq(masjidAdmins.userId, userId)),
  ]);
  const ids = new Set<number>();
  for (const r of memberRows) ids.add(r.masjidId);
  for (const r of legacyRows) ids.add(r.masjidId);
  return Array.from(ids);
}

export async function getUserFullState(userId: number) {
  const [favRows, prefRows, memberships, notifRows, iftarRows, alarmRows] = await Promise.all([
    db
      .select({ masjidId: userFavourites.masjidId })
      .from(userFavourites)
      .where(eq(userFavourites.userId, userId)),
    db
      .select()
      .from(userLocationPreferences)
      .where(eq(userLocationPreferences.userId, userId))
      .limit(1),
    getUserActiveMemberships(userId),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(20),
    db
      .select()
      .from(userIftarSettings)
      .where(eq(userIftarSettings.userId, userId))
      .limit(1),
    db
      .select()
      .from(userAlarms)
      .where(eq(userAlarms.userId, userId))
      .orderBy(desc(userAlarms.createdAt)),
  ]);

  return {
    favouriteIds: favRows.map((f) => `db-${f.masjidId}`),
    preferences: prefRows[0] ?? null,
    memberships,
    managedMasjidIds: memberships.map((m) => m.masjidId),
    notifications: notifRows,
    iftarSettings: iftarRows[0] ?? {
      enabled: true,
      alarmAtIftar: true,
      remind5Min: true,
      remind10Min: false,
      customReminderMin: 0,
      sound: 'adhan_soft',
    },
    alarms: alarmRows,
  };
}

export async function getAdminOverviewData() {
  await ensureSeeded();
  const [
    allMasjids,
    allUsers,
    allMembers,
    regRequests,
    pendingReports,
    historyRows,
    recentLogins,
    recentAudits,
    settingsRows,
    taraweehLogs,
  ] = await Promise.all([
    getAllMasjidsWithDetails(true),
    db.select().from(users).orderBy(desc(users.createdAt)),
    db.select().from(masjidMembers).orderBy(desc(masjidMembers.createdAt)),
    db
      .select()
      .from(memberRegistrationRequests)
      .orderBy(desc(memberRegistrationRequests.createdAt))
      .limit(100),
    db.select().from(masjidReports).orderBy(desc(masjidReports.createdAt)).limit(50),
    db.select().from(prayerTimingHistory).orderBy(desc(prayerTimingHistory.changedAt)).limit(60),
    db.select().from(loginActivity).orderBy(desc(loginActivity.createdAt)).limit(60),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80),
    db.select().from(systemSettings),
    db.select().from(taraweehDailyProgress).orderBy(desc(taraweehDailyProgress.createdAt)).limit(40),
  ]);

  const activeMembers = allMembers.filter((m) => m.status === 'active');

  const stats = {
    totalMasjids: allMasjids.length,
    verifiedMasjids: allMasjids.filter((m) => m.isVerified).length,
    pendingApprovals:
      allMasjids.filter((m) => m.approvalStatus === 'pending').length +
      regRequests.filter((r) => r.status === 'pending').length,
    totalUsers: allUsers.length,
    activeMasjidAdmins: activeMembers.length,
    reportedIncorrectTimings: pendingReports.filter((r) => r.status === 'pending').length,
  };

  // Never send pinHash or recoveryCodeHash out of the backend!
  const safeUsers = allUsers.map((u) => ({
    id: u.id,
    userCode: u.userCode || formatUserCode(u.id),
    email: u.email,
    mobileNumber: u.mobileNumber,
    displayName: u.displayName,
    role: u.role,
    lastArea: u.lastArea,
    lastCity: u.lastCity,
    createdAt: u.createdAt,
  }));

  const safeMembers = allMembers.map((m) => ({
    id: m.id,
    masjidId: m.masjidId,
    userId: m.userId,
    memberRole: m.memberRole,
    mobileNumber: m.mobileNumber,
    maskedMobile: maskMobile(m.mobileNumber),
    status: m.status,
    permissions: m.permissions,
    assignedBy: m.assignedBy,
    removedBy: m.removedBy,
    removalReason: m.removalReason,
    createdAt: m.createdAt,
    removedAt: m.removedAt,
  }));

  return {
    stats,
    masjids: allMasjids,
    users: safeUsers,
    masjidMembers: safeMembers,
    registrationRequests: regRequests,
    reports: pendingReports,
    timingHistory: historyRows,
    loginActivity: recentLogins,
    auditLogs: recentAudits,
    systemSettings: settingsRows,
    taraweehLogs,
  };
}

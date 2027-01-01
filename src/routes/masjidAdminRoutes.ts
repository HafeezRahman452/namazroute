import { Router, type NextFunction, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  eidPrayerVenues,
  janazaAnnouncements,
  jumuahTimings,
  madarsaSchedules,
  masjidEvents,
  masjidLocations,
  masjidMembers,
  masjidNotices,
  masjidReports,
  masjids,
  memberRegistrationRequests,
  prayerSchedules,
  prayerTimingHistory,
  prayerTimings,
  systemSettings,
  taraweehDailyProgress,
  taraweehSchedules,
  userIftarSettings,
  userLocationPreferences,
  users,
} from '../db/schema.ts';
import {
  addMasjidMemberAtomic,
  cleanupExpiredRecords,
  getAllMasjidsWithDetails,
  getUserMembershipForMasjid,
  MAX_MASJID_MEMBERS,
  recordAuditLog,
  removeMasjidMemberAtomic,
} from '../db/queries.ts';
import {
  formatUserCode,
  generateRecoveryCode,
  getClientIp,
  hashSecret,
  hasMasjidPermission,
  isValidMobile,
  isValidPin,
  maskMobile,
  normalizeMobile,
  VALID_MEMBER_ROLES,
  verifySecret,
  type MasjidMemberRole,
  type MasjidPermissionKey,
} from '../lib/security.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getDateYmdInTimezone, inferTimezoneForCoords } from '../utils/solarIftar.ts';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_PRAYERS = ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha'] as const;

function isValidCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

interface MasjidAuthorizedRequest extends AuthRequest {
  targetMasjidId?: number;
  memberRole?: MasjidMemberRole | 'super_admin';
  memberPermissions?: string[];
}

/**
 * Strict server-side RBAC middleware for Masjid Admin routes.
 * General users are ALWAYS denied (403).
 * Authorised members can ONLY manage their own assigned Masjid and ONLY features permitted for their role.
 */
function requireMasjidPermission(permission?: MasjidPermissionKey) {
  return async (req: MasjidAuthorizedRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.dbUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const masjidId = Number(req.params['masjidId']);
    if (!Number.isInteger(masjidId) || masjidId <= 0) {
      res.status(400).json({ error: 'Invalid Masjid ID.' });
      return;
    }

    if (user.role === 'super_admin') {
      req.targetMasjidId = masjidId;
      req.memberRole = 'super_admin';
      req.memberPermissions = [
        'profile',
        'location',
        'prayer_timings',
        'taraweeh',
        'eid_prayer',
        'events',
        'madarsa',
        'ramadan_iftar',
        'jumuah',
        'janaza',
        'notices',
        'facilities',
        'members_settings',
        'audit_logs',
      ];
      next();
      return;
    }

    const membership = await getUserMembershipForMasjid(user.id, masjidId);
    if (!membership) {
      res.status(403).json({
        error: 'Access Denied: Only the two authorised management members of this Masjid can access this panel.',
      });
      return;
    }

    const memberRole = membership.memberRole as MasjidMemberRole;
    const perms = Array.isArray(membership.permissions) ? membership.permissions : [];

    if (permission && !hasMasjidPermission(user.role, memberRole, perms, permission)) {
      res.status(403).json({
        error: `Access Denied: Your role (${memberRole.replace('_', ' ')}) is not authorised to modify ${permission.replace('_', ' ')}.`,
      });
      return;
    }

    req.targetMasjidId = masjidId;
    req.memberRole = memberRole;
    req.memberPermissions = perms;
    next();
  };
}

export function createMasjidAdminRouter(): Router {
  const router = Router();

  // =========================================================================
  // 1. MASJID ADMIN DASHBOARD SNAPSHOT
  // =========================================================================
  router.get(
    '/api/masjid-admin/:masjidId/dashboard',
    requireAuth,
    requireMasjidPermission(),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;

        // Run cleanup first so active admin events list never shows expired events!
        await cleanupExpiredRecords();

        const all = await getAllMasjidsWithDetails(true);
        const masjid = all.find((m) => m.dbId === masjidId);
        if (!masjid) {
          res.status(404).json({ error: 'Masjid not found.' });
          return;
        }

        res.setHeader('Cache-Control', 'no-store');
        const [membersWithUsers, schedules, timingHist, taraweehProgress, reports, recentAudits, joinRequests] =
          await Promise.all([
            db
              .select({
                member: masjidMembers,
                displayName: users.displayName,
              })
              .from(masjidMembers)
              .leftJoin(users, eq(masjidMembers.userId, users.id))
              .where(eq(masjidMembers.masjidId, masjidId))
              .orderBy(desc(masjidMembers.createdAt)),
            db
              .select()
              .from(prayerSchedules)
              .where(eq(prayerSchedules.masjidId, masjidId))
              .orderBy(desc(prayerSchedules.createdAt))
              .limit(30),
            db
              .select()
              .from(prayerTimingHistory)
              .where(eq(prayerTimingHistory.masjidId, masjidId))
              .orderBy(desc(prayerTimingHistory.changedAt))
              .limit(40),
            db
              .select()
              .from(taraweehDailyProgress)
              .where(eq(taraweehDailyProgress.masjidId, masjidId))
              .orderBy(desc(taraweehDailyProgress.createdAt))
              .limit(30),
            db
              .select()
              .from(masjidReports)
              .where(eq(masjidReports.masjidId, masjidId))
              .orderBy(desc(masjidReports.createdAt))
              .limit(20),
            db
              .select()
              .from(auditLogs)
              .where(eq(auditLogs.masjidId, masjidId))
              .orderBy(desc(auditLogs.createdAt))
              .limit(60),
            db
              .select({
                req: memberRegistrationRequests,
                applicantName: users.displayName,
              })
              .from(memberRegistrationRequests)
              .leftJoin(users, eq(memberRegistrationRequests.applicantUserId, users.id))
              .where(
                and(
                  eq(memberRegistrationRequests.masjidId, masjidId),
                  eq(memberRegistrationRequests.status, 'pending')
                )
              )
              .orderBy(desc(memberRegistrationRequests.createdAt))
              .limit(15),
          ]);

        const activeMembers = membersWithUsers.filter((row) => row.member.status === 'active');

        res.json({
          masjid,
          loggedInRole: req.memberRole,
          allowedPermissions: req.memberPermissions,
          slotsUsed: activeMembers.length,
          slotsMax: MAX_MASJID_MEMBERS,
          members: membersWithUsers.map(({ member: m, displayName }) => ({
            id: m.id,
            masjidId: m.masjidId,
            userId: m.userId,
            displayName: displayName || m.memberRole.replace('_', ' '),
            memberRole: m.memberRole,
            maskedMobile: maskMobile(m.mobileNumber),
            mobileNumber: user.role === 'super_admin' ? m.mobileNumber : undefined,
            status: m.status,
            permissions: m.permissions,
            createdAt: m.createdAt,
            removedAt: m.removedAt,
            removalReason: m.removalReason,
          })),
          pendingJoinRequests: joinRequests.map(({ req: r, applicantName }) => ({
            id: r.id,
            requestType: r.requestType,
            applicantUserId: r.applicantUserId,
            applicantName: applicantName || r.applicantRole.replace('_', ' '),
            applicantRole: r.applicantRole,
            maskedMobile: maskMobile(r.applicantMobile),
            createdAt: r.createdAt,
          })),
          prayerSchedules: schedules,
          timingHistory: timingHist,
          taraweehProgress,
          pendingReports: reports.filter((r) => r.status === 'pending'),
          recentAudits,
        });
      } catch (error) {
        console.error('Masjid admin dashboard load failed:', error);
        res.status(500).json({ error: 'Failed to load Masjid dashboard.' });
      }
    }
  );

  // =========================================================================
  // 2. MY MASJID PROFILE & ADDRESS
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/profile',
    requireAuth,
    requireMasjidPermission('profile'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const body = req.body as Record<string, unknown>;

        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body['name'] === 'string' && body['name'].trim()) patch['name'] = body['name'].trim().slice(0, 140);
        if (typeof body['area'] === 'string' && body['area'].trim()) patch['area'] = body['area'].trim().slice(0, 100);
        if (typeof body['address'] === 'string' && body['address'].trim()) patch['address'] = body['address'].trim().slice(0, 300);
        if (typeof body['city'] === 'string' && body['city'].trim()) patch['city'] = body['city'].trim().slice(0, 80);
        if (typeof body['district'] === 'string') patch['district'] = body['district'].trim().slice(0, 80);
        if (typeof body['state'] === 'string') patch['state'] = body['state'].trim().slice(0, 80);
        if (typeof body['pincode'] === 'string') patch['pincode'] = body['pincode'].trim().slice(0, 12);
        if (typeof body['country'] === 'string' && body['country'].trim()) patch['country'] = body['country'].trim().slice(0, 60);
        if (typeof body['landmark'] === 'string') patch['landmark'] = body['landmark'].trim().slice(0, 160);
        if (typeof body['contactPhone'] === 'string') patch['contactPhone'] = body['contactPhone'].trim().slice(0, 30);

        const updated = await db
          .update(masjids)
          .set(patch)
          .where(eq(masjids.id, masjidId))
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.email || user.mobileNumber || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'masjid_profile_updated',
          entityType: 'masjid',
          entityId: masjidId,
          details: patch,
          ipAddress: getClientIp(req),
        });

        res.json({ message: 'Masjid profile updated successfully.', masjid: updated[0] });
      } catch (error) {
        console.error('Update masjid profile failed:', error);
        res.status(500).json({ error: 'Failed to update Masjid profile.' });
      }
    }
  );

  // =========================================================================
  // 3. MANAGE GPS LOCATION
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/location',
    requireAuth,
    requireMasjidPermission('location'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const body = req.body as { lat?: number; lng?: number; roadName?: string; timezone?: string };
        const lat = Number(body.lat);
        const lng = Number(body.lng);

        if (!isValidCoord(lat, lng)) {
          res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
          return;
        }

        const tz = inferTimezoneForCoords(lat, lng, body.timezone);
        await db
          .insert(masjidLocations)
          .values({
            masjidId,
            lat,
            lng,
            roadName: String(body.roadName ?? '').slice(0, 120),
          })
          .onConflictDoUpdate({
            target: masjidLocations.masjidId,
            set: { lat, lng, roadName: String(body.roadName ?? '').slice(0, 120) },
          });

        await db
          .update(masjids)
          .set({ timezone: tz, updatedAt: new Date() })
          .where(eq(masjids.id, masjidId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'masjid_location_updated',
          entityType: 'masjid_location',
          entityId: masjidId,
          details: { lat, lng, timezone: tz },
          ipAddress: getClientIp(req),
        });

        res.json({ message: 'Masjid GPS location updated successfully.', lat, lng, timezone: tz });
      } catch (error) {
        console.error('Update location failed:', error);
        res.status(500).json({ error: 'Failed to update Masjid location.' });
      }
    }
  );

  // =========================================================================
  // 4. PRAYER TIMINGS MANAGEMENT (Separate Azaan & Jamaat + History Audit)
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/timings',
    requireAuth,
    requireMasjidPermission('prayer_timings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.mobileNumber || user.email || user.userCode || String(user.id);

        const body = req.body as {
          timings?: Record<string, { azaan?: string; jamaat?: string }>;
          scheduleType?: 'daily' | 'weekly' | 'temporary';
          effectiveDate?: string;
          dayOfWeek?: string;
          remarks?: string;
        };

        if (!body.timings || typeof body.timings !== 'object') {
          res.status(400).json({ error: 'Prayer timings payload is required.' });
          return;
        }

        const scheduleType = ['daily', 'weekly', 'temporary'].includes(body.scheduleType ?? '')
          ? body.scheduleType!
          : 'daily';
        const effectiveDate = body.effectiveDate && DATE_RE.test(body.effectiveDate) ? body.effectiveDate : '';
        const dayOfWeek = String(body.dayOfWeek ?? '').slice(0, 20);
        const remarks = String(body.remarks ?? '').slice(0, 240);

        let updatedCount = 0;

        for (const pName of VALID_PRAYERS) {
          const slot = body.timings[pName];
          if (!slot) continue;
          const azaan = String(slot.azaan ?? '').trim();
          const jamaat = String(slot.jamaat ?? '').trim();
          if (!azaan && !jamaat) continue;

          if (!TIME_RE.test(azaan) || !TIME_RE.test(jamaat)) {
            res.status(400).json({
              error: `Both Azaan and Jamaat times for ${pName} must be valid HH:MM values.`,
            });
            return;
          }

          const existing = await db
            .select()
            .from(prayerTimings)
            .where(and(eq(prayerTimings.masjidId, masjidId), eq(prayerTimings.prayerName, pName)))
            .limit(1);

          await db
            .insert(prayerTimings)
            .values({
              masjidId,
              prayerName: pName,
              azaanTime: azaan,
              jamaatTime: jamaat,
              isVerified: true,
              updatedBy: actorLabel,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [prayerTimings.masjidId, prayerTimings.prayerName],
              set: {
                azaanTime: azaan,
                jamaatTime: jamaat,
                isVerified: true,
                updatedBy: actorLabel,
                updatedAt: new Date(),
              },
            });

          // Log schedule entry if weekly/temporary or remarks provided
          if (scheduleType !== 'daily' || effectiveDate || remarks) {
            await db.insert(prayerSchedules).values({
              masjidId,
              scheduleType,
              effectiveDate,
              dayOfWeek,
              prayerName: pName,
              azaanTime: azaan,
              jamaatTime: jamaat,
              notes: remarks,
            });
          }

          // Record immutable history if changed (or newly set)
          if (existing[0]?.azaanTime !== azaan || existing[0]?.jamaatTime !== jamaat) {
            await db.insert(prayerTimingHistory).values({
              masjidId,
              prayerName: pName,
              oldAzaan: existing[0]?.azaanTime ?? '',
              oldJamaat: existing[0]?.jamaatTime ?? '',
              newAzaan: azaan,
              newJamaat: jamaat,
              changedByEmail: actorLabel,
              changedByRole: req.memberRole!,
            });
          }
          updatedCount++;
        }

        if (updatedCount === 0) {
          res.status(400).json({ error: 'Please provide at least one prayer timing to update.' });
          return;
        }

        const now = new Date();
        await db
          .update(masjids)
          .set({
            updatedAt: now,
            isVerified: true,
            timingsUpdatedAt: now,
            timingsUpdatedBy: actorLabel,
            timingsUpdatedByRole: req.memberRole!,
          })
          .where(eq(masjids.id, masjidId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'prayer_timings_updated',
          entityType: 'prayer_timings',
          entityId: masjidId,
          details: { updatedCount, scheduleType, effectiveDate, remarks },
          ipAddress: getClientIp(req),
        });

        res.json({
          ok: true,
          message: 'Prayer timings successfully updated and published!',
          updatedCount,
          updatedToday: true,
          timingsUpdatedAt: now.toISOString(),
        });
      } catch (error) {
        console.error('Update prayer timings failed:', error);
        res.status(500).json({ error: 'Failed to save prayer timings.' });
      }
    }
  );

  // =========================================================================
  // 5. TARAWEEH MANAGEMENT & DAILY PARA PROGRESS
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/taraweeh',
    requireAuth,
    requireMasjidPermission('taraweeh'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const totalParas = Math.min(Math.max(Number(body['totalParas'] ?? 30) || 30, 1), 30);
        const todayPara = Math.min(Math.max(Number(body['todayPara'] ?? 1) || 1, 0), totalParas);
        const completedParas = Math.min(
          Math.max(Number(body['completedParas'] ?? todayPara) || 0, 0),
          totalParas
        );
        const remainingParas = Math.max(0, totalParas - completedParas);

        const taraweehTime = TIME_RE.test(String(body['taraweehTime'] ?? ''))
          ? String(body['taraweehTime'])
          : '20:30';
        const jamaatTime = TIME_RE.test(String(body['jamaatTime'] ?? ''))
          ? String(body['jamaatTime'])
          : '20:15';

        const values = {
          startDate: String(body['startDate'] ?? '').slice(0, 20),
          taraweehTime,
          jamaatTime,
          imamName: String(body['imamName'] ?? '').trim().slice(0, 100),
          totalParas,
          todayPara,
          completedParas,
          remainingParas,
          expectedCompletionDate: String(body['expectedCompletionDate'] ?? '').slice(0, 20),
          notes: String(body['notes'] ?? '').trim().slice(0, 400),
          updatedBy: actorLabel,
          updatedAt: new Date(),
        };

        const saved = await db
          .insert(taraweehSchedules)
          .values({ masjidId, ...values })
          .onConflictDoUpdate({
            target: taraweehSchedules.masjidId,
            set: values,
          })
          .returning();

        // Append daily Para progress log
        const todayYmd = getDateYmdInTimezone('Asia/Kolkata');
        await db.insert(taraweehDailyProgress).values({
          masjidId,
          progressDate: todayYmd,
          paraNumber: todayPara,
          completedParas,
          remainingParas,
          notes: values.notes,
          updatedBy: actorLabel,
        });

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'taraweeh_updated',
          entityType: 'taraweeh_schedule',
          entityId: saved[0].id,
          details: { todayPara, completedParas, remainingParas },
          ipAddress: getClientIp(req),
        });

        res.json({ message: 'Taraweeh schedule and Para progress updated!', taraweeh: saved[0] });
      } catch (error) {
        console.error('Save Taraweeh failed:', error);
        res.status(500).json({ error: 'Failed to save Taraweeh schedule.' });
      }
    }
  );

  // =========================================================================
  // 6. EID PRAYER MANAGEMENT (Multiple Venues per Masjid)
  // =========================================================================
  router.post(
    '/api/masjid-admin/:masjidId/eid-venues',
    requireAuth,
    requireMasjidPermission('eid_prayer'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const eidType = body['eidType'] === 'Eid-ul-Adha' ? 'Eid-ul-Adha' : 'Eid-ul-Fitr';
        const venueType = ['Masjid', 'Eidgah', 'Open Ground', 'Other'].includes(String(body['venueType']))
          ? String(body['venueType'])
          : 'Masjid';
        const venueName = String(body['venueName'] ?? '').trim().slice(0, 140);
        const venueAddress = String(body['venueAddress'] ?? '').trim().slice(0, 300);
        const eidDate = String(body['eidDate'] ?? '').trim();
        const prayerTime = String(body['prayerTime'] ?? '').trim();
        const lat = Number(body['lat']);
        const lng = Number(body['lng']);

        if (!venueName || !venueAddress || !DATE_RE.test(eidDate) || !TIME_RE.test(prayerTime)) {
          res.status(400).json({
            error: 'Venue name, address, valid Eid date (YYYY-MM-DD), and prayer time (HH:MM) are required.',
          });
          return;
        }

        const locFallback = await db
          .select()
          .from(masjidLocations)
          .where(eq(masjidLocations.masjidId, masjidId))
          .limit(1);

        const finalLat = isValidCoord(lat, lng) ? lat : locFallback[0]?.lat ?? 17.3688;
        const finalLng = isValidCoord(lat, lng) ? lng : locFallback[0]?.lng ?? 78.5268;

        const inserted = await db
          .insert(eidPrayerVenues)
          .values({
            masjidId,
            eidType,
            venueType,
            venueName,
            venueAddress,
            lat: finalLat,
            lng: finalLng,
            eidDate,
            prayerTime,
            contactNumber: String(body['contactNumber'] ?? '').trim().slice(0, 30),
            instructions: String(body['instructions'] ?? '').trim().slice(0, 400),
            createdBy: actorLabel,
          })
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'eid_venue_added',
          entityType: 'eid_prayer_venue',
          entityId: inserted[0].id,
          details: { eidType, venueName, eidDate, prayerTime },
          ipAddress: getClientIp(req),
        });

        res.status(201).json({ message: 'Eid prayer venue added!', venue: inserted[0] });
      } catch (error) {
        console.error('Add Eid venue failed:', error);
        res.status(500).json({ error: 'Failed to add Eid prayer venue.' });
      }
    }
  );

  router.put(
    '/api/masjid-admin/:masjidId/eid-venues/:venueId',
    requireAuth,
    requireMasjidPermission('eid_prayer'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const venueId = Number(req.params['venueId']);
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        if (!Number.isInteger(venueId) || venueId <= 0) {
          res.status(400).json({ error: 'Invalid venue ID.' });
          return;
        }
        const body = req.body as Record<string, unknown>;
        const eidType = body['eidType'] === 'Eid-ul-Adha' ? 'Eid-ul-Adha' : 'Eid-ul-Fitr';
        const venueType = ['Masjid', 'Eidgah', 'Open Ground', 'Other'].includes(String(body['venueType']))
          ? String(body['venueType'])
          : 'Masjid';
        const venueName = String(body['venueName'] ?? '').trim().slice(0, 140);
        const venueAddress = String(body['venueAddress'] ?? '').trim().slice(0, 300);
        const eidDate = String(body['eidDate'] ?? '').trim();
        const prayerTime = String(body['prayerTime'] ?? '').trim();
        if (!venueName || !venueAddress || !DATE_RE.test(eidDate) || !TIME_RE.test(prayerTime)) {
          res.status(400).json({
            error: 'Venue name, address, valid Eid date (YYYY-MM-DD), and prayer time (HH:MM) are required.',
          });
          return;
        }
        const updated = await db
          .update(eidPrayerVenues)
          .set({
            eidType,
            venueType,
            venueName,
            venueAddress,
            eidDate,
            prayerTime,
            contactNumber: String(body['contactNumber'] ?? '').trim().slice(0, 30),
            instructions: String(body['instructions'] ?? '').trim().slice(0, 400),
          })
          .where(and(eq(eidPrayerVenues.id, venueId), eq(eidPrayerVenues.masjidId, masjidId)))
          .returning();
        if (!updated[0]) {
          res.status(404).json({ error: 'Eid prayer venue not found for this Masjid.' });
          return;
        }
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'eid_venue_updated',
          entityType: 'eid_prayer_venue',
          entityId: venueId,
          details: { eidType, venueName, eidDate, prayerTime },
          ipAddress: getClientIp(req),
        });
        res.json({ message: 'Eid prayer venue updated!', venue: updated[0] });
      } catch (error) {
        console.error('Update Eid venue failed:', error);
        res.status(500).json({ error: 'Failed to update Eid prayer venue.' });
      }
    }
  );

  router.delete(
    '/api/masjid-admin/:masjidId/eid-venues/:venueId',
    requireAuth,
    requireMasjidPermission('eid_prayer'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const venueId = Number(req.params['venueId']);
        const user = req.dbUser!;
        if (!Number.isInteger(venueId) || venueId <= 0) {
          res.status(400).json({ error: 'Invalid venue ID.' });
          return;
        }
        await db
          .delete(eidPrayerVenues)
          .where(and(eq(eidPrayerVenues.id, venueId), eq(eidPrayerVenues.masjidId, masjidId)));
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'eid_venue_deleted',
          entityType: 'eid_prayer_venue',
          entityId: venueId,
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete Eid venue failed:', error);
        res.status(500).json({ error: 'Failed to delete Eid prayer venue.' });
      }
    }
  );

  // =========================================================================
  // 7. MASJID EVENTS (TEXT-ONLY — NO IMAGE UPLOAD — AUTO-EXPIRE VIA BACKEND)
  // =========================================================================
  router.post(
    '/api/masjid-admin/:masjidId/events',
    requireAuth,
    requireMasjidPermission('events'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const title = String(body['title'] ?? '').trim().slice(0, 140);
        const eventDate = String(body['eventDate'] ?? '').trim();
        const startTime = String(body['startTime'] ?? '').trim();
        const endTime = String(body['endTime'] ?? '').trim();
        const description = String(body['description'] ?? '').trim().slice(0, 800);
        const additionalInfo = String(body['additionalInfo'] ?? '').trim().slice(0, 400);

        if (!title || !DATE_RE.test(eventDate) || !TIME_RE.test(startTime) || !description) {
          res.status(400).json({
            error: 'Event title, valid date (YYYY-MM-DD), start time (HH:MM), and description are required.',
          });
          return;
        }

        const inserted = await db
          .insert(masjidEvents)
          .values({
            masjidId,
            title,
            eventDate,
            startTime,
            endTime: TIME_RE.test(endTime) ? endTime : '',
            description,
            additionalInfo,
            createdBy: actorLabel,
          })
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'masjid_event_created',
          entityType: 'masjid_event',
          entityId: inserted[0].id,
          details: { title, eventDate, startTime },
          ipAddress: getClientIp(req),
        });

        res.status(201).json({ message: 'Event published!', event: inserted[0] });
      } catch (error) {
        console.error('Create event failed:', error);
        res.status(500).json({ error: 'Failed to publish event.' });
      }
    }
  );

  router.put(
    '/api/masjid-admin/:masjidId/events/:eventId',
    requireAuth,
    requireMasjidPermission('events'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const eventId = Number(req.params['eventId']);
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        if (!Number.isInteger(eventId) || eventId <= 0) {
          res.status(400).json({ error: 'Invalid event ID.' });
          return;
        }
        const body = req.body as Record<string, unknown>;
        const title = String(body['title'] ?? '').trim().slice(0, 140);
        const eventDate = String(body['eventDate'] ?? '').trim();
        const startTime = String(body['startTime'] ?? '').trim();
        const endTime = String(body['endTime'] ?? '').trim();
        const description = String(body['description'] ?? '').trim().slice(0, 800);
        const additionalInfo = String(body['additionalInfo'] ?? '').trim().slice(0, 400);
        if (!title || !DATE_RE.test(eventDate) || !TIME_RE.test(startTime) || !description) {
          res.status(400).json({
            error: 'Event title, valid date (YYYY-MM-DD), start time (HH:MM), and description are required.',
          });
          return;
        }
        const updated = await db
          .update(masjidEvents)
          .set({
            title,
            eventDate,
            startTime,
            endTime: TIME_RE.test(endTime) ? endTime : '',
            description,
            additionalInfo,
          })
          .where(and(eq(masjidEvents.id, eventId), eq(masjidEvents.masjidId, masjidId)))
          .returning();
        if (!updated[0]) {
          res.status(404).json({ error: 'Event not found for this Masjid.' });
          return;
        }
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'masjid_event_updated',
          entityType: 'masjid_event',
          entityId: eventId,
          details: { title, eventDate, startTime },
          ipAddress: getClientIp(req),
        });
        res.json({ message: 'Event updated!', event: updated[0] });
      } catch (error) {
        console.error('Update event failed:', error);
        res.status(500).json({ error: 'Failed to update event.' });
      }
    }
  );

  router.delete(
    '/api/masjid-admin/:masjidId/events/:eventId',
    requireAuth,
    requireMasjidPermission('events'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const eventId = Number(req.params['eventId']);
        const user = req.dbUser!;
        if (!Number.isInteger(eventId) || eventId <= 0) {
          res.status(400).json({ error: 'Invalid event ID.' });
          return;
        }
        await db
          .delete(masjidEvents)
          .where(and(eq(masjidEvents.id, eventId), eq(masjidEvents.masjidId, masjidId)));
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'masjid_event_deleted',
          entityType: 'masjid_event',
          entityId: eventId,
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete event failed:', error);
        res.status(500).json({ error: 'Failed to delete event.' });
      }
    }
  );

  // =========================================================================
  // 8. DAILY MADARSA MANAGEMENT
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/madarsa',
    requireAuth,
    requireMasjidPermission('madarsa'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const startTime = String(body['startTime'] ?? '17:00').trim();
        const endTime = String(body['endTime'] ?? '18:30').trim();
        if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
          res.status(400).json({ error: 'Valid start and end times are required.' });
          return;
        }

        const values = {
          madarsaName: String(body['madarsaName'] ?? 'Daily Madarsa').trim().slice(0, 120) || 'Daily Madarsa',
          startTime,
          endTime,
          operatingDays: Array.isArray(body['operatingDays'])
            ? (body['operatingDays'] as unknown[]).map((d) => String(d).slice(0, 20)).slice(0, 7)
            : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
          subjects: Array.isArray(body['subjects'])
            ? (body['subjects'] as unknown[]).map((s) => String(s).slice(0, 40)).slice(0, 12)
            : ['Quran', 'Qaida'],
          teacherName: String(body['teacherName'] ?? '').trim().slice(0, 100),
          contactNumber: String(body['contactNumber'] ?? '').trim().slice(0, 30),
          notes: String(body['notes'] ?? '').trim().slice(0, 400),
          isActive: body['isActive'] !== false,
          updatedBy: actorLabel,
          updatedAt: new Date(),
        };

        const saved = await db
          .insert(madarsaSchedules)
          .values({ masjidId, ...values })
          .onConflictDoUpdate({
            target: madarsaSchedules.masjidId,
            set: values,
          })
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'madarsa_updated',
          entityType: 'madarsa_schedule',
          entityId: saved[0].id,
          details: { startTime, endTime, isActive: values.isActive },
          ipAddress: getClientIp(req),
        });

        res.json({ message: 'Daily Madarsa schedule updated!', madarsa: saved[0] });
      } catch (error) {
        console.error('Save Madarsa failed:', error);
        res.status(500).json({ error: 'Failed to update Daily Madarsa schedule.' });
      }
    }
  );

  // =========================================================================
  // 9. RAMADAN & IFTAR TIMINGS (MASJID LEVEL)
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/ramadan',
    requireAuth,
    requireMasjidPermission('ramadan_iftar'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as { ramadanSehri?: string; ramadanIftar?: string; ramadanNotes?: string };
        const sehri = body.ramadanSehri && TIME_RE.test(body.ramadanSehri) ? body.ramadanSehri : '';
        const iftar = body.ramadanIftar && TIME_RE.test(body.ramadanIftar) ? body.ramadanIftar : '';
        const ramadanNotes = String(body.ramadanNotes ?? '').trim().slice(0, 500);

        await db
          .update(masjids)
          .set({ ramadanSehri: sehri, ramadanIftar: iftar, ramadanNotes, updatedAt: new Date() })
          .where(eq(masjids.id, masjidId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'ramadan_timings_updated',
          entityType: 'masjid',
          entityId: masjidId,
          details: { ramadanSehri: sehri, ramadanIftar: iftar },
          ipAddress: getClientIp(req),
        });

        res.json({
          message: 'Ramadan Sehri & Iftar info saved!',
          ramadanSehri: sehri,
          ramadanIftar: iftar,
          ramadanNotes,
        });
      } catch (error) {
        console.error('Update Ramadan info failed:', error);
        res.status(500).json({ error: 'Failed to save Ramadan info.' });
      }
    }
  );

  // =========================================================================
  // 10. JUMU'AH TIMINGS (1st, 2nd, Additional Jamaat)
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/jumuah',
    requireAuth,
    requireMasjidPermission('jumuah'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const khutbahTime = String(body['khutbahTime'] ?? '13:00').trim();
        const firstJamaat = String(body['firstJamaat'] ?? '13:30').trim();
        const secondJamaat = String(body['secondJamaat'] ?? '').trim();
        const additionalJamaat = String(body['additionalJamaat'] ?? '').trim();
        const remarks = String(body['remarks'] ?? '').trim().slice(0, 300);

        if (!TIME_RE.test(firstJamaat)) {
          res.status(400).json({ error: 'Valid First Jamaat time (HH:MM) is required.' });
          return;
        }

        const values = {
          khutbahTime: TIME_RE.test(khutbahTime) ? khutbahTime : firstJamaat,
          firstJamaat,
          secondJamaat: TIME_RE.test(secondJamaat) ? secondJamaat : '',
          additionalJamaat: TIME_RE.test(additionalJamaat) ? additionalJamaat : '',
          remarks,
          updatedBy: actorLabel,
          updatedAt: new Date(),
        };

        const saved = await db
          .insert(jumuahTimings)
          .values({ masjidId, ...values })
          .onConflictDoUpdate({
            target: jumuahTimings.masjidId,
            set: values,
          })
          .returning();

        // Sync primary Jumuah columns on masjids table
        await db
          .update(masjids)
          .set({
            jumuahKhutbah: values.khutbahTime,
            jumuahJamaat: values.firstJamaat,
            updatedAt: new Date(),
          })
          .where(eq(masjids.id, masjidId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'jumuah_timings_updated',
          entityType: 'jumuah_timings',
          entityId: saved[0].id,
          details: values,
          ipAddress: getClientIp(req),
        });

        res.json({ message: "Jumu'ah timings updated!", jumuah: saved[0] });
      } catch (error) {
        console.error('Update Jumuah failed:', error);
        res.status(500).json({ error: "Failed to save Jumu'ah timings." });
      }
    }
  );

  // =========================================================================
  // 11. JANAZA INFORMATION (Auto-expires after janazaDate)
  // =========================================================================
  router.post(
    '/api/masjid-admin/:masjidId/janaza',
    requireAuth,
    requireMasjidPermission('janaza'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const janazaDate = String(body['janazaDate'] ?? '').trim();
        const janazaTime = String(body['janazaTime'] ?? '').trim();
        const location = String(body['location'] ?? '').trim().slice(0, 200);
        const details = String(body['details'] ?? '').trim().slice(0, 500);

        if (!DATE_RE.test(janazaDate) || !TIME_RE.test(janazaTime) || !location || !details) {
          res.status(400).json({ error: 'Janaza date, time, location, and details are required.' });
          return;
        }

        const inserted = await db
          .insert(janazaAnnouncements)
          .values({
            masjidId,
            janazaDate,
            janazaTime,
            location,
            details,
            createdBy: actorLabel,
          })
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'janaza_posted',
          entityType: 'janaza_announcement',
          entityId: inserted[0].id,
          details: { janazaDate, janazaTime, location },
          ipAddress: getClientIp(req),
        });

        res.status(201).json({ message: 'Janaza announcement posted.', janaza: inserted[0] });
      } catch (error) {
        console.error('Post Janaza failed:', error);
        res.status(500).json({ error: 'Failed to post Janaza announcement.' });
      }
    }
  );

  router.delete(
    '/api/masjid-admin/:masjidId/janaza/:janazaId',
    requireAuth,
    requireMasjidPermission('janaza'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const janazaId = Number(req.params['janazaId']);
        const user = req.dbUser!;
        if (!Number.isInteger(janazaId) || janazaId <= 0) {
          res.status(400).json({ error: 'Invalid Janaza ID.' });
          return;
        }
        await db
          .delete(janazaAnnouncements)
          .where(and(eq(janazaAnnouncements.id, janazaId), eq(janazaAnnouncements.masjidId, masjidId)));
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'janaza_deleted',
          entityType: 'janaza_announcement',
          entityId: janazaId,
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete Janaza failed:', error);
        res.status(500).json({ error: 'Failed to delete Janaza announcement.' });
      }
    }
  );

  // =========================================================================
  // 12. MASJID NOTICES (TEXT-ONLY — NO IMAGE UPLOADS)
  // =========================================================================
  router.post(
    '/api/masjid-admin/:masjidId/notices',
    requireAuth,
    requireMasjidPermission('notices'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const body = req.body as Record<string, unknown>;

        const title = String(body['title'] ?? '').trim().slice(0, 140);
        const noticeBody = String(body['body'] ?? '').trim().slice(0, 800);
        const category = String(body['category'] ?? 'Community Announcement').trim().slice(0, 60);
        const expiryDate = String(body['expiryDate'] ?? '').trim();

        if (!title || !noticeBody) {
          res.status(400).json({ error: 'Notice title and message are required.' });
          return;
        }

        const inserted = await db
          .insert(masjidNotices)
          .values({
            masjidId,
            category,
            title,
            body: noticeBody,
            expiryDate: DATE_RE.test(expiryDate) ? expiryDate : '',
            createdBy: actorLabel,
          })
          .returning();

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'notice_published',
          entityType: 'masjid_notice',
          entityId: inserted[0].id,
          details: { category, title, expiryDate },
          ipAddress: getClientIp(req),
        });

        res.status(201).json({ message: 'Notice published!', notice: inserted[0] });
      } catch (error) {
        console.error('Publish notice failed:', error);
        res.status(500).json({ error: 'Failed to publish notice.' });
      }
    }
  );

  router.put(
    '/api/masjid-admin/:masjidId/notices/:noticeId',
    requireAuth,
    requireMasjidPermission('notices'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const noticeId = Number(req.params['noticeId']);
        const user = req.dbUser!;
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        if (!Number.isInteger(noticeId) || noticeId <= 0) {
          res.status(400).json({ error: 'Invalid notice ID.' });
          return;
        }
        const body = req.body as Record<string, unknown>;
        const title = String(body['title'] ?? '').trim().slice(0, 140);
        const noticeBody = String(body['body'] ?? '').trim().slice(0, 800);
        const category = String(body['category'] ?? 'Community Announcement').trim().slice(0, 60);
        const expiryDate = String(body['expiryDate'] ?? '').trim();
        if (!title || !noticeBody) {
          res.status(400).json({ error: 'Notice title and message are required.' });
          return;
        }
        const updated = await db
          .update(masjidNotices)
          .set({
            category,
            title,
            body: noticeBody,
            expiryDate: DATE_RE.test(expiryDate) ? expiryDate : '',
          })
          .where(and(eq(masjidNotices.id, noticeId), eq(masjidNotices.masjidId, masjidId)))
          .returning();
        if (!updated[0]) {
          res.status(404).json({ error: 'Notice not found for this Masjid.' });
          return;
        }
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: 'notice_updated',
          entityType: 'masjid_notice',
          entityId: noticeId,
          details: { category, title, expiryDate },
          ipAddress: getClientIp(req),
        });
        res.json({ message: 'Notice updated!', notice: updated[0] });
      } catch (error) {
        console.error('Update notice failed:', error);
        res.status(500).json({ error: 'Failed to update notice.' });
      }
    }
  );

  router.delete(
    '/api/masjid-admin/:masjidId/notices/:noticeId',
    requireAuth,
    requireMasjidPermission('notices'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const noticeId = Number(req.params['noticeId']);
        const user = req.dbUser!;
        if (!Number.isInteger(noticeId) || noticeId <= 0) {
          res.status(400).json({ error: 'Invalid notice ID.' });
          return;
        }
        await db
          .delete(masjidNotices)
          .where(and(eq(masjidNotices.id, noticeId), eq(masjidNotices.masjidId, masjidId)));
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'notice_deleted',
          entityType: 'masjid_notice',
          entityId: noticeId,
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete notice failed:', error);
        res.status(500).json({ error: 'Failed to delete notice.' });
      }
    }
  );

  // =========================================================================
  // 13. MASJID FACILITIES
  // =========================================================================
  router.put(
    '/api/masjid-admin/:masjidId/facilities',
    requireAuth,
    requireMasjidPermission('facilities'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const body = req.body as { facilities?: unknown };
        const facilities = Array.isArray(body.facilities)
          ? body.facilities.map((f) => String(f).trim().slice(0, 50)).filter(Boolean).slice(0, 15)
          : [];

        await db
          .update(masjids)
          .set({ facilities, updatedAt: new Date() })
          .where(eq(masjids.id, masjidId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'facilities_updated',
          entityType: 'masjid',
          entityId: masjidId,
          details: { facilities },
          ipAddress: getClientIp(req),
        });

        res.json({ message: 'Masjid facilities updated!', facilities });
      } catch (error) {
        console.error('Update facilities failed:', error);
        res.status(500).json({ error: 'Failed to update Masjid facilities.' });
      }
    }
  );

  // =========================================================================
  // 13B. TIMING REPORT RESOLUTION, AUDIT LOGS, STAFF (2-MEMBER LIMIT) & PIN
  // =========================================================================
  router.post(
    '/api/masjid-admin/:masjidId/reports/:reportId/resolve',
    requireAuth,
    requireMasjidPermission('prayer_timings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const reportId = Number(req.params['reportId']);
        const user = req.dbUser!;
        if (!Number.isInteger(reportId) || reportId <= 0) {
          res.status(400).json({ error: 'Invalid report ID.' });
          return;
        }
        const status = req.body?.action === 'dismiss' ? 'rejected' : 'approved';
        const updated = await db
          .update(masjidReports)
          .set({ status, resolvedAt: new Date() })
          .where(and(eq(masjidReports.id, reportId), eq(masjidReports.masjidId, masjidId)))
          .returning();
        if (!updated[0]) {
          res.status(404).json({ error: 'Report not found for this Masjid.' });
          return;
        }
        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: status === 'approved' ? 'timing_report_resolved' : 'timing_report_dismissed',
          entityType: 'masjid_report',
          entityId: reportId,
          details: { prayerName: updated[0].prayerName },
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true, report: updated[0] });
      } catch (error) {
        console.error('Resolve timing report failed:', error);
        res.status(500).json({ error: 'Failed to update timing report.' });
      }
    }
  );

  router.get(
    '/api/masjid-admin/:masjidId/audit-logs',
    requireAuth,
    requireMasjidPermission('audit_logs'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const masjidId = req.targetMasjidId!;
        const [logs, timingHist] = await Promise.all([
          db
            .select()
            .from(auditLogs)
            .where(eq(auditLogs.masjidId, masjidId))
            .orderBy(desc(auditLogs.createdAt))
            .limit(100),
          db
            .select()
            .from(prayerTimingHistory)
            .where(eq(prayerTimingHistory.masjidId, masjidId))
            .orderBy(desc(prayerTimingHistory.changedAt))
            .limit(50),
        ]);
        res.json({
          masjidId,
          auditLogs: logs,
          timingHistory: timingHist,
        });
      } catch (error) {
        console.error('Load Masjid audit logs failed:', error);
        res.status(500).json({ error: 'Failed to load Masjid audit logs.' });
      }
    }
  );

  // Add 2nd authorised Masjid Staff member (Committee Member or Super Admin only; strict 2-member cap)
  router.post(
    '/api/masjid-admin/:masjidId/staff',
    requireAuth,
    requireMasjidPermission('members_settings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        if (req.memberRole !== 'committee_member' && req.memberRole !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Committee Member or Super Admin can add or remove Masjid staff.',
          });
          return;
        }

        const body = req.body as {
          displayName?: string;
          mobileNumber?: string;
          pin?: string;
          memberRole?: string;
        };
        const mobile = normalizeMobile(body.mobileNumber ?? '');
        const pin = String(body.pin ?? '').trim();
        const role = String(body.memberRole ?? '') as MasjidMemberRole;
        const displayName = String(body.displayName ?? '').trim().slice(0, 80);

        if (!isValidMobile(mobile)) {
          res.status(400).json({ error: 'Enter a valid 10-digit mobile number for the new staff member.' });
          return;
        }
        if (!VALID_MEMBER_ROLES.has(role)) {
          res.status(400).json({ error: 'Select a valid role: Committee Member, Imam, or Muazzin.' });
          return;
        }

        const existingUsers = await db
          .select()
          .from(users)
          .where(eq(users.mobileNumber, mobile))
          .limit(1);

        let targetUser = existingUsers[0];
        let createdRecoveryCode: string | undefined;

        if (!targetUser) {
          if (!isValidPin(pin)) {
            res.status(400).json({
              error: 'Enter an initial 4-digit PIN for this new staff member.',
            });
            return;
          }
          createdRecoveryCode = generateRecoveryCode();
          const inserted = await db
            .insert(users)
            .values({
              uid: `mob_${mobile}_${Date.now()}`,
              email: '',
              mobileNumber: mobile,
              pinHash: hashSecret(pin),
              recoveryCodeHash: hashSecret(createdRecoveryCode),
              displayName: displayName || `${role.replace('_', ' ')} (${mobile.slice(-4)})`,
              role: 'user',
            })
            .returning();
          const u = inserted[0];
          const uCode = formatUserCode(u.id);
          const patched = await db
            .update(users)
            .set({ userCode: uCode })
            .where(eq(users.id, u.id))
            .returning();
          targetUser = patched[0] ?? { ...u, userCode: uCode };
          await db.insert(userLocationPreferences).values({ userId: targetUser.id }).onConflictDoNothing();
          await db.insert(userIftarSettings).values({ userId: targetUser.id }).onConflictDoNothing();
        } else if (displayName && targetUser.displayName !== displayName) {
          await db.update(users).set({ displayName }).where(eq(users.id, targetUser.id));
        }

        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);
        const result = await addMasjidMemberAtomic({
          masjidId,
          userId: targetUser.id,
          mobileNumber: mobile,
          memberRole: role,
          assignedBy: actorLabel,
          actorUserId: user.id,
          actorRole: req.memberRole!,
          ipAddress: getClientIp(req),
        });

        if (!result.ok) {
          res.status(409).json({ code: result.code, error: result.message });
          return;
        }

        res.status(201).json({
          ok: true,
          message: `Authorised ${role.replace('_', ' ')} added (${result.slotsUsed}/${MAX_MASJID_MEMBERS} slots used).`,
          slotsUsed: result.slotsUsed,
          slotsMax: MAX_MASJID_MEMBERS,
          recoveryCode: createdRecoveryCode,
          member: {
            id: result.member.id,
            masjidId: result.member.masjidId,
            userId: result.member.userId,
            displayName: displayName || targetUser.displayName,
            memberRole: result.member.memberRole,
            maskedMobile: maskMobile(mobile),
            status: result.member.status,
          },
        });
      } catch (error) {
        console.error('Add masjid staff failed:', error);
        res.status(500).json({ error: 'Failed to add Masjid staff member.' });
      }
    }
  );

  // Remove another authorised Masjid Staff member (Committee Member or Super Admin only; strictly this masjid_id)
  router.delete(
    '/api/masjid-admin/:masjidId/staff/:memberId',
    requireAuth,
    requireMasjidPermission('members_settings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const memberId = Number(req.params['memberId']);
        const user = req.dbUser!;
        if (req.memberRole !== 'committee_member' && req.memberRole !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Committee Member or Super Admin can remove Masjid staff.',
          });
          return;
        }
        if (!Number.isInteger(memberId) || memberId <= 0) {
          res.status(400).json({ error: 'Invalid member ID.' });
          return;
        }

        const existing = await db
          .select()
          .from(masjidMembers)
          .where(and(eq(masjidMembers.id, memberId), eq(masjidMembers.masjidId, masjidId)))
          .limit(1);
        if (!existing[0]) {
          res.status(404).json({ error: 'Staff member not found for this Masjid.' });
          return;
        }
        if (existing[0].userId === user.id && req.memberRole !== 'super_admin') {
          res.status(400).json({
            error: 'You cannot remove your own active access. Contact Super Admin for self-transfer.',
          });
          return;
        }

        const reason = String(req.body?.reason ?? 'Removed via Masjid Staff Management').trim().slice(0, 200);
        const result = await removeMasjidMemberAtomic({
          memberId,
          removedBy: user.userCode || user.mobileNumber || user.email || String(user.id),
          removalReason: reason,
          actorUserId: user.id,
          actorRole: req.memberRole!,
          ipAddress: getClientIp(req),
        });
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }

        res.json({ ok: true, message: 'Staff member removed. A management slot is now open.' });
      } catch (error) {
        console.error('Remove masjid staff failed:', error);
        res.status(500).json({ error: 'Failed to remove Masjid staff member.' });
      }
    }
  );

  // Approve or reject a pending Join Request strictly for THIS masjid_id (Committee Member / Super Admin)
  router.post(
    '/api/masjid-admin/:masjidId/join-requests/:requestId/review',
    requireAuth,
    requireMasjidPermission('members_settings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const requestId = Number(req.params['requestId']);
        const user = req.dbUser!;
        if (req.memberRole !== 'committee_member' && req.memberRole !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Committee Member or Super Admin can approve or reject join requests.',
          });
          return;
        }
        if (!Number.isInteger(requestId) || requestId <= 0) {
          res.status(400).json({ error: 'Invalid join request ID.' });
          return;
        }

        const rows = await db
          .select()
          .from(memberRegistrationRequests)
          .where(
            and(
              eq(memberRegistrationRequests.id, requestId),
              eq(memberRegistrationRequests.masjidId, masjidId),
              eq(memberRegistrationRequests.status, 'pending')
            )
          )
          .limit(1);
        const joinReq = rows[0];
        if (!joinReq) {
          res.status(404).json({ error: 'Pending join request not found for this Masjid.' });
          return;
        }

        const action = req.body?.action === 'approve' ? 'approved' : 'rejected';
        const reviewNotes = String(req.body?.reviewNotes ?? '').trim().slice(0, 240);
        const actorLabel = user.userCode || user.mobileNumber || user.email || String(user.id);

        if (action === 'approved') {
          const added = await addMasjidMemberAtomic({
            masjidId,
            userId: joinReq.applicantUserId,
            mobileNumber: joinReq.applicantMobile,
            memberRole: joinReq.applicantRole as MasjidMemberRole,
            assignedBy: actorLabel,
            actorUserId: user.id,
            actorRole: req.memberRole!,
            ipAddress: getClientIp(req),
          });
          if (!added.ok) {
            res.status(409).json({ code: added.code, error: added.message });
            return;
          }
        }

        await db
          .update(memberRegistrationRequests)
          .set({
            status: action,
            reviewNotes,
            reviewedBy: actorLabel,
            reviewedAt: new Date(),
          })
          .where(eq(memberRegistrationRequests.id, requestId));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: actorLabel,
          actorRole: req.memberRole!,
          masjidId,
          action: `join_request_${action}`,
          entityType: 'member_registration_request',
          entityId: requestId,
          details: { applicantRole: joinReq.applicantRole, reviewNotes },
          ipAddress: getClientIp(req),
        });

        res.json({
          ok: true,
          status: action,
          message:
            action === 'approved'
              ? 'Join request approved! The 2nd authorised member is now active.'
              : 'Join request rejected.',
        });
      } catch (error) {
        console.error('Review masjid join request failed:', error);
        res.status(500).json({ error: 'Failed to review join request.' });
      }
    }
  );

  // Change own 4-digit PIN inside Masjid Dashboard
  router.put(
    '/api/masjid-admin/:masjidId/change-pin',
    requireAuth,
    requireMasjidPermission('members_settings'),
    async (req: MasjidAuthorizedRequest, res) => {
      try {
        const masjidId = req.targetMasjidId!;
        const user = req.dbUser!;
        const currentPin = String(req.body?.currentPin ?? '').trim();
        const newPin = String(req.body?.newPin ?? '').trim();

        if (!isValidPin(newPin)) {
          res.status(400).json({ error: 'New PIN must be exactly 4 digits.' });
          return;
        }
        if (user.pinHash && !verifySecret(currentPin, user.pinHash)) {
          res.status(401).json({ error: 'Current 4-digit PIN is incorrect.' });
          return;
        }

        const nextRecoveryCode = generateRecoveryCode();
        await db
          .update(users)
          .set({
            pinHash: hashSecret(newPin),
            recoveryCodeHash: hashSecret(nextRecoveryCode),
          })
          .where(eq(users.id, user.id));

        await recordAuditLog({
          actorUserId: user.id,
          actorIdentifier: user.userCode || user.mobileNumber || user.email || String(user.id),
          actorRole: req.memberRole!,
          masjidId,
          action: 'staff_pin_changed',
          entityType: 'user',
          entityId: user.id,
          ipAddress: getClientIp(req),
        });

        res.json({
          ok: true,
          message: 'Your 4-digit PIN has been updated securely.',
          newRecoveryCode: nextRecoveryCode,
        });
      } catch (error) {
        console.error('Change PIN failed:', error);
        res.status(500).json({ error: 'Failed to update PIN.' });
      }
    }
  );

  // =========================================================================
  // 14. SUPER ADMIN EXCLUSIVE ROUTES (Approvals, 2-Member Rule, Audit, Settings)
  // =========================================================================
  router.post('/api/super-admin/requests/:requestId/review', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const requestId = Number(req.params['requestId']);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        res.status(400).json({ error: 'Invalid registration request ID.' });
        return;
      }

      const action = req.body?.action === 'approve' ? 'approved' : 'rejected';
      const reviewNotes = String(req.body?.reviewNotes ?? '').trim().slice(0, 300);

      const rows = await db
        .select()
        .from(memberRegistrationRequests)
        .where(eq(memberRegistrationRequests.id, requestId))
        .limit(1);
      const regReq = rows[0];
      if (!regReq) {
        res.status(404).json({ error: 'Registration request not found.' });
        return;
      }

      const actorLabel = user.email || user.userCode || String(user.id);

      if (action === 'approved') {
        if (!regReq.masjidId) {
          res.status(400).json({ error: 'Request is missing target Masjid.' });
          return;
        }

        // Atomically enforce STRICT 2-member limit before approving!
        const memberResult = await addMasjidMemberAtomic({
          masjidId: regReq.masjidId,
          userId: regReq.applicantUserId,
          mobileNumber: regReq.applicantMobile,
          memberRole: regReq.applicantRole as MasjidMemberRole,
          assignedBy: actorLabel,
          actorUserId: user.id,
          actorRole: 'super_admin',
          ipAddress: getClientIp(req),
        });

        if (!memberResult.ok) {
          res.status(409).json({
            code: memberResult.code,
            error: memberResult.message,
          });
          return;
        }

        // Approve & verify Masjid
        await db
          .update(masjids)
          .set({ approvalStatus: 'approved', isVerified: true, updatedAt: new Date() })
          .where(eq(masjids.id, regReq.masjidId));
      } else if (regReq.requestType === 'new_masjid' && regReq.masjidId) {
        await db
          .update(masjids)
          .set({ approvalStatus: 'rejected', updatedAt: new Date() })
          .where(eq(masjids.id, regReq.masjidId));
      }

      await db
        .update(memberRegistrationRequests)
        .set({
          status: action,
          reviewNotes,
          reviewedBy: actorLabel,
          reviewedAt: new Date(),
        })
        .where(eq(memberRegistrationRequests.id, requestId));

      await recordAuditLog({
        actorUserId: user.id,
        actorIdentifier: actorLabel,
        actorRole: 'super_admin',
        masjidId: regReq.masjidId,
        action: `registration_request_${action}`,
        entityType: 'member_registration_request',
        entityId: requestId,
        details: { requestType: regReq.requestType, applicantRole: regReq.applicantRole, reviewNotes },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        status: action,
        message:
          action === 'approved'
            ? 'Registration approved and authorised member access activated!'
            : 'Registration request rejected.',
      });
    } catch (error) {
      console.error('Review registration request failed:', error);
      res.status(500).json({ error: 'Failed to process registration request.' });
    }
  });

  router.post('/api/super-admin/members/assign', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const { targetUserId, masjidDbId, memberRole } = req.body as {
        targetUserId?: number;
        masjidDbId?: number;
        memberRole?: string;
      };

      const role = String(memberRole ?? 'committee_member') as MasjidMemberRole;
      if (
        !Number.isInteger(targetUserId) ||
        !Number.isInteger(masjidDbId) ||
        !VALID_MEMBER_ROLES.has(role)
      ) {
        res.status(400).json({ error: 'Valid user, Masjid, and role (Committee Member / Imam / Muazzin) required.' });
        return;
      }

      const targetUsers = await db
        .select()
        .from(users)
        .where(eq(users.id, targetUserId!))
        .limit(1);
      if (!targetUsers[0]) {
        res.status(404).json({ error: 'Target user not found.' });
        return;
      }

      const result = await addMasjidMemberAtomic({
        masjidId: masjidDbId!,
        userId: targetUserId!,
        mobileNumber: targetUsers[0].mobileNumber || targetUsers[0].email || '',
        memberRole: role,
        assignedBy: user.email || user.userCode || 'super_admin',
        actorUserId: user.id,
        actorRole: 'super_admin',
        ipAddress: getClientIp(req),
      });

      if (!result.ok) {
        res.status(409).json({ code: result.code, error: result.message });
        return;
      }

      res.json({
        ok: true,
        message: `Authorised ${role.replace('_', ' ')} assigned (${result.slotsUsed}/${MAX_MASJID_MEMBERS} slots used).`,
        member: result.member,
        slotsUsed: result.slotsUsed,
      });
    } catch (error) {
      console.error('Assign member failed:', error);
      res.status(500).json({ error: 'Failed to assign Masjid member.' });
    }
  });

  router.post('/api/super-admin/members/remove', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const memberId = Number(req.body?.memberId);
      const removalReason = String(req.body?.reason ?? 'Removed by Super Admin').trim();
      if (!Number.isInteger(memberId) || memberId <= 0) {
        res.status(400).json({ error: 'Valid member ID is required.' });
        return;
      }

      const result = await removeMasjidMemberAtomic({
        memberId,
        removedBy: user.email || user.userCode || 'super_admin',
        removalReason,
        actorUserId: user.id,
        ipAddress: getClientIp(req),
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.json({
        ok: true,
        message: 'Authorised member removed. A management slot is now open for replacement.',
      });
    } catch (error) {
      console.error('Remove member failed:', error);
      res.status(500).json({ error: 'Failed to remove Masjid member.' });
    }
  });

  router.put('/api/super-admin/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }

      const key = String(req.body?.key ?? '').trim().slice(0, 60);
      const value = String(req.body?.value ?? '').trim().slice(0, 200);
      if (!key) {
        res.status(400).json({ error: 'Setting key is required.' });
        return;
      }

      const saved = await db
        .insert(systemSettings)
        .values({
          key,
          value,
          updatedBy: user.email || user.userCode || 'super_admin',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: { value, updatedBy: user.email || user.userCode || 'super_admin', updatedAt: new Date() },
        })
        .returning();

      res.json({ setting: saved[0] });
    } catch (error) {
      console.error('Update system setting failed:', error);
      res.status(500).json({ error: 'Failed to update system setting.' });
    }
  });

  router.post('/api/super-admin/cleanup-expired', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.dbUser?.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin access required.' });
        return;
      }
      const result = await cleanupExpiredRecords();
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('Manual cleanup failed:', error);
      res.status(500).json({ error: 'Failed to run expired event cleanup.' });
    }
  });

  return router;
}

import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  masjidLocations,
  masjidMembers,
  masjids,
  memberRegistrationRequests,
  prayerTimings,
  userAlarms,
  userIftarSettings,
  userLocationPreferences,
  userSessions,
  users,
} from '../db/schema.ts';
import {
  ACCESS_RESTRICTED_MESSAGE,
  findDuplicateMasjids,
  getUserFullState,
  MAX_MASJID_MEMBERS,
  recordAuditLog,
  recordLoginActivity,
} from '../db/queries.ts';
import {
  formatMasjidCode,
  formatUserCode,
  generateRecoveryCode,
  generateSessionToken,
  getClientIp,
  hashSecret,
  isValidMobile,
  isValidPin,
  normalizeMobile,
  sha256Hex,
  VALID_MEMBER_ROLES,
  verifySecret,
  type MasjidMemberRole,
} from '../lib/security.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { calculateLocationSolarTimes, inferTimezoneForCoords } from '../utils/solarIftar.ts';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isValidCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

async function createSessionForUser(userId: number, ipAddress: string, userAgent: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
  await db.insert(userSessions).values({
    userId,
    tokenHash,
    ipAddress,
    userAgent: userAgent.slice(0, 220),
    expiresAt,
  });
  return token;
}

function serializeSafeUser(user: typeof users.$inferSelect) {
  return {
    id: user.id,
    uid: user.uid,
    userCode: user.userCode || formatUserCode(user.id),
    email: user.email,
    mobileNumber: user.mobileNumber,
    displayName: user.displayName,
    role: user.role,
    language: user.language,
  };
}

export function createAuthAndRegistrationRouter(): Router {
  const router = Router();

  // =========================================================================
  // 1. SIMPLE USER REGISTRATION (Mobile Number + 4-digit PIN)
  // =========================================================================
  router.post('/api/auth/register-user', async (req, res) => {
    try {
      const body = req.body as {
        mobileNumber?: string;
        pin?: string;
        area?: string;
        city?: string;
      };

      const mobile = normalizeMobile(body.mobileNumber ?? '');
      const pin = String(body.pin ?? '').trim();

      if (!isValidMobile(mobile)) {
        res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        return;
      }
      if (!isValidPin(pin)) {
        res.status(400).json({ error: 'Please enter a 4-digit numeric PIN.' });
        return;
      }

      // Prevent duplicate mobile accounts
      const existing = await db
        .select()
        .from(users)
        .where(eq(users.mobileNumber, mobile))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({
          error: 'An account with this mobile number already exists. Please sign in instead.',
        });
        return;
      }

      const recoveryCode = generateRecoveryCode();
      const pinHash = hashSecret(pin);
      const recoveryCodeHash = hashSecret(recoveryCode);
      const ipAddress = getClientIp(req);
      const userAgent = String(req.headers['user-agent'] ?? '');

      const inserted = await db
        .insert(users)
        .values({
          uid: `mob_${mobile}_${Date.now()}`,
          email: '',
          mobileNumber: mobile,
          pinHash,
          recoveryCodeHash,
          displayName: `User ${mobile.slice(-4)}`,
          role: 'user',
          lastArea: String(body.area ?? '').slice(0, 80),
          lastCity: String(body.city ?? '').slice(0, 80),
        })
        .returning();

      const userRow = inserted[0];
      const userCode = formatUserCode(userRow.id);
      const updatedRows = await db
        .update(users)
        .set({ userCode })
        .where(eq(users.id, userRow.id))
        .returning();
      const finalUser = updatedRows[0] ?? { ...userRow, userCode };

      await db.insert(userLocationPreferences).values({ userId: finalUser.id }).onConflictDoNothing();
      await db.insert(userIftarSettings).values({ userId: finalUser.id }).onConflictDoNothing();

      const sessionToken = await createSessionForUser(finalUser.id, ipAddress, userAgent);

      await recordLoginActivity({
        userId: finalUser.id,
        identifier: mobile,
        action: 'register',
        ipAddress,
        userAgent,
        area: body.area,
        city: body.city,
      });

      await recordAuditLog({
        actorUserId: finalUser.id,
        actorIdentifier: userCode,
        actorRole: 'user',
        action: 'user_registered',
        entityType: 'user',
        entityId: finalUser.id,
        details: { userCode },
        ipAddress,
      });

      const fullState = await getUserFullState(finalUser.id);
      res.status(201).json({
        sessionToken,
        recoveryCode, // Shown ONCE to user so they can save it for PIN recovery
        user: {
          ...serializeSafeUser(finalUser),
          memberships: fullState.memberships,
        },
        ...fullState,
      });
    } catch (error) {
      console.error('Register user failed:', error);
      res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  });

  // =========================================================================
  // 2. MOBILE + 4-DIGIT PIN LOGIN
  // =========================================================================
  router.post('/api/auth/login', async (req, res) => {
    try {
      const body = req.body as {
        mobileNumber?: string;
        pin?: string;
        area?: string;
        city?: string;
      };

      const mobile = normalizeMobile(body.mobileNumber ?? '');
      const pin = String(body.pin ?? '').trim();
      const ipAddress = getClientIp(req);
      const userAgent = String(req.headers['user-agent'] ?? '');

      if (!isValidMobile(mobile) || !isValidPin(pin)) {
        res.status(400).json({ error: 'Enter your registered mobile number and 4-digit PIN.' });
        return;
      }

      const found = await db
        .select()
        .from(users)
        .where(eq(users.mobileNumber, mobile))
        .limit(1);
      const userRow = found[0];

      if (!userRow || !verifySecret(pin, userRow.pinHash)) {
        await recordLoginActivity({
          userId: userRow?.id ?? null,
          identifier: mobile,
          action: 'login_failed',
          ipAddress,
          userAgent,
        });
        res.status(401).json({ error: 'Invalid mobile number or 4-digit PIN.' });
        return;
      }

      const sessionToken = await createSessionForUser(userRow.id, ipAddress, userAgent);

      await recordLoginActivity({
        userId: userRow.id,
        identifier: mobile,
        action: 'login',
        ipAddress,
        userAgent,
        area: body.area,
        city: body.city,
      });

      const fullState = await getUserFullState(userRow.id);
      res.json({
        sessionToken,
        user: {
          ...serializeSafeUser(userRow),
          memberships: fullState.memberships,
        },
        ...fullState,
      });
    } catch (error) {
      console.error('Login failed:', error);
      res.status(500).json({ error: 'Login failed. Please try again.' });
    }
  });

  // =========================================================================
  // 3. SECURE PIN RECOVERY (Mobile Number + 6-digit Recovery Code)
  // =========================================================================
  router.post('/api/auth/recover-pin', async (req, res) => {
    try {
      const body = req.body as {
        mobileNumber?: string;
        recoveryCode?: string;
        newPin?: string;
      };

      const mobile = normalizeMobile(body.mobileNumber ?? '');
      const recoveryCode = String(body.recoveryCode ?? '').trim();
      const newPin = String(body.newPin ?? '').trim();
      const ipAddress = getClientIp(req);
      const userAgent = String(req.headers['user-agent'] ?? '');

      if (!isValidMobile(mobile) || !/^\d{6}$/.test(recoveryCode) || !isValidPin(newPin)) {
        res.status(400).json({
          error: 'Enter your mobile number, 6-digit recovery code, and a new 4-digit PIN.',
        });
        return;
      }

      const found = await db
        .select()
        .from(users)
        .where(eq(users.mobileNumber, mobile))
        .limit(1);
      const userRow = found[0];

      if (!userRow || !verifySecret(recoveryCode, userRow.recoveryCodeHash)) {
        res.status(401).json({ error: 'Invalid mobile number or recovery code.' });
        return;
      }

      const nextRecoveryCode = generateRecoveryCode();
      await db
        .update(users)
        .set({
          pinHash: hashSecret(newPin),
          recoveryCodeHash: hashSecret(nextRecoveryCode),
        })
        .where(eq(users.id, userRow.id));

      // Revoke previous sessions for safety
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.userId, userRow.id));

      const sessionToken = await createSessionForUser(userRow.id, ipAddress, userAgent);

      await recordLoginActivity({
        userId: userRow.id,
        identifier: mobile,
        action: 'pin_recovery',
        ipAddress,
        userAgent,
      });

      const fullState = await getUserFullState(userRow.id);
      res.json({
        message: 'Your 4-digit PIN has been reset securely.',
        sessionToken,
        newRecoveryCode: nextRecoveryCode,
        user: {
          ...serializeSafeUser(userRow),
          memberships: fullState.memberships,
        },
        ...fullState,
      });
    } catch (error) {
      console.error('PIN recovery failed:', error);
      res.status(500).json({ error: 'PIN recovery failed. Please try again.' });
    }
  });

  // =========================================================================
  // 4. LOGOUT
  // =========================================================================
  router.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (req.sessionTokenHash) {
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(eq(userSessions.tokenHash, req.sessionTokenHash));
      }
      await recordLoginActivity({
        userId: user.id,
        identifier: user.mobileNumber || user.email || user.userCode || String(user.id),
        action: 'logout',
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] ?? ''),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Logout failed:', error);
      res.status(500).json({ error: 'Logout failed.' });
    }
  });

  // =========================================================================
  // 5. LOCATION UPDATE & GPS-ACCURATE IFTAR CALCULATION
  // =========================================================================
  router.post('/api/me/location', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        lat?: number;
        lng?: number;
        area?: string;
        city?: string;
        timezone?: string;
      };
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!isValidCoord(lat, lng)) {
        res.status(400).json({ error: 'Valid GPS coordinates are required.' });
        return;
      }

      const tz = inferTimezoneForCoords(lat, lng, body.timezone);
      const solar = calculateLocationSolarTimes(lat, lng, new Date(), tz);

      if (req.dbUser) {
        await db
          .update(users)
          .set({
            lastLat: lat,
            lastLng: lng,
            lastArea: String(body.area ?? '').slice(0, 80),
            lastCity: String(body.city ?? '').slice(0, 80),
            lastTimezone: tz,
          })
          .where(eq(users.id, req.dbUser.id));
      }

      res.json({
        timezone: tz,
        solar,
      });
    } catch (error) {
      console.error('Location update failed:', error);
      res.status(500).json({ error: 'Failed to calculate location prayer/Iftar data.' });
    }
  });

  router.get('/api/iftar', (req, res) => {
    const lat = Number(req.query['lat']);
    const lng = Number(req.query['lng']);
    const tzParam = typeof req.query['timezone'] === 'string' ? req.query['timezone'] : undefined;

    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Valid lat and lng parameters are required.' });
      return;
    }

    const solar = calculateLocationSolarTimes(lat, lng, new Date(), tzParam);
    res.json({ solar });
  });

  // =========================================================================
  // 6. USER IFTAR SETTINGS & PERSONAL PRAYER ALARMS
  // =========================================================================
  router.put('/api/me/iftar-settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const body = req.body as Record<string, unknown>;
      const customMin = Number(body['customReminderMin'] ?? 0);

      const updateValues = {
        enabled: body['enabled'] !== false,
        alarmAtIftar: body['alarmAtIftar'] !== false,
        remind5Min: body['remind5Min'] !== false,
        remind10Min: Boolean(body['remind10Min']),
        customReminderMin: Number.isFinite(customMin) ? Math.min(Math.max(Math.round(customMin), 0), 60) : 0,
        sound: String(body['sound'] ?? 'adhan_soft').slice(0, 40),
        updatedAt: new Date(),
      };

      const saved = await db
        .insert(userIftarSettings)
        .values({ userId: user.id, ...updateValues })
        .onConflictDoUpdate({
          target: userIftarSettings.userId,
          set: updateValues,
        })
        .returning();

      res.json({ iftarSettings: saved[0] });
    } catch (error) {
      console.error('Save iftar settings failed:', error);
      res.status(500).json({ error: 'Failed to save Iftar alarm settings.' });
    }
  });

  router.get('/api/me/alarms', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alarms = await db
        .select()
        .from(userAlarms)
        .where(eq(userAlarms.userId, req.dbUser!.id))
        .orderBy(desc(userAlarms.createdAt));
      res.json({ alarms });
    } catch (error) {
      console.error('Load alarms failed:', error);
      res.status(500).json({ error: 'Failed to load personal alarms.' });
    }
  });

  router.post('/api/me/alarms', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const body = req.body as Record<string, unknown>;
      const label = String(body['label'] ?? '').trim().slice(0, 80);
      const alarmType = String(body['alarmType'] ?? 'jamaat');
      const prayerName = String(body['prayerName'] ?? 'Fajr');
      const alarmTime = String(body['alarmTime'] ?? '05:00');
      const offsetMinutes = Number(body['offsetMinutes'] ?? 10);
      const snoozeMinutes = Number(body['snoozeMinutes'] ?? 5);
      const preferredMasjidId = body['preferredMasjidId'] ? Number(body['preferredMasjidId']) : null;

      if (!label) {
        res.status(400).json({ error: 'Alarm label is required.' });
        return;
      }
      if (!['azaan', 'jamaat', 'fajr_wakeup', 'iftar', 'custom'].includes(alarmType)) {
        res.status(400).json({ error: 'Invalid alarm type.' });
        return;
      }
      if (!TIME_RE.test(alarmTime)) {
        res.status(400).json({ error: 'Valid HH:MM alarm time is required.' });
        return;
      }

      const repeatDays = Array.isArray(body['repeatDays'])
        ? (body['repeatDays'] as unknown[]).map((d) => String(d).slice(0, 12)).slice(0, 7)
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

      const inserted = await db
        .insert(userAlarms)
        .values({
          userId: user.id,
          label,
          alarmType,
          prayerName: ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha'].includes(prayerName)
            ? prayerName
            : 'Fajr',
          preferredMasjidId:
            preferredMasjidId && Number.isInteger(preferredMasjidId) && preferredMasjidId > 0
              ? preferredMasjidId
              : null,
          alarmTime,
          offsetMinutes: Number.isFinite(offsetMinutes) ? Math.min(Math.max(Math.round(offsetMinutes), 0), 60) : 10,
          repeatDays,
          sound: String(body['sound'] ?? 'adhan_soft').slice(0, 40),
          snoozeMinutes: Number.isFinite(snoozeMinutes) ? Math.min(Math.max(Math.round(snoozeMinutes), 1), 30) : 5,
          isEnabled: body['isEnabled'] !== false,
        })
        .returning();

      res.status(201).json({ alarm: inserted[0] });
    } catch (error) {
      console.error('Create alarm failed:', error);
      res.status(500).json({ error: 'Failed to create personal alarm.' });
    }
  });

  router.put('/api/me/alarms/:alarmId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alarmId = Number(req.params['alarmId']);
      if (!Number.isInteger(alarmId) || alarmId <= 0) {
        res.status(400).json({ error: 'Invalid alarm ID.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body['isEnabled'] === 'boolean') patch['isEnabled'] = body['isEnabled'];
      if (typeof body['label'] === 'string' && body['label'].trim()) patch['label'] = body['label'].trim().slice(0, 80);
      if (typeof body['alarmTime'] === 'string' && TIME_RE.test(body['alarmTime'])) patch['alarmTime'] = body['alarmTime'];
      if (typeof body['sound'] === 'string') patch['sound'] = body['sound'].slice(0, 40);
      if (Number.isFinite(Number(body['offsetMinutes']))) {
        patch['offsetMinutes'] = Math.min(Math.max(Math.round(Number(body['offsetMinutes'])), 0), 60);
      }
      if (Number.isFinite(Number(body['snoozeMinutes']))) {
        patch['snoozeMinutes'] = Math.min(Math.max(Math.round(Number(body['snoozeMinutes'])), 1), 30);
      }

      const updated = await db
        .update(userAlarms)
        .set(patch)
        .where(and(eq(userAlarms.id, alarmId), eq(userAlarms.userId, req.dbUser!.id)))
        .returning();

      if (!updated[0]) {
        res.status(404).json({ error: 'Alarm not found.' });
        return;
      }
      res.json({ alarm: updated[0] });
    } catch (error) {
      console.error('Update alarm failed:', error);
      res.status(500).json({ error: 'Failed to update alarm.' });
    }
  });

  router.delete('/api/me/alarms/:alarmId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alarmId = Number(req.params['alarmId']);
      if (!Number.isInteger(alarmId) || alarmId <= 0) {
        res.status(400).json({ error: 'Invalid alarm ID.' });
        return;
      }
      await db
        .delete(userAlarms)
        .where(and(eq(userAlarms.id, alarmId), eq(userAlarms.userId, req.dbUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete alarm failed:', error);
      res.status(500).json({ error: 'Failed to delete alarm.' });
    }
  });

  // =========================================================================
  // 7. DUPLICATE MASJID CHECK & MASJID REGISTRATION (With 2-Member Rule!)
  // =========================================================================
  router.post('/api/masjids/check-duplicate', async (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        area?: string;
        address?: string;
        lat?: number;
        lng?: number;
      };
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!body.name?.trim() || !isValidCoord(lat, lng)) {
        res.status(400).json({ error: 'Masjid name and valid GPS coordinates are required.' });
        return;
      }

      const matches = await findDuplicateMasjids({
        name: body.name.trim(),
        area: String(body.area ?? '').trim(),
        address: String(body.address ?? '').trim(),
        lat,
        lng,
      });

      res.json({
        duplicatesFound: matches.length > 0,
        matches,
        restrictionMessage: ACCESS_RESTRICTED_MESSAGE,
      });
    } catch (error) {
      console.error('Duplicate check failed:', error);
      res.status(500).json({ error: 'Failed to check for duplicate Masjids.' });
    }
  });

  router.post('/api/masjids/register', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        requestType?: 'new_masjid' | 'join_existing';
        existingMasjidId?: number;
        applicantRole?: string;
        applicantMobile?: string;
        pin?: string;
        masjidName?: string;
        area?: string;
        address?: string;
        city?: string;
        district?: string;
        state?: string;
        pincode?: string;
        country?: string;
        contactPhone?: string;
        lat?: number;
        lng?: number;
      };

      const role = String(body.applicantRole ?? '') as MasjidMemberRole;
      if (!VALID_MEMBER_ROLES.has(role)) {
        res.status(400).json({ error: 'Please select your role: Committee Member, Imam, or Muazzin.' });
        return;
      }

      const mobile = normalizeMobile(body.applicantMobile || req.dbUser?.mobileNumber || '');
      if (!isValidMobile(mobile)) {
        res.status(400).json({ error: 'Please enter a valid 10-digit applicant mobile number.' });
        return;
      }

      const ipAddress = getClientIp(req);
      const userAgent = String(req.headers['user-agent'] ?? '');

      // Resolve or create the applicant's user account
      let applicantUser = req.dbUser;
      let newSessionToken: string | undefined;
      let recoveryCode: string | undefined;

      if (!applicantUser) {
        const pin = String(body.pin ?? '').trim();
        if (!isValidPin(pin)) {
          res.status(400).json({ error: 'Please enter a 4-digit PIN for your account.' });
          return;
        }
        const existingUserRows = await db
          .select()
          .from(users)
          .where(eq(users.mobileNumber, mobile))
          .limit(1);

        if (existingUserRows[0]) {
          if (!verifySecret(pin, existingUserRows[0].pinHash)) {
            res.status(401).json({
              error: 'This mobile number is already registered. Enter your correct 4-digit PIN to continue.',
            });
            return;
          }
          applicantUser = existingUserRows[0];
        } else {
          recoveryCode = generateRecoveryCode();
          const created = await db
            .insert(users)
            .values({
              uid: `mob_${mobile}_${Date.now()}`,
              email: '',
              mobileNumber: mobile,
              pinHash: hashSecret(pin),
              recoveryCodeHash: hashSecret(recoveryCode),
              displayName: `${role.replace('_', ' ')} (${mobile.slice(-4)})`,
              role: 'user', // Stays 'user' until Super Admin approves!
            })
            .returning();
          const u = created[0];
          const uCode = formatUserCode(u.id);
          const patched = await db
            .update(users)
            .set({ userCode: uCode })
            .where(eq(users.id, u.id))
            .returning();
          applicantUser = patched[0] ?? { ...u, userCode: uCode };
          await db.insert(userLocationPreferences).values({ userId: applicantUser.id }).onConflictDoNothing();
          await db.insert(userIftarSettings).values({ userId: applicantUser.id }).onConflictDoNothing();
        }
        newSessionToken = await createSessionForUser(applicantUser.id, ipAddress, userAgent);
      }

      const requestType = body.requestType === 'join_existing' ? 'join_existing' : 'new_masjid';

      // Case A: Requesting management access to an EXISTING Masjid
      if (requestType === 'join_existing') {
        const targetId = Number(body.existingMasjidId);
        if (!Number.isInteger(targetId) || targetId <= 0) {
          res.status(400).json({ error: 'Please select an existing Masjid.' });
          return;
        }

        const targetMasjidRows = await db
          .select()
          .from(masjids)
          .where(eq(masjids.id, targetId))
          .limit(1);
        const targetMasjid = targetMasjidRows[0];
        if (!targetMasjid) {
          res.status(404).json({ error: 'Selected Masjid not found.' });
          return;
        }

        // STRICT TWO-MEMBER CHECK BEFORE EVEN ACCEPTING A 3RD REQUEST!
        const activeMembers = await db
          .select()
          .from(masjidMembers)
          .where(and(eq(masjidMembers.masjidId, targetId), eq(masjidMembers.status, 'active')));

        if (activeMembers.some((m) => m.userId === applicantUser!.id)) {
          res.status(409).json({
            error: 'You are already an authorised member of this Masjid.',
          });
          return;
        }

        if (activeMembers.length >= MAX_MASJID_MEMBERS) {
          await recordAuditLog({
            actorUserId: applicantUser.id,
            actorIdentifier: applicantUser.userCode || mobile,
            actorRole: applicantUser.role,
            masjidId: targetId,
            action: 'third_member_registration_blocked',
            entityType: 'masjid_member',
            entityId: targetId,
            details: { attemptedRole: role, activeSlots: activeMembers.length },
            ipAddress,
          });

          res.status(409).json({
            code: 'ACCESS_RESTRICTED_MAX_MEMBERS',
            slotsUsed: activeMembers.length,
            slotsMax: MAX_MASJID_MEMBERS,
            error: ACCESS_RESTRICTED_MESSAGE,
          });
          return;
        }

        const locRows = await db
          .select()
          .from(masjidLocations)
          .where(eq(masjidLocations.masjidId, targetId))
          .limit(1);

        const reqRow = await db
          .insert(memberRegistrationRequests)
          .values({
            requestType: 'join_existing',
            masjidId: targetId,
            applicantUserId: applicantUser.id,
            applicantMobile: mobile,
            applicantRole: role,
            masjidName: targetMasjid.name,
            area: targetMasjid.area,
            address: targetMasjid.address,
            city: targetMasjid.city,
            district: targetMasjid.district,
            state: targetMasjid.state,
            pincode: targetMasjid.pincode,
            country: targetMasjid.country,
            contactPhone: targetMasjid.contactPhone,
            lat: locRows[0]?.lat ?? 17.3688,
            lng: locRows[0]?.lng ?? 78.5268,
            status: 'pending',
          })
          .returning();

        await recordAuditLog({
          actorUserId: applicantUser.id,
          actorIdentifier: applicantUser.userCode || mobile,
          actorRole: applicantUser.role,
          masjidId: targetId,
          action: 'masjid_member_access_requested',
          entityType: 'member_registration_request',
          entityId: reqRow[0].id,
          details: { role, slotsUsed: activeMembers.length },
          ipAddress,
        });

        const fullState = await getUserFullState(applicantUser.id);
        res.status(201).json({
          message:
            'Your Masjid management access request has been submitted for Super Admin verification and approval.',
          request: reqRow[0],
          sessionToken: newSessionToken,
          recoveryCode,
          user: { ...serializeSafeUser(applicantUser), memberships: fullState.memberships },
        });
        return;
      }

      // Case B: Registering a NEW Masjid
      const masjidName = String(body.masjidName ?? '').trim().slice(0, 140);
      const area = String(body.area ?? '').trim().slice(0, 100);
      const address = String(body.address ?? '').trim().slice(0, 300);
      const city = String(body.city ?? '').trim().slice(0, 80);
      const district = String(body.district ?? '').trim().slice(0, 80);
      const state = String(body.state ?? '').trim().slice(0, 80);
      const pincode = String(body.pincode ?? '').trim().slice(0, 12);
      const country = String(body.country ?? 'India').trim().slice(0, 60);
      const contactPhone = String(body.contactPhone ?? '').trim().slice(0, 30);
      const lat = Number(body.lat);
      const lng = Number(body.lng);

      if (!masjidName || !area || !address || !city || !isValidCoord(lat, lng)) {
        res.status(400).json({
          error: 'Masjid Name, Area, Full Address, City, and GPS Coordinates are required.',
        });
        return;
      }

      // Composite duplicate detection (Name + GPS + Area + Address)
      const duplicates = await findDuplicateMasjids({ name: masjidName, area, address, lat, lng });
      if (duplicates.length > 0) {
        const top = duplicates[0];
        if (top.slotsUsed >= MAX_MASJID_MEMBERS) {
          res.status(409).json({
            code: 'ACCESS_RESTRICTED_MAX_MEMBERS',
            duplicateMasjid: top,
            error: ACCESS_RESTRICTED_MESSAGE,
          });
          return;
        }
        res.status(409).json({
          code: 'DUPLICATE_MASJID_FOUND',
          duplicateMasjid: top,
          matches: duplicates,
          error: `${top.name} – ${top.area}, ${top.city} is already registered at this location (${top.slotsUsed}/${top.slotsMax} authorised members). Request access to this Masjid instead of creating a duplicate.`,
        });
        return;
      }

      // Create pending Masjid + location + 5 empty (unverified) timing slots + registration request
      const slug = `${masjidName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42)}-${Date.now()}`;
      const createdMasjid = await db
        .insert(masjids)
        .values({
          slug,
          name: masjidName,
          area,
          city,
          district: district || city,
          state: state || 'Telangana',
          pincode,
          country: country || 'India',
          address,
          contactPhone,
          isVerified: false,
          approvalStatus: 'pending',
          timezone: inferTimezoneForCoords(lat, lng),
          facilities: ['Wudu Area'],
        })
        .returning();

      const mRow = createdMasjid[0];
      await db
        .update(masjids)
        .set({ masjidCode: formatMasjidCode(mRow.id) })
        .where(eq(masjids.id, mRow.id));

      await db.insert(masjidLocations).values({
        masjidId: mRow.id,
        lat,
        lng,
        roadName: area,
      });

      for (const pName of ['Fajr', 'Zohar', 'Asr', 'Maghrib', 'Isha']) {
        await db.insert(prayerTimings).values({
          masjidId: mRow.id,
          prayerName: pName,
          azaanTime: null,
          jamaatTime: null,
          isVerified: false,
          updatedBy: 'pending-registration',
        });
      }

      const reqRow = await db
        .insert(memberRegistrationRequests)
        .values({
          requestType: 'new_masjid',
          masjidId: mRow.id,
          applicantUserId: applicantUser.id,
          applicantMobile: mobile,
          applicantRole: role,
          masjidName,
          area,
          address,
          city,
          district: district || city,
          state: state || 'Telangana',
          pincode,
          country: country || 'India',
          contactPhone,
          lat,
          lng,
          status: 'pending',
        })
        .returning();

      await recordAuditLog({
        actorUserId: applicantUser.id,
        actorIdentifier: applicantUser.userCode || mobile,
        actorRole: applicantUser.role,
        masjidId: mRow.id,
        action: 'new_masjid_registration_submitted',
        entityType: 'member_registration_request',
        entityId: reqRow[0].id,
        details: { masjidName, area, city, role },
        ipAddress,
      });

      const fullState = await getUserFullState(applicantUser.id);
      res.status(201).json({
        message:
          'Masjid registration submitted! Your Masjid and management access will activate once verified and approved by the Super Admin.',
        request: reqRow[0],
        masjidId: mRow.id,
        sessionToken: newSessionToken,
        recoveryCode,
        user: { ...serializeSafeUser(applicantUser), memberships: fullState.memberships },
      });
    } catch (error) {
      console.error('Masjid registration failed:', error);
      res.status(500).json({ error: 'Failed to submit Masjid registration.' });
    }
  });

  return router;
}

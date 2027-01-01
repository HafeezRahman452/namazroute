import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. USERS & SESSIONS (Supports Mobile+4-Digit PIN AND Firebase Auth)
// ============================================================================

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  userCode: text('user_code'), // e.g., USR000001
  email: text('email').notNull().default(''),
  mobileNumber: text('mobile_number'), // Normalized 10-15 digits (uniqueness enforced atomically on server)
  pinHash: text('pin_hash'), // scrypt salt:hash (never plain text)
  recoveryCodeHash: text('recovery_code_hash'), // scrypt salt:hash for PIN recovery
  displayName: text('display_name').notNull().default('Traveler'),
  role: text('role').notNull().default('user'), // 'user' | 'committee_member' | 'imam' | 'muazzin' | 'masjid_admin' | 'super_admin'
  language: text('language').notNull().default('en'), // 'en' | 'ur' | 'hi' | 'ar'
  lastLat: doublePrecision('last_lat'),
  lastLng: doublePrecision('last_lng'),
  lastArea: text('last_area').notNull().default(''),
  lastCity: text('last_city').notNull().default(''),
  lastTimezone: text('last_timezone').notNull().default('Asia/Kolkata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  ipAddress: text('ip_address').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 2. MASJIDS, LOCATIONS, MEMBERS (STRICT 2-MEMBER RULE) & REGISTRATION REQUESTS
// ============================================================================

export const masjids = pgTable('masjids', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  masjidCode: text('masjid_code'), // e.g., MSJ000001
  name: text('name').notNull(),
  area: text('area').notNull(),
  city: text('city').notNull().default('Hyderabad'),
  district: text('district').notNull().default('Hyderabad'),
  state: text('state').notNull().default('Telangana'),
  pincode: text('pincode').notNull().default('500060'),
  country: text('country').notNull().default('India'),
  address: text('address').notNull(),
  landmark: text('landmark').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  isHighwayMasjid: boolean('is_highway_masjid').notNull().default(false),
  isVerified: boolean('is_verified').notNull().default(false),
  approvalStatus: text('approval_status').notNull().default('approved'), // 'approved' | 'pending' | 'rejected'
  facilities: jsonb('facilities').$type<string[]>().notNull().default([]),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  jumuahKhutbah: text('jumuah_khutbah').notNull().default('13:00'),
  jumuahJamaat: text('jumuah_jamaat').notNull().default('13:30'),
  ramadanSehri: text('ramadan_sehri').notNull().default(''),
  ramadanIftar: text('ramadan_iftar').notNull().default(''),
  ramadanNotes: text('ramadan_notes').notNull().default(''),
  timingsUpdatedAt: timestamp('timings_updated_at'),
  timingsUpdatedBy: text('timings_updated_by').notNull().default(''),
  timingsUpdatedByRole: text('timings_updated_by_role').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const masjidLocations = pgTable('masjid_locations', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  roadName: text('road_name').notNull().default(''),
});

// Legacy table kept intact for backward compatibility
export const masjidAdmins = pgTable(
  'masjid_admins',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    masjidId: integer('masjid_id')
      .references(() => masjids.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('masjid_admins_user_masjid_idx').on(table.userId, table.masjidId)]
);

// Authorised Masjid Management Members (Strict max 2 active per masjid enforced atomically in DB transactions)
export const masjidMembers = pgTable('masjid_members', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mobileNumber: text('mobile_number').notNull().default(''),
  memberRole: text('member_role').notNull(), // 'committee_member' | 'imam' | 'muazzin'
  status: text('status').notNull().default('active'), // 'active' | 'removed'
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  assignedBy: text('assigned_by').notNull().default('super_admin'),
  removedBy: text('removed_by'),
  removalReason: text('removal_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  removedAt: timestamp('removed_at'),
});

export const memberRegistrationRequests = pgTable('member_registration_requests', {
  id: serial('id').primaryKey(),
  requestType: text('request_type').notNull().default('new_masjid'), // 'new_masjid' | 'join_existing'
  masjidId: integer('masjid_id').references(() => masjids.id, { onDelete: 'set null' }),
  applicantUserId: integer('applicant_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  applicantMobile: text('applicant_mobile').notNull(),
  applicantRole: text('applicant_role').notNull(), // 'committee_member' | 'imam' | 'muazzin'
  masjidName: text('masjid_name').notNull(),
  area: text('area').notNull(),
  address: text('address').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull().default(''),
  state: text('state').notNull().default(''),
  pincode: text('pincode').notNull().default(''),
  country: text('country').notNull().default('India'),
  contactPhone: text('contact_phone').notNull().default(''),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  reviewNotes: text('review_notes').notNull().default(''),
  reviewedBy: text('reviewed_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

// ============================================================================
// 3. PRAYER TIMINGS, SCHEDULES & AUDIT HISTORY
// ============================================================================

export const prayerTimings = pgTable(
  'prayer_timings',
  {
    id: serial('id').primaryKey(),
    masjidId: integer('masjid_id')
      .references(() => masjids.id, { onDelete: 'cascade' })
      .notNull(),
    prayerName: text('prayer_name').notNull(), // 'Fajr' | 'Zohar' | 'Asr' | 'Maghrib' | 'Isha'
    azaanTime: text('azaan_time'), // 24h "HH:MM"
    jamaatTime: text('jamaat_time'), // 24h "HH:MM"
    isVerified: boolean('is_verified').notNull().default(false),
    updatedBy: text('updated_by').notNull().default('system'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('prayer_timings_masjid_prayer_idx').on(table.masjidId, table.prayerName)]
);

export const prayerSchedules = pgTable('prayer_schedules', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  scheduleType: text('schedule_type').notNull().default('daily'), // 'daily' | 'weekly' | 'temporary' | 'date_override' | 'ramadan'
  effectiveDate: text('effective_date').notNull().default(''),
  dayOfWeek: text('day_of_week').notNull().default(''),
  prayerName: text('prayer_name').notNull(),
  azaanTime: text('azaan_time').notNull(),
  jamaatTime: text('jamaat_time').notNull(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const prayerTimingHistory = pgTable('prayer_timing_history', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  prayerName: text('prayer_name').notNull(),
  oldAzaan: text('old_azaan').notNull().default(''),
  oldJamaat: text('old_jamaat').notNull().default(''),
  newAzaan: text('new_azaan').notNull().default(''),
  newJamaat: text('new_jamaat').notNull().default(''),
  changedByEmail: text('changed_by_email').notNull(),
  changedByRole: text('changed_by_role').notNull().default('admin'),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

// ============================================================================
// 4. TARAWEEH, EID PRAYER, EVENTS (AUTO-EXPIRE), MADARSA, JUMU'AH, JANAZA, NOTICES
// ============================================================================

export const taraweehSchedules = pgTable('taraweeh_schedules', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  startDate: text('start_date').notNull().default(''),
  taraweehTime: text('taraweeh_time').notNull().default('20:30'),
  jamaatTime: text('jamaat_time').notNull().default('20:15'),
  imamName: text('imam_name').notNull().default(''),
  totalParas: integer('total_paras').notNull().default(30),
  todayPara: integer('today_para').notNull().default(1),
  completedParas: integer('completed_paras').notNull().default(0),
  remainingParas: integer('remaining_paras').notNull().default(30),
  expectedCompletionDate: text('expected_completion_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  updatedBy: text('updated_by').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taraweehDailyProgress = pgTable('taraweeh_daily_progress', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  progressDate: text('progress_date').notNull(), // YYYY-MM-DD
  paraNumber: integer('para_number').notNull(),
  completedParas: integer('completed_paras').notNull(),
  remainingParas: integer('remaining_paras').notNull(),
  notes: text('notes').notNull().default(''),
  updatedBy: text('updated_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const eidPrayerVenues = pgTable('eid_prayer_venues', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  eidType: text('eid_type').notNull().default('Eid-ul-Fitr'), // 'Eid-ul-Fitr' | 'Eid-ul-Adha'
  venueType: text('venue_type').notNull().default('Masjid'), // 'Masjid' | 'Eidgah' | 'Open Ground' | 'Other'
  venueName: text('venue_name').notNull(),
  venueAddress: text('venue_address').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  eidDate: text('eid_date').notNull(), // YYYY-MM-DD
  prayerTime: text('prayer_time').notNull(), // HH:MM
  contactNumber: text('contact_number').notNull().default(''),
  instructions: text('instructions').notNull().default(''),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Text-only events (no image uploads). Automatically deleted by backend cron after eventDate in Masjid timezone.
export const masjidEvents = pgTable('masjid_events', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  eventDate: text('event_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:MM
  endTime: text('end_time').notNull().default(''), // HH:MM
  description: text('description').notNull(),
  additionalInfo: text('additional_info').notNull().default(''),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const madarsaSchedules = pgTable('madarsa_schedules', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  madarsaName: text('madarsa_name').notNull().default('Daily Madarsa'),
  startTime: text('start_time').notNull().default('17:00'),
  endTime: text('end_time').notNull().default('18:30'),
  operatingDays: jsonb('operating_days').$type<string[]>().notNull().default([]),
  subjects: jsonb('subjects').$type<string[]>().notNull().default([]),
  teacherName: text('teacher_name').notNull().default(''),
  contactNumber: text('contact_number').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  updatedBy: text('updated_by').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jumuahTimings = pgTable('jumuah_timings', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  khutbahTime: text('khutbah_time').notNull().default('13:00'),
  firstJamaat: text('first_jamaat').notNull().default('13:30'),
  secondJamaat: text('second_jamaat').notNull().default(''),
  additionalJamaat: text('additional_jamaat').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  updatedBy: text('updated_by').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Automatically expires after janazaDate in Masjid timezone
export const janazaAnnouncements = pgTable('janaza_announcements', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  janazaDate: text('janaza_date').notNull(), // YYYY-MM-DD
  janazaTime: text('janaza_time').notNull(), // HH:MM
  location: text('location').notNull(),
  details: text('details').notNull(),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Text-only notices (no image uploads)
export const masjidNotices = pgTable('masjid_notices', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('Community Announcement'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  expiryDate: text('expiry_date').notNull().default(''), // YYYY-MM-DD optional
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 5. USER FAVOURITES, PREFERENCES, IFTAR SETTINGS, PERSONAL ALARMS, REPORTS
// ============================================================================

export const userFavourites = pgTable(
  'user_favourites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    masjidId: integer('masjid_id')
      .references(() => masjids.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_favourites_user_masjid_idx').on(table.userId, table.masjidId)]
);

export const userLocationPreferences = pgTable('user_location_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  defaultCity: text('default_city').notNull().default('Hyderabad'),
  defaultArea: text('default_area').notNull().default('Dilsukhnagar'),
  defaultRadiusKm: doublePrecision('default_radius_km').notNull().default(2.0),
  passedHideThresholdKm: doublePrecision('passed_hide_threshold_km').notNull().default(1.0),
  defaultMode: text('default_mode').notNull().default('city'),
  notifyDistanceKm: doublePrecision('notify_distance_km').notNull().default(1.0),
  notifyCityMode: boolean('notify_city_mode').notNull().default(true),
  notifyHighwayMode: boolean('notify_highway_mode').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userIftarSettings = pgTable('user_iftar_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  enabled: boolean('enabled').notNull().default(true),
  alarmAtIftar: boolean('alarm_at_iftar').notNull().default(true),
  remind5Min: boolean('remind_5_min').notNull().default(true),
  remind10Min: boolean('remind_10_min').notNull().default(false),
  customReminderMin: integer('custom_reminder_min').notNull().default(0),
  sound: text('sound').notNull().default('adhan_soft'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userAlarms = pgTable('user_alarms', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  alarmType: text('alarm_type').notNull().default('jamaat'), // 'azaan' | 'jamaat' | 'fajr_wakeup' | 'iftar' | 'custom'
  prayerName: text('prayer_name').notNull().default('Fajr'),
  preferredMasjidId: integer('preferred_masjid_id').references(() => masjids.id, {
    onDelete: 'set null',
  }),
  alarmTime: text('alarm_time').notNull().default('05:00'),
  offsetMinutes: integer('offset_minutes').notNull().default(10), // 0, 5, 10, 15, or custom
  repeatDays: jsonb('repeat_days').$type<string[]>().notNull().default([]),
  sound: text('sound').notNull().default('adhan_soft'),
  snoozeMinutes: integer('snooze_minutes').notNull().default(5),
  isEnabled: boolean('is_enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  masjidId: integer('masjid_id').references(() => masjids.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const masjidReports = pgTable('masjid_reports', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id').references(() => masjids.id, { onDelete: 'cascade' }),
  externalMasjidName: text('external_masjid_name').notNull().default(''),
  externalLat: doublePrecision('external_lat'),
  externalLng: doublePrecision('external_lng'),
  reportedByEmail: text('reported_by_email').notNull().default('anonymous'),
  prayerName: text('prayer_name').notNull(),
  suggestedAzaan: text('suggested_azaan').notNull(),
  suggestedJamaat: text('suggested_jamaat').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  masjidId: integer('masjid_id')
    .references(() => masjids.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  eventDate: text('event_date').notNull().default(''),
  createdByEmail: text('created_by_email').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 6. SECURITY, LOGIN ACTIVITY, AUDIT LOGS & SYSTEM SETTINGS
// ============================================================================

export const loginActivity = pgTable('login_activity', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  identifier: text('identifier').notNull(),
  action: text('action').notNull(), // 'register' | 'login' | 'login_failed' | 'pin_recovery' | 'logout'
  ipAddress: text('ip_address').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  area: text('area').notNull().default(''),
  city: text('city').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorIdentifier: text('actor_identifier').notNull(),
  actorRole: text('actor_role').notNull(),
  masjidId: integer('masjid_id').references(() => masjids.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: text('ip_address').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// RELATIONS
// ============================================================================

export const masjidsRelations = relations(masjids, ({ one, many }) => ({
  location: one(masjidLocations, {
    fields: [masjids.id],
    references: [masjidLocations.masjidId],
  }),
  timings: many(prayerTimings),
  schedules: many(prayerSchedules),
  timingHistory: many(prayerTimingHistory),
  announcements: many(announcements),
  reports: many(masjidReports),
  members: many(masjidMembers),
  taraweeh: one(taraweehSchedules, {
    fields: [masjids.id],
    references: [taraweehSchedules.masjidId],
  }),
  eidVenues: many(eidPrayerVenues),
  events: many(masjidEvents),
  madarsa: one(madarsaSchedules, {
    fields: [masjids.id],
    references: [madarsaSchedules.masjidId],
  }),
  jumuah: one(jumuahTimings, {
    fields: [masjids.id],
    references: [jumuahTimings.masjidId],
  }),
  janazas: many(janazaAnnouncements),
  notices: many(masjidNotices),
}));

export const masjidLocationsRelations = relations(masjidLocations, ({ one }) => ({
  masjid: one(masjids, {
    fields: [masjidLocations.masjidId],
    references: [masjids.id],
  }),
}));

export const prayerTimingsRelations = relations(prayerTimings, ({ one }) => ({
  masjid: one(masjids, {
    fields: [prayerTimings.masjidId],
    references: [masjids.id],
  }),
}));

export const announcementsRelations = relations(announcements, ({ one }) => ({
  masjid: one(masjids, {
    fields: [announcements.masjidId],
    references: [masjids.id],
  }),
}));

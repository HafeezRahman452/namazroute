export type PrayerName = 'Fajr' | 'Zohar' | 'Asr' | 'Maghrib' | 'Isha';

export type AppMode = 'city' | 'highway';

export type SortMode = 'nearest' | 'next_jamaat';

export type AppTab = 'home' | 'map' | 'qibla' | 'search' | 'favourites' | 'alarms' | 'profile';

export type AppLanguage = 'en' | 'ur' | 'hi' | 'ar';

export type UserRole =
  | 'user'
  | 'committee_member'
  | 'imam'
  | 'muazzin'
  | 'masjid_admin'
  | 'super_admin';

export type MasjidMemberRole = 'committee_member' | 'imam' | 'muazzin';

export type JamaatStatusCode =
  | 'happening_now'
  | 'starting_soon'
  | 'upcoming'
  | 'passed'
  | 'unavailable';

export interface PrayerTimingSlot {
  azaan: string | null; // 24h "HH:MM" or null when unverified/unavailable
  jamaat: string | null; // 24h "HH:MM" or null when unverified/unavailable
  isVerified: boolean;
  updatedAt?: string;
}

export interface MasjidAnnouncement {
  id: number;
  masjidId: number;
  title: string;
  body: string;
  eventDate: string;
  createdByEmail?: string;
  createdAt?: string;
}

export interface TaraweehScheduleInfo {
  id: number;
  masjidId: number;
  startDate: string;
  taraweehTime: string;
  jamaatTime: string;
  imamName: string;
  totalParas: number;
  todayPara: number;
  completedParas: number;
  remainingParas: number;
  expectedCompletionDate: string;
  notes: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface EidPrayerVenueInfo {
  id: number;
  masjidId: number;
  eidType: 'Eid-ul-Fitr' | 'Eid-ul-Adha';
  venueType: 'Masjid' | 'Eidgah' | 'Open Ground' | 'Other';
  venueName: string;
  venueAddress: string;
  lat: number;
  lng: number;
  eidDate: string;
  prayerTime: string;
  contactNumber: string;
  instructions: string;
}

export interface MasjidEventInfo {
  id: number;
  masjidId: number;
  title: string;
  eventDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string;
  description: string;
  additionalInfo: string;
}

export interface MadarsaScheduleInfo {
  id: number;
  masjidId: number;
  madarsaName: string;
  startTime: string;
  endTime: string;
  operatingDays: string[];
  subjects: string[];
  teacherName: string;
  contactNumber: string;
  notes: string;
  isActive: boolean;
}

export interface JumuahTimingsInfo {
  id: number;
  masjidId: number;
  khutbahTime: string;
  firstJamaat: string;
  secondJamaat: string;
  additionalJamaat: string;
  remarks: string;
}

export interface JanazaAnnouncementInfo {
  id: number;
  masjidId: number;
  janazaDate: string; // YYYY-MM-DD
  janazaTime: string; // HH:MM
  location: string;
  details: string;
}

export interface MasjidNoticeInfo {
  id: number;
  masjidId: number;
  category: string;
  title: string;
  body: string;
  expiryDate: string;
  createdAt?: string;
}

export interface MasjidMemberSummary {
  id: number;
  masjidId: number;
  userId: number;
  displayName?: string;
  memberRole: MasjidMemberRole;
  maskedMobile: string;
  mobileNumber?: string; // Only provided to Super Admin
  status: 'active' | 'removed';
  permissions: string[];
  createdAt: string;
  removedAt?: string | null;
  removalReason?: string | null;
}

export interface MasjidAuditLogItem {
  id: number;
  actorUserId?: number | null;
  actorIdentifier: string;
  actorRole: string;
  masjidId?: number | null;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface MasjidRecord {
  id: string; // "db-12" or "osm-987654"
  dbId?: number;
  masjidCode?: string;
  source: 'database' | 'osm';
  slug?: string;
  name: string;
  area: string;
  city: string;
  district?: string;
  state?: string;
  pincode: string;
  country?: string;
  address: string;
  landmark: string;
  contactPhone: string;
  imageUrl: string;
  isHighwayMasjid: boolean;
  isVerified: boolean;
  approvalStatus: 'approved' | 'pending' | 'rejected';
  facilities: string[];
  timezone: string;
  jumuahKhutbah: string;
  jumuahJamaat: string;
  ramadanSehri: string;
  ramadanIftar: string;
  ramadanNotes?: string;
  updatedToday?: boolean;
  updatedTodayLabel?: string;
  timingsUpdatedAt?: string | null;
  timingsUpdatedByRole?: string;
  lat: number;
  lng: number;
  roadName: string;
  timings: Record<PrayerName, PrayerTimingSlot>;
  announcements: MasjidAnnouncement[];
  memberSlotsUsed?: number;
  memberSlotsMax?: number;
  taraweeh?: TaraweehScheduleInfo | null;
  eidVenues?: EidPrayerVenueInfo[];
  events?: MasjidEventInfo[];
  madarsa?: MadarsaScheduleInfo | null;
  jumuahDetails?: JumuahTimingsInfo | null;
  janazas?: JanazaAnnouncementInfo[];
  notices?: MasjidNoticeInfo[];
  updatedAt?: string;
}

export interface JamaatStatusInfo {
  code: JamaatStatusCode;
  label: string;
  detail: string;
  minutesDelta: number | null;
  canReachBeforeFinish: boolean;
}

export interface EnrichedMasjid extends MasjidRecord {
  straightDistanceKm: number;
  distanceKm: number; // road distance if available, else straight-line
  isRoadDistance: boolean;
  driveEtaMin: number;
  walkEtaMin: number;
  bearingDeg: number;
  isAhead: boolean;
  isBehind: boolean;
  displayPrayer: PrayerName;
  selectedTiming: PrayerTimingSlot;
  jamaatStatus: JamaatStatusInfo;
  isEstimatedTiming?: boolean;
  routeKmFromStart?: number;
  routeEtaMin?: number;
  routeDetourKm?: number;
}

export interface RouteWaypoint {
  lat: number;
  lng: number;
  locality: string;
  roadLabel: string;
  isHighwayStretch: boolean;
}

export interface UserLocationState {
  lat: number;
  lng: number;
  headingDeg: number;
  speedKmh: number;
  locality: string;
  city: string;
  roadLabel: string;
  timezone?: string;
  isHighwayStretch: boolean;
  distanceFromStartKm: number;
  totalRouteKm: number;
  source: 'gps' | 'simulated' | 'manual';
}

export interface SmartNotificationItem {
  id: string;
  masjidId: string;
  type: 'nearby' | 'approaching' | 'starting_soon' | 'happening_now' | 'discovered' | 'iftar' | 'alarm';
  title: string;
  body: string;
  timestamp: string;
  isRead: boolean;
}

export interface UserPreferences {
  language: AppLanguage;
  darkMode: boolean;
  defaultRadiusKm: number;
  passedHideThresholdKm: 0.5 | 1 | 2;
  defaultMode: AppMode;
  notifyDistanceKm: number;
  notifyFrequencyMin: number;
  notifyCityMode: boolean;
  notifyHighwayMode: boolean;
  startingSoonWindowMin: number;
  jamaatDurationMin: number;
}

export interface UserMembership {
  id: number;
  masjidId: number;
  masjidName: string;
  masjidArea: string;
  masjidCity: string;
  memberRole: MasjidMemberRole;
  permissions: string[];
  slotsUsed: number;
  slotsMax: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  userCode: string; // USR000001
  email: string;
  mobileNumber?: string | null;
  displayName: string;
  role: UserRole;
  language: AppLanguage;
  memberships?: UserMembership[];
}

export interface UserIftarSettingsInfo {
  enabled: boolean;
  alarmAtIftar: boolean;
  remind5Min: boolean;
  remind10Min: boolean;
  customReminderMin: number;
  sound: string;
}

export interface UserAlarmInfo {
  id: number;
  label: string;
  alarmType: 'azaan' | 'jamaat' | 'fajr_wakeup' | 'iftar' | 'custom';
  prayerName?: PrayerName | null;
  preferredMasjidId: number | null;
  alarmTime: string;
  offsetMinutes: number;
  repeatDays: string[];
  sound: string;
  vibrate?: boolean;
  snoozeMinutes: number;
  isEnabled: boolean;
}

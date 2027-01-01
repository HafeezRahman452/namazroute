import crypto from 'crypto';
import type { Request } from 'express';

export type MasjidMemberRole = 'committee_member' | 'imam' | 'muazzin';

export type MasjidPermissionKey =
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

export const ROLE_DEFAULT_PERMISSIONS: Record<MasjidMemberRole, MasjidPermissionKey[]> = {
  committee_member: [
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
  ],
  imam: [
    'prayer_timings',
    'taraweeh',
    'eid_prayer',
    'events',
    'madarsa',
    'ramadan_iftar',
    'jumuah',
    'janaza',
    'notices',
    'members_settings',
    'audit_logs',
  ],
  muazzin: [
    'prayer_timings',
    'ramadan_iftar',
    'jumuah',
    'janaza',
    'notices',
    'members_settings',
    'audit_logs',
  ],
};

export const VALID_MEMBER_ROLES = new Set<MasjidMemberRole>([
  'committee_member',
  'imam',
  'muazzin',
]);

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateSessionToken(): string {
  return `smf_${crypto.randomBytes(32).toString('hex')}`;
}

export function generateRecoveryCode(): string {
  // 6-digit numeric recovery code
  return String(crypto.randomInt(100000, 999999));
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function normalizeMobile(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  // Strip leading India country code '91' if 12 digits
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidMobile(mobile: string): boolean {
  return /^\d{10,15}$/.test(mobile);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function maskMobile(mobile: string | null | undefined): string {
  if (!mobile) return '••••••••••';
  const clean = normalizeMobile(mobile);
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || '').slice(0, 64);
}

export function formatUserCode(id: number): string {
  return `USR${String(id).padStart(6, '0')}`;
}

export function formatMasjidCode(id: number): string {
  return `MSJ${String(id).padStart(6, '0')}`;
}

export function hasMasjidPermission(
  userRole: string,
  memberRole: MasjidMemberRole | null,
  memberPermissions: string[],
  required: MasjidPermissionKey
): boolean {
  if (userRole === 'super_admin') return true;
  if (!memberRole) return false;
  if (memberPermissions.includes(required)) return true;
  return ROLE_DEFAULT_PERMISSIONS[memberRole]?.includes(required) ?? false;
}

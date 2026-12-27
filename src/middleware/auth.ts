import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { userSessions, users } from '../db/schema.ts';
import { sha256Hex } from '../lib/security.ts';
import { getOrCreateUser } from '../db/queries.ts';

export type DbUserRow = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRow;
  sessionTokenHash?: string;
}

async function resolveBearerToken(token: string): Promise<{
  dbUser: DbUserRow;
  firebaseUser?: DecodedIdToken;
  sessionTokenHash?: string;
} | null> {
  // 1. Custom Mobile + 4-digit PIN Session Token (`smf_...`)
  if (token.startsWith('smf_')) {
    const tokenHash = sha256Hex(token);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: userSessions.id,
        user: users,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    if (!rows[0]) return null;
    return { dbUser: rows[0].user, sessionTokenHash: tokenHash };
  }

  // 2. Firebase ID Token (Google Sign-In / Super Admin)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      typeof decoded.name === 'string' ? decoded.name : undefined
    );
    return { dbUser, firebaseUser: decoded };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Please sign in to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty session token.' });
    return;
  }

  try {
    const resolved = await resolveBearerToken(token);
    if (!resolved) {
      res.status(401).json({ error: 'Unauthorized: Session expired or invalid.' });
      return;
    }
    req.dbUser = resolved.dbUser;
    req.user = resolved.firebaseUser;
    req.sessionTokenHash = resolved.sessionTokenHash;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Verification failed.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const resolved = await resolveBearerToken(token);
        if (resolved) {
          req.dbUser = resolved.dbUser;
          req.user = resolved.firebaseUser;
          req.sessionTokenHash = resolved.sessionTokenHash;
        }
      } catch {
        // Proceed unauthenticated
      }
    }
  }
  next();
};

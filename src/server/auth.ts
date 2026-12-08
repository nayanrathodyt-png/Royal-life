import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { PublicUser, UserRole } from '../shared/types.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex || originalHex.length !== 128) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface SessionPayload {
  userId: string;
  role: UserRole;
  exp: number;
}

export function signToken(userId: string, role: UserRole): string {
  const payload: SessionPayload = {
    userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getPublicUserById(userId: string, onlineSet?: Set<string>, includeEmail = false): PublicUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.role, u.is_suspended, u.suspended_reason,
              u.coins, u.xp, u.level, u.login_streak, u.last_daily_claim, u.created_at,
              p.display_name, p.avatar_url, p.avatar_frame, p.bio, p.badges_json, p.voice_status
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.role != 'system'`
    )
    .get(userId) as any;
  if (!row) return null;

  const followers = (db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(userId) as { c: number }).c;
  const following = (db.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id = ?').get(userId) as { c: number }).c;
  const friends = (
    db
      .prepare("SELECT COUNT(*) as c FROM friends WHERE (user_id = ? OR friend_id = ?) AND status = 'accepted'")
      .get(userId, userId) as { c: number }
  ).c;

  let badges: string[] = [];
  try {
    badges = JSON.parse(row.badges_json || '[]');
  } catch {
    badges = [];
  }

  return {
    id: row.id,
    username: row.username,
    ...(includeEmail ? { email: row.email } : {}),
    role: row.role as UserRole,
    coins: row.coins,
    xp: row.xp,
    level: row.level,
    isSuspended: Boolean(row.is_suspended),
    suspendedReason: row.suspended_reason,
    loginStreak: row.login_streak,
    lastDailyClaim: row.last_daily_claim,
    createdAt: row.created_at,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    avatarFrame: row.avatar_frame,
    bio: row.bio,
    badges,
    voiceStatus: row.voice_status,
    isOnline: onlineSet ? onlineSet.has(row.id) : false,
    followersCount: followers,
    followingCount: following,
    friendsCount: friends,
  };
}

export interface AuthedRequest extends Request {
  authUser?: PublicUser;
}

export function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
  const user = getPublicUserById(payload.userId, undefined, true);
  if (!user) {
    return res.status(401).json({ error: 'Account not found' });
  }
  if (user.isSuspended) {
    return res.status(403).json({ error: `Account suspended: ${user.suspendedReason || 'Policy violation'}` });
  }
  req.authUser = user;
  next();
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = getPublicUserById(payload.userId, undefined, true);
      if (user && !user.isSuspended) {
        req.authUser = user;
      }
    }
  }
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

export function getAdminClaimStatus(): { configuredViaEnv: boolean; claimedInDb: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const dbRow = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'").get() as
    | { value: string }
    | undefined;
  return {
    configuredViaEnv: Boolean(envPass && envPass.length > 0),
    claimedInDb: Boolean(dbRow?.value),
  };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const dbRow = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'").get() as
    | { value: string }
    | undefined;
  if (!dbRow?.value) return false;
  return verifyPassword(passcode, dbRow.value);
}

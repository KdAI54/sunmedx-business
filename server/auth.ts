import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, formatIstDateTime } from './db.ts';

export type AdminRole = 'Owner' | 'Manager' | 'Team' | 'Read-only';

export interface AdminSessionUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  appAccessGrants: string[];
  ssoProvider?: string;
  ssoSubject?: string;
}

export interface AuthenticatedRequest extends Request {
  adminUser?: AdminSessionUser;
}

const SESSION_COOKIE_NAME = 'sunmedx_admin_session';
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours
const CHALLENGE_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_FAILURES = 5;

const runtimeFallbackSecret = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : runtimeFallbackSecret;
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function createSessionToken(user: { id: string; role: AdminRole }): string {
  const payload = {
    uid: user.id,
    role: user.role,
    typ: 'session',
    exp: Date.now() + SESSION_DURATION_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function createTotpChallengeToken(userId: string): string {
  const payload = {
    uid: userId,
    typ: 'totp_challenge',
    exp: Date.now() + CHALLENGE_DURATION_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyTotpChallengeToken(token: string): string | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, providedSig] = token.split('.');
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload));
    if (parsed?.typ !== 'totp_challenge' || !parsed?.uid || parsed.exp <= Date.now()) {
      return null;
    }
    return String(parsed.uid);
  } catch {
    return null;
  }
}

export function verifySessionToken(token: string): { uid: string; role: AdminRole; exp: number } | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, providedSig] = token.split('.');
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufProvided, bufExpected)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload));
    if (
      parsed?.typ === 'totp_challenge' ||
      !parsed?.uid ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_DURATION_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function checkLoginLockout(ip: string, email: string): { locked: boolean; remainingMinutes: number } {
  const now = Date.now();
  const keys = [`ip:${ip}`, `email:${email.toLowerCase()}`];
  for (const key of keys) {
    const row = db
      .prepare('SELECT fail_count, locked_until FROM login_attempts WHERE attempt_key = ?')
      .get(key) as { fail_count: number; locked_until: number } | undefined;
    if (row && row.locked_until > now) {
      return {
        locked: true,
        remainingMinutes: Math.max(1, Math.ceil((row.locked_until - now) / 60000)),
      };
    }
  }
  return { locked: false, remainingMinutes: 0 };
}

export function recordLoginFailure(ip: string, email: string): { lockedNow: boolean; remainingAttempts: number } {
  const now = Date.now();
  const keys = [`ip:${ip}`, `email:${email.toLowerCase()}`];
  let maxFailCount = 0;

  for (const key of keys) {
    const existing = db
      .prepare('SELECT fail_count, locked_until, last_attempt_at FROM login_attempts WHERE attempt_key = ?')
      .get(key) as { fail_count: number; locked_until: number; last_attempt_at: number } | undefined;

    let nextCount = 1;
    if (existing && now - existing.last_attempt_at < LOCKOUT_DURATION_MS) {
      nextCount = existing.fail_count + 1;
    }
    const lockedUntil = nextCount >= MAX_LOGIN_FAILURES ? now + LOCKOUT_DURATION_MS : 0;

    db.prepare(`
      INSERT INTO login_attempts (attempt_key, fail_count, locked_until, last_attempt_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(attempt_key) DO UPDATE SET
        fail_count = excluded.fail_count,
        locked_until = excluded.locked_until,
        last_attempt_at = excluded.last_attempt_at
    `).run(key, nextCount, lockedUntil, now);

    if (nextCount > maxFailCount) maxFailCount = nextCount;
  }

  return {
    lockedNow: maxFailCount >= MAX_LOGIN_FAILURES,
    remainingAttempts: Math.max(0, MAX_LOGIN_FAILURES - maxFailCount),
  };
}

export function clearLoginFailures(ip: string, email: string): void {
  db.prepare('DELETE FROM login_attempts WHERE attempt_key = ? OR attempt_key = ?').run(
    `ip:${ip}`,
    `email:${email.toLowerCase()}`
  );
}

export function writeAuditLog(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: string;
}): void {
  const now = new Date();
  const id = `AUD-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_email, actor_name, action, target_type, target_id, details, ist_time, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.actorId,
    params.actorEmail,
    params.actorName,
    params.action,
    params.targetType || '',
    params.targetId || '',
    params.details || '',
    formatIstDateTime(now),
    now.toISOString()
  );
}

export function resolveSessionUser(req: Request): AdminSessionUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const verified = verifySessionToken(rawToken);
  if (!verified) return null;

  const row = db
    .prepare(
      'SELECT id, name, email, role, must_change_password, is_active, totp_enabled, app_access_grants_json, sso_provider, sso_subject FROM admin_users WHERE id = ?'
    )
    .get(verified.uid) as
    | {
        id: string;
        name: string;
        email: string;
        role: AdminRole;
        must_change_password: number;
        is_active: number;
        totp_enabled: number;
        app_access_grants_json: string;
        sso_provider: string;
        sso_subject: string;
      }
    | undefined;

  if (!row || row.is_active !== 1) return null;

  let grants: string[] = [];
  try {
    grants = JSON.parse(row.app_access_grants_json || '[]');
  } catch {
    grants = [];
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    mustChangePassword: row.must_change_password === 1,
    totpEnabled: row.totp_enabled === 1,
    appAccessGrants: Array.isArray(grants) ? grants : [],
    ssoProvider: row.sso_provider || '',
    ssoSubject: row.sso_subject || '',
  };
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function requireAdminAuth(allowIncompleteSetup = false) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({ ok: false, error: 'Invalid request origin.' });
    }

    const user = resolveSessionUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }

    if (user.mustChangePassword && !allowIncompleteSetup) {
      return res.status(403).json({
        ok: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'You must change your initial password before accessing the dashboard.',
      });
    }

    if (user.role === 'Owner' && !user.totpEnabled && !allowIncompleteSetup) {
      return res.status(403).json({
        ok: false,
        code: 'TOTP_SETUP_REQUIRED',
        error: 'Owners must enable two-factor authentication (TOTP) before accessing the Hub.',
      });
    }

    req.adminUser = user;
    return next();
  };
}

export function requireRoles(...allowed: AdminRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.adminUser || !allowed.includes(req.adminUser.role)) {
      return res.status(403).json({
        ok: false,
        error: `Requires one of these roles: ${allowed.join(', ')}.`,
      });
    }
    return next();
  };
}

export function requireOwnerRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireRoles('Owner')(req, res, next);
}

export function requireNotReadOnly(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.adminUser || req.adminUser.role === 'Read-only') {
    return res.status(403).json({
      ok: false,
      error: 'Read-only accounts cannot make changes.',
    });
  }
  return next();
}

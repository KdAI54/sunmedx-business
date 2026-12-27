import crypto from 'node:crypto';
import express, { type Response } from 'express';
import {
  db,
  formatIstDate,
  formatIstDateTime,
  hashPassword,
  verifyPassword,
} from './db.ts';
import {
  type AuthenticatedRequest,
  type AdminRole,
  checkLoginLockout,
  clearLoginFailures,
  clearSessionCookie,
  createSessionToken,
  createTotpChallengeToken,
  getClientIp,
  recordLoginFailure,
  requireAdminAuth,
  requireNotReadOnly,
  requireOwnerRole,
  requireRoles,
  resolveSessionUser,
  setSessionCookie,
  verifyTotpChallengeToken,
  writeAuditLog,
} from './auth.ts';
import {
  escapeHtml,
  interpolateTemplate,
  logLeadEmail,
  sendTransactionalEmail,
  textToHtmlParagraphs,
} from './email.ts';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from './totp.ts';
import { mountHubRoutes } from './hubRoutes.ts';

const VALID_STAGES = new Set([
  'New',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Won',
  'Lost',
  'Archived',
]);

const VALID_LOST_REASONS = new Set([
  'price',
  'timing',
  'competitor',
  'no response',
  'not a fit',
]);

const VALID_QUOTE_STATUSES = new Set(['Draft', 'Sent', 'Accepted', 'Rejected']);
const VALID_ROLES = new Set<AdminRole>(['Owner', 'Manager', 'Team', 'Read-only']);
const VALID_TEMPLATE_KEYS = new Set([
  'acknowledgement',
  'quote_followup',
  'thank_you_won',
  'whatsapp_intro',
  'sms_reminder',
]);

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function getIstDayBoundsUtc(daysOffset = 0): { startIso: string; endIso: string } {
  const now = new Date();
  const istString = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = istString.split('-').map(Number);
  // IST is UTC+5:30 => midnight IST = UTC - 5h30m
  const startUtcMs = Date.UTC(y, m - 1, d + daysOffset, 0, 0, 0) - 330 * 60 * 1000;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000;
  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(endUtcMs).toISOString(),
  };
}

function parseDdMmYyyyToUtcRange(fromStr: string, toStr: string): { fromIso: string; toIso: string } | null {
  const re = /^(\d{2})-(\d{2})-(\d{4})$/;
  const mFrom = re.exec(fromStr.trim());
  const mTo = re.exec(toStr.trim());
  if (!mFrom || !mTo) return null;
  const startMs =
    Date.UTC(Number(mFrom[3]), Number(mFrom[2]) - 1, Number(mFrom[1]), 0, 0, 0) - 330 * 60 * 1000;
  const endMs =
    Date.UTC(Number(mTo[3]), Number(mTo[2]) - 1, Number(mTo[1]) + 1, 0, 0, 0) - 330 * 60 * 1000;
  return {
    fromIso: new Date(startMs).toISOString(),
    toIso: new Date(endMs).toISOString(),
  };
}

function parseDdMmYyyyAndTimeToIso(dateStr: string, timeStr: string): string {
  const re = /^(\d{2})-(\d{2})-(\d{4})$/;
  const m = re.exec(dateStr.trim());
  if (!m) return new Date().toISOString();
  const [hh, mm] = (timeStr || '11:00').split(':').map((x) => Number(x) || 0);
  const utcMs =
    Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hh, mm, 0) - 330 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

export function createAdminRouter() {
  const router = express.Router();

  // 1. Public-safe Auth Status Check (exposes NO PII)
  router.get('/status', (req, res: Response) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
    const envConfigured = Boolean(
      process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim()
    );
    const user = resolveSessionUser(req);
    return res.json({
      ok: true,
      initialized: countRow.cnt > 0,
      envConfigured,
      authenticated: Boolean(user),
      user,
    });
  });

  // 2. First-run Bootstrap (only when zero admin users exist and env vars are not set)
  router.post('/bootstrap', (req, res: Response) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
    if (countRow.cnt > 0) {
      return res.status(403).json({ ok: false, error: 'Admin portal is already initialized.' });
    }
    if (process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim()) {
      return res.status(403).json({
        ok: false,
        error: 'Initial admin is configured via environment variables.',
      });
    }

    const name = cleanStr(req.body?.name, 100);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      return res.status(400).json({ ok: false, error: 'Please enter the owner name.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    if (password.length < 10) {
      return res.status(400).json({ ok: false, error: 'Password must be at least 10 characters.' });
    }

    const now = new Date().toISOString();
    const id = `USR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const hash = hashPassword(password);

    db.prepare(`
      INSERT INTO admin_users (id, name, email, password_hash, role, must_change_password, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'Owner', 0, 1, ?, ?)
    `).run(id, name, email, hash, now, now);

    const token = createSessionToken({ id, role: 'Owner' });
    setSessionCookie(res, token);

    writeAuditLog({
      actorId: id,
      actorEmail: email,
      actorName: name,
      action: 'LOGIN',
      targetType: 'admin_user',
      targetId: id,
      details: 'First-run Owner setup and login',
    });

    return res.json({
      ok: true,
      user: {
        id,
        name,
        email,
        role: 'Owner',
        mustChangePassword: false,
        totpEnabled: false,
        appAccessGrants: [],
      },
    });
  });

  // 3. Email + Password Login (with rate-limit & 15-min lockout after 5 failures)
  router.post('/login', (req, res: Response) => {
    const ip = getClientIp(req);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email and password are required.' });
    }

    const lockout = checkLoginLockout(ip, email);
    if (lockout.locked) {
      return res.status(429).json({
        ok: false,
        error: `Too many failed login attempts. Account locked for ${lockout.remainingMinutes} minute(s).`,
      });
    }

    const userRow = db
      .prepare(
        `SELECT id, name, email, password_hash, role, must_change_password, is_active,
                totp_enabled, totp_secret, app_access_grants_json, sso_provider, sso_subject
         FROM admin_users WHERE email = ?`
      )
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          role: AdminRole;
          must_change_password: number;
          is_active: number;
          totp_enabled: number;
          totp_secret: string;
          app_access_grants_json: string;
          sso_provider: string;
          sso_subject: string;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1 || !verifyPassword(password, userRow.password_hash)) {
      const failState = recordLoginFailure(ip, email);
      writeAuditLog({
        actorId: userRow?.id || 'unknown',
        actorEmail: email,
        actorName: userRow?.name || 'Unknown',
        action: 'LOGIN_FAILED',
        details: `Failed login from IP ${ip}`,
      });
      if (failState.lockedNow) {
        return res.status(429).json({
          ok: false,
          error: '5 failed login attempts. Locked for 15 minutes.',
        });
      }
      return res.status(401).json({
        ok: false,
        error: `Invalid email or password. ${failState.remainingAttempts} attempt(s) remaining before 15-minute lockout.`,
      });
    }

    // Require 2FA TOTP challenge for Owner accounts that already enabled 2FA
    if (userRow.role === 'Owner' && userRow.totp_enabled === 1 && userRow.totp_secret) {
      const challengeToken = createTotpChallengeToken(userRow.id);
      return res.json({
        ok: true,
        requiresTotp: true,
        challengeToken,
      });
    }

    clearLoginFailures(ip, email);
    const token = createSessionToken({ id: userRow.id, role: userRow.role });
    setSessionCookie(res, token);

    writeAuditLog({
      actorId: userRow.id,
      actorEmail: userRow.email,
      actorName: userRow.name,
      action: 'LOGIN',
      targetType: 'admin_user',
      targetId: userRow.id,
      details: `Signed in from IP ${ip}`,
    });

    let appAccessGrants: string[] = [];
    try {
      appAccessGrants = JSON.parse(userRow.app_access_grants_json || '[]');
    } catch {
      appAccessGrants = [];
    }

    return res.json({
      ok: true,
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        role: userRow.role,
        mustChangePassword: userRow.must_change_password === 1,
        totpEnabled: userRow.totp_enabled === 1,
        appAccessGrants: Array.isArray(appAccessGrants) ? appAccessGrants : [],
        ssoProvider: userRow.sso_provider || '',
        ssoSubject: userRow.sso_subject || '',
      },
    });
  });

  // 3b. Verify 2FA TOTP code after password login
  router.post('/login/verify-2fa', (req: AuthenticatedRequest, res: Response) => {
    const ip = getClientIp(req);
    const challengeToken = cleanStr(req.body?.challengeToken, 600);
    const code = cleanStr(req.body?.code, 12).replace(/\s+/g, '');

    if (!challengeToken || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Enter the 6-digit authenticator code.' });
    }

    const userId = verifyTotpChallengeToken(challengeToken);
    if (!userId) {
      return res.status(401).json({
        ok: false,
        error: '2FA challenge expired. Please sign in with email and password again.',
      });
    }

    const userRow = db
      .prepare(
        `SELECT id, name, email, role, must_change_password, is_active, totp_enabled, totp_secret,
                app_access_grants_json, sso_provider, sso_subject
         FROM admin_users WHERE id = ?`
      )
      .get(userId) as
      | {
          id: string;
          name: string;
          email: string;
          role: AdminRole;
          must_change_password: number;
          is_active: number;
          totp_enabled: number;
          totp_secret: string;
          app_access_grants_json: string;
          sso_provider: string;
          sso_subject: string;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1 || !userRow.totp_secret) {
      return res.status(401).json({ ok: false, error: 'Invalid account state for 2FA.' });
    }

    const lockout = checkLoginLockout(ip, userRow.email);
    if (lockout.locked) {
      return res.status(429).json({
        ok: false,
        error: `Too many failed attempts. Locked for ${lockout.remainingMinutes} minute(s).`,
      });
    }

    if (!verifyTotpCode(userRow.totp_secret, code)) {
      const failState = recordLoginFailure(ip, userRow.email);
      writeAuditLog({
        actorId: userRow.id,
        actorEmail: userRow.email,
        actorName: userRow.name,
        action: 'TOTP_FAILED',
        details: `Failed 2FA attempt from IP ${ip}`,
      });
      if (failState.lockedNow) {
        return res.status(429).json({
          ok: false,
          error: '5 failed attempts. Locked for 15 minutes.',
        });
      }
      return res.status(401).json({
        ok: false,
        error: `Invalid authenticator code. ${failState.remainingAttempts} attempt(s) remaining.`,
      });
    }

    clearLoginFailures(ip, userRow.email);
    const token = createSessionToken({ id: userRow.id, role: userRow.role });
    setSessionCookie(res, token);

    writeAuditLog({
      actorId: userRow.id,
      actorEmail: userRow.email,
      actorName: userRow.name,
      action: 'LOGIN',
      targetType: 'admin_user',
      targetId: userRow.id,
      details: `Signed in with 2FA TOTP from IP ${ip}`,
    });

    let appAccessGrants: string[] = [];
    try {
      appAccessGrants = JSON.parse(userRow.app_access_grants_json || '[]');
    } catch {
      appAccessGrants = [];
    }

    return res.json({
      ok: true,
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        role: userRow.role,
        mustChangePassword: userRow.must_change_password === 1,
        totpEnabled: userRow.totp_enabled === 1,
        appAccessGrants: Array.isArray(appAccessGrants) ? appAccessGrants : [],
        ssoProvider: userRow.sso_provider || '',
        ssoSubject: userRow.sso_subject || '',
      },
    });
  });

  // 4. Logout
  router.post('/logout', (req: AuthenticatedRequest, res: Response) => {
    const user = resolveSessionUser(req);
    if (user) {
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'LOGOUT',
      });
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  // 5. Current Session & Forced Password Change
  router.get('/me', requireAdminAuth(true), (req: AuthenticatedRequest, res: Response) => {
    return res.json({ ok: true, user: req.adminUser });
  });

  router.post(
    '/change-password',
    requireAdminAuth(true),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 10) {
        return res
          .status(400)
          .json({ ok: false, error: 'New password must be at least 10 characters.' });
      }
      if (newPassword === currentPassword) {
        return res
          .status(400)
          .json({ ok: false, error: 'New password must differ from current password.' });
      }

      const row = db
        .prepare('SELECT password_hash FROM admin_users WHERE id = ?')
        .get(user.id) as { password_hash: string } | undefined;

      if (!row || !verifyPassword(currentPassword, row.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
      }

      const newHash = hashPassword(newPassword);
      db.prepare(
        'UPDATE admin_users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?'
      ).run(newHash, new Date().toISOString(), user.id);

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'PASSWORD_CHANGED',
        targetType: 'admin_user',
        targetId: user.id,
      });

      return res.json({
        ok: true,
        user: { ...user, mustChangePassword: false },
      });
    }
  );

  // 5b. TOTP 2FA Setup & Enable (mandatory for Owner before Hub access)
  router.post(
    '/2fa/setup',
    requireAdminAuth(true),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const existing = db
        .prepare('SELECT totp_secret, totp_enabled FROM admin_users WHERE id = ?')
        .get(user.id) as { totp_secret: string; totp_enabled: number } | undefined;

      if (!existing) {
        return res.status(404).json({ ok: false, error: 'User not found.' });
      }
      if (existing.totp_enabled === 1) {
        return res.status(400).json({ ok: false, error: '2FA is already enabled for this account.' });
      }

      const secret = existing.totp_secret || generateTotpSecret();
      db.prepare('UPDATE admin_users SET totp_secret = ?, updated_at = ? WHERE id = ?').run(
        secret,
        new Date().toISOString(),
        user.id
      );

      const otpauthUri = buildOtpAuthUri(user.email, secret, 'SunMedX Hub');

      return res.json({ ok: true, secret, otpauthUri });
    }
  );

  router.post(
    '/2fa/enable',
    requireAdminAuth(true),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const code = cleanStr(req.body?.code, 12).replace(/\s+/g, '');
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ ok: false, error: 'Enter the 6-digit code from your authenticator app.' });
      }

      const row = db
        .prepare('SELECT totp_secret FROM admin_users WHERE id = ?')
        .get(user.id) as { totp_secret: string } | undefined;

      if (!row?.totp_secret) {
        return res.status(400).json({ ok: false, error: 'Start 2FA setup first.' });
      }

      if (!verifyTotpCode(row.totp_secret, code)) {
        return res.status(401).json({ ok: false, error: 'Invalid verification code. Check your clock and try again.' });
      }

      db.prepare('UPDATE admin_users SET totp_enabled = 1, updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        user.id
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'TOTP_ENABLED',
        targetType: 'admin_user',
        targetId: user.id,
        details: 'Two-factor authentication (TOTP) enabled',
      });

      return res.json({
        ok: true,
        user: { ...user, totpEnabled: true },
      });
    }
  );

  // All routes below require authenticated session with forced password change & Owner 2FA completed
  router.use(requireAdminAuth(false));

  // Mount Hub Admin routes (Business Settings, App Registry, Waitlist, Customers, Connect Messaging, Health, Integrations, Content, GDPR Erasure)
  mountHubRoutes(router);

  // 6. Dashboard Analytics & Needs Attention
  router.get('/dashboard', (req: AuthenticatedRequest, res: Response) => {
    const range = cleanStr(req.query.range, 20) || '30d';
    const fromParam = cleanStr(req.query.from, 20);
    const toParam = cleanStr(req.query.to, 20);

    const todayBounds = getIstDayBoundsUtc(0);
    const weekBounds = getIstDayBoundsUtc(-6);
    const thirtyBounds = getIstDayBoundsUtc(-29);

    let filterStart = thirtyBounds.startIso;
    let filterEnd = todayBounds.endIso;
    if (range === 'today') {
      filterStart = todayBounds.startIso;
    } else if (range === '7d') {
      filterStart = weekBounds.startIso;
    } else if (range === 'custom' && fromParam && toParam) {
      const parsed = parseDdMmYyyyToUtcRange(fromParam, toParam);
      if (parsed) {
        filterStart = parsed.fromIso;
        filterEnd = parsed.toIso;
      }
    }

    const nowMs = Date.now();
    const cutoff24hIso = new Date(nowMs - 24 * 3600 * 1000).toISOString();
    const cutoff7dIso = new Date(nowMs - 7 * 24 * 3600 * 1000).toISOString();

    const istParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    const [istY, istM] = istParts.split('-').map(Number);
    const monthStartIso = new Date(Date.UTC(istY, istM - 1, 1, 0, 0, 0) - 330 * 60 * 1000).toISOString();

    const newToday = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM leads WHERE created_at >= ? AND stage != 'Archived'")
        .get(todayBounds.startIso) as { cnt: number }
    ).cnt;

    const newThisWeek = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM leads WHERE created_at >= ? AND stage != 'Archived'")
        .get(weekBounds.startIso) as { cnt: number }
    ).cnt;

    const uncontactedOver24h = (
      db
        .prepare(
          "SELECT COUNT(*) as cnt FROM leads WHERE stage = 'New' AND first_contacted_at = '' AND created_at <= ?"
        )
        .get(cutoff24hIso) as { cnt: number }
    ).cnt;

    const quotesSentCount = (
      db
        .prepare(
          "SELECT COUNT(*) as cnt FROM quotes WHERE status IN ('Sent', 'Accepted') AND created_at >= ? AND created_at < ?"
        )
        .get(filterStart, filterEnd) as { cnt: number }
    ).cnt;

    const wonThisMonthCount = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM leads WHERE stage = 'Won' AND updated_at >= ?")
        .get(monthStartIso) as { cnt: number }
    ).cnt;

    const quotedValueInr = (
      db
        .prepare(
          "SELECT COALESCE(SUM(quote_amount), 0) as total FROM leads WHERE stage IN ('Quote Sent', 'Negotiation', 'Won') AND created_at >= ? AND created_at < ?"
        )
        .get(filterStart, filterEnd) as { total: number }
    ).total;

    const wonValueInr = (
      db
        .prepare(
          "SELECT COALESCE(SUM(quote_amount), 0) as total FROM leads WHERE stage = 'Won' AND created_at >= ? AND created_at < ?"
        )
        .get(filterStart, filterEnd) as { total: number }
    ).total;

    const openQuoteValueInr = (
      db
        .prepare(
          "SELECT COALESCE(SUM(quote_amount), 0) as total FROM leads WHERE stage IN ('Quote Sent', 'Negotiation')"
        )
        .get() as { total: number }
    ).total;

    const totalNonArchived = (
      db
        .prepare(
          "SELECT COUNT(*) as cnt FROM leads WHERE created_at >= ? AND created_at < ? AND stage != 'Archived'"
        )
        .get(filterStart, filterEnd) as { cnt: number }
    ).cnt;

    const totalWonInRange = (
      db
        .prepare(
          "SELECT COUNT(*) as cnt FROM leads WHERE stage = 'Won' AND created_at >= ? AND created_at < ?"
        )
        .get(filterStart, filterEnd) as { cnt: number }
    ).cnt;

    const conversionRatePct =
      totalNonArchived > 0 ? Math.round((totalWonInRange / totalNonArchived) * 100) : 0;

    // Average first-response time in hours across contacted leads
    const contactedRows = db
      .prepare(
        "SELECT created_at, first_contacted_at FROM leads WHERE first_contacted_at != '' AND created_at != '' LIMIT 500"
      )
      .all() as { created_at: string; first_contacted_at: string }[];
    let avgFirstResponseHours: number | null = null;
    if (contactedRows.length > 0) {
      let sumHrs = 0;
      let validCnt = 0;
      for (const r of contactedRows) {
        const diffMs = new Date(r.first_contacted_at).getTime() - new Date(r.created_at).getTime();
        if (Number.isFinite(diffMs) && diffMs >= 0) {
          sumHrs += diffMs / (1000 * 3600);
          validCnt++;
        }
      }
      if (validCnt > 0) {
        avgFirstResponseHours = Math.round((sumHrs / validCnt) * 10) / 10;
      }
    }

    // Funnel progression counts + INR values (cumulative stages inside filter)
    const stageRows = db
      .prepare(
        "SELECT stage, COUNT(*) as cnt, COALESCE(SUM(quote_amount), 0) as val FROM leads WHERE created_at >= ? AND created_at < ? AND stage != 'Archived' GROUP BY stage"
      )
      .all(filterStart, filterEnd) as { stage: string; cnt: number; val: number }[];

    const stageCountMap = new Map(stageRows.map((r) => [r.stage, r.cnt]));
    const stageValMap = new Map(stageRows.map((r) => [r.stage, r.val]));
    const funnelOrder = ['New', 'Contacted', 'Quote Sent', 'Negotiation', 'Won'] as const;
    const funnel = funnelOrder.map((stage, idx) => {
      const count = stageCountMap.get(stage) || 0;
      const valueInr = stageValMap.get(stage) || 0;
      const reachedAtOrBeyond = funnelOrder
        .slice(idx)
        .reduce((acc, s) => acc + (stageCountMap.get(s) || 0), 0);
      const prevReached =
        idx === 0
          ? reachedAtOrBeyond
          : funnelOrder.slice(idx - 1).reduce((acc, s) => acc + (stageCountMap.get(s) || 0), 0);
      const conversionPct =
        idx === 0 ? 100 : prevReached > 0 ? Math.round((reachedAtOrBeyond / prevReached) * 100) : 0;
      return {
        stage,
        count,
        valueInr,
        cumulativeCount: reachedAtOrBeyond,
        conversionPct,
      };
    });

    const lostCount = stageCountMap.get('Lost') || 0;
    const lostValueInr = stageValMap.get('Lost') || 0;

    // Lost reasons breakdown across all non-archived lost leads in filter
    const lostReasons = db
      .prepare(
        "SELECT CASE WHEN lost_reason = '' THEN 'Unspecified' ELSE lost_reason END as reason, COUNT(*) as count, COALESCE(SUM(quote_amount), 0) as valueInr FROM leads WHERE stage = 'Lost' GROUP BY reason ORDER BY count DESC"
      )
      .all() as { reason: string; count: number; valueInr: number }[];

    // 30-day lead trend in IST (zero-filled)
    const trendRows = db
      .prepare(
        "SELECT created_at FROM leads WHERE created_at >= ? AND stage != 'Archived'"
      )
      .all(thirtyBounds.startIso) as { created_at: string }[];
    const trendMap = new Map<string, number>();
    for (const r of trendRows) {
      const dStr = formatIstDate(new Date(r.created_at));
      trendMap.set(dStr, (trendMap.get(dStr) || 0) + 1);
    }
    const trend30d: { date: string; count: number }[] = [];
    for (let offset = -29; offset <= 0; offset++) {
      const dayDt = new Date(Date.now() + offset * 24 * 3600 * 1000);
      const dStr = formatIstDate(dayDt);
      trend30d.push({ date: dStr, count: trendMap.get(dStr) || 0 });
    }

    const byEnquiryType = db
      .prepare(
        "SELECT enquiry_type as label, COUNT(*) as count FROM leads WHERE created_at >= ? AND created_at < ? AND stage != 'Archived' GROUP BY enquiry_type ORDER BY count DESC"
      )
      .all(filterStart, filterEnd) as { label: string; count: number }[];

    const bySourcePage = db
      .prepare(
        "SELECT source_page as label, COUNT(*) as count FROM leads WHERE created_at >= ? AND created_at < ? AND stage != 'Archived' GROUP BY source_page ORDER BY count DESC"
      )
      .all(filterStart, filterEnd) as { label: string; count: number }[];

    // Needs attention lists
    const attentionUncontacted = db
      .prepare(
        "SELECT id, hospital, contact_name, phone, enquiry_type, delivery_city, created_at FROM leads WHERE stage = 'New' AND first_contacted_at = '' AND created_at <= ? ORDER BY created_at ASC LIMIT 20"
      )
      .all(cutoff24hIso);

    const todayDdMmYyyy = formatIstDate(new Date());
    const attentionDueToday = db
      .prepare(
        `SELECT f.id, f.lead_id, f.title, f.due_date, f.due_time, l.hospital, l.contact_name
         FROM followups f JOIN leads l ON f.lead_id = l.id
         WHERE f.is_done = 0 AND f.due_date = ?
         ORDER BY f.due_time ASC LIMIT 20`
      )
      .all(todayDdMmYyyy);

    const attentionOverdueFollowups = db
      .prepare(
        `SELECT f.id, f.lead_id, f.title, f.due_date, f.due_time, f.due_iso, l.hospital, l.contact_name
         FROM followups f JOIN leads l ON f.lead_id = l.id
         WHERE f.is_done = 0 AND f.due_iso < ?
         ORDER BY f.due_iso ASC LIMIT 20`
      )
      .all(todayBounds.startIso);

    const overdueFollowupsCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM followups WHERE is_done = 0 AND due_iso < ?')
        .get(todayBounds.startIso) as { cnt: number }
    ).cnt;

    const attentionQuotesNoReply = db
      .prepare(
        `SELECT id, hospital, contact_name, quote_amount, updated_at
         FROM leads
         WHERE stage = 'Quote Sent' AND updated_at <= ?
         ORDER BY updated_at ASC LIMIT 20`
      )
      .all(cutoff7dIso);

    const pendingFollowupsCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM followups WHERE is_done = 0').get() as { cnt: number }
    ).cnt;

    const waitlistSignups = (
      db.prepare('SELECT COUNT(*) as cnt FROM waitlist_signups').get() as { cnt: number }
    ).cnt;

    const appsLive = (
      db.prepare("SELECT COUNT(*) as cnt FROM app_registry WHERE status = 'Live'").get() as { cnt: number }
    ).cnt;

    const appsDown = (
      db.prepare("SELECT COUNT(*) as cnt FROM app_registry WHERE health_status = 'down'").get() as { cnt: number }
    ).cnt;

    // Setup checklist state
    const bSettings = db
      .prepare('SELECT gst_number, address, email FROM business_settings WHERE id = 1')
      .get() as { gst_number: string; address: string; email: string } | undefined;
    const isRealValue = (v: string | undefined) => Boolean(v && v.trim() && !v.includes('[') && !v.includes(']'));
    const legalAndGstComplete =
      isRealValue(bSettings?.gst_number) &&
      isRealValue(bSettings?.address) &&
      isRealValue(bSettings?.email);
    const totalLeadsEver = (db.prepare('SELECT COUNT(*) as cnt FROM leads').get() as { cnt: number }).cnt;
    const emailConfigured = Boolean(
      (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim()) ||
        (process.env.SMTP_HOST && process.env.SMTP_HOST.trim()) ||
        (process.env.CONNECT_API_URL && process.env.CONNECT_API_URL.trim() && process.env.CONNECT_API_KEY && process.env.CONNECT_API_KEY.trim())
    );
    const cmmsRow = db
      .prepare("SELECT url FROM app_registry WHERE slug = 'cmms' LIMIT 1")
      .get() as { url: string } | undefined;
    const cmmsRegistered = Boolean(cmmsRow && cmmsRow.url && cmmsRow.url.trim());

    return res.json({
      ok: true,
      kpis: {
        newToday,
        newThisWeek,
        uncontactedOver24h,
        quotesSentCount,
        wonThisMonthCount,
        quotedValueInr,
        openQuoteValueInr,
        wonValueInr,
        conversionRatePct,
        avgFirstResponseHours,
        waitlistSignups,
        appsLive,
        appsDown,
        overdueFollowupsCount,
      },
      funnel,
      lostCount,
      lostValueInr,
      lostReasons,
      trend30d,
      byEnquiryType,
      bySourcePage,
      needsAttention: {
        uncontactedOver24h: attentionUncontacted,
        dueToday: attentionDueToday,
        overdueFollowups: attentionOverdueFollowups,
        quotesNoReply: attentionQuotesNoReply,
      },
      setupChecklist: {
        legalAndGstComplete,
        testEnquirySent: totalLeadsEver > 0,
        emailConnected: emailConfigured,
        cmmsRegistered,
      },
      pendingFollowupsCount,
      overdueFollowupsCount,
    });
  });

  // 7. Leads Pipeline & Contact Messages
  router.get('/leads', (req: AuthenticatedRequest, res: Response) => {
    const search = cleanStr(req.query.search, 120).toLowerCase();
    const stage = cleanStr(req.query.stage, 40);
    const enquiryType = cleanStr(req.query.enquiryType, 60);
    const ownerId = cleanStr(req.query.ownerId, 60);
    const city = cleanStr(req.query.city, 100);
    const sourcePage = cleanStr(req.query.sourcePage, 80);
    const fromDate = cleanStr(req.query.from, 20);
    const toDate = cleanStr(req.query.to, 20);

    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (search) {
      conditions.push(
        '(LOWER(hospital) LIKE ? OR LOWER(contact_name) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(email) LIKE ? OR LOWER(id) LIKE ?)'
      );
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (stage && VALID_STAGES.has(stage)) {
      conditions.push('stage = ?');
      params.push(stage);
    }
    if (enquiryType) {
      conditions.push('enquiry_type = ?');
      params.push(enquiryType);
    }
    if (ownerId) {
      conditions.push('owner_id = ?');
      params.push(ownerId);
    }
    if (city) {
      conditions.push('LOWER(delivery_city) = ?');
      params.push(city.toLowerCase());
    }
    if (sourcePage) {
      conditions.push('source_page = ?');
      params.push(sourcePage);
    }
    if (fromDate && toDate) {
      const range = parseDdMmYyyyToUtcRange(fromDate, toDate);
      if (range) {
        conditions.push('created_at >= ? AND created_at < ?');
        params.push(range.fromIso, range.toIso);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const leads = db
      .prepare(
        `SELECT id, hospital, contact_name, role, phone, email, enquiry_type, device_make,
                model_and_quantity, required_by_date, delivery_city, message, attachment_name,
                source_page, stage, lost_reason, owner_id, owner_name, quote_amount,
                next_followup_at, first_contacted_at, duplicate_of_id,
                consent_email, consent_whatsapp, consent_sms, customer_id,
                created_at, updated_at
         FROM leads ${whereClause}
         ORDER BY created_at DESC LIMIT 500`
      )
      .all(...params);

    const owners = db
      .prepare('SELECT id, name, email, role FROM admin_users WHERE is_active = 1 ORDER BY name ASC')
      .all();

    const cities = (
      db
        .prepare(
          "SELECT DISTINCT delivery_city FROM leads WHERE delivery_city != '' ORDER BY delivery_city ASC"
        )
        .all() as { delivery_city: string }[]
    ).map((c) => c.delivery_city);

    const sources = (
      db
        .prepare(
          "SELECT DISTINCT source_page FROM leads WHERE source_page != '' ORDER BY source_page ASC"
        )
        .all() as { source_page: string }[]
    ).map((s) => s.source_page);

    return res.json({ ok: true, leads, owners, cities, sources });
  });

  // CSV Export (Owner & Manager)
  router.get('/leads/export', requireRoles('Owner', 'Manager'), (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const rows = db
      .prepare(
        `SELECT id, hospital, contact_name, role, phone, email, enquiry_type, device_make,
                model_and_quantity, required_by_date, delivery_city, source_page, stage,
                lost_reason, owner_name, quote_amount, next_followup_at, created_at
         FROM leads ORDER BY created_at DESC`
      )
      .all() as Record<string, unknown>[];

    const headers = [
      'Reference ID',
      'Hospital',
      'Contact Name',
      'Role',
      'Phone',
      'Email',
      'Enquiry Type',
      'Device Make',
      'Model & Quantity',
      'Required By (DD-MM-YYYY)',
      'Delivery City',
      'Source Page',
      'Stage',
      'Lost Reason',
      'Owner',
      'Quote Amount (INR)',
      'Next Follow-up',
      'Received (IST)',
    ];

    const lines = [
      headers.map(csvSafeCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.hospital,
          r.contact_name,
          r.role,
          r.phone,
          r.email,
          r.enquiry_type,
          r.device_make,
          r.model_and_quantity,
          r.required_by_date,
          r.delivery_city,
          r.source_page,
          r.stage,
          r.lost_reason,
          r.owner_name,
          r.quote_amount,
          r.next_followup_at,
          formatIstDateTime(new Date(String(r.created_at))),
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'EXPORT_LEADS_CSV',
      details: `Exported ${rows.length} leads`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sunmedx-leads-${formatIstDate()}.csv"`
    );
    return res.send(lines.join('\n'));
  });

  // Lead Detail
  router.get('/leads/:id', (req: AuthenticatedRequest, res: Response) => {
    const id = cleanStr(req.params.id, 60);
    const lead = db
      .prepare(
        `SELECT id, hospital, contact_name, role, phone, email, enquiry_type, device_make,
                model_and_quantity, required_by_date, delivery_city, message, attachment_name,
                source_page, stage, lost_reason, owner_id, owner_name, quote_amount,
                next_followup_at, first_contacted_at, duplicate_of_id,
                consent_email, consent_whatsapp, consent_sms, customer_id,
                created_at, updated_at
         FROM leads WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!lead) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const notes = db
      .prepare('SELECT id, author_name, body, created_at FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC')
      .all(id);
    const quotes = db
      .prepare('SELECT * FROM quotes WHERE lead_id = ? ORDER BY created_at DESC')
      .all(id);
    const followups = db
      .prepare('SELECT * FROM followups WHERE lead_id = ? ORDER BY due_iso ASC')
      .all(id);
    const emails = db
      .prepare('SELECT * FROM email_logs WHERE lead_id = ? ORDER BY created_at DESC')
      .all(id);
    const messages = db
      .prepare("SELECT * FROM message_logs WHERE entity_type = 'lead' AND entity_id = ? ORDER BY created_at DESC LIMIT 100")
      .all(id);

    // Find linked duplicates
    const normalizedPhone = String(lead.phone || '').replace(/\D/g, '').slice(-10);
    const relatedDuplicates = db
      .prepare(
        `SELECT id, hospital, contact_name, stage, created_at
         FROM leads
         WHERE id != ? AND (LOWER(email) = LOWER(?) OR (LENGTH(?) >= 7 AND phone LIKE ?))
         ORDER BY created_at DESC LIMIT 10`
      )
      .all(id, String(lead.email || ''), normalizedPhone, `%${normalizedPhone}`);

    return res.json({
      ok: true,
      lead: {
        ...lead,
        consent_email: Number(lead.consent_email ?? 1) === 1,
        consent_whatsapp: Number(lead.consent_whatsapp ?? 0) === 1,
        consent_sms: Number(lead.consent_sms ?? 0) === 1,
      },
      notes,
      quotes,
      followups,
      emails,
      messages,
      relatedDuplicates,
    });
  });

  // Attachment Download
  router.get('/leads/:id/attachment', (req: AuthenticatedRequest, res: Response) => {
    const id = cleanStr(req.params.id, 60);
    const row = db
      .prepare('SELECT attachment_name, attachment_mime, attachment_data FROM leads WHERE id = ?')
      .get(id) as
      | { attachment_name: string; attachment_mime: string; attachment_data: Uint8Array | null }
      | undefined;

    if (!row || !row.attachment_name || !row.attachment_data) {
      return res.status(404).json({ ok: false, error: 'Attachment not found.' });
    }

    const safeName = row.attachment_name.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.send(Buffer.from(row.attachment_data));
  });

  // Update Lead (stage, lostReason, owner, quoteAmount, nextFollowupAt)
  router.patch('/leads/:id', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const id = cleanStr(req.params.id, 60);
    const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;

    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const nextStage = cleanStr(req.body?.stage, 30) || String(existing.stage);
    const lostReason = cleanStr(req.body?.lostReason, 40);
    if (!VALID_STAGES.has(nextStage)) {
      return res.status(400).json({ ok: false, error: 'Invalid pipeline stage.' });
    }
    if (nextStage === 'Lost' && !VALID_LOST_REASONS.has(lostReason)) {
      return res.status(400).json({
        ok: false,
        error: 'Moving a lead to Lost requires selecting a reason.',
      });
    }

    let ownerId = existing.owner_id as string;
    let ownerName = existing.owner_name as string;
    if (typeof req.body?.ownerId === 'string') {
      const requestedOwnerId = cleanStr(req.body.ownerId, 60);
      if (requestedOwnerId === '') {
        ownerId = '';
        ownerName = '';
      } else {
        const ownerRow = db
          .prepare('SELECT id, name FROM admin_users WHERE id = ? AND is_active = 1')
          .get(requestedOwnerId) as { id: string; name: string } | undefined;
        if (!ownerRow) {
          return res.status(400).json({ ok: false, error: 'Selected owner does not exist.' });
        }
        ownerId = ownerRow.id;
        ownerName = ownerRow.name;
      }
    }

    const quoteAmount =
      typeof req.body?.quoteAmount === 'number' && Number.isFinite(req.body.quoteAmount) && req.body.quoteAmount >= 0
        ? req.body.quoteAmount
        : Number(existing.quote_amount || 0);

    const nextFollowupAt =
      typeof req.body?.nextFollowupAt === 'string'
        ? cleanStr(req.body.nextFollowupAt, 40)
        : String(existing.next_followup_at || '');

    const now = new Date().toISOString();
    let firstContactedAt = String(existing.first_contacted_at || '');
    if (!firstContactedAt && nextStage !== 'New') {
      firstContactedAt = now;
    }

    const resolvedLostReason = nextStage === 'Lost' ? lostReason : '';

    db.prepare(`
      UPDATE leads
      SET stage = ?, lost_reason = ?, owner_id = ?, owner_name = ?, quote_amount = ?,
          next_followup_at = ?, first_contacted_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStage,
      resolvedLostReason,
      ownerId,
      ownerName,
      quoteAmount,
      nextFollowupAt,
      firstContactedAt,
      now,
      id
    );

    if (nextStage !== existing.stage) {
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'STAGE_CHANGE',
        targetType: 'lead',
        targetId: id,
        details: `${String(existing.stage)} -> ${nextStage}${resolvedLostReason ? ` (${resolvedLostReason})` : ''}`,
      });
    }

    if (ownerId !== existing.owner_id) {
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'ASSIGN_OWNER',
        targetType: 'lead',
        targetId: id,
        details: ownerName || 'Unassigned',
      });
    }

    return res.json({ ok: true });
  });

  // Bulk Lead Actions
  router.post('/leads/bulk', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const leadIds = Array.isArray(req.body?.leadIds)
      ? req.body.leadIds.map((id: unknown) => cleanStr(id, 60)).filter(Boolean).slice(0, 100)
      : [];
    const action = cleanStr(req.body?.action, 40);

    if (leadIds.length === 0) {
      return res.status(400).json({ ok: false, error: 'No leads selected.' });
    }

    const now = new Date().toISOString();

    if (action === 'archive') {
      const stmt = db.prepare("UPDATE leads SET stage = 'Archived', updated_at = ? WHERE id = ?");
      for (const id of leadIds) stmt.run(now, id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'BULK_STAGE_CHANGE',
        details: `Archived ${leadIds.length} lead(s)`,
      });
      return res.json({ ok: true, count: leadIds.length });
    }

    if (action === 'change_stage') {
      const stage = cleanStr(req.body?.stage, 30);
      const lostReason = cleanStr(req.body?.lostReason, 40);
      if (!VALID_STAGES.has(stage)) {
        return res.status(400).json({ ok: false, error: 'Invalid stage.' });
      }
      if (stage === 'Lost' && !VALID_LOST_REASONS.has(lostReason)) {
        return res.status(400).json({ ok: false, error: 'Lost reason is required when marking Lost.' });
      }
      const stmt = db.prepare(`
        UPDATE leads
        SET stage = ?, lost_reason = ?,
            first_contacted_at = CASE WHEN first_contacted_at = '' AND ? != 'New' THEN ? ELSE first_contacted_at END,
            updated_at = ?
        WHERE id = ?
      `);
      for (const id of leadIds) {
        stmt.run(stage, stage === 'Lost' ? lostReason : '', stage, now, now, id);
      }
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'BULK_STAGE_CHANGE',
        details: `Moved ${leadIds.length} lead(s) to ${stage}`,
      });
      return res.json({ ok: true, count: leadIds.length });
    }

    if (action === 'assign_owner') {
      const ownerId = cleanStr(req.body?.ownerId, 60);
      let ownerName = '';
      if (ownerId) {
        const ownerRow = db
          .prepare('SELECT id, name FROM admin_users WHERE id = ? AND is_active = 1')
          .get(ownerId) as { id: string; name: string } | undefined;
        if (!ownerRow) {
          return res.status(400).json({ ok: false, error: 'Owner not found.' });
        }
        ownerName = ownerRow.name;
      }
      const stmt = db.prepare(
        'UPDATE leads SET owner_id = ?, owner_name = ?, updated_at = ? WHERE id = ?'
      );
      for (const id of leadIds) stmt.run(ownerId, ownerName, now, id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'ASSIGN_OWNER',
        details: `Assigned ${leadIds.length} lead(s) to ${ownerName || 'Unassigned'}`,
      });
      return res.json({ ok: true, count: leadIds.length });
    }

    return res.status(400).json({ ok: false, error: 'Unsupported bulk action.' });
  });

  // Delete Lead Permanently (Owner only)
  router.delete('/leads/:id', requireOwnerRole, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const id = cleanStr(req.params.id, 60);
    const existing = db
      .prepare('SELECT id, hospital FROM leads WHERE id = ?')
      .get(id) as { id: string; hospital: string } | undefined;

    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    db.prepare('DELETE FROM leads WHERE id = ?').run(id);

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'LEAD_DELETED',
      targetType: 'lead',
      targetId: id,
      details: `Permanently deleted lead for ${existing.hospital}`,
    });

    return res.json({ ok: true });
  });

  // Add Lead Note
  router.post('/leads/:id/notes', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const leadId = cleanStr(req.params.id, 60);
    const body = cleanStr(req.body?.body, 2000);

    if (body.length < 1) {
      return res.status(400).json({ ok: false, error: 'Note text cannot be empty.' });
    }
    const lead = db.prepare('SELECT id, first_contacted_at FROM leads WHERE id = ?').get(leadId) as
      | { id: string; first_contacted_at: string }
      | undefined;
    if (!lead) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const now = new Date().toISOString();
    const noteId = `NOTE-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    db.prepare(`
      INSERT INTO lead_notes (id, lead_id, author_id, author_name, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(noteId, leadId, user.id, user.name, body, now);

    if (!lead.first_contacted_at) {
      db.prepare('UPDATE leads SET first_contacted_at = ?, updated_at = ? WHERE id = ?').run(
        now,
        now,
        leadId
      );
    }

    return res.json({ ok: true, id: noteId });
  });

  // Send Email from Admin (using editable template or custom content)
  router.post('/leads/:id/email', requireNotReadOnly, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const leadId = cleanStr(req.params.id, 60);
    const templateKey = cleanStr(req.body?.templateKey, 40) || 'quote_followup';
    const customSubject = cleanStr(req.body?.subject, 240);
    const customBody = cleanStr(req.body?.body, 4000);

    const lead = db
      .prepare(
        'SELECT id, hospital, contact_name, email, enquiry_type, model_and_quantity, first_contacted_at FROM leads WHERE id = ?'
      )
      .get(leadId) as
      | {
          id: string;
          hospital: string;
          contact_name: string;
          email: string;
          enquiry_type: string;
          model_and_quantity: string;
          first_contacted_at: string;
        }
      | undefined;

    if (!lead) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const tpl = db
      .prepare('SELECT subject, body FROM email_templates WHERE template_key = ?')
      .get(templateKey) as { subject: string; body: string } | undefined;

    const vars = {
      referenceId: lead.id,
      hospital: lead.hospital,
      contactName: lead.contact_name,
      enquiryType: lead.enquiry_type,
      modelAndQuantity: lead.model_and_quantity || 'your requested items',
    };

    const subject = interpolateTemplate(customSubject || tpl?.subject || 'SunMedX Update', vars);
    const bodyText = interpolateTemplate(customBody || tpl?.body || '', vars);

    if (!subject || !bodyText) {
      return res.status(400).json({ ok: false, error: 'Email subject and body are required.' });
    }

    const html = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px;">
        <div style="border-bottom: 3px solid #1F1F6B; padding-bottom: 12px; margin-bottom: 16px;">
          <strong style="font-size: 18px; color: #1F1F6B;">SunMed<span style="color: #D9232D;">X</span></strong>
        </div>
        ${textToHtmlParagraphs(bodyText)}
        <p style="margin-top: 20px; font-size: 12px; color: #64748b;">
          Sent on ${escapeHtml(formatIstDateTime())}
        </p>
      </div>
    `;

    let result = { sent: false, provider: 'unconfigured' };
    let dispatchError = '';
    try {
      result = await sendTransactionalEmail({
        to: lead.email,
        subject,
        html,
        text: bodyText,
      });
    } catch (err) {
      dispatchError = err instanceof Error ? err.message : 'Email provider failed.';
      result = { sent: false, provider: 'error' };
    }

    logLeadEmail({
      leadId: lead.id,
      toEmail: lead.email,
      templateKey,
      subject,
      bodyPreview: bodyText,
      provider: result.sent ? result.provider : `logged_only (${result.provider})`,
      sentBy: user.name,
    });

    const now = new Date().toISOString();
    if (!lead.first_contacted_at) {
      db.prepare('UPDATE leads SET first_contacted_at = ?, updated_at = ? WHERE id = ?').run(
        now,
        now,
        lead.id
      );
    }

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'EMAIL_SENT',
      targetType: 'lead',
      targetId: lead.id,
      details: `${templateKey} -> ${lead.email} (${result.sent ? result.provider : 'logged'})`,
    });

    return res.json({
      ok: true,
      sent: result.sent,
      provider: result.provider,
      warning: dispatchError || (!result.sent ? 'Email provider API key is not configured; logged in lead history.' : ''),
    });
  });

  // 8. Quotes
  router.get('/quotes', (_req: AuthenticatedRequest, res: Response) => {
    const quotes = db.prepare('SELECT * FROM quotes ORDER BY created_at DESC LIMIT 300').all();
    return res.json({ ok: true, quotes });
  });

  router.post('/quotes', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const leadId = cleanStr(req.body?.leadId, 60);
    const validityDate = cleanStr(req.body?.validityDate, 20) || formatIstDate(new Date(Date.now() + 14 * 86400 * 1000));
    const status = cleanStr(req.body?.status, 20) || 'Draft';
    const notes = cleanStr(req.body?.notes, 1000);
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!VALID_QUOTE_STATUSES.has(status)) {
      return res.status(400).json({ ok: false, error: 'Invalid quote status.' });
    }

    const lead = db
      .prepare('SELECT id, hospital, contact_name, delivery_city FROM leads WHERE id = ?')
      .get(leadId) as
      | { id: string; hospital: string; contact_name: string; delivery_city: string }
      | undefined;

    if (!lead) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const items = rawItems
      .map((item: Record<string, unknown>) => ({
        description: cleanStr(item?.description, 240),
        quantity: Math.max(1, Number(item?.quantity) || 1),
        unitPrice: Math.max(0, Number(item?.unitPrice) || 0),
      }))
      .filter((i: { description: string }) => i.description.length > 0)
      .slice(0, 50);

    if (items.length === 0) {
      return res.status(400).json({ ok: false, error: 'Add at least one line item.' });
    }

    const subtotal = items.reduce(
      (sum: number, item: { quantity: number; unitPrice: number }) =>
        sum + item.quantity * item.unitPrice,
      0
    );
    const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
    const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;

    const now = new Date().toISOString();
    const quoteId = `QT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    db.prepare(`
      INSERT INTO quotes (id, lead_id, hospital, contact_name, delivery_city, items_json, subtotal, gst_amount, total_amount, validity_date, status, notes, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      quoteId,
      lead.id,
      lead.hospital,
      lead.contact_name,
      lead.delivery_city,
      JSON.stringify(items),
      subtotal,
      gstAmount,
      totalAmount,
      validityDate,
      status,
      notes,
      user.name,
      now,
      now
    );

    db.prepare('UPDATE leads SET quote_amount = ?, updated_at = ? WHERE id = ?').run(
      subtotal,
      now,
      lead.id
    );

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'QUOTE_CREATED',
      targetType: 'quote',
      targetId: quoteId,
      details: `Lead ${lead.id} · Subtotal Rs ${subtotal}`,
    });

    return res.json({ ok: true, id: quoteId });
  });

  router.patch('/quotes/:id', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const id = cleanStr(req.params.id, 60);
    const existing = db.prepare('SELECT * FROM quotes WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;

    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Quote not found.' });
    }

    const status = cleanStr(req.body?.status, 20) || String(existing.status);
    if (!VALID_QUOTE_STATUSES.has(status)) {
      return res.status(400).json({ ok: false, error: 'Invalid quote status.' });
    }

    const validityDate = cleanStr(req.body?.validityDate, 20) || String(existing.validity_date);
    const notes =
      typeof req.body?.notes === 'string'
        ? cleanStr(req.body.notes, 1000)
        : String(existing.notes || '');

    let itemsJson = String(existing.items_json);
    let subtotal = Number(existing.subtotal);
    let gstAmount = Number(existing.gst_amount);
    let totalAmount = Number(existing.total_amount);

    if (Array.isArray(req.body?.items)) {
      const items = req.body.items
        .map((item: Record<string, unknown>) => ({
          description: cleanStr(item?.description, 240),
          quantity: Math.max(1, Number(item?.quantity) || 1),
          unitPrice: Math.max(0, Number(item?.unitPrice) || 0),
        }))
        .filter((i: { description: string }) => i.description.length > 0)
        .slice(0, 50);

      if (items.length === 0) {
        return res.status(400).json({ ok: false, error: 'At least one line item is required.' });
      }
      itemsJson = JSON.stringify(items);
      subtotal = items.reduce(
        (sum: number, item: { quantity: number; unitPrice: number }) =>
          sum + item.quantity * item.unitPrice,
        0
      );
      gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
      totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE quotes
      SET items_json = ?, subtotal = ?, gst_amount = ?, total_amount = ?, validity_date = ?, status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(itemsJson, subtotal, gstAmount, totalAmount, validityDate, status, notes, now, id);

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'QUOTE_UPDATED',
      targetType: 'quote',
      targetId: id,
      details: `Status: ${status}`,
    });

    return res.json({ ok: true });
  });

  // 9. Follow-ups
  router.get('/followups', (_req: AuthenticatedRequest, res: Response) => {
    const followups = db
      .prepare(
        `SELECT f.*, l.hospital, l.contact_name, l.phone, l.stage
         FROM followups f JOIN leads l ON f.lead_id = l.id
         ORDER BY f.is_done ASC, f.due_iso ASC LIMIT 300`
      )
      .all();
    return res.json({ ok: true, followups });
  });

  router.post('/followups', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const leadId = cleanStr(req.body?.leadId, 60);
    const title = cleanStr(req.body?.title, 200);
    const dueDate = cleanStr(req.body?.dueDate, 20);
    const dueTime = cleanStr(req.body?.dueTime, 10) || '11:00';
    const assignedTo = cleanStr(req.body?.assignedTo, 100) || user.name;
    const reminderNote = cleanStr(req.body?.reminderNote, 400);

    if (!/^\d{2}-\d{2}-\d{4}$/.test(dueDate)) {
      return res.status(400).json({ ok: false, error: 'Due date must be DD-MM-YYYY.' });
    }
    if (title.length < 2) {
      return res.status(400).json({ ok: false, error: 'Follow-up title is required.' });
    }

    const lead = db.prepare('SELECT id FROM leads WHERE id = ?').get(leadId);
    if (!lead) {
      return res.status(404).json({ ok: false, error: 'Lead not found.' });
    }

    const dueIso = parseDdMmYyyyAndTimeToIso(dueDate, dueTime);
    const id = `FU-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO followups (id, lead_id, title, due_date, due_time, due_iso, assigned_to, reminder_note, is_done, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(id, leadId, title, dueDate, dueTime, dueIso, assignedTo, reminderNote, user.name, now);

    db.prepare('UPDATE leads SET next_followup_at = ?, updated_at = ? WHERE id = ?').run(
      `${dueDate} ${dueTime} IST`,
      now,
      leadId
    );

    return res.json({ ok: true, id });
  });

  router.patch('/followups/:id', requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const id = cleanStr(req.params.id, 60);
    const existing = db.prepare('SELECT * FROM followups WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Follow-up task not found.' });
    }

    const isDone =
      typeof req.body?.isDone === 'boolean' ? (req.body.isDone ? 1 : 0) : Number(existing.is_done);
    const completedAt = isDone === 1 ? new Date().toISOString() : '';

    db.prepare('UPDATE followups SET is_done = ?, completed_at = ? WHERE id = ?').run(
      isDone,
      completedAt,
      id
    );

    return res.json({ ok: true });
  });

  // 10. Coming Soon Notify List
  router.get('/notify', (_req: AuthenticatedRequest, res: Response) => {
    const signups = db
      .prepare('SELECT id, email, hospital, modules_json, created_at FROM waitlist_signups ORDER BY created_at DESC LIMIT 500')
      .all()
      .map((r: Record<string, unknown>) => ({
        id: r.id,
        email: r.email,
        hospital: r.hospital,
        modules: JSON.parse(String(r.modules_json || '[]')),
        created_at: r.created_at,
      }));
    return res.json({ ok: true, signups });
  });

  router.get('/notify/export', requireRoles('Owner', 'Manager'), (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const rows = db
      .prepare('SELECT id, email, hospital, modules_json, created_at FROM waitlist_signups ORDER BY created_at DESC')
      .all() as { id: string; email: string; hospital: string; modules_json: string; created_at: string }[];

    const headers = ['ID', 'Email', 'Hospital', 'Modules Selected', 'Signed Up (IST)'];
    const lines = [
      headers.map(csvSafeCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.email,
          r.hospital,
          (JSON.parse(r.modules_json || '[]') as string[]).join('; '),
          formatIstDateTime(new Date(r.created_at)),
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'EXPORT_WAITLIST_CSV',
      details: `Exported ${rows.length} waitlist signups`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sunmedx-notify-list-${formatIstDate()}.csv"`
    );
    return res.send(lines.join('\n'));
  });

  // 11. Editable Email Templates
  router.get('/templates', (_req: AuthenticatedRequest, res: Response) => {
    const templates = db.prepare('SELECT * FROM email_templates ORDER BY template_key ASC').all();
    return res.json({ ok: true, templates });
  });

  router.put('/templates/:key', requireRoles('Owner', 'Manager'), requireNotReadOnly, (req: AuthenticatedRequest, res: Response) => {
    const user = req.adminUser!;
    const key = cleanStr(req.params.key, 40);
    if (!VALID_TEMPLATE_KEYS.has(key)) {
      return res.status(400).json({ ok: false, error: 'Invalid template key.' });
    }
    const subject = cleanStr(req.body?.subject, 240);
    const body = cleanStr(req.body?.body, 4000);
    if (!subject || !body) {
      return res.status(400).json({ ok: false, error: 'Subject and body are required.' });
    }

    db.prepare(
      'UPDATE email_templates SET subject = ?, body = ?, updated_by = ?, updated_at = ? WHERE template_key = ?'
    ).run(subject, body, user.name, new Date().toISOString(), key);

    writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: 'TEMPLATE_UPDATED',
      targetType: 'email_template',
      targetId: key,
    });

    return res.json({ ok: true });
  });

  // 12. User Management & Audit Logs (Owner only)
  router.get('/users', requireOwnerRole, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, name, email, role, must_change_password, is_active, totp_enabled,
                app_access_grants_json, sso_provider, sso_subject, created_at, updated_at
         FROM admin_users ORDER BY created_at ASC`
      )
      .all() as Record<string, unknown>[];
    const users = rows.map((u) => {
      let grants: string[] = [];
      try {
        grants = JSON.parse(String(u.app_access_grants_json || '[]'));
      } catch {
        grants = [];
      }
      return {
        ...u,
        totp_enabled: Number(u.totp_enabled || 0) === 1,
        app_access_grants: Array.isArray(grants) ? grants : [],
      };
    });
    return res.json({ ok: true, users });
  });

  router.post('/users', requireOwnerRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.adminUser!;
    const name = cleanStr(req.body?.name, 100);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const role = cleanStr(req.body?.role, 20) as AdminRole;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const appAccessGrants = Array.isArray(req.body?.appAccessGrants)
      ? req.body.appAccessGrants.map((s: unknown) => cleanStr(s, 60)).filter(Boolean)
      : [];
    const ssoProvider = cleanStr(req.body?.ssoProvider, 60);
    const ssoSubject = cleanStr(req.body?.ssoSubject, 160);

    if (name.length < 2) {
      return res.status(400).json({ ok: false, error: 'Name is required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: 'Valid email is required.' });
    }
    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({ ok: false, error: 'Role must be Owner, Manager, Team, or Read-only.' });
    }
    if (password.length < 10) {
      return res.status(400).json({ ok: false, error: 'Initial password must be at least 10 characters.' });
    }

    const exists = db.prepare('SELECT id FROM admin_users WHERE email = ?').get(email);
    if (exists) {
      return res.status(409).json({ ok: false, error: 'A user with this email already exists.' });
    }

    const id = `USR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO admin_users (
        id, name, email, password_hash, role, must_change_password, is_active,
        totp_secret, totp_enabled, app_access_grants_json, sso_provider, sso_subject, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 1, '', 0, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      email,
      hashPassword(password),
      role,
      JSON.stringify(appAccessGrants),
      ssoProvider,
      ssoSubject,
      now,
      now
    );

    writeAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'USER_CREATED',
      targetType: 'admin_user',
      targetId: id,
      details: `${email} (${role})`,
    });

    return res.json({ ok: true, id });
  });

  router.patch('/users/:id', requireOwnerRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.adminUser!;
    const id = cleanStr(req.params.id, 60);
    const existing = db.prepare('SELECT * FROM admin_users WHERE id = ?').get(id) as
      | {
          id: string;
          email: string;
          role: AdminRole;
          is_active: number;
          app_access_grants_json: string;
          sso_provider: string;
          sso_subject: string;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ ok: false, error: 'User not found.' });
    }
    if (id === actor.id && req.body?.isActive === false) {
      return res.status(400).json({ ok: false, error: 'You cannot deactivate your own account.' });
    }

    const requestedRole = cleanStr(req.body?.role, 20) as AdminRole;
    const nextRole = VALID_ROLES.has(requestedRole) ? requestedRole : existing.role;
    const nextActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : existing.is_active;
    const nextGrants = Array.isArray(req.body?.appAccessGrants)
      ? JSON.stringify(req.body.appAccessGrants.map((s: unknown) => cleanStr(s, 60)).filter(Boolean))
      : existing.app_access_grants_json || '[]';
    const nextSsoProvider =
      typeof req.body?.ssoProvider === 'string'
        ? cleanStr(req.body.ssoProvider, 60)
        : existing.sso_provider || '';
    const nextSsoSubject =
      typeof req.body?.ssoSubject === 'string'
        ? cleanStr(req.body.ssoSubject, 160)
        : existing.sso_subject || '';

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE admin_users
       SET role = ?, is_active = ?, app_access_grants_json = ?, sso_provider = ?, sso_subject = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextRole, nextActive, nextGrants, nextSsoProvider, nextSsoSubject, now, id);

    if (typeof req.body?.resetPassword === 'string' && req.body.resetPassword.length >= 10) {
      db.prepare(
        'UPDATE admin_users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?'
      ).run(hashPassword(req.body.resetPassword), now, id);
    }

    if (req.body?.resetTotp === true) {
      db.prepare(
        "UPDATE admin_users SET totp_secret = '', totp_enabled = 0, updated_at = ? WHERE id = ?"
      ).run(now, id);
    }

    writeAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'USER_UPDATED',
      targetType: 'admin_user',
      targetId: id,
      details: `${existing.email} -> role=${nextRole}, active=${nextActive}`,
    });

    return res.json({ ok: true });
  });

  router.post('/users/:id/unlock', requireOwnerRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.adminUser!;
    const id = cleanStr(req.params.id, 60);
    const existing = db.prepare('SELECT id, email FROM admin_users WHERE id = ?').get(id) as
      | { id: string; email: string }
      | undefined;

    if (!existing) {
      return res.status(404).json({ ok: false, error: 'User not found.' });
    }

    db.prepare('DELETE FROM login_attempts WHERE attempt_key = ?').run(
      `email:${existing.email.toLowerCase()}`
    );

    writeAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'USER_UNLOCKED',
      targetType: 'admin_user',
      targetId: id,
      details: `Cleared login lockout for ${existing.email}`,
    });

    return res.json({ ok: true });
  });

  router.get('/audit-logs', requireOwnerRole, (_req: AuthenticatedRequest, res: Response) => {
    const logs = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200')
      .all();
    return res.json({ ok: true, logs });
  });

  // 13. Settings / Portal Status (never leaks secrets — booleans only)
  router.get('/settings', (_req: AuthenticatedRequest, res: Response) => {
    const isSet = (name: string) => Boolean(process.env[name]?.trim());
    return res.json({
      ok: true,
      config: {
        emailProvider: isSet('BREVO_API_KEY')
          ? 'Brevo'
          : isSet('RESEND_API_KEY')
          ? 'Resend'
          : 'Not configured',
        leadAlertConfigured: isSet('LEAD_ALERT_TO_EMAIL'),
        connectConfigured: isSet('CONNECT_API_URL') && isSet('CONNECT_API_KEY'),
        demoSeedingEnabled: process.env.SEED_DEMO === 'true',
        sessionTimeoutHours: 8,
        lockoutPolicy: '5 failed attempts = 15 minutes lockout',
        envStatus: {
          ADMIN_EMAIL: isSet('ADMIN_EMAIL'),
          ADMIN_PASSWORD: isSet('ADMIN_PASSWORD'),
          SESSION_SECRET: isSet('SESSION_SECRET'),
          CONNECT_API_URL: isSet('CONNECT_API_URL'),
          CONNECT_API_KEY: isSet('CONNECT_API_KEY'),
          BREVO_API_KEY: isSet('BREVO_API_KEY'),
          RESEND_API_KEY: isSet('RESEND_API_KEY'),
          LEAD_ALERT_TO_EMAIL: isSet('LEAD_ALERT_TO_EMAIL'),
          LEAD_ALERT_FROM_EMAIL: isSet('LEAD_ALERT_FROM_EMAIL'),
          SEED_DEMO: isSet('SEED_DEMO'),
          VITE_FIREBASE_API_KEY: isSet('VITE_FIREBASE_API_KEY'),
          VITE_FIREBASE_AUTH_DOMAIN: isSet('VITE_FIREBASE_AUTH_DOMAIN'),
          VITE_FIREBASE_PROJECT_ID: isSet('VITE_FIREBASE_PROJECT_ID'),
          VITE_FIREBASE_STORAGE_BUCKET: isSet('VITE_FIREBASE_STORAGE_BUCKET'),
          VITE_FIREBASE_MESSAGING_SENDER_ID: isSet('VITE_FIREBASE_MESSAGING_SENDER_ID'),
          VITE_FIREBASE_APP_ID: isSet('VITE_FIREBASE_APP_ID'),
          VITE_FIREBASE_FIRESTORE_DATABASE_ID: isSet('VITE_FIREBASE_FIRESTORE_DATABASE_ID'),
        },
      },
    });
  });

  return router;
}

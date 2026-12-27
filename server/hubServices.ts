import crypto from 'node:crypto';
import { db, formatIstDateTime } from './db.ts';
import { escapeHtml, sendTransactionalEmail } from './email.ts';

const PRIVATE_IP_RE =
  /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/;

export function isSafeExternalUrl(rawUrl: string): { ok: boolean; parsed?: URL; reason?: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, reason: 'URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    PRIVATE_IP_RE.test(host)
  ) {
    return { ok: false, reason: 'Private, loopback, and metadata addresses are blocked.' };
  }
  return { ok: true, parsed };
}

export function getBusinessSettings(): {
  brand_name: string;
  legal_entity: string;
  gst_number: string;
  address: string;
  phone: string;
  email: string;
  billing_email: string;
  jurisdiction: string;
  support_hours: string;
  updated_at: string;
  updated_by: string;
} {
  const row = db
    .prepare('SELECT * FROM business_settings WHERE id = 1')
    .get() as
    | {
        brand_name: string;
        legal_entity: string;
        gst_number: string;
        address: string;
        phone: string;
        email: string;
        billing_email: string;
        jurisdiction: string;
        support_hours: string;
        updated_at: string;
        updated_by: string;
      }
    | undefined;

  if (row) return row;

  return {
    brand_name: 'SunMedX',
    legal_entity: 'R K Enterprises',
    gst_number: '[GSTIN NUMBER]',
    address: '[REGISTERED OFFICE ADDRESS, CITY, STATE, PIN CODE]',
    phone: '[PHONE / WHATSAPP NUMBER]',
    email: '[CONTACT EMAIL ADDRESS]',
    billing_email: '[BILLING EMAIL ADDRESS]',
    jurisdiction: '[CITY, STATE JURISDICTION]',
    support_hours: 'Mon–Sat 10:00 AM–6:00 PM IST',
    updated_at: new Date().toISOString(),
    updated_by: 'system',
  };
}

export type WebhookEventType = 'lead.created' | 'customer.created' | 'app.status_changed';

export function signWebhookPayload(secret: string, timestampSec: string, rawBody: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
}

export function verifyWebhookSignature(
  secret: string,
  timestampSec: string,
  rawBody: string,
  providedSigHeader: string,
  maxSkewSeconds = 300
): { valid: boolean; reason?: string } {
  const ts = Number(timestampSec);
  if (!Number.isFinite(ts) || ts <= 0) {
    return { valid: false, reason: 'Invalid timestamp.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > maxSkewSeconds) {
    return { valid: false, reason: 'Timestamp outside allowed window.' };
  }
  const providedHex = providedSigHeader.replace(/^sha256=/i, '').trim();
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return { valid: false, reason: 'Malformed signature.' };
  }
  const expectedHex = signWebhookPayload(secret, timestampSec, rawBody);
  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Signature mismatch.' };
  }
  return { valid: true };
}

export async function emitWebhookEvent(
  event: WebhookEventType,
  data: Record<string, unknown>
): Promise<number> {
  const hooks = db
    .prepare('SELECT id, app_slug, url, events_json, secret FROM app_webhooks WHERE is_active = 1')
    .all() as {
    id: string;
    app_slug: string;
    url: string;
    events_json: string;
    secret: string;
  }[];

  let dispatched = 0;
  const now = new Date();
  const timestampSec = String(Math.floor(now.getTime() / 1000));
  const rawBody = JSON.stringify({
    event,
    timestamp: Number(timestampSec),
    istTime: formatIstDateTime(now),
    data,
  });

  for (const hook of hooks) {
    let events: string[] = [];
    try {
      events = JSON.parse(hook.events_json || '[]');
    } catch {
      events = [];
    }
    if (!events.includes(event)) continue;

    const urlCheck = isSafeExternalUrl(hook.url);
    const logId = `WHL-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    if (!urlCheck.ok || !urlCheck.parsed) {
      db.prepare(`
        INSERT INTO webhook_logs (id, webhook_id, app_slug, event, target_url, status_code, response_summary, ok, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, 0, ?)
      `).run(logId, hook.id, hook.app_slug, event, hook.url, urlCheck.reason || 'Unsafe URL', now.toISOString());
      continue;
    }

    const sig = signWebhookPayload(hook.secret, timestampSec, rawBody);
    let statusCode = 0;
    let summary = '';
    let ok = 0;

    try {
      const resp = await fetch(urlCheck.parsed.toString(), {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          'X-SunMedX-Event': event,
          'X-SunMedX-Timestamp': timestampSec,
          'X-SunMedX-Signature': `sha256=${sig}`,
        },
        body: rawBody,
      });
      statusCode = resp.status;
      ok = resp.ok ? 1 : 0;
      const text = await resp.text().catch(() => '');
      summary = text.slice(0, 240) || resp.statusText;
      dispatched++;
    } catch (err) {
      summary = err instanceof Error ? err.message.slice(0, 240) : 'Delivery failed';
    }

    db.prepare(`
      INSERT INTO webhook_logs (id, webhook_id, app_slug, event, target_url, status_code, response_summary, ok, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(logId, hook.id, hook.app_slug, event, hook.url, statusCode, summary, ok, new Date().toISOString());
  }

  return dispatched;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function generateAppApiKey(appSlug: string): {
  rawKey: string;
  keyHash: string;
  keyPrefix: string;
} {
  const safeSlug = appSlug.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'app';
  const rawKey = `smx_live_${safeSlug}_${crypto.randomBytes(18).toString('hex')}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: rawKey.slice(0, 20),
  };
}

export function verifyAppApiKey(rawKey: string): { id: string; app_slug: string; label: string } | null {
  if (!rawKey || !rawKey.startsWith('smx_live_')) return null;
  const candidateHash = hashApiKey(rawKey);
  const rows = db
    .prepare('SELECT id, app_slug, label, key_hash FROM app_api_keys WHERE revoked_at = \'\'')
    .all() as { id: string; app_slug: string; label: string; key_hash: string }[];

  const candBuf = Buffer.from(candidateHash, 'hex');
  for (const row of rows) {
    const storedBuf = Buffer.from(row.key_hash, 'hex');
    if (storedBuf.length === candBuf.length && crypto.timingSafeEqual(storedBuf, candBuf)) {
      db.prepare('UPDATE app_api_keys SET last_used_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        row.id
      );
      return { id: row.id, app_slug: row.app_slug, label: row.label };
    }
  }
  return null;
}

export async function sendViaConnect(params: {
  channel: 'email' | 'whatsapp' | 'sms';
  to: string;
  subject?: string;
  body: string;
}): Promise<{ sent: boolean; provider: string; error?: string }> {
  const connectUrl = process.env.CONNECT_API_URL?.trim();
  const connectKey = process.env.CONNECT_API_KEY?.trim();

  if (connectUrl && connectKey) {
    const urlCheck = isSafeExternalUrl(connectUrl);
    if (!urlCheck.ok || !urlCheck.parsed) {
      return {
        sent: false,
        provider: 'connect_invalid_url',
        error: urlCheck.reason || 'CONNECT_API_URL is invalid.',
      };
    }
    try {
      const endpoint = `${urlCheck.parsed.toString().replace(/\/+$/, '')}/messages`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${connectKey}`,
          'X-API-Key': connectKey,
        },
        body: JSON.stringify({
          channel: params.channel,
          to: params.to,
          subject: params.subject || '',
          body: params.body,
        }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return {
          sent: false,
          provider: 'connect_error',
          error: `Connect API returned ${resp.status}: ${text.slice(0, 160)}`,
        };
      }
      return { sent: true, provider: 'connect' };
    } catch (err) {
      return {
        sent: false,
        provider: 'connect_error',
        error: err instanceof Error ? err.message : 'Unable to reach Connect API.',
      };
    }
  }

  // Fallback for email only via existing Brevo/Resend configuration
  if (params.channel === 'email') {
    const brevoOrResendSet = Boolean(
      process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()
    );
    if (brevoOrResendSet) {
      const settings = getBusinessSettings();
      const html = `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px;">
          <div style="border-bottom: 3px solid #1F1F6B; padding-bottom: 10px; margin-bottom: 14px;">
            <strong style="color: #1F1F6B;">${escapeHtml(settings.brand_name)}</strong>
          </div>
          <p style="white-space: pre-wrap; line-height: 1.6;">${escapeHtml(params.body)}</p>
          <p style="margin-top: 18px; font-size: 12px; color: #64748b;">
            ${escapeHtml(settings.brand_name)} is a brand of ${escapeHtml(settings.legal_entity)} · ${escapeHtml(settings.support_hours)}
          </p>
        </div>
      `;
      try {
        const res = await sendTransactionalEmail({
          to: params.to,
          subject: params.subject || `${settings.brand_name} Update`,
          html,
          text: params.body,
        });
        return { sent: res.sent, provider: res.provider };
      } catch (err) {
        return {
          sent: false,
          provider: 'email_error',
          error: err instanceof Error ? err.message : 'Email provider failed.',
        };
      }
    }
  }

  const channelLabel =
    params.channel === 'whatsapp' ? 'WhatsApp' : params.channel === 'sms' ? 'SMS' : 'Email';
  return {
    sent: false,
    provider: 'unconfigured',
    error: `${channelLabel} channel is not configured. Set CONNECT_API_URL and CONNECT_API_KEY${params.channel === 'email' ? ' (or BREVO_API_KEY / RESEND_API_KEY)' : ''} in environment variables.`,
  };
}

let healthTimer: NodeJS.Timeout | null = null;
const TEN_MINUTES_MS = 10 * 60 * 1000;

export async function runHealthCheckForApp(appRow: {
  id: string;
  name: string;
  slug: string;
  url: string;
  status: string;
  down_since: string;
  last_alert_sent_at: string;
}): Promise<{ status: string; responseTimeMs: number | null; message: string }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const baseUrl = (appRow.url || '').trim().replace(/\/+$/, '');

  if (!baseUrl) {
    db.prepare(`
      UPDATE app_registry
      SET health_status = 'unconfigured', last_health_check_at = ?, response_time_ms = NULL, updated_at = ?
      WHERE id = ?
    `).run(nowIso, nowIso, appRow.id);
    return { status: 'unconfigured', responseTimeMs: null, message: 'No URL configured' };
  }

  const checkUrl = `${baseUrl}/health`;
  const urlCheck = isSafeExternalUrl(checkUrl);
  if (!urlCheck.ok || !urlCheck.parsed) {
    db.prepare(`
      UPDATE app_registry
      SET health_status = 'blocked', last_health_check_at = ?, response_time_ms = NULL, updated_at = ?
      WHERE id = ?
    `).run(nowIso, nowIso, appRow.id);
    return { status: 'blocked', responseTimeMs: null, message: urlCheck.reason || 'Blocked URL' };
  }

  const startedAt = Date.now();
  let status = 'down';
  let statusCode = 0;
  let responseTimeMs: number | null = null;
  let message = '';

  try {
    const resp = await fetch(urlCheck.parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'SunMedX-Hub-HealthCheck/1.0' },
    });
    responseTimeMs = Date.now() - startedAt;
    statusCode = resp.status;
    if (resp.status >= 200 && resp.status < 400) {
      status = 'up';
      message = `HTTP ${resp.status}`;
    } else {
      status = 'down';
      message = `HTTP ${resp.status}`;
    }
  } catch (err) {
    responseTimeMs = Date.now() - startedAt;
    status = 'down';
    message = err instanceof Error ? err.message.slice(0, 160) : 'Connection failed';
  }

  const checkId = `HC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  db.prepare(`
    INSERT INTO health_checks (id, app_id, app_slug, status, status_code, response_time_ms, message, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(checkId, appRow.id, appRow.slug, status, statusCode, responseTimeMs, message, nowIso);

  let nextDownSince = appRow.down_since || '';
  let nextLastAlert = appRow.last_alert_sent_at || '';

  if (status === 'up') {
    nextDownSince = '';
    nextLastAlert = '';
  } else if (!nextDownSince) {
    nextDownSince = nowIso;
  }

  // Alert Owner by email when app has been down for >= 10 minutes
  if (status === 'down' && nextDownSince && !nextLastAlert) {
    const downMs = Date.now() - new Date(nextDownSince).getTime();
    if (downMs >= TEN_MINUTES_MS) {
      const ownerRow = db
        .prepare("SELECT email FROM admin_users WHERE role = 'Owner' AND is_active = 1 ORDER BY created_at ASC LIMIT 1")
        .get() as { email: string } | undefined;
      const recipient = (process.env.LEAD_ALERT_TO_EMAIL?.trim() || ownerRow?.email || '').trim();
      if (recipient) {
        const settings = getBusinessSettings();
        const html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px;">
            <h2 style="color: #D9232D;">${escapeHtml(settings.brand_name)} Alert: ${escapeHtml(appRow.name)} Down</h2>
            <p><strong>App:</strong> ${escapeHtml(appRow.name)} (${escapeHtml(appRow.slug)})</p>
            <p><strong>Endpoint:</strong> ${escapeHtml(checkUrl)}</p>
            <p><strong>Down since:</strong> ${escapeHtml(formatIstDateTime(new Date(nextDownSince)))}</p>
            <p><strong>Last response:</strong> ${escapeHtml(message)}</p>
          </div>
        `;
        try {
          await sendTransactionalEmail({
            to: recipient,
            subject: `[${settings.brand_name} Alert] ${appRow.name} down for 10+ minutes`,
            html,
            text: `${appRow.name} (${checkUrl}) has been down since ${formatIstDateTime(new Date(nextDownSince))}. Last response: ${message}`,
          });
        } catch (err) {
          console.error('Downtime alert email failed:', err);
        }
        nextLastAlert = nowIso;
      }
    }
  }

  db.prepare(`
    UPDATE app_registry
    SET health_status = ?, last_health_check_at = ?, response_time_ms = ?, down_since = ?, last_alert_sent_at = ?, updated_at = ?
    WHERE id = ?
  `).run(status, nowIso, responseTimeMs, nextDownSince, nextLastAlert, nowIso, appRow.id);

  // Prune old check rows keeping latest 500
  db.prepare(`
    DELETE FROM health_checks
    WHERE id NOT IN (SELECT id FROM health_checks ORDER BY checked_at DESC LIMIT 500)
  `).run();

  return { status, responseTimeMs, message };
}

export async function runAllHealthChecks(): Promise<
  { id: string; slug: string; name: string; status: string; responseTimeMs: number | null; message: string }[]
> {
  const apps = db
    .prepare('SELECT id, name, slug, url, status, down_since, last_alert_sent_at FROM app_registry ORDER BY sort_order ASC')
    .all() as {
    id: string;
    name: string;
    slug: string;
    url: string;
    status: string;
    down_since: string;
    last_alert_sent_at: string;
  }[];

  const results = [];
  for (const appRow of apps) {
    if (!appRow.url.trim()) continue;
    const res = await runHealthCheckForApp(appRow);
    results.push({ id: appRow.id, slug: appRow.slug, name: appRow.name, ...res });
  }
  return results;
}

export function startHealthCheckScheduler(): void {
  if (healthTimer) return;
  // Every 2 minutes; skip immediate burst at startup to keep boot snappy
  healthTimer = setInterval(() => {
    runAllHealthChecks().catch((err) => console.error('Scheduled health check failed:', err));
  }, 2 * 60 * 1000);
  if (typeof healthTimer.unref === 'function') {
    healthTimer.unref();
  }
}

import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, formatIstDateTime, initDatabase } from './server/db.ts';
import { getClientIp } from './server/auth.ts';
import { escapeHtml, sendEnquiryAcknowledgement, sendTransactionalEmail } from './server/email.ts';
import { createAdminRouter } from './server/adminRoutes.ts';
import {
  emitWebhookEvent,
  getBusinessSettings,
  startHealthCheckScheduler,
  verifyAppApiKey,
  verifyWebhookSignature,
} from './server/hubServices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Initialize persistent SQLite schema, default templates, optional env Owner, and optional SEED_DEMO
initDatabase();
startHealthCheckScheduler();

// Sliding-window in-memory IP rate limiter for public forms (max 6 submissions per 15 minutes per IP)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 6;
const rateBuckets = new Map<string, number[]>();

function isPublicRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return false;
}

const ALLOWED_ENQUIRY_TYPES = new Set([
  'Spares',
  'Consumables',
  'Equipment',
  'AMC-CMC',
  'Procurement advice',
  'CMMS demo',
]);

const ALLOWED_WAITLIST_MODULES = new Set([
  'Free NABH Equipment Readiness Checker',
  'SunMedX Academy',
  'SunMedX Lite',
  'Contract & AMC Tracker',
]);

const ALLOWED_FILE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_FILE_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Please upload PDF, PNG, JPG, CSV, or XLSX (max 5 MB).'));
    }
  },
});

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'sunmedx-portal' });
  });

  // Public read-only Hub endpoints (no PII, non-hidden apps only, published content only)
  app.get('/api/public/settings', (_req: Request, res: Response) => {
    const s = getBusinessSettings();
    return res.json({
      ok: true,
      settings: {
        brand_name: s.brand_name,
        legal_entity: s.legal_entity,
        gst_number: s.gst_number,
        address: s.address,
        phone: s.phone,
        email: s.email,
        billing_email: s.billing_email,
        jurisdiction: s.jurisdiction,
        support_hours: s.support_hours,
        updated_at: s.updated_at,
      },
    });
  });

  app.get('/api/public/apps', (_req: Request, res: Response) => {
    const apps = db
      .prepare(
        `SELECT id, name, slug, tagline, short_description, url, icon, category, status, sort_order, launch_note
         FROM app_registry
         WHERE status != 'Hidden'
         ORDER BY sort_order ASC, name ASC`
      )
      .all();
    return res.json({ ok: true, apps });
  });

  app.get('/api/public/content', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT slug, content_type, title, version_number, body_json, last_updated, published_at
         FROM content_versions
         WHERE status = 'published'`
      )
      .all() as {
      slug: string;
      content_type: string;
      title: string;
      version_number: number;
      body_json: string;
      last_updated: string;
      published_at: string;
    }[];

    const content: Record<string, unknown> = {};
    for (const r of rows) {
      let body: unknown = [];
      try {
        body = JSON.parse(r.body_json || '[]');
      } catch {
        body = [];
      }
      content[r.slug] = {
        slug: r.slug,
        content_type: r.content_type,
        title: r.title,
        version_number: r.version_number,
        body,
        last_updated: r.last_updated,
        published_at: r.published_at,
      };
    }
    return res.json({ ok: true, content });
  });

  // Inter-App API v1 (per-app API key via X-API-Key; no shared database access)
  const requireInterAppKey = (req: Request, res: Response, next: express.NextFunction) => {
    const apiKey = String(req.headers['x-api-key'] || '').trim();
    const match = verifyAppApiKey(apiKey);
    if (!match) {
      return res.status(401).json({ ok: false, error: 'Valid X-API-Key required.' });
    }
    (req as Request & { appAuth?: typeof match }).appAuth = match;
    return next();
  };

  app.get('/api/v1/apps', requireInterAppKey, (_req: Request, res: Response) => {
    const apps = db
      .prepare('SELECT id, name, slug, tagline, url, category, status, sort_order, launch_note FROM app_registry ORDER BY sort_order ASC')
      .all();
    return res.json({ ok: true, apps });
  });

  app.get('/api/v1/leads/:id', requireInterAppKey, (req: Request, res: Response) => {
    const id = cleanStr(req.params.id, 60);
    const lead = db
      .prepare(
        'SELECT id, hospital, contact_name, email, phone, enquiry_type, stage, customer_id, created_at FROM leads WHERE id = ?'
      )
      .get(id);
    if (!lead) return res.status(404).json({ ok: false, error: 'Lead not found.' });
    return res.json({ ok: true, lead });
  });

  app.get('/api/v1/customers/:id', requireInterAppKey, (req: Request, res: Response) => {
    const id = cleanStr(req.params.id, 60);
    const customer = db
      .prepare(
        'SELECT id, organisation, primary_email, primary_phone, city, source, apps_enabled_json, created_at FROM customers WHERE id = ?'
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    return res.json({
      ok: true,
      customer: {
        ...customer,
        apps_enabled: JSON.parse(String(customer.apps_enabled_json || '[]')),
      },
    });
  });

  app.post('/api/v1/webhooks/verify', (req: Request, res: Response) => {
    const secret = cleanStr(req.body?.secret, 200);
    const timestamp = cleanStr(req.body?.timestamp, 40);
    const rawBody = typeof req.body?.rawBody === 'string' ? req.body.rawBody : '';
    const signature = cleanStr(req.body?.signature, 160);
    if (!secret || !timestamp || !rawBody || !signature) {
      return res.status(400).json({ ok: false, error: 'secret, timestamp, rawBody, and signature are required.' });
    }
    const valid = verifyWebhookSignature(secret, timestamp, rawBody, signature);
    return res.json({ ok: true, valid });
  });

  // Mount private authenticated Admin API
  app.use('/api/admin', createAdminRouter());

  // Public Enquiry Submission
  app.post('/api/enquiries', (req: Request, res: Response) => {
    upload.single('attachment')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const message = uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload.';
        return res.status(400).json({ ok: false, error: message });
      }

      try {
        const honeypot = cleanStr(req.body?.websiteUrl, 120);
        if (honeypot.length > 0) {
          return res.status(400).json({ ok: false, error: 'Submission rejected.' });
        }

        const ip = getClientIp(req);
        if (isPublicRateLimited(ip)) {
          return res.status(429).json({
            ok: false,
            error: 'Too many requests from this network. Please wait a few minutes before submitting again.',
          });
        }

        const hospital = cleanStr(req.body?.hospital, 160);
        const contactName = cleanStr(req.body?.contactName, 120);
        const role = cleanStr(req.body?.role, 100);
        const phone = cleanStr(req.body?.phone, 30);
        const email = cleanStr(req.body?.email, 160);
        const rawEnquiryType = cleanStr(req.body?.enquiryType, 40);
        const deviceMake = cleanStr(req.body?.deviceMake, 120);
        const modelAndQuantity = cleanStr(req.body?.modelAndQuantity, 200);
        const requiredByDate = cleanStr(req.body?.requiredByDate, 20);
        const deliveryCity = cleanStr(req.body?.deliveryCity, 100);
        const message = cleanStr(req.body?.message, 2500);
        const sourcePage = cleanStr(req.body?.sourcePage, 80) || 'Portal';
        const referenceId =
          cleanStr(req.body?.referenceId, 40) || `SMX-${Date.now().toString(36).toUpperCase()}`;

        if (hospital.length < 2) {
          return res.status(400).json({ ok: false, error: 'Please enter the hospital or clinic name.' });
        }
        if (contactName.length < 2) {
          return res.status(400).json({ ok: false, error: 'Please enter a contact name.' });
        }
        if (phone.replace(/\D/g, '').length < 7) {
          return res.status(400).json({ ok: false, error: 'Please enter a valid phone or WhatsApp number.' });
        }
        if (!isValidEmail(email)) {
          return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        }
        if (!ALLOWED_ENQUIRY_TYPES.has(rawEnquiryType)) {
          return res.status(400).json({ ok: false, error: 'Please select a valid enquiry type.' });
        }

        // Tag Contact page submissions with type "General" unless explicitly booked as CMMS demo
        const storedEnquiryType =
          sourcePage === 'Contact' && rawEnquiryType !== 'CMMS demo' ? 'General' : rawEnquiryType;

        const file = req.file;
        const safeFilename = file ? path.basename(file.originalname).slice(0, 180) : '';

        // Duplicate detection by email or last 10 digits of phone
        const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
        const dupRow = db
          .prepare(
            `SELECT id FROM leads
             WHERE stage != 'Archived'
               AND (LOWER(email) = LOWER(?) OR (LENGTH(?) >= 7 AND phone LIKE ?))
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(email, normalizedPhone, `%${normalizedPhone}`) as { id: string } | undefined;

        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO leads (
            id, hospital, contact_name, role, phone, email, enquiry_type, device_make,
            model_and_quantity, required_by_date, delivery_city, message, attachment_name,
            attachment_mime, attachment_data, source_page, stage, duplicate_of_id,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?, ?)
        `).run(
          referenceId,
          hospital,
          contactName,
          role,
          phone,
          email,
          storedEnquiryType,
          deviceMake,
          modelAndQuantity,
          requiredByDate,
          deliveryCity,
          message,
          safeFilename,
          file?.mimetype || '',
          file ? file.buffer : null,
          sourcePage,
          dupRow?.id || '',
          now,
          now
        );

        // 1. Send alert email to LEAD_ALERT_TO_EMAIL
        const biz = getBusinessSettings();
        const alertTo = process.env.LEAD_ALERT_TO_EMAIL?.trim() || '';
        const alertHtml = `
          <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 640px;">
            <h2 style="color: #1F1F6B; margin-bottom: 8px;">New ${escapeHtml(biz.brand_name)} Portal Enquiry (${escapeHtml(referenceId)})</h2>
            <p style="color: #475569; margin-top: 0;">Received at ${escapeHtml(formatIstDateTime())} from <strong>${escapeHtml(sourcePage)}</strong>${dupRow ? ` · <strong>Possible duplicate of ${escapeHtml(dupRow.id)}</strong>` : ''}</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Enquiry Type</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(storedEnquiryType)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Hospital</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(hospital)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Contact Name</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(contactName)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Role</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(role || '-')}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Phone / WhatsApp</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(phone)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Email</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(email)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Device Make</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(deviceMake || '-')}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Model & Quantity</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(modelAndQuantity || '-')}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Required By (DD-MM-YYYY)</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(requiredByDate || '-')}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Delivery City</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(deliveryCity || '-')}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Attachment</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(safeFilename || 'None')}</td></tr>
            </table>
            <div style="margin-top: 16px; padding: 12px; background: #f8fafc; border: 1px solid #e2e8f0;">
              <strong>Message:</strong><br />
              <p style="white-space: pre-wrap; margin: 6px 0 0 0;">${escapeHtml(message || 'No additional notes.')}</p>
            </div>
          </div>
        `;

        let alertResult = { sent: false, provider: 'none' };
        if (alertTo) {
          try {
            alertResult = await sendTransactionalEmail({
              to: alertTo,
              subject: `[${biz.brand_name} Enquiry] ${storedEnquiryType} - ${hospital} (${referenceId})`,
              html: alertHtml,
              replyTo: email,
              attachment: file
                ? {
                    filename: safeFilename,
                    contentBase64: file.buffer.toString('base64'),
                    contentType: file.mimetype,
                  }
                : undefined,
            });
          } catch (mailError) {
            console.error('Lead alert email failed:', mailError);
          }
        }

        // 2. Send acknowledgement email to submitter & log it on the lead
        await sendEnquiryAcknowledgement({
          id: referenceId,
          hospital,
          contactName,
          email,
          enquiryType: storedEnquiryType,
          modelAndQuantity,
        });

        // 3. Emit signed lead.created webhook to subscribed apps
        emitWebhookEvent('lead.created', {
          id: referenceId,
          hospital,
          contactName,
          email,
          phone,
          enquiryType: storedEnquiryType,
          deliveryCity,
          sourcePage,
          duplicateOfId: dupRow?.id || '',
          createdAt: now,
        }).catch(() => {});

        return res.json({
          ok: true,
          referenceId,
          attachmentName: safeFilename,
          emailDispatched: alertResult.sent,
        });
      } catch (err) {
        console.error('Enquiry route error:', err);
        return res
          .status(500)
          .json({ ok: false, error: 'Unable to process your enquiry right now. Please try again.' });
      }
    });
  });

  // Public Coming Soon Waitlist Submission
  app.post('/api/waitlist', async (req: Request, res: Response) => {
    try {
      const honeypot = cleanStr(req.body?.websiteUrl, 120);
      if (honeypot.length > 0) {
        return res.status(400).json({ ok: false, error: 'Submission rejected.' });
      }

      const ip = getClientIp(req);
      if (isPublicRateLimited(ip)) {
        return res.status(429).json({
          ok: false,
          error: 'Too many requests from this network. Please wait a few minutes before submitting again.',
        });
      }

      const email = cleanStr(req.body?.email, 160);
      const hospital = cleanStr(req.body?.hospital, 160);
      const appSlug = cleanStr(req.body?.appSlug, 60).toLowerCase().replace(/[^a-z0-9-]+/g, '');
      const hasConsent = req.body?.consent === undefined ? true : Boolean(req.body.consent);
      const rawModules = Array.isArray(req.body?.modules) ? req.body.modules : [];
      const modules = rawModules
        .map((m: unknown) => cleanStr(m, 80))
        .filter((m: string) => ALLOWED_WAITLIST_MODULES.has(m))
        .slice(0, 6);

      if (!isValidEmail(email)) {
        return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      }
      if (!hasConsent) {
        return res.status(400).json({
          ok: false,
          error: 'Please tick the consent box to receive launch notifications.',
        });
      }

      let resolvedAppName = '';
      if (appSlug) {
        const appRow = db
          .prepare("SELECT name, slug FROM app_registry WHERE slug = ? AND status != 'Hidden'")
          .get(appSlug) as { name: string; slug: string } | undefined;
        if (!appRow) {
          return res.status(400).json({ ok: false, error: 'Selected digital solution was not found.' });
        }
        resolvedAppName = appRow.name;
        if (modules.length === 0) {
          modules.push(appRow.name);
        }
      }

      if (modules.length === 0) {
        return res
          .status(400)
          .json({ ok: false, error: 'Select at least one upcoming offering to be notified about.' });
      }

      const id = `WL-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      db.prepare(`
        INSERT INTO waitlist_signups (id, email, hospital, app_slug, modules_json, consent, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        email,
        hospital,
        appSlug,
        JSON.stringify(modules),
        hasConsent ? 1 : 0,
        new Date().toISOString()
      );

      const alertTo = process.env.LEAD_ALERT_TO_EMAIL?.trim() || '';
      const html = `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px;">
          <h2 style="color: #1F1F6B;">SunMedX Coming Soon Notification Signup</h2>
          <p>Received at ${escapeHtml(formatIstDateTime())}</p>
          <p><strong>Email:</strong> ${escapeHtml(email)}</p>
          <p><strong>Hospital / Clinic:</strong> ${escapeHtml(hospital || '-')}</p>
          ${resolvedAppName ? `<p><strong>App:</strong> ${escapeHtml(resolvedAppName)}</p>` : ''}
          <p><strong>Consent recorded:</strong> ${hasConsent ? 'Yes' : 'No'}</p>
          <p><strong>Selected modules:</strong></p>
          <ul>${modules.map((m: string) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
        </div>
      `;

      let emailResult = { sent: false, provider: 'none' };
      if (alertTo) {
        try {
          emailResult = await sendTransactionalEmail({
            to: alertTo,
            subject: `[SunMedX Waitlist] ${email}`,
            html,
            replyTo: email,
          });
        } catch (mailError) {
          console.error('Waitlist email alert failed:', mailError);
        }
      }

      return res.json({
        ok: true,
        modules,
        emailDispatched: emailResult.sent,
      });
    } catch (err) {
      console.error('Waitlist route error:', err);
      return res.status(500).json({ ok: false, error: 'Unable to save notification request right now.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SunMedX Business Portal server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();

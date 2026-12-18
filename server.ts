import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Sliding-window in-memory IP rate limiter (max 6 submissions per 15 minutes per IP)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 6;
const rateBuckets = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface EmailDispatchOptions {
  subject: string;
  html: string;
  replyTo?: string;
  attachment?: {
    filename: string;
    contentBase64: string;
    contentType: string;
  };
}

async function sendLeadAlertEmail(opts: EmailDispatchOptions): Promise<{ sent: boolean; provider: string }> {
  const toEmail = process.env.LEAD_ALERT_TO_EMAIL?.trim();
  const fromEmail = process.env.LEAD_ALERT_FROM_EMAIL?.trim() || 'portal@sunmedx.com';
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (!toEmail) {
    return { sent: false, provider: 'none' };
  }

  if (brevoKey) {
    const body: Record<string, unknown> = {
      sender: { name: 'SunMedX Business Portal', email: fromEmail },
      to: [{ email: toEmail }],
      subject: opts.subject,
      htmlContent: opts.html,
    };
    if (opts.replyTo) {
      body.replyTo = { email: opts.replyTo };
    }
    if (opts.attachment) {
      body.attachment = [
        {
          name: opts.attachment.filename,
          content: opts.attachment.contentBase64,
        },
      ];
    }

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Brevo API error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    return { sent: true, provider: 'brevo' };
  }

  if (resendKey) {
    const body: Record<string, unknown> = {
      from: `SunMedX Business Portal <${fromEmail}>`,
      to: [toEmail],
      subject: opts.subject,
      html: opts.html,
    };
    if (opts.replyTo) {
      body.reply_to = opts.replyTo;
    }
    if (opts.attachment) {
      body.attachments = [
        {
          filename: opts.attachment.filename,
          content: opts.attachment.contentBase64,
        },
      ];
    }

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Resend API error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    return { sent: true, provider: 'resend' };
  }

  return { sent: false, provider: 'unconfigured' };
}

function formatIstTimestamp(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date()) + ' IST';
}

async function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'sunmedx-portal' });
  });

  app.post('/api/enquiries', (req: Request, res: Response) => {
    upload.single('attachment')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const message = uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload.';
        return res.status(400).json({ ok: false, error: message });
      }

      try {
        // Honeypot check (bots typically populate hidden fields)
        const honeypot = cleanStr(req.body?.websiteUrl, 120);
        if (honeypot.length > 0) {
          return res.status(400).json({ ok: false, error: 'Submission rejected.' });
        }

        const ip = getClientIp(req);
        if (isRateLimited(ip)) {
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
        const enquiryType = cleanStr(req.body?.enquiryType, 40);
        const deviceMake = cleanStr(req.body?.deviceMake, 120);
        const modelAndQuantity = cleanStr(req.body?.modelAndQuantity, 200);
        const requiredByDate = cleanStr(req.body?.requiredByDate, 20);
        const deliveryCity = cleanStr(req.body?.deliveryCity, 100);
        const message = cleanStr(req.body?.message, 2500);
        const sourcePage = cleanStr(req.body?.sourcePage, 80) || 'Portal';
        const referenceId = cleanStr(req.body?.referenceId, 40) || `SMX-${Date.now().toString(36).toUpperCase()}`;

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
        if (!ALLOWED_ENQUIRY_TYPES.has(enquiryType)) {
          return res.status(400).json({ ok: false, error: 'Please select a valid enquiry type.' });
        }

        const file = req.file;
        const safeFilename = file ? path.basename(file.originalname).slice(0, 180) : '';

        const html = `
          <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 640px;">
            <h2 style="color: #1F1F6B; margin-bottom: 8px;">New SunMedX Portal Enquiry (${escapeHtml(referenceId)})</h2>
            <p style="color: #475569; margin-top: 0;">Received at ${escapeHtml(formatIstTimestamp())} from <strong>${escapeHtml(sourcePage)}</strong></p>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Enquiry Type</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(enquiryType)}</td></tr>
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

        let emailResult = { sent: false, provider: 'none' };
        try {
          emailResult = await sendLeadAlertEmail({
            subject: `[SunMedX Enquiry] ${enquiryType} - ${hospital} (${referenceId})`,
            html,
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
          console.error('Lead email alert failed:', mailError);
        }

        return res.json({
          ok: true,
          referenceId,
          attachmentName: safeFilename,
          emailDispatched: emailResult.sent,
        });
      } catch (err) {
        console.error('Enquiry route error:', err);
        return res.status(500).json({ ok: false, error: 'Unable to process your enquiry right now. Please try again.' });
      }
    });
  });

  app.post('/api/waitlist', async (req: Request, res: Response) => {
    try {
      const honeypot = cleanStr(req.body?.websiteUrl, 120);
      if (honeypot.length > 0) {
        return res.status(400).json({ ok: false, error: 'Submission rejected.' });
      }

      const ip = getClientIp(req);
      if (isRateLimited(ip)) {
        return res.status(429).json({
          ok: false,
          error: 'Too many requests from this network. Please wait a few minutes before submitting again.',
        });
      }

      const email = cleanStr(req.body?.email, 160);
      const hospital = cleanStr(req.body?.hospital, 160);
      const rawModules = Array.isArray(req.body?.modules) ? req.body.modules : [];
      const modules = rawModules
        .map((m: unknown) => cleanStr(m, 80))
        .filter((m: string) => ALLOWED_WAITLIST_MODULES.has(m))
        .slice(0, 4);

      if (!isValidEmail(email)) {
        return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      }
      if (modules.length === 0) {
        return res.status(400).json({ ok: false, error: 'Select at least one upcoming offering to be notified about.' });
      }

      const html = `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px;">
          <h2 style="color: #1F1F6B;">SunMedX Coming Soon Notification Signup</h2>
          <p>Received at ${escapeHtml(formatIstTimestamp())}</p>
          <p><strong>Email:</strong> ${escapeHtml(email)}</p>
          <p><strong>Hospital / Clinic:</strong> ${escapeHtml(hospital || '-')}</p>
          <p><strong>Selected modules:</strong></p>
          <ul>${modules.map((m: string) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
        </div>
      `;

      let emailResult = { sent: false, provider: 'none' };
      try {
        emailResult = await sendLeadAlertEmail({
          subject: `[SunMedX Waitlist] ${email}`,
          html,
          replyTo: email,
        });
      } catch (mailError) {
        console.error('Waitlist email alert failed:', mailError);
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

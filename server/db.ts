import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sunmedx.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function formatIstDateTime(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}:${get('second')} IST`;
}

export function formatIstDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}-${get('month')}-${get('year')}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Owner', 'Team')),
      must_change_password INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      attempt_key TEXT PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      last_attempt_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      hospital TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      enquiry_type TEXT NOT NULL,
      device_make TEXT NOT NULL DEFAULT '',
      model_and_quantity TEXT NOT NULL DEFAULT '',
      required_by_date TEXT NOT NULL DEFAULT '',
      delivery_city TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      attachment_mime TEXT NOT NULL DEFAULT '',
      attachment_data BLOB,
      source_page TEXT NOT NULL DEFAULT 'Portal',
      stage TEXT NOT NULL DEFAULT 'New' CHECK (stage IN ('New', 'Contacted', 'Quote Sent', 'Negotiation', 'Won', 'Lost', 'Archived')),
      lost_reason TEXT NOT NULL DEFAULT '',
      owner_id TEXT NOT NULL DEFAULT '',
      owner_name TEXT NOT NULL DEFAULT '',
      quote_amount REAL NOT NULL DEFAULT 0,
      next_followup_at TEXT NOT NULL DEFAULT '',
      first_contacted_at TEXT NOT NULL DEFAULT '',
      duplicate_of_id TEXT NOT NULL DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage);
    CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
    CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone);
    CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);

    CREATE TABLE IF NOT EXISTS lead_notes (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      hospital TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      delivery_city TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      validity_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Sent', 'Accepted', 'Rejected')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS followups (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      title TEXT NOT NULL,
      due_date TEXT NOT NULL,
      due_time TEXT NOT NULL DEFAULT '11:00',
      due_iso TEXT NOT NULL,
      assigned_to TEXT NOT NULL DEFAULT '',
      reminder_note TEXT NOT NULL DEFAULT '',
      is_done INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_templates (
      template_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      to_email TEXT NOT NULL,
      template_key TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      provider TEXT NOT NULL,
      sent_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS waitlist_signups (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      hospital TEXT NOT NULL DEFAULT '',
      modules_json TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ist_time TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  seedDefaultEmailTemplates();
  bootstrapInitialAdminFromEnv();
  seedDemoDataIfEnabled();
}

function seedDefaultEmailTemplates(): void {
  const now = new Date().toISOString();
  const defaults = [
    {
      template_key: 'acknowledgement',
      name: 'Enquiry Acknowledgement',
      subject: 'We received your SunMedX enquiry ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nThank you for reaching out to SunMedX on behalf of {{hospital}} regarding {{enquiryType}}.\n\nWe have logged your request under reference {{referenceId}}. We will reply within one working day.\n\nOur support hours are Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
    },
    {
      template_key: 'quote_followup',
      name: 'Quote Follow-up',
      subject: 'Following up on your SunMedX quote ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nWe are writing to follow up on the quotation shared for {{hospital}} ({{modelAndQuantity}}).\n\nPlease let us know if your biomedical engineering or procurement team needs any clarifications or updated delivery timelines.\n\nRegards,\nSunMedX Team',
    },
    {
      template_key: 'thank_you_won',
      name: 'Thank You After Won',
      subject: 'Thank you for partnering with SunMedX ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nThank you for confirming your engagement with SunMedX for {{hospital}}.\n\nOur biomedical team is preparing your schedule and next steps, and will stay in touch during Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
    },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO email_templates (template_key, name, subject, body, updated_by, updated_at)
    VALUES (?, ?, ?, ?, 'system', ?)
  `);
  for (const tpl of defaults) {
    stmt.run(tpl.template_key, tpl.name, tpl.subject, tpl.body, now);
  }
}

function bootstrapInitialAdminFromEnv(): void {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!adminEmail || !adminPassword) return;

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const id = `USR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const hash = hashPassword(adminPassword);

  db.prepare(`
    INSERT INTO admin_users (id, name, email, password_hash, role, must_change_password, is_active, created_at, updated_at)
    VALUES (?, 'Primary Owner', ?, ?, 'Owner', 1, 1, ?, ?)
  `).run(id, adminEmail, hash, now, now);

  console.log(`Initialized first Owner account from ADMIN_EMAIL (${adminEmail}) with forced password change.`);
}

function seedDemoDataIfEnabled(): void {
  if (process.env.SEED_DEMO !== 'true') return;

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM leads').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const nowMs = Date.now();
  const hoursAgo = (h: number) => new Date(nowMs - h * 3600 * 1000).toISOString();
  const todayDdMmYyyy = formatIstDate(new Date(nowMs));
  const tomorrowDdMmYyyy = formatIstDate(new Date(nowMs + 24 * 3600 * 1000));
  const yesterdayIso = new Date(nowMs - 24 * 3600 * 1000).toISOString();
  const tomorrowIso = new Date(nowMs + 24 * 3600 * 1000).toISOString();

  const demoLeads = [
    {
      id: 'SMX-DEMO-1001',
      hospital: 'Sahyadri Medical Centre',
      contact_name: 'Dr. Ramesh Kulkarni',
      role: 'BME Head',
      phone: '+91 9822011223',
      email: 'bme@sahyadricare.example.in',
      enquiry_type: 'Spares',
      device_make: 'Philips',
      model_and_quantity: 'IntelliVue MP20 SpO2 cables, 6 units',
      required_by_date: tomorrowDdMmYyyy,
      delivery_city: 'Pune',
      message: 'Need compatible 9-pin SpO2 adapter cables for ICU beds.',
      source_page: 'Spares & Consumables',
      stage: 'New',
      quote_amount: 0,
      created_at: hoursAgo(52),
      first_contacted_at: '',
    },
    {
      id: 'SMX-DEMO-1002',
      hospital: 'Deccan Heart Institute',
      contact_name: 'Anjali Deshmukh',
      role: 'Quality Manager',
      phone: '+91 9845099881',
      email: 'quality@deccanheart.example.in',
      enquiry_type: 'CMMS demo',
      device_make: 'Multi-vendor',
      model_and_quantity: '320 biomedical assets',
      required_by_date: todayDdMmYyyy,
      delivery_city: 'Hyderabad',
      message: 'Preparing for NABH 6th Edition assessment next quarter.',
      source_page: 'Solutions',
      stage: 'Quote Sent',
      quote_amount: 420000,
      created_at: hoursAgo(190),
      first_contacted_at: hoursAgo(180),
    },
    {
      id: 'SMX-DEMO-1003',
      hospital: 'Kaveri Children Hospital',
      contact_name: 'Suresh Iyer',
      role: 'Hospital Administrator',
      phone: '+91 9880144552',
      email: 'admin@kaverichildren.example.in',
      enquiry_type: 'AMC-CMC',
      device_make: 'Drager',
      model_and_quantity: 'Babylog ventilators, 4 units',
      required_by_date: tomorrowDdMmYyyy,
      delivery_city: 'Bengaluru',
      message: 'Seeking CMC coverage with quarterly preventive visits.',
      source_page: 'AMC / CMC',
      stage: 'Won',
      quote_amount: 265000,
      created_at: hoursAgo(140),
      first_contacted_at: hoursAgo(132),
    },
    {
      id: 'SMX-DEMO-1004',
      hospital: 'Narmada Multispecialty',
      contact_name: 'Vikram Joshi',
      role: 'Procurement Lead',
      phone: '+91 9826077112',
      email: 'purchase@narmadahospital.example.in',
      enquiry_type: 'General',
      device_make: 'Mindray',
      model_and_quantity: 'OT expansion 12-bed setup',
      required_by_date: tomorrowDdMmYyyy,
      delivery_city: 'Indore',
      message: 'Looking for independent vendor comparison and tender spec review.',
      source_page: 'Contact',
      stage: 'Contacted',
      quote_amount: 150000,
      created_at: hoursAgo(30),
      first_contacted_at: hoursAgo(20),
    },
  ];

  const insertLead = db.prepare(`
    INSERT INTO leads (
      id, hospital, contact_name, role, phone, email, enquiry_type, device_make,
      model_and_quantity, required_by_date, delivery_city, message, source_page,
      stage, quote_amount, first_contacted_at, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const lead of demoLeads) {
    insertLead.run(
      lead.id,
      lead.hospital,
      lead.contact_name,
      lead.role,
      lead.phone,
      lead.email,
      lead.enquiry_type,
      lead.device_make,
      lead.model_and_quantity,
      lead.required_by_date,
      lead.delivery_city,
      lead.message,
      lead.source_page,
      lead.stage,
      lead.quote_amount,
      lead.first_contacted_at,
      lead.created_at,
      lead.created_at
    );
  }

  db.prepare(`
    INSERT INTO followups (id, lead_id, title, due_date, due_time, due_iso, assigned_to, reminder_note, is_done, created_by, created_at)
    VALUES ('FU-DEMO-1', 'SMX-DEMO-1002', 'Follow up on Professional CMMS quote', ?, '11:30', ?, 'Primary Owner', 'Confirm onboarding schedule', 0, 'system', ?)
  `).run(todayDdMmYyyy, yesterdayIso, hoursAgo(40));

  db.prepare(`
    INSERT INTO followups (id, lead_id, title, due_date, due_time, due_iso, assigned_to, reminder_note, is_done, created_by, created_at)
    VALUES ('FU-DEMO-2', 'SMX-DEMO-1004', 'Share tender spec checklist', ?, '15:00', ?, 'Primary Owner', 'Send consultancy scope note', 0, 'system', ?)
  `).run(tomorrowDdMmYyyy, tomorrowIso, hoursAgo(12));

  db.prepare(`
    INSERT INTO quotes (id, lead_id, hospital, contact_name, delivery_city, items_json, subtotal, gst_amount, total_amount, validity_date, status, notes, created_by, created_at, updated_at)
    VALUES ('QT-DEMO-001', 'SMX-DEMO-1002', 'Deccan Heart Institute', 'Anjali Deshmukh', 'Hyderabad', ?, 420000, 75600, 495600, ?, 'Sent', 'Annual Professional Plan + GST 18%', 'system', ?, ?)
  `).run(
    JSON.stringify([{ description: 'SunMedX CMMS Dashboard - Professional Annual Plan (up to 500 assets)', quantity: 1, unitPrice: 420000 }]),
    tomorrowDdMmYyyy,
    hoursAgo(180),
    hoursAgo(180)
  );
}

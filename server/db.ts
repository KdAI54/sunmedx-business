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

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateAdminUsersRoleConstraint(): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'admin_users'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql) return;
  if (row.sql.includes("'Manager'") && row.sql.includes("'Read-only'")) {
    return;
  }

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec(`
      CREATE TABLE admin_users_new (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('Owner', 'Manager', 'Team', 'Read-only')),
        must_change_password INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        totp_secret TEXT NOT NULL DEFAULT '',
        totp_enabled INTEGER NOT NULL DEFAULT 0,
        sso_subject TEXT NOT NULL DEFAULT '',
        sso_provider TEXT NOT NULL DEFAULT '',
        app_access_grants_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO admin_users_new (id, name, email, password_hash, role, must_change_password, is_active, created_at, updated_at)
      SELECT id, name, email, password_hash, role, must_change_password, is_active, created_at, updated_at FROM admin_users;
      DROP TABLE admin_users;
      ALTER TABLE admin_users_new RENAME TO admin_users;
    `);
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Owner', 'Manager', 'Team', 'Read-only')),
      must_change_password INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      totp_secret TEXT NOT NULL DEFAULT '',
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      sso_subject TEXT NOT NULL DEFAULT '',
      sso_provider TEXT NOT NULL DEFAULT '',
      app_access_grants_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      attempt_key TEXT PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      last_attempt_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      brand_name TEXT NOT NULL,
      legal_entity TEXT NOT NULL,
      gst_number TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      billing_email TEXT NOT NULL DEFAULT '',
      jurisdiction TEXT NOT NULL DEFAULT '',
      support_hours TEXT NOT NULL DEFAULT 'Mon–Sat 10:00 AM–6:00 PM IST',
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_registry (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      tagline TEXT NOT NULL DEFAULT '',
      short_description TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'activity',
      category TEXT NOT NULL DEFAULT 'Digital Portal',
      status TEXT NOT NULL DEFAULT 'Coming Soon' CHECK (status IN ('Live', 'Beta', 'Coming Soon', 'Hidden')),
      sort_order INTEGER NOT NULL DEFAULT 10,
      launch_note TEXT NOT NULL DEFAULT '',
      health_status TEXT NOT NULL DEFAULT 'unknown',
      last_health_check_at TEXT NOT NULL DEFAULT '',
      response_time_ms INTEGER,
      down_since TEXT NOT NULL DEFAULT '',
      last_alert_sent_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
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
      consent_email INTEGER NOT NULL DEFAULT 1,
      consent_whatsapp INTEGER NOT NULL DEFAULT 0,
      consent_sms INTEGER NOT NULL DEFAULT 0,
      customer_id TEXT NOT NULL DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage);
    CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
    CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone);
    CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      organisation TEXT NOT NULL,
      contacts_json TEXT NOT NULL DEFAULT '[]',
      primary_email TEXT NOT NULL DEFAULT '',
      primary_phone TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'Direct',
      apps_enabled_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      linked_lead_ids_json TEXT NOT NULL DEFAULT '[]',
      consent_email INTEGER NOT NULL DEFAULT 1,
      consent_whatsapp INTEGER NOT NULL DEFAULT 0,
      consent_sms INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(primary_email);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(primary_phone);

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
      channel TEXT NOT NULL DEFAULT 'email',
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

    CREATE TABLE IF NOT EXISTS message_logs (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('lead', 'customer')),
      entity_id TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
      recipient TEXT NOT NULL,
      template_key TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      body_preview TEXT NOT NULL,
      status TEXT NOT NULL,
      provider TEXT NOT NULL,
      error_message TEXT NOT NULL DEFAULT '',
      sent_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_message_logs_entity ON message_logs(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS waitlist_signups (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      hospital TEXT NOT NULL DEFAULT '',
      app_slug TEXT NOT NULL DEFAULT '',
      modules_json TEXT NOT NULL,
      consent INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS health_checks (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      app_slug TEXT NOT NULL,
      status TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 0,
      response_time_ms INTEGER,
      message TEXT NOT NULL DEFAULT '',
      checked_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_health_checks_app ON health_checks(app_id, checked_at DESC);

    CREATE TABLE IF NOT EXISTS app_api_keys (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      app_slug TEXT NOT NULL,
      label TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      last_used_at TEXT NOT NULL DEFAULT '',
      revoked_at TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_webhooks (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      app_slug TEXT NOT NULL,
      url TEXT NOT NULL,
      events_json TEXT NOT NULL,
      secret TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id TEXT PRIMARY KEY,
      webhook_id TEXT NOT NULL,
      app_slug TEXT NOT NULL,
      event TEXT NOT NULL,
      target_url TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 0,
      response_summary TEXT NOT NULL DEFAULT '',
      ok INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_versions (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      content_type TEXT NOT NULL CHECK (content_type IN ('pricing', 'faq', 'policy')),
      title TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
      body_json TEXT NOT NULL,
      last_updated TEXT NOT NULL,
      created_by TEXT NOT NULL,
      published_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      published_at TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_content_slug ON content_versions(slug, version_number DESC);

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

  // Safe migrations for pre-existing databases
  migrateAdminUsersRoleConstraint();
  ensureColumn('admin_users', 'totp_secret', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('admin_users', 'totp_enabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('admin_users', 'sso_subject', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('admin_users', 'sso_provider', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('admin_users', 'app_access_grants_json', "TEXT NOT NULL DEFAULT '[]'");

  ensureColumn('leads', 'consent_email', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('leads', 'consent_whatsapp', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('leads', 'consent_sms', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('leads', 'customer_id', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('email_templates', 'channel', "TEXT NOT NULL DEFAULT 'email'");

  ensureColumn('waitlist_signups', 'app_slug', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('waitlist_signups', 'consent', 'INTEGER NOT NULL DEFAULT 1');

  seedBusinessSettings();
  seedAppRegistry();
  seedDefaultEmailTemplates();
  seedDefaultContentVersions();
  bootstrapInitialAdminFromEnv();
  seedDemoDataIfEnabled();
}

function seedBusinessSettings(): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO business_settings (
      id, brand_name, legal_entity, gst_number, address, phone, email, billing_email, jurisdiction, support_hours, updated_by, updated_at
    ) VALUES (
      1, 'SunMedX', 'R K Enterprises', '[GSTIN NUMBER]',
      '[REGISTERED OFFICE ADDRESS, CITY, STATE, PIN CODE]',
      '[PHONE / WHATSAPP NUMBER]', '[CONTACT EMAIL ADDRESS]',
      '[BILLING EMAIL ADDRESS]', '[CITY, STATE JURISDICTION]',
      'Mon–Sat 10:00 AM–6:00 PM IST', 'system', ?
    )
  `).run(now);
}

function seedAppRegistry(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM app_registry').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const apps = [
    {
      id: 'APP-CMMS',
      name: 'CMMS',
      slug: 'cmms',
      tagline: 'Hospital Biomedical Equipment & NABH Portal',
      short_description:
        'Equipment register, preventive maintenance, calibration, call log, work orders and CAPA records for hospital BME teams.',
      url: 'https://cmms.sunmedx.com',
      icon: 'activity',
      category: 'Digital Portal',
      status: 'Live',
      sort_order: 1,
      launch_note: '',
    },
    {
      id: 'APP-CONNECT',
      name: 'Connect',
      slug: 'connect',
      tagline: 'Centralised Email, WhatsApp & SMS Relay',
      short_description: 'Internal consent-first messaging bridge for outreach and alert delivery.',
      url: '',
      icon: 'message-square',
      category: 'Internal Hub',
      status: 'Hidden',
      sort_order: 2,
      launch_note: 'Internal hub service',
    },
    {
      id: 'APP-ACADEMY',
      name: 'Academy',
      slug: 'academy',
      tagline: 'Learning Portal for Biomedical Teams',
      short_description:
        'Structured training tracks and practical resources for hospital biomedical engineering teams.',
      url: '',
      icon: 'graduation-cap',
      category: 'Training',
      status: 'Coming Soon',
      sort_order: 3,
      launch_note: 'Join the notify list for launch updates.',
    },
    {
      id: 'APP-COLAB',
      name: 'Colab',
      slug: 'colab',
      tagline: 'Multi-Site BME Collaboration',
      short_description:
        'Coordination workspace connecting biomedical teams across hospital departments and sites.',
      url: '',
      icon: 'users',
      category: 'Collaboration',
      status: 'Coming Soon',
      sort_order: 4,
      launch_note: 'Join the notify list for launch updates.',
    },
    {
      id: 'APP-CALIBRATION',
      name: 'Calibration & Training',
      slug: 'calibration-training',
      tagline: 'Calibration Records & Staff Competency',
      short_description:
        'Calibration scheduling, certificate tracking and staff competency records for hospital labs.',
      url: '',
      icon: 'gauge',
      category: 'Compliance',
      status: 'Coming Soon',
      sort_order: 5,
      launch_note: 'Join the notify list for launch updates.',
    },
  ];

  const stmt = db.prepare(`
    INSERT INTO app_registry (
      id, name, slug, tagline, short_description, url, icon, category, status, sort_order, launch_note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const a of apps) {
    stmt.run(
      a.id,
      a.name,
      a.slug,
      a.tagline,
      a.short_description,
      a.url,
      a.icon,
      a.category,
      a.status,
      a.sort_order,
      a.launch_note,
      now,
      now
    );
  }
}

function seedDefaultEmailTemplates(): void {
  const now = new Date().toISOString();
  const defaults = [
    {
      template_key: 'acknowledgement',
      name: 'Enquiry Acknowledgement',
      channel: 'email',
      subject: 'We received your SunMedX enquiry ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nThank you for reaching out to SunMedX on behalf of {{hospital}} regarding {{enquiryType}}.\n\nWe have logged your request under reference {{referenceId}}. We will reply within one working day.\n\nOur support hours are Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
    },
    {
      template_key: 'quote_followup',
      name: 'Quote Follow-up',
      channel: 'email',
      subject: 'Following up on your SunMedX quote ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nWe are writing to follow up on the quotation shared for {{hospital}} ({{modelAndQuantity}}).\n\nPlease let us know if your biomedical engineering or procurement team needs any clarifications or updated delivery timelines.\n\nRegards,\nSunMedX Team',
    },
    {
      template_key: 'thank_you_won',
      name: 'Thank You After Won',
      channel: 'email',
      subject: 'Thank you for partnering with SunMedX ({{referenceId}})',
      body:
        'Dear {{contactName}},\n\nThank you for confirming your engagement with SunMedX for {{hospital}}.\n\nOur biomedical team is preparing your schedule and next steps, and will stay in touch during Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
    },
    {
      template_key: 'whatsapp_intro',
      name: 'WhatsApp Introduction',
      channel: 'whatsapp',
      subject: 'WhatsApp Follow-up',
      body:
        'Hello {{contactName}}, greetings from SunMedX regarding {{hospital}} (Ref: {{referenceId}}). Please reply here if you would like to discuss your requirement.',
    },
    {
      template_key: 'sms_reminder',
      name: 'SMS Quick Reminder',
      channel: 'sms',
      subject: 'SMS Reminder',
      body:
        'SunMedX: Following up on ref {{referenceId}} for {{hospital}}. Support Mon-Sat 10 AM-6 PM IST.',
    },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO email_templates (template_key, name, channel, subject, body, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, 'system', ?)
  `);
  for (const tpl of defaults) {
    stmt.run(tpl.template_key, tpl.name, tpl.channel, tpl.subject, tpl.body, now);
  }
}

function seedDefaultContentVersions(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM content_versions').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const today = formatIstDate(new Date());

  const initialItems = [
    {
      id: 'CNT-PRICING-V1',
      slug: 'pricing',
      content_type: 'pricing',
      title: 'CMMS Annual Plans (INR)',
      body: [
        {
          name: 'Starter',
          price: 'Rs 1,80,000',
          period: '/year',
          limits: 'Up to 100 assets · 5 users',
          summary: 'For smaller hospitals and day-care centres building a structured BME register.',
          highlights: [
            'Up to 100 biomedical assets',
            '5 team user accounts',
            'Equipment register, PM & calibration logs',
            'NABH 6th Edition evidence pack export',
          ],
          featured: false,
        },
        {
          name: 'Professional',
          price: 'Rs 4,20,000',
          period: '/year',
          limits: 'Up to 500 assets · 20 users',
          summary:
            'For mid-to-large multispecialty hospitals running full in-house and vendor maintenance.',
          highlights: [
            'Up to 500 biomedical assets',
            '20 team user accounts',
            'Call log, work orders, CAPA & AMC/CMC tracking',
            'NABH 6th Edition evidence pack export',
          ],
          featured: true,
        },
        {
          name: 'Enterprise',
          price: 'Custom',
          period: '',
          limits: 'Unlimited assets & users · Multiple sites',
          summary:
            'For hospital groups and multi-city healthcare networks needing centralised oversight.',
          highlights: [
            'Unlimited biomedical assets and users',
            'Multiple hospital sites under one portal',
            'Role-based access across group BME teams',
            'Dedicated onboarding and data migration support',
          ],
          featured: false,
        },
      ],
    },
    {
      id: 'CNT-FAQ-V1',
      slug: 'faqs',
      content_type: 'faq',
      title: 'Frequently Asked Questions',
      body: [
        {
          question: 'How fast do you respond to enquiries?',
          answer: 'We reply within one working day during support hours (Mon–Sat, 10:00 AM–6:00 PM IST).',
        },
        {
          question: 'Are prices inclusive of GST?',
          answer: 'Published annual plan prices are stated in INR exclusive of 18% GST and one-time onboarding fees.',
        },
        {
          question: 'Can we request a live demo before committing?',
          answer: 'Yes. Use the enquiry form to book a live walkthrough or request a 14-day sandbox trial.',
        },
      ],
    },
    {
      id: 'CNT-PRIVACY-V1',
      slug: 'privacy-policy',
      content_type: 'policy',
      title: 'Privacy Policy',
      body: [
        {
          heading: '1. Who We Are',
          text: 'This Privacy Policy explains how {{legal_entity}} ("{{brand_name}}", "we", "our") collects, uses, and protects information submitted through the {{brand_name}} business portal. Our registered office is located at {{address}} (GSTIN: {{gst_number}}).',
        },
        {
          heading: '2. Information We Collect',
          text: 'When you submit an enquiry, demo request, or Coming Soon notification request, we collect the business contact details you provide: hospital or clinic name, contact name, role, phone or WhatsApp number, email address, delivery city, equipment model details, and optional uploaded attachments.',
        },
        {
          heading: '3. How We Use Your Information',
          text: 'We use your details solely to respond to your enquiry within one working day, prepare written quotes for spares, consumables, AMC/CMC contracts, or procurement advice, schedule CMMS dashboard demonstrations, or send launch notifications you explicitly selected.',
        },
        {
          heading: '4. Data Sharing & Storage',
          text: 'We do not sell or rent hospital contact records. Enquiry records are stored in access-controlled database collections and transmitted over encrypted connections to send internal email alerts to our biomedical team.',
        },
        {
          heading: '5. Retention & Your Rights',
          text: 'You may request access, correction, or deletion of your enquiry contact details at any time by writing to {{email}} during support hours ({{support_hours}}).',
        },
      ],
    },
    {
      id: 'CNT-TERMS-V1',
      slug: 'terms-and-conditions',
      content_type: 'policy',
      title: 'Terms & Conditions',
      body: [
        {
          heading: '1. Portal Scope',
          text: 'The {{brand_name}} business portal is operated by {{legal_entity}} ({{address}}, GSTIN: {{gst_number}}). By accessing this portal, you agree to these Terms & Conditions on behalf of your hospital or organisation.',
        },
        {
          heading: '2. Quote-Based Services',
          text: 'All biomedical spares, consumables, AMC/CMC maintenance agreements, procurement consultancy engagements, and annual {{brand_name}} CMMS dashboard subscriptions are offered on a quote and formal purchase order basis. This portal does not process online checkout or automated payment collection.',
        },
        {
          heading: '3. Pricing & Taxes',
          text: 'Published annual portal plans are stated in INR exclusive of 18% GST and applicable one-time onboarding fees. Written commercial quotes specify validity dates, payment milestones, and applicable GST breakdown.',
        },
        {
          heading: '4. Equipment Compatibility & Advisory',
          text: 'Spares and consumables are supplied for or compatible with specified hospital equipment models as stated in each formal quotation. Procurement advice and readiness tools support hospital biomedical engineering teams and do not constitute formal accreditation outcomes.',
        },
        {
          heading: '5. Governing Law',
          text: 'These Terms & Conditions are governed by the laws of India and subject to the courts in {{jurisdiction}}. Billing queries are resolved within 7 working days via {{billing_email}}.',
        },
      ],
    },
    {
      id: 'CNT-REFUND-V1',
      slug: 'refund-policy',
      content_type: 'policy',
      title: 'Refund & Cancellation Policy',
      body: [
        {
          heading: '1. Quote-Based Orders',
          text: 'Orders with {{legal_entity}} are confirmed only upon written acceptance of a quotation or issuance of a hospital Purchase Order (PO). No online payments are processed on this portal.',
        },
        {
          heading: '2. Cancellation Before Dispatch or Onboarding',
          text: 'Spares and consumables orders may be cancelled prior to dispatch by emailing {{email}} with your quote or PO reference number. Custom-sourced items already procured against a confirmed PO are subject to actual vendor cancellation charges.',
        },
        {
          heading: '3. Annual Portal Subscriptions & Contracts',
          text: 'For annual {{brand_name}} CMMS dashboard subscriptions and AMC/CMC contracts, cancellation and pro-rata refund terms are governed by the signed commercial agreement. One-time onboarding fees are non-refundable once onboarding work has started.',
        },
        {
          heading: '4. Billing Disputes & Refund Timelines',
          text: 'Billing queries are reviewed and resolved within 7 working days. Approved refunds are credited back to the hospital designated bank account via NEFT/RTGS within 7 to 10 working days of approval. Contact {{billing_email}} or {{phone}} ({{support_hours}}).',
        },
      ],
    },
    {
      id: 'CNT-SHIPPING-V1',
      slug: 'shipping-policy',
      content_type: 'policy',
      title: 'Shipping, Delivery & Returns Policy',
      body: [
        {
          heading: '1. Dispatch & Delivery Coverage',
          text: '{{legal_entity}} ships biomedical spares and consumables across India from our dispatch partners to the delivery address specified on your hospital Purchase Order. Estimated lead times are confirmed on each written quote before order confirmation.',
        },
        {
          heading: '2. Inspection Upon Receipt',
          text: 'Hospital stores or biomedical teams should inspect outer packaging and part labels upon delivery and report transit damage, short shipment, or mismatch within 48 hours of receipt to {{email}} with clear photographs and the delivery challan number.',
        },
        {
          heading: '3. Returns & Replacements',
          text: 'Unused spares or consumables supplied against an incorrect match or transit defect may be returned in unopened original packaging within 7 calendar days of delivery after receiving a Return Authorisation reference from our team. Opened sterile consumables cannot be returned unless defective upon arrival.',
        },
        {
          heading: '4. Support Contact',
          text: 'For dispatch updates or return authorisations, reach us at {{email}} or {{phone}} during {{support_hours}}.',
        },
      ],
    },
  ];

  const stmt = db.prepare(`
    INSERT INTO content_versions (
      id, slug, content_type, title, version_number, status, body_json, last_updated, created_by, published_by, created_at, published_at
    ) VALUES (?, ?, ?, ?, 1, 'published', ?, ?, 'system', 'system', ?, ?)
  `);
  for (const item of initialItems) {
    stmt.run(
      item.id,
      item.slug,
      item.content_type,
      item.title,
      JSON.stringify(item.body),
      today,
      now,
      now
    );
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
    INSERT INTO admin_users (
      id, name, email, password_hash, role, must_change_password, is_active,
      totp_secret, totp_enabled, app_access_grants_json, created_at, updated_at
    ) VALUES (?, 'Primary Owner', ?, ?, 'Owner', 1, 1, '', 0, '["cmms","connect","academy","colab","calibration-training"]', ?, ?)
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
      stage, quote_amount, first_contacted_at, consent_email, consent_whatsapp, consent_sms, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, 1, ?, ?)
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
    INSERT OR IGNORE INTO customers (
      id, organisation, contacts_json, primary_email, primary_phone, city, source,
      apps_enabled_json, notes, linked_lead_ids_json, consent_email, consent_whatsapp, consent_sms, is_demo, created_at, updated_at
    ) VALUES (
      'CUS-DEMO-1001', 'Kaveri Children Hospital', ?, 'admin@kaverichildren.example.in', '+91 9880144552', 'Bengaluru',
      'Lead SMX-DEMO-1003', '["cmms"]', 'Converted demo Won lead', '["SMX-DEMO-1003"]', 1, 1, 0, 1, ?, ?
    )
  `).run(
    JSON.stringify([{ name: 'Suresh Iyer', role: 'Hospital Administrator', email: 'admin@kaverichildren.example.in', phone: '+91 9880144552' }]),
    hoursAgo(100),
    hoursAgo(100)
  );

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

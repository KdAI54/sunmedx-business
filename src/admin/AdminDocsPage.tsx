import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  Printer,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { AdminRole } from './adminApi';

type DocSectionId = 'register' | 'activities' | 'scope' | 'roles' | 'reference';

interface SectionDef {
  id: DocSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SECTIONS: SectionDef[] = [
  { id: 'register', label: 'How to Register an App', icon: Wrench },
  { id: 'activities', label: 'All Admin Activities', icon: BookOpen },
  { id: 'scope', label: 'Scope of Services', icon: FileText },
  { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
  { id: 'reference', label: 'API & Env Reference', icon: KeyRound },
];

const REGISTER_STEPS = [
  {
    step: '01',
    title: 'Prepare your app endpoint and /health route',
    summary:
      'Every registered digital solution must be served over HTTPS (public domain, never localhost or private IP ranges) and expose a lightweight GET /health endpoint returning HTTP 200 within 5 seconds.',
    details: [
      'Use a clean production origin URL such as https://cmms.sunmedx.com (no trailing slash).',
      'Return HTTP 200 JSON from GET <url>/health. Any non-2xx response or timeout marks the app as Down.',
      'Health checks use SSRF-safe URL validation; internal/private IPs and redirect loops are blocked.',
    ],
  },
  {
    step: '02',
    title: 'Create the entry in App Registry (/admin/apps)',
    summary:
      'Owner or Manager navigates to Hub → App Registry and clicks "Add digital solution". Fill out all metadata fields and inspect the live landing card preview before saving.',
    details: [
      'Name: Public display title (e.g., "CMMS", "Academy", "Colab").',
      'Slug: Unique lowercase URL-safe key (letters, numbers, hyphens only). Immutable after creation.',
      'Tagline & Short Description: Plain language describing hospital value; avoid unverified metrics or claims for Coming Soon entries.',
      'Icon & Category: Choose an icon key and group label (e.g., Operations, Training, Collaboration, Compliance).',
      'Sort Order: Lower numbers appear first on the public landing page.',
      'Status: Live (shows Open + Book a demo), Beta (shows Request access), Coming Soon (shows consent-gated Notify me form), or Hidden (excluded from GET /api/public/apps).',
    ],
    actionLabel: 'Open App Registry',
    actionTo: '/admin/apps',
  },
  {
    step: '03',
    title: 'Generate a per-app API key (/admin/integrations)',
    summary:
      'Owner creates a dedicated API key scoped to the app slug. The plaintext key (prefix smx_live_...) is displayed only once and stored as a SHA-256 hash—never commit it to git or share databases across apps.',
    details: [
      'Pass the key in the X-API-Key header when calling Hub read routes (/api/v1/apps, /api/v1/leads/:id, /api/v1/customers/:id).',
      'Store the key in the target app server environment only (never in client-side browser code).',
      'Use Rotate to replace a key immediately, or Revoke to disable access. Both actions are written to the audit log.',
    ],
    actionLabel: 'Open Integrations',
    actionTo: '/admin/integrations',
  },
  {
    step: '04',
    title: 'Configure signed webhooks (HMAC SHA-256)',
    summary:
      'If the app needs live updates when leads, customers, or app statuses change, Owner registers an HTTPS webhook receiver URL and copies the one-time HMAC secret (whsec_...).',
    details: [
      'Subscribed events: lead.created, customer.created, app.status_changed.',
      'Every delivery includes headers: X-SunMedX-Event, X-SunMedX-Timestamp (Unix seconds), and X-SunMedX-Signature (sha256=<hex>).',
      'Verify the signature over "${timestamp}.${rawBody}" using constant-time comparison and reject timestamps older than 5 minutes.',
      'Review delivery status codes and responses inside Integrations → Webhook Delivery Log.',
    ],
    actionLabel: 'Manage Webhooks',
    actionTo: '/admin/integrations',
  },
  {
    step: '05',
    title: 'Verify live health monitoring (/admin/health)',
    summary:
      'The Hub runs scheduled /health pings every 2 minutes. After adding or updating a URL, trigger "Check now" to confirm status is Up and check latency in milliseconds.',
    details: [
      'Header status chip displays live and down counts across registered solutions.',
      'When an app remains down for 10 consecutive minutes, the Hub sends a deduplicated email alert to the Owner (once per outage).',
      'All check timestamps are displayed in IST (DD-MM-YYYY HH:mm IST).',
    ],
    actionLabel: 'Open Health Monitor',
    actionTo: '/admin/health',
  },
  {
    step: '06',
    title: 'Confirm public portal visibility & waitlist intake',
    summary:
      'Check GET /api/public/apps and the landing page "Our digital solutions" section to confirm the card renders according to its status before promoting to hospitals.',
    details: [
      'Live: Shows Open button (links to URL) and Book a demo.',
      'Beta: Shows Request access.',
      'Coming Soon: Shows inline Notify me form saving directly to Waitlist (/admin/waitlist) with explicit consent.',
      'Hidden: Completely omitted from /api/public/apps and landing page (used for internal services such as Connect).',
      'Every status change is automatically logged in Users & Audit and triggers app.status_changed webhooks.',
    ],
    actionLabel: 'Check Waitlist',
    actionTo: '/admin/waitlist',
  },
];

const HEALTH_SAMPLE = `{
  "ok": true,
  "service": "cmms",
  "status": "up"
}`;

const WEBHOOK_VERIFY_SAMPLE = `import crypto from 'node:crypto';

export function verifySunMedXWebhook(
  rawBody: string,
  timestamp: string,
  signatureHeader: string, // "sha256=<hex>"
  secret: string
): boolean {
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSec) || ageSec > 300) return false;
  const expected = 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(\`\${timestamp}.\${rawBody}\`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader || '', 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}`;

const ACTIVITY_GROUPS = [
  {
    group: 'Sales',
    items: [
      {
        name: 'Dashboard (Today)',
        route: '/admin',
        roles: 'All roles',
        activities: [
          'Monitor Needs Attention first: uncontacted leads >24h, follow-ups due today, overdue tasks, and quotes awaiting reply >7 days.',
          'Review 6 core KPIs: new today, uncontacted >24h, open quote value (INR), won this month, conversion rate, and average first-response time.',
          'Inspect 30-day lead trend line (IST), funnel summary, enquiry type breakdown, and source page breakdown.',
          'Filter by Today, 7 days, 30 days, or custom DD-MM-YYYY date range.',
          'Complete the 4-item Setup Checklist (auto-hides once legal/GST, test enquiry, email alerts, and CMMS URL are configured).',
        ],
      },
      {
        name: 'Pipeline (Leads, Quotes, Follow-ups)',
        route: '/admin/pipeline',
        roles: 'All roles (Read-only view only)',
        activities: [
          'Switch between Leads, Quotes, and Follow-ups tabs inside one workspace (legacy URLs /admin/leads, /admin/quotes, /admin/followups redirect cleanly).',
          'Use the clickable Funnel Strip (New, Contacted, Quote Sent, Negotiation, Won, Lost) to inspect stage counts, INR values, and conversion % from the previous stage.',
          'Toggle Board (Kanban drag-and-drop) and List views; filter by search, stage, enquiry type, owner, city, source page, and DD-MM-YYYY range.',
          'Run bulk owner assignment, stage updates, or archive actions on selected leads.',
          'Enforce Lost Reason capture (price, timing, competitor, no response, not a fit) and review the Lost Reasons Breakdown.',
          'Inside the Lead Drawer: update stage/owner/quote amount, manage communication consent toggles, add internal notes, send templated messages via Connect (logged to timeline), generate 18% GST quotes with printable PDF, schedule IST follow-ups, launch one-click WhatsApp, and convert Won leads into Customers.',
          'Export leads CSV (Owner & Manager only; logged in Audit Log).',
        ],
      },
      {
        name: 'Customers',
        route: '/admin/customers',
        roles: 'Owner, Manager (Read-only view only)',
        activities: [
          'Maintain one unified customer directory linked back to original leads.',
          'Automatic duplicate detection by email and last 10 digits of phone number.',
          'Track organisation details, multiple contacts, source, enabled digital solutions, notes, and communication consent flags (Email, WhatsApp, SMS).',
          'Send consent-gated messages via Connect and inspect message delivery history.',
          'Delete customer record on valid request (Owner only; audited).',
        ],
      },
    ],
  },
  {
    group: 'Audience',
    items: [
      {
        name: 'Waitlist',
        route: '/admin/waitlist',
        roles: 'Owner, Manager (Read-only view only)',
        activities: [
          'View Coming Soon "Notify me" signups filtered by digital solution slug.',
          'Verify explicit recorded consent flag before outreach.',
          'Export waitlist CSV (Owner & Manager only; formula-injection safe and audited).',
        ],
      },
      {
        name: 'Contact Messages',
        route: '/admin/contact',
        roles: 'All roles (Read-only view only)',
        activities: [
          'Manage general enquiries submitted through the public Contact page using the same drawer, owner assignment, notes, and follow-up tools.',
        ],
      },
    ],
  },
  {
    group: 'Hub',
    items: [
      {
        name: 'App Registry',
        route: '/admin/apps',
        roles: 'Owner, Manager (Read-only view only)',
        activities: [
          'Create, edit, reorder, and delete (Owner only) SunMedX digital solutions.',
          'Control public visibility via Live, Beta, Coming Soon, or Hidden status with live landing card preview.',
          'Every status change writes an audit entry and emits app.status_changed webhooks.',
        ],
      },
      {
        name: 'Integration Health',
        route: '/admin/health',
        roles: 'Owner, Manager (Read-only view only)',
        activities: [
          'Review live status (Up, Down, Pending), last check timestamp (IST), and response latency (ms).',
          'Trigger manual "Check all now" or per-app pings and inspect recent check history logs.',
          'Automatic Owner email alerts trigger once per outage when an app stays down >= 10 minutes.',
        ],
      },
      {
        name: 'Integrations (API Keys & Webhooks)',
        route: '/admin/integrations',
        roles: 'Owner (manage), Manager (read-only)',
        activities: [
          'Generate, rotate, and revoke per-app API keys (SHA-256 hashed at rest; raw key shown once).',
          'Register/delete HMAC SHA-256 signed webhook subscriptions for lead.created, customer.created, and app.status_changed.',
          'Audit every outbound delivery attempt in the Webhook Delivery Log.',
        ],
      },
    ],
  },
  {
    group: 'Content',
    items: [
      {
        name: 'Content & Policies',
        route: '/admin/content',
        roles: 'Owner, Manager (Read-only view only)',
        activities: [
          'Edit Pricing Plans, FAQs, Privacy Policy, Terms & Conditions, Refund Policy, and Shipping Policy.',
          'Save draft versions, inspect version history, load any older version into the editor, and click Publish to update public pages immediately.',
          'Policies automatically preserve a DD-MM-YYYY "Last updated" date and interpolate {{brand_name}}, {{legal_entity}}, {{gst_number}}, {{address}}, {{phone}}, {{email}}, {{billing_email}}, {{jurisdiction}}, and {{support_hours}}.',
        ],
      },
      {
        name: 'Message Templates',
        route: '/admin/templates',
        roles: 'Owner, Manager',
        activities: [
          'Maintain reusable templates for email, WhatsApp, and SMS outreach triggered from Lead or Customer drawers.',
        ],
      },
    ],
  },
  {
    group: 'Admin',
    items: [
      {
        name: 'Users & Audit',
        route: '/admin/users',
        roles: 'Owner only',
        activities: [
          'Invite and manage team accounts across 4 roles (Owner, Manager, Team, Read-only).',
          'Configure SSO-ready fields (sso_provider, sso_subject) and per-app access grants without enabling SSO flows yet.',
          'View 2FA status and reset TOTP secret for an account when a device is replaced.',
          'Inspect immutable audit logs of logins, status changes, exports, deletes, API key rotations, webhook changes, content publishes, and privacy erasures.',
          'Execute GDPR / person-data erasure by email or phone (removes matching leads, customers, message logs, and waitlist entries with an audit record).',
        ],
      },
      {
        name: 'Settings (Business & Gateway)',
        route: '/admin/settings',
        roles: 'Owner (edit), Others (read-only)',
        activities: [
          'Maintain single source of truth for brand name, legal entity, GSTIN, registered address, phone, email, billing email, jurisdiction, and IST support hours.',
          'All public footers ("SunMedX is a brand of [legal entity]"), Contact page, policy pages, quote PDFs, and outbound emails read from these settings.',
          'Check Connect messaging gateway status (CONNECT_API_URL / CONNECT_API_KEY) and email transport readiness.',
        ],
      },
    ],
  },
];

const SCOPE_IN = [
  {
    title: 'Digital Solutions & Central Hub',
    items: [
      'SunMedX CMMS Portal (Live): Biomedical equipment register, preventive maintenance, calibration logs, call logs, work orders, CAPA records, and NABH 6th Edition evidence packs.',
      'SunMedX Hub Admin Portal: Central business settings, app registry, unified lead/quote/follow-up pipeline, waitlist, customer directory, health monitoring, inter-app API keys, signed webhooks, content versioning, RBAC, and audit logging.',
      'Upcoming Portals (Coming Soon): Academy, Colab, and Calibration & Training (waitlist intake only—no performance metrics or claims published prior to launch).',
      'Internal Service (Hidden): Connect messaging gateway API for consent-gated email, WhatsApp, and SMS dispatch.',
    ],
  },
  {
    title: 'Hospital Biomedical Commercial Services',
    items: [
      'Biomedical spare parts supply compatible with specified hospital equipment models.',
      'Consumables supply and scheduled fulfillment across India.',
      'Medical equipment sourcing assistance and procurement advisory.',
      'Annual Maintenance Contract (AMC) and Comprehensive Maintenance Contract (CMC) coordination and quote preparation.',
    ],
  },
  {
    title: 'Service Levels & Operational Standards',
    items: [
      'Support hours: Monday–Saturday, 10:00 AM–6:00 PM IST (configurable in Business Settings).',
      'Enquiry first-response target: within 1 working day (24 hours; tracked on Today dashboard).',
      'Commercial model: Quote-based in INR plus applicable 18% GST and formal hospital Purchase Order (PO).',
      'Date & time standard: All records, alerts, PDFs, exports, and logs strictly use IST and DD-MM-YYYY.',
      'Health monitoring: 2-minute automated pings with Owner email alerting after 10 minutes of sustained downtime.',
    ],
  },
  {
    title: 'Security, Consent & Privacy Governance',
    items: [
      'Email/password authentication with scrypt hashing, 8-hour HttpOnly/Secure/SameSite=None sessions, rate limiting, and 15-minute lockout after 5 failed attempts.',
      'Mandatory TOTP 2FA for Owner accounts and forced initial password change from environment bootstrap.',
      'Strict consent-gated messaging across Email, WhatsApp, and SMS; every message logged on contact timeline.',
      'Owner-initiated person-data erasure removing matching records across leads, customers, message logs, and waitlist with an audit entry.',
      'Zero shared database access between apps—all inter-app data moves exclusively through hashed API keys and HMAC SHA-256 signed webhooks.',
    ],
  },
];

const SCOPE_OUT = [
  'No online payment processing or automated checkout on the business portal.',
  'No active Single Sign-On (SSO) authentication flows yet (database metadata fields exist for future rollout only).',
  'No marketing claims, metrics, or live promises for Coming Soon digital solutions.',
  'No shared direct database connections from external apps into the Hub SQLite store.',
  'No guarantee of third-party hospital accreditation outcomes (tools support readiness and record-keeping only).',
  'No public indexing or public navigation links to /admin (strictly noindex, nofollow and unlinked).',
];

const ROLE_MATRIX: { capability: string; owner: string; manager: string; team: string; readonly: string }[] = [
  { capability: 'Dashboard (Today) & View Leads', owner: 'Yes', manager: 'Yes', team: 'Yes', readonly: 'Yes' },
  { capability: 'Update Leads, Quotes, Follow-ups, Notes', owner: 'Yes', manager: 'Yes', team: 'Yes', readonly: 'No' },
  { capability: 'Convert Won Lead to Customer', owner: 'Yes', manager: 'Yes', team: 'Yes', readonly: 'No' },
  { capability: 'Send Consent-Gated Connect Messages', owner: 'Yes', manager: 'Yes', team: 'Yes', readonly: 'No' },
  { capability: 'Customers Directory (View / Edit)', owner: 'Full + Delete', manager: 'View & Edit', team: 'No', readonly: 'View' },
  { capability: 'Waitlist View / CSV Export', owner: 'View & Export', manager: 'View & Export', team: 'No', readonly: 'View' },
  { capability: 'Leads CSV Export', owner: 'Yes', manager: 'Yes', team: 'No', readonly: 'No' },
  { capability: 'App Registry (CRUD / Delete)', owner: 'Full + Delete', manager: 'Create & Edit', team: 'No', readonly: 'View' },
  { capability: 'Integration Health (View / Check Now)', owner: 'View & Ping', manager: 'View & Ping', team: 'No', readonly: 'View' },
  { capability: 'API Keys & Signed Webhooks', owner: 'Full Manage', manager: 'View Only', team: 'No', readonly: 'No' },
  { capability: 'Content, Policies & Publish', owner: 'Edit & Publish', manager: 'Edit & Publish', team: 'No', readonly: 'View' },
  { capability: 'Message Templates', owner: 'Edit', manager: 'Edit', team: 'No', readonly: 'No' },
  { capability: 'Business Settings', owner: 'Edit', manager: 'View', team: 'View', readonly: 'View' },
  { capability: 'Users, 2FA Reset, Audit Log & GDPR Erasure', owner: 'Full', manager: 'No', team: 'No', readonly: 'No' },
];

const ENV_VARS = [
  { name: 'ADMIN_EMAIL', required: 'Yes (bootstrap)', desc: 'Initial Owner login email used to create the first admin account on an empty database.' },
  { name: 'ADMIN_PASSWORD', required: 'Yes (bootstrap)', desc: 'Temporary initial Owner password. Forced password change and TOTP 2FA setup apply on first sign-in.' },
  { name: 'SESSION_SECRET', required: 'Yes (prod)', desc: 'High-entropy secret signing 8-hour admin session tokens and short-lived 2FA challenge tokens.' },
  { name: 'CONNECT_API_URL', required: 'Optional', desc: 'HTTPS base URL of the Connect messaging gateway for email, WhatsApp, and SMS dispatch.' },
  { name: 'CONNECT_API_KEY', required: 'Optional', desc: 'Bearer / X-API-Key credential sent server-side to CONNECT_API_URL/messages.' },
  { name: 'SEED_DEMO', required: 'Optional', desc: 'Set to "true" to seed sample demo records. Leave unset or "false" in production so tables start empty.' },
  { name: 'RESEND_API_KEY / SMTP_*', required: 'Optional', desc: 'Direct email transport fallback for enquiry alerts, Owner outage alerts, and email messages when Connect is not configured.' },
];

const API_ROUTES = [
  { group: 'Public', method: 'GET', path: '/api/public/settings', auth: 'None', desc: 'Live business settings (brand, legal entity, contact, support hours).' },
  { group: 'Public', method: 'GET', path: '/api/public/apps', auth: 'None', desc: 'Non-hidden registered digital solutions ordered by sort_order.' },
  { group: 'Public', method: 'GET', path: '/api/public/content', auth: 'None', desc: 'Published pricing, FAQs, and legal policy versions with DD-MM-YYYY date.' },
  { group: 'Public', method: 'POST', path: '/api/enquiries', auth: 'None', desc: 'Public enquiry form intake (emits lead.created webhook).' },
  { group: 'Public', method: 'POST', path: '/api/waitlist', auth: 'None', desc: 'Coming Soon Notify me signup with appSlug and consent flag.' },
  { group: 'Inter-App v1', method: 'GET', path: '/api/v1/apps', auth: 'X-API-Key', desc: 'Returns registered app metadata for authorized sibling apps.' },
  { group: 'Inter-App v1', method: 'GET', path: '/api/v1/leads/:id', auth: 'X-API-Key', desc: 'Fetches a single lead record for integration workflows.' },
  { group: 'Inter-App v1', method: 'GET', path: '/api/v1/customers/:id', auth: 'X-API-Key', desc: 'Fetches a single customer record and enabled apps.' },
  { group: 'Inter-App v1', method: 'POST', path: '/api/v1/webhooks/verify', auth: 'X-API-Key', desc: 'Helper endpoint verifying an HMAC SHA-256 webhook signature and timestamp.' },
];

export const AdminDocsPage: React.FC<{ currentRole?: AdminRole }> = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSec = searchParams.get('section') as DocSectionId | null;
  const activeSection: DocSectionId =
    initialSec && SECTIONS.some((s) => s.id === initialSec) ? initialSec : 'register';

  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const setActiveSection = (id: DocSectionId) => {
    const next = new URLSearchParams(searchParams);
    next.set('section', id);
    setSearchParams(next, { replace: true });
  };

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  const q = query.trim().toLowerCase();

  const filteredSteps = useMemo(
    () =>
      !q
        ? REGISTER_STEPS
        : REGISTER_STEPS.filter(
            (s) =>
              s.title.toLowerCase().includes(q) ||
              s.summary.toLowerCase().includes(q) ||
              s.details.some((d) => d.toLowerCase().includes(q))
          ),
    [q]
  );

  const filteredActivities = useMemo(
    () =>
      !q
        ? ACTIVITY_GROUPS
        : ACTIVITY_GROUPS.map((g) => ({
            ...g,
            items: g.items.filter(
              (it) =>
                g.group.toLowerCase().includes(q) ||
                it.name.toLowerCase().includes(q) ||
                it.route.toLowerCase().includes(q) ||
                it.activities.some((a) => a.toLowerCase().includes(q))
            ),
          })).filter((g) => g.items.length > 0),
    [q]
  );

  const filteredScopeIn = useMemo(
    () =>
      !q
        ? SCOPE_IN
        : SCOPE_IN.filter(
            (s) =>
              s.title.toLowerCase().includes(q) ||
              s.items.some((i) => i.toLowerCase().includes(q))
          ),
    [q]
  );

  const filteredRoles = useMemo(
    () =>
      !q
        ? ROLE_MATRIX
        : ROLE_MATRIX.filter((r) => r.capability.toLowerCase().includes(q)),
    [q]
  );

  const filteredApi = useMemo(
    () =>
      !q
        ? API_ROUTES
        : API_ROUTES.filter(
            (r) =>
              r.path.toLowerCase().includes(q) ||
              r.desc.toLowerCase().includes(q) ||
              r.group.toLowerCase().includes(q)
          ),
    [q]
  );

  const filteredEnv = useMemo(
    () =>
      !q
        ? ENV_VARS
        : ENV_VARS.filter(
            (e) =>
              e.name.toLowerCase().includes(q) || e.desc.toLowerCase().includes(q)
          ),
    [q]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Documentation &amp; Scope of Services
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Step-by-step guide to registering digital solutions, complete Hub Admin operating manual, RBAC matrix, and service scope (all times IST, dates DD-MM-YYYY).
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 print:hidden dark:border-slate-700 dark:bg-[#121629] dark:text-slate-100"
        >
          <Printer className="h-4 w-4" />
          <span>Print / Save PDF</span>
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between print:hidden">
        <div
          role="tablist"
          aria-label="Documentation sections"
          className="flex flex-wrap gap-1.5"
        >
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveSection(sec.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#1F1F6B] bg-[#1F1F6B] text-white dark:border-[#D9232D] dark:bg-[#D9232D]'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter this section..."
            aria-label="Search documentation"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#121629] dark:text-white"
          />
        </div>
      </div>

      {/* SECTION 1: HOW TO REGISTER AN APP */}
      {activeSection === 'register' && (
        <div className="space-y-5">
          {filteredSteps.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-400">
              No onboarding steps match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-4">
              {filteredSteps.map((item) => (
                <section
                  key={item.step}
                  className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#121629]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1F1F6B] font-mono text-xs font-bold text-white dark:bg-[#D9232D]">
                        {item.step}
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                          {item.title}
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                          {item.summary}
                        </p>
                      </div>
                    </div>
                    {item.actionTo && (
                      <Link
                        to={item.actionTo}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#1F1F6B] hover:border-[#1F1F6B] hover:bg-slate-50 print:hidden dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-700 sm:text-sm dark:border-slate-800 dark:text-slate-300">
                    {item.details.map((d) => (
                      <li key={d} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {/* Code Samples */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Expected /health Response (HTTP 200)
                </h3>
                <button
                  type="button"
                  onClick={() => copyText('health', HEALTH_SAMPLE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  {copiedId === 'health' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId === 'health' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-100">
                {HEALTH_SAMPLE}
              </pre>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Webhook Signature Verification (Node.js)
                </h3>
                <button
                  type="button"
                  onClick={() => copyText('webhook', WEBHOOK_VERIFY_SAMPLE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  {copiedId === 'webhook' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId === 'webhook' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                {WEBHOOK_VERIFY_SAMPLE}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: ALL ADMIN ACTIVITIES */}
      {activeSection === 'activities' && (
        <div className="space-y-6">
          {filteredActivities.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-400">
              No activities match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filteredActivities.map((group) => (
              <section key={group.group} className="space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#D9232D]">
                  {group.group}
                </h2>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {group.items.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                            {item.name}
                          </h3>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {item.route} · {item.roles}
                          </div>
                        </div>
                        <Link
                          to={item.route}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F1F6B] hover:text-[#D9232D] print:hidden dark:text-slate-200"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                      <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300">
                        {item.activities.map((a) => (
                          <li key={a} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1F1F6B] dark:bg-[#D9232D]" />
                            <span>{a}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* SECTION 3: SCOPE OF SERVICES */}
      {activeSection === 'scope' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#1F1F6B]/25 bg-white p-6 dark:border-slate-700 dark:bg-[#121629]">
            <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              SunMedX (a brand of R K Enterprises) — Scope of Services
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              This scope defines all digital solutions, biomedical support services, operational standards, security controls, and explicit exclusions governed by the SunMedX Hub Admin portal. Commercial details read dynamically from Business Settings.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredScopeIn.map((block) => (
              <section
                key={block.title}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
              >
                <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                  {block.title}
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-300">
                  {block.items.map((it) => (
                    <li key={it} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1F1F6B] dark:text-emerald-400" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <section className="rounded-2xl border border-[#D9232D]/30 bg-red-50/40 p-5 sm:p-6 dark:border-red-900/60 dark:bg-red-950/20">
            <h3 className="text-base font-bold text-[#D9232D]">
              Out of Scope &amp; Explicit Exclusions
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-800 sm:text-sm dark:text-slate-200">
              {SCOPE_OUT.map((ex) => (
                <li key={ex} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D9232D]" />
                  <span>{ex}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* SECTION 4: ROLES & PERMISSIONS */}
      {activeSection === 'roles' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 font-bold text-[#1F1F6B] dark:bg-slate-900 dark:text-white">
              <tr>
                <th className="px-4 py-3">Capability</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Read-only</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredRoles.map((row) => (
                <tr key={row.capability}>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {row.capability}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{row.owner}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{row.manager}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{row.team}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{row.readonly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SECTION 5: API & ENV REFERENCE */}
      {activeSection === 'reference' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              Public &amp; Inter-App API Endpoints
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 uppercase tracking-wide text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Scope</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Endpoint</th>
                    <th className="px-4 py-3">Auth</th>
                    <th className="px-4 py-3">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredApi.map((r) => (
                    <tr key={`${r.method}-${r.path}`}>
                      <td className="px-4 py-2.5 font-semibold text-[#1F1F6B] dark:text-slate-200">
                        {r.group}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#D9232D]">{r.method}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-white">
                        {r.path}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                        {r.auth}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              Environment Variables
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 uppercase tracking-wide text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Variable</th>
                    <th className="px-4 py-3">Requirement</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEnv.map((e) => (
                    <tr key={e.name}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#1F1F6B] dark:text-white">
                        {e.name}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-[#D9232D]">{e.required}</td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{e.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

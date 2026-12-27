import crypto from 'node:crypto';
import type { Router, Response } from 'express';
import { db, formatIstDate, formatIstDateTime } from './db.ts';
import {
  type AuthenticatedRequest,
  requireNotReadOnly,
  requireOwnerRole,
  requireRoles,
  writeAuditLog,
} from './auth.ts';
import {
  emitWebhookEvent,
  generateAppApiKey,
  getBusinessSettings,
  isSafeExternalUrl,
  runAllHealthChecks,
  runHealthCheckForApp,
  sendViaConnect,
  type WebhookEventType,
} from './hubServices.ts';
import { interpolateTemplate } from './email.ts';

const VALID_APP_STATUSES = new Set(['Live', 'Beta', 'Coming Soon', 'Hidden']);
const VALID_WEBHOOK_EVENTS = new Set<WebhookEventType>([
  'lead.created',
  'customer.created',
  'app.status_changed',
]);

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

export function mountHubRoutes(router: Router): void {
  // ------------------------------------------------------------------
  // 1. BUSINESS SETTINGS (single source of truth)
  // ------------------------------------------------------------------
  router.get('/business-settings', (_req: AuthenticatedRequest, res: Response) => {
    return res.json({ ok: true, settings: getBusinessSettings() });
  });

  router.put(
    '/business-settings',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const brandName = cleanStr(req.body?.brand_name, 80) || 'SunMedX';
      const legalEntity = cleanStr(req.body?.legal_entity, 160) || 'R K Enterprises';
      const gstNumber = cleanStr(req.body?.gst_number, 40);
      const address = cleanStr(req.body?.address, 400);
      const phone = cleanStr(req.body?.phone, 60);
      const email = cleanStr(req.body?.email, 160);
      const billingEmail = cleanStr(req.body?.billing_email, 160);
      const jurisdiction = cleanStr(req.body?.jurisdiction, 160);
      const supportHours = cleanStr(req.body?.support_hours, 120) || 'Mon–Sat 10:00 AM–6:00 PM IST';
      const now = new Date().toISOString();

      db.prepare(`
        UPDATE business_settings
        SET brand_name = ?, legal_entity = ?, gst_number = ?, address = ?, phone = ?,
            email = ?, billing_email = ?, jurisdiction = ?, support_hours = ?, updated_by = ?, updated_at = ?
        WHERE id = 1
      `).run(
        brandName,
        legalEntity,
        gstNumber,
        address,
        phone,
        email,
        billingEmail,
        jurisdiction,
        supportHours,
        user.name,
        now
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'BUSINESS_SETTINGS_UPDATED',
        targetType: 'business_settings',
        targetId: '1',
        details: `Updated brand="${brandName}", legal="${legalEntity}"`,
      });

      return res.json({ ok: true, settings: getBusinessSettings() });
    }
  );

  // ------------------------------------------------------------------
  // 2. APP REGISTRY (/admin/apps)
  // ------------------------------------------------------------------
  router.get(
    '/apps',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (_req: AuthenticatedRequest, res: Response) => {
      const apps = db
        .prepare('SELECT * FROM app_registry ORDER BY sort_order ASC, name ASC')
        .all();
      return res.json({ ok: true, apps });
    }
  );

  router.post(
    '/apps',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const name = cleanStr(req.body?.name, 80);
      const rawSlug = cleanStr(req.body?.slug, 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const tagline = cleanStr(req.body?.tagline, 140);
      const shortDescription = cleanStr(req.body?.short_description, 400);
      const url = cleanStr(req.body?.url, 240);
      const icon = cleanStr(req.body?.icon, 40) || 'activity';
      const category = cleanStr(req.body?.category, 60) || 'Digital Portal';
      const status = cleanStr(req.body?.status, 30) || 'Coming Soon';
      const sortOrder = Math.max(0, Number(req.body?.sort_order) || 10);
      const launchNote = cleanStr(req.body?.launch_note, 200);

      if (name.length < 2 || rawSlug.length < 2) {
        return res.status(400).json({ ok: false, error: 'Name and valid slug are required.' });
      }
      if (!VALID_APP_STATUSES.has(status)) {
        return res.status(400).json({ ok: false, error: 'Invalid app status.' });
      }
      if (url) {
        const check = isSafeExternalUrl(url);
        if (!check.ok) {
          return res.status(400).json({ ok: false, error: check.reason || 'Invalid URL.' });
        }
      }

      const dup = db.prepare('SELECT id FROM app_registry WHERE slug = ?').get(rawSlug);
      if (dup) {
        return res.status(409).json({ ok: false, error: 'An app with this slug already exists.' });
      }

      const id = `APP-${rawSlug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO app_registry (
          id, name, slug, tagline, short_description, url, icon, category, status, sort_order, launch_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, name, rawSlug, tagline, shortDescription, url, icon, category, status, sortOrder, launchNote, now, now);

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'APP_CREATED',
        targetType: 'app',
        targetId: id,
        details: `${name} (${rawSlug}) status=${status}`,
      });

      emitWebhookEvent('app.status_changed', { id, name, slug: rawSlug, previousStatus: '', status }).catch(() => {});
      return res.json({ ok: true, id });
    }
  );

  router.patch(
    '/apps/:id',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT * FROM app_registry WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'App not found.' });
      }

      const name = cleanStr(req.body?.name, 80) || String(existing.name);
      const tagline = typeof req.body?.tagline === 'string' ? cleanStr(req.body.tagline, 140) : String(existing.tagline);
      const shortDescription =
        typeof req.body?.short_description === 'string'
          ? cleanStr(req.body.short_description, 400)
          : String(existing.short_description);
      const url = typeof req.body?.url === 'string' ? cleanStr(req.body.url, 240) : String(existing.url);
      const icon = cleanStr(req.body?.icon, 40) || String(existing.icon);
      const category = cleanStr(req.body?.category, 60) || String(existing.category);
      const status = cleanStr(req.body?.status, 30) || String(existing.status);
      const sortOrder =
        typeof req.body?.sort_order === 'number' && Number.isFinite(req.body.sort_order)
          ? req.body.sort_order
          : Number(existing.sort_order || 10);
      const launchNote =
        typeof req.body?.launch_note === 'string'
          ? cleanStr(req.body.launch_note, 200)
          : String(existing.launch_note);

      if (!VALID_APP_STATUSES.has(status)) {
        return res.status(400).json({ ok: false, error: 'Invalid status.' });
      }
      if (url) {
        const check = isSafeExternalUrl(url);
        if (!check.ok) {
          return res.status(400).json({ ok: false, error: check.reason || 'Invalid URL.' });
        }
      }

      const now = new Date().toISOString();
      db.prepare(`
        UPDATE app_registry
        SET name = ?, tagline = ?, short_description = ?, url = ?, icon = ?, category = ?,
            status = ?, sort_order = ?, launch_note = ?, updated_at = ?
        WHERE id = ?
      `).run(name, tagline, shortDescription, url, icon, category, status, sortOrder, launchNote, now, id);

      const prevStatus = String(existing.status);
      if (status !== prevStatus) {
        writeAuditLog({
          actorId: user.id,
          actorEmail: user.email,
          actorName: user.name,
          action: 'APP_STATUS_CHANGED',
          targetType: 'app',
          targetId: id,
          details: `${name}: ${prevStatus} -> ${status}`,
        });
        emitWebhookEvent('app.status_changed', {
          id,
          name,
          slug: String(existing.slug),
          previousStatus: prevStatus,
          status,
        }).catch(() => {});
      } else {
        writeAuditLog({
          actorId: user.id,
          actorEmail: user.email,
          actorName: user.name,
          action: 'APP_UPDATED',
          targetType: 'app',
          targetId: id,
          details: `Updated ${name}`,
        });
      }

      return res.json({ ok: true });
    }
  );

  router.delete(
    '/apps/:id',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT id, name, slug FROM app_registry WHERE id = ?').get(id) as
        | { id: string; name: string; slug: string }
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'App not found.' });
      }
      db.prepare('DELETE FROM app_registry WHERE id = ?').run(id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'APP_DELETED',
        targetType: 'app',
        targetId: id,
        details: `Deleted app ${existing.name} (${existing.slug})`,
      });
      return res.json({ ok: true });
    }
  );

  // ------------------------------------------------------------------
  // 3. WAITLIST PER APP (/admin/waitlist)
  // ------------------------------------------------------------------
  router.get(
    '/waitlist',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (req: AuthenticatedRequest, res: Response) => {
      const appSlug = cleanStr(req.query.appSlug, 60);
      const rows = (
        appSlug
          ? db
              .prepare(
                'SELECT id, email, hospital, app_slug, modules_json, consent, created_at FROM waitlist_signups WHERE app_slug = ? ORDER BY created_at DESC LIMIT 500'
              )
              .all(appSlug)
          : db
              .prepare(
                'SELECT id, email, hospital, app_slug, modules_json, consent, created_at FROM waitlist_signups ORDER BY created_at DESC LIMIT 500'
              )
              .all()
      ) as Record<string, unknown>[];

      const signups = rows.map((r) => ({
        id: r.id,
        email: r.email,
        hospital: r.hospital,
        app_slug: r.app_slug || '',
        modules: JSON.parse(String(r.modules_json || '[]')),
        consent: Number(r.consent ?? 1) === 1,
        created_at: r.created_at,
      }));
      return res.json({ ok: true, signups });
    }
  );

  router.get(
    '/waitlist/export',
    requireRoles('Owner', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const appSlug = cleanStr(req.query.appSlug, 60);
      const rows = (
        appSlug
          ? db
              .prepare(
                'SELECT id, email, hospital, app_slug, modules_json, consent, created_at FROM waitlist_signups WHERE app_slug = ? ORDER BY created_at DESC'
              )
              .all(appSlug)
          : db
              .prepare(
                'SELECT id, email, hospital, app_slug, modules_json, consent, created_at FROM waitlist_signups ORDER BY created_at DESC'
              )
              .all()
      ) as {
        id: string;
        email: string;
        hospital: string;
        app_slug: string;
        modules_json: string;
        consent: number;
        created_at: string;
      }[];

      const headers = ['ID', 'App Slug', 'Email', 'Hospital', 'Modules Selected', 'Consent Recorded', 'Signed Up (IST)'];
      const lines = [
        headers.map(csvSafeCell).join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.app_slug || '-',
            r.email,
            r.hospital,
            (JSON.parse(r.modules_json || '[]') as string[]).join('; '),
            r.consent === 1 ? 'Yes' : 'No',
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
        details: `Exported ${rows.length} waitlist signup(s)${appSlug ? ` for ${appSlug}` : ''}`,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="sunmedx-waitlist-${formatIstDate()}.csv"`
      );
      return res.send(lines.join('\n'));
    }
  );

  // ------------------------------------------------------------------
  // 4. CUSTOMERS (/admin/customers) + Convert Won Lead
  // ------------------------------------------------------------------
  router.get(
    '/customers',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (req: AuthenticatedRequest, res: Response) => {
      const search = cleanStr(req.query.search, 120).toLowerCase();
      const rows = (
        search
          ? db
              .prepare(
                `SELECT * FROM customers
                 WHERE LOWER(organisation) LIKE ? OR LOWER(primary_email) LIKE ? OR LOWER(primary_phone) LIKE ? OR LOWER(city) LIKE ?
                 ORDER BY created_at DESC LIMIT 500`
              )
              .all(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`)
          : db.prepare('SELECT * FROM customers ORDER BY created_at DESC LIMIT 500').all()
      ) as Record<string, unknown>[];

      const customers = rows.map((r) => ({
        ...r,
        contacts: JSON.parse(String(r.contacts_json || '[]')),
        apps_enabled: JSON.parse(String(r.apps_enabled_json || '[]')),
        linked_lead_ids: JSON.parse(String(r.linked_lead_ids_json || '[]')),
        consent_email: Number(r.consent_email ?? 1) === 1,
        consent_whatsapp: Number(r.consent_whatsapp ?? 0) === 1,
        consent_sms: Number(r.consent_sms ?? 0) === 1,
      }));
      return res.json({ ok: true, customers });
    }
  );

  router.get(
    '/customers/:id',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = cleanStr(req.params.id, 60);
      const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) {
        return res.status(404).json({ ok: false, error: 'Customer not found.' });
      }
      const messages = db
        .prepare("SELECT * FROM message_logs WHERE entity_type = 'customer' AND entity_id = ? ORDER BY created_at DESC LIMIT 100")
        .all(id);
      return res.json({
        ok: true,
        customer: {
          ...row,
          contacts: JSON.parse(String(row.contacts_json || '[]')),
          apps_enabled: JSON.parse(String(row.apps_enabled_json || '[]')),
          linked_lead_ids: JSON.parse(String(row.linked_lead_ids_json || '[]')),
          consent_email: Number(row.consent_email ?? 1) === 1,
          consent_whatsapp: Number(row.consent_whatsapp ?? 0) === 1,
          consent_sms: Number(row.consent_sms ?? 0) === 1,
        },
        messages,
      });
    }
  );

  router.post(
    '/customers',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const organisation = cleanStr(req.body?.organisation, 160);
      const primaryEmail = cleanStr(req.body?.primary_email, 160).toLowerCase();
      const primaryPhone = cleanStr(req.body?.primary_phone, 30);
      const city = cleanStr(req.body?.city, 100);
      const source = cleanStr(req.body?.source, 100) || 'Direct';
      const notes = cleanStr(req.body?.notes, 2000);
      const appsEnabled = Array.isArray(req.body?.apps_enabled)
        ? req.body.apps_enabled.map((s: unknown) => cleanStr(s, 60)).filter(Boolean)
        : [];
      const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts.slice(0, 20) : [];
      const consentEmail = req.body?.consent_email === false ? 0 : 1;
      const consentWhatsapp = req.body?.consent_whatsapp === true ? 1 : 0;
      const consentSms = req.body?.consent_sms === true ? 1 : 0;

      if (organisation.length < 2) {
        return res.status(400).json({ ok: false, error: 'Organisation name is required.' });
      }

      // Duplicate check by email or last 10 digits of phone
      const normPhone = primaryPhone.replace(/\D/g, '').slice(-10);
      if (primaryEmail || normPhone.length >= 7) {
        const dup = db
          .prepare(
            `SELECT id, organisation FROM customers
             WHERE (? != '' AND LOWER(primary_email) = LOWER(?))
                OR (LENGTH(?) >= 7 AND primary_phone LIKE ?)
             LIMIT 1`
          )
          .get(primaryEmail, primaryEmail, normPhone, `%${normPhone}`) as
          | { id: string; organisation: string }
          | undefined;
        if (dup) {
          return res.status(409).json({
            ok: false,
            error: `Duplicate customer found: ${dup.organisation} (${dup.id}) matches this email or phone.`,
          });
        }
      }

      const id = `CUS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO customers (
          id, organisation, contacts_json, primary_email, primary_phone, city, source,
          apps_enabled_json, notes, linked_lead_ids_json, consent_email, consent_whatsapp, consent_sms, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)
      `).run(
        id,
        organisation,
        JSON.stringify(contacts),
        primaryEmail,
        primaryPhone,
        city,
        source,
        JSON.stringify(appsEnabled),
        notes,
        consentEmail,
        consentWhatsapp,
        consentSms,
        now,
        now
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CUSTOMER_CREATED',
        targetType: 'customer',
        targetId: id,
        details: organisation,
      });

      emitWebhookEvent('customer.created', {
        id,
        organisation,
        primaryEmail,
        primaryPhone,
        source,
        appsEnabled,
      }).catch(() => {});

      return res.json({ ok: true, id });
    }
  );

  router.patch(
    '/customers/:id',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Customer not found.' });
      }

      const organisation = cleanStr(req.body?.organisation, 160) || String(existing.organisation);
      const notes = typeof req.body?.notes === 'string' ? cleanStr(req.body.notes, 2000) : String(existing.notes);
      const city = typeof req.body?.city === 'string' ? cleanStr(req.body.city, 100) : String(existing.city);
      const appsEnabled = Array.isArray(req.body?.apps_enabled)
        ? req.body.apps_enabled.map((s: unknown) => cleanStr(s, 60)).filter(Boolean)
        : JSON.parse(String(existing.apps_enabled_json || '[]'));
      const contacts = Array.isArray(req.body?.contacts)
        ? req.body.contacts.slice(0, 20)
        : JSON.parse(String(existing.contacts_json || '[]'));
      const consentEmail =
        typeof req.body?.consent_email === 'boolean' ? (req.body.consent_email ? 1 : 0) : Number(existing.consent_email ?? 1);
      const consentWhatsapp =
        typeof req.body?.consent_whatsapp === 'boolean'
          ? req.body.consent_whatsapp
            ? 1
            : 0
          : Number(existing.consent_whatsapp ?? 0);
      const consentSms =
        typeof req.body?.consent_sms === 'boolean' ? (req.body.consent_sms ? 1 : 0) : Number(existing.consent_sms ?? 0);

      db.prepare(`
        UPDATE customers
        SET organisation = ?, city = ?, apps_enabled_json = ?, contacts_json = ?, notes = ?,
            consent_email = ?, consent_whatsapp = ?, consent_sms = ?, updated_at = ?
        WHERE id = ?
      `).run(
        organisation,
        city,
        JSON.stringify(appsEnabled),
        JSON.stringify(contacts),
        notes,
        consentEmail,
        consentWhatsapp,
        consentSms,
        new Date().toISOString(),
        id
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CUSTOMER_UPDATED',
        targetType: 'customer',
        targetId: id,
        details: organisation,
      });
      return res.json({ ok: true });
    }
  );

  router.delete(
    '/customers/:id',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT id, organisation FROM customers WHERE id = ?').get(id) as
        | { id: string; organisation: string }
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Customer not found.' });
      }
      db.prepare('DELETE FROM customers WHERE id = ?').run(id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CUSTOMER_DELETED',
        targetType: 'customer',
        targetId: id,
        details: `Deleted customer ${existing.organisation}`,
      });
      return res.json({ ok: true });
    }
  );

  // Convert Won lead to Customer (re-uses existing customer if duplicate email/phone)
  router.post(
    '/leads/:id/convert',
    requireRoles('Owner', 'Manager', 'Team'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const leadId = cleanStr(req.params.id, 60);
      const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId) as Record<string, unknown> | undefined;
      if (!lead) {
        return res.status(404).json({ ok: false, error: 'Lead not found.' });
      }
      if (String(lead.stage) !== 'Won') {
        return res.status(400).json({ ok: false, error: 'Only Won leads can be converted to a customer.' });
      }

      const email = String(lead.email || '').toLowerCase();
      const phone = String(lead.phone || '');
      const normPhone = phone.replace(/\D/g, '').slice(-10);
      const now = new Date().toISOString();

      const existingCust = db
        .prepare(
          `SELECT * FROM customers
           WHERE (? != '' AND LOWER(primary_email) = LOWER(?))
              OR (LENGTH(?) >= 7 AND primary_phone LIKE ?)
           LIMIT 1`
        )
        .get(email, email, normPhone, `%${normPhone}`) as Record<string, unknown> | undefined;

      let customerId = '';
      if (existingCust) {
        customerId = String(existingCust.id);
        const linked: string[] = JSON.parse(String(existingCust.linked_lead_ids_json || '[]'));
        if (!linked.includes(leadId)) {
          linked.push(leadId);
          db.prepare('UPDATE customers SET linked_lead_ids_json = ?, updated_at = ? WHERE id = ?').run(
            JSON.stringify(linked),
            now,
            customerId
          );
        }
      } else {
        customerId = `CUS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        const appsEnabled = String(lead.enquiry_type) === 'CMMS demo' ? ['cmms'] : [];
        const contact = {
          name: String(lead.contact_name || ''),
          role: String(lead.role || ''),
          email,
          phone,
        };
        db.prepare(`
          INSERT INTO customers (
            id, organisation, contacts_json, primary_email, primary_phone, city, source,
            apps_enabled_json, notes, linked_lead_ids_json, consent_email, consent_whatsapp, consent_sms, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          customerId,
          String(lead.hospital || ''),
          JSON.stringify([contact]),
          email,
          phone,
          String(lead.delivery_city || ''),
          `Lead ${leadId}`,
          JSON.stringify(appsEnabled),
          `Converted from ${leadId} (${String(lead.enquiry_type || '')})`,
          JSON.stringify([leadId]),
          Number(lead.consent_email ?? 1),
          Number(lead.consent_whatsapp ?? 0),
          Number(lead.consent_sms ?? 0),
          now,
          now
        );

        emitWebhookEvent('customer.created', {
          id: customerId,
          organisation: String(lead.hospital || ''),
          primaryEmail: email,
          primaryPhone: phone,
          source: `Lead ${leadId}`,
          appsEnabled,
        }).catch(() => {});
      }

      db.prepare('UPDATE leads SET customer_id = ?, updated_at = ? WHERE id = ?').run(
        customerId,
        now,
        leadId
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'LEAD_CONVERTED_TO_CUSTOMER',
        targetType: 'customer',
        targetId: customerId,
        details: `Converted Won lead ${leadId} (${String(lead.hospital || '')})`,
      });

      return res.json({ ok: true, customerId, mergedExisting: Boolean(existingCust) });
    }
  );

  // ------------------------------------------------------------------
  // 5. MESSAGING VIA CONNECT (consent-gated email, WhatsApp, SMS)
  // ------------------------------------------------------------------
  router.post(
    '/messages/send',
    requireRoles('Owner', 'Manager', 'Team'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const entityType = cleanStr(req.body?.entityType, 20) as 'lead' | 'customer';
      const entityId = cleanStr(req.body?.entityId, 60);
      const channel = cleanStr(req.body?.channel, 20) as 'email' | 'whatsapp' | 'sms';
      const templateKey = cleanStr(req.body?.templateKey, 40);
      const customSubject = cleanStr(req.body?.subject, 240);
      const customBody = cleanStr(req.body?.body, 4000);

      if (entityType !== 'lead' && entityType !== 'customer') {
        return res.status(400).json({ ok: false, error: 'Invalid target type.' });
      }
      if (channel !== 'email' && channel !== 'whatsapp' && channel !== 'sms') {
        return res.status(400).json({ ok: false, error: 'Channel must be email, whatsapp, or sms.' });
      }

      const row =
        entityType === 'lead'
          ? (db.prepare('SELECT * FROM leads WHERE id = ?').get(entityId) as Record<string, unknown> | undefined)
          : (db.prepare('SELECT * FROM customers WHERE id = ?').get(entityId) as Record<string, unknown> | undefined);
      if (!row) {
        return res.status(404).json({ ok: false, error: `${entityType} not found.` });
      }

      // Enforce recorded consent
      const consentCol =
        channel === 'email'
          ? 'consent_email'
          : channel === 'whatsapp'
          ? 'consent_whatsapp'
          : 'consent_sms';
      if (Number(row[consentCol] ?? 0) !== 1) {
        return res.status(403).json({
          ok: false,
          error: `Contact does not have recorded ${channel.toUpperCase()} consent. Update consent flags before sending.`,
        });
      }

      const recipient =
        channel === 'email'
          ? String(entityType === 'lead' ? row.email : row.primary_email || '')
          : String(entityType === 'lead' ? row.phone : row.primary_phone || '');

      if (!recipient) {
        return res.status(400).json({ ok: false, error: `No ${channel} contact value recorded.` });
      }

      const tpl = templateKey
        ? (db.prepare('SELECT subject, body FROM email_templates WHERE template_key = ?').get(templateKey) as
            | { subject: string; body: string }
            | undefined)
        : undefined;

      const vars = {
        referenceId: entityId,
        hospital: String(entityType === 'lead' ? row.hospital : row.organisation || ''),
        contactName: String(entityType === 'lead' ? row.contact_name : row.organisation || 'Team'),
        enquiryType: String(row.enquiry_type || 'enquiry'),
        modelAndQuantity: String(row.model_and_quantity || 'your requested items'),
      };

      const subject = interpolateTemplate(customSubject || tpl?.subject || 'SunMedX Update', vars).slice(0, 240);
      const bodyText = interpolateTemplate(customBody || tpl?.body || '', vars).slice(0, 4000);
      if (!bodyText) {
        return res.status(400).json({ ok: false, error: 'Message body is required.' });
      }

      const result = await sendViaConnect({ channel, to: recipient, subject, body: bodyText });
      const msgId = `MSG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO message_logs (
          id, entity_type, entity_id, channel, recipient, template_key, subject, body_preview, status, provider, error_message, sent_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        msgId,
        entityType,
        entityId,
        channel,
        recipient,
        templateKey,
        subject,
        bodyText.slice(0, 600),
        result.sent ? 'sent' : result.provider === 'unconfigured' ? 'unconfigured' : 'failed',
        result.provider,
        result.error || '',
        user.name,
        now
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'MESSAGE_SENT',
        targetType: entityType,
        targetId: entityId,
        details: `${channel} -> ${recipient} (${result.sent ? result.provider : result.provider})`,
      });

      return res.json({
        ok: true,
        id: msgId,
        sent: result.sent,
        provider: result.provider,
        warning: result.error || '',
      });
    }
  );

  // Update contact consent flags on a lead
  router.patch(
    '/leads/:id/consent',
    requireRoles('Owner', 'Manager', 'Team'),
    requireNotReadOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT id, consent_email, consent_whatsapp, consent_sms FROM leads WHERE id = ?').get(id) as
        | { id: string; consent_email: number; consent_whatsapp: number; consent_sms: number }
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Lead not found.' });
      }
      const cEmail = typeof req.body?.consent_email === 'boolean' ? (req.body.consent_email ? 1 : 0) : existing.consent_email;
      const cWa = typeof req.body?.consent_whatsapp === 'boolean' ? (req.body.consent_whatsapp ? 1 : 0) : existing.consent_whatsapp;
      const cSms = typeof req.body?.consent_sms === 'boolean' ? (req.body.consent_sms ? 1 : 0) : existing.consent_sms;
      db.prepare(
        'UPDATE leads SET consent_email = ?, consent_whatsapp = ?, consent_sms = ?, updated_at = ? WHERE id = ?'
      ).run(cEmail, cWa, cSms, new Date().toISOString(), id);

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CONSENT_UPDATED',
        targetType: 'lead',
        targetId: id,
        details: `email=${cEmail}, whatsapp=${cWa}, sms=${cSms}`,
      });
      return res.json({ ok: true });
    }
  );

  // ------------------------------------------------------------------
  // 6. INTEGRATION HEALTH (/admin/health)
  // ------------------------------------------------------------------
  router.get(
    '/health',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (_req: AuthenticatedRequest, res: Response) => {
      const apps = db
        .prepare('SELECT id, name, slug, url, status, health_status, last_health_check_at, response_time_ms, down_since FROM app_registry ORDER BY sort_order ASC')
        .all();
      const recentChecks = db
        .prepare('SELECT * FROM health_checks ORDER BY checked_at DESC LIMIT 60')
        .all();
      return res.json({ ok: true, apps, recentChecks });
    }
  );

  router.post(
    '/health/check',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    async (req: AuthenticatedRequest, res: Response) => {
      const appId = cleanStr(req.body?.appId, 60);
      if (appId) {
        const appRow = db
          .prepare('SELECT id, name, slug, url, status, down_since, last_alert_sent_at FROM app_registry WHERE id = ?')
          .get(appId) as
          | { id: string; name: string; slug: string; url: string; status: string; down_since: string; last_alert_sent_at: string }
          | undefined;
        if (!appRow) {
          return res.status(404).json({ ok: false, error: 'App not found.' });
        }
        const result = await runHealthCheckForApp(appRow);
        return res.json({ ok: true, results: [{ id: appRow.id, slug: appRow.slug, name: appRow.name, ...result }] });
      }
      const results = await runAllHealthChecks();
      return res.json({ ok: true, results });
    }
  );

  // ------------------------------------------------------------------
  // 7. INTER-APP API: API Keys & Signed Webhooks (/admin/integrations)
  // ------------------------------------------------------------------
  router.get(
    '/integrations',
    requireRoles('Owner', 'Manager'),
    (_req: AuthenticatedRequest, res: Response) => {
      const apps = db.prepare('SELECT id, name, slug, status FROM app_registry ORDER BY sort_order ASC').all();
      const apiKeys = db
        .prepare('SELECT id, app_id, app_slug, label, key_prefix, last_used_at, revoked_at, created_by, created_at FROM app_api_keys ORDER BY created_at DESC')
        .all();
      const webhooks = (
        db
          .prepare('SELECT id, app_id, app_slug, url, events_json, is_active, created_by, created_at, updated_at FROM app_webhooks ORDER BY created_at DESC')
          .all() as Record<string, unknown>[]
      ).map((w) => ({
        ...w,
        events: JSON.parse(String(w.events_json || '[]')),
      }));
      const webhookLogs = db
        .prepare('SELECT * FROM webhook_logs ORDER BY created_at DESC LIMIT 100')
        .all();
      return res.json({ ok: true, apps, apiKeys, webhooks, webhookLogs });
    }
  );

  router.post(
    '/api-keys',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const appSlug = cleanStr(req.body?.app_slug, 60);
      const label = cleanStr(req.body?.label, 120) || 'Default key';
      const appRow = db.prepare('SELECT id, slug FROM app_registry WHERE slug = ?').get(appSlug) as
        | { id: string; slug: string }
        | undefined;
      if (!appRow) {
        return res.status(400).json({ ok: false, error: 'Select a valid registered app.' });
      }
      const { rawKey, keyHash, keyPrefix } = generateAppApiKey(appRow.slug);
      const id = `KEY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      db.prepare(`
        INSERT INTO app_api_keys (id, app_id, app_slug, label, key_prefix, key_hash, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, appRow.id, appRow.slug, label, keyPrefix, keyHash, user.name, new Date().toISOString());

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'API_KEY_CREATED',
        targetType: 'api_key',
        targetId: id,
        details: `${appRow.slug} · ${label} (${keyPrefix}...)`,
      });
      return res.json({ ok: true, id, rawKey, keyPrefix });
    }
  );

  router.post(
    '/api-keys/:id/rotate',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT id, app_slug, label FROM app_api_keys WHERE id = ?').get(id) as
        | { id: string; app_slug: string; label: string }
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'API key not found.' });
      }
      const { rawKey, keyHash, keyPrefix } = generateAppApiKey(existing.app_slug);
      db.prepare("UPDATE app_api_keys SET key_prefix = ?, key_hash = ?, revoked_at = '' WHERE id = ?").run(
        keyPrefix,
        keyHash,
        id
      );
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'API_KEY_ROTATED',
        targetType: 'api_key',
        targetId: id,
        details: `Rotated key for ${existing.app_slug} (${keyPrefix}...)`,
      });
      return res.json({ ok: true, id, rawKey, keyPrefix });
    }
  );

  router.post(
    '/api-keys/:id/revoke',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const existing = db.prepare('SELECT id, app_slug FROM app_api_keys WHERE id = ?').get(id) as
        | { id: string; app_slug: string }
        | undefined;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'API key not found.' });
      }
      db.prepare('UPDATE app_api_keys SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'API_KEY_REVOKED',
        targetType: 'api_key',
        targetId: id,
        details: `Revoked key for ${existing.app_slug}`,
      });
      return res.json({ ok: true });
    }
  );

  router.post(
    '/webhooks',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const appSlug = cleanStr(req.body?.app_slug, 60);
      const url = cleanStr(req.body?.url, 240);
      const events = Array.isArray(req.body?.events)
        ? req.body.events.map((e: unknown) => cleanStr(e, 40)).filter((e: string) => VALID_WEBHOOK_EVENTS.has(e as WebhookEventType))
        : [];
      const appRow = db.prepare('SELECT id, slug FROM app_registry WHERE slug = ?').get(appSlug) as
        | { id: string; slug: string }
        | undefined;
      if (!appRow) {
        return res.status(400).json({ ok: false, error: 'Select a valid registered app.' });
      }
      const check = isSafeExternalUrl(url);
      if (!check.ok) {
        return res.status(400).json({ ok: false, error: check.reason || 'Invalid webhook URL.' });
      }
      if (events.length === 0) {
        return res.status(400).json({ ok: false, error: 'Select at least one webhook event.' });
      }
      const id = `WH-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO app_webhooks (id, app_id, app_slug, url, events_json, secret, is_active, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(id, appRow.id, appRow.slug, url, JSON.stringify(events), secret, user.name, now, now);

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'WEBHOOK_CREATED',
        targetType: 'webhook',
        targetId: id,
        details: `${appRow.slug} -> ${url} (${events.join(', ')})`,
      });
      return res.json({ ok: true, id, secret });
    }
  );

  router.delete(
    '/webhooks/:id',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      db.prepare('DELETE FROM app_webhooks WHERE id = ?').run(id);
      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'WEBHOOK_DELETED',
        targetType: 'webhook',
        targetId: id,
      });
      return res.json({ ok: true });
    }
  );

  // ------------------------------------------------------------------
  // 8. CONTENT VERSIONING & PUBLISH (/admin/content)
  // ------------------------------------------------------------------
  router.get(
    '/content',
    requireRoles('Owner', 'Manager', 'Read-only'),
    (_req: AuthenticatedRequest, res: Response) => {
      const versions = db
        .prepare('SELECT * FROM content_versions ORDER BY slug ASC, version_number DESC')
        .all() as Record<string, unknown>[];
      const parsed = versions.map((v) => ({
        ...v,
        body: JSON.parse(String(v.body_json || '[]')),
      }));
      return res.json({ ok: true, versions: parsed });
    }
  );

  router.post(
    '/content/draft',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const slug = cleanStr(req.body?.slug, 60);
      const title = cleanStr(req.body?.title, 160);
      const contentType = cleanStr(req.body?.content_type, 20) as 'pricing' | 'faq' | 'policy';
      if (!slug || !title || !['pricing', 'faq', 'policy'].includes(contentType)) {
        return res.status(400).json({ ok: false, error: 'Valid slug, title, and content type required.' });
      }
      if (!Array.isArray(req.body?.body)) {
        return res.status(400).json({ ok: false, error: 'Content body must be a valid list.' });
      }

      const maxRow = db
        .prepare('SELECT COALESCE(MAX(version_number), 0) as maxVer FROM content_versions WHERE slug = ?')
        .get(slug) as { maxVer: number };
      const nextVer = maxRow.maxVer + 1;
      const id = `CNT-${slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)}-V${nextVer}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO content_versions (
          id, slug, content_type, title, version_number, status, body_json, last_updated, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)
      `).run(
        id,
        slug,
        contentType,
        title,
        nextVer,
        JSON.stringify(req.body.body),
        formatIstDate(new Date()),
        user.name,
        now
      );

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CONTENT_DRAFT_SAVED',
        targetType: 'content',
        targetId: id,
        details: `${slug} v${nextVer}`,
      });
      return res.json({ ok: true, id, version_number: nextVer });
    }
  );

  router.post(
    '/content/:id/publish',
    requireRoles('Owner', 'Manager'),
    requireNotReadOnly,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const id = cleanStr(req.params.id, 60);
      const target = db.prepare('SELECT * FROM content_versions WHERE id = ?').get(id) as
        | { id: string; slug: string; version_number: number }
        | undefined;
      if (!target) {
        return res.status(404).json({ ok: false, error: 'Content version not found.' });
      }

      const now = new Date().toISOString();
      const today = formatIstDate(new Date());

      db.prepare("UPDATE content_versions SET status = 'draft' WHERE slug = ? AND status = 'published'").run(
        target.slug
      );
      db.prepare(
        "UPDATE content_versions SET status = 'published', last_updated = ?, published_by = ?, published_at = ? WHERE id = ?"
      ).run(today, user.name, now, id);

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'CONTENT_PUBLISHED',
        targetType: 'content',
        targetId: id,
        details: `Published ${target.slug} v${target.version_number} (${today})`,
      });
      return res.json({ ok: true, last_updated: today });
    }
  );

  // ------------------------------------------------------------------
  // 9. GDPR PERSON DATA ERASURE (Owner only)
  // ------------------------------------------------------------------
  router.post(
    '/privacy/erase',
    requireOwnerRole,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.adminUser!;
      const email = cleanStr(req.body?.email, 160).toLowerCase();
      const phone = cleanStr(req.body?.phone, 30);
      const normPhone = phone.replace(/\D/g, '').slice(-10);

      if (!email && normPhone.length < 7) {
        return res.status(400).json({ ok: false, error: 'Provide an email address or valid phone number.' });
      }

      const matchedLeads = db
        .prepare(
          `SELECT id FROM leads
           WHERE (? != '' AND LOWER(email) = LOWER(?))
              OR (LENGTH(?) >= 7 AND phone LIKE ?)`
        )
        .all(email, email, normPhone, `%${normPhone}`) as { id: string }[];

      for (const l of matchedLeads) {
        db.prepare("DELETE FROM message_logs WHERE entity_type = 'lead' AND entity_id = ?").run(l.id);
        db.prepare('DELETE FROM leads WHERE id = ?').run(l.id);
      }

      const matchedWaitlist = email
        ? db.prepare('DELETE FROM waitlist_signups WHERE LOWER(email) = LOWER(?)').run(email).changes
        : 0;

      const matchedCustomers = db
        .prepare(
          `SELECT id FROM customers
           WHERE (? != '' AND LOWER(primary_email) = LOWER(?))
              OR (LENGTH(?) >= 7 AND primary_phone LIKE ?)`
        )
        .all(email, email, normPhone, `%${normPhone}`) as { id: string }[];

      for (const c of matchedCustomers) {
        db.prepare("DELETE FROM message_logs WHERE entity_type = 'customer' AND entity_id = ?").run(c.id);
        db.prepare('DELETE FROM customers WHERE id = ?').run(c.id);
      }

      writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: 'PERSON_DATA_ERASED',
        targetType: 'privacy_request',
        targetId: 'GDPR',
        details: `Deleted ${matchedLeads.length} lead(s), ${matchedCustomers.length} customer(s), ${Number(matchedWaitlist)} waitlist entry(s).`,
      });

      return res.json({
        ok: true,
        deleted: {
          leads: matchedLeads.length,
          customers: matchedCustomers.length,
          waitlist: Number(matchedWaitlist),
        },
      });
    }
  );
}

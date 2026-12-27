import { auth, db, isFirebaseConfigured } from '../lib/firebase';
import { dispatchFirebaseAdminRequest } from './firebaseAdminAdapter';

export type AdminRole = 'Owner' | 'Manager' | 'Team' | 'Read-only';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  mustChangePassword: boolean;
  totpEnabled?: boolean;
  appAccessGrants?: string[];
  ssoProvider?: string;
  ssoSubject?: string;
}

export interface BusinessSettings {
  brand_name: string;
  legal_entity: string;
  gst_number: string;
  address: string;
  phone: string;
  email: string;
  billing_email: string;
  jurisdiction: string;
  support_hours: string;
  updated_by?: string;
  updated_at?: string;
}

export type AppStatus = 'Live' | 'Beta' | 'Coming Soon' | 'Hidden';

export interface AppRecord {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  short_description: string;
  url: string;
  icon: string;
  category: string;
  status: AppStatus;
  sort_order: number;
  launch_note: string;
  health_status?: 'unknown' | 'up' | 'down';
  last_health_check_at?: string;
  response_time_ms?: number;
  down_since?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CustomerContact {
  name: string;
  role?: string;
  email?: string;
  phone?: string;
}

export interface CustomerRecord {
  id: string;
  organisation: string;
  contacts: CustomerContact[];
  primary_email: string;
  primary_phone: string;
  city: string;
  source: string;
  apps_enabled: string[];
  notes: string;
  linked_lead_ids: string[];
  consent_email: boolean;
  consent_whatsapp: boolean;
  consent_sms: boolean;
  created_at: string;
  updated_at: string;
}

export interface MessageLog {
  id: string;
  entity_type: 'lead' | 'customer';
  entity_id: string;
  channel: 'email' | 'whatsapp' | 'sms';
  recipient: string;
  template_key: string;
  subject: string;
  body_preview: string;
  status: string;
  provider: string;
  error_message: string;
  sent_by: string;
  created_at: string;
}

export interface WaitlistRecord {
  id: string;
  email: string;
  hospital: string;
  app_slug: string;
  modules: string[];
  consent: boolean;
  created_at: string;
}

export interface HealthCheckRecord {
  id: string;
  app_id: string;
  app_slug: string;
  status: 'up' | 'down';
  status_code?: number;
  http_status?: number;
  response_time_ms: number | null;
  message?: string;
  error_message?: string;
  checked_at: string;
}

export interface ApiKeyRecord {
  id: string;
  app_id: string;
  app_slug: string;
  label: string;
  key_prefix: string;
  last_used_at: string;
  revoked_at: string;
  created_by: string;
  created_at: string;
}

export interface WebhookRecord {
  id: string;
  app_id: string;
  app_slug: string;
  url: string;
  events: string[];
  is_active: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface WebhookLogRecord {
  id: string;
  webhook_id: string;
  app_slug: string;
  event?: string;
  event_type?: string;
  target_url: string;
  status_code: number;
  ok?: number;
  success?: number;
  response_summary?: string;
  error_message?: string;
  created_at: string;
}

export interface ContentVersionRecord {
  id: string;
  slug: string;
  content_type: 'pricing' | 'faq' | 'policy';
  title: string;
  version_number: number;
  status: 'draft' | 'published';
  body: unknown[];
  last_updated: string;
  created_by: string;
  published_by: string;
  created_at: string;
  published_at: string;
}

export type LeadStage =
  | 'New'
  | 'Contacted'
  | 'Quote Sent'
  | 'Negotiation'
  | 'Won'
  | 'Lost'
  | 'Archived';

export const LEAD_STAGES: LeadStage[] = [
  'New',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Won',
  'Lost',
  'Archived',
];

export const LOST_REASONS = [
  'price',
  'timing',
  'competitor',
  'no response',
  'not a fit',
] as const;

export interface LeadRecord {
  id: string;
  hospital: string;
  contact_name: string;
  role: string;
  phone: string;
  email: string;
  enquiry_type: string;
  device_make: string;
  model_and_quantity: string;
  required_by_date: string;
  delivery_city: string;
  message: string;
  attachment_name: string;
  source_page: string;
  stage: LeadStage;
  lost_reason: string;
  owner_id: string;
  owner_name: string;
  quote_amount: number;
  next_followup_at: string;
  first_contacted_at: string;
  duplicate_of_id: string;
  consent_email?: boolean;
  consent_whatsapp?: boolean;
  consent_sms?: boolean;
  customer_id?: string;
  created_at: string;
  updated_at: string;
}

export interface QuoteItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface QuoteRecord {
  id: string;
  lead_id: string;
  hospital: string;
  contact_name: string;
  delivery_city: string;
  items_json: string;
  subtotal: number;
  gst_amount: number;
  total_amount: number;
  validity_date: string;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Rejected';
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface FollowupRecord {
  id: string;
  lead_id: string;
  title: string;
  due_date: string;
  due_time: string;
  due_iso: string;
  assigned_to: string;
  reminder_note: string;
  is_done: number;
  completed_at: string;
  created_by: string;
  created_at: string;
  hospital?: string;
  contact_name?: string;
  phone?: string;
  stage?: string;
}

let expressBackendActive = false;

export function setExpressBackendActive(active: boolean): void {
  expressBackendActive = active;
}

export function isExpressBackendActive(): boolean {
  return expressBackendActive;
}

export async function adminFetch<T = Record<string, unknown>>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (!expressBackendActive && isFirebaseConfigured && db && auth && url.startsWith('/api/admin')) {
    return dispatchFirebaseAdminRequest<T>(url, options);
  }

  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const resp = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const contentType = resp.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await resp.json().catch(() => ({})) : {};

  if (resp.status === 405) {
    const err = new Error(
      'Admin server is not running on this host (405). Static hosting such as Cloudflare Pages cannot run POST /api/admin routes—deploy on a Node.js host (npm start) or use the AI Studio preview.'
    ) as Error & { status?: number; code?: string };
    err.status = 405;
    err.code = 'BACKEND_UNAVAILABLE';
    throw err;
  }

  if (!resp.ok || data?.ok === false) {
    const err = new Error(data?.error || `Request failed (${resp.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = resp.status;
    err.code = data?.code;
    throw err;
  }

  if (!isJson) {
    const err = new Error(
      'Admin API endpoint returned HTML instead of JSON. Make sure the Node.js server (server.ts) is running for this domain.'
    ) as Error & { status?: number; code?: string };
    err.status = resp.status;
    err.code = 'BACKEND_UNAVAILABLE';
    throw err;
  }

  return data as T;
}

export function formatInr(amount: number): string {
  const rounded = Math.round((amount || 0) * 100) / 100;
  return `Rs ${new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: rounded % 1 === 0 ? 0 : 2,
  }).format(rounded)}`;
}

export function formatIstDateTimeShort(isoStr: string): string {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')} IST`;
}

export function getTodayIstDdMmYyyy(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}-${get('month')}-${get('year')}`;
}

export function getUncontactedHours(lead: {
  stage: string;
  first_contacted_at: string;
  created_at: string;
}): number {
  if (lead.stage !== 'New' || lead.first_contacted_at) return 0;
  const createdMs = new Date(lead.created_at).getTime();
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((Date.now() - createdMs) / (1000 * 60 * 60)));
}

export function buildWhatsAppUrl(phone: string, hospital: string, referenceId: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  const text = encodeURIComponent(
    `Hello from SunMedX regarding your enquiry ${referenceId} for ${hospital}.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

import {
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import type { AdminRole, AdminUser, LeadRecord, LeadStage, QuoteItem } from './adminApi';

const BOOTSTRAPPED_OWNERS = new Set([
  'gml87518@gmail.com',
  'krishnadigitalai@gmail.com',
]);

const DEFAULT_TEMPLATES = [
  {
    template_key: 'acknowledgement',
    name: 'Enquiry Acknowledgement',
    subject: 'We received your SunMedX enquiry ({{referenceId}})',
    body: 'Dear {{contactName}},\n\nThank you for reaching out to SunMedX on behalf of {{hospital}} regarding {{enquiryType}}.\n\nWe have logged your request under reference {{referenceId}}. We will reply within one working day.\n\nOur support hours are Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
  },
  {
    template_key: 'quote_followup',
    name: 'Quote Follow-up',
    subject: 'Following up on your SunMedX quote ({{referenceId}})',
    body: 'Dear {{contactName}},\n\nWe are writing to follow up on the quotation shared for {{hospital}} ({{modelAndQuantity}}).\n\nPlease let us know if your biomedical engineering or procurement team needs any clarifications or updated delivery timelines.\n\nRegards,\nSunMedX Team',
  },
  {
    template_key: 'thank_you_won',
    name: 'Thank You After Won',
    subject: 'Thank you for partnering with SunMedX ({{referenceId}})',
    body: 'Dear {{contactName}},\n\nThank you for confirming your engagement with SunMedX for {{hospital}}.\n\nOur biomedical team is preparing your schedule and next steps, and will stay in touch during Mon–Sat 10:00 AM–6:00 PM IST.\n\nRegards,\nSunMedX Team',
  },
];

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const d = (val as Timestamp).toDate();
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  return new Date().toISOString();
}

function formatIstDateTime(date: Date = new Date()): string {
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

function formatIstDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}-${get('month')}-${get('year')}`;
}

function getIstDayBoundsUtc(daysOffset = 0): { startIso: string; endIso: string } {
  const istString = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = istString.split('-').map(Number);
  const startUtcMs = Date.UTC(y, m - 1, d + daysOffset, 0, 0, 0) - 330 * 60 * 1000;
  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(startUtcMs + 24 * 60 * 60 * 1000).toISOString(),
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

function randomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function interpolateTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => vars[key] ?? '');
}

function assertFirebaseReady() {
  if (!db || !auth) {
    throw new Error('Firebase configuration is missing. Check VITE_FIREBASE_* variables.');
  }
  return { db, auth };
}

async function writeAuditLog(
  actor: AdminUser,
  action: string,
  targetType = '',
  targetId = '',
  details = ''
): Promise<void> {
  const { db: firestore } = assertFirebaseReady();
  const id = randomId('AUD');
  try {
    await setDoc(doc(firestore, 'auditLogs', id), {
      actorId: actor.id,
      actorEmail: actor.email.slice(0, 160),
      actorName: actor.name.slice(0, 120),
      action: action.slice(0, 60),
      targetType: targetType.slice(0, 40),
      targetId: targetId.slice(0, 60),
      details: details.slice(0, 400),
      istTime: formatIstDateTime(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit write so core actions don't fail if audit log permission is restricted
  }
}

export async function resolveFirebaseAdminUser(
  fbUser: FirebaseUser | null
): Promise<{
  user: AdminUser | null;
  accessDenied: boolean;
  emailVerified: boolean;
  pendingRequested: boolean;
}> {
  if (!fbUser) {
    return { user: null, accessDenied: false, emailVerified: false, pendingRequested: false };
  }
  const { db: firestore } = assertFirebaseReady();
  const email = (fbUser.email || '').toLowerCase();
  const isBootstrapped = fbUser.emailVerified && BOOTSTRAPPED_OWNERS.has(email);

  if (!fbUser.emailVerified) {
    return { user: null, accessDenied: true, emailVerified: false, pendingRequested: false };
  }

  let existingAdmin: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(firestore, 'adminUsers', fbUser.uid));
    if (snap.exists()) {
      existingAdmin = snap.data() as Record<string, unknown>;
    }
  } catch {
    existingAdmin = null;
  }

  if (existingAdmin && existingAdmin.isActive === true) {
    const role: AdminRole = isBootstrapped
      ? 'Owner'
      : existingAdmin.role === 'Owner'
      ? 'Owner'
      : 'Team';
    return {
      user: {
        id: fbUser.uid,
        name: String(existingAdmin.name || fbUser.displayName || email.split('@')[0]),
        email: String(existingAdmin.email || email),
        role,
        mustChangePassword: false,
      },
      accessDenied: false,
      emailVerified: true,
      pendingRequested: false,
    };
  }

  if (isBootstrapped) {
    const displayName = (fbUser.displayName || email.split('@')[0] || 'SunMedX Owner').slice(0, 120);
    try {
      if (!existingAdmin) {
        await setDoc(doc(firestore, 'adminUsers', fbUser.uid), {
          uid: fbUser.uid,
          name: displayName,
          email: email.slice(0, 160),
          role: 'Owner',
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Bootstrapped Owner still passes rules even if profile sync fails
    }
    return {
      user: {
        id: fbUser.uid,
        name: displayName,
        email,
        role: 'Owner',
        mustChangePassword: false,
      },
      accessDenied: false,
      emailVerified: true,
      pendingRequested: false,
    };
  }

  // Check if already requested pending access
  let pendingRequested = false;
  try {
    const pSnap = await getDoc(doc(firestore, 'pendingAccess', fbUser.uid));
    pendingRequested = pSnap.exists();
  } catch {
    pendingRequested = false;
  }

  return { user: null, accessDenied: true, emailVerified: true, pendingRequested };
}

export async function signInAdminWithGoogle(): Promise<FirebaseUser> {
  const { auth: firebaseAuth } = assertFirebaseReady();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(firebaseAuth, provider);
  return cred.user;
}

export async function signInAdminWithEmail(email: string, password: string): Promise<FirebaseUser> {
  const { auth: firebaseAuth } = assertFirebaseReady();
  const cred = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  return cred.user;
}

export async function signOutAdmin(): Promise<void> {
  const { auth: firebaseAuth } = assertFirebaseReady();
  await signOut(firebaseAuth);
}

export async function submitAccessRequest(): Promise<void> {
  const { db: firestore, auth: firebaseAuth } = assertFirebaseReady();
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser || !fbUser.email) {
    throw new Error('Please sign in first.');
  }
  const path = `pendingAccess/${fbUser.uid}`;
  try {
    await setDoc(doc(firestore, 'pendingAccess', fbUser.uid), {
      uid: fbUser.uid,
      name: (fbUser.displayName || fbUser.email.split('@')[0] || 'Team Member').slice(0, 120),
      email: fbUser.email.slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

async function getCurrentAdminOrThrow(): Promise<AdminUser> {
  const { auth: firebaseAuth } = assertFirebaseReady();
  const resolved = await resolveFirebaseAdminUser(firebaseAuth.currentUser);
  if (!resolved.user) {
    throw new Error('Authentication required.');
  }
  return resolved.user;
}

async function loadMergedLeads(): Promise<LeadRecord[]> {
  const { db: firestore } = assertFirebaseReady();
  const [enqSnap, leadSnap] = await Promise.all([
    getDocs(query(collection(firestore, 'enquiries'), limit(500))).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, 'enquiries');
    }),
    getDocs(query(collection(firestore, 'leads'), limit(500))).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, 'leads');
    }),
  ]);

  const pipelineMap = new Map<string, Record<string, unknown>>();
  leadSnap.forEach((d) => {
    pipelineMap.set(d.id, d.data() as Record<string, unknown>);
  });

  const rawLeads: LeadRecord[] = [];
  enqSnap.forEach((d) => {
    const e = d.data() as Record<string, unknown>;
    const p = pipelineMap.get(d.id);
    const createdAtIso = tsToIso(e.createdAt);
    const updatedAtIso = p?.updatedAt ? tsToIso(p.updatedAt) : createdAtIso;
    const rawType = String(e.enquiryType || 'Spares');
    const sourcePage = String(e.sourcePage || 'Portal');
    const enquiryType =
      sourcePage === 'Contact' && rawType !== 'CMMS demo' ? 'General' : rawType;

    rawLeads.push({
      id: d.id,
      hospital: String(e.hospital || ''),
      contact_name: String(e.contactName || ''),
      role: String(e.role || ''),
      phone: String(e.phone || ''),
      email: String(e.email || ''),
      enquiry_type: enquiryType,
      device_make: String(e.deviceMake || ''),
      model_and_quantity: String(e.modelAndQuantity || ''),
      required_by_date: String(e.requiredByDate || ''),
      delivery_city: String(e.deliveryCity || ''),
      message: String(e.message || ''),
      attachment_name: String(e.attachmentName || ''),
      source_page: sourcePage,
      stage: (p?.stage as LeadStage) || 'New',
      lost_reason: String(p?.lostReason || ''),
      owner_id: String(p?.ownerId || ''),
      owner_name: String(p?.ownerName || ''),
      quote_amount: Number(p?.quoteAmount || 0),
      next_followup_at: String(p?.nextFollowupAt || ''),
      first_contacted_at: String(p?.firstContactedAt || ''),
      duplicate_of_id: '',
      created_at: createdAtIso,
      updated_at: updatedAtIso,
    });
  });

  // Sort newest first
  rawLeads.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  // Compute duplicate links (match earlier lead by email or last 10 digits of phone)
  const oldestFirst = [...rawLeads].reverse();
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  const dupMap = new Map<string, string>();
  for (const l of oldestFirst) {
    const emailKey = l.email.trim().toLowerCase();
    const phoneKey = l.phone.replace(/\D/g, '').slice(-10);
    if (emailKey && byEmail.has(emailKey)) {
      dupMap.set(l.id, byEmail.get(emailKey)!);
    } else if (phoneKey.length >= 7 && byPhone.has(phoneKey)) {
      dupMap.set(l.id, byPhone.get(phoneKey)!);
    }
    if (emailKey && !byEmail.has(emailKey)) byEmail.set(emailKey, l.id);
    if (phoneKey.length >= 7 && !byPhone.has(phoneKey)) byPhone.set(phoneKey, l.id);
  }

  return rawLeads.map((l) => ({ ...l, duplicate_of_id: dupMap.get(l.id) || '' }));
}

async function upsertLeadPipeline(
  leadId: string,
  patch: {
    stage?: LeadStage;
    lostReason?: string;
    ownerId?: string;
    ownerName?: string;
    quoteAmount?: number;
    nextFollowupAt?: string;
    firstContactedAt?: string;
  }
): Promise<void> {
  const { db: firestore } = assertFirebaseReady();
  const ref = doc(firestore, 'leads', leadId);
  const existingSnap = await getDoc(ref);
  const existing = existingSnap.exists() ? (existingSnap.data() as Record<string, unknown>) : {};

  const nextStage: LeadStage = patch.stage ?? (existing.stage as LeadStage) ?? 'New';
  const nextLostReason =
    nextStage === 'Lost' ? (patch.lostReason ?? String(existing.lostReason || '')) : '';
  const nowIso = new Date().toISOString();
  let firstContactedAt = patch.firstContactedAt ?? String(existing.firstContactedAt || '');
  if (!firstContactedAt && nextStage !== 'New') {
    firstContactedAt = nowIso;
  }

  const payload = {
    id: leadId.slice(0, 40),
    stage: nextStage,
    lostReason: nextLostReason.slice(0, 40),
    ownerId: (patch.ownerId ?? String(existing.ownerId || '')).slice(0, 128),
    ownerName: (patch.ownerName ?? String(existing.ownerName || '')).slice(0, 120),
    quoteAmount:
      typeof patch.quoteAmount === 'number' && Number.isFinite(patch.quoteAmount) && patch.quoteAmount >= 0
        ? patch.quoteAmount
        : Number(existing.quoteAmount || 0),
    nextFollowupAt: (patch.nextFollowupAt ?? String(existing.nextFollowupAt || '')).slice(0, 60),
    firstContactedAt: firstContactedAt.slice(0, 60),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        stage: payload.stage,
        lostReason: payload.lostReason,
        ownerId: payload.ownerId,
        ownerName: payload.ownerName,
        quoteAmount: payload.quoteAmount,
        nextFollowupAt: payload.nextFollowupAt,
        firstContactedAt: payload.firstContactedAt,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, existingSnap.exists() ? OperationType.UPDATE : OperationType.CREATE, `leads/${leadId}`);
  }
}

export async function exportLeadsCsvFromFirestore(): Promise<void> {
  const actor = await getCurrentAdminOrThrow();
  if (actor.role !== 'Owner') {
    throw new Error('Owner permission required for CSV export.');
  }
  const leads = await loadMergedLeads();
  const headers = [
    'Reference ID', 'Hospital', 'Contact Name', 'Role', 'Phone', 'Email',
    'Enquiry Type', 'Device Make', 'Model & Quantity', 'Required By (DD-MM-YYYY)',
    'Delivery City', 'Source Page', 'Stage', 'Lost Reason', 'Owner',
    'Quote Amount (INR)', 'Next Follow-up', 'Received (IST)',
  ];
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...leads.map((r) =>
      [
        r.id, r.hospital, r.contact_name, r.role, r.phone, r.email,
        r.enquiry_type, r.device_make, r.model_and_quantity, r.required_by_date,
        r.delivery_city, r.source_page, r.stage, r.lost_reason, r.owner_name,
        r.quote_amount, r.next_followup_at, formatIstDateTime(new Date(r.created_at)),
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  await writeAuditLog(actor, 'EXPORT_LEADS_CSV', 'leads', '', `Exported ${leads.length} leads`);
  triggerCsvDownload(`sunmedx-leads-${formatIstDate()}.csv`, lines.join('\n'));
}

export async function exportNotifyCsvFromFirestore(): Promise<void> {
  const actor = await getCurrentAdminOrThrow();
  if (actor.role !== 'Owner') {
    throw new Error('Owner permission required for CSV export.');
  }
  const { db: firestore } = assertFirebaseReady();
  const snap = await getDocs(query(collection(firestore, 'waitlist'), limit(500)));
  const rows: Record<string, unknown>[] = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Record<string, unknown>),
  }));
  const headers = ['ID', 'Email', 'Hospital', 'Modules Selected', 'Signed Up (IST)'];
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((r) =>
      [
        String(r.id || ''),
        String(r.email || ''),
        String(r.hospital || ''),
        Array.isArray(r.modules) ? r.modules.join('; ') : '',
        formatIstDateTime(new Date(tsToIso(r.createdAt))),
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  await writeAuditLog(actor, 'EXPORT_WAITLIST_CSV', 'waitlist', '', `Exported ${rows.length} waitlist signups`);
  triggerCsvDownload(`sunmedx-notify-list-${formatIstDate()}.csv`, lines.join('\n'));
}

export async function dispatchFirebaseAdminRequest<T = Record<string, unknown>>(
  rawUrl: string,
  options: RequestInit = {}
): Promise<T> {
  const { db: firestore, auth: firebaseAuth } = assertFirebaseReady();
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawUrl, window.location.origin);
  const path = parsedUrl.pathname.replace(/^\/api\/admin/, '');
  const qs = parsedUrl.searchParams;
  const body: Record<string, unknown> =
    typeof options.body === 'string' && options.body
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // Logout
  if (path === '/logout' && method === 'POST') {
    await signOutAdmin();
    return { ok: true } as T;
  }

  // Auth status
  if (path === '/status' && method === 'GET') {
    const resolved = await resolveFirebaseAdminUser(firebaseAuth.currentUser);
    return {
      ok: true,
      initialized: true,
      envConfigured: true,
      authenticated: Boolean(resolved.user),
      user: resolved.user,
      accessDenied: resolved.accessDenied,
      emailVerified: resolved.emailVerified,
      pendingRequested: resolved.pendingRequested,
    } as T;
  }

  // Change password (for Email/Password users)
  if (path === '/change-password' && method === 'POST') {
    const fbUser = firebaseAuth.currentUser;
    if (!fbUser || !fbUser.email) throw new Error('Authentication required.');
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 10) {
      throw new Error('New password must be at least 10 characters.');
    }
    const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
    await reauthenticateWithCredential(fbUser, cred);
    await updatePassword(fbUser, newPassword);
    const actor = await getCurrentAdminOrThrow();
    await writeAuditLog(actor, 'PASSWORD_CHANGED', 'adminUsers', actor.id);
    return { ok: true, user: actor } as T;
  }

  // All remaining routes require an active authorized admin
  const actor = await getCurrentAdminOrThrow();

  // Dashboard
  if (path === '/dashboard' && method === 'GET') {
    const range = qs.get('range') || '30d';
    const fromParam = qs.get('from') || '';
    const toParam = qs.get('to') || '';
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

    const istParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    const [istY, istM] = istParts.split('-').map(Number);
    const monthStartIso = new Date(Date.UTC(istY, istM - 1, 1, 0, 0, 0) - 330 * 60 * 1000).toISOString();
    const cutoff24hMs = Date.now() - 24 * 3600 * 1000;
    const cutoff7dMs = Date.now() - 7 * 24 * 3600 * 1000;
    const todayDdMmYyyy = formatIstDate();

    const [leads, quotesSnap, followupsSnap] = await Promise.all([
      loadMergedLeads(),
      getDocs(query(collection(firestore, 'quotes'), limit(300))),
      getDocs(query(collection(firestore, 'followups'), limit(300))),
    ]);

    const activeLeads = leads.filter((l) => l.stage !== 'Archived');
    const inRange = activeLeads.filter(
      (l) => l.created_at >= filterStart && l.created_at < filterEnd
    );

    const newToday = activeLeads.filter((l) => l.created_at >= todayBounds.startIso).length;
    const newThisWeek = activeLeads.filter((l) => l.created_at >= weekBounds.startIso).length;
    const uncontactedList = activeLeads.filter(
      (l) =>
        l.stage === 'New' &&
        !l.first_contacted_at &&
        new Date(l.created_at).getTime() <= cutoff24hMs
    );
    const quotesSentCount = quotesSnap.docs.filter((d) => {
      const q = d.data() as Record<string, unknown>;
      const iso = tsToIso(q.createdAt);
      return (q.status === 'Sent' || q.status === 'Accepted') && iso >= filterStart && iso < filterEnd;
    }).length;
    const wonThisMonthCount = activeLeads.filter(
      (l) => l.stage === 'Won' && l.updated_at >= monthStartIso
    ).length;
    const quotedValueInr = inRange
      .filter((l) => l.stage === 'Quote Sent' || l.stage === 'Negotiation' || l.stage === 'Won')
      .reduce((sum, l) => sum + Number(l.quote_amount || 0), 0);
    const wonValueInr = inRange
      .filter((l) => l.stage === 'Won')
      .reduce((sum, l) => sum + Number(l.quote_amount || 0), 0);

    const stageCount = new Map<string, number>();
    for (const l of inRange) {
      stageCount.set(l.stage, (stageCount.get(l.stage) || 0) + 1);
    }
    const funnelOrder = ['New', 'Contacted', 'Quote Sent', 'Negotiation', 'Won'] as const;
    const funnel = funnelOrder.map((stage, idx) => {
      const count = stageCount.get(stage) || 0;
      const cumulativeCount = funnelOrder
        .slice(idx)
        .reduce((acc, s) => acc + (stageCount.get(s) || 0), 0);
      const prevReached =
        idx === 0
          ? cumulativeCount
          : funnelOrder.slice(idx - 1).reduce((acc, s) => acc + (stageCount.get(s) || 0), 0);
      const conversionPct =
        idx === 0 ? 100 : prevReached > 0 ? Math.round((cumulativeCount / prevReached) * 100) : 0;
      return { stage, count, cumulativeCount, conversionPct };
    });

    const typeMap = new Map<string, number>();
    const sourceMap = new Map<string, number>();
    for (const l of inRange) {
      typeMap.set(l.enquiry_type, (typeMap.get(l.enquiry_type) || 0) + 1);
      sourceMap.set(l.source_page, (sourceMap.get(l.source_page) || 0) + 1);
    }

    const followups: Record<string, unknown>[] = followupsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    }));
    const openFollowups = followups.filter((f) => f.isDone !== true);
    const dueToday = openFollowups
      .filter((f) => String(f.dueDate || '') === todayDdMmYyyy)
      .map((f) => ({
        id: String(f.id || ''),
        lead_id: String(f.leadId || ''),
        title: String(f.title || ''),
        due_date: String(f.dueDate || ''),
        due_time: String(f.dueTime || ''),
        hospital: String(f.hospital || ''),
        contact_name: String(f.contactName || ''),
      }));
    const overdueFollowups = openFollowups
      .filter((f) => String(f.dueIso || '') < todayBounds.startIso)
      .map((f) => ({
        id: String(f.id || ''),
        lead_id: String(f.leadId || ''),
        title: String(f.title || ''),
        due_date: String(f.dueDate || ''),
        due_time: String(f.dueTime || ''),
        hospital: String(f.hospital || ''),
        contact_name: String(f.contactName || ''),
      }));
    const quotesNoReply = activeLeads
      .filter((l) => l.stage === 'Quote Sent' && new Date(l.updated_at).getTime() <= cutoff7dMs)
      .slice(0, 20);

    return {
      ok: true,
      kpis: {
        newToday,
        newThisWeek,
        uncontactedOver24h: uncontactedList.length,
        quotesSentCount,
        wonThisMonthCount,
        quotedValueInr,
        wonValueInr,
      },
      funnel,
      lostCount: stageCount.get('Lost') || 0,
      byEnquiryType: Array.from(typeMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
      bySourcePage: Array.from(sourceMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
      needsAttention: {
        uncontactedOver24h: uncontactedList.slice(0, 20),
        dueToday,
        overdueFollowups,
        quotesNoReply,
      },
      pendingFollowupsCount: openFollowups.length,
    } as T;
  }

  // Leads List
  if (path === '/leads' && method === 'GET') {
    let leads = await loadMergedLeads();
    const search = (qs.get('search') || '').trim().toLowerCase();
    const stage = (qs.get('stage') || '').trim();
    const enquiryType = (qs.get('enquiryType') || '').trim();
    const ownerId = (qs.get('ownerId') || '').trim();
    const city = (qs.get('city') || '').trim().toLowerCase();
    const sourcePage = (qs.get('sourcePage') || '').trim();
    const fromDate = (qs.get('from') || '').trim();
    const toDate = (qs.get('to') || '').trim();

    const cities = Array.from(
      new Set(leads.map((l) => l.delivery_city).filter(Boolean))
    ).sort();

    if (search) {
      leads = leads.filter(
        (l) =>
          l.hospital.toLowerCase().includes(search) ||
          l.contact_name.toLowerCase().includes(search) ||
          l.phone.toLowerCase().includes(search) ||
          l.email.toLowerCase().includes(search) ||
          l.id.toLowerCase().includes(search)
      );
    }
    if (stage) leads = leads.filter((l) => l.stage === stage);
    if (enquiryType) leads = leads.filter((l) => l.enquiry_type === enquiryType);
    if (ownerId) leads = leads.filter((l) => l.owner_id === ownerId);
    if (city) leads = leads.filter((l) => l.delivery_city.toLowerCase() === city);
    if (sourcePage) leads = leads.filter((l) => l.source_page === sourcePage);
    if (fromDate && toDate) {
      const range = parseDdMmYyyyToUtcRange(fromDate, toDate);
      if (range) {
        leads = leads.filter((l) => l.created_at >= range.fromIso && l.created_at < range.toIso);
      }
    }

    const ownersSnap = await getDocs(query(collection(firestore, 'adminUsers'), limit(100)));
    const owners = ownersSnap.docs
      .map((d) => d.data() as Record<string, unknown>)
      .filter((u) => u.isActive === true)
      .map((u) => ({
        id: String(u.uid),
        name: String(u.name),
        email: String(u.email),
        role: String(u.role),
      }));
    if (!owners.some((o) => o.id === actor.id)) {
      owners.unshift({ id: actor.id, name: actor.name, email: actor.email, role: actor.role });
    }

    return { ok: true, leads, owners, cities } as T;
  }

  // Bulk Lead Actions
  if (path === '/leads/bulk' && method === 'POST') {
    const leadIds = Array.isArray(body.leadIds) ? (body.leadIds as string[]) : [];
    const action = String(body.action || '');
    if (leadIds.length === 0) throw new Error('No leads selected.');

    if (action === 'archive') {
      await Promise.all(leadIds.map((id) => upsertLeadPipeline(id, { stage: 'Archived' })));
      await writeAuditLog(actor, 'BULK_STAGE_CHANGE', 'leads', '', `Archived ${leadIds.length} lead(s)`);
    } else if (action === 'change_stage') {
      const stage = String(body.stage || '') as LeadStage;
      const lostReason = String(body.lostReason || '');
      if (stage === 'Lost' && !lostReason) {
        throw new Error('Lost reason is required when marking Lost.');
      }
      await Promise.all(leadIds.map((id) => upsertLeadPipeline(id, { stage, lostReason })));
      await writeAuditLog(actor, 'BULK_STAGE_CHANGE', 'leads', '', `Moved ${leadIds.length} lead(s) to ${stage}`);
    } else if (action === 'assign_owner') {
      const ownerId = String(body.ownerId || '');
      let ownerName = '';
      if (ownerId) {
        const oSnap = await getDoc(doc(firestore, 'adminUsers', ownerId));
        if (oSnap.exists()) ownerName = String(oSnap.data().name || '');
      }
      await Promise.all(leadIds.map((id) => upsertLeadPipeline(id, { ownerId, ownerName })));
      await writeAuditLog(actor, 'ASSIGN_OWNER', 'leads', '', `Assigned ${leadIds.length} lead(s) to ${ownerName || 'Unassigned'}`);
    }
    return { ok: true, count: leadIds.length } as T;
  }

  // Single Lead routes: /leads/:id, /leads/:id/notes, /leads/:id/email
  const leadNotesMatch = /^\/leads\/([^/]+)\/notes$/.exec(path);
  if (leadNotesMatch && method === 'POST') {
    const leadId = decodeURIComponent(leadNotesMatch[1]);
    const noteBody = String(body.body || '').trim().slice(0, 2000);
    if (!noteBody) throw new Error('Note text cannot be empty.');
    const noteId = randomId('NOTE');
    await setDoc(doc(firestore, 'leadNotes', noteId), {
      leadId,
      authorId: actor.id,
      authorName: actor.name.slice(0, 120),
      body: noteBody,
      createdAt: serverTimestamp(),
    });
    await upsertLeadPipeline(leadId, { firstContactedAt: new Date().toISOString() });
    return { ok: true, id: noteId } as T;
  }

  const leadEmailMatch = /^\/leads\/([^/]+)\/email$/.exec(path);
  if (leadEmailMatch && method === 'POST') {
    const leadId = decodeURIComponent(leadEmailMatch[1]);
    const leads = await loadMergedLeads();
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('Lead not found.');

    const templateKey = String(body.templateKey || 'quote_followup');
    const vars = {
      referenceId: lead.id,
      hospital: lead.hospital,
      contactName: lead.contact_name,
      enquiryType: lead.enquiry_type,
      modelAndQuantity: lead.model_and_quantity || 'your requested items',
    };
    const subject = interpolateTemplate(String(body.subject || 'SunMedX Update'), vars).slice(0, 240);
    const textBody = interpolateTemplate(String(body.body || ''), vars).slice(0, 4000);
    if (!subject || !textBody) throw new Error('Email subject and body are required.');

    let sent = false;
    let provider = 'logged_only';
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : '';
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const resp = await fetch('/api/send-email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ to: lead.email, subject, text: textBody }),
      });
      if (resp.ok && (resp.headers.get('content-type') || '').includes('application/json')) {
        const json = await resp.json();
        sent = Boolean(json.sent);
        provider = String(json.provider || (sent ? 'relay' : 'unconfigured'));
      }
    } catch {
      provider = 'logged_only';
    }

    const logId = randomId('EML');
    await setDoc(doc(firestore, 'emailLogs', logId), {
      leadId,
      toEmail: lead.email.slice(0, 160),
      templateKey: templateKey.slice(0, 40),
      subject,
      bodyPreview: textBody,
      provider: sent ? provider : `logged_only (${provider})`,
      sentBy: actor.name.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    if (!lead.first_contacted_at) {
      await upsertLeadPipeline(leadId, { firstContactedAt: new Date().toISOString() });
    }
    await writeAuditLog(actor, 'EMAIL_SENT', 'lead', leadId, `${templateKey} -> ${lead.email}`);
    return {
      ok: true,
      sent,
      provider,
      warning: sent ? '' : 'Email logged in lead history. Add Brevo or Resend keys in Cloudflare Functions to dispatch live emails.',
    } as T;
  }

  const leadIdMatch = /^\/leads\/([^/]+)$/.exec(path);
  if (leadIdMatch) {
    const leadId = decodeURIComponent(leadIdMatch[1]);
    if (method === 'GET') {
      const leads = await loadMergedLeads();
      const lead = leads.find((l) => l.id === leadId);
      if (!lead) throw new Error('Lead not found.');

      const [notesSnap, quotesSnap, followupsSnap, emailsSnap] = await Promise.all([
        getDocs(query(collection(firestore, 'leadNotes'), where('leadId', '==', leadId), limit(100))),
        getDocs(query(collection(firestore, 'quotes'), where('leadId', '==', leadId), limit(50))),
        getDocs(query(collection(firestore, 'followups'), where('leadId', '==', leadId), limit(50))),
        getDocs(query(collection(firestore, 'emailLogs'), where('leadId', '==', leadId), limit(100))),
      ]);

      const normPhone = lead.phone.replace(/\D/g, '').slice(-10);
      const relatedDuplicates = leads
        .filter(
          (l) =>
            l.id !== leadId &&
            (l.email.toLowerCase() === lead.email.toLowerCase() ||
              (normPhone.length >= 7 && l.phone.replace(/\D/g, '').endsWith(normPhone)))
        )
        .slice(0, 10)
        .map((l) => ({
          id: l.id,
          hospital: l.hospital,
          contact_name: l.contact_name,
          stage: l.stage,
          created_at: l.created_at,
        }));

      return {
        ok: true,
        lead,
        notes: notesSnap.docs
          .map((d) => {
            const x = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              author_name: String(x.authorName || ''),
              body: String(x.body || ''),
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
        quotes: quotesSnap.docs.map((d) => mapQuoteDoc(d.id, d.data() as Record<string, unknown>)),
        followups: followupsSnap.docs.map((d) => mapFollowupDoc(d.id, d.data() as Record<string, unknown>)),
        emails: emailsSnap.docs
          .map((d) => {
            const x = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              to_email: String(x.toEmail || ''),
              template_key: String(x.templateKey || ''),
              subject: String(x.subject || ''),
              body_preview: String(x.bodyPreview || ''),
              provider: String(x.provider || ''),
              sent_by: String(x.sentBy || ''),
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
        relatedDuplicates,
      } as T;
    }

    if (method === 'PATCH') {
      const stage = body.stage as LeadStage | undefined;
      const lostReason = typeof body.lostReason === 'string' ? body.lostReason : undefined;
      if (stage === 'Lost' && !lostReason) {
        throw new Error('Moving a lead to Lost requires selecting a reason.');
      }
      let ownerId: string | undefined;
      let ownerName: string | undefined;
      if (typeof body.ownerId === 'string') {
        ownerId = body.ownerId;
        if (!ownerId) {
          ownerName = '';
        } else if (ownerId === actor.id) {
          ownerName = actor.name;
        } else {
          const oSnap = await getDoc(doc(firestore, 'adminUsers', ownerId));
          ownerName = oSnap.exists() ? String(oSnap.data().name || '') : '';
        }
      }
      await upsertLeadPipeline(leadId, {
        stage,
        lostReason,
        ownerId,
        ownerName,
        quoteAmount: typeof body.quoteAmount === 'number' ? body.quoteAmount : undefined,
        nextFollowupAt: typeof body.nextFollowupAt === 'string' ? body.nextFollowupAt : undefined,
      });
      if (stage) {
        await writeAuditLog(actor, 'STAGE_CHANGE', 'lead', leadId, `-> ${stage}${lostReason ? ` (${lostReason})` : ''}`);
      }
      return { ok: true } as T;
    }

    if (method === 'DELETE') {
      if (actor.role !== 'Owner') throw new Error('Owner permission required to delete leads.');
      await Promise.all([
        deleteDoc(doc(firestore, 'enquiries', leadId)),
        deleteDoc(doc(firestore, 'leads', leadId)).catch(() => {}),
      ]);
      await writeAuditLog(actor, 'LEAD_DELETED', 'lead', leadId, 'Permanently deleted lead');
      return { ok: true } as T;
    }
  }

  // Quotes
  if (path === '/quotes' && method === 'GET') {
    const snap = await getDocs(query(collection(firestore, 'quotes'), limit(300)));
    const quotes = snap.docs
      .map((d) => mapQuoteDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { ok: true, quotes } as T;
  }

  if (path === '/quotes' && method === 'POST') {
    const leadId = String(body.leadId || '');
    const leads = await loadMergedLeads();
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('Lead not found.');

    const rawItems = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
    const items: QuoteItem[] = rawItems
      .map((it) => ({
        description: String(it.description || '').trim().slice(0, 240),
        quantity: Math.max(1, Number(it.quantity) || 1),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
      }))
      .filter((it) => it.description.length > 0)
      .slice(0, 50);
    if (items.length === 0) throw new Error('Add at least one line item.');

    const subtotal = items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
    const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
    const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;
    const quoteId = randomId(`QT-${new Date().getFullYear()}`);

    await setDoc(doc(firestore, 'quotes', quoteId), {
      leadId,
      hospital: lead.hospital.slice(0, 160),
      contactName: lead.contact_name.slice(0, 120),
      deliveryCity: lead.delivery_city.slice(0, 100),
      items,
      subtotal,
      gstAmount,
      totalAmount,
      validityDate: String(body.validityDate || formatIstDate(new Date(Date.now() + 14 * 86400 * 1000))).slice(0, 20),
      status: String(body.status || 'Draft'),
      notes: String(body.notes || '').slice(0, 1000),
      createdBy: actor.name.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await upsertLeadPipeline(leadId, { quoteAmount: subtotal });
    await writeAuditLog(actor, 'QUOTE_CREATED', 'quote', quoteId, `Lead ${leadId} · Rs ${subtotal}`);
    return { ok: true, id: quoteId } as T;
  }

  const quoteMatch = /^\/quotes\/([^/]+)$/.exec(path);
  if (quoteMatch && method === 'PATCH') {
    const id = decodeURIComponent(quoteMatch[1]);
    const qRef = doc(firestore, 'quotes', id);
    const qSnap = await getDoc(qRef);
    if (!qSnap.exists()) throw new Error('Quote not found.');
    const cur = qSnap.data() as Record<string, unknown>;
    const patch: Record<string, unknown> = {
      status: String(body.status || cur.status),
      validityDate: String(body.validityDate || cur.validityDate).slice(0, 20),
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 1000) : String(cur.notes || ''),
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray(body.items)) {
      const items: QuoteItem[] = (body.items as Record<string, unknown>[])
        .map((it) => ({
          description: String(it.description || '').trim().slice(0, 240),
          quantity: Math.max(1, Number(it.quantity) || 1),
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        }))
        .filter((it) => it.description.length > 0)
        .slice(0, 50);
      const subtotal = items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
      const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
      patch.items = items;
      patch.subtotal = subtotal;
      patch.gstAmount = gstAmount;
      patch.totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;
    }
    await updateDoc(qRef, patch);
    await writeAuditLog(actor, 'QUOTE_UPDATED', 'quote', id, `Status: ${String(patch.status)}`);
    return { ok: true } as T;
  }

  // Follow-ups
  if (path === '/followups' && method === 'GET') {
    const snap = await getDocs(query(collection(firestore, 'followups'), limit(300)));
    const followups = snap.docs
      .map((d) => mapFollowupDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (a.is_done !== b.is_done ? a.is_done - b.is_done : a.due_iso.localeCompare(b.due_iso)));
    return { ok: true, followups } as T;
  }

  if (path === '/followups' && method === 'POST') {
    const leadId = String(body.leadId || '');
    const title = String(body.title || '').trim().slice(0, 200);
    const dueDate = String(body.dueDate || '').trim();
    const dueTime = String(body.dueTime || '11:00').trim();
    if (!/^\d{2}-\d{2}-\d{4}$/.test(dueDate)) throw new Error('Due date must be DD-MM-YYYY.');
    if (title.length < 2) throw new Error('Follow-up title is required.');

    const leads = await loadMergedLeads();
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('Lead not found.');

    const fuId = randomId('FU');
    const dueIso = parseDdMmYyyyAndTimeToIso(dueDate, dueTime);
    await setDoc(doc(firestore, 'followups', fuId), {
      leadId,
      hospital: lead.hospital.slice(0, 160),
      contactName: lead.contact_name.slice(0, 120),
      phone: lead.phone.slice(0, 30),
      title,
      dueDate: dueDate.slice(0, 20),
      dueTime: dueTime.slice(0, 10),
      dueIso: dueIso.slice(0, 40),
      assignedTo: String(body.assignedTo || actor.name).slice(0, 120),
      reminderNote: String(body.reminderNote || '').slice(0, 400),
      isDone: false,
      completedAt: '',
      createdBy: actor.name.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    await upsertLeadPipeline(leadId, { nextFollowupAt: `${dueDate} ${dueTime} IST` });
    return { ok: true, id: fuId } as T;
  }

  const fuMatch = /^\/followups\/([^/]+)$/.exec(path);
  if (fuMatch && method === 'PATCH') {
    const id = decodeURIComponent(fuMatch[1]);
    const isDone = Boolean(body.isDone);
    await updateDoc(doc(firestore, 'followups', id), {
      isDone,
      completedAt: isDone ? new Date().toISOString() : '',
    });
    return { ok: true } as T;
  }

  // Waitlist Notify List
  if (path === '/notify' && method === 'GET') {
    const snap = await getDocs(query(collection(firestore, 'waitlist'), limit(500)));
    const signups = snap.docs
      .map((d) => {
        const x = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          email: String(x.email || ''),
          hospital: String(x.hospital || ''),
          modules: Array.isArray(x.modules) ? (x.modules as string[]) : [],
          created_at: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { ok: true, signups } as T;
  }

  // Templates
  if (path === '/templates' && method === 'GET') {
    const snap = await getDocs(query(collection(firestore, 'emailTemplates'), limit(20)));
    const map = new Map<string, Record<string, unknown>>();
    snap.forEach((d) => map.set(d.id, d.data() as Record<string, unknown>));
    const templates = DEFAULT_TEMPLATES.map((def) => {
      const saved = map.get(def.template_key);
      return {
        template_key: def.template_key,
        name: String(saved?.name || def.name),
        subject: String(saved?.subject || def.subject),
        body: String(saved?.body || def.body),
        updated_by: String(saved?.updatedBy || 'default'),
        updated_at: saved?.updatedAt ? tsToIso(saved.updatedAt) : new Date().toISOString(),
      };
    });
    return { ok: true, templates } as T;
  }

  const tplMatch = /^\/templates\/([^/]+)$/.exec(path);
  if (tplMatch && method === 'PUT') {
    const key = decodeURIComponent(tplMatch[1]);
    const def = DEFAULT_TEMPLATES.find((t) => t.template_key === key);
    if (!def) throw new Error('Invalid template key.');
    const subject = String(body.subject || '').trim().slice(0, 240);
    const tplBody = String(body.body || '').trim().slice(0, 4000);
    if (!subject || !tplBody) throw new Error('Subject and body are required.');
    await setDoc(doc(firestore, 'emailTemplates', key), {
      templateKey: key,
      name: def.name,
      subject,
      body: tplBody,
      updatedBy: actor.name.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actor, 'TEMPLATE_UPDATED', 'emailTemplates', key);
    return { ok: true } as T;
  }

  // Users, Pending Access & Audit Logs (Owner only)
  if (path === '/users' && method === 'GET') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const snap = await getDocs(query(collection(firestore, 'adminUsers'), limit(100)));
    const users = snap.docs.map((d) => {
      const x = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(x.name || ''),
        email: String(x.email || ''),
        role: (x.role === 'Owner' ? 'Owner' : 'Team') as AdminRole,
        must_change_password: 0,
        is_active: x.isActive === true ? 1 : 0,
        created_at: tsToIso(x.createdAt),
      };
    });
    return { ok: true, users } as T;
  }

  if (path === '/pending-access' && method === 'GET') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const snap = await getDocs(query(collection(firestore, 'pendingAccess'), limit(50)));
    const pending = snap.docs.map((d) => {
      const x = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(x.name || ''),
        email: String(x.email || ''),
        created_at: tsToIso(x.createdAt),
      };
    });
    return { ok: true, pending } as T;
  }

  const approveMatch = /^\/pending-access\/([^/]+)\/approve$/.exec(path);
  if (approveMatch && method === 'POST') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const uid = decodeURIComponent(approveMatch[1]);
    const pSnap = await getDoc(doc(firestore, 'pendingAccess', uid));
    if (!pSnap.exists()) throw new Error('Pending request not found.');
    const p = pSnap.data() as Record<string, unknown>;
    const role: AdminRole = body.role === 'Owner' ? 'Owner' : 'Team';
    await setDoc(doc(firestore, 'adminUsers', uid), {
      uid,
      name: String(p.name || 'Team Member').slice(0, 120),
      email: String(p.email || '').slice(0, 160),
      role,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await deleteDoc(doc(firestore, 'pendingAccess', uid));
    await writeAuditLog(actor, 'USER_APPROVED', 'adminUsers', uid, `${String(p.email)} (${role})`);
    return { ok: true } as T;
  }

  const pendingDelMatch = /^\/pending-access\/([^/]+)$/.exec(path);
  if (pendingDelMatch && method === 'DELETE') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const uid = decodeURIComponent(pendingDelMatch[1]);
    await deleteDoc(doc(firestore, 'pendingAccess', uid));
    await writeAuditLog(actor, 'USER_REQUEST_DISMISSED', 'pendingAccess', uid);
    return { ok: true } as T;
  }

  const userPatchMatch = /^\/users\/([^/]+)$/.exec(path);
  if (userPatchMatch && method === 'PATCH') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const id = decodeURIComponent(userPatchMatch[1]);
    if (id === actor.id && body.isActive === false) {
      throw new Error('You cannot deactivate your own account.');
    }
    const uRef = doc(firestore, 'adminUsers', id);
    const uSnap = await getDoc(uRef);
    if (!uSnap.exists()) throw new Error('User not found.');
    const cur = uSnap.data() as Record<string, unknown>;
    const nextRole: AdminRole =
      body.role === 'Owner' || body.role === 'Team' ? body.role : cur.role === 'Owner' ? 'Owner' : 'Team';
    const nextActive = typeof body.isActive === 'boolean' ? body.isActive : cur.isActive === true;
    await updateDoc(uRef, {
      role: nextRole,
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actor, 'USER_UPDATED', 'adminUsers', id, `role=${nextRole}, active=${nextActive}`);
    return { ok: true } as T;
  }

  if (path === '/audit-logs' && method === 'GET') {
    if (actor.role !== 'Owner') throw new Error('Owner permission required.');
    const snap = await getDocs(query(collection(firestore, 'auditLogs'), limit(200)));
    const logs = snap.docs
      .map((d) => {
        const x = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          actor_name: String(x.actorName || ''),
          actor_email: String(x.actorEmail || ''),
          action: String(x.action || ''),
          target_type: String(x.targetType || ''),
          target_id: String(x.targetId || ''),
          details: String(x.details || ''),
          ist_time: String(x.istTime || ''),
          created_at: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { ok: true, logs } as T;
  }

  if (path === '/settings' && method === 'GET') {
    return {
      ok: true,
      config: {
        emailProvider: 'Cloudflare Pages Function (Brevo / Resend)',
        leadAlertConfigured: true,
        demoSeedingEnabled: false,
        sessionTimeoutHours: 8,
        lockoutPolicy: 'Firebase Authentication (Verified Email + RBAC)',
        envStatus: {
          ADMIN_EMAIL: false,
          ADMIN_PASSWORD: false,
          SESSION_SECRET: false,
          BREVO_API_KEY: false,
          RESEND_API_KEY: false,
          LEAD_ALERT_TO_EMAIL: false,
          LEAD_ALERT_FROM_EMAIL: false,
          SEED_DEMO: false,
          VITE_FIREBASE_API_KEY: Boolean(import.meta.env.VITE_FIREBASE_API_KEY),
          VITE_FIREBASE_AUTH_DOMAIN: Boolean(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
          VITE_FIREBASE_PROJECT_ID: Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID),
          VITE_FIREBASE_STORAGE_BUCKET: Boolean(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
          VITE_FIREBASE_MESSAGING_SENDER_ID: Boolean(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
          VITE_FIREBASE_APP_ID: Boolean(import.meta.env.VITE_FIREBASE_APP_ID),
          VITE_FIREBASE_FIRESTORE_DATABASE_ID: Boolean(import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID),
        },
      },
    } as T;
  }

  throw new Error(`Unsupported admin action: ${method} ${path}`);
}

function mapQuoteDoc(id: string, x: Record<string, unknown>) {
  return {
    id,
    lead_id: String(x.leadId || ''),
    hospital: String(x.hospital || ''),
    contact_name: String(x.contactName || ''),
    delivery_city: String(x.deliveryCity || ''),
    items_json: JSON.stringify(Array.isArray(x.items) ? x.items : []),
    subtotal: Number(x.subtotal || 0),
    gst_amount: Number(x.gstAmount || 0),
    total_amount: Number(x.totalAmount || 0),
    validity_date: String(x.validityDate || ''),
    status: String(x.status || 'Draft') as 'Draft' | 'Sent' | 'Accepted' | 'Rejected',
    notes: String(x.notes || ''),
    created_by: String(x.createdBy || ''),
    created_at: tsToIso(x.createdAt),
    updated_at: tsToIso(x.updatedAt),
  };
}

function mapFollowupDoc(id: string, x: Record<string, unknown>) {
  return {
    id,
    lead_id: String(x.leadId || ''),
    hospital: String(x.hospital || ''),
    contact_name: String(x.contactName || ''),
    phone: String(x.phone || ''),
    title: String(x.title || ''),
    due_date: String(x.dueDate || ''),
    due_time: String(x.dueTime || '11:00'),
    due_iso: String(x.dueIso || ''),
    assigned_to: String(x.assignedTo || ''),
    reminder_note: String(x.reminderNote || ''),
    is_done: x.isDone === true ? 1 : 0,
    completed_at: String(x.completedAt || ''),
    created_by: String(x.createdBy || ''),
    created_at: tsToIso(x.createdAt),
  };
}

interface StaticAssetFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: StaticAssetFetcher;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  LEAD_ALERT_TO_EMAIL?: string;
  LEAD_ALERT_FROM_EMAIL?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_FIRESTORE_DATABASE_ID?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_FIRESTORE_DATABASE_ID?: string;
}

interface JwkKey {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

interface FirebaseTokenPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
}

const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0652346751';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-1b54479d-0a4f-4883-ae55-c2efe61216fe';
const BOOTSTRAPPED_OWNERS = new Set([
  'gml87518@gmail.com',
  'krishnadigitalai@gmail.com',
]);
const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_JSON_BYTES = 32 * 1024;
const MAX_FORM_BYTES = 10 * 1024 * 1024;

let cachedJwks: { keys: JwkKey[]; expiresAt: number } | null = null;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(input: string): T {
  const bytes = base64UrlToBytes(input);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

async function getGoogleJwks(): Promise<JwkKey[]> {
  if (cachedJwks && cachedJwks.expiresAt > Date.now()) {
    return cachedJwks.keys;
  }
  const resp = await fetch(GOOGLE_JWK_URL);
  if (!resp.ok) {
    throw new Error('Unable to load authentication keys.');
  }
  const data = (await resp.json()) as { keys?: JwkKey[] };
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error('Authentication keys unavailable.');
  }
  const cacheControl = resp.headers.get('Cache-Control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  cachedJwks = { keys: data.keys, expiresAt: Date.now() + maxAgeSec * 1000 };
  return data.keys;
}

async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<FirebaseTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header: { alg?: string; kid?: string };
  let payload: FirebaseTokenPayload;
  try {
    header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
    payload = decodeBase64UrlJson<FirebaseTokenPayload>(parts[1]);
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) return null;
  if (payload.email_verified !== true || !payload.email) return null;

  const jwks = await getGoogleJwks();
  const jwk = jwks.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk || !jwk.n || !jwk.e) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlToBytes(parts[2]);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );
  return valid ? payload : null;
}

async function isAuthorizedTeamMember(
  token: string,
  payload: FirebaseTokenPayload,
  projectId: string,
  databaseId: string
): Promise<boolean> {
  const email = (payload.email || '').trim().toLowerCase();
  if (email && BOOTSTRAPPED_OWNERS.has(email)) {
    return true;
  }
  if (!payload.sub) return false;

  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/adminUsers/${encodeURIComponent(
    payload.sub
  )}`;
  const resp = await fetch(docUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) return false;
  const docJson = (await resp.json()) as {
    fields?: { isActive?: { booleanValue?: boolean } };
  };
  return docJson.fields?.isActive?.booleanValue === true;
}

async function dispatchEmail(
  env: WorkerEnv,
  params: { to: string; subject: string; html: string; text?: string; replyTo?: string }
): Promise<{ sent: boolean; provider: string }> {
  const to = stripHeaderBreaks(params.to).slice(0, 160);
  if (!EMAIL_RE.test(to)) {
    return { sent: false, provider: 'invalid_recipient' };
  }

  const fromEmail = stripHeaderBreaks(env.LEAD_ALERT_FROM_EMAIL || 'portal@sunmedx.com').slice(0, 160);
  const subject = stripHeaderBreaks(params.subject).slice(0, 240);
  const cleanReplyTo = params.replyTo ? stripHeaderBreaks(params.replyTo).slice(0, 160) : '';
  const replyTo = cleanReplyTo && EMAIL_RE.test(cleanReplyTo) ? cleanReplyTo : '';

  const brevoKey = (env.BREVO_API_KEY || '').trim();
  const resendKey = (env.RESEND_API_KEY || '').trim();

  if (brevoKey) {
    const payload: Record<string, unknown> = {
      sender: { name: 'SunMedX Portal', email: fromEmail },
      to: [{ email: to }],
      subject,
      htmlContent: params.html,
    };
    if (params.text) payload.textContent = params.text;
    if (replyTo) payload.replyTo = { email: replyTo };
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return { sent: resp.ok, provider: 'brevo' };
  }

  if (resendKey) {
    const payload: Record<string, unknown> = {
      from: `SunMedX Portal <${fromEmail}>`,
      to: [to],
      subject,
      html: params.html,
    };
    if (params.text) payload.text = params.text;
    if (replyTo) payload.reply_to = replyTo;
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return { sent: resp.ok, provider: 'resend' };
  }

  return { sent: false, provider: 'unconfigured' };
}

async function handleEnquiries(request: Request, env: WorkerEnv): Promise<Response> {
  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > MAX_FORM_BYTES) {
    return Response.json({ ok: false, error: 'Payload too large.' }, { status: 413 });
  }

  const form = await request.formData();
  const websiteUrl = String(form.get('websiteUrl') || '').trim();
  if (websiteUrl) {
    return Response.json({ ok: false, error: 'Rejected.' }, { status: 400 });
  }

  const referenceId = stripHeaderBreaks(String(form.get('referenceId') || '')).slice(0, 40);
  const hospital = stripHeaderBreaks(String(form.get('hospital') || '')).slice(0, 160);
  const contactName = stripHeaderBreaks(String(form.get('contactName') || '')).slice(0, 120);
  const phone = stripHeaderBreaks(String(form.get('phone') || '')).slice(0, 30);
  const email = stripHeaderBreaks(String(form.get('email') || '')).slice(0, 160);
  const enquiryType = stripHeaderBreaks(String(form.get('enquiryType') || '')).slice(0, 40);
  const modelAndQuantity = String(form.get('modelAndQuantity') || '').slice(0, 200);
  const deliveryCity = String(form.get('deliveryCity') || '').slice(0, 100);
  const message = String(form.get('message') || '').slice(0, 2500);
  const sourcePage = String(form.get('sourcePage') || 'Portal').slice(0, 80);

  if (!hospital || !contactName || !email || !EMAIL_RE.test(email)) {
    return Response.json({ ok: false, error: 'Please provide valid enquiry details.' }, { status: 400 });
  }

  const alertTo = stripHeaderBreaks(env.LEAD_ALERT_TO_EMAIL || '');
  let emailDispatched = false;

  if (alertTo && EMAIL_RE.test(alertTo)) {
    const alertHtml = `<div style="font-family:Arial,sans-serif;max-width:600px">
      <h2 style="color:#1F1F6B">New SunMedX Enquiry (${escapeHtml(referenceId)})</h2>
      <p><strong>Type:</strong> ${escapeHtml(enquiryType)} &middot; <strong>Source:</strong> ${escapeHtml(sourcePage)}</p>
      <p><strong>Hospital:</strong> ${escapeHtml(hospital)}<br/>
      <strong>Contact:</strong> ${escapeHtml(contactName)}<br/>
      <strong>Phone:</strong> ${escapeHtml(phone)}<br/>
      <strong>Email:</strong> ${escapeHtml(email)}<br/>
      <strong>Model &amp; Qty:</strong> ${escapeHtml(modelAndQuantity || '-')}<br/>
      <strong>City:</strong> ${escapeHtml(deliveryCity || '-')}</p>
      <p>${escapeHtml(message || 'No additional message.')}</p>
    </div>`;
    const res = await dispatchEmail(env, {
      to: alertTo,
      subject: `[SunMedX Enquiry] ${enquiryType} - ${hospital} (${referenceId})`,
      html: alertHtml,
      replyTo: email,
    });
    emailDispatched = res.sent;
  }

  const ackHtml = `<div style="font-family:Arial,sans-serif;max-width:600px">
    <h2 style="color:#1F1F6B">SunMed<span style="color:#D9232D">X</span></h2>
    <p>Dear ${escapeHtml(contactName)},</p>
    <p>Thank you for contacting SunMedX for <strong>${escapeHtml(hospital)}</strong> (Reference: <strong>${escapeHtml(referenceId)}</strong>).</p>
    <p>We will reply within one working day (Mon&ndash;Sat, 10:00 AM&ndash;6:00 PM IST).</p>
  </div>`;
  await dispatchEmail(env, {
    to: email,
    subject: `We received your SunMedX enquiry (${referenceId})`,
    html: ackHtml,
  }).catch(() => {});

  return Response.json({ ok: true, referenceId, emailDispatched });
}

async function handleWaitlist(request: Request, env: WorkerEnv): Promise<Response> {
  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > MAX_JSON_BYTES) {
    return Response.json({ ok: false, error: 'Payload too large.' }, { status: 413 });
  }

  const body = (await request.json()) as {
    email?: string;
    hospital?: string;
    modules?: unknown;
    websiteUrl?: string;
  };
  if (body.websiteUrl) {
    return Response.json({ ok: false, error: 'Rejected.' }, { status: 400 });
  }

  const email = stripHeaderBreaks(String(body.email || '')).slice(0, 160);
  const hospital = stripHeaderBreaks(String(body.hospital || '')).slice(0, 160);
  const modules = Array.isArray(body.modules)
    ? body.modules.slice(0, 4).map((m) => String(m).slice(0, 80))
    : [];

  if (!email || !EMAIL_RE.test(email)) {
    return Response.json({ ok: false, error: 'Please provide a valid email address.' }, { status: 400 });
  }

  const alertTo = stripHeaderBreaks(env.LEAD_ALERT_TO_EMAIL || '');
  let emailDispatched = false;
  if (alertTo && EMAIL_RE.test(alertTo)) {
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
      <h2 style="color:#1F1F6B">SunMedX Coming Soon Signup</h2>
      <p><strong>Email:</strong> ${escapeHtml(email)}<br/>
      <strong>Hospital:</strong> ${escapeHtml(hospital || '-')}<br/>
      <strong>Modules:</strong> ${escapeHtml(modules.join(', '))}</p>
    </div>`;
    const res = await dispatchEmail(env, {
      to: alertTo,
      subject: `[SunMedX Waitlist] ${email}`,
      html,
      replyTo: email,
    });
    emailDispatched = res.sent;
  }

  return Response.json({ ok: true, modules, emailDispatched });
}

async function handleSendEmail(request: Request, env: WorkerEnv): Promise<Response> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return Response.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }
  const token = authHeader.slice(7).trim();
  const projectId = (env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
  const databaseId = (env.FIREBASE_FIRESTORE_DATABASE_ID || DEFAULT_FIRESTORE_DATABASE_ID).trim();

  const tokenPayload = await verifyFirebaseIdToken(token, projectId);
  if (!tokenPayload) {
    return Response.json({ ok: false, error: 'Invalid or expired session.' }, { status: 401 });
  }

  const authorized = await isAuthorizedTeamMember(token, tokenPayload, projectId, databaseId);
  if (!authorized) {
    return Response.json({ ok: false, error: 'Team access required.' }, { status: 403 });
  }

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > MAX_JSON_BYTES) {
    return Response.json({ ok: false, error: 'Payload too large.' }, { status: 413 });
  }

  const body = (await request.json()) as {
    to?: string;
    subject?: string;
    text?: string;
    replyTo?: string;
  };
  const to = stripHeaderBreaks(String(body.to || '')).slice(0, 160);
  const subject = stripHeaderBreaks(String(body.subject || '')).slice(0, 240);
  const text = String(body.text || '').trim().slice(0, 4000);
  if (!to || !EMAIL_RE.test(to) || !subject || !text) {
    return Response.json({ ok: false, error: 'Missing or invalid email fields.' }, { status: 400 });
  }

  const html = `<div style="font-family:Arial,sans-serif;color:#0f172a;max-width:600px"><div style="border-bottom:3px solid #1F1F6B;padding-bottom:10px;margin-bottom:14px"><strong style="color:#1F1F6B">SunMed<span style="color:#D9232D">X</span></strong></div>${text
    .split(/\n{2,}/)
    .map((p) => `<p style="line-height:1.6;margin:0 0 12px">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('')}</div>`;

  const result = await dispatchEmail(env, {
    to,
    subject,
    html,
    text,
    replyTo: body.replyTo,
  });
  return Response.json({ ok: true, ...result });
}

function handleFirebaseConfig(env: WorkerEnv): Response {
  const apiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
  const projectId = (env.VITE_FIREBASE_PROJECT_ID || env.FIREBASE_PROJECT_ID || '').trim();
  const appId = (env.VITE_FIREBASE_APP_ID || '').trim();
  const authDomain = (env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
  const storageBucket = (env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
  const messagingSenderId = (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
  const firestoreDatabaseId = (
    env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    env.FIREBASE_FIRESTORE_DATABASE_ID ||
    ''
  ).trim();

  if (!apiKey || !projectId || !appId) {
    return Response.json(
      { ok: false, error: 'Firebase Web configuration not set in Worker runtime environment.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return Response.json(
    {
      ok: true,
      config: {
        apiKey,
        authDomain,
        projectId,
        storageBucket,
        messagingSenderId,
        appId,
        firestoreDatabaseId,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === '/api/firebase-config') {
      if (request.method !== 'GET') {
        return Response.json({ ok: false, error: 'Method not allowed.' }, { status: 405 });
      }
      if (!isSameOrigin(request)) {
        return Response.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
      }
      return handleFirebaseConfig(env);
    }

    if (
      pathname === '/api/enquiries' ||
      pathname === '/api/waitlist' ||
      pathname === '/api/send-email'
    ) {
      if (request.method !== 'POST') {
        return Response.json({ ok: false, error: 'Method not allowed.' }, { status: 405 });
      }
      if (!isSameOrigin(request)) {
        return Response.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
      }
      try {
        if (pathname === '/api/enquiries') return await handleEnquiries(request, env);
        if (pathname === '/api/waitlist') return await handleWaitlist(request, env);
        return await handleSendEmail(request, env);
      } catch {
        return Response.json({ ok: false, error: 'Relay error.' }, { status: 500 });
      }
    }

    return Response.json({ ok: false, error: 'API endpoint not found.' }, { status: 404 });
  },
};

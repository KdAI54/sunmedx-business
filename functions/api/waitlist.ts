import { dispatchEmail } from './send-email';

interface Env {
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  LEAD_ALERT_TO_EMAIL?: string;
  LEAD_ALERT_FROM_EMAIL?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  try {
    const body = (await context.request.json()) as {
      email?: string;
      hospital?: string;
      modules?: string[];
      websiteUrl?: string;
    };
    if (body.websiteUrl) {
      return Response.json({ ok: false, error: 'Rejected.' }, { status: 400 });
    }
    const email = String(body.email || '').trim().slice(0, 160);
    const hospital = String(body.hospital || '').trim().slice(0, 160);
    const modules = Array.isArray(body.modules) ? body.modules.slice(0, 4).map((m) => String(m)) : [];

    const alertTo = (context.env.LEAD_ALERT_TO_EMAIL || '').trim();
    let emailDispatched = false;
    if (alertTo) {
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
        <h2 style="color:#1F1F6B">SunMedX Coming Soon Signup</h2>
        <p><strong>Email:</strong> ${escapeHtml(email)}<br/>
        <strong>Hospital:</strong> ${escapeHtml(hospital || '-')}<br/>
        <strong>Modules:</strong> ${escapeHtml(modules.join(', '))}</p>
      </div>`;
      const res = await dispatchEmail(context.env, {
        to: alertTo,
        subject: `[SunMedX Waitlist] ${email}`,
        html,
        replyTo: email,
      });
      emailDispatched = res.sent;
    }

    return Response.json({ ok: true, modules, emailDispatched });
  } catch {
    return Response.json({ ok: false, error: 'Relay error.' }, { status: 500 });
  }
}

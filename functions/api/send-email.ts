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

export async function dispatchEmail(
  env: Env,
  params: { to: string; subject: string; html: string; text?: string; replyTo?: string }
): Promise<{ sent: boolean; provider: string }> {
  const fromEmail = (env.LEAD_ALERT_FROM_EMAIL || 'portal@sunmedx.com').trim();
  const brevoKey = (env.BREVO_API_KEY || '').trim();
  const resendKey = (env.RESEND_API_KEY || '').trim();

  if (brevoKey) {
    const payload: Record<string, unknown> = {
      sender: { name: 'SunMedX Portal', email: fromEmail },
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
    };
    if (params.text) payload.textContent = params.text;
    if (params.replyTo) payload.replyTo = { email: params.replyTo };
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
      to: [params.to],
      subject: params.subject,
      html: params.html,
    };
    if (params.text) payload.text = params.text;
    if (params.replyTo) payload.reply_to = params.replyTo;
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

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  try {
    const body = (await context.request.json()) as {
      to?: string;
      subject?: string;
      text?: string;
      replyTo?: string;
    };
    const to = String(body.to || '').trim().slice(0, 160);
    const subject = String(body.subject || '').trim().slice(0, 240);
    const text = String(body.text || '').trim().slice(0, 4000);
    if (!to || !subject || !text) {
      return Response.json({ ok: false, error: 'Missing email fields.' }, { status: 400 });
    }
    const html = `<div style="font-family:Arial,sans-serif;color:#0f172a;max-width:600px"><div style="border-bottom:3px solid #1F1F6B;padding-bottom:10px;margin-bottom:14px"><strong style="color:#1F1F6B">SunMed<span style="color:#D9232D">X</span></strong></div>${text
      .split(/\n{2,}/)
      .map((p) => `<p style="line-height:1.6;margin:0 0 12px">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
      .join('')}</div>`;
    const result = await dispatchEmail(context.env, {
      to,
      subject,
      html,
      text,
      replyTo: body.replyTo,
    });
    return Response.json({ ok: true, ...result });
  } catch {
    return Response.json({ ok: false, sent: false, provider: 'error' }, { status: 500 });
  }
}

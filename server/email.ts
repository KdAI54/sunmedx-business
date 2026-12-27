import crypto from 'node:crypto';
import { db, formatIstDateTime } from './db.ts';

export interface EmailDispatchOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  attachment?: {
    filename: string;
    contentBase64: string;
    contentType: string;
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function interpolateTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key) => vars[key] ?? '');
}

export function textToHtmlParagraphs(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p style="margin: 0 0 12px 0; line-height: 1.6;">${block.replace(/\n/g, '<br />')}</p>`)
    .join('');
}

export async function sendTransactionalEmail(
  opts: EmailDispatchOptions
): Promise<{ sent: boolean; provider: string }> {
  const fromEmail = process.env.LEAD_ALERT_FROM_EMAIL?.trim() || 'portal@sunmedx.com';
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (!opts.to) {
    return { sent: false, provider: 'none' };
  }

  if (brevoKey) {
    const body: Record<string, unknown> = {
      sender: { name: 'SunMedX Portal', email: fromEmail },
      to: [{ email: opts.to }],
      subject: opts.subject,
      htmlContent: opts.html,
    };
    if (opts.text) {
      body.textContent = opts.text;
    }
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
      from: `SunMedX Portal <${fromEmail}>`,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
    };
    if (opts.text) {
      body.text = opts.text;
    }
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

export function logLeadEmail(params: {
  leadId: string;
  toEmail: string;
  templateKey: string;
  subject: string;
  bodyPreview: string;
  provider: string;
  sentBy: string;
}): void {
  const id = `EML-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  db.prepare(`
    INSERT INTO email_logs (id, lead_id, to_email, template_key, subject, body_preview, provider, sent_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.leadId,
    params.toEmail,
    params.templateKey,
    params.subject.slice(0, 240),
    params.bodyPreview.slice(0, 600),
    params.provider,
    params.sentBy,
    new Date().toISOString()
  );
}

export async function sendEnquiryAcknowledgement(lead: {
  id: string;
  hospital: string;
  contactName: string;
  email: string;
  enquiryType: string;
  modelAndQuantity: string;
}): Promise<{ sent: boolean; provider: string }> {
  const tpl = db
    .prepare('SELECT subject, body FROM email_templates WHERE template_key = ?')
    .get('acknowledgement') as { subject: string; body: string } | undefined;

  const settings = db
    .prepare('SELECT brand_name, legal_entity, support_hours FROM business_settings WHERE id = 1')
    .get() as { brand_name: string; legal_entity: string; support_hours: string } | undefined;
  const brandName = settings?.brand_name || 'SunMedX';
  const legalEntity = settings?.legal_entity || 'R K Enterprises';
  const supportHours = settings?.support_hours || 'Mon–Sat 10:00 AM–6:00 PM IST';

  const vars = {
    referenceId: lead.id,
    hospital: lead.hospital,
    contactName: lead.contactName,
    enquiryType: lead.enquiryType,
    modelAndQuantity: lead.modelAndQuantity || 'your requested items',
    brandName,
    legalEntity,
    supportHours,
  };

  const subject = interpolateTemplate(
    tpl?.subject || `We received your ${brandName} enquiry ({{referenceId}})`,
    vars
  );
  const bodyText = interpolateTemplate(
    tpl?.body ||
      `Dear {{contactName}},\n\nThank you for contacting ${brandName} regarding {{enquiryType}} for {{hospital}}. We will reply within one working day.\n\nRegards,\n${brandName} Team`,
    vars
  );

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px;">
      <div style="border-bottom: 3px solid #1F1F6B; padding-bottom: 12px; margin-bottom: 16px;">
        <strong style="font-size: 18px; color: #1F1F6B;">${escapeHtml(brandName)}</strong>
      </div>
      ${textToHtmlParagraphs(bodyText)}
      <p style="margin-top: 20px; font-size: 12px; color: #64748b;">
        ${escapeHtml(brandName)} is a brand of ${escapeHtml(legalEntity)} · ${escapeHtml(supportHours)} · Sent on ${escapeHtml(formatIstDateTime())}
      </p>
    </div>
  `;

  let result = { sent: false, provider: 'unconfigured' };
  try {
    result = await sendTransactionalEmail({
      to: lead.email,
      subject,
      html,
      text: bodyText,
    });
  } catch (err) {
    console.error('Submitter acknowledgement email failed:', err);
    result = { sent: false, provider: 'error' };
  }

  logLeadEmail({
    leadId: lead.id,
    toEmail: lead.email,
    templateKey: 'acknowledgement',
    subject,
    bodyPreview: bodyText,
    provider: result.sent ? result.provider : `not_sent (${result.provider})`,
    sentBy: 'System (Auto)',
  });

  return result;
}

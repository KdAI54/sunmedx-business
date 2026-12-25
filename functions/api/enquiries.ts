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
    const form = await context.request.formData();
    const websiteUrl = String(form.get('websiteUrl') || '').trim();
    if (websiteUrl) {
      return Response.json({ ok: false, error: 'Rejected.' }, { status: 400 });
    }

    const referenceId = String(form.get('referenceId') || '').slice(0, 40);
    const hospital = String(form.get('hospital') || '').slice(0, 160);
    const contactName = String(form.get('contactName') || '').slice(0, 120);
    const phone = String(form.get('phone') || '').slice(0, 30);
    const email = String(form.get('email') || '').slice(0, 160);
    const enquiryType = String(form.get('enquiryType') || '').slice(0, 40);
    const modelAndQuantity = String(form.get('modelAndQuantity') || '').slice(0, 200);
    const deliveryCity = String(form.get('deliveryCity') || '').slice(0, 100);
    const message = String(form.get('message') || '').slice(0, 2500);
    const sourcePage = String(form.get('sourcePage') || 'Portal').slice(0, 80);

    const alertTo = (context.env.LEAD_ALERT_TO_EMAIL || '').trim();
    let emailDispatched = false;

    if (alertTo) {
      const alertHtml = `<div style="font-family:Arial,sans-serif;max-width:600px">
        <h2 style="color:#1F1F6B">New SunMedX Enquiry (${escapeHtml(referenceId)})</h2>
        <p><strong>Type:</strong> ${escapeHtml(enquiryType)} · <strong>Source:</strong> ${escapeHtml(sourcePage)}</p>
        <p><strong>Hospital:</strong> ${escapeHtml(hospital)}<br/>
        <strong>Contact:</strong> ${escapeHtml(contactName)}<br/>
        <strong>Phone:</strong> ${escapeHtml(phone)}<br/>
        <strong>Email:</strong> ${escapeHtml(email)}<br/>
        <strong>Model & Qty:</strong> ${escapeHtml(modelAndQuantity || '-')}<br/>
        <strong>City:</strong> ${escapeHtml(deliveryCity || '-')}</p>
        <p>${escapeHtml(message || 'No additional message.')}</p>
      </div>`;
      const res = await dispatchEmail(context.env, {
        to: alertTo,
        subject: `[SunMedX Enquiry] ${enquiryType} - ${hospital} (${referenceId})`,
        html: alertHtml,
        replyTo: email,
      });
      emailDispatched = res.sent;
    }

    if (email) {
      const ackHtml = `<div style="font-family:Arial,sans-serif;max-width:600px">
        <h2 style="color:#1F1F6B">SunMed<span style="color:#D9232D">X</span></h2>
        <p>Dear ${escapeHtml(contactName)},</p>
        <p>Thank you for contacting SunMedX for <strong>${escapeHtml(hospital)}</strong> (Reference: <strong>${escapeHtml(referenceId)}</strong>).</p>
        <p>We will reply within one working day (Mon–Sat, 10:00 AM–6:00 PM IST).</p>
      </div>`;
      await dispatchEmail(context.env, {
        to: email,
        subject: `We received your SunMedX enquiry (${referenceId})`,
        html: ackHtml,
      }).catch(() => {});
    }

    return Response.json({ ok: true, referenceId, emailDispatched });
  } catch {
    return Response.json({ ok: false, error: 'Relay error.' }, { status: 500 });
  }
}

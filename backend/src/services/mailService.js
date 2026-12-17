import nodemailer from 'nodemailer';

/**
 * Unified transactional email service for LucoHire.
 * Tries Resend REST API first (if configured), then falls back to SMTP via nodemailer.
 */
export async function sendEmail({ to, subject, html, text }) {
  const cleanTo = String(to || '').trim();
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { sent: false, provider: 'none', error: 'Invalid recipient email address' };
  }

  const resendKey = (process.env.RESEND_API_KEY || '').replace(/^"|"$/g, '').trim();
  const resendFrom = (
    process.env.RESEND_FROM_EMAIL ||
    process.env.EMAIL_FROM ||
    'LucoHire <onboarding@resend.dev>'
  ).replace(/^"|"$/g, '').trim();

  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendKey}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          from: resendFrom,
          to: [cleanTo],
          subject,
          html: html || `<pre>${text || ''}</pre>`,
          text: text || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.id) {
        return { sent: true, provider: 'resend', id: data.id };
      }
      console.warn('[MAIL] Resend delivery failed:', res.status, data?.message || data);
    } catch (err) {
      console.warn('[MAIL] Resend request error:', err?.message || err);
    }
  }

  const smtpHost = (process.env.SMTP_HOST || '').replace(/^"|"$/g, '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpSecure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || smtpPort === 465;
  const smtpUser = (process.env.SMTP_USER || '').replace(/^"|"$/g, '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').replace(/^"|"$/g, '').trim();
  const fromAddr = (
    process.env.EMAIL_FROM ||
    (smtpUser ? `${process.env.EMAIL_FROM_NAME || 'LucoHire'} <${smtpUser}>` : 'LucoHire <noreply@lucohire.com>')
  ).replace(/^"|"$/g, '').trim();

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: { user: smtpUser, pass: smtpPass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 12000,
      });
      const info = await transporter.sendMail({
        from: fromAddr,
        to: cleanTo,
        subject,
        html: html || `<pre>${text || ''}</pre>`,
        text: text || undefined,
      });
      return { sent: true, provider: 'smtp', id: info?.messageId || 'smtp-sent' };
    } catch (err) {
      console.warn('[MAIL] SMTP delivery failed:', err?.message || err);
      return { sent: false, provider: 'smtp', error: err?.message || 'SMTP send failed' };
    }
  }

  console.warn('[MAIL] Delivery unavailable: No working RESEND_API_KEY or SMTP credentials configured.');
  return {
    sent: false,
    provider: 'none',
    error: 'Email service credentials are not configured on this server.',
  };
}

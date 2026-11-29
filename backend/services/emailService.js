const nodemailer = require('nodemailer');
const env = require('../config/env');

let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (isSmtpConfigured()) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
    return cachedTransporter;
  }

  if (env.isProd || env.isVercel) {
    const err = new Error(
      'Gmail SMTP is not configured. Add SMTP_USER and SMTP_PASS (16-char Google App Password) in Vercel Environment Variables and redeploy.'
    );
    err.statusCode = 503;
    throw err;
  }

  // Local dev/test fallback when SMTP credentials are omitted
  cachedTransporter = nodemailer.createTransport({
    jsonTransport: true,
  });
  return cachedTransporter;
}

async function sendPersonalCodeEmail({ to, firstName, personalCode, isRegenerated = false }) {
  const transporter = getTransporter();
  const smtpActive = isSmtpConfigured();

  const subject = isRegenerated
    ? 'GVMC Vote Casting Portal (Demo) — New 6-Digit Personal Code'
    : 'GVMC Vote Casting Portal (Demo) — Your 6-Digit Personal Code';

  const text = [
    `Hello ${firstName},`,
    '',
    isRegenerated
      ? 'You requested a replacement Personal Code for your GVMC Vote Casting Portal educational demo account.'
      : 'Your account on the GVMC Vote Casting Portal (Educational Demonstration) has been successfully registered.',
    '',
    `PERSONAL CODE: ${personalCode}`,
    '',
    'Keep this code safe. You will need it during the mock voting process.',
    'Note: This is an educational demonstration using fictional voter data and mock elections, not an official GVMC election service.',
  ].join('\n');

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #d9e2ec; border-radius: 10px; overflow: hidden;">
      <div style="background: #0f2d52; color: #ffffff; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 18px;">GVMC Vote Casting Portal</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Educational Demonstration Platform — Mock Election Service</p>
      </div>
      <div style="padding: 24px; color: #1e293b; background: #ffffff;">
        <p style="margin-top: 0;">Hello <strong>${escapeHtml(firstName)}</strong>,</p>
        <p>${
          isRegenerated
            ? 'Your new 6-digit Personal Code has been generated for the mock voting demonstration:'
            : 'Your demo account has been successfully registered. Here is your unique 6-digit Personal Code:'
        }</p>
        <div style="background: #f0f9f4; border: 1px solid #16a34a; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
          <div style="font-size: 12px; color: #166534; letter-spacing: 0.08em; text-transform: uppercase;">Personal Code</div>
          <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f2d52; margin-top: 6px;">${escapeHtml(personalCode)}</div>
        </div>
        <p style="font-size: 14px; color: #475569;">Keep this code safe. You will need it during the mock voting process.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">
          Educational Disclaimer: This portal is a student/educational demonstration using fictional information and mock elections. It is not an official GVMC election service.
        </p>
      </div>
    </div>
  `;

  const info = await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html,
  });

  return {
    deliveredVia: smtpActive ? 'smtp' : 'demo-json-transport',
    messageId: info.messageId,
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = {
  sendPersonalCodeEmail,
  isSmtpConfigured,
};

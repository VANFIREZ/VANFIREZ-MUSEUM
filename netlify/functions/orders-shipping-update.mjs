import fs from 'node:fs';
import path from 'node:path';

const OWNER_EMAIL = 'akachukwunwankwo7@gmail.com';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STATUSES = ['packed', 'shipped', 'delivered'];

const STATUS_LABELS = {
  packed: 'Packed & Ready for Dispatch',
  shipped: 'Shipped — On the Way',
  delivered: 'Delivered',
};

const STATUS_COLORS = {
  packed: '#2c67bf',
  shipped: '#b58e3d',
  delivered: '#15803d',
};

function jsonResponse(body, status = 200) {
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

function readFirebaseConfig() {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    // Fall through
  }
  return {};
}

function emailToAdminKey(email) {
  return email.trim().toLowerCase().replace(/\+/g, '_plus_').replace(/@/g, '_at_').replace(/\./g, '_dot_');
}

async function verifyAdmin(headers) {
  const authHeader = String(headers?.authorization || headers?.Authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, status: 401, error: 'Admin sign-in is required.' };
  const idToken = match[1].trim();
  const fb = readFirebaseConfig();
  if (!fb.apiKey || !fb.projectId || !fb.firestoreDatabaseId) {
    return { ok: false, status: 500, error: 'Firebase configuration missing.' };
  }
  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) }
    );
    if (!lookupRes.ok) return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    const lookupJson = await lookupRes.json();
    const user = lookupJson?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) return { ok: false, status: 403, error: 'Verified admin email required.' };
    if (email === OWNER_EMAIL) return { ok: true, email };
    const key = emailToAdminKey(email);
    const adminRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(fb.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(key)}`,
      { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } }
    );
    if (!adminRes.ok) return { ok: false, status: 403, error: 'Not authorized.' };
    return { ok: true, email };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify admin session.' };
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);
  const auth = await verifyAdmin(event.headers);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim() || 'VANFIREZ MUSEUM <onboarding@resend.dev>';
  if (!resendApiKey) {
    return jsonResponse({
      sent: false,
      configured: false,
      error: 'Automatic server email is not connected yet. Add RESEND_API_KEY in Netlify Environment variables to send shipping emails.',
    }, 503);
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const toEmail = typeof body?.toEmail === 'string' ? body.toEmail.trim() : '';
  const customerName =
    typeof body?.customerName === 'string' && body.customerName.trim()
      ? body.customerName.trim().slice(0, 120)
      : 'Valued Customer';
  const orderRef = typeof body?.orderRef === 'string' ? body.orderRef.trim().slice(0, 80) : '';
  const status = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : '';
  const courierName = typeof body?.courierName === 'string' ? body.courierName.trim().slice(0, 80) : '';
  const trackingCode = typeof body?.trackingCode === 'string' ? body.trackingCode.trim().slice(0, 100) : '';
  const riderPhone = typeof body?.riderPhone === 'string' ? body.riderPhone.trim().slice(0, 32) : '';
  const extraNote = typeof body?.extraNote === 'string' ? body.extraNote.trim().slice(0, 500) : '';

  if (!EMAIL_REGEX.test(toEmail) || toEmail.length > 160) {
    return jsonResponse({ error: 'Valid buyer email is required.' }, 400);
  }
  if (!VALID_STATUSES.includes(status)) {
    return jsonResponse({ error: 'Choose Packed, Shipped, or Delivered status.' }, 400);
  }

  const statusLabel = STATUS_LABELS[status];
  const badgeColor = STATUS_COLORS[status];

  const trackingRows = [
    courierName ? `<p style="margin:6px 0;font-size:13px;"><strong>Courier / Service:</strong> ${escapeHtml(courierName)}</p>` : '',
    trackingCode ? `<p style="margin:6px 0;font-size:13px;"><strong>Tracking Code:</strong> <span style="font-family:monospace;">${escapeHtml(trackingCode)}</span></p>` : '',
    riderPhone ? `<p style="margin:6px 0;font-size:13px;"><strong>Rider / Dispatch Phone:</strong> ${escapeHtml(riderPhone)}</p>` : '',
  ]
    .filter(Boolean)
    .join('');

  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;background:#f4f7fb;padding:24px;color:#0b1c36;">
    <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;">
      <div style="background:#0b1c36;color:#f4f7fb;padding:20px 28px;border-bottom:3px solid #d4af5a;">
        <p style="margin:0;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;">VANFIREZ GROUP · Order Update</p>
        <h1 style="margin:4px 0 0;font-family:Georgia,serif;font-size:24px;">VANFIREZ MUSEUM</h1>
      </div>
      <div style="padding:24px 28px;">
        <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(customerName)}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">Here is the latest update on your order${orderRef ? ` (Ref: <strong>${escapeHtml(orderRef)}</strong>)` : ''}:</p>
        <div style="display:inline-block;background:${badgeColor};color:#ffffff;font-weight:700;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;padding:7px 14px;border-radius:6px;">
          ${escapeHtml(statusLabel)}
        </div>
        ${trackingRows ? `<div style="margin:18px 0 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">${trackingRows}</div>` : ''}
        ${extraNote ? `<p style="margin:16px 0 0;font-size:13px;color:#334155;white-space:pre-line;">${escapeHtml(extraNote)}</p>` : ''}
        <p style="margin:22px 0 0;font-size:12px;color:#64748b;">Need help with your delivery? Reply to this email or contact us on Telegram (+234 916 158 5677).</p>
      </div>
    </div>
  </body></html>`;

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        reply_to: (process.env.SUPPORT_REPLY_EMAIL || 'vanfirez091@gmail.com').trim(),
        subject: `Order Update (${statusLabel})${orderRef ? ` — ${orderRef}` : ''}`,
        html,
      }),
    });
    const emailJson = await emailRes.json();
    if (!emailRes.ok) {
      return jsonResponse({ sent: false, configured: true, error: emailJson?.message || 'Email provider rejected the shipping update.' }, 502);
    }
    return jsonResponse({ sent: true, configured: true, messageId: emailJson?.id });
  } catch {
    return jsonResponse({ sent: false, configured: true, error: 'Unable to send shipping update email right now.' }, 502);
  }
}

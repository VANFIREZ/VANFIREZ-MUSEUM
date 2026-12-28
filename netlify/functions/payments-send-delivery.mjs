import fs from 'node:fs';
import path from 'node:path';

const OWNER_EMAIL = 'akachukwunwankwo7@gmail.com';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
      error: 'Automatic server email is not connected yet. Add RESEND_API_KEY in Netlify Environment variables or use Open Email App / Copy Message.',
    }, 503);
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const toEmail = typeof body?.toEmail === 'string' ? body.toEmail.trim() : '';
  const customerName = typeof body?.customerName === 'string' && body.customerName.trim() ? body.customerName.trim().slice(0, 120) : 'Valued Customer';
  const orderRef = typeof body?.orderRef === 'string' ? body.orderRef.trim().slice(0, 80) : '';
  const extraNote = typeof body?.extraNote === 'string' ? body.extraNote.trim().slice(0, 1000) : '';
  if (!EMAIL_REGEX.test(toEmail) || toEmail.length > 160) return jsonResponse({ error: 'Valid buyer email is required.' }, 400);
  if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 20) return jsonResponse({ error: 'Include at least one digital item link.' }, 400);

  const validatedItems = [];
  for (const raw of body.items) {
    const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 160) : '';
    const label = typeof raw?.label === 'string' ? raw.label.trim().slice(0, 160) : '';
    const url = typeof raw?.url === 'string' ? raw.url.trim() : '';
    const note = typeof raw?.note === 'string' ? raw.note.trim().slice(0, 1000) : '';
    if (!name || !url || !url.startsWith('https://') || url.length > 2000) {
      return jsonResponse({ error: 'Each delivery item requires a name and valid https:// link.' }, 400);
    }
    validatedItems.push({ name, label, url, note });
  }

  const itemsHtml = validatedItems
    .map(
      (item) => `<div style="margin:14px 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">
        <p style="margin:0 0 4px;font-weight:700;color:#0b1c36;">${escapeHtml(item.name)}</p>
        ${item.label ? `<p style="margin:0 0 8px;font-size:12px;color:#475569;">${escapeHtml(item.label)}</p>` : ''}
        <a href="${escapeHtml(item.url)}" style="display:inline-block;background:#d4af5a;color:#0b1c36;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;">Open / Download File</a>
        ${item.note ? `<p style="margin:10px 0 0;font-size:12px;color:#475569;">${escapeHtml(item.note)}</p>` : ''}
      </div>`
    )
    .join('');

  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;background:#f4f7fb;padding:24px;color:#0b1c36;">
    <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;">
      <div style="background:#0b1c36;color:#f4f7fb;padding:20px 28px;border-bottom:3px solid #d4af5a;">
        <p style="margin:0;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;">VANFIREZ GROUP · Digital Delivery</p>
        <h1 style="margin:4px 0 0;font-family:Georgia,serif;font-size:24px;">VANFIREZ MUSEUM</h1>
      </div>
      <div style="padding:24px 28px;">
        <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(customerName)}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">Thank you for your purchase${orderRef ? ` (Ref: <strong>${escapeHtml(orderRef)}</strong>)` : ''}. Your digital item${validatedItems.length === 1 ? ' is' : 's are'} ready below:</p>
        ${itemsHtml}
        ${extraNote ? `<p style="margin:16px 0 0;font-size:13px;color:#334155;white-space:pre-line;">${escapeHtml(extraNote)}</p>` : ''}
        <p style="margin:22px 0 0;font-size:12px;color:#64748b;">Keep this email safe for future access to your files.</p>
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
        subject: `Your VANFIREZ MUSEUM Order${orderRef ? ` (${orderRef})` : ''}`,
        html,
      }),
    });
    const emailJson = await emailRes.json();
    if (!emailRes.ok) return jsonResponse({ sent: false, configured: true, error: emailJson?.message || 'Email provider rejected the delivery message.' }, 502);
    return jsonResponse({ sent: true, configured: true, messageId: emailJson?.id });
  } catch {
    return jsonResponse({ sent: false, configured: true, error: 'Unable to send email right now.' }, 502);
  }
}

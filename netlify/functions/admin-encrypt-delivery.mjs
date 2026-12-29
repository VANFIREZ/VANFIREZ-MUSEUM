import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const OWNER_EMAIL = 'akachukwunwankwo7@gmail.com';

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

function readFirestoreConfig() {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch {
    // Fall through
  }
  return {};
}

function emailToAdminKey(email) {
  return email
    .trim()
    .toLowerCase()
    .replace(/\+/g, '_plus_')
    .replace(/@/g, '_at_')
    .replace(/\./g, '_dot_');
}

async function verifyAdmin(headers) {
  const authHeader = headers?.authorization || headers?.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Admin sign-in is required.' };
  }
  const idToken = match[1].trim();
  const fb = readFirestoreConfig();
  if (!fb.apiKey || !fb.projectId || !fb.firestoreDatabaseId) {
    return { ok: false, status: 500, error: 'Firebase configuration is missing.' };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    }
    const lookupJson = await lookupRes.json();
    const user = lookupJson?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Verified admin email required.' };
    }
    if (email === OWNER_EMAIL) return { ok: true, email };

    const key = emailToAdminKey(email);
    const adminDocRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fb.projectId
      )}/databases/${encodeURIComponent(
        fb.firestoreDatabaseId
      )}/documents/admins/${encodeURIComponent(key)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      }
    );
    if (!adminDocRes.ok) {
      return { ok: false, status: 403, error: 'Not authorized to manage delivery files.' };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify admin session.' };
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authCheck = await verifyAdmin(event.headers);
  if (!authCheck.ok) {
    return jsonResponse({ error: authCheck.error }, authCheck.status);
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const deliveryUrl = typeof body?.deliveryUrl === 'string' ? body.deliveryUrl.trim() : '';
  const fileLabel = typeof body?.fileLabel === 'string' ? body.fileLabel.trim().slice(0, 160) : '';
  const deliveryNote = typeof body?.deliveryNote === 'string' ? body.deliveryNote.trim().slice(0, 1000) : '';
  const secondaryUrl = typeof body?.secondaryUrl === 'string' ? body.secondaryUrl.trim() : '';
  const secondaryLabel = typeof body?.secondaryLabel === 'string' ? body.secondaryLabel.trim().slice(0, 160) : '';

  if (!deliveryUrl || !deliveryUrl.startsWith('https://') || deliveryUrl.length > 2000) {
    return jsonResponse({ error: 'A valid https:// file link is required.' }, 400);
  }
  if (secondaryUrl && (!secondaryUrl.startsWith('https://') || secondaryUrl.length > 2000)) {
    return jsonResponse({ error: 'Second file link must start with https://.' }, 400);
  }

  const seed = (
    process.env.DELIVERY_VAULT_KEY ||
    process.env.FLUTTERWAVE_SECRET_KEY ||
    ''
  ).trim();
  if (!seed) {
    return jsonResponse(
      { error: 'Server encryption key is not configured. Check FLUTTERWAVE_SECRET_KEY.' },
      503
    );
  }

  const key = crypto
    .createHmac('sha256', seed)
    .update('vanfirez-delivery-vault-v1')
    .digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const payloadObj = {
    deliveryUrl,
    fileLabel,
    deliveryNote,
    ...(secondaryUrl ? { secondaryUrl, secondaryLabel } : {}),
  };
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payloadObj), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return jsonResponse({
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  });
}

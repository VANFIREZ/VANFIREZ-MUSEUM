import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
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

function readFirebaseConfig() {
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
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    const lookupJson = await lookupRes.json();
    const user = lookupJson?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Verified admin email required.' };
    }
    if (email === OWNER_EMAIL) return { ok: true, email };

    const key = emailToAdminKey(email);
    const adminRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fb.projectId
      )}/databases/${encodeURIComponent(
        fb.firestoreDatabaseId
      )}/documents/admins/${encodeURIComponent(key)}`,
      { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } }
    );
    if (!adminRes.ok) return { ok: false, status: 403, error: 'Not authorized.' };
    return { ok: true, email };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify admin session.' };
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'GET') return jsonResponse({ error: 'Method not allowed.' }, 405);
  const auth = await verifyAdmin(event.headers);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  if (!secretKey) return jsonResponse({ error: 'Flutterwave secret key is not configured.' }, 503);

  try {
    const nowMs = Date.now();
    const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const toDate = new Date(nowMs).toISOString().slice(0, 10);
    const rawList = [];
    const seenIds = new Set();
    for (let page = 1; page <= 5; page++) {
      const params = new URLSearchParams({ from: fromDate, to: toDate, page: String(page) });
      const flwRes = await fetch(`${FLW_API_BASE}/transactions?${params.toString()}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const flwJson = await flwRes.json();
      if (!flwRes.ok || flwJson?.status !== 'success') {
        if (page === 1) {
          return jsonResponse({ error: flwJson?.message || 'Unable to load transactions.' }, 502);
        }
        break;
      }
      const batch = Array.isArray(flwJson.data) ? flwJson.data : [];
      for (const tx of batch) {
        const key = String(tx.id ?? tx.tx_ref ?? '');
        if (key && seenIds.has(key)) continue;
        if (key) seenIds.add(key);
        rawList.push(tx);
      }
      const totalPages = Number(flwJson.meta?.page_info?.total_pages ?? 1);
      if (page >= totalPages || batch.length === 0) break;
    }
    rawList.sort((a, b) => (new Date(b.created_at || 0).getTime() || 0) - (new Date(a.created_at || 0).getTime() || 0));
    const transactions = rawList.map((tx) => ({
      id: String(tx.id ?? ''),
      txRef: String(tx.tx_ref ?? ''),
      flwRef: String(tx.flw_ref ?? ''),
      amount: Number(tx.amount ?? 0),
      chargedAmount: Number(tx.charged_amount ?? tx.amount ?? 0),
      currency: String(tx.currency ?? 'NGN'),
      status: String(tx.status ?? 'unknown'),
      paymentType: String(tx.payment_type ?? ''),
      createdAt: String(tx.created_at ?? ''),
      customerName: String(tx.customer?.name ?? 'Customer'),
      customerEmail: String(tx.customer?.email ?? ''),
      customerPhone: String(tx.customer?.phone_number ?? ''),
      deliveryMethod: String(tx.meta?.delivery_method ?? 'Digital delivery'),
      deliveryZone: String(tx.meta?.delivery_zone ?? ''),
      promoCode: String(tx.meta?.promo_code ?? ''),
      address: String(tx.meta?.address ?? ''),
      itemsSummary: String(tx.meta?.items_summary ?? ''),
      itemsSpec: String(tx.meta?.items_spec ?? ''),
    }));

    return jsonResponse({
      transactions,
      emailDeliveryConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    });
  } catch {
    return jsonResponse({ error: 'Unable to reach Flutterwave right now.' }, 502);
  }
}

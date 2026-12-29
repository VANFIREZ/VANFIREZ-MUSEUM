import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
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

async function verifyCustomerToken(headers) {
  const authHeader = headers?.authorization || headers?.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const idToken = match[1].trim();
  const fb = readFirestoreConfig();
  if (!fb.apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const user = json?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) return null;
    return email;
  } catch {
    return null;
  }
}

async function listCatalogIndex(fb) {
  if (!fb.projectId || !fb.firestoreDatabaseId) return [];
  try {
    const qRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fb.projectId
      )}/databases/${encodeURIComponent(
        fb.firestoreDatabaseId
      )}/documents:runQuery`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'products' }],
            limit: 100,
          },
        }),
      }
    );
    if (!qRes.ok) return [];
    const rows = await qRes.json();
    const list = [];
    for (const row of rows) {
      const id = String(row?.document?.name || '').split('/').pop() || '';
      const name = String(row?.document?.fields?.name?.stringValue || '');
      if (id && name) list.push({ id, name });
    }
    return list;
  } catch {
    return [];
  }
}

function extractProductIdsFromTx(tx, catalog) {
  const ids = new Set();
  const rawSpec = tx?.meta?.items_spec;
  if (typeof rawSpec === 'string' && rawSpec) {
    try {
      const parsed = JSON.parse(rawSpec);
      if (Array.isArray(parsed)) {
        for (const s of parsed) {
          if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) {
            ids.add(s.p);
          }
        }
      }
    } catch {
      // Fallback below
    }
  }
  const summary = String(tx?.meta?.items_summary || '').toLowerCase();
  if (summary) {
    for (const item of catalog) {
      if (summary.includes(item.name.toLowerCase())) {
        ids.add(item.id);
      }
    }
  }
  return [...ids];
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return jsonResponse({ error: 'Payment records are unavailable right now.' }, 503);
  }

  let body = {};
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const fb = readFirestoreConfig();
  const catalog = await listCatalogIndex(fb);
  const authEmail = await verifyCustomerToken(event.headers);

  // Mode 1: Signed-in verified customer checks all their purchases
  if (authEmail) {
    try {
      const nowMs = Date.now();
      const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const toDate = new Date(nowMs).toISOString().slice(0, 10);
      const seenIds = new Set();
      const orderRefsByProduct = {};

      for (let page = 1; page <= 5; page++) {
        const params = new URLSearchParams({
          from: fromDate,
          to: toDate,
          customer_email: authEmail,
          page: String(page),
        });
        const flwRes = await fetch(`${FLW_API_BASE}/transactions?${params.toString()}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        const flwJson = await flwRes.json();
        if (!flwRes.ok || flwJson?.status !== 'success') {
          break;
        }
        const batch = Array.isArray(flwJson.data) ? flwJson.data : [];
        for (const tx of batch) {
          const txEmail = String(tx?.customer?.email ?? '').trim().toLowerCase();
          if (txEmail !== authEmail || tx?.status !== 'successful' || tx?.currency !== 'NGN') {
            continue;
          }
          const key = String(tx.id ?? tx.tx_ref ?? '');
          if (key && seenIds.has(key)) continue;
          if (key) seenIds.add(key);
          const ref = String(tx.tx_ref ?? '').trim();
          for (const pid of extractProductIdsFromTx(tx, catalog)) {
            if (!orderRefsByProduct[pid] && ref) {
              orderRefsByProduct[pid] = ref;
            }
          }
        }
        const totalPages = Number(flwJson.meta?.page_info?.total_pages ?? 1);
        if (page >= totalPages || batch.length === 0) break;
      }

      const purchasedProductIds = Object.keys(orderRefsByProduct);
      const targetPid = typeof body?.productId === 'string' ? body.productId.trim() : '';
      return jsonResponse({
        eligible: targetPid ? Boolean(orderRefsByProduct[targetPid]) : purchasedProductIds.length > 0,
        purchasedProductIds,
        orderRefsByProduct,
      });
    } catch {
      return jsonResponse({ error: 'Could not verify purchases right now.' }, 502);
    }
  }

  // Mode 2: Guest verification with exact Flutterwave Order Ref + checkout email
  const txRef = typeof body?.txRef === 'string' ? body.txRef.trim().toUpperCase() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const targetPid = typeof body?.productId === 'string' ? body.productId.trim() : '';

  if (!txRef || !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
    return jsonResponse(
      { error: 'Enter a valid order reference starting with VFZ-.' },
      400
    );
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    return jsonResponse(
      { error: 'Enter the email address you used when buying.' },
      400
    );
  }

  try {
    const flwRes = await fetch(
      `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      }
    );
    const flwJson = await flwRes.json();
    const tx = flwJson?.data;
    if (!flwRes.ok || flwJson?.status !== 'success' || !tx) {
      return jsonResponse(
        { eligible: false, error: 'No completed order was found for that reference.' },
        404
      );
    }
    const txEmail = String(tx?.customer?.email ?? '').trim().toLowerCase();
    if (tx.status !== 'successful' || tx.currency !== 'NGN' || txEmail !== email) {
      return jsonResponse(
        {
          eligible: false,
          error: 'Order reference and email address do not match a completed paid order.',
        },
        403
      );
    }

    const orderRefsByProduct = {};
    for (const pid of extractProductIdsFromTx(tx, catalog)) {
      orderRefsByProduct[pid] = tx.tx_ref || txRef;
    }
    const purchasedProductIds = Object.keys(orderRefsByProduct);
    if (targetPid && !orderRefsByProduct[targetPid]) {
      return jsonResponse({
        eligible: false,
        purchasedProductIds,
        orderRefsByProduct,
        error: 'That order did not include this product.',
      });
    }

    return jsonResponse({
      eligible: purchasedProductIds.length > 0,
      purchasedProductIds,
      orderRefsByProduct,
      orderRef: tx.tx_ref || txRef,
    });
  } catch {
    return jsonResponse({ error: 'Unable to verify order right now.' }, 502);
  }
}

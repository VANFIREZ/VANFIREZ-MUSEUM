import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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

function getVaultKey() {
  const seed = (
    process.env.DELIVERY_VAULT_KEY ||
    process.env.FLUTTERWAVE_SECRET_KEY ||
    ''
  ).trim();
  if (!seed) return null;
  return crypto
    .createHmac('sha256', seed)
    .update('vanfirez-delivery-vault-v1')
    .digest();
}

function decryptVaultDoc(fields) {
  const key = getVaultKey();
  if (!key) return null;
  const ciphertext = fields?.ciphertext?.stringValue || '';
  const iv = fields?.iv?.stringValue || '';
  const tag = fields?.tag?.stringValue || '';
  if (!ciphertext || !iv || !tag) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    const url = typeof parsed?.deliveryUrl === 'string' ? parsed.deliveryUrl.trim() : '';
    if (!url || !url.startsWith('https://')) return null;
    const rawSecondary = typeof parsed?.secondaryUrl === 'string' ? parsed.secondaryUrl.trim() : '';
    const secondaryUrl = rawSecondary.startsWith('https://') ? rawSecondary : '';
    return {
      deliveryUrl: url,
      fileLabel: typeof parsed?.fileLabel === 'string' ? parsed.fileLabel.trim() : '',
      deliveryNote: typeof parsed?.deliveryNote === 'string' ? parsed.deliveryNote.trim() : '',
      secondaryUrl,
      secondaryLabel: typeof parsed?.secondaryLabel === 'string' ? parsed.secondaryLabel.trim() : '',
    };
  } catch {
    return null;
  }
}

async function verifyCustomer(headers) {
  const authHeader = headers?.authorization || headers?.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Please sign in to view your purchase history.' };
  }
  const idToken = match[1].trim();
  const fb = readFirestoreConfig();
  if (!fb.apiKey) {
    return { ok: false, status: 500, error: 'Firebase configuration is missing.' };
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) {
      return { ok: false, status: 401, error: 'Your sign-in session expired. Please sign in again.' };
    }
    const json = await res.json();
    const user = json?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Please verify your email address to view your orders.' };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify your session right now.' };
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
            where: {
              fieldFilter: {
                field: { fieldPath: 'published' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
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
      const fulfillment =
        row?.document?.fields?.fulfillment?.stringValue === 'physical'
          ? 'physical'
          : 'digital';
      if (id && name) list.push({ id, name, fulfillment });
    }
    return list;
  } catch {
    return [];
  }
}

async function resolveFilesForTx(fb, tx, catalog) {
  const ids = new Set();
  const rawSpec = tx.meta?.items_spec;
  if (typeof rawSpec === 'string' && rawSpec) {
    try {
      const parsed = JSON.parse(rawSpec);
      if (Array.isArray(parsed)) {
        for (const s of parsed) {
          if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) ids.add(s.p);
        }
      }
    } catch {
      // Fallback below
    }
  }
  const summary = String(tx.meta?.items_summary || '').toLowerCase();
  if (ids.size === 0 && summary) {
    for (const item of catalog) {
      if (item.fulfillment === 'digital' && summary.includes(item.name.toLowerCase())) {
        ids.add(item.id);
      }
    }
  }
  const files = [];
  for (const pid of ids) {
    if (!fb.projectId || !fb.firestoreDatabaseId) break;
    try {
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          fb.projectId
        )}/databases/${encodeURIComponent(
          fb.firestoreDatabaseId
        )}/documents/productVault/${encodeURIComponent(pid)}`,
        { method: 'GET' }
      );
      if (!res.ok) continue;
      const doc = await res.json();
      const dec = decryptVaultDoc(doc?.fields);
      if (!dec) continue;
      const matched = catalog.find((c) => c.id === pid);
      files.push({
        productId: pid,
        name: matched?.name || pid,
        ...dec,
      });
    } catch {
      // Skip unreadable entry
    }
  }
  return files;
}

export async function handler(event) {
  if (event.httpMethod !== 'GET') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authCheck = await verifyCustomer(event.headers);
  if (!authCheck.ok) {
    return jsonResponse({ error: authCheck.error }, authCheck.status);
  }

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return jsonResponse({ error: 'Payment records are unavailable right now.' }, 503);
  }

  const fb = readFirestoreConfig();

  try {
    const nowMs = Date.now();
    const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const toDate = new Date(nowMs).toISOString().slice(0, 10);
    const catalog = await listCatalogIndex(fb);
    const rawList = [];
    const seenIds = new Set();
    for (let page = 1; page <= 5; page++) {
      const params = new URLSearchParams({
        from: fromDate,
        to: toDate,
        customer_email: authCheck.email,
        page: String(page),
      });
      const flwRes = await fetch(`${FLW_API_BASE}/transactions?${params.toString()}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const flwJson = await flwRes.json();
      if (!flwRes.ok || flwJson?.status !== 'success') {
        if (page === 1) {
          return jsonResponse(
            { error: flwJson?.message || 'Unable to load your purchase history.' },
            502
          );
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

    const ownedPaid = rawList.filter((tx) => {
      const txEmail = String(tx.customer?.email ?? '').trim().toLowerCase();
      return (
        txEmail === authCheck.email &&
        tx.status === 'successful' &&
        tx.currency === 'NGN'
      );
    });

    const orders = await Promise.all(
      ownedPaid.map(async (tx) => {
        const pidSet = new Set();
        if (typeof tx.meta?.items_spec === 'string' && tx.meta.items_spec) {
          try {
            const parsed = JSON.parse(tx.meta.items_spec);
            if (Array.isArray(parsed)) {
              for (const s of parsed) {
                if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) {
                  pidSet.add(s.p);
                }
              }
            }
          } catch {
            // Fallback below
          }
        }
        const summaryLower = String(tx.meta?.items_summary ?? '').toLowerCase();
        if (summaryLower) {
          for (const c of catalog) {
            if (summaryLower.includes(c.name.toLowerCase())) {
              pidSet.add(c.id);
            }
          }
        }
        return {
          id: String(tx.id ?? ''),
          txRef: String(tx.tx_ref ?? ''),
          flwRef: String(tx.flw_ref ?? ''),
          amount: Number(tx.amount ?? 0),
          currency: String(tx.currency ?? 'NGN'),
          createdAt: String(tx.created_at ?? ''),
          deliveryMethod: String(tx.meta?.delivery_method ?? 'Digital delivery'),
          address: String(tx.meta?.address ?? ''),
          itemsSummary: String(tx.meta?.items_summary ?? ''),
          customerName: String(tx.customer?.name ?? 'Customer'),
          customerEmail: String(tx.customer?.email ?? authCheck.email),
          customerPhone: String(tx.customer?.phone_number ?? ''),
          productIds: [...pidSet],
          digitalFiles: await resolveFilesForTx(fb, tx, catalog),
        };
      })
    );

    return jsonResponse({
      orders,
      emailDeliveryConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    });
  } catch {
    return jsonResponse({ error: 'Unable to reach order records right now.' }, 502);
  }
}

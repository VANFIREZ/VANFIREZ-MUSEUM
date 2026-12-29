import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DELIVERY_METHODS = [
  'Digital delivery',
  'Physical delivery',
  'Mixed order',
];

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
    const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
    const databaseId = (process.env.FIREBASE_DATABASE_ID || '').trim();
    if (projectId && databaseId) {
      return { projectId, firestoreDatabaseId: databaseId };
    }
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch {
    // Fall through
  }
  return {};
}

function readFirestoreNumber(val) {
  if (!val) return 0;
  if (typeof val.integerValue === 'string') return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.integerValue === 'number') return val.integerValue;
  return 0;
}

async function computeExpectedOrder(itemsSpecRaw) {
  if (typeof itemsSpecRaw !== 'string' || !itemsSpecRaw) return null;
  let specs;
  try {
    specs = JSON.parse(itemsSpecRaw);
  } catch {
    return null;
  }
  if (!Array.isArray(specs) || specs.length === 0 || specs.length > 50) return null;

  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return null;

  let expectedTotal = 0;
  const items = [];
  for (const s of specs) {
    const pid = typeof s?.p === 'string' ? s.p : '';
    const vid = typeof s?.v === 'string' ? s.v : '';
    const qty = Number(s?.q);
    if (!SAFE_DOC_ID_REGEX.test(pid) || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      return null;
    }

    const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fb.projectId
    )}/databases/${encodeURIComponent(
      fb.firestoreDatabaseId
    )}/documents/products/${encodeURIComponent(pid)}`;

    const res = await fetch(restUrl, { method: 'GET' });
    if (!res.ok) return null;
    const docJson = await res.json();
    const f = docJson?.fields;
    if (!f) return null;

    const basePrice = readFirestoreNumber(f.price);
    const rawValues = f.variants?.arrayValue?.values;
    const variants = Array.isArray(rawValues)
      ? rawValues.map((e) => {
          const vf = e?.mapValue?.fields || {};
          return {
            id: String(vf.id?.stringValue ?? ''),
            label: String(vf.label?.stringValue ?? 'Standard Edition'),
            priceDelta: readFirestoreNumber(vf.priceDelta),
          };
        })
      : [];
    const variant = variants.find((v) => v.id === vid) ??
      variants[0] ?? { label: 'Standard Edition', priceDelta: 0 };
    const lineTotal = (basePrice + variant.priceDelta) * qty;
    expectedTotal += lineTotal;
    items.push({
      productId: pid,
      name: String(f.name?.stringValue ?? 'VANFIREZ MUSEUM Item'),
      variantLabel: variant.label,
      quantity: qty,
      lineTotal,
    });
  }
  return { expectedTotal, items };
}

function escapeEmailHtml(value) {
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

function decryptVaultDoc(fields) {
  const seed = (
    process.env.DELIVERY_VAULT_KEY ||
    process.env.FLUTTERWAVE_SECRET_KEY ||
    ''
  ).trim();
  if (!seed) return null;
  const ciphertext = fields?.ciphertext?.stringValue || '';
  const iv = fields?.iv?.stringValue || '';
  const tag = fields?.tag?.stringValue || '';
  if (!ciphertext || !iv || !tag) return null;
  try {
    const key = crypto
      .createHmac('sha256', seed)
      .update('vanfirez-delivery-vault-v1')
      .digest();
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

async function tryAutoSendDigitalEmail(tx, orderRef) {
  const buyerEmail = String(tx.customer?.email ?? '').trim();
  if (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    return 'no_file';
  }
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return 'no_file';

  const productIds = new Set();
  if (typeof tx.meta?.items_spec === 'string' && tx.meta.items_spec) {
    try {
      for (const s of JSON.parse(tx.meta.items_spec)) {
        if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) {
          productIds.add(s.p);
        }
      }
    } catch {
      // Ignore malformed spec
    }
  }

  const files = [];
  for (const pid of productIds) {
    try {
      const [vaultRes, prodRes] = await Promise.all([
        fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            fb.projectId
          )}/databases/${encodeURIComponent(
            fb.firestoreDatabaseId
          )}/documents/productVault/${encodeURIComponent(pid)}`,
          { method: 'GET' }
        ),
        fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            fb.projectId
          )}/databases/${encodeURIComponent(
            fb.firestoreDatabaseId
          )}/documents/products/${encodeURIComponent(pid)}`,
          { method: 'GET' }
        ),
      ]);
      if (!vaultRes.ok) continue;
      const vaultJson = await vaultRes.json();
      const dec = decryptVaultDoc(vaultJson?.fields);
      if (!dec) continue;
      let name = pid;
      if (prodRes.ok) {
        const prodJson = await prodRes.json();
        name = String(prodJson?.fields?.name?.stringValue || pid);
      }
      files.push({ name, ...dec });
    } catch {
      // Skip unreadable file
    }
  }

  if (files.length === 0) return 'no_file';

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendApiKey) return 'not_configured';

  const fromEmail =
    (process.env.RESEND_FROM_EMAIL || '').trim() ||
    'VANFIREZ MUSEUM <onboarding@resend.dev>';

  const itemsHtml = files
    .map(
      (item) => `
      <div style="margin:14px 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">
        <p style="margin:0 0 4px;font-weight:700;color:#0b1c36;">${escapeEmailHtml(item.name)}</p>
        ${item.fileLabel ? `<p style="margin:0 0 8px;font-size:12px;color:#475569;">${escapeEmailHtml(item.fileLabel)}</p>` : ''}
        <a href="${escapeEmailHtml(item.deliveryUrl)}" style="display:inline-block;background:#d4af5a;color:#0b1c36;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;">Open Primary File</a>
        ${item.secondaryUrl ? `<a href="${escapeEmailHtml(item.secondaryUrl)}" style="display:inline-block;margin-left:8px;background:#0b1c36;color:#f4f7fb;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;">${escapeEmailHtml(item.secondaryLabel || 'Open EPUB / Bonus')}</a>` : ''}
        ${item.deliveryNote ? `<p style="margin:10px 0 0;font-size:12px;color:#475569;">${escapeEmailHtml(item.deliveryNote)}</p>` : ''}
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
        <p style="margin:0 0 12px;">Hello <strong>${escapeEmailHtml(tx.customer?.name || 'Customer')}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">Thank you for your purchase (Ref: <strong>${escapeEmailHtml(orderRef)}</strong>). Your digital item${files.length === 1 ? ' is' : 's are'} ready below:</p>
        ${itemsHtml}
        <p style="margin:22px 0 0;font-size:12px;color:#64748b;">You can also access all your past purchases anytime under <strong>My Purchases</strong>.</p>
      </div>
    </div>
  </body></html>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [buyerEmail],
        reply_to: (process.env.SUPPORT_REPLY_EMAIL || 'vanfirez091@gmail.com').trim(),
        subject: `Your VANFIREZ MUSEUM Order (${orderRef})`,
        html,
      }),
    });
    return res.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return jsonResponse(
      { error: 'Flutterwave secret key is not configured on the server.' },
      503
    );
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const transactionId =
    typeof body?.transactionId === 'string' || typeof body?.transactionId === 'number'
      ? String(body.transactionId).trim()
      : '';
  const txRef = typeof body?.txRef === 'string' ? body.txRef.trim() : '';

  if (transactionId && !/^\d+$/.test(transactionId)) {
    return jsonResponse({ error: 'Invalid Flutterwave transaction ID.' }, 400);
  }
  if (txRef && !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
    return jsonResponse({ error: 'Invalid transaction reference format.' }, 400);
  }
  if (!transactionId && !txRef) {
    return jsonResponse({ error: 'Transaction ID or reference is required.' }, 400);
  }

  const verifyUrl = transactionId
    ? `${FLW_API_BASE}/transactions/${encodeURIComponent(transactionId)}/verify`
    : `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;

  try {
    const flwRes = await fetch(verifyUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const flwJson = await flwRes.json();
    const tx = flwJson?.data;

    if (!flwRes.ok || flwJson?.status !== 'success' || !tx) {
      return jsonResponse(
        { error: flwJson?.message || 'Payment verification failed.' },
        400
      );
    }
    if (tx.status !== 'successful' || tx.currency !== 'NGN') {
      return jsonResponse(
        { error: `Transaction status is "${tx.status ?? 'unknown'}" (${tx.currency ?? 'unknown'}).` },
        400
      );
    }

    const verifiedTxRef = tx.tx_ref || txRef;
    if (txRef && verifiedTxRef !== txRef) {
      return jsonResponse(
        { error: 'Transaction reference mismatch during verification.' },
        400
      );
    }

    const expected = await computeExpectedOrder(tx.meta?.items_spec);
    if (expected && Number(tx.amount) < expected.expectedTotal) {
      return jsonResponse(
        { error: 'Paid amount is lower than the expected order total.' },
        400
      );
    }

    const deliveryMethod = VALID_DELIVERY_METHODS.includes(tx.meta?.delivery_method)
      ? tx.meta.delivery_method
      : 'Digital delivery';
    const hasDigitalItems =
      deliveryMethod === 'Digital delivery' || deliveryMethod === 'Mixed order';
    const emailDeliveryStatus = hasDigitalItems
      ? await tryAutoSendDigitalEmail(tx, verifiedTxRef)
      : undefined;

    const receipt = {
      reference: verifiedTxRef,
      createdAt: new Date().toLocaleString('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      customerName: tx.customer?.name || 'Customer',
      customerEmail: tx.customer?.email || '',
      customerPhone: tx.customer?.phone_number || '',
      deliveryMethod,
      address: tx.meta?.address || '',
      items: expected?.items ?? [
        {
          name: tx.meta?.items_summary || 'VANFIREZ MUSEUM Order',
          variantLabel: 'Verified Flutterwave Order',
          quantity: 1,
          lineTotal: Number(tx.amount) || 0,
        },
      ],
      subtotal: expected?.expectedTotal ?? (Number(tx.amount) || 0),
      paymentStatus: 'paid',
      paymentProvider: 'Flutterwave',
      transactionId: tx.id ? String(tx.id) : undefined,
      flwRef: tx.flw_ref,
      hasDigitalItems,
      emailDeliveryStatus,
    };

    return jsonResponse({ verified: true, receipt });
  } catch {
    return jsonResponse(
      { error: 'Unable to verify payment with Flutterwave right now.' },
      502
    );
  }
}

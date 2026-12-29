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

async function verifyCustomer(headers) {
  const authHeader = headers?.authorization || headers?.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Please sign in first.' };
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
      return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    }
    const json = await res.json();
    const user = json?.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (!email || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Verified email required.' };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 502, error: 'Could not verify your session.' };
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
    return rows
      .map((row) => ({
        id: String(row?.document?.name || '').split('/').pop() || '',
        name: String(row?.document?.fields?.name?.stringValue || ''),
        fulfillment:
          row?.document?.fields?.fulfillment?.stringValue === 'physical'
            ? 'physical'
            : 'digital',
      }))
      .filter((x) => x.id && x.name);
  } catch {
    return [];
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authCheck = await verifyCustomer(event.headers);
  if (!authCheck.ok) {
    return jsonResponse({ error: authCheck.error }, authCheck.status);
  }

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail =
    (process.env.RESEND_FROM_EMAIL || '').trim() ||
    'VANFIREZ MUSEUM <onboarding@resend.dev>';

  if (!secretKey) {
    return jsonResponse({ error: 'Payment records are unavailable.' }, 503);
  }
  if (!resendApiKey) {
    return jsonResponse(
      {
        sent: false,
        configured: false,
        error: 'Automatic email delivery is not connected yet. Add RESEND_API_KEY in site environment variables.',
      },
      503
    );
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }
  const txRef = typeof body?.txRef === 'string' ? body.txRef.trim() : '';
  if (!txRef || !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
    return jsonResponse({ error: 'Valid order reference is required.' }, 400);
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
    const txEmail = String(tx?.customer?.email ?? '').trim().toLowerCase();
    if (
      !flwRes.ok ||
      flwJson?.status !== 'success' ||
      !tx ||
      tx.status !== 'successful' ||
      tx.currency !== 'NGN' ||
      txEmail !== authCheck.email
    ) {
      return jsonResponse({ error: 'Paid order not found for your account.' }, 404);
    }

    const fb = readFirestoreConfig();
    const catalog = await listCatalogIndex(fb);
    const ids = new Set();
    if (typeof tx.meta?.items_spec === 'string' && tx.meta.items_spec) {
      try {
        for (const s of JSON.parse(tx.meta.items_spec)) {
          if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) ids.add(s.p);
        }
      } catch {
        // Fallback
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
      files.push({ name: matched?.name || pid, ...dec });
    }

    if (files.length === 0) {
      return jsonResponse({ error: 'No digital file is attached to this order yet.' }, 400);
    }

    const itemsHtml = files
      .map(
        (item) => `
        <div style="margin:14px 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">
          <p style="margin:0 0 4px;font-weight:700;color:#0b1c36;">${escapeHtml(item.name)}</p>
          ${item.fileLabel ? `<p style="margin:0 0 8px;font-size:12px;color:#475569;">${escapeHtml(item.fileLabel)}</p>` : ''}
          <a href="${escapeHtml(item.deliveryUrl)}" style="display:inline-block;background:#d4af5a;color:#0b1c36;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;">Open Primary File</a>
          ${item.secondaryUrl ? `<a href="${escapeHtml(item.secondaryUrl)}" style="display:inline-block;margin-left:8px;background:#0b1c36;color:#f4f7fb;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;">${escapeHtml(item.secondaryLabel || 'Open EPUB / Bonus')}</a>` : ''}
          ${item.deliveryNote ? `<p style="margin:10px 0 0;font-size:12px;color:#475569;">${escapeHtml(item.deliveryNote)}</p>` : ''}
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
          <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(tx.customer?.name || 'Customer')}</strong>,</p>
          <p style="margin:0 0 16px;font-size:14px;color:#334155;">Here is your requested copy of order <strong>${escapeHtml(tx.tx_ref || txRef)}</strong>:</p>
          ${itemsHtml}
        </div>
      </div>
    </body></html>`;

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [authCheck.email],
        reply_to: (process.env.SUPPORT_REPLY_EMAIL || 'vanfirez091@gmail.com').trim(),
        subject: `Your VANFIREZ MUSEUM Order (${tx.tx_ref || txRef})`,
        html,
      }),
    });
    const emailJson = await emailRes.json();
    if (!emailRes.ok) {
      return jsonResponse(
        { sent: false, configured: true, error: emailJson?.message || 'Email provider rejected message.' },
        502
      );
    }
    return jsonResponse({ sent: true, configured: true, messageId: emailJson?.id });
  } catch {
    return jsonResponse({ error: 'Unable to send email right now.' }, 502);
  }
}

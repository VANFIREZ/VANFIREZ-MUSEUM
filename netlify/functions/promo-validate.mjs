import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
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

function normalizeCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function isExpired(expiresAt) {
  const clean = String(expiresAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return new Date().toISOString().slice(0, 10) > clean;
}

async function fetchPromoGrant(grantKey) {
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return null;
  const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fb.projectId
  )}/databases/${encodeURIComponent(
    fb.firestoreDatabaseId
  )}/documents/promoGrants/${encodeURIComponent(grantKey)}`;
  try {
    const res = await fetch(restUrl, { method: 'GET' });
    if (!res.ok) return null;
    const docJson = await res.json();
    const f = docJson?.fields;
    if (!f || f.active?.booleanValue !== true) return null;
    const expiresAt = String(f.expiresAt?.stringValue ?? '');
    if (isExpired(expiresAt)) return null;

    const rawIds = f.productIds?.arrayValue?.values;
    const productIds = Array.isArray(rawIds)
      ? rawIds.map((v) => String(v?.stringValue ?? '').trim()).filter(Boolean)
      : [];
    const discountType =
      f.discountType?.stringValue === 'fixed_price' ? 'fixed_price' : 'percentage';
    const rawScope = String(f.scope?.stringValue ?? 'all');
    const scope =
      rawScope === 'group' || rawScope === 'selected' ? rawScope : 'all';

    return {
      id: String(f.ruleId?.stringValue ?? grantKey),
      label: String(f.label?.stringValue ?? 'Private Offer'),
      note: String(f.note?.stringValue ?? ''),
      mode: String(f.mode?.stringValue ?? 'code_anyone'),
      discountType,
      value: readFirestoreNumber(f.value),
      scope,
      targetGroup: String(f.targetGroup?.stringValue ?? ''),
      productIds,
      expiresAt,
      maxUses: Math.max(0, Math.round(readFirestoreNumber(f.maxUses))),
      onePerEmail: Boolean(f.onePerEmail?.booleanValue),
      usedCount: Math.max(0, Math.round(readFirestoreNumber(f.usedCount))),
      active: true,
      showBanner: false,
    };
  } catch {
    return null;
  }
}

async function fetchPaidPromoTxSummary(secretKey) {
  if (!secretKey) return [];
  const nowMs = Date.now();
  const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const seenIds = new Set();
  const rows = [];

  for (let page = 1; page <= 5; page += 1) {
    try {
      const params = new URLSearchParams({ from: fromDate, to: toDate, page: String(page) });
      const res = await fetch(`${FLW_API_BASE}/transactions?${params.toString()}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      if (!res.ok) break;
      const json = await res.json();
      if (json?.status !== 'success' || !Array.isArray(json.data)) break;
      for (const tx of json.data) {
        if (tx.status !== 'successful' || tx.currency !== 'NGN') continue;
        const key = String(tx.id ?? tx.tx_ref ?? '');
        if (key && seenIds.has(key)) continue;
        if (key) seenIds.add(key);
        rows.push({
          email: normalizeEmail(tx.customer?.email ?? ''),
          promoCode: normalizeCode(tx.meta?.promo_code ?? ''),
          promoLabels: String(tx.meta?.promo_labels ?? '').toLowerCase(),
        });
      }
      const totalPages = Number(json.meta?.page_info?.total_pages ?? 1);
      if (page >= totalPages || json.data.length === 0) break;
    } catch {
      break;
    }
  }
  return rows;
}

async function filterResultsByLimits(results, cleanCode, cleanEmail) {
  const matched = results.filter((r) => r.grant);
  if (matched.length === 0) return { allowed: [], codeBlockedReason: null };
  const needsCheck = matched.some((r) => r.grant.maxUses > 0 || r.grant.onePerEmail);
  if (!needsCheck) return { allowed: matched, codeBlockedReason: null };

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  const paidTxs = await fetchPaidPromoTxSummary(secretKey);
  const allowed = [];
  let codeBlockedReason = null;

  for (const entry of matched) {
    const { source, grant } = entry;
    const lowerLabel = String(grant.label || '').trim().toLowerCase();
    let count = 0;
    const emails = new Set();
    for (const tx of paidTxs) {
      const hit =
        source === 'email'
          ? Boolean(lowerLabel && tx.promoLabels.includes(lowerLabel))
          : Boolean(cleanCode && tx.promoCode === cleanCode);
      if (hit) {
        count += 1;
        if (tx.email) emails.add(tx.email);
      }
    }
    const effectiveUsed = Math.max(grant.usedCount || 0, count);
    let blockedReason = null;
    if (grant.maxUses > 0 && effectiveUsed >= grant.maxUses) {
      blockedReason = `This promo offer has reached its limit of ${grant.maxUses} use${grant.maxUses === 1 ? '' : 's'}.`;
    } else if (grant.onePerEmail && cleanEmail && emails.has(cleanEmail)) {
      blockedReason = 'This promo offer can only be used once per email address.';
    }
    if (blockedReason) {
      if ((source === 'code' || source === 'code_email') && !codeBlockedReason) {
        codeBlockedReason = blockedReason;
      }
      continue;
    }
    allowed.push(entry);
  }
  return { allowed, codeBlockedReason };
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const code = normalizeCode(body?.code);
  const email = normalizeEmail(body?.email);
  const hasValidEmail = EMAIL_REGEX.test(email) && email.length <= 160;

  const lookups = [];
  if (hasValidEmail) {
    lookups.push({
      source: 'email',
      key: `e_${sha256Hex(`vfz:v1:e:${email}`)}`,
    });
  }
  if (code.length >= 2) {
    lookups.push({
      source: 'code',
      key: `c_${sha256Hex(`vfz:v1:c:${code}`)}`,
    });
    if (hasValidEmail) {
      lookups.push({
        source: 'code_email',
        key: `ce_${sha256Hex(`vfz:v1:ce:${code}:${email}`)}`,
      });
    }
  }

  const rawResults = await Promise.all(
    lookups.map(async (entry) => ({
      source: entry.source,
      grant: await fetchPromoGrant(entry.key),
    }))
  );
  const { allowed: results, codeBlockedReason } = await filterResultsByLimits(
    rawResults,
    code,
    hasValidEmail ? email : ''
  );

  const seenIds = new Set();
  const appliedRules = [];
  let codeMatched = false;

  for (const { source, grant } of results) {
    if (!grant) continue;
    if (source === 'code' || source === 'code_email') {
      codeMatched = true;
    }
    if (seenIds.has(grant.id)) continue;
    seenIds.add(grant.id);
    appliedRules.push({
      id: grant.id,
      label: grant.label,
      note: grant.note,
      discountType: grant.discountType,
      value: grant.value,
      scope: grant.scope,
      targetGroup: grant.targetGroup,
      productIds: grant.productIds,
      active: true,
      showBanner: false,
      source,
    });
  }

  if (code.length >= 2 && !codeMatched) {
    return jsonResponse({
      valid: false,
      codeMatched: false,
      appliedRules,
      error:
        codeBlockedReason ||
        (hasValidEmail
          ? 'That promo code is invalid, expired, or not approved for this email address.'
          : 'Promo code not found or expired. If this is a personal code, enter your email address first and try again.'),
    });
  }

  return jsonResponse({
    valid: appliedRules.length > 0,
    codeMatched,
    appliedRules,
  });
}

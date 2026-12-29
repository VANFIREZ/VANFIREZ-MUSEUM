import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DELIVERY_METHODS = [
  'Digital delivery',
  'Physical delivery',
  'Mixed order',
];
const VALID_DELIVERY_ZONES = ['enugu', 'nigeria', 'outside_africa'];
const DEFAULT_DELIVERY_FEES = {
  enuguFee: 2000,
  nigeriaFee: 5000,
  outsideAfricaFee: 25000,
  includedWeightKg: 2,
  enuguPerKgFee: 500,
  nigeriaPerKgFee: 1000,
  outsideAfricaPerKgFee: 5000,
  maxWeightKg: 20,
};
const DELIVERY_ZONE_LABELS = {
  enugu: 'Within Enugu State',
  nigeria: 'Within Nigeria (Other States)',
  outside_africa: 'Outside Africa (International)',
};

function getZoneFee(zone, fees) {
  if (zone === 'enugu') return Math.max(0, Math.round(fees.enuguFee));
  if (zone === 'nigeria') return Math.max(0, Math.round(fees.nigeriaFee));
  return Math.max(0, Math.round(fees.outsideAfricaFee));
}

function getZonePerKgFee(zone, fees) {
  if (zone === 'enugu') return Math.max(0, Math.round(fees.enuguPerKgFee));
  if (zone === 'nigeria') return Math.max(0, Math.round(fees.nigeriaPerKgFee));
  return Math.max(0, Math.round(fees.outsideAfricaPerKgFee));
}

function computeShippingQuote(zone, rawWeightKg, fees) {
  const baseFee = getZoneFee(zone, fees);
  const perKgFee = getZonePerKgFee(zone, fees);
  const includedWeightKg = Math.max(0, Number(fees.includedWeightKg) || 0);
  const maxWeightKg = Math.max(0, Number(fees.maxWeightKg) || 0);
  const totalWeightKg = Math.max(0, Math.round(rawWeightKg * 100) / 100);
  const extraWeightKg =
    totalWeightKg > includedWeightKg ? Math.ceil(totalWeightKg - includedWeightKg) : 0;
  const extraFee = extraWeightKg * perKgFee;
  return {
    baseFee,
    includedWeightKg,
    totalWeightKg,
    extraWeightKg,
    perKgFee,
    extraFee,
    totalFee: baseFee + extraFee,
    maxWeightKg,
    exceedsMaxWeight: maxWeightKg > 0 && totalWeightKg > maxWeightKg,
  };
}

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

async function resolvePublishedProduct(productId) {
  if (!SAFE_DOC_ID_REGEX.test(productId)) return null;
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return null;

  const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fb.projectId
  )}/databases/${encodeURIComponent(
    fb.firestoreDatabaseId
  )}/documents/products/${encodeURIComponent(productId)}`;

  const res = await fetch(restUrl, { method: 'GET' });
  if (!res.ok) return null;
  const docJson = await res.json();
  const f = docJson?.fields;
  if (!f || f.published?.booleanValue !== true) return null;

  const rawValues = f.variants?.arrayValue?.values;
  const variants = Array.isArray(rawValues)
    ? rawValues
        .map((entry) => {
          const vf = entry?.mapValue?.fields;
          if (!vf) return null;
          return {
            id: String(vf.id?.stringValue ?? ''),
            label: String(vf.label?.stringValue ?? 'Standard Edition'),
            priceDelta: readFirestoreNumber(vf.priceDelta),
          };
        })
        .filter((v) => Boolean(v && v.id))
    : [];

  const rawStock = f.stockQty !== undefined ? Math.round(readFirestoreNumber(f.stockQty)) : -1;
  const stockQty = Number.isFinite(rawStock) && rawStock >= 0 ? rawStock : -1;

  const rawWeight = f.weightKg !== undefined ? readFirestoreNumber(f.weightKg) : 0;
  const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;

  return {
    id: productId,
    name: String(f.name?.stringValue ?? ''),
    category: String(f.category?.stringValue ?? ''),
    price: readFirestoreNumber(f.price),
    fulfillment:
      f.fulfillment?.stringValue === 'physical' ? 'physical' : 'digital',
    stockQty,
    weightKg,
    variants:
      variants.length > 0
        ? variants
        : [{ id: 'standard', label: 'Standard Edition', priceDelta: 0 }],
  };
}

async function fetchActiveDiscounts() {
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return [];
  try {
    const res = await fetch(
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
            from: [{ collectionId: 'discounts' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'active' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 50,
          },
        }),
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    const list = [];
    for (const row of rows) {
      const f = row?.document?.fields;
      if (!f) continue;
      const discountType =
        f.discountType?.stringValue === 'fixed_price'
          ? 'fixed_price'
          : 'percentage';
      const rawScope = String(f.scope?.stringValue ?? 'all');
      const scope =
        rawScope === 'group' || rawScope === 'selected' ? rawScope : 'all';
      const rawIds = f.productIds?.arrayValue?.values;
      const productIds = Array.isArray(rawIds)
        ? rawIds.map((v) => String(v?.stringValue ?? '').trim()).filter(Boolean)
        : [];
      list.push({
        discountType,
        value: readFirestoreNumber(f.value),
        scope,
        targetGroup: String(f.targetGroup?.stringValue ?? ''),
        productIds,
      });
    }
    return list;
  } catch {
    return [];
  }
}

async function fetchDeliverySettings() {
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return DEFAULT_DELIVERY_FEES;
  try {
    const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fb.projectId
    )}/databases/${encodeURIComponent(
      fb.firestoreDatabaseId
    )}/documents/settings/delivery`;
    const res = await fetch(restUrl, { method: 'GET' });
    if (!res.ok) return DEFAULT_DELIVERY_FEES;
    const docJson = await res.json();
    const f = docJson?.fields;
    if (!f) return DEFAULT_DELIVERY_FEES;
    return {
      enuguFee:
        f.enuguFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.enuguFee)))
          : DEFAULT_DELIVERY_FEES.enuguFee,
      nigeriaFee:
        f.nigeriaFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.nigeriaFee)))
          : DEFAULT_DELIVERY_FEES.nigeriaFee,
      outsideAfricaFee:
        f.outsideAfricaFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.outsideAfricaFee)))
          : DEFAULT_DELIVERY_FEES.outsideAfricaFee,
      includedWeightKg:
        f.includedWeightKg !== undefined
          ? Math.max(0, readFirestoreNumber(f.includedWeightKg))
          : DEFAULT_DELIVERY_FEES.includedWeightKg,
      enuguPerKgFee:
        f.enuguPerKgFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.enuguPerKgFee)))
          : DEFAULT_DELIVERY_FEES.enuguPerKgFee,
      nigeriaPerKgFee:
        f.nigeriaPerKgFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.nigeriaPerKgFee)))
          : DEFAULT_DELIVERY_FEES.nigeriaPerKgFee,
      outsideAfricaPerKgFee:
        f.outsideAfricaPerKgFee !== undefined
          ? Math.max(0, Math.round(readFirestoreNumber(f.outsideAfricaPerKgFee)))
          : DEFAULT_DELIVERY_FEES.outsideAfricaPerKgFee,
      maxWeightKg:
        f.maxWeightKg !== undefined
          ? Math.max(0, readFirestoreNumber(f.maxWeightKg))
          : DEFAULT_DELIVERY_FEES.maxWeightKg,
    };
  } catch {
    return DEFAULT_DELIVERY_FEES;
  }
}

function normalizePromoCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function isPromoExpired(expiresAt) {
  const clean = String(expiresAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return new Date().toISOString().slice(0, 10) > clean;
}

async function fetchPromoGrantByKey(grantKey) {
  const fb = readFirestoreConfig();
  if (!fb.projectId || !fb.firestoreDatabaseId) return null;
  try {
    const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fb.projectId
    )}/databases/${encodeURIComponent(
      fb.firestoreDatabaseId
    )}/documents/promoGrants/${encodeURIComponent(grantKey)}`;
    const res = await fetch(restUrl, { method: 'GET' });
    if (!res.ok) return null;
    const docJson = await res.json();
    const f = docJson?.fields;
    if (!f || f.active?.booleanValue !== true) return null;
    if (isPromoExpired(f.expiresAt?.stringValue ?? '')) return null;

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
      label: String(f.label?.stringValue ?? 'Private Offer'),
      discountType,
      value: readFirestoreNumber(f.value),
      scope,
      targetGroup: String(f.targetGroup?.stringValue ?? ''),
      productIds,
      maxUses: Math.max(0, Math.round(readFirestoreNumber(f.maxUses))),
      onePerEmail: Boolean(f.onePerEmail?.booleanValue),
      usedCount: Math.max(0, Math.round(readFirestoreNumber(f.usedCount))),
    };
  } catch {
    return null;
  }
}

async function fetchMatchingPromoGrants(promoCode, customerEmail) {
  const cleanCode = normalizePromoCode(promoCode);
  const cleanEmail = String(customerEmail || '').trim().toLowerCase();
  const entries = [];
  if (EMAIL_REGEX.test(cleanEmail)) {
    entries.push({ source: 'email', key: `e_${sha256Hex(`vfz:v1:e:${cleanEmail}`)}` });
  }
  if (cleanCode.length >= 2) {
    entries.push({ source: 'code', key: `c_${sha256Hex(`vfz:v1:c:${cleanCode}`)}` });
    if (EMAIL_REGEX.test(cleanEmail)) {
      entries.push({ source: 'code_email', key: `ce_${sha256Hex(`vfz:v1:ce:${cleanCode}:${cleanEmail}`)}` });
    }
  }
  if (entries.length === 0) return [];
  const results = await Promise.all(
    entries.map(async (e) => ({ source: e.source, grant: await fetchPromoGrantByKey(e.key) }))
  );
  return results.filter((r) => Boolean(r.grant));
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
          email: String(tx.customer?.email ?? '').trim().toLowerCase(),
          promoCode: normalizePromoCode(tx.meta?.promo_code ?? ''),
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

async function filterPromoMatchesByLimits(matches, cleanCode, cleanEmail, secretKey) {
  if (matches.length === 0) {
    return { allowed: [], codeBlockedReason: null, hasAllowedCodeMatch: false };
  }
  const needsCheck = matches.some((m) => m.grant.maxUses > 0 || m.grant.onePerEmail);
  if (!needsCheck) {
    return {
      allowed: matches.map((m) => m.grant),
      codeBlockedReason: null,
      hasAllowedCodeMatch: matches.some((m) => m.source === 'code' || m.source === 'code_email'),
    };
  }

  const paidTxs = await fetchPaidPromoTxSummary(secretKey);
  const allowed = [];
  let codeBlockedReason = null;
  let hasAllowedCodeMatch = false;
  for (const { source, grant } of matches) {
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
    if (source === 'code' || source === 'code_email') {
      hasAllowedCodeMatch = true;
    }
    allowed.push(grant);
  }
  return { allowed, codeBlockedReason, hasAllowedCodeMatch };
}

function applyBestDiscount(regularPrice, product, discounts) {
  let best = regularPrice;
  for (const rule of discounts) {
    let matches = false;
    if (rule.scope === 'all') matches = true;
    else if (rule.scope === 'group') {
      if (rule.targetGroup === 'digital') matches = product.fulfillment === 'digital';
      else if (rule.targetGroup === 'physical') matches = product.fulfillment === 'physical';
      else matches = rule.targetGroup !== '' && product.category === rule.targetGroup;
    } else if (rule.scope === 'selected') {
      matches = rule.productIds.includes(product.id);
    }
    if (!matches) continue;

    let candidate = regularPrice;
    if (rule.discountType === 'percentage') {
      const pct = Math.min(99, Math.max(0, Number(rule.value) || 0));
      if (pct > 0) candidate = Math.max(0, Math.round(regularPrice * (1 - pct / 100)));
    } else {
      candidate = Math.max(0, Math.round(Number(rule.value) || 0));
    }
    if (candidate < best) best = candidate;
  }
  return best;
}

function resolveOrigin(headers) {
  const configured = (process.env.URL || process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request headers
    }
  }
  const rawHost = String(
    headers?.['x-forwarded-host'] || headers?.host || ''
  )
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)
    ? rawHost
    : 'vanfirez-museum.netlify.app';
  const proto = String(headers?.['x-forwarded-proto'] || 'https')
    .split(',')[0]
    .trim();
  return `${proto === 'http' ? 'http' : 'https'}://${safeHost}`;
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return jsonResponse(
      {
        error:
          'Flutterwave is not configured yet. Add FLUTTERWAVE_SECRET_KEY in Netlify Site configuration → Environment variables.',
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

  if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 50) {
    return jsonResponse(
      { error: 'Your shopping bag must contain at least one item.' },
      400
    );
  }

  const customerName =
    typeof body.customer?.name === 'string' ? body.customer.name.trim() : '';
  const customerEmail =
    typeof body.customer?.email === 'string' ? body.customer.email.trim() : '';
  const customerPhone =
    typeof body.customer?.phone === 'string' ? body.customer.phone.trim() : '';
  const address =
    typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '';
  const deliveryMethod = body.deliveryMethod;

  if (!customerName || customerName.length > 120) {
    return jsonResponse({ error: 'Please enter a valid full name.' }, 400);
  }
  if (!EMAIL_REGEX.test(customerEmail) || customerEmail.length > 160) {
    return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
  }
  if (!customerPhone || customerPhone.length > 32) {
    return jsonResponse({ error: 'Please enter a valid phone number.' }, 400);
  }
  if (!VALID_DELIVERY_METHODS.includes(deliveryMethod)) {
    return jsonResponse({ error: 'Please choose a valid delivery method.' }, 400);
  }

  let hasPhysical = false;
  let hasDigital = false;
  let totalPhysicalWeightKg = 0;
  let totalAmount = 0;
  const resolvedItems = [];
  const itemsSpec = [];
  const cleanPromoCode = normalizePromoCode(body.promoCode);
  const [publicDiscounts, rawPrivateMatches] = await Promise.all([
    fetchActiveDiscounts(),
    fetchMatchingPromoGrants(cleanPromoCode, customerEmail),
  ]);
  const { allowed: privateDiscounts, codeBlockedReason, hasAllowedCodeMatch } =
    await filterPromoMatchesByLimits(
      rawPrivateMatches,
      cleanPromoCode,
      customerEmail.trim().toLowerCase(),
      secretKey
    );
  if (cleanPromoCode.length >= 2 && codeBlockedReason && !hasAllowedCodeMatch) {
    return jsonResponse({ error: codeBlockedReason }, 400);
  }
  const activeDiscounts = [...publicDiscounts, ...privateDiscounts];
  const appliedPromoLabels = privateDiscounts.map((d) => d.label).join(', ').slice(0, 160);

  for (const rawItem of body.items) {
    const productId =
      typeof rawItem?.productId === 'string' ? rawItem.productId.trim() : '';
    const variantId =
      typeof rawItem?.variantId === 'string' ? rawItem.variantId.trim() : '';
    const quantity = Number(rawItem?.quantity);

    if (
      !SAFE_DOC_ID_REGEX.test(productId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      return jsonResponse({ error: 'Invalid item quantity in bag.' }, 400);
    }

    const product = await resolvePublishedProduct(productId);
    if (!product) {
      return jsonResponse(
        { error: 'One or more products were not found in the live catalog.' },
        400
      );
    }

    if (product.stockQty === 0) {
      return jsonResponse(
        { error: `"${product.name}" is currently sold out.` },
        400
      );
    }
    if (product.stockQty > 0 && quantity > product.stockQty) {
      return jsonResponse(
        { error: `Only ${product.stockQty} left of "${product.name}". Please adjust quantity.` },
        400
      );
    }

    const variant =
      product.variants.find((v) => v.id === variantId) ?? product.variants[0];
    const regularUnitPrice = product.price + (variant?.priceDelta ?? 0);
    const unitPrice = applyBestDiscount(regularUnitPrice, product, activeDiscounts);
    const lineTotal = unitPrice * quantity;
    totalAmount += lineTotal;

    if (product.fulfillment === 'physical') {
      hasPhysical = true;
      if (product.weightKg > 0) {
        totalPhysicalWeightKg += product.weightKg * quantity;
      }
    }
    if (product.fulfillment === 'digital') hasDigital = true;

    resolvedItems.push({
      name: product.name,
      variantLabel: variant.label,
      quantity,
      lineTotal,
    });
    itemsSpec.push({ p: product.id, v: variant.id, q: quantity });
  }

  if (hasPhysical && hasDigital && deliveryMethod !== 'Mixed order') {
    return jsonResponse(
      { error: 'Your bag contains both digital and physical products. Select Mixed order.' },
      400
    );
  }
  if (hasPhysical && !hasDigital && deliveryMethod === 'Digital delivery') {
    return jsonResponse(
      { error: 'Your bag includes a physical product. Choose Physical delivery or Mixed order.' },
      400
    );
  }
  if (hasDigital && !hasPhysical && deliveryMethod === 'Physical delivery') {
    return jsonResponse(
      { error: 'Your bag contains digital items only. Choose Digital delivery.' },
      400
    );
  }
  if (hasPhysical && !address) {
    return jsonResponse(
      { error: 'Please enter a delivery address for physical products.' },
      400
    );
  }

  let selectedDeliveryZone = null;
  let deliveryFee = 0;
  let parcelWeightKg = 0;
  if (hasPhysical) {
    const rawZone =
      typeof body.deliveryZone === 'string' ? body.deliveryZone.trim() : '';
    if (rawZone && !VALID_DELIVERY_ZONES.includes(rawZone)) {
      return jsonResponse(
        { error: 'Please choose a valid delivery location zone.' },
        400
      );
    }
    selectedDeliveryZone = rawZone || 'enugu';
    const deliveryFees = await fetchDeliverySettings();
    const shippingQuote = computeShippingQuote(
      selectedDeliveryZone,
      totalPhysicalWeightKg,
      deliveryFees
    );
    if (shippingQuote.exceedsMaxWeight) {
      return jsonResponse(
        {
          error: `Your physical parcel weighs ${shippingQuote.totalWeightKg} kg, exceeding our ${shippingQuote.maxWeightKg} kg standard online limit. Please contact us on Telegram (+234 916 158 5677) for a custom bulk courier quote.`,
        },
        400
      );
    }
    deliveryFee = shippingQuote.totalFee;
    parcelWeightKg = shippingQuote.totalWeightKg;
    totalAmount += deliveryFee;
    resolvedItems.push({
      name: 'Delivery',
      variantLabel:
        shippingQuote.extraWeightKg > 0
          ? `${DELIVERY_ZONE_LABELS[selectedDeliveryZone]} (${shippingQuote.totalWeightKg} kg · incl. ${shippingQuote.extraWeightKg} extra kg)`
          : DELIVERY_ZONE_LABELS[selectedDeliveryZone],
      quantity: 1,
      lineTotal: deliveryFee,
    });
  }

  const txRef = `VFZ-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const redirectUrl = `${resolveOrigin(event.headers)}/?flw_callback=1#checkout`;

  try {
    const flwRes = await fetch(`${FLW_API_BASE}/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: txRef,
        amount: totalAmount,
        currency: 'NGN',
        redirect_url: redirectUrl,
        customer: {
          email: customerEmail,
          phonenumber: customerPhone,
          name: customerName,
        },
        customizations: {
          title: 'VANFIREZ MUSEUM',
          description: 'Curated editions & goods · VANFIREZ GROUP',
        },
        meta: {
          subdivision: 'VANFIREZ MUSEUM',
          parent_group: 'VANFIREZ GROUP',
          delivery_method: deliveryMethod,
          delivery_zone: selectedDeliveryZone ?? '',
          delivery_fee: String(deliveryFee),
          parcel_weight_kg: String(parcelWeightKg),
          promo_code: cleanPromoCode,
          promo_labels: appliedPromoLabels,
          address: address.slice(0, 200),
          items_summary: resolvedItems
            .map((item) => `${item.name} (${item.variantLabel}) x${item.quantity}`)
            .join('; ')
            .slice(0, 400),
          items_spec: JSON.stringify(itemsSpec).slice(0, 400),
        },
      }),
    });

    const flwJson = await flwRes.json();
    const paymentLink = flwJson?.data?.link;
    if (
      !flwRes.ok ||
      flwJson?.status !== 'success' ||
      typeof paymentLink !== 'string' ||
      !paymentLink.startsWith('https://')
    ) {
      return jsonResponse(
        {
          error:
            flwJson?.message ||
            'Unable to initialize Flutterwave checkout. Please check your secret key.',
        },
        502
      );
    }

    return jsonResponse({
      txRef,
      paymentLink,
      amount: totalAmount,
      currency: 'NGN',
    });
  } catch {
    return jsonResponse(
      { error: 'Unable to reach Flutterwave right now. Please try again shortly.' },
      502
    );
  }
}

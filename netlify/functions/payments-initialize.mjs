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

  return {
    id: productId,
    name: String(f.name?.stringValue ?? ''),
    price: readFirestoreNumber(f.price),
    fulfillment:
      f.fulfillment?.stringValue === 'physical' ? 'physical' : 'digital',
    variants:
      variants.length > 0
        ? variants
        : [{ id: 'standard', label: 'Standard Edition', priceDelta: 0 }],
  };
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
  let totalAmount = 0;
  const resolvedItems = [];
  const itemsSpec = [];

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

    const variant =
      product.variants.find((v) => v.id === variantId) ?? product.variants[0];
    const unitPrice = product.price + (variant?.priceDelta ?? 0);
    const lineTotal = unitPrice * quantity;
    totalAmount += lineTotal;

    if (product.fulfillment === 'physical') hasPhysical = true;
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

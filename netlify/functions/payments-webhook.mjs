import crypto from 'node:crypto';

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

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const webhookHash = (process.env.FLUTTERWAVE_WEBHOOK_HASH || '').trim();
  if (!webhookHash) {
    return jsonResponse(
      { error: 'Webhook verification is not configured.' },
      503
    );
  }

  const headers = event.headers || {};
  const incomingHash = String(
    headers['verif-hash'] || headers['Verif-Hash'] || ''
  );
  if (!incomingHash || !safeTimingEqual(incomingHash, webhookHash)) {
    return jsonResponse({ error: 'Invalid webhook signature.' }, 401);
  }

  return jsonResponse({ received: true });
}

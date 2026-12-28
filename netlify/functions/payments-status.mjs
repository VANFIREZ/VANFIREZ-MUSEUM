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

export async function handler(event) {
  if (event.httpMethod !== 'GET') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }
  const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
  return jsonResponse({
    configured: Boolean(secretKey),
    provider: 'flutterwave',
    currency: 'NGN',
  });
}

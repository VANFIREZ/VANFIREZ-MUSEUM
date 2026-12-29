const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_APPROVED_EMAILS = 2000;

export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export interface BulkEmailParseResult {
  emails: string[];
  duplicatesSkipped: number;
  invalidCount: number;
  truncated: boolean;
}

/**
 * Parses hundreds of emails pasted from Gmail, WhatsApp, Excel, Google Sheets,
 * or CSV/TXT files (separated by newlines, commas, semicolons, tabs, or spaces).
 */
export function parseBulkEmails(raw: string): BulkEmailParseResult {
  const tokens = raw
    .split(/[\s,;<>]+/)
    .map((t) => normalizeEmail(t))
    .filter(Boolean);

  const seen = new Set<string>();
  const emails: string[] = [];
  let duplicatesSkipped = 0;
  let invalidCount = 0;
  let truncated = false;

  for (const token of tokens) {
    if (!EMAIL_REGEX.test(token) || token.length > 160) {
      invalidCount += 1;
      continue;
    }
    if (seen.has(token)) {
      duplicatesSkipped += 1;
      continue;
    }
    if (emails.length >= MAX_APPROVED_EMAILS) {
      truncated = true;
      continue;
    }
    seen.add(token);
    emails.push(token);
  }

  return { emails, duplicatesSkipped, invalidCount, truncated };
}

export function isPromoExpired(expiresAt: string): boolean {
  const clean = (expiresAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  const todayUtc = new Date().toISOString().slice(0, 10);
  return todayUtc > clean;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computePromoGrantKey(
  kind: 'c' | 'e' | 'ce',
  code: string,
  email: string
): Promise<string> {
  if (kind === 'c') {
    const hash = await sha256Hex(`vfz:v1:c:${normalizePromoCode(code)}`);
    return `c_${hash}`;
  }
  if (kind === 'e') {
    const hash = await sha256Hex(`vfz:v1:e:${normalizeEmail(email)}`);
    return `e_${hash}`;
  }
  const hash = await sha256Hex(
    `vfz:v1:ce:${normalizePromoCode(code)}:${normalizeEmail(email)}`
  );
  return `ce_${hash}`;
}

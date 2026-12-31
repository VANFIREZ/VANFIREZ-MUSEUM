import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ZipArchive } from 'archiver';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { PRODUCTS } from './src/data/catalog.ts';
import { getDirectDownloadUrl } from './src/lib/downloadLink.ts';
import type { DeliveryMethod, OrderReceipt } from './src/types/store.ts';

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DELIVERY_METHODS: DeliveryMethod[] = [
  'Digital delivery',
  'Physical delivery',
  'Mixed order',
];

interface ResolvedCatalogProduct {
  id: string;
  name: string;
  category: string;
  price: number;
  fulfillment: 'digital' | 'physical';
  stockQty: number;
  weightKg: number;
  variants: { id: string; label: string; priceDelta: number }[];
}

interface ActiveDiscountRule {
  discountType: 'percentage' | 'fixed_price';
  value: number;
  scope: 'all' | 'group' | 'selected';
  targetGroup: string;
  productIds: string[];
}

type DeliveryZone = 'enugu' | 'nigeria' | 'outside_africa';

interface DeliveryFeeSettings {
  enuguFee: number;
  nigeriaFee: number;
  outsideAfricaFee: number;
  includedWeightKg: number;
  enuguPerKgFee: number;
  nigeriaPerKgFee: number;
  outsideAfricaPerKgFee: number;
  maxWeightKg: number;
}

const DEFAULT_DELIVERY_FEES: DeliveryFeeSettings = {
  enuguFee: 2000,
  nigeriaFee: 5000,
  outsideAfricaFee: 25000,
  includedWeightKg: 2,
  enuguPerKgFee: 500,
  nigeriaPerKgFee: 1000,
  outsideAfricaPerKgFee: 5000,
  maxWeightKg: 20,
};

const VALID_DELIVERY_ZONES: DeliveryZone[] = [
  'enugu',
  'nigeria',
  'outside_africa',
];

const DELIVERY_ZONE_LABELS: Record<DeliveryZone, string> = {
  enugu: 'Within Enugu State',
  nigeria: 'Within Nigeria (Other States)',
  outside_africa: 'Outside Africa (International)',
};

function getZoneFee(zone: DeliveryZone, fees: DeliveryFeeSettings): number {
  if (zone === 'enugu') return Math.max(0, Math.round(fees.enuguFee));
  if (zone === 'nigeria') return Math.max(0, Math.round(fees.nigeriaFee));
  return Math.max(0, Math.round(fees.outsideAfricaFee));
}

function getZonePerKgFee(zone: DeliveryZone, fees: DeliveryFeeSettings): number {
  if (zone === 'enugu') return Math.max(0, Math.round(fees.enuguPerKgFee));
  if (zone === 'nigeria') return Math.max(0, Math.round(fees.nigeriaPerKgFee));
  return Math.max(0, Math.round(fees.outsideAfricaPerKgFee));
}

function computeShippingQuoteServer(
  zone: DeliveryZone,
  rawWeightKg: number,
  fees: DeliveryFeeSettings
) {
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

interface FirestoreConfigFile {
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedFirestoreConfig: FirestoreConfigFile | null = null;

function readFirestoreConfig(): FirestoreConfigFile {
  if (cachedFirestoreConfig) return cachedFirestoreConfig;
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      cachedFirestoreConfig = JSON.parse(
        fs.readFileSync(configPath, 'utf8')
      ) as FirestoreConfigFile;
      return cachedFirestoreConfig;
    }
  } catch {
    // Fall back to empty config
  }
  return {};
}

function readFirestoreNumber(val: Record<string, unknown> | undefined): number {
  if (!val) return 0;
  if (typeof val.integerValue === 'string') return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.integerValue === 'number') return val.integerValue;
  return 0;
}

async function resolveCatalogProduct(
  productId: string
): Promise<ResolvedCatalogProduct | null> {
  if (!SAFE_DOC_ID_REGEX.test(productId)) return null;

  // Prefer live published Firestore record when available
  const fb = readFirestoreConfig();
  if (fb.projectId && fb.firestoreDatabaseId) {
    try {
      const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fb.projectId
      )}/databases/${encodeURIComponent(
        fb.firestoreDatabaseId
      )}/documents/products/${encodeURIComponent(productId)}`;
      const res = await fetch(restUrl, { method: 'GET' });
      if (res.ok) {
        const docJson = (await res.json()) as {
          fields?: Record<string, Record<string, unknown>>;
        };
        const f = docJson.fields;
        if (f && f.published?.booleanValue === true) {
          const rawValues = (
            f.variants?.arrayValue as
              | { values?: { mapValue?: { fields?: Record<string, Record<string, unknown>> } }[] }
              | undefined
          )?.values;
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
                .filter(
                  (v): v is { id: string; label: string; priceDelta: number } =>
                    Boolean(v && v.id)
                )
            : [];

          const rawStock =
            f.stockQty !== undefined ? Math.round(readFirestoreNumber(f.stockQty)) : -1;
          const stockQty =
            Number.isFinite(rawStock) && rawStock >= 0 ? rawStock : -1;

          const rawWeight =
            f.weightKg !== undefined ? readFirestoreNumber(f.weightKg) : 0;
          const weightKg =
            Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;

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
      }
    } catch {
      // Fall back to starter catalog below
    }
  }

  const starter = PRODUCTS.find((p) => p.id === productId);
  if (!starter) return null;
  return {
    id: starter.id,
    name: starter.name,
    category: starter.category,
    price: starter.price,
    fulfillment: starter.fulfillment,
    stockQty:
      typeof starter.stockQty === 'number' && starter.stockQty >= 0
        ? starter.stockQty
        : -1,
    weightKg:
      typeof starter.weightKg === 'number' && starter.weightKg > 0
        ? starter.weightKg
        : 0,
    variants: starter.variants.map((v) => ({
      id: v.id,
      label: v.label,
      priceDelta: v.priceDelta,
    })),
  };
}

async function fetchActiveDiscountsRest(): Promise<ActiveDiscountRule[]> {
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
    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, Record<string, unknown>> };
    }>;
    const list: ActiveDiscountRule[] = [];
    for (const row of rows) {
      const f = row?.document?.fields;
      if (!f) continue;
      const discountType =
        f.discountType?.stringValue === 'fixed_price'
          ? 'fixed_price'
          : 'percentage';
      const rawScope = String(f.scope?.stringValue ?? 'all');
      const scope: 'all' | 'group' | 'selected' =
        rawScope === 'group' || rawScope === 'selected' ? rawScope : 'all';
      const rawIds = (
        f.productIds?.arrayValue as { values?: { stringValue?: string }[] } | undefined
      )?.values;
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

async function fetchDeliverySettingsRest(): Promise<DeliveryFeeSettings> {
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
    const docJson = (await res.json()) as {
      fields?: Record<string, Record<string, unknown>>;
    };
    const f = docJson.fields;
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

interface PromoGrantRecord extends ActiveDiscountRule {
  id: string;
  label: string;
  note: string;
  mode: string;
  expiresAt: string;
  maxUses: number;
  onePerEmail: boolean;
  usedCount: number;
}

function normalizePromoCodeServer(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function sha256HexServer(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function isPromoExpiredServer(expiresAt: string): boolean {
  const clean = expiresAt.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return new Date().toISOString().slice(0, 10) > clean;
}

async function fetchPromoGrantRest(
  grantKey: string
): Promise<PromoGrantRecord | null> {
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
    const docJson = (await res.json()) as {
      fields?: Record<string, Record<string, unknown>>;
    };
    const f = docJson.fields;
    if (!f || f.active?.booleanValue !== true) return null;
    const expiresAt = String(f.expiresAt?.stringValue ?? '');
    if (isPromoExpiredServer(expiresAt)) return null;

    const rawIds = (
      f.productIds?.arrayValue as { values?: { stringValue?: string }[] } | undefined
    )?.values;
    const productIds = Array.isArray(rawIds)
      ? rawIds.map((v) => String(v?.stringValue ?? '').trim()).filter(Boolean)
      : [];
    const discountType: 'percentage' | 'fixed_price' =
      f.discountType?.stringValue === 'fixed_price'
        ? 'fixed_price'
        : 'percentage';
    const rawScope = String(f.scope?.stringValue ?? 'all');
    const scope: 'all' | 'group' | 'selected' =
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
    };
  } catch {
    return null;
  }
}

async function fetchMatchingPromoGrantsRest(
  promoCode: string,
  customerEmail: string
): Promise<Array<{ source: 'email' | 'code' | 'code_email'; grant: PromoGrantRecord }>> {
  const cleanCode = normalizePromoCodeServer(promoCode);
  const cleanEmail = customerEmail.trim().toLowerCase();
  const hasValidEmail = EMAIL_REGEX.test(cleanEmail) && cleanEmail.length <= 160;
  const lookups: Array<{ source: 'email' | 'code' | 'code_email'; key: string }> = [];

  if (hasValidEmail) {
    lookups.push({
      source: 'email',
      key: `e_${sha256HexServer(`vfz:v1:e:${cleanEmail}`)}`,
    });
  }
  if (cleanCode.length >= 2) {
    lookups.push({
      source: 'code',
      key: `c_${sha256HexServer(`vfz:v1:c:${cleanCode}`)}`,
    });
    if (hasValidEmail) {
      lookups.push({
        source: 'code_email',
        key: `ce_${sha256HexServer(`vfz:v1:ce:${cleanCode}:${cleanEmail}`)}`,
      });
    }
  }
  if (lookups.length === 0) return [];

  const results = await Promise.all(
    lookups.map(async (entry) => ({
      source: entry.source,
      grant: await fetchPromoGrantRest(entry.key),
    }))
  );
  return results.filter(
    (entry): entry is { source: 'email' | 'code' | 'code_email'; grant: PromoGrantRecord } =>
      Boolean(entry.grant)
  );
}

interface FlwPromoCheckTx {
  email: string;
  promoCode: string;
  promoLabels: string;
}

async function fetchPaidPromoTxSummary(secretKey: string): Promise<FlwPromoCheckTx[]> {
  if (!secretKey) return [];
  const nowMs = Date.now();
  const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const seenIds = new Set<string>();
  const rows: FlwPromoCheckTx[] = [];

  for (let page = 1; page <= 5; page += 1) {
    try {
      const params = new URLSearchParams({ from: fromDate, to: toDate, page: String(page) });
      const res = await fetch(`${FLW_API_BASE}/transactions?${params.toString()}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      if (!res.ok) break;
      const json = (await res.json()) as {
        status?: string;
        data?: Array<{
          id?: string | number;
          tx_ref?: string;
          status?: string;
          currency?: string;
          customer?: { email?: string };
          meta?: { promo_code?: string; promo_labels?: string };
        }>;
        meta?: { page_info?: { total_pages?: number } };
      };
      if (json.status !== 'success' || !Array.isArray(json.data)) break;
      for (const tx of json.data) {
        if (tx.status !== 'successful' || tx.currency !== 'NGN') continue;
        const key = String(tx.id ?? tx.tx_ref ?? '');
        if (key && seenIds.has(key)) continue;
        if (key) seenIds.add(key);
        rows.push({
          email: String(tx.customer?.email ?? '').trim().toLowerCase(),
          promoCode: normalizePromoCodeServer(tx.meta?.promo_code ?? ''),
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

async function filterPromoMatchesByLimits(
  matches: Array<{ source: 'email' | 'code' | 'code_email'; grant: PromoGrantRecord }>,
  cleanCode: string,
  cleanEmail: string,
  secretKey: string
): Promise<{
  allowed: Array<{ source: 'email' | 'code' | 'code_email'; grant: PromoGrantRecord }>;
  codeBlockedReason: string | null;
}> {
  if (matches.length === 0) {
    return { allowed: [], codeBlockedReason: null };
  }
  const needsFlwCheck = matches.some(
    (m) => m.grant.maxUses > 0 || m.grant.onePerEmail
  );
  if (!needsFlwCheck) {
    return { allowed: matches, codeBlockedReason: null };
  }

  const paidTxs = await fetchPaidPromoTxSummary(secretKey);
  const allowed: Array<{ source: 'email' | 'code' | 'code_email'; grant: PromoGrantRecord }> = [];
  let codeBlockedReason: string | null = null;
  const normalizedLabelCache = new Map<string, { count: number; emails: Set<string> }>();

  const countMatchesForGrant = (
    source: 'email' | 'code' | 'code_email',
    grant: PromoGrantRecord
  ) => {
    const cacheKey = source === 'email' ? `label:${grant.label.toLowerCase()}` : `code:${cleanCode}`;
    const cached = normalizedLabelCache.get(cacheKey);
    if (cached) return cached;
    let count = 0;
    const emails = new Set<string>();
    const lowerLabel = grant.label.trim().toLowerCase();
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
    const result = { count, emails };
    normalizedLabelCache.set(cacheKey, result);
    return result;
  };

  for (const entry of matches) {
    const { source, grant } = entry;
    const stats = countMatchesForGrant(source, grant);
    const effectiveUsed = Math.max(grant.usedCount || 0, stats.count);
    let blockedReason: string | null = null;

    if (grant.maxUses > 0 && effectiveUsed >= grant.maxUses) {
      blockedReason = `This promo offer has reached its limit of ${grant.maxUses} use${grant.maxUses === 1 ? '' : 's'}.`;
    } else if (grant.onePerEmail && cleanEmail && stats.emails.has(cleanEmail)) {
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

function applyBestDiscount(
  regularPrice: number,
  product: ResolvedCatalogProduct,
  discounts: ActiveDiscountRule[]
): number {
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

interface RequestedItem {
  productId: string;
  variantId: string;
  quantity: number;
}

interface PendingOrderRecord {
  txRef: string;
  amount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  items: {
    productId?: string;
    name: string;
    variantLabel: string;
    quantity: number;
    lineTotal: number;
  }[];
  itemsSpec: { p: string; v: string; q: number }[];
  hasDigital: boolean;
  createdAtMs: number;
  status: 'pending' | 'paid';
  verifiedReceipt?: OrderReceipt;
}

const pendingOrders = new Map<string, PendingOrderRecord>();
const sentAutoEmailRefs = new Set<string>();

function pruneOldOrders() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [key, record] of pendingOrders.entries()) {
    if (record.createdAtMs < cutoff) {
      pendingOrders.delete(key);
      sentAutoEmailRefs.delete(key);
    }
  }
}

function getSecretKey(): string {
  return (process.env.FLUTTERWAVE_SECRET_KEY || '').trim();
}

function resolveAppOrigin(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request host
    }
  }

  const forwardedHost = req.get('x-forwarded-host');
  const rawHost = (forwardedHost || req.get('host') || 'localhost:3000')
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)
    ? rawHost
    : 'localhost:3000';
  const proto = req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol;
  const safeProto = proto === 'https' ? 'https' : 'http';
  return `${safeProto}://${safeHost}`;
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/payments/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getSecretKey()),
      provider: 'flutterwave',
      currency: 'NGN',
    });
  });

  app.post('/api/promo/validate', async (req: Request, res: Response) => {
    const body = req.body as { code?: unknown; email?: unknown };
    const code = normalizePromoCodeServer(body?.code);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const hasValidEmail = EMAIL_REGEX.test(email) && email.length <= 160;

    const rawMatches = await fetchMatchingPromoGrantsRest(code, hasValidEmail ? email : '');
    const { allowed: matches, codeBlockedReason } = await filterPromoMatchesByLimits(
      rawMatches,
      code,
      hasValidEmail ? email : '',
      getSecretKey()
    );
    const seenIds = new Set<string>();
    const appliedRules = [];
    let codeMatched = false;

    for (const { source, grant } of matches) {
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
      res.json({
        valid: false,
        codeMatched: false,
        appliedRules,
        error:
          codeBlockedReason ||
          (hasValidEmail
            ? 'That promo code is invalid, expired, or not approved for this email address.'
            : 'Promo code not found or expired. If this is a personal code, enter your email address first and try again.'),
      });
      return;
    }

    res.json({
      valid: appliedRules.length > 0,
      codeMatched,
      appliedRules,
    });
  });

  app.post('/api/payments/initialize', async (req: Request, res: Response) => {
    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({
        error:
          'Flutterwave is not configured yet. Add your FLUTTERWAVE_SECRET_KEY in AI Studio Settings → Secrets to accept live payments.',
      });
      return;
    }

    const body = req.body as {
      items?: unknown;
      customer?: {
        name?: unknown;
        email?: unknown;
        phone?: unknown;
      };
      deliveryMethod?: unknown;
      deliveryZone?: unknown;
      promoCode?: unknown;
      address?: unknown;
    };

    if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 50) {
      res.status(400).json({ error: 'Your shopping bag must contain at least one item.' });
      return;
    }

    const customerName =
      typeof body.customer?.name === 'string' ? body.customer.name.trim() : '';
    const customerEmail =
      typeof body.customer?.email === 'string' ? body.customer.email.trim() : '';
    const customerPhone =
      typeof body.customer?.phone === 'string' ? body.customer.phone.trim() : '';
    const address =
      typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '';
    const deliveryMethod = body.deliveryMethod as DeliveryMethod;

    if (!customerName || customerName.length > 120) {
      res.status(400).json({ error: 'Please enter a valid full name.' });
      return;
    }
    if (!EMAIL_REGEX.test(customerEmail) || customerEmail.length > 160) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!customerPhone || customerPhone.length > 32) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (!VALID_DELIVERY_METHODS.includes(deliveryMethod)) {
      res.status(400).json({ error: 'Please choose a valid delivery method.' });
      return;
    }

    let hasPhysical = false;
    let hasDigital = false;
    let totalPhysicalWeightKg = 0;
    let totalAmount = 0;
    const resolvedItems: PendingOrderRecord['items'] = [];
    const itemsSpec: { p: string; v: string; q: number }[] = [];
    const cleanPromoCode = normalizePromoCodeServer(body.promoCode);
    const [publicDiscounts, rawPrivateMatches] = await Promise.all([
      fetchActiveDiscountsRest(),
      fetchMatchingPromoGrantsRest(cleanPromoCode, customerEmail),
    ]);
    const { allowed: privateMatches, codeBlockedReason } = await filterPromoMatchesByLimits(
      rawPrivateMatches,
      cleanPromoCode,
      customerEmail.trim().toLowerCase(),
      secretKey
    );
    if (
      cleanPromoCode.length >= 2 &&
      codeBlockedReason &&
      !privateMatches.some((m) => m.source === 'code' || m.source === 'code_email')
    ) {
      res.status(400).json({ error: codeBlockedReason });
      return;
    }
    const activeDiscounts = [
      ...publicDiscounts,
      ...privateMatches.map((m) => m.grant),
    ];
    const appliedPromoLabels = privateMatches
      .map((m) => m.grant.label)
      .join(', ')
      .slice(0, 160);

    for (const rawItem of body.items as RequestedItem[]) {
      const productId =
        typeof rawItem?.productId === 'string' ? rawItem.productId.trim() : '';
      const variantId = typeof rawItem?.variantId === 'string' ? rawItem.variantId : '';
      const quantity = Number(rawItem?.quantity);

      if (
        !SAFE_DOC_ID_REGEX.test(productId) ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99
      ) {
        res.status(400).json({ error: 'Invalid item quantity in bag.' });
        return;
      }

      const product = await resolveCatalogProduct(productId);
      if (!product) {
        res.status(400).json({ error: 'One or more products were not found in the catalog.' });
        return;
      }

      if (product.stockQty === 0) {
        res.status(400).json({ error: `"${product.name}" is currently sold out.` });
        return;
      }
      if (product.stockQty > 0 && quantity > product.stockQty) {
        res.status(400).json({
          error: `Only ${product.stockQty} left of "${product.name}". Please adjust quantity.`,
        });
        return;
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
        productId: product.id,
        name: product.name,
        variantLabel: variant.label,
        quantity,
        lineTotal,
      });
      itemsSpec.push({ p: product.id, v: variant.id, q: quantity });
    }

    if (hasPhysical && hasDigital && deliveryMethod !== 'Mixed order') {
      res.status(400).json({
        error: 'Your bag contains both digital and physical products. Select Mixed order.',
      });
      return;
    }
    if (hasPhysical && !hasDigital && deliveryMethod === 'Digital delivery') {
      res.status(400).json({
        error: 'Your bag includes a physical product. Choose Physical delivery or Mixed order.',
      });
      return;
    }
    if (hasDigital && !hasPhysical && deliveryMethod === 'Physical delivery') {
      res.status(400).json({
        error: 'Your bag contains digital items only. Choose Digital delivery.',
      });
      return;
    }
    if (hasPhysical && !address) {
      res.status(400).json({
        error: 'Please enter a delivery address for physical products.',
      });
      return;
    }

    let selectedDeliveryZone: DeliveryZone | null = null;
    let deliveryFee = 0;
    let parcelWeightKg = 0;
    if (hasPhysical) {
      const rawZone =
        typeof body.deliveryZone === 'string' ? body.deliveryZone.trim() : '';
      if (rawZone && !VALID_DELIVERY_ZONES.includes(rawZone as DeliveryZone)) {
        res.status(400).json({
          error: 'Please choose a valid delivery location zone.',
        });
        return;
      }
      selectedDeliveryZone = (rawZone || 'enugu') as DeliveryZone;
      const deliveryFees = await fetchDeliverySettingsRest();
      const shippingQuote = computeShippingQuoteServer(
        selectedDeliveryZone,
        totalPhysicalWeightKg,
        deliveryFees
      );
      if (shippingQuote.exceedsMaxWeight) {
        res.status(400).json({
          error: `Your physical parcel weighs ${shippingQuote.totalWeightKg} kg, exceeding our ${shippingQuote.maxWeightKg} kg standard online limit. Please contact us on Telegram (+234 916 158 5677) for a custom bulk courier quote.`,
        });
        return;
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

    pruneOldOrders();

    const txRef = `VFZ-${Date.now()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    const appOrigin = resolveAppOrigin(req);
    const redirectUrl = `${appOrigin}/?flw_callback=1#checkout`;

    pendingOrders.set(txRef, {
      txRef,
      amount: totalAmount,
      customerName,
      customerEmail,
      customerPhone,
      deliveryMethod,
      address,
      items: resolvedItems,
      itemsSpec,
      hasDigital,
      createdAtMs: Date.now(),
      status: 'pending',
    });

    try {
      const flwResponse = await fetch(`${FLW_API_BASE}/payments`, {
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

      const flwJson = (await flwResponse.json()) as {
        status?: string;
        message?: string;
        data?: { link?: string };
      };

      const paymentLink = flwJson?.data?.link;
      if (
        !flwResponse.ok ||
        flwJson?.status !== 'success' ||
        typeof paymentLink !== 'string' ||
        !paymentLink.startsWith('https://')
      ) {
        pendingOrders.delete(txRef);
        res.status(502).json({
          error:
            flwJson?.message ||
            'Unable to initialize Flutterwave checkout. Please check your Flutterwave secret key.',
        });
        return;
      }

      res.json({
        txRef,
        paymentLink,
        amount: totalAmount,
        currency: 'NGN',
      });
    } catch {
      pendingOrders.delete(txRef);
      res.status(502).json({
        error: 'Unable to reach Flutterwave right now. Please try again shortly.',
      });
    }
  });

  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({
        error: 'Flutterwave secret key is not configured on the server.',
      });
      return;
    }

    const body = req.body as { transactionId?: unknown; txRef?: unknown };
    const transactionId =
      typeof body?.transactionId === 'string' || typeof body?.transactionId === 'number'
        ? String(body.transactionId).trim()
        : '';
    const txRef = typeof body?.txRef === 'string' ? body.txRef.trim() : '';

    if (transactionId && !/^\d+$/.test(transactionId)) {
      res.status(400).json({ error: 'Invalid Flutterwave transaction ID.' });
      return;
    }
    if (txRef && !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
      res.status(400).json({ error: 'Invalid transaction reference format.' });
      return;
    }
    if (!transactionId && !txRef) {
      res.status(400).json({ error: 'Transaction ID or reference is required.' });
      return;
    }

    const verifyUrl = transactionId
      ? `${FLW_API_BASE}/transactions/${encodeURIComponent(transactionId)}/verify`
      : `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;

    try {
      const flwResponse = await fetch(verifyUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      });

      const flwJson = (await flwResponse.json()) as {
        status?: string;
        message?: string;
        data?: {
          id?: number;
          tx_ref?: string;
          flw_ref?: string;
          amount?: number;
          currency?: string;
          status?: string;
          customer?: {
            name?: string;
            email?: string;
            phone_number?: string;
          };
          meta?: {
            delivery_method?: string;
            address?: string;
            items_summary?: string;
            items_spec?: string;
          };
        };
      };

      const tx = flwJson?.data;
      if (!flwResponse.ok || flwJson?.status !== 'success' || !tx) {
        res.status(400).json({
          error: flwJson?.message || 'Payment verification failed.',
        });
        return;
      }

      if (tx.status !== 'successful' || tx.currency !== 'NGN') {
        res.status(400).json({
          error: `Transaction status is "${tx.status ?? 'unknown'}" (${tx.currency ?? 'unknown'}).`,
        });
        return;
      }

      const verifiedTxRef = tx.tx_ref || txRef;
      if (txRef && verifiedTxRef !== txRef) {
        res.status(400).json({
          error: 'Transaction reference mismatch during verification.',
        });
        return;
      }

      const pending = pendingOrders.get(verifiedTxRef);
      if (pending && Number(tx.amount) < pending.amount) {
        res.status(400).json({
          error: 'Paid amount is lower than the expected order total.',
        });
        return;
      }

      const deliveryMethod: DeliveryMethod =
        pending?.deliveryMethod ||
        (VALID_DELIVERY_METHODS.includes(tx.meta?.delivery_method as DeliveryMethod)
          ? (tx.meta?.delivery_method as DeliveryMethod)
          : 'Digital delivery');

      const buyerEmail = pending?.customerEmail || tx.customer?.email || '';
      const buyerName = pending?.customerName || tx.customer?.name || 'Customer';

      let emailDeliveryStatus: OrderReceipt['emailDeliveryStatus'] =
        pending?.verifiedReceipt?.emailDeliveryStatus;
      let hasDigitalItems =
        pending?.hasDigital ??
        (deliveryMethod === 'Digital delivery' || deliveryMethod === 'Mixed order');

      if (!sentAutoEmailRefs.has(verifiedTxRef) && buyerEmail && EMAIL_REGEX.test(buyerEmail)) {
        const autoFiles = await resolveDigitalFilesForTransaction(
          tx.meta?.items_spec,
          tx.meta?.items_summary,
          pending?.itemsSpec
        );
        if (autoFiles.length > 0) {
          hasDigitalItems = true;
          const sendOutcome = await sendResendDeliveryEmail({
            toEmail: buyerEmail,
            customerName: buyerName,
            orderRef: verifiedTxRef,
            items: autoFiles.flatMap((f) => [
              {
                name: f.name,
                label: f.fileLabel,
                url: f.deliveryUrl,
                note: f.deliveryNote,
              },
              ...(f.secondaryUrl
                ? [
                    {
                      name: `${f.name} — ${f.secondaryLabel || 'EPUB / Bonus Edition'}`,
                      label: f.secondaryLabel || 'EPUB / Bonus Edition',
                      url: f.secondaryUrl,
                      note: f.deliveryNote,
                    },
                  ]
                : []),
            ]),
            extraNote: '',
          });
          if (sendOutcome.sent) {
            sentAutoEmailRefs.add(verifiedTxRef);
            emailDeliveryStatus = 'sent';
          } else if (!sendOutcome.configured) {
            emailDeliveryStatus = 'not_configured';
          } else {
            emailDeliveryStatus = 'failed';
          }
        } else if (hasDigitalItems) {
          emailDeliveryStatus = 'no_file';
        }
      }

      const receipt: OrderReceipt = pending?.verifiedReceipt
        ? {
            ...pending.verifiedReceipt,
            hasDigitalItems,
            emailDeliveryStatus:
              emailDeliveryStatus ?? pending.verifiedReceipt.emailDeliveryStatus,
          }
        : {
            reference: verifiedTxRef,
            createdAt: new Date().toLocaleString('en-NG', {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
            customerName: buyerName,
            customerEmail: buyerEmail,
            customerPhone: pending?.customerPhone || tx.customer?.phone_number || '',
            deliveryMethod,
            address: pending?.address || tx.meta?.address || '',
            items: pending?.items ?? [
              {
                name: tx.meta?.items_summary || 'VANFIREZ MUSEUM Order',
                variantLabel: 'Verified Flutterwave Order',
                quantity: 1,
                lineTotal: Number(tx.amount) || 0,
              },
            ],
            subtotal: pending?.amount ?? (Number(tx.amount) || 0),
            paymentStatus: 'paid',
            paymentProvider: 'Flutterwave',
            transactionId: tx.id ? String(tx.id) : undefined,
            flwRef: tx.flw_ref,
            hasDigitalItems,
            emailDeliveryStatus,
          };

      if (pending) {
        pending.status = 'paid';
        pending.verifiedReceipt = receipt;
      }

      res.json({ verified: true, receipt });
    } catch {
      res.status(502).json({
        error: 'Unable to verify payment with Flutterwave right now.',
      });
    }
  });

  app.post('/api/payments/webhook', async (req: Request, res: Response) => {
    const webhookHash = (process.env.FLUTTERWAVE_WEBHOOK_HASH || '').trim();
    if (!webhookHash) {
      res.status(503).json({ error: 'Webhook verification is not configured.' });
      return;
    }

    const incomingHash = req.get('verif-hash') || '';
    if (!incomingHash || !safeTimingEqual(incomingHash, webhookHash)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const payload = req.body as {
      event?: string;
      data?: {
        tx_ref?: string;
        status?: string;
        amount?: number;
        currency?: string;
        customer?: { name?: string; email?: string };
        meta?: { items_spec?: string; items_summary?: string };
      };
    };

    if (
      payload?.event === 'charge.completed' &&
      payload?.data?.status === 'successful' &&
      payload?.data?.currency === 'NGN' &&
      typeof payload?.data?.tx_ref === 'string'
    ) {
      const txRef = payload.data.tx_ref;
      const pending = pendingOrders.get(txRef);
      if (pending && Number(payload.data.amount) >= pending.amount) {
        pending.status = 'paid';
      }

      // Automatically send digital product files directly to the buyer's email
      if (!sentAutoEmailRefs.has(txRef)) {
        const buyerEmail = pending?.customerEmail || payload.data.customer?.email || '';
        const buyerName = pending?.customerName || payload.data.customer?.name || 'Customer';
        if (buyerEmail && EMAIL_REGEX.test(buyerEmail)) {
          try {
            const autoFiles = await resolveDigitalFilesForTransaction(
              payload.data.meta?.items_spec,
              payload.data.meta?.items_summary,
              pending?.itemsSpec
            );
            if (autoFiles.length > 0) {
              const outcome = await sendResendDeliveryEmail({
                toEmail: buyerEmail,
                customerName: buyerName,
                orderRef: txRef,
                items: autoFiles.flatMap((f) => [
                  {
                    name: f.name,
                    label: f.fileLabel,
                    url: f.deliveryUrl,
                    note: f.deliveryNote,
                  },
                  ...(f.secondaryUrl
                    ? [
                        {
                          name: `${f.name} — ${f.secondaryLabel || 'EPUB / Bonus Edition'}`,
                          label: f.secondaryLabel || 'EPUB / Bonus Edition',
                          url: f.secondaryUrl,
                          note: f.deliveryNote,
                        },
                      ]
                    : []),
                ]),
                extraNote: '',
              });
              if (outcome.sent) {
                sentAutoEmailRefs.add(txRef);
              }
            }
          } catch {
            // Never fail webhook acknowledgement due to email provider hiccup
          }
        }
      }
    }

    res.status(200).json({ received: true });
  });

  const OWNER_EMAIL_SERVER = 'akachukwunwankwo7@gmail.com';

  function emailToAdminKeyServer(email: string): string {
    return email
      .trim()
      .toLowerCase()
      .replace(/\+/g, '_plus_')
      .replace(/@/g, '_at_')
      .replace(/\./g, '_dot_');
  }

  function escapeEmailHtml(value: string): string {
    return value.replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        case "'":
          return '&#39;';
        default:
          return ch;
      }
    });
  }

  async function verifyAdminRequest(
    req: Request
  ): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
    const authHeader = req.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return { ok: false, status: 401, error: 'Admin sign-in is required.' };
    }
    const idToken = match[1].trim();
    const fb = readFirestoreConfig() as FirestoreConfigFile & { apiKey?: string };
    if (!fb.apiKey || !fb.projectId || !fb.firestoreDatabaseId) {
      return { ok: false, status: 500, error: 'Firebase configuration is missing.' };
    }

    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!lookupRes.ok) {
        return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
      }
      const lookupJson = (await lookupRes.json()) as {
        users?: { email?: string; emailVerified?: boolean }[];
      };
      const user = lookupJson?.users?.[0];
      const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
      if (!email || user?.emailVerified !== true) {
        return { ok: false, status: 403, error: 'Verified admin email required.' };
      }
      if (email === OWNER_EMAIL_SERVER) {
        return { ok: true, email };
      }

      const key = emailToAdminKeyServer(email);
      const adminDocRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          fb.projectId
        )}/databases/${encodeURIComponent(
          fb.firestoreDatabaseId
        )}/documents/admins/${encodeURIComponent(key)}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      if (!adminDocRes.ok) {
        return { ok: false, status: 403, error: 'Not authorized to access admin records.' };
      }
      return { ok: true, email };
    } catch {
      return { ok: false, status: 502, error: 'Could not verify admin session.' };
    }
  }

  app.get('/api/payments/transactions', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({
        error: 'Flutterwave secret key is not configured yet.',
      });
      return;
    }

    try {
      const rawList = await fetchAllFlutterwaveTransactions(secretKey);
      const transactions = rawList.map((tx) => ({
        id: String(tx.id ?? ''),
        txRef: String(tx.tx_ref ?? ''),
        flwRef: String(tx.flw_ref ?? ''),
        amount: Number(tx.amount ?? 0),
        chargedAmount: Number(tx.charged_amount ?? tx.amount ?? 0),
        currency: String(tx.currency ?? 'NGN'),
        status: String(tx.status ?? 'unknown'),
        paymentType: String(tx.payment_type ?? ''),
        createdAt: String(tx.created_at ?? ''),
        customerName: String(tx.customer?.name ?? 'Customer'),
        customerEmail: String(tx.customer?.email ?? ''),
        customerPhone: String(tx.customer?.phone_number ?? ''),
        deliveryMethod: String(tx.meta?.delivery_method ?? 'Digital delivery'),
        deliveryZone: String(tx.meta?.delivery_zone ?? ''),
        promoCode: String(tx.meta?.promo_code ?? ''),
        address: String(tx.meta?.address ?? ''),
        itemsSummary: String(tx.meta?.items_summary ?? ''),
        itemsSpec: String(tx.meta?.items_spec ?? ''),
      }));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        transactions,
        emailDeliveryConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reach Flutterwave right now.',
      });
    }
  });

  interface FlwRawTransaction {
    id?: number;
    tx_ref?: string;
    flw_ref?: string;
    amount?: number;
    charged_amount?: number;
    currency?: string;
    status?: string;
    payment_type?: string;
    created_at?: string;
    customer?: {
      name?: string;
      email?: string;
      phone_number?: string;
    };
    meta?: {
      delivery_method?: string;
      delivery_zone?: string;
      promo_code?: string;
      address?: string;
      items_summary?: string;
      items_spec?: string;
    };
  }

  async function fetchAllFlutterwaveTransactions(
    secretKey: string,
    customerEmail?: string
  ): Promise<FlwRawTransaction[]> {
    // Flutterwave v3 enforces a strict maximum 31-day date window per query.
    const nowMs = Date.now();
    const fromDate = new Date(nowMs - 29 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const toDate = new Date(nowMs).toISOString().slice(0, 10);
    const collected: FlwRawTransaction[] = [];
    const seenIds = new Set<string>();
    const maxPages = 5;

    for (let page = 1; page <= maxPages; page++) {
      const params = new URLSearchParams({
        from: fromDate,
        to: toDate,
        page: String(page),
      });
      if (customerEmail) {
        params.set('customer_email', customerEmail);
      }

      const flwRes = await fetch(
        `${FLW_API_BASE}/transactions?${params.toString()}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${secretKey}` },
        }
      );
      const flwJson = (await flwRes.json()) as {
        status?: string;
        message?: string;
        meta?: { page_info?: { total_pages?: number } };
        data?: FlwRawTransaction[];
      };

      if (!flwRes.ok || flwJson?.status !== 'success') {
        if (page === 1) {
          throw new Error(
            flwJson?.message || 'Unable to load Flutterwave transactions.'
          );
        }
        break;
      }

      const batch = Array.isArray(flwJson.data) ? flwJson.data : [];
      for (const tx of batch) {
        const key = String(tx.id ?? tx.tx_ref ?? '');
        if (key && seenIds.has(key)) continue;
        if (key) seenIds.add(key);
        collected.push(tx);
      }

      const totalPages = Number(flwJson.meta?.page_info?.total_pages ?? 1);
      if (page >= totalPages || batch.length === 0) break;
    }

    collected.sort((a, b) => {
      const tA = new Date(a.created_at || 0).getTime() || 0;
      const tB = new Date(b.created_at || 0).getTime() || 0;
      return tB - tA;
    });
    return collected;
  }

  function getDeliveryVaultKey(): Buffer | null {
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

  function encryptDeliveryPayload(payload: {
    deliveryUrl: string;
    fileLabel: string;
    deliveryNote: string;
    secondaryUrl?: string;
    secondaryLabel?: string;
  }): { ciphertext: string; iv: string; tag: string } | null {
    const key = getDeliveryVaultKey();
    if (!key) return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(payload);
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return {
      ciphertext: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
    };
  }

  function decryptDeliveryPayload(docData: {
    ciphertext: string;
    iv: string;
    tag: string;
  }): {
    deliveryUrl: string;
    fileLabel: string;
    deliveryNote: string;
    secondaryUrl: string;
    secondaryLabel: string;
  } | null {
    const key = getDeliveryVaultKey();
    if (!key) return null;
    try {
      const iv = Buffer.from(docData.iv, 'base64');
      const tag = Buffer.from(docData.tag, 'base64');
      const ciphertext = Buffer.from(docData.ciphertext, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]).toString('utf8');
      const parsed = JSON.parse(decrypted) as {
        deliveryUrl?: unknown;
        fileLabel?: unknown;
        deliveryNote?: unknown;
        secondaryUrl?: unknown;
        secondaryLabel?: unknown;
      };
      const url = typeof parsed?.deliveryUrl === 'string' ? parsed.deliveryUrl.trim() : '';
      if (!url || !url.startsWith('https://')) return null;
      const rawSecondary = typeof parsed?.secondaryUrl === 'string' ? parsed.secondaryUrl.trim() : '';
      const secondaryUrl = rawSecondary.startsWith('https://') ? rawSecondary : '';
      return {
        deliveryUrl: url,
        fileLabel: typeof parsed?.fileLabel === 'string' ? parsed.fileLabel.trim() : '',
        deliveryNote: typeof parsed?.deliveryNote === 'string' ? parsed.deliveryNote.trim() : '',
        secondaryUrl,
        secondaryLabel:
          typeof parsed?.secondaryLabel === 'string' ? parsed.secondaryLabel.trim() : '',
      };
    } catch {
      return null;
    }
  }

  async function fetchDecryptedProductFile(
    productId: string
  ): Promise<{
    productId: string;
    name: string;
    deliveryUrl: string;
    fileLabel: string;
    deliveryNote: string;
    secondaryUrl: string;
    secondaryLabel: string;
  } | null> {
    if (!SAFE_DOC_ID_REGEX.test(productId)) return null;
    const fb = readFirestoreConfig();
    if (!fb.projectId || !fb.firestoreDatabaseId) return null;

    try {
      const vaultUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fb.projectId
      )}/databases/${encodeURIComponent(
        fb.firestoreDatabaseId
      )}/documents/productVault/${encodeURIComponent(productId)}`;
      const res = await fetch(vaultUrl, { method: 'GET' });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        fields?: Record<string, { stringValue?: string }>;
      };
      const f = json?.fields;
      const ciphertext = f?.ciphertext?.stringValue || '';
      const iv = f?.iv?.stringValue || '';
      const tag = f?.tag?.stringValue || '';
      if (!ciphertext || !iv || !tag) return null;

      const decrypted = decryptDeliveryPayload({ ciphertext, iv, tag });
      if (!decrypted) return null;

      const prod = await resolveCatalogProduct(productId);
      return {
        productId,
        name: prod?.name || productId,
        deliveryUrl: decrypted.deliveryUrl,
        fileLabel: decrypted.fileLabel,
        deliveryNote: decrypted.deliveryNote,
        secondaryUrl: decrypted.secondaryUrl,
        secondaryLabel: decrypted.secondaryLabel,
      };
    } catch {
      return null;
    }
  }

  async function listCatalogNameIndex(): Promise<{ id: string; name: string; fulfillment: 'digital' | 'physical' }[]> {
    const fb = readFirestoreConfig();
    const map = new Map<string, { id: string; name: string; fulfillment: 'digital' | 'physical' }>();
    for (const p of PRODUCTS) {
      map.set(p.id, { id: p.id, name: p.name, fulfillment: p.fulfillment });
    }
    if (fb.projectId && fb.firestoreDatabaseId) {
      try {
        const listUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          fb.projectId
        )}/databases/${encodeURIComponent(
          fb.firestoreDatabaseId
        )}/documents:runQuery`;
        const qRes = await fetch(listUrl, {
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
        });
        if (qRes.ok) {
          const rows = (await qRes.json()) as Array<{
            document?: {
              name?: string;
              fields?: Record<string, { stringValue?: string }>;
            };
          }>;
          for (const row of rows) {
            const docName = row?.document?.name || '';
            const id = docName.split('/').pop() || '';
            const title = row?.document?.fields?.name?.stringValue || '';
            const fulfillment =
              row?.document?.fields?.fulfillment?.stringValue === 'physical'
                ? 'physical'
                : 'digital';
            if (id && title) {
              map.set(id, { id, name: title, fulfillment });
            }
          }
        }
      } catch {
        // Ignore catalog lookup error
      }
    }
    return Array.from(map.values());
  }

  async function resolveDigitalFilesForTransaction(
    itemsSpecRaw: string | undefined,
    itemsSummaryRaw: string | undefined,
    fallbackSpec?: { p: string; v: string; q: number }[],
    preloadedCatalog?: { id: string; name: string; fulfillment: 'digital' | 'physical' }[]
  ): Promise<
    {
      productId: string;
      name: string;
      deliveryUrl: string;
      fileLabel: string;
      deliveryNote: string;
      secondaryUrl: string;
      secondaryLabel: string;
    }[]
  > {
    const productIds = new Set<string>();

    if (Array.isArray(fallbackSpec)) {
      for (const s of fallbackSpec) {
        if (s?.p && SAFE_DOC_ID_REGEX.test(s.p)) productIds.add(s.p);
      }
    }

    if (productIds.size === 0 && typeof itemsSpecRaw === 'string' && itemsSpecRaw) {
      try {
        const parsed = JSON.parse(itemsSpecRaw) as Array<{ p?: unknown }>;
        if (Array.isArray(parsed)) {
          for (const s of parsed) {
            if (typeof s?.p === 'string' && SAFE_DOC_ID_REGEX.test(s.p)) {
              productIds.add(s.p);
            }
          }
        }
      } catch {
        // Fall through to summary match
      }
    }

    // Fallback for earlier transactions created before items_spec existed
    if (productIds.size === 0 && typeof itemsSummaryRaw === 'string' && itemsSummaryRaw.trim()) {
      const summaryLower = itemsSummaryRaw.toLowerCase();
      const catalog = preloadedCatalog ?? (await listCatalogNameIndex());
      for (const item of catalog) {
        if (
          item.fulfillment === 'digital' &&
          item.name &&
          summaryLower.includes(item.name.toLowerCase())
        ) {
          productIds.add(item.id);
        }
      }
    }

    const files: {
      productId: string;
      name: string;
      deliveryUrl: string;
      fileLabel: string;
      deliveryNote: string;
      secondaryUrl: string;
      secondaryLabel: string;
    }[] = [];
    for (const pid of productIds) {
      const file = await fetchDecryptedProductFile(pid);
      if (file) files.push(file);
    }
    return files;
  }

  async function sendResendDeliveryEmail(params: {
    toEmail: string;
    customerName: string;
    orderRef: string;
    items: { name: string; label: string; url: string; note: string }[];
    extraNote: string;
  }): Promise<{ sent: boolean; configured: boolean; messageId?: string; error?: string }> {
    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const fromEmail =
      (process.env.RESEND_FROM_EMAIL || '').trim() ||
      'VANFIREZ MUSEUM <onboarding@resend.dev>';

    if (!resendApiKey) {
      return {
        sent: false,
        configured: false,
        error:
          'Automatic server email is not connected yet. Add RESEND_API_KEY in Settings → Secrets.',
      };
    }

    const itemsHtml = params.items
      .map((item) => {
        const { downloadUrl, label } = getDirectDownloadUrl(item.url);
        const showBoth = downloadUrl && downloadUrl !== item.url;
        return `
        <div style="margin:14px 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">
          <p style="margin:0 0 4px;font-weight:700;color:#0b1c36;">${escapeEmailHtml(item.name)}</p>
          ${item.label ? `<p style="margin:0 0 10px;font-size:12px;color:#475569;">${escapeEmailHtml(item.label)}</p>` : ''}
          ${downloadUrl ? `<a href="${escapeEmailHtml(downloadUrl)}" style="display:inline-block;background:#d4af5a;color:#0b1c36;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:6px;margin-right:8px;margin-bottom:6px;">${escapeEmailHtml(label)}</a>` : ''}
          ${showBoth ? `<a href="${escapeEmailHtml(item.url)}" style="display:inline-block;border:1px solid #94a3b8;color:#0b1c36;text-decoration:none;font-weight:600;font-size:12px;padding:9px 14px;border-radius:6px;">Open Online</a>` : ''}
          ${item.note ? `<p style="margin:10px 0 0;font-size:12px;color:#475569;">${escapeEmailHtml(item.note)}</p>` : ''}
        </div>`;
      })
      .join('');

    const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;background:#f4f7fb;padding:24px;color:#0b1c36;">
      <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;">
        <div style="background:#0b1c36;color:#f4f7fb;padding:20px 28px;border-bottom:3px solid #d4af5a;">
          <p style="margin:0;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;">VANFIREZ GROUP · Digital Delivery</p>
          <h1 style="margin:4px 0 0;font-family:Georgia,serif;font-size:24px;">VANFIREZ MUSEUM</h1>
        </div>
        <div style="padding:24px 28px;">
          <p style="margin:0 0 12px;">Hello <strong>${escapeEmailHtml(params.customerName)}</strong>,</p>
          <p style="margin:0 0 16px;font-size:14px;color:#334155;">Thank you for your purchase${params.orderRef ? ` (Ref: <strong>${escapeEmailHtml(params.orderRef)}</strong>)` : ''}. Your digital item${params.items.length === 1 ? ' is' : 's are'} ready below:</p>
          ${itemsHtml}
          ${params.extraNote ? `<p style="margin:16px 0 0;font-size:13px;color:#334155;white-space:pre-line;">${escapeEmailHtml(params.extraNote)}</p>` : ''}
          <p style="margin:22px 0 0;font-size:12px;color:#64748b;">You can also view all your past orders anytime under <strong>My Purchases</strong> on the VANFIREZ MUSEUM website.</p>
        </div>
      </div>
    </body></html>`;

    try {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.toEmail],
          reply_to: (process.env.SUPPORT_REPLY_EMAIL || 'vanfirez091@gmail.com').trim(),
          subject: `Your VANFIREZ MUSEUM Order${params.orderRef ? ` (${params.orderRef})` : ''}`,
          html,
        }),
      });
      const emailJson = (await emailRes.json()) as { id?: string; message?: string };
      if (!emailRes.ok) {
        return {
          sent: false,
          configured: true,
          error: emailJson?.message || 'Email provider rejected the delivery message.',
        };
      }
      return { sent: true, configured: true, messageId: emailJson?.id };
    } catch {
      return {
        sent: false,
        configured: true,
        error: 'Unable to send email right now. Please try again.',
      };
    }
  }

  async function verifyVerifiedCustomerRequest(
    req: Request
  ): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
    const authHeader = req.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return { ok: false, status: 401, error: 'Please sign in to view your purchase history.' };
    }
    const idToken = match[1].trim();
    const fb = readFirestoreConfig() as FirestoreConfigFile & { apiKey?: string };
    if (!fb.apiKey) {
      return { ok: false, status: 500, error: 'Firebase configuration is missing.' };
    }

    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!lookupRes.ok) {
        return { ok: false, status: 401, error: 'Your sign-in session expired. Please sign in again.' };
      }
      const lookupJson = (await lookupRes.json()) as {
        users?: { email?: string; emailVerified?: boolean }[];
      };
      const user = lookupJson?.users?.[0];
      const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
      if (!email || user?.emailVerified !== true) {
        return { ok: false, status: 403, error: 'Please verify your email address to access your orders.' };
      }
      return { ok: true, email };
    } catch {
      return { ok: false, status: 502, error: 'Could not verify your session right now.' };
    }
  }

  app.post('/api/admin/encrypt-delivery', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const body = req.body as {
      deliveryUrl?: unknown;
      fileLabel?: unknown;
      deliveryNote?: unknown;
      secondaryUrl?: unknown;
      secondaryLabel?: unknown;
    };
    const deliveryUrl =
      typeof body?.deliveryUrl === 'string' ? body.deliveryUrl.trim() : '';
    const fileLabel =
      typeof body?.fileLabel === 'string' ? body.fileLabel.trim().slice(0, 160) : '';
    const deliveryNote =
      typeof body?.deliveryNote === 'string' ? body.deliveryNote.trim().slice(0, 1000) : '';
    const secondaryUrl =
      typeof body?.secondaryUrl === 'string' ? body.secondaryUrl.trim() : '';
    const secondaryLabel =
      typeof body?.secondaryLabel === 'string' ? body.secondaryLabel.trim().slice(0, 160) : '';

    if (!deliveryUrl || !deliveryUrl.startsWith('https://') || deliveryUrl.length > 2000) {
      res.status(400).json({ error: 'A valid https:// file link is required.' });
      return;
    }
    if (secondaryUrl && (!secondaryUrl.startsWith('https://') || secondaryUrl.length > 2000)) {
      res.status(400).json({ error: 'Second file link must start with https://.' });
      return;
    }

    const encrypted = encryptDeliveryPayload({
      deliveryUrl,
      fileLabel,
      deliveryNote,
      ...(secondaryUrl ? { secondaryUrl, secondaryLabel } : {}),
    });
    if (!encrypted) {
      res.status(503).json({
        error: 'Server encryption key is not configured. Check FLUTTERWAVE_SECRET_KEY.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(encrypted);
  });

  app.get('/api/orders/my-history', async (req: Request, res: Response) => {
    const authCheck = await verifyVerifiedCustomerRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({ error: 'Payment records are unavailable right now.' });
      return;
    }

    try {
      const [rawList, catalogIndex] = await Promise.all([
        fetchAllFlutterwaveTransactions(secretKey, authCheck.email),
        listCatalogNameIndex(),
      ]);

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
          const digitalFiles = await resolveDigitalFilesForTransaction(
            tx.meta?.items_spec,
            tx.meta?.items_summary,
            undefined,
            catalogIndex
          );
          const pidSet = new Set<string>();
          if (typeof tx.meta?.items_spec === 'string' && tx.meta.items_spec) {
            try {
              const parsed = JSON.parse(tx.meta.items_spec) as { p?: unknown }[];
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
            for (const c of catalogIndex) {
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
            digitalFiles,
          };
        })
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        orders,
        emailDeliveryConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach order records right now.' });
    }
  });

  app.post('/api/reviews/verify-purchase', async (req: Request, res: Response) => {
    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({ error: 'Payment records are unavailable right now.' });
      return;
    }

    const body = (req.body || {}) as {
      txRef?: unknown;
      email?: unknown;
      productId?: unknown;
    };
    const targetPid = typeof body.productId === 'string' ? body.productId.trim() : '';
    const catalogIndex = await listCatalogNameIndex();

    const extractIds = (itemsSpec?: string, itemsSummary?: string): string[] => {
      const ids = new Set<string>();
      if (typeof itemsSpec === 'string' && itemsSpec) {
        try {
          const parsed = JSON.parse(itemsSpec) as { p?: unknown }[];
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
      const summaryLower = String(itemsSummary ?? '').toLowerCase();
      if (summaryLower) {
        for (const c of catalogIndex) {
          if (summaryLower.includes(c.name.toLowerCase())) {
            ids.add(c.id);
          }
        }
      }
      return [...ids];
    };

    // Mode 1: Signed-in verified customer
    const authHeader = req.headers.authorization || '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const authCheck = await verifyVerifiedCustomerRequest(req);
      if (authCheck.ok) {
        try {
          const rawList = await fetchAllFlutterwaveTransactions(secretKey, authCheck.email);
          const orderRefsByProduct: Record<string, string> = {};
          for (const tx of rawList) {
            const txEmail = String(tx.customer?.email ?? '').trim().toLowerCase();
            if (txEmail !== authCheck.email || tx.status !== 'successful' || tx.currency !== 'NGN') {
              continue;
            }
            const ref = String(tx.tx_ref ?? '').trim();
            for (const pid of extractIds(tx.meta?.items_spec, tx.meta?.items_summary)) {
              if (!orderRefsByProduct[pid] && ref) {
                orderRefsByProduct[pid] = ref;
              }
            }
          }
          const purchasedProductIds = Object.keys(orderRefsByProduct);
          res.setHeader('Cache-Control', 'no-store');
          res.json({
            eligible: targetPid
              ? Boolean(orderRefsByProduct[targetPid])
              : purchasedProductIds.length > 0,
            purchasedProductIds,
            orderRefsByProduct,
          });
          return;
        } catch {
          res.status(502).json({ error: 'Could not verify purchases right now.' });
          return;
        }
      }
    }

    // Mode 2: Guest verification with exact Order Ref + checkout email
    const txRef = typeof body.txRef === 'string' ? body.txRef.trim().toUpperCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!txRef || !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
      res.status(400).json({ error: 'Enter a valid order reference starting with VFZ-.' });
      return;
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Enter the email address you used when buying.' });
      return;
    }

    try {
      const flwRes = await fetch(
        `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${secretKey}` },
        }
      );
      const flwJson = (await flwRes.json()) as {
        status?: string;
        data?: {
          status?: string;
          currency?: string;
          tx_ref?: string;
          customer?: { email?: string };
          meta?: { items_spec?: string; items_summary?: string };
        };
      };
      const tx = flwJson?.data;
      if (!flwRes.ok || flwJson?.status !== 'success' || !tx) {
        res.status(404).json({
          eligible: false,
          error: 'No completed order was found for that reference.',
        });
        return;
      }
      const txEmail = String(tx.customer?.email ?? '').trim().toLowerCase();
      if (tx.status !== 'successful' || tx.currency !== 'NGN' || txEmail !== email) {
        res.status(403).json({
          eligible: false,
          error: 'Order reference and email address do not match a completed paid order.',
        });
        return;
      }
      const orderRefsByProduct: Record<string, string> = {};
      for (const pid of extractIds(tx.meta?.items_spec, tx.meta?.items_summary)) {
        orderRefsByProduct[pid] = tx.tx_ref || txRef;
      }
      const purchasedProductIds = Object.keys(orderRefsByProduct);
      if (targetPid && !orderRefsByProduct[targetPid]) {
        res.json({
          eligible: false,
          purchasedProductIds,
          orderRefsByProduct,
          error: 'That order did not include this product.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        eligible: purchasedProductIds.length > 0,
        purchasedProductIds,
        orderRefsByProduct,
        orderRef: tx.tx_ref || txRef,
      });
    } catch {
      res.status(502).json({ error: 'Unable to verify order right now.' });
    }
  });

  app.post('/api/orders/resend-email', async (req: Request, res: Response) => {
    const authCheck = await verifyVerifiedCustomerRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({ error: 'Payment records are unavailable right now.' });
      return;
    }

    const body = req.body as { txRef?: unknown };
    const txRef = typeof body?.txRef === 'string' ? body.txRef.trim() : '';
    if (!txRef || !/^VFZ-[A-Z0-9-]+$/.test(txRef)) {
      res.status(400).json({ error: 'Valid order reference is required.' });
      return;
    }

    try {
      const flwRes = await fetch(
        `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${secretKey}` },
        }
      );
      const flwJson = (await flwRes.json()) as {
        status?: string;
        data?: {
          tx_ref?: string;
          status?: string;
          currency?: string;
          customer?: { name?: string; email?: string };
          meta?: { items_spec?: string; items_summary?: string };
        };
      };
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
        res.status(404).json({ error: 'Paid order not found for your account.' });
        return;
      }

      const files = await resolveDigitalFilesForTransaction(
        tx.meta?.items_spec,
        tx.meta?.items_summary
      );
      if (files.length === 0) {
        res.status(400).json({ error: 'No digital file is attached to this order yet.' });
        return;
      }

      const outcome = await sendResendDeliveryEmail({
        toEmail: authCheck.email,
        customerName: String(tx.customer?.name ?? 'Customer'),
        orderRef: tx.tx_ref || txRef,
        items: files.flatMap((f) => [
          {
            name: f.name,
            label: f.fileLabel,
            url: f.deliveryUrl,
            note: f.deliveryNote,
          },
          ...(f.secondaryUrl
            ? [
                {
                  name: `${f.name} — ${f.secondaryLabel || 'EPUB / Bonus Edition'}`,
                  label: f.secondaryLabel || 'EPUB / Bonus Edition',
                  url: f.secondaryUrl,
                  note: f.deliveryNote,
                },
              ]
            : []),
        ]),
        extraNote: '',
      });
      if (!outcome.sent) {
        res.status(outcome.configured ? 502 : 503).json(outcome);
        return;
      }
      res.json(outcome);
    } catch {
      res.status(502).json({ error: 'Unable to send your order email right now.' });
    }
  });

  app.post('/api/payments/send-delivery', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const body = req.body as {
      toEmail?: unknown;
      customerName?: unknown;
      orderRef?: unknown;
      items?: unknown;
      extraNote?: unknown;
    };

    const toEmail =
      typeof body?.toEmail === 'string' ? body.toEmail.trim() : '';
    const customerName =
      typeof body?.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim().slice(0, 120)
        : 'Valued Customer';
    const orderRef =
      typeof body?.orderRef === 'string' ? body.orderRef.trim().slice(0, 80) : '';
    const extraNote =
      typeof body?.extraNote === 'string' ? body.extraNote.trim().slice(0, 1000) : '';

    if (!EMAIL_REGEX.test(toEmail) || toEmail.length > 160) {
      res.status(400).json({ error: 'Valid buyer email address is required.' });
      return;
    }

    if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ error: 'Attach at least one digital item link to send.' });
      return;
    }

    const validatedItems: { name: string; label: string; url: string; note: string }[] = [];
    for (const raw of body.items as { name?: unknown; label?: unknown; url?: unknown; note?: unknown }[]) {
      const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 160) : '';
      const label = typeof raw?.label === 'string' ? raw.label.trim().slice(0, 160) : '';
      const url = typeof raw?.url === 'string' ? raw.url.trim() : '';
      const note = typeof raw?.note === 'string' ? raw.note.trim().slice(0, 1000) : '';
      if (!name || !url || !url.startsWith('https://') || url.length > 2000) {
        res.status(400).json({
          error: 'Each digital delivery item must include a name and a valid https:// link.',
        });
        return;
      }
      validatedItems.push({ name, label, url, note });
    }

    const outcome = await sendResendDeliveryEmail({
      toEmail,
      customerName,
      orderRef,
      items: validatedItems,
      extraNote,
    });
    if (!outcome.sent) {
      res.status(outcome.configured ? 502 : 503).json(outcome);
      return;
    }
    res.json(outcome);
  });

  app.post('/api/orders/shipping-update', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const fromEmail =
      (process.env.RESEND_FROM_EMAIL || '').trim() ||
      'VANFIREZ MUSEUM <onboarding@resend.dev>';
    if (!resendApiKey) {
      res.status(503).json({
        sent: false,
        configured: false,
        error:
          'Automatic server email is not connected yet. Add RESEND_API_KEY in Settings → Secrets to send shipping emails.',
      });
      return;
    }

    const body = req.body as {
      toEmail?: unknown;
      customerName?: unknown;
      orderRef?: unknown;
      status?: unknown;
      courierName?: unknown;
      trackingCode?: unknown;
      riderPhone?: unknown;
      extraNote?: unknown;
    };

    const toEmail = typeof body?.toEmail === 'string' ? body.toEmail.trim() : '';
    const customerName =
      typeof body?.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim().slice(0, 120)
        : 'Valued Customer';
    const orderRef =
      typeof body?.orderRef === 'string' ? body.orderRef.trim().slice(0, 80) : '';
    const status =
      typeof body?.status === 'string' ? body.status.trim().toLowerCase() : '';
    const courierName =
      typeof body?.courierName === 'string' ? body.courierName.trim().slice(0, 80) : '';
    const trackingCode =
      typeof body?.trackingCode === 'string' ? body.trackingCode.trim().slice(0, 100) : '';
    const riderPhone =
      typeof body?.riderPhone === 'string' ? body.riderPhone.trim().slice(0, 32) : '';
    const extraNote =
      typeof body?.extraNote === 'string' ? body.extraNote.trim().slice(0, 500) : '';

    if (!EMAIL_REGEX.test(toEmail) || toEmail.length > 160) {
      res.status(400).json({ error: 'Valid buyer email is required.' });
      return;
    }
    const statusMeta: Record<string, { label: string; color: string }> = {
      packed: { label: 'Packed & Ready for Dispatch', color: '#2c67bf' },
      shipped: { label: 'Shipped — On the Way', color: '#b58e3d' },
      delivered: { label: 'Delivered', color: '#15803d' },
    };
    const meta = statusMeta[status];
    if (!meta) {
      res.status(400).json({ error: 'Choose Packed, Shipped, or Delivered status.' });
      return;
    }

    const trackingRows = [
      courierName ? `<p style="margin:6px 0;font-size:13px;"><strong>Courier / Service:</strong> ${escapeEmailHtml(courierName)}</p>` : '',
      trackingCode ? `<p style="margin:6px 0;font-size:13px;"><strong>Tracking Code:</strong> <span style="font-family:monospace;">${escapeEmailHtml(trackingCode)}</span></p>` : '',
      riderPhone ? `<p style="margin:6px 0;font-size:13px;"><strong>Rider / Dispatch Phone:</strong> ${escapeEmailHtml(riderPhone)}</p>` : '',
    ]
      .filter(Boolean)
      .join('');

    const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;background:#f4f7fb;padding:24px;color:#0b1c36;">
      <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;">
        <div style="background:#0b1c36;color:#f4f7fb;padding:20px 28px;border-bottom:3px solid #d4af5a;">
          <p style="margin:0;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;">VANFIREZ GROUP · Order Update</p>
          <h1 style="margin:4px 0 0;font-family:Georgia,serif;font-size:24px;">VANFIREZ MUSEUM</h1>
        </div>
        <div style="padding:24px 28px;">
          <p style="margin:0 0 12px;">Hello <strong>${escapeEmailHtml(customerName)}</strong>,</p>
          <p style="margin:0 0 16px;font-size:14px;color:#334155;">Here is the latest update on your order${orderRef ? ` (Ref: <strong>${escapeEmailHtml(orderRef)}</strong>)` : ''}:</p>
          <div style="display:inline-block;background:${meta.color};color:#ffffff;font-weight:700;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;padding:7px 14px;border-radius:6px;">
            ${escapeEmailHtml(meta.label)}
          </div>
          ${trackingRows ? `<div style="margin:18px 0 0;padding:14px;border:1px solid #ced8e8;border-radius:8px;background:#f8fafc;">${trackingRows}</div>` : ''}
          ${extraNote ? `<p style="margin:16px 0 0;font-size:13px;color:#334155;white-space:pre-line;">${escapeEmailHtml(extraNote)}</p>` : ''}
          <p style="margin:22px 0 0;font-size:12px;color:#64748b;">Need help with your delivery? Reply to this email or contact us on Telegram (+234 916 158 5677).</p>
        </div>
      </div>
    </body></html>`;

    try {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          reply_to: (process.env.SUPPORT_REPLY_EMAIL || 'vanfirez091@gmail.com').trim(),
          subject: `Order Update (${meta.label})${orderRef ? ` — ${orderRef}` : ''}`,
          html,
        }),
      });
      const emailJson = (await emailRes.json()) as { id?: string; message?: string };
      if (!emailRes.ok) {
        res.status(502).json({
          sent: false,
          configured: true,
          error: emailJson?.message || 'Email provider rejected the shipping update.',
        });
        return;
      }
      res.json({ sent: true, configured: true, messageId: emailJson?.id });
    } catch {
      res.status(502).json({
        sent: false,
        configured: true,
        error: 'Unable to send shipping update email right now.',
      });
    }
  });

  // Preview-only Netlify export routes (not exposed in production or static hosting)
  const isPreviewMode = process.env.NODE_ENV !== 'production';
  let inFlightExport: Promise<Buffer> | null = null;

  app.get('/api/export/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ available: isPreviewMode });
  });

  app.get('/api/books/digital-learning-guide', (req: Request, res: Response) => {
    if (!isPreviewMode) {
      res.status(404).json({ error: 'Book preview is only available in preview mode.' });
      return;
    }

    const bookPath = path.resolve(__dirname, 'books', 'digital-learning-guide.html');
    if (!fs.existsSync(bookPath)) {
      res.status(404).send('Book file not found.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DIGITAL-LEARNING-GUIDE-VANFIREZ-MUSEUM.html"'
      );
    }
    res.sendFile(bookPath);
  });

  app.get('/api/books/automobile-fundamentals', (req: Request, res: Response) => {
    if (!isPreviewMode) {
      res.status(404).json({ error: 'Book preview is only available in preview mode.' });
      return;
    }

    const bookPath = path.resolve(__dirname, 'books', 'automobile-fundamentals.html');
    if (!fs.existsSync(bookPath)) {
      res.status(404).send('Book file not found.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="AUTOMOBILE-FUNDAMENTALS-VANFIREZ-MUSEUM.html"'
      );
    }
    res.sendFile(bookPath);
  });

  app.get('/api/books/ai-productivity-toolkit', (req: Request, res: Response) => {
    if (!isPreviewMode) {
      res.status(404).json({ error: 'Book preview is only available in preview mode.' });
      return;
    }

    const bookPath = path.resolve(__dirname, 'books', 'ai-productivity-toolkit.html');
    if (!fs.existsSync(bookPath)) {
      res.status(404).send('Book file not found.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="AI-PRODUCTIVITY-TOOLKIT-VANFIREZ-MUSEUM.html"'
      );
    }
    res.sendFile(bookPath);
  });

  app.get('/api/books/applied-study-course', (req: Request, res: Response) => {
    if (!isPreviewMode) {
      res.status(404).json({ error: 'Book preview is only available in preview mode.' });
      return;
    }

    const bookPath = path.resolve(__dirname, 'books', 'applied-study-course.html');
    if (!fs.existsSync(bookPath)) {
      res.status(404).send('Book file not found.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="APPLIED-STUDY-COURSE-VANFIREZ-MUSEUM.html"'
      );
    }
    res.sendFile(bookPath);
  });

  app.get('/api/export/netlify', async (_req: Request, res: Response) => {
    if (!isPreviewMode) {
      res.status(404).json({ error: 'Export is only available in preview mode.' });
      return;
    }

    try {
      if (!inFlightExport) {
        inFlightExport = (async () => {
          await execFileAsync('npm', ['run', 'build'], {
            cwd: __dirname,
            timeout: 120000,
          });

          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(path.join(distDir, 'index.html'))) {
            throw new Error('Build output (dist/index.html) was not found.');
          }

          return new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            const archive = new ZipArchive({ zlib: { level: 9 } });

            archive.on('data', (chunk: Buffer) => chunks.push(chunk));
            archive.on('error', (err: Error) => reject(err));
            archive.on('end', () => resolve(Buffer.concat(chunks)));

            const addDirectory = (currentDir: string, prefix: string) => {
              for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
                const fullPath = path.join(currentDir, entry.name);
                const zipPath = prefix ? `${prefix}/${entry.name}` : entry.name;
                if (zipPath === 'assets/aistudio' || zipPath.startsWith('assets/aistudio/')) {
                  continue;
                }
                if (entry.isDirectory()) {
                  addDirectory(fullPath, zipPath);
                } else if (entry.isFile()) {
                  archive.file(fullPath, { name: zipPath });
                }
              }
            };

            addDirectory(distDir, '');
            void archive.finalize().catch(reject);
          });
        })().finally(() => {
          inFlightExport = null;
        });
      }

      const zipBuffer = await inFlightExport;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="vanfirez-museum-netlify.zip"'
      );
      res.status(200).end(zipBuffer);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Could not build the website package.' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-hmr-ws-connect',
          apply: 'serve',
          transform(code: string, id: string) {
            if (
              id.includes('vite/dist/client/client.mjs') ||
              id.includes('/@vite/client')
            ) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket connection disabled */'
                )
                .replace(
                  'throw new SendBeforeConnectError("send was called before connect");',
                  'return;'
                )
                .replace(
                  'throw new SendBeforeConnectError("invoke was called before connect");',
                  'return;'
                )
                .replace(
                  /new WebSocket\(/g,
                  'null && new WebSocket('
                );
            }
            return null;
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VANFIREZ MUSEUM server running on port ${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

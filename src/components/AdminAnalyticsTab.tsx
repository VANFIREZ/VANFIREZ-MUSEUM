import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BarChart3,
  CreditCard,
  Download,
  KeyRound,
  MapPin,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import { fetchOrderFulfillments } from '../lib/catalogService';
import type {
  FlutterwaveTransaction,
  OrderFulfillmentRecord,
  Product,
} from '../types/store';

interface AdminAnalyticsTabProps {
  user: User;
  products: Product[];
}

interface ParsedItemSpec {
  p?: string;
  v?: string;
  q?: number;
}

interface AnalyticsOrder {
  txRef: string;
  customerEmail: string;
  customerName: string;
  amount: number;
  paidDate: Date | null;
  paidAtRaw: string;
  itemsSummary: string;
  itemsSpec: string;
  deliveryZone: string;
  deliveryMethod: string;
  promoCode: string;
  paymentType: string;
  fulfillmentStatus: string;
  source: 'live' | 'saved';
}

interface TrendBucket {
  key: string;
  label: string;
  shortLabel: string;
  revenue: number;
  orders: number;
  sortKey: number;
}

function normalizeOrderKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function parseOrderDate(raw?: string): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseItemsSpec(raw: string): ParsedItemSpec[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ParsedItemSpec[]) : [];
  } catch {
    return [];
  }
}

function formatLocationLabel(zoneRaw: string, deliveryMethod: string): string {
  const z = zoneRaw.trim().toLowerCase();
  if (z === 'enugu' || z.includes('enugu')) return 'Enugu State';
  if (z === 'outside_africa' || z.includes('outside') || z.includes('international')) {
    return 'Outside Africa';
  }
  if (z === 'nigeria' || z.includes('nigeria') || z.includes('within')) {
    return 'Within Nigeria';
  }
  const m = deliveryMethod.trim().toLowerCase();
  if (m.includes('digital only') || m === 'digital delivery') return 'Digital Only';
  if (m.includes('physical') || m.includes('mixed')) return 'Physical (Unspecified Zone)';
  return 'Digital Only';
}

function formatPaymentTypeLabel(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return 'Other / Saved Record';
  if (clean.includes('bank') || clean === 'transfer') return 'Bank Transfer';
  if (clean.includes('card')) return 'Card';
  if (clean.includes('ussd')) return 'USSD';
  if (clean.includes('opay')) return 'OPay';
  if (clean.includes('mobilemoney')) return 'Mobile Money';
  if (clean.includes('account')) return 'Bank Account';
  return clean.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function AdminAnalyticsTab({ user, products }: AdminAnalyticsTabProps) {
  const [transactions, setTransactions] = useState<FlutterwaveTransaction[]>([]);
  const [fulfillments, setFulfillments] = useState<
    Record<string, OrderFulfillmentRecord>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<'daily14' | 'monthly' | 'yearly'>(
    'daily14'
  );
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const [txRes, savedMap] = await Promise.all([
        fetch('/api/payments/transactions', {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        }),
        fetchOrderFulfillments().catch(
          (): Record<string, OrderFulfillmentRecord> => ({})
        ),
      ]);
      const json = (await txRes.json().catch(() => null)) as {
        transactions?: FlutterwaveTransaction[];
        error?: string;
      } | null;
      if (!txRes.ok || !json) {
        throw new Error(json?.error || 'Could not load live Flutterwave analytics.');
      }
      setTransactions(Array.isArray(json.transactions) ? json.transactions : []);
      setFulfillments(savedMap);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load sales analytics right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const paidOrders = useMemo<AnalyticsOrder[]>(() => {
    const byKey = new Map<string, AnalyticsOrder>();

    for (const [key, rec] of Object.entries(fulfillments)) {
      const safeKey = normalizeOrderKey(rec.txRef || key);
      if (!safeKey) continue;
      const rawDate = rec.paidAt || rec.updatedAt || '';
      byKey.set(safeKey, {
        txRef: rec.txRef || safeKey,
        customerEmail: (rec.customerEmail || '').trim().toLowerCase(),
        customerName: rec.customerName || 'Customer',
        amount: Number.isFinite(rec.amount) ? rec.amount : 0,
        paidDate: parseOrderDate(rec.paidAt) || parseOrderDate(rec.updatedAt),
        paidAtRaw: rawDate,
        itemsSummary: rec.itemsSummary || '',
        itemsSpec: '',
        deliveryZone: rec.deliveryZone || '',
        deliveryMethod: '',
        promoCode: (rec.promoCode || '').trim().toUpperCase(),
        paymentType: '',
        fulfillmentStatus: rec.fulfillmentStatus || 'pending',
        source: 'saved',
      });
    }

    for (const tx of transactions) {
      if (tx.status !== 'successful' || tx.currency !== 'NGN') continue;
      const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
      if (!safeKey) continue;
      const existing = byKey.get(safeKey);
      const rawDate = tx.createdAt || existing?.paidAtRaw || '';
      byKey.set(safeKey, {
        txRef: tx.txRef || safeKey,
        customerEmail: (tx.customerEmail || existing?.customerEmail || '')
          .trim()
          .toLowerCase(),
        customerName: tx.customerName || existing?.customerName || 'Customer',
        amount: tx.amount,
        paidDate: parseOrderDate(rawDate),
        paidAtRaw: rawDate,
        itemsSummary:
          tx.itemsSummary || tx.deliveryMethod || existing?.itemsSummary || '',
        itemsSpec: tx.itemsSpec || '',
        deliveryZone: tx.deliveryZone || existing?.deliveryZone || '',
        deliveryMethod: tx.deliveryMethod || '',
        promoCode: (tx.promoCode || existing?.promoCode || '').trim().toUpperCase(),
        paymentType: tx.paymentType || '',
        fulfillmentStatus: existing?.fulfillmentStatus || 'pending',
        source: 'live',
      });
    }

    return Array.from(byKey.values()).sort(
      (a, b) => (b.paidDate?.getTime() ?? 0) - (a.paidDate?.getTime() ?? 0)
    );
  }, [transactions, fulfillments]);

  const kpis = useMemo(() => {
    const totalRevenue = paidOrders.reduce((s, o) => s + o.amount, 0);
    const totalOrders = paidOrders.length;
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    const ordersByBuyer = new Map<string, number>();
    for (const o of paidOrders) {
      if (!o.customerEmail) continue;
      ordersByBuyer.set(o.customerEmail, (ordersByBuyer.get(o.customerEmail) ?? 0) + 1);
    }
    const uniqueBuyers = ordersByBuyer.size;
    let repeatBuyers = 0;
    for (const count of ordersByBuyer.values()) {
      if (count >= 2) repeatBuyers += 1;
    }
    const repeatRate = uniqueBuyers > 0 ? (repeatBuyers / uniqueBuyers) * 100 : 0;

    const promoOrders = paidOrders.filter((o) => o.promoCode.length > 0).length;

    return {
      totalRevenue,
      totalOrders,
      avgOrderValue,
      uniqueBuyers,
      repeatBuyers,
      repeatRate,
      promoOrders,
    };
  }, [paidOrders]);

  const trendBuckets = useMemo<TrendBucket[]>(() => {
    const buckets = new Map<string, TrendBucket>();

    if (trendMode === 'daily14') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        buckets.set(key, {
          key,
          label: d.toLocaleDateString('en-NG', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          shortLabel: d.toLocaleDateString('en-NG', {
            day: 'numeric',
            month: 'short',
          }),
          revenue: 0,
          orders: 0,
          sortKey: d.getTime(),
        });
      }
      for (const o of paidOrders) {
        if (!o.paidDate) continue;
        const key = `${o.paidDate.getFullYear()}-${String(o.paidDate.getMonth() + 1).padStart(2, '0')}-${String(o.paidDate.getDate()).padStart(2, '0')}`;
        const bucket = buckets.get(key);
        if (!bucket) continue;
        bucket.revenue += o.amount;
        bucket.orders += 1;
      }
      return Array.from(buckets.values()).sort((a, b) => a.sortKey - b.sortKey);
    }

    for (const o of paidOrders) {
      if (!o.paidDate) continue;
      const y = o.paidDate.getFullYear();
      const m = o.paidDate.getMonth();
      if (trendMode === 'monthly') {
        const key = `${y}-${String(m + 1).padStart(2, '0')}`;
        const label = o.paidDate.toLocaleDateString('en-NG', {
          month: 'short',
          year: 'numeric',
        });
        const shortLabel = o.paidDate.toLocaleDateString('en-NG', {
          month: 'short',
        });
        const existing = buckets.get(key) ?? {
          key,
          label,
          shortLabel,
          revenue: 0,
          orders: 0,
          sortKey: y * 100 + m,
        };
        existing.revenue += o.amount;
        existing.orders += 1;
        buckets.set(key, existing);
      } else {
        const key = String(y);
        const existing = buckets.get(key) ?? {
          key,
          label: key,
          shortLabel: key,
          revenue: 0,
          orders: 0,
          sortKey: y,
        };
        existing.revenue += o.amount;
        existing.orders += 1;
        buckets.set(key, existing);
      }
    }

    return Array.from(buckets.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-12);
  }, [paidOrders, trendMode]);

  useEffect(() => {
    setSelectedBucketKey(null);
  }, [trendMode]);

  const maxTrendRevenue = useMemo(
    () => Math.max(1, ...trendBuckets.map((b) => b.revenue)),
    [trendBuckets]
  );

  const selectedBucket = useMemo(() => {
    if (selectedBucketKey) {
      return trendBuckets.find((b) => b.key === selectedBucketKey) ?? null;
    }
    const lastWithRevenue = [...trendBuckets].reverse().find((b) => b.revenue > 0);
    return lastWithRevenue ?? trendBuckets[trendBuckets.length - 1] ?? null;
  }, [trendBuckets, selectedBucketKey]);

  const topProducts = useMemo(() => {
    const productById = new Map<string, Product>();
    const productNames = products.map((p) => p.name);
    for (const p of products) {
      productById.set(p.id, p);
    }

    const counts = new Map<
      string,
      { name: string; units: number; revenueShare: number; orders: number }
    >();

    const recordHit = (key: string, name: string, units: number, revenueShare: number) => {
      const existing = counts.get(key) ?? { name, units: 0, revenueShare: 0, orders: 0 };
      existing.units += units;
      existing.revenueShare += revenueShare;
      existing.orders += 1;
      counts.set(key, existing);
    };

    for (const o of paidOrders) {
      const specs = parseItemsSpec(o.itemsSpec);
      if (specs.length > 0) {
        const totalQty = specs.reduce((s, item) => s + Math.max(1, Number(item.q) || 1), 0);
        for (const spec of specs) {
          const pid = String(spec.p ?? '').trim();
          if (!pid) continue;
          const qty = Math.max(1, Number(spec.q) || 1);
          const prod = productById.get(pid);
          const name = prod?.name || pid;
          const share = totalQty > 0 ? (o.amount * qty) / totalQty : 0;
          recordHit(pid, name, qty, share);
        }
        continue;
      }

      if (o.itemsSummary) {
        const matched = productNames.filter((name) =>
          o.itemsSummary.toLowerCase().includes(name.toLowerCase())
        );
        if (matched.length > 0) {
          const share = o.amount / matched.length;
          for (const name of matched) {
            recordHit(`name:${name.toLowerCase()}`, name, 1, share);
          }
        } else {
          const cleaned = o.itemsSummary
            .split(/[,•|]/)[0]
            ?.replace(/\(\s*x\d+\s*\)/gi, '')
            .trim();
          if (cleaned && !['digital delivery', 'physical delivery', 'mixed order'].includes(cleaned.toLowerCase())) {
            recordHit(`raw:${cleaned.toLowerCase()}`, cleaned.slice(0, 48), 1, o.amount);
          }
        }
      }
    }

    return Array.from(counts.values())
      .sort((a, b) => b.units - a.units || b.revenueShare - a.revenueShare)
      .slice(0, 7);
  }, [paidOrders, products]);

  const maxProductUnits = useMemo(
    () => Math.max(1, ...topProducts.map((p) => p.units)),
    [topProducts]
  );

  const locationRows = useMemo(() => {
    const map = new Map<string, { label: string; orders: number; revenue: number }>();
    for (const o of paidOrders) {
      const label = formatLocationLabel(o.deliveryZone, o.deliveryMethod);
      const existing = map.get(label) ?? { label, orders: 0, revenue: 0 };
      existing.orders += 1;
      existing.revenue += o.amount;
      map.set(label, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [paidOrders]);

  const promoRows = useMemo(() => {
    const map = new Map<string, { code: string; orders: number; revenue: number }>();
    for (const o of paidOrders) {
      const code = o.promoCode || 'No Promo Code';
      const existing = map.get(code) ?? { code, orders: 0, revenue: 0 };
      existing.orders += 1;
      existing.revenue += o.amount;
      map.set(code, existing);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.code === 'No Promo Code') return 1;
      if (b.code === 'No Promo Code') return -1;
      return b.revenue - a.revenue;
    });
  }, [paidOrders]);

  const paymentMethodRows = useMemo(() => {
    const map = new Map<string, { label: string; orders: number; revenue: number }>();
    for (const o of paidOrders) {
      const label = formatPaymentTypeLabel(o.paymentType);
      const existing = map.get(label) ?? { label, orders: 0, revenue: 0 };
      existing.orders += 1;
      existing.revenue += o.amount;
      map.set(label, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [paidOrders]);

  const handleExportAnalyticsCsv = () => {
    if (paidOrders.length === 0) return;
    const headers = [
      'Order Ref',
      'Date',
      'Buyer Email',
      'Amount (NGN)',
      'Location',
      'Promo Code',
      'Payment Method',
      'Items',
    ];
    const rows = paidOrders.map((o) => [
      csvCell(o.txRef),
      csvCell(o.paidDate ? o.paidDate.toISOString() : o.paidAtRaw),
      csvCell(o.customerEmail),
      csvCell(Math.round(o.amount)),
      csvCell(formatLocationLabel(o.deliveryZone, o.deliveryMethod)),
      csvCell(o.promoCode || 'None'),
      csvCell(formatPaymentTypeLabel(o.paymentType)),
      csvCell(o.itemsSummary),
    ]);
    const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vanfirez-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Sales Intelligence</span>
          </div>
          <h2 className="mt-1 font-serif text-2xl font-semibold text-fg">
            Sales Analytics Dashboard
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            Visual trends built from live Flutterwave orders and your permanently
            saved sales ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportAnalyticsCsv}
            disabled={paidOrders.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-frame bg-panel p-5">
          <p className="text-xs text-fg-muted">Total Recorded Revenue</p>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
            {formatNaira(kpis.totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {kpis.totalOrders} paid order{kpis.totalOrders === 1 ? '' : 's'}
          </p>
        </div>
        <div className="rounded-lg border border-frame bg-panel p-5">
          <p className="text-xs text-fg-muted">Average Order Value</p>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-fg tabular-nums">
            {formatNaira(Math.round(kpis.avgOrderValue))}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted">
            Per completed checkout
          </p>
        </div>
        <div className="rounded-lg border border-frame bg-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-fg-muted">Repeat Buyer Rate</p>
            <Users className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-fg tabular-nums">
            {kpis.repeatRate.toFixed(0)}%
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {kpis.repeatBuyers} of {kpis.uniqueBuyers} unique buyer
            {kpis.uniqueBuyers === 1 ? '' : 's'} bought 2+ times
          </p>
        </div>
        <div className="rounded-lg border border-frame bg-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-fg-muted">Promo-Assisted Orders</p>
            <KeyRound className="h-3.5 w-3.5 text-accent-blue" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-fg tabular-nums">
            {kpis.promoOrders}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {kpis.totalOrders > 0
              ? `${Math.round((kpis.promoOrders / kpis.totalOrders) * 100)}% of paid orders`
              : 'No paid orders yet'}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel p-12 text-center text-sm text-fg-muted">
          Crunching your sales analytics...
        </div>
      ) : paidOrders.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel p-12 text-center">
          <TrendingUp className="mx-auto h-8 w-8 text-accent-gold" aria-hidden="true" />
          <p className="mt-3 font-serif text-2xl font-semibold text-fg">
            Waiting for your first paid orders
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-fg-muted">
            As soon as customers complete payment, revenue trends, top-selling
            products, delivery locations, and promo performance will chart here
            automatically.
          </p>
        </div>
      ) : (
        <>
          {/* Revenue Trend Chart */}
          <div className="rounded-lg border border-frame bg-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frame pb-4">
              <div>
                <h3 className="flex items-center gap-2 font-serif text-xl font-semibold text-fg">
                  <TrendingUp className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                  <span>Revenue Trend</span>
                </h3>
                {selectedBucket && (
                  <p className="mt-0.5 text-xs text-fg-muted tabular-nums">
                    <span className="font-semibold text-fg">
                      {selectedBucket.label}:
                    </span>{' '}
                    <span className="font-semibold text-accent-gold">
                      {formatNaira(selectedBucket.revenue)}
                    </span>{' '}
                    · {selectedBucket.orders} paid order
                    {selectedBucket.orders === 1 ? '' : 's'}
                  </p>
                )}
              </div>

              <div className="inline-flex rounded-md border border-frame bg-canvas p-0.5">
                {(
                  [
                    { id: 'daily14', label: '14 Days' },
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'yearly', label: 'Yearly' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setTrendMode(mode.id)}
                    className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      trendMode === mode.id
                        ? 'bg-panel-alt text-accent-gold'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 overflow-x-auto">
              <div className="flex h-48 min-w-[420px] items-end gap-2 px-1">
                {trendBuckets.map((bucket) => {
                  const pct =
                    bucket.revenue > 0
                      ? Math.max(8, Math.round((bucket.revenue / maxTrendRevenue) * 100))
                      : 2;
                  const isSelected = selectedBucket?.key === bucket.key;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      onClick={() => setSelectedBucketKey(bucket.key)}
                      title={`${bucket.label}: ${formatNaira(bucket.revenue)} (${bucket.orders} orders)`}
                      className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent-gold"
                    >
                      <div className="relative flex w-full flex-1 items-end justify-center">
                        <div
                          className={`w-full max-w-[38px] rounded-t-sm transition-all duration-200 ${
                            bucket.revenue === 0
                              ? 'bg-frame/50'
                              : isSelected
                                ? 'bg-accent-gold'
                                : 'bg-accent-blue/85 group-hover:bg-accent-gold/85'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] whitespace-nowrap tabular-nums ${
                          isSelected ? 'font-bold text-accent-gold' : 'text-fg-muted'
                        }`}
                      >
                        {bucket.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top-Selling Products */}
            <div className="rounded-lg border border-frame bg-panel p-5">
              <div className="flex items-center gap-2 border-b border-frame pb-3">
                <Package className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-fg">
                  Top-Selling Products
                </h3>
              </div>
              {topProducts.length === 0 ? (
                <p className="py-6 text-xs text-fg-muted">
                  Product-level breakdowns populate automatically from new orders.
                </p>
              ) : (
                <ul className="mt-4 space-y-3.5">
                  {topProducts.map((item, idx) => {
                    const widthPct = Math.max(
                      6,
                      Math.round((item.units / maxProductUnits) * 100)
                    );
                    return (
                      <li key={`${item.name}-${idx}`}>
                        <div className="flex items-baseline justify-between gap-3 text-xs">
                          <span className="truncate font-semibold text-fg">
                            {idx + 1}. {item.name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-fg-muted tabular-nums">
                            {item.units} unit{item.units === 1 ? '' : 's'} ·{' '}
                            <span className="font-semibold text-accent-gold">
                              {formatNaira(Math.round(item.revenueShare))}
                            </span>
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
                          <div
                            className="h-full rounded-full bg-accent-gold"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Best Delivery Locations */}
            <div className="rounded-lg border border-frame bg-panel p-5">
              <div className="flex items-center gap-2 border-b border-frame pb-3">
                <MapPin className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-fg">
                  Best Delivery Locations
                </h3>
              </div>
              <ul className="mt-4 space-y-3.5">
                {locationRows.map((row) => {
                  const share =
                    kpis.totalRevenue > 0
                      ? Math.round((row.revenue / kpis.totalRevenue) * 100)
                      : 0;
                  return (
                    <li key={row.label}>
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="font-semibold text-fg">{row.label}</span>
                        <span className="text-[11px] text-fg-muted tabular-nums">
                          {row.orders} order{row.orders === 1 ? '' : 's'} ({share}%) ·{' '}
                          <span className="font-semibold text-accent-gold">
                            {formatNaira(row.revenue)}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
                        <div
                          className="h-full rounded-full bg-accent-blue"
                          style={{ width: `${Math.max(4, share)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Promo Code Performance */}
            <div className="rounded-lg border border-frame bg-panel p-5">
              <div className="flex items-center gap-2 border-b border-frame pb-3">
                <KeyRound className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-fg">
                  Promo Code Performance
                </h3>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-frame text-[11px] uppercase tracking-wider text-fg-muted">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Code</th>
                      <th className="py-2 px-2 font-semibold">Orders</th>
                      <th className="py-2 px-2 font-semibold">Revenue</th>
                      <th className="py-2 pl-2 text-right font-semibold">Avg Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-frame/70">
                    {promoRows.map((row) => (
                      <tr key={row.code}>
                        <td className="py-2.5 pr-3">
                          {row.code === 'No Promo Code' ? (
                            <span className="text-fg-muted">{row.code}</span>
                          ) : (
                            <span className="rounded border border-accent-gold/50 bg-canvas px-2 py-0.5 font-mono text-[11px] font-bold text-accent-gold">
                              {row.code}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-fg tabular-nums">
                          {row.orders}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-accent-gold tabular-nums">
                          {formatNaira(row.revenue)}
                        </td>
                        <td className="py-2.5 pl-2 text-right text-fg-muted tabular-nums">
                          {formatNaira(
                            row.orders > 0 ? Math.round(row.revenue / row.orders) : 0
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment Methods */}
            <div className="rounded-lg border border-frame bg-panel p-5">
              <div className="flex items-center gap-2 border-b border-frame pb-3">
                <CreditCard className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-fg">
                  Payment Methods
                </h3>
              </div>
              <ul className="mt-4 space-y-3">
                {paymentMethodRows.map((row) => {
                  const share =
                    kpis.totalOrders > 0
                      ? Math.round((row.orders / kpis.totalOrders) * 100)
                      : 0;
                  return (
                    <li
                      key={row.label}
                      className="flex items-center justify-between gap-3 rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-fg">{row.label}</p>
                        <p className="text-[11px] text-fg-muted tabular-nums">
                          {row.orders} order{row.orders === 1 ? '' : 's'} ({share}%)
                        </p>
                      </div>
                      <span className="font-semibold text-accent-gold tabular-nums">
                        {formatNaira(row.revenue)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mail,
  Package,
  RefreshCw,
  Send,
  Truck,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import { getDirectDownloadUrl } from '../lib/downloadLink';
import {
  fetchOrderFulfillments,
  saveOrderFulfillment,
} from '../lib/catalogService';
import type {
  FlutterwaveTransaction,
  FulfillmentStatus,
  OrderFulfillmentRecord,
  Product,
  ProductDeliveryFile,
} from '../types/store';

interface AdminOrdersTabProps {
  user: User;
  products: Product[];
  productFiles: Record<string, ProductDeliveryFile>;
}

interface ParsedItemSpec {
  p?: string;
  v?: string;
  q?: number;
}

interface SalesLedgerEntry {
  txRef: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  paidAtRaw: string;
  paidDate: Date | null;
  itemsSummary: string;
  fulfillmentStatus: FulfillmentStatus;
  source: 'live' | 'saved';
}

interface PeriodBreakdownRow {
  key: string;
  label: string;
  orderCount: number;
  revenue: number;
  deliveredCount: number;
  pendingCount: number;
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

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${trimmed.replace(/"/g, '""')}"`;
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

function formatTxDate(raw: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function AdminOrdersTab({
  user,
  products,
  productFiles,
}: AdminOrdersTabProps) {
  const [transactions, setTransactions] = useState<FlutterwaveTransaction[]>([]);
  const [fulfillments, setFulfillments] = useState<
    Record<string, OrderFulfillmentRecord>
  >({});
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncingLedger, setSyncingLedger] = useState(false);
  const [ledgerSavedNote, setLedgerSavedNote] = useState<string | null>(null);
  const [breakdownMode, setBreakdownMode] = useState<'monthly' | 'yearly'>(
    'monthly'
  );
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [selectedTx, setSelectedTx] = useState<FlutterwaveTransaction | null>(
    null
  );
  const [pickedProductId, setPickedProductId] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [shippingStatus, setShippingStatus] =
    useState<FulfillmentStatus>('pending');
  const [courierName, setCourierName] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [savingTracking, setSavingTracking] = useState(false);
  const [sendingShippingEmail, setSendingShippingEmail] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [markingDelivered, setMarkingDelivered] = useState(false);
  const [copiedTxRef, setCopiedTxRef] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLedgerSavedNote(null);
    try {
      const idToken = await user.getIdToken();
      const [txRes, savedFulfillments] = await Promise.all([
        fetch('/api/payments/transactions', {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        }),
        fetchOrderFulfillments().catch(
          (): Record<string, OrderFulfillmentRecord> => ({})
        ),
      ]);

      const txJson = (await txRes.json().catch(() => null)) as {
        transactions?: FlutterwaveTransaction[];
        emailDeliveryConfigured?: boolean;
        error?: string;
      } | null;
      if (!txRes.ok || !txJson) {
        throw new Error(
          txJson?.error || 'Could not load Flutterwave transaction history.'
        );
      }

      const liveTxList = Array.isArray(txJson.transactions)
        ? txJson.transactions
        : [];
      setTransactions(liveTxList);
      setEmailConfigured(Boolean(txJson.emailDeliveryConfigured));
      setFulfillments(savedFulfillments);

      // Persist paid NGN orders from the 31-day live window into Firestore
      // so monthly, yearly, and all-time sales records stay permanently.
      const toUpsert = liveTxList.filter((tx) => {
        if (tx.status !== 'successful' || tx.currency !== 'NGN') return false;
        const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
        if (safeKey.length < 3) return false;
        const existing = savedFulfillments[safeKey];
        if (!existing) return true;
        const roundedAmount = Math.max(0, Math.round(tx.amount));
        const nextItemsSummary = (tx.itemsSummary || tx.deliveryMethod || '').trim();
        return (
          (!existing.paidAt && Boolean(tx.createdAt)) ||
          (!existing.itemsSummary && Boolean(nextItemsSummary)) ||
          (!existing.deliveryZone && Boolean(tx.deliveryZone)) ||
          (!existing.promoCode && Boolean(tx.promoCode)) ||
          existing.amount !== roundedAmount ||
          (!existing.customerEmail && Boolean(tx.customerEmail))
        );
      });

      if (toUpsert.length > 0) {
        setSyncingLedger(true);
        let savedCount = 0;
        try {
          for (const tx of toUpsert.slice(0, 60)) {
            const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
            const existing = savedFulfillments[safeKey];
            try {
              await saveOrderFulfillment(
                {
                  txRef: safeKey,
                  transactionId: existing?.transactionId || tx.id || '',
                  customerEmail: tx.customerEmail || existing?.customerEmail || '',
                  customerName: tx.customerName || existing?.customerName || '',
                  amount: tx.amount,
                  fulfillmentStatus: existing?.fulfillmentStatus || 'pending',
                  deliveryNote: existing?.deliveryNote || '',
                  paidAt: tx.createdAt || existing?.paidAt || '',
                  itemsSummary:
                    tx.itemsSummary ||
                    tx.deliveryMethod ||
                    existing?.itemsSummary ||
                    '',
                  deliveryZone: tx.deliveryZone || existing?.deliveryZone || '',
                  promoCode: tx.promoCode || existing?.promoCode || '',
                },
                user.uid
              );
              savedCount += 1;
            } catch {
              // Skip individual write failure so remaining records stay visible
            }
          }
          if (savedCount > 0) {
            const refreshed = await fetchOrderFulfillments().catch(
              () => savedFulfillments
            );
            setFulfillments(refreshed);
            setLedgerSavedNote(
              `Saved ${savedCount} paid order${savedCount === 1 ? '' : 's'} to your permanent sales record.`
            );
          }
        } finally {
          setSyncingLedger(false);
        }
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load transactions right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Unified paid sales ledger combining live 31-day Flutterwave orders
  // with permanently saved Firestore order records (deduplicated by txRef).
  const ledgerEntries = useMemo<SalesLedgerEntry[]>(() => {
    const byKey = new Map<string, SalesLedgerEntry>();

    for (const [key, record] of Object.entries(fulfillments)) {
      const safeKey = normalizeOrderKey(record.txRef || key);
      if (!safeKey) continue;
      const paidAtRaw = record.paidAt || record.updatedAt || '';
      byKey.set(safeKey, {
        txRef: record.txRef || safeKey,
        customerName: record.customerName || 'Customer',
        customerEmail: record.customerEmail || '',
        amount: Number.isFinite(record.amount) ? record.amount : 0,
        paidAtRaw,
        paidDate: parseOrderDate(record.paidAt) || parseOrderDate(record.updatedAt),
        itemsSummary: record.itemsSummary || '',
        fulfillmentStatus: record.fulfillmentStatus,
        source: 'saved',
      });
    }

    for (const tx of transactions) {
      if (tx.status !== 'successful' || tx.currency !== 'NGN') continue;
      const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
      if (!safeKey) continue;
      const existingRecord = fulfillments[safeKey];
      const existingEntry = byKey.get(safeKey);
      const paidAtRaw = tx.createdAt || existingEntry?.paidAtRaw || '';
      byKey.set(safeKey, {
        txRef: tx.txRef || safeKey,
        customerName: tx.customerName || existingEntry?.customerName || 'Customer',
        customerEmail: tx.customerEmail || existingEntry?.customerEmail || '',
        amount: tx.amount,
        paidAtRaw,
        paidDate: parseOrderDate(paidAtRaw),
        itemsSummary:
          tx.itemsSummary || tx.deliveryMethod || existingEntry?.itemsSummary || '',
        fulfillmentStatus: existingRecord?.fulfillmentStatus ?? 'pending',
        source: 'live',
      });
    }

    return Array.from(byKey.values()).sort((a, b) => {
      const ta = a.paidDate?.getTime() ?? 0;
      const tb = b.paidDate?.getTime() ?? 0;
      return tb - ta;
    });
  }, [transactions, fulfillments]);

  const summary = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const successfulLive = transactions.filter(
      (t) => t.status === 'successful' && t.currency === 'NGN'
    );
    const last31Revenue = successfulLive.reduce((sum, t) => sum + t.amount, 0);
    const pendingDelivery = successfulLive.filter((t) => {
      const safeKey = normalizeOrderKey(t.txRef || `FLW-${t.id}`);
      return fulfillments[safeKey]?.fulfillmentStatus !== 'delivered';
    }).length;

    let monthRevenue = 0;
    let monthPaidCount = 0;
    let yearRevenue = 0;
    let yearPaidCount = 0;
    let allTimeRevenue = 0;

    for (const entry of ledgerEntries) {
      allTimeRevenue += entry.amount;
      if (entry.paidDate) {
        const y = entry.paidDate.getFullYear();
        const m = entry.paidDate.getMonth();
        if (y === curYear) {
          yearRevenue += entry.amount;
          yearPaidCount += 1;
          if (m === curMonth) {
            monthRevenue += entry.amount;
            monthPaidCount += 1;
          }
        }
      }
    }

    return {
      totalLiveCount: transactions.length,
      last31PaidCount: successfulLive.length,
      last31Revenue,
      pendingDelivery,
      monthRevenue,
      monthPaidCount,
      yearRevenue,
      yearPaidCount,
      allTimeRevenue,
      allTimePaidCount: ledgerEntries.length,
      currentMonthLabel: now.toLocaleString('en-NG', {
        month: 'short',
        year: 'numeric',
      }),
      currentYearLabel: String(curYear),
    };
  }, [transactions, fulfillments, ledgerEntries]);

  const breakdownRows = useMemo<PeriodBreakdownRow[]>(() => {
    const buckets = new Map<string, PeriodBreakdownRow>();

    for (const entry of ledgerEntries) {
      let key = 'undated';
      let label = 'Earlier / Undated';
      let sortKey = -1;

      if (entry.paidDate) {
        const y = entry.paidDate.getFullYear();
        const m = entry.paidDate.getMonth();
        if (breakdownMode === 'monthly') {
          key = `${y}-${String(m + 1).padStart(2, '0')}`;
          label = entry.paidDate.toLocaleString('en-NG', {
            month: 'short',
            year: 'numeric',
          });
          sortKey = y * 100 + m;
        } else {
          key = String(y);
          label = String(y);
          sortKey = y;
        }
      }

      const existing = buckets.get(key) ?? {
        key,
        label,
        orderCount: 0,
        revenue: 0,
        deliveredCount: 0,
        pendingCount: 0,
        sortKey,
      };
      existing.orderCount += 1;
      existing.revenue += entry.amount;
      if (entry.fulfillmentStatus === 'delivered') {
        existing.deliveredCount += 1;
      } else {
        existing.pendingCount += 1;
      }
      buckets.set(key, existing);
    }

    return Array.from(buckets.values()).sort((a, b) => b.sortKey - a.sortKey);
  }, [ledgerEntries, breakdownMode]);

  const handleExportSalesCsv = () => {
    if (ledgerEntries.length === 0) return;
    const headers = [
      'Order Ref',
      'Date',
      'Customer Name',
      'Customer Email',
      'Items',
      'Amount (NGN)',
      'Delivery Status',
      'Record Source',
    ];
    const rows = ledgerEntries.map((entry) => [
      csvCell(entry.txRef),
      csvCell(entry.paidDate ? entry.paidDate.toISOString() : entry.paidAtRaw),
      csvCell(entry.customerName),
      csvCell(entry.customerEmail),
      csvCell(entry.itemsSummary),
      csvCell(Math.round(entry.amount)),
      csvCell(entry.fulfillmentStatus),
      csvCell(entry.source === 'live' ? 'Last 31 Days (Live)' : 'Saved Ledger'),
    ]);
    const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vanfirez-sales-record-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const digitalProductsWithFiles = useMemo(() => {
    return products.filter((p) => {
      const f = productFiles[p.id];
      return Boolean(f?.deliveryUrl || f?.secondaryUrl);
    });
  }, [products, productFiles]);

  const getMatchedFiles = (tx: FlutterwaveTransaction) => {
    const specs = parseItemsSpec(tx.itemsSpec);
    const seenProductIds = new Set<string>();
    const matched: {
      productId: string;
      name: string;
      label: string;
      url: string;
      note: string;
    }[] = [];

    const pushProductFiles = (pid: string) => {
      const file = productFiles[pid];
      const prod = products.find((p) => p.id === pid);
      const name = prod?.name || pid;
      if (file?.deliveryUrl) {
        matched.push({
          productId: pid,
          name,
          label: file.fileLabel,
          url: file.deliveryUrl,
          note: file.deliveryNote,
        });
      }
      if (file?.secondaryUrl) {
        matched.push({
          productId: `${pid}-secondary`,
          name,
          label: file.secondaryLabel || 'EPUB / Bonus Edition',
          url: file.secondaryUrl,
          note: file.deliveryNote,
        });
      }
    };

    for (const s of specs) {
      if (!s?.p || seenProductIds.has(s.p)) continue;
      seenProductIds.add(s.p);
      pushProductFiles(s.p);
    }

    if (matched.length === 0 && pickedProductId) {
      pushProductFiles(pickedProductId);
    }

    return matched;
  };

  const buildDeliveryText = (tx: FlutterwaveTransaction) => {
    const items = getMatchedFiles(tx);
    const lines = [
      `Hello ${tx.customerName || 'Customer'},`,
      '',
      `Thank you for your purchase at VANFIREZ MUSEUM (Ref: ${tx.txRef}, ${formatNaira(tx.amount)}).`,
    ];
    if (items.length > 0) {
      lines.push('', 'Here are your digital product link(s):');
      for (const item of items) {
        const { downloadUrl, label } = getDirectDownloadUrl(item.url);
        lines.push(`- ${item.name}${item.label ? ` (${item.label})` : ''}`);
        if (downloadUrl && downloadUrl !== item.url) {
          lines.push(`  ${label}: ${downloadUrl}`);
          lines.push(`  Open online: ${item.url}`);
        } else {
          lines.push(`  Access / Download: ${item.url}`);
        }
        if (item.note) lines.push(`  Note: ${item.note}`);
      }
    }
    if (customNote.trim()) {
      lines.push('', customNote.trim());
    }
    lines.push('', 'Please save this message for future access.');
    return lines.join('\n');
  };

  const handleMarkDelivered = async (
    tx: FlutterwaveTransaction,
    note: string
  ): Promise<boolean> => {
    setMarkingDelivered(true);
    setFeedback(null);
    try {
      const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
      const existing = fulfillments[safeKey];
      await saveOrderFulfillment(
        {
          txRef: safeKey,
          transactionId: tx.id || existing?.transactionId || '',
          customerEmail: tx.customerEmail || existing?.customerEmail || '',
          customerName: tx.customerName || existing?.customerName || '',
          amount: tx.amount,
          fulfillmentStatus: 'delivered',
          deliveryNote: note,
          paidAt: tx.createdAt || existing?.paidAt || '',
          itemsSummary:
            tx.itemsSummary || tx.deliveryMethod || existing?.itemsSummary || '',
          deliveryZone: tx.deliveryZone || existing?.deliveryZone || '',
          promoCode: tx.promoCode || existing?.promoCode || '',
        },
        user.uid
      );
      const updated = await fetchOrderFulfillments();
      setFulfillments(updated);
      setFeedback({
        type: 'success',
        text: `Marked order ${tx.txRef} as delivered.`,
      });
      return true;
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not update delivery status.',
      });
      return false;
    } finally {
      setMarkingDelivered(false);
    }
  };

  const handleSaveTracking = async (
    tx: FlutterwaveTransaction,
    sendBuyerEmail: boolean
  ) => {
    setFeedback(null);
    if (sendBuyerEmail) setSendingShippingEmail(true);
    else setSavingTracking(true);

    try {
      const safeKey = normalizeOrderKey(tx.txRef || `FLW-${tx.id}`);
      const existing = fulfillments[safeKey];
      await saveOrderFulfillment(
        {
          txRef: safeKey,
          transactionId: tx.id || existing?.transactionId || '',
          customerEmail: tx.customerEmail || existing?.customerEmail || '',
          customerName: tx.customerName || existing?.customerName || '',
          amount: tx.amount,
          fulfillmentStatus: shippingStatus,
          deliveryNote:
            customNote.trim() ||
            existing?.deliveryNote ||
            `Status updated to ${shippingStatus}`,
          courierName: courierName.trim(),
          trackingCode: trackingCode.trim(),
          riderPhone: riderPhone.trim(),
          paidAt: tx.createdAt || existing?.paidAt || '',
          itemsSummary:
            tx.itemsSummary || tx.deliveryMethod || existing?.itemsSummary || '',
          deliveryZone: tx.deliveryZone || existing?.deliveryZone || '',
          promoCode: tx.promoCode || existing?.promoCode || '',
        },
        user.uid
      );
      const updated = await fetchOrderFulfillments();
      setFulfillments(updated);

      if (sendBuyerEmail) {
        if (shippingStatus === 'pending') {
          setFeedback({
            type: 'error',
            text: 'Status saved. Choose Packed, Shipped, or Delivered to send a tracking email to the buyer.',
          });
          return;
        }
        const idToken = await user.getIdToken();
        const res = await fetch('/api/orders/shipping-update', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            toEmail: tx.customerEmail,
            customerName: tx.customerName,
            orderRef: tx.txRef,
            status: shippingStatus,
            courierName: courierName.trim(),
            trackingCode: trackingCode.trim(),
            riderPhone: riderPhone.trim(),
            extraNote: customNote.trim(),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          sent?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !json?.sent) {
          setFeedback({
            type: 'error',
            text:
              json?.error ||
              'Tracking saved, but could not send the email notification right now.',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text: `Saved "${shippingStatus}" status and emailed update to ${tx.customerEmail}.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Saved tracking status "${shippingStatus}" for order ${tx.txRef}.`,
        });
      }
      setSelectedTx(null);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not save order tracking details.',
      });
    } finally {
      setSavingTracking(false);
      setSendingShippingEmail(false);
    }
  };

  const handleSendServerEmail = async (tx: FlutterwaveTransaction) => {
    const items = getMatchedFiles(tx);
    if (items.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Select a product with an attached digital file link first (add one in Products → Edit).',
      });
      return;
    }

    setSendingEmail(true);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payments/send-delivery', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          toEmail: tx.customerEmail,
          customerName: tx.customerName,
          orderRef: tx.txRef,
          items,
          extraNote: customNote.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        sent?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !json?.sent) {
        throw new Error(json?.error || 'Could not send email right now.');
      }

      const marked = await handleMarkDelivered(
        tx,
        `Sent via email to ${tx.customerEmail} (${items.map((i) => i.name).join(', ')})`
      );
      if (marked) {
        setFeedback({
          type: 'success',
          text: `Delivery email sent to ${tx.customerEmail} and marked as delivered!`,
        });
        setSelectedTx(null);
      } else {
        setFeedback({
          type: 'error',
          text: `Delivery email was sent to ${tx.customerEmail}, but saving the "delivered" status failed. Please tap Mark Delivered again.`,
        });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to send delivery email.',
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleCopyMessage = async (tx: FlutterwaveTransaction) => {
    const text = buildDeliveryText(tx);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTxRef(tx.txRef);
      window.setTimeout(() => setCopiedTxRef(null), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not copy to clipboard on this browser.',
      });
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-fg">
            Live Transactions &amp; Sales Records
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            Flutterwave shows the last 31 days live. Every paid order you sync
            is saved permanently for monthly, yearly, and all-time tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSalesCsv}
            disabled={ledgerEntries.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Sales CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading || syncingLedger}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading || syncingLedger ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{syncingLedger ? 'Saving...' : 'Sync Flutterwave'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 border-y border-frame py-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-fg-muted">Last 31 Days (Live)</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
            {formatNaira(summary.last31Revenue)}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {summary.last31PaidCount} paid ·{' '}
            <span
              className={
                summary.pendingDelivery > 0
                  ? 'font-semibold text-accent-blue'
                  : ''
              }
            >
              {summary.pendingDelivery} pending delivery
            </span>
          </p>
        </div>
        <div>
          <p className="text-xs text-fg-muted">
            This Month ({summary.currentMonthLabel})
          </p>
          <p className="mt-1 font-serif text-3xl font-semibold text-fg tabular-nums">
            {formatNaira(summary.monthRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {summary.monthPaidCount} paid order
            {summary.monthPaidCount === 1 ? '' : 's'}
          </p>
        </div>
        <div>
          <p className="text-xs text-fg-muted">
            This Year ({summary.currentYearLabel})
          </p>
          <p className="mt-1 font-serif text-3xl font-semibold text-fg tabular-nums">
            {formatNaira(summary.yearRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {summary.yearPaidCount} paid order
            {summary.yearPaidCount === 1 ? '' : 's'}
          </p>
        </div>
        <div>
          <p className="text-xs text-fg-muted">All-Time Recorded</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
            {formatNaira(summary.allTimeRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
            {summary.allTimePaidCount} saved paid order
            {summary.allTimePaidCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {ledgerSavedNote && (
        <p className="text-xs text-accent-gold">{ledgerSavedNote}</p>
      )}

      <div className="rounded-lg border border-frame bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frame px-4 py-3">
          <div>
            <h3 className="font-serif text-lg font-semibold text-fg">
              Sales Breakdown
            </h3>
            <p className="text-[11px] text-fg-muted">
              Permanent summary built from your synced paid orders.
            </p>
          </div>
          <div className="inline-flex rounded-md border border-frame bg-canvas p-0.5">
            <button
              type="button"
              onClick={() => setBreakdownMode('monthly')}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                breakdownMode === 'monthly'
                  ? 'bg-panel-alt text-accent-gold'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBreakdownMode('yearly')}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                breakdownMode === 'yearly'
                  ? 'bg-panel-alt text-accent-gold'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              Yearly
            </button>
          </div>
        </div>

        {breakdownRows.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-fg-muted">
            No paid orders recorded yet. Paid transactions will appear here
            automatically once synced.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left text-xs">
              <thead className="border-b border-frame bg-panel-alt text-[11px] uppercase tracking-wider text-fg-muted">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">
                    {breakdownMode === 'monthly' ? 'Month' : 'Year'}
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Paid Orders</th>
                  <th className="px-4 py-2.5 font-semibold">Revenue</th>
                  <th className="px-4 py-2.5 font-semibold">Delivered</th>
                  <th className="px-4 py-2.5 font-semibold">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-frame">
                {breakdownRows.map((row) => (
                  <tr key={row.key} className="hover:bg-panel-alt/40">
                    <td className="px-4 py-2.5 font-medium text-fg">
                      {row.label}
                    </td>
                    <td className="px-4 py-2.5 text-fg tabular-nums">
                      {row.orderCount}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-accent-gold tabular-nums">
                      {formatNaira(row.revenue)}
                    </td>
                    <td className="px-4 py-2.5 text-fg-muted tabular-nums">
                      {row.deliveredCount}
                    </td>
                    <td className="px-4 py-2.5 text-fg-muted tabular-nums">
                      {row.pendingCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-frame px-4 py-2.5 text-[11px] leading-relaxed text-fg-muted">
          Because Flutterwave only allows fetching the last 31 days at a time,
          opening this page saves every new paid order permanently. Any older
          payment made before it was synced can still be viewed in your
          Flutterwave dashboard.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-4 rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-accent-gold/60 bg-accent-gold/10 text-fg'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline underline-offset-2 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {!emailConfigured && (
        <div className="rounded-md border border-frame bg-panel px-4 py-3 text-xs leading-relaxed text-fg-muted">
          <strong className="text-fg">Email delivery tip:</strong> You can send
          any buyer their file right now using{' '}
          <strong className="text-fg">Open Email App</strong> or{' '}
          <strong className="text-fg">Copy Message</strong>. To send branded
          emails directly from the server with one click, add a free{' '}
          <code className="font-mono text-accent-gold">RESEND_API_KEY</code> in
          Settings → Secrets.
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2">
        <h3 className="font-serif text-lg font-semibold text-fg">
          Last 31 Days — Live Transactions &amp; Delivery
        </h3>
        <span className="text-[11px] text-fg-muted tabular-nums">
          {summary.totalLiveCount} transaction
          {summary.totalLiveCount === 1 ? '' : 's'} shown
        </span>
      </div>

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
          Loading last 31 days of transactions from Flutterwave...
        </div>
      ) : transactions.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
          <p className="font-serif text-xl font-semibold text-fg">
            No transactions in the last 31 days
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            Completed and attempted Flutterwave orders from the last 31 days
            will show up here automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-frame bg-panel">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="border-b border-frame bg-panel-alt text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Order / Date</th>
                <th className="px-4 py-3 font-semibold">Buyer</th>
                <th className="px-4 py-3 font-semibold">Items</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 text-right font-semibold">Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frame">
              {transactions.map((tx) => {
                const record = fulfillments[normalizeOrderKey(tx.txRef || `FLW-${tx.id}`)];
                const isPaid = tx.status === 'successful';
                const isDelivered = record?.fulfillmentStatus === 'delivered';
                return (
                  <tr key={tx.id || tx.txRef} className="hover:bg-panel-alt/50">
                    <td className="px-4 py-3.5">
                      <p className="font-mono text-xs text-accent-gold">
                        {tx.txRef || `#${tx.id}`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-fg-muted">
                        {formatTxDate(tx.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-xs font-semibold text-fg">
                        {tx.customerName}
                      </p>
                      <p className="text-[11px] text-fg-muted">
                        {tx.customerEmail}
                      </p>
                      {tx.customerPhone && (
                        <p className="text-[11px] text-fg-muted">
                          {tx.customerPhone}
                        </p>
                      )}
                    </td>
                    <td className="max-w-[220px] px-4 py-3.5 text-xs text-fg-muted">
                      <p className="line-clamp-2">
                        {tx.itemsSummary || tx.deliveryMethod}
                      </p>
                      {tx.address && (
                        <p className="mt-1 line-clamp-1 text-[11px]">
                          Ship: {tx.address}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold text-fg tabular-nums">
                      {tx.currency === 'NGN'
                        ? formatNaira(tx.amount)
                        : `${tx.currency} ${tx.amount}`}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          isPaid
                            ? 'border-accent-gold/60 bg-accent-gold/10 text-accent-gold'
                            : 'border-frame bg-panel-alt text-fg-muted'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {isPaid ? (
                        <div className="inline-flex items-center gap-2">
                          {record?.fulfillmentStatus === 'delivered' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-gold">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Delivered
                            </span>
                          ) : record?.fulfillmentStatus === 'shipped' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-blue">
                              <Truck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Shipped
                            </span>
                          ) : record?.fulfillmentStatus === 'packed' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400">
                              <Package
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Packed
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTx(tx);
                              setCustomNote(record?.deliveryNote ?? '');
                              setShippingStatus(
                                record?.fulfillmentStatus ?? 'pending'
                              );
                              setCourierName(record?.courierName ?? '');
                              setTrackingCode(record?.trackingCode ?? '');
                              setRiderPhone(record?.riderPhone ?? '');
                              setPickedProductId(
                                digitalProductsWithFiles[0]?.id ?? ''
                              );
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover whitespace-nowrap cursor-pointer"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            <span>{isDelivered ? 'Manage' : 'Deliver'}</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-fg-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedTx && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="animate-pop-in w-full max-w-lg rounded-lg border border-frame bg-canvas p-6 text-fg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-frame pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-accent-gold">
                  Deliver Order · {selectedTx.txRef}
                </p>
                <h3 className="mt-1 font-serif text-2xl font-semibold text-fg">
                  {selectedTx.customerName}
                </h3>
                <p className="text-xs text-fg-muted">
                  {selectedTx.customerEmail} · {formatNaira(selectedTx.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="rounded-md border border-frame bg-panel px-2.5 py-1 text-xs text-fg hover:border-accent-gold cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {getMatchedFiles(selectedTx).length > 0 ? (
                <div className="rounded-md border border-accent-gold/50 bg-panel p-3.5 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-accent-gold">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    Attached Digital File(s) Ready to Send
                  </p>
                  <ul className="mt-2 space-y-1.5 text-fg-muted">
                    {getMatchedFiles(selectedTx).map((f, idx) => (
                      <li key={`${f.productId}-${idx}`} className="truncate">
                        <strong className="text-fg">{f.name}</strong>
                        {f.label ? ` (${f.label})` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-md border border-frame bg-panel p-3.5 text-xs">
                  <label
                    htmlFor="delivery-product-pick"
                    className="block font-semibold text-fg"
                  >
                    Choose Digital File to Send
                  </label>
                  {digitalProductsWithFiles.length > 0 ? (
                    <select
                      id="delivery-product-pick"
                      value={pickedProductId}
                      onChange={(e) => setPickedProductId(e.target.value)}
                      className="mt-2 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg focus:border-accent-gold focus:outline-none"
                    >
                      {digitalProductsWithFiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({productFiles[p.id]?.fileLabel || 'Attached file'})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-1 text-fg-muted">
                      No digital file links attached yet. Go to the{' '}
                      <strong className="text-fg">Products</strong> tab →{' '}
                      <strong className="text-fg">Edit</strong> a digital product
                      and paste its PDF / Google Drive link first.
                    </p>
                  )}
                </div>
              )}

              {/* Physical Order Tracking Status */}
              <div className="rounded-md border border-frame bg-panel p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fg">
                  <Truck className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                  <span>Order Tracking &amp; Shipping Update</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="tracking-status"
                      className="block text-[11px] font-semibold text-fg"
                    >
                      Status
                    </label>
                    <select
                      id="tracking-status"
                      value={shippingStatus}
                      onChange={(e) =>
                        setShippingStatus(e.target.value as FulfillmentStatus)
                      }
                      className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs text-fg focus:border-accent-gold focus:outline-none"
                    >
                      <option value="pending">Pending</option>
                      <option value="packed">Packed</option>
                      <option value="shipped">Shipped</option>
                      <option value="delivered">Delivered</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="tracking-courier"
                      className="block text-[11px] font-semibold text-fg"
                    >
                      Courier / Dispatch Service
                    </label>
                    <input
                      id="tracking-courier"
                      type="text"
                      maxLength={80}
                      value={courierName}
                      onChange={(e) => setCourierName(e.target.value)}
                      placeholder="e.g. GIG Logistics / DHL"
                      className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tracking-code"
                      className="block text-[11px] font-semibold text-fg"
                    >
                      Tracking Code (Optional)
                    </label>
                    <input
                      id="tracking-code"
                      type="text"
                      maxLength={100}
                      value={trackingCode}
                      onChange={(e) => setTrackingCode(e.target.value)}
                      placeholder="e.g. GIG-492018"
                      className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-2.5 py-1.5 font-mono text-xs text-fg placeholder:font-sans placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tracking-rider-phone"
                      className="block text-[11px] font-semibold text-fg"
                    >
                      Rider Phone (Optional)
                    </label>
                    <input
                      id="tracking-rider-phone"
                      type="tel"
                      maxLength={32}
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      placeholder="e.g. 0803 000 0000"
                      className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={savingTracking || sendingShippingEmail}
                    onClick={() => void handleSaveTracking(selectedTx, false)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-frame bg-panel-alt px-3 py-1.5 text-xs font-semibold text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
                  >
                    <span>{savingTracking ? 'Saving...' : 'Save Status'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      savingTracking ||
                      sendingShippingEmail ||
                      !emailConfigured ||
                      shippingStatus === 'pending'
                    }
                    onClick={() => void handleSaveTracking(selectedTx, true)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-accent-gold/70 bg-accent-gold/10 px-3 py-1.5 text-xs font-semibold text-accent-gold hover:bg-accent-gold/20 disabled:opacity-50 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {sendingShippingEmail
                        ? 'Emailing...'
                        : 'Save & Email Buyer Update'}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="delivery-extra-note"
                  className="block text-xs font-semibold text-fg"
                >
                  Personal Note to Buyer (Optional)
                </label>
                <textarea
                  id="delivery-extra-note"
                  rows={2}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Thanks for your purchase! Let me know if you need help opening the file."
                  className="mt-1.5 w-full rounded-md border border-frame bg-panel px-3 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                {emailConfigured && (
                  <button
                    type="button"
                    disabled={sendingEmail}
                    onClick={() => void handleSendServerEmail(selectedTx)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-cta px-4 py-2.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {sendingEmail
                        ? 'Sending Email...'
                        : `Send Directly to ${selectedTx.customerEmail}`}
                    </span>
                  </button>
                )}

                <a
                  href={`mailto:${encodeURIComponent(
                    selectedTx.customerEmail
                  )}?subject=${encodeURIComponent(
                    `Your VANFIREZ MUSEUM Order (${selectedTx.txRef})`
                  )}&body=${encodeURIComponent(buildDeliveryText(selectedTx))}`}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-accent-gold/70 bg-panel px-4 py-2.5 text-xs font-semibold text-fg hover:border-accent-gold hover:text-accent-gold"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Email App with File Link Ready</span>
                </a>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(selectedTx)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-frame bg-panel-alt px-3 py-2 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {copiedTxRef === selectedTx.txRef
                        ? 'Copied!'
                        : 'Copy Message'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={markingDelivered}
                    onClick={() =>
                      void handleMarkDelivered(
                        selectedTx,
                        `Manually delivered to ${selectedTx.customerEmail}`
                      ).then((ok) => {
                        if (ok) setSelectedTx(null);
                      })
                    }
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-frame bg-panel px-3 py-2 text-xs font-semibold text-accent-gold hover:border-accent-gold disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark Delivered</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

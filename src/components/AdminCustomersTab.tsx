import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Copy,
  Download,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import type { FlutterwaveTransaction } from '../types/store';

interface AdminCustomersTabProps {
  user: User;
}

interface CustomerRow {
  emailKey: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  orderCount: number;
  totalSpent: number;
  lastOrderDate: string;
  lastOrderMs: number;
  itemsBought: string[];
}

function formatDate(raw: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-NG', { dateStyle: 'medium' });
}

function csvSafeCell(value: string): string {
  const str = String(value ?? '').replace(/"/g, '""');
  const needsPrefix = /^[=+\-@\t\r]/.test(str);
  return `"${needsPrefix ? `'${str}` : str}"`;
}

export function AdminCustomersTab({ user }: AdminCustomersTabProps) {
  const [transactions, setTransactions] = useState<FlutterwaveTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAllAttempts, setShowAllAttempts] = useState(false);

  const [subject, setSubject] = useState('Message from VANFIREZ MUSEUM');
  const [messageBody, setMessageBody] = useState(
    'Hello {name},\n\nThank you for supporting VANFIREZ MUSEUM. '
  );

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payments/transactions', {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      });
      const json = (await res.json().catch(() => null)) as {
        transactions?: FlutterwaveTransaction[];
        error?: string;
      } | null;
      if (!res.ok || !json) {
        throw new Error(json?.error || 'Could not load customer records.');
      }
      setTransactions(Array.isArray(json.transactions) ? json.transactions : []);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load customers right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const customers = useMemo<CustomerRow[]>(() => {
    const map = new Map<string, CustomerRow>();
    const filtered = showAllAttempts
      ? transactions
      : transactions.filter((tx) => tx.status === 'successful');

    for (const tx of filtered) {
      const rawEmail = tx.customerEmail.trim();
      if (!rawEmail) continue;
      const key = rawEmail.toLowerCase();
      const ts = new Date(tx.createdAt).getTime();
      const validMs = Number.isNaN(ts) ? 0 : ts;
      const isPaid = tx.status === 'successful' && tx.currency === 'NGN';
      const cleanAddress = tx.address.trim();

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          emailKey: key,
          name: tx.customerName || 'Customer',
          email: rawEmail,
          phone: tx.customerPhone || '',
          location: cleanAddress,
          orderCount: isPaid ? 1 : 0,
          totalSpent: isPaid ? tx.amount : 0,
          lastOrderDate: tx.createdAt,
          lastOrderMs: validMs,
          itemsBought: tx.itemsSummary ? [tx.itemsSummary] : [],
        });
      } else {
        if (isPaid) {
          existing.orderCount += 1;
          existing.totalSpent += tx.amount;
        }
        if (validMs >= existing.lastOrderMs) {
          existing.lastOrderMs = validMs;
          existing.lastOrderDate = tx.createdAt;
          if (tx.customerName) existing.name = tx.customerName;
          if (tx.customerPhone) existing.phone = tx.customerPhone;
        }
        if (cleanAddress && !existing.location) {
          existing.location = cleanAddress;
        }
        if (tx.itemsSummary && !existing.itemsBought.includes(tx.itemsSummary)) {
          existing.itemsBought.push(tx.itemsSummary);
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastOrderMs - a.lastOrderMs);
  }, [transactions, showAllAttempts]);

  const visibleCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  const buildPersonalizedMailto = (customer: CustomerRow): string => {
    const body = messageBody.replace(/\{name\}/gi, customer.name || 'there');
    return `mailto:${encodeURIComponent(customer.email)}?subject=${encodeURIComponent(
      subject.trim() || 'Message from VANFIREZ MUSEUM'
    )}&body=${encodeURIComponent(body)}`;
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setError('Could not copy to clipboard on this browser.');
    }
  };

  const handleCopyAllEmails = async () => {
    const list = visibleCustomers.map((c) => c.email).join(', ');
    if (!list) return;
    await handleCopy(list, 'all-emails');
  };

  const handleExportCsv = () => {
    const header = ['Name', 'Email', 'Phone', 'Location', 'Paid Orders', 'Total Spent (NGN)', 'Last Order Date'];
    const rows = visibleCustomers.map((c) => [
      csvSafeCell(c.name),
      csvSafeCell(c.email),
      csvSafeCell(c.phone),
      csvSafeCell(c.location || 'Digital buyer'),
      String(c.orderCount),
      String(c.totalSpent),
      csvSafeCell(formatDate(c.lastOrderDate)),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vanfirez-museum-customers.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-fg">
            Customers Directory
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            Every customer from your Flutterwave orders, ready to message from{' '}
            <strong className="text-fg">vanfirez091@gmail.com</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={visibleCustomers.length === 0}
            onClick={() => void handleCopyAllEmails()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-accent-gold/70 bg-panel px-3.5 py-2 text-xs font-semibold text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
            <span>
              {copiedId === 'all-emails'
                ? 'Copied for BCC!'
                : 'Copy All Emails (BCC)'}
            </span>
          </button>
          <button
            type="button"
            disabled={visibleCustomers.length === 0}
            onClick={handleExportCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadCustomers()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Reusable message composer for one-tap Gmail sending */}
      <div className="rounded-lg border border-accent-gold/40 bg-panel p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-gold">
            Quick Message Draft (sent manually from vanfirez091@gmail.com)
          </p>
          <span className="text-[11px] text-fg-muted">
            Tip: Use <code className="font-mono text-fg">{'{name}'}</code> to insert each customer&apos;s name automatically.
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="customer-msg-subject"
              className="block text-[11px] font-semibold uppercase tracking-wider text-fg-muted"
            >
              Subject
            </label>
            <input
              id="customer-msg-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="customer-msg-body"
              className="block text-[11px] font-semibold uppercase tracking-wider text-fg-muted"
            >
              Message
            </label>
            <textarea
              id="customer-msg-body"
              rows={2}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="mt-1 w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>
        </div>
        <p className="text-[11px] text-fg-muted">
          To message everyone at once from Gmail: tap{' '}
          <strong className="text-fg">Copy All Emails (BCC)</strong>, open Gmail
          signed into <strong className="text-fg">vanfirez091@gmail.com</strong>,
          paste into the <strong className="text-fg">Bcc</strong> field (so
          customers can&apos;t see each other&apos;s emails), and hit Send.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, phone, or location..."
            className="min-h-[40px] w-full rounded-md border border-frame bg-panel pl-9 pr-3 text-xs text-fg placeholder:text-fg-muted/70 focus:border-accent-gold focus:outline-none"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
          <input
            type="checkbox"
            checked={showAllAttempts}
            onChange={(e) => setShowAllAttempts(e.target.checked)}
            className="h-4 w-4 rounded border-frame accent-accent-gold"
          />
          <span>Include unpaid / attempted checkouts</span>
        </label>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
          Loading customers from Flutterwave...
        </div>
      ) : visibleCustomers.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
          <Users className="mx-auto h-7 w-7 text-accent-gold/70" aria-hidden="true" />
          <p className="mt-2 font-serif text-xl font-semibold text-fg">
            No customers found
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            Completed Flutterwave buyers will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-frame bg-panel">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="border-b border-frame bg-panel-alt text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Email &amp; Phone</th>
                <th className="px-4 py-3 font-semibold">Location / Address</th>
                <th className="px-4 py-3 font-semibold">Orders / Spent</th>
                <th className="px-4 py-3 text-right font-semibold">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frame">
              {visibleCustomers.map((c) => (
                <tr key={c.emailKey} className="hover:bg-panel-alt/50">
                  <td className="px-4 py-3.5">
                    <p className="text-xs font-semibold text-fg">{c.name}</p>
                    <p className="mt-0.5 text-[11px] text-fg-muted">
                      Last order: {formatDate(c.lastOrderDate)}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-xs text-fg">{c.email}</p>
                    {c.phone && (
                      <p className="mt-0.5 text-[11px] text-fg-muted">{c.phone}</p>
                    )}
                  </td>
                  <td className="max-w-[230px] px-4 py-3.5 text-xs text-fg-muted">
                    {c.location ? (
                      <span className="inline-flex items-start gap-1.5">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-gold"
                          aria-hidden="true"
                        />
                        <span className="line-clamp-2 text-fg">{c.location}</span>
                      </span>
                    ) : (
                      <span>Digital order (no address)</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs tabular-nums">
                    <p className="font-semibold text-accent-gold">
                      {formatNaira(c.totalSpent)}
                    </p>
                    <p className="text-[11px] text-fg-muted">
                      {c.orderCount} paid order{c.orderCount === 1 ? '' : 's'}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(c.email, c.emailKey)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-frame bg-panel-alt px-2.5 py-1.5 text-[11px] font-medium text-fg hover:border-accent-gold cursor-pointer"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>{copiedId === c.emailKey ? 'Copied' : 'Copy'}</span>
                      </button>
                      <a
                        href={buildPersonalizedMailto(c)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover whitespace-nowrap"
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Email</span>
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

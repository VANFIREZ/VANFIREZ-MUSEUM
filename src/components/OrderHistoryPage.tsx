import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  History,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import { DEFAULT_STORE_POLICIES } from '../lib/defaultPolicies';
import { getDirectDownloadUrl } from '../lib/downloadLink';
import { auth, googleProvider } from '../lib/firebase';
import type {
  CustomerOrderHistoryItem,
  Product,
  StorePolicies,
} from '../types/store';
import { TermsModal } from './TermsModal';

export const EMAIL_SIGNIN_STORAGE_KEY_ORDERS = 'vanfirez_email_signin_v1';
export const EMAIL_SIGNIN_TARGET_KEY = 'vanfirez_email_signin_target_v1';

interface OrderHistoryPageProps {
  user: User | null;
  authReady: boolean;
  products?: Product[];
  policies?: StorePolicies;
  onBackToStorefront: () => void;
  onReviewProduct?: (productId: string) => void;
  pendingEmailLink?: boolean;
  initialEmailLinkError?: string | null;
  onEmailLinkResolved?: () => void;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

function formatOrderDate(raw: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function downloadHistoryReceipt(order: CustomerOrderHistoryItem) {
  const safeRef = order.txRef.replace(/[^a-zA-Z0-9_-]/g, '');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>VANFIREZ MUSEUM Receipt — ${escapeHtml(order.txRef)}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f4f7fb;color:#0b1c36;margin:0;padding:32px;}
    .sheet{max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;}
    .band{background:#0b1c36;color:#f4f7fb;padding:22px 36px;border-bottom:3px solid #d4af5a;}
    .body{padding:32px 36px;}
    .kicker{font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;margin:0;}
    .brand{font-family:Georgia,serif;font-size:20px;font-weight:700;margin:2px 0 0;}
    h1{font-family:Georgia,serif;font-size:28px;margin:0 0 6px;}
    .meta{color:#475569;font-size:13px;margin:0 0 24px;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;border-top:1px solid #ced8e8;border-bottom:1px solid #ced8e8;padding:18px 0;margin-bottom:22px;font-size:13px;}
    .total{display:flex;justify-content:space-between;font-size:18px;font-weight:700;padding-top:14px;border-top:2px solid #0b1c36;margin-top:12px;}
    @media print{body{background:#fff;padding:0;}.sheet{border:none;}}
  </style>
</head>
<body>
  <div class="sheet">
    <div class="band">
      <p class="kicker">A Sub-Division of VANFIREZ GROUP</p>
      <p class="brand">VANFIREZ MUSEUM</p>
    </div>
    <div class="body">
      <h1>Purchase Receipt</h1>
      <p class="meta">Reference: <strong>${escapeHtml(order.txRef)}</strong> &middot; ${escapeHtml(formatOrderDate(order.createdAt))} &middot; Paid via Flutterwave</p>
      <div class="grid">
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#2c67bf;margin-bottom:6px;">Customer</div>
          <div><strong>${escapeHtml(order.customerName)}</strong></div>
          <div>${escapeHtml(order.customerEmail)}</div>
          ${order.customerPhone ? `<div>${escapeHtml(order.customerPhone)}</div>` : ''}
        </div>
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#2c67bf;margin-bottom:6px;">Fulfillment</div>
          <div><strong>${escapeHtml(order.deliveryMethod)}</strong></div>
          ${order.address ? `<div>${escapeHtml(order.address)}</div>` : ''}
          ${order.flwRef ? `<div>Flutterwave Ref: ${escapeHtml(order.flwRef)}</div>` : ''}
        </div>
      </div>
      <p style="font-size:14px;margin:0 0 8px;"><strong>Items:</strong> ${escapeHtml(order.itemsSummary || 'VANFIREZ MUSEUM Order')}</p>
      <div class="total">
        <span>Total Paid (NGN)</span>
        <span>${escapeHtml(formatNaira(order.amount))}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `VANFIREZ-RECEIPT-${safeRef || 'ORDER'}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function OrderHistoryPage({
  user,
  authReady,
  products = [],
  policies = DEFAULT_STORE_POLICIES,
  onBackToStorefront,
  onReviewProduct,
  pendingEmailLink = false,
  initialEmailLinkError = null,
  onEmailLinkResolved,
}: OrderHistoryPageProps) {
  const [orders, setOrders] = useState<CustomerOrderHistoryItem[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialEmailLinkError);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [resendingRef, setResendingRef] = useState<string | null>(null);

  const [emailInput, setEmailInput] = useState('');
  const [sendingLink, setSendingLink] = useState(false);
  const [completingLink, setCompletingLink] = useState(false);
  const [emailLinkSentTo, setEmailLinkSentTo] = useState<string | null>(null);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const formatAuthError = useCallback((err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/popup-closed-by-user') return 'Sign-in window was closed before completing.';
    if (code === 'auth/popup-blocked') return 'Pop-up was blocked. Use the one-tap email link above instead.';
    if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
    if (code === 'auth/too-many-requests') return 'Too many requests. Please wait a minute and try again.';
    if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
      return 'This sign-in link has expired or was already used. Request a fresh link below.';
    }
    return 'Unable to complete sign-in right now. Please try again.';
  }, []);

  useEffect(() => {
    if (initialEmailLinkError) setError(initialEmailLinkError);
  }, [initialEmailLinkError]);

  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      setError(formatAuthError(err));
    });
  }, [formatAuthError]);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/orders/my-history', {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        orders?: CustomerOrderHistoryItem[];
        emailDeliveryConfigured?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !data) {
        throw new Error(data?.error || 'Could not load your purchase history.');
      }
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setEmailConfigured(Boolean(data.emailDeliveryConfigured));
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to load your purchases right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      void loadHistory();
    }
  }, [authReady, user, loadHistory]);

  const summary = useMemo(() => {
    const totalSpent = orders.reduce((sum, o) => sum + o.amount, 0);
    const digitalCount = orders.reduce((sum, o) => sum + o.digitalFiles.length, 0);
    return {
      orderCount: orders.length,
      totalSpent,
      digitalCount,
    };
  }, [orders]);

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter the email address you used when buying.');
      return;
    }
    setError(null);
    setEmailLinkSentTo(null);
    setSendingLink(true);
    try {
      const continueUrl = `${window.location.origin}${window.location.pathname}?view=orders#orders`;
      await sendSignInLinkToEmail(auth, trimmed, {
        url: continueUrl,
        handleCodeInApp: true,
      });
      try {
        window.localStorage.setItem(EMAIL_SIGNIN_STORAGE_KEY_ORDERS, trimmed);
        window.localStorage.setItem(EMAIL_SIGNIN_TARGET_KEY, 'orders');
      } catch {
        // Ignore storage error
      }
      setEmailLinkSentTo(trimmed);
    } catch (err: unknown) {
      setError(formatAuthError(err));
    } finally {
      setSendingLink(false);
    }
  };

  const handleCompleteLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter the exact email address you requested the link for.');
      return;
    }
    setError(null);
    setCompletingLink(true);
    try {
      await signInWithEmailLink(auth, trimmed, window.location.href);
      try {
        window.localStorage.removeItem(EMAIL_SIGNIN_STORAGE_KEY_ORDERS);
        window.localStorage.removeItem(EMAIL_SIGNIN_TARGET_KEY);
      } catch {
        // Ignore storage error
      }
      onEmailLinkResolved?.();
    } catch (err: unknown) {
      setError(formatAuthError(err));
    } finally {
      setCompletingLink(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!termsAccepted) {
      setError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setError(null);
    setSigningInGoogle(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      setError(formatAuthError(err));
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleGoogleRedirect = async () => {
    if (!termsAccepted) {
      setError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setError(null);
    setSigningInGoogle(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      setError(formatAuthError(err));
      setSigningInGoogle(false);
    }
  };

  const handleResendEmail = async (txRef: string) => {
    if (!user) return;
    setResendingRef(txRef);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/orders/resend-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ txRef }),
      });
      const json = (await res.json().catch(() => null)) as {
        sent?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !json?.sent) {
        throw new Error(json?.error || 'Could not send email copy right now.');
      }
      setFeedback({
        type: 'success',
        text: `Sent a fresh copy of order ${txRef} to ${user.email}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send email right now.',
      });
    } finally {
      setResendingRef(null);
    }
  };

  if (!authReady) {
    return (
      <section className="mx-auto max-w-[960px] px-6 py-24 text-center">
        <p className="text-sm text-fg-muted">Loading your purchase history...</p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="mx-auto max-w-[540px] px-6 py-16 lg:py-24">
        <div className="rounded-lg border border-frame bg-panel p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-accent-gold">
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Customer Portal</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-fg">
            My Purchases
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            Verify the email address you used at checkout to view all your past
            orders, download receipts, and open any digital books or files you
            have purchased. No password required.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {emailLinkSentTo && (
            <div
              role="status"
              className="mt-5 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-4 py-3 text-xs leading-relaxed text-fg"
            >
              We sent a one-tap access link to{' '}
              <strong>{emailLinkSentTo}</strong>. Open your email (check Spam /
              Promotions too) and tap the link to view your order history.
            </div>
          )}

          <form
            onSubmit={pendingEmailLink ? handleCompleteLink : handleSendLink}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="history-email"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                {pendingEmailLink
                  ? 'Confirm Your Email to Finish'
                  : 'Checkout Email Address'}
              </label>
              <input
                id="history-email"
                type="email"
                required
                autoComplete="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
            </div>

            <label
              htmlFor="orders-login-terms"
              className="flex items-start gap-2.5 rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-fg-muted cursor-pointer"
            >
              <input
                id="orders-login-terms"
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked);
                  if (e.target.checked) setError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#d4af5a] cursor-pointer"
              />
              <span>
                I have read and agree to the{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowTermsModal(true);
                  }}
                  className="font-semibold text-accent-gold underline underline-offset-2 hover:text-fg cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>{' '}
                of VANFIREZ MUSEUM.
              </span>
            </label>

            <button
              type="submit"
              disabled={sendingLink || completingLink || !termsAccepted}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>
                {pendingEmailLink
                  ? completingLink
                    ? 'Verifying...'
                    : 'Open My Purchases'
                  : sendingLink
                    ? 'Sending Link...'
                    : 'Email Me a One-Tap Access Link'}
              </span>
            </button>
          </form>

          {!pendingEmailLink && (
            <div className="mt-6 border-t border-frame pt-5">
              <button
                type="button"
                disabled={signingInGoogle || !termsAccepted}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {signingInGoogle ? 'Opening Google...' : 'Continue with Google'}
                </span>
              </button>
              <button
                type="button"
                disabled={signingInGoogle || !termsAccepted}
                onClick={() => void handleGoogleRedirect()}
                className="mt-2.5 w-full text-center text-[11px] font-medium text-fg-muted underline underline-offset-4 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                Pop-up blocked? Sign in with Google redirect
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onBackToStorefront}
            className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-accent-gold cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Storefront</span>
          </button>
        </div>

        <TermsModal
          isOpen={showTermsModal}
          policies={policies}
          onClose={() => setShowTermsModal(false)}
          onAccept={() => {
            setTermsAccepted(true);
            setError(null);
          }}
        />
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1040px] px-6 py-12 lg:py-16">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-6">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-accent-gold">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verified Purchase History</span>
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold text-fg sm:text-4xl">
            My Purchases
          </h1>
          <p className="mt-1 text-xs text-fg-muted">
            Showing verified paid orders for <strong className="text-fg">{user.email}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToStorefront}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Storefront</span>
          </button>
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel-alt px-3.5 py-2 text-xs font-medium text-fg-muted hover:border-red-400 hover:text-fg cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 border-b border-frame pb-6 sm:grid-cols-3">
        <div>
          <p className="text-xs text-fg-muted">Completed Orders</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-fg tabular-nums">
            {summary.orderCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-fg-muted">Total Spent</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
            {formatNaira(summary.totalSpent)}
          </p>
        </div>
        <div>
          <p className="text-xs text-fg-muted">Digital Items Available</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-accent-blue tabular-nums">
            {summary.digitalCount}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-6 flex items-center justify-between gap-4 rounded-md border px-4 py-3 text-xs ${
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
          className="mt-6 flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-8 rounded-lg border border-frame bg-panel px-6 py-14 text-center text-sm text-fg-muted">
          Fetching your verified orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-lg border border-frame bg-panel px-6 py-14 text-center">
          <ShoppingBag
            className="mx-auto h-8 w-8 text-accent-gold/70"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-serif text-2xl font-semibold text-fg">
            No completed purchases found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">
            We couldn&apos;t find any paid orders for{' '}
            <strong className="text-fg">{user.email}</strong>. If you bought
            using a different email address, sign out and verify that email
            instead.
          </p>
          <button
            type="button"
            onClick={onBackToStorefront}
            className="mt-6 inline-flex min-h-[42px] items-center rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
          >
            Browse the Collection
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {orders.map((order) => (
            <article
              key={order.id || order.txRef}
              className="rounded-lg border border-frame bg-panel p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-accent-gold">
                      {order.txRef}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-accent-gold/50 bg-accent-gold/10 px-2 py-0.5 text-[11px] font-semibold text-accent-gold">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Paid
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-fg-muted">
                    {formatOrderDate(order.createdAt)} · {order.deliveryMethod}
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-serif text-2xl font-semibold text-fg tabular-nums">
                    {formatNaira(order.amount)}
                  </p>
                  <button
                    type="button"
                    onClick={() => downloadHistoryReceipt(order)}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent-blue hover:text-fg cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Receipt</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-2 text-sm">
                <p className="font-medium text-fg">
                  {order.itemsSummary || 'VANFIREZ MUSEUM Order'}
                </p>
                {order.address && (
                  <p className="text-xs text-fg-muted">
                    <span className="font-semibold text-fg">Delivery address:</span>{' '}
                    {order.address}
                  </p>
                )}
                {onReviewProduct &&
                  Array.isArray(order.productIds) &&
                  order.productIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {order.productIds.map((pid) => {
                        const matched = products.find((p) => p.id === pid);
                        if (!matched) return null;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => onReviewProduct(pid)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-3 py-1 text-[11px] font-semibold text-accent-gold hover:bg-accent-gold/20 cursor-pointer"
                          >
                            <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                            <span>Review: {matched.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
              </div>

              {order.digitalFiles.length > 0 ? (
                <div className="mt-5 rounded-md border border-accent-gold/50 bg-panel-alt p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent-gold">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    Your Digital Library
                  </p>
                  <div className="mt-3 space-y-3">
                    {order.digitalFiles.map((file, fileIdx) => {
                      const primary = getDirectDownloadUrl(file.deliveryUrl);
                      const secondary = file.secondaryUrl
                        ? getDirectDownloadUrl(file.secondaryUrl)
                        : null;
                      return (
                        <div
                          key={`${file.productId}-${fileIdx}`}
                          className="space-y-3 rounded-md border border-frame bg-canvas px-4 py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-fg">
                                {file.name}
                              </p>
                              {file.fileLabel && (
                                <p className="text-xs text-fg-muted">
                                  {file.fileLabel}
                                </p>
                              )}
                              {file.deliveryNote && (
                                <p className="mt-1 text-xs text-fg-muted">
                                  {file.deliveryNote}
                                </p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {primary.downloadUrl && (
                                <a
                                  href={primary.downloadUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-cta px-4 py-2 text-xs font-semibold text-cta-ink hover:bg-cta-hover whitespace-nowrap"
                                >
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{primary.label}</span>
                                </a>
                              )}
                              <a
                                href={file.deliveryUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-semibold text-fg hover:border-accent-gold hover:text-accent-gold whitespace-nowrap"
                              >
                                <span>Open</span>
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          </div>

                          {file.secondaryUrl && secondary && (
                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frame pt-3">
                              <p className="min-w-0 text-xs font-medium text-fg-muted">
                                {file.secondaryLabel || 'EPUB / Bonus Edition'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {secondary.downloadUrl && (
                                  <a
                                    href={secondary.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-cta px-4 py-2 text-xs font-semibold text-cta-ink hover:bg-cta-hover whitespace-nowrap"
                                  >
                                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{secondary.label}</span>
                                  </a>
                                )}
                                <a
                                  href={file.secondaryUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-semibold text-fg hover:border-accent-gold hover:text-accent-gold whitespace-nowrap"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {emailConfigured && (
                    <button
                      type="button"
                      disabled={resendingRef === order.txRef}
                      onClick={() => void handleResendEmail(order.txRef)}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-accent-gold hover:text-fg disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {resendingRef === order.txRef
                          ? 'Sending...'
                          : `Email a copy to ${user.email}`}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                order.deliveryMethod !== 'Physical delivery' && (
                  <p className="mt-4 text-xs text-fg-muted">
                    Digital delivery is being prepared by the VANFIREZ MUSEUM
                    team. You will receive it at{' '}
                    <strong className="text-fg">{order.customerEmail}</strong>.
                  </p>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

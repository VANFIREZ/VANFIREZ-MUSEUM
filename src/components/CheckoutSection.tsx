import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Lock,
  Mail,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  BUSINESS_EMAIL,
  BUSINESS_OWNER_NAME,
  BUSINESS_PHONE_DISPLAY,
  BUSINESS_PHONE_RAW,
  BUSINESS_TELEGRAM_URL,
  formatNaira,
} from '../data/catalog';
import type {
  CartItem,
  DeliveryMethod,
  OrderReceipt,
  Product,
} from '../types/store';
import { Reveal } from './Reveal';

interface CheckoutSectionProps {
  items: CartItem[];
  products: Product[];
  lastReceipt: OrderReceipt | null;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onSubmitOrder: (receipt: OrderReceipt) => void;
  onClearReceipt: () => void;
  onOpenOrders?: () => void;
  onBackToCollection?: () => void;
}

interface PendingPaymentHandoff {
  txRef: string;
  paymentLink: string;
  amount: number;
}

function escapeHtml(value: string): string {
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

function downloadReceiptFile(receipt: OrderReceipt) {
  const safeRef = receipt.reference.replace(/[^a-zA-Z0-9_-]/g, '');
  const statusLabel =
    receipt.paymentStatus === 'paid'
      ? 'Paid via Flutterwave'
      : 'Order Preview Summary (Unpaid Draft)';
  const rowsHtml = receipt.items
    .map(
      (line) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #ced8e8;">
            <strong>${escapeHtml(line.name)}</strong><br/>
            <span style="color:#475569;font-size:12px;">${escapeHtml(
              line.variantLabel
            )} &times; ${Number(line.quantity)}</span>
          </td>
          <td style="padding:10px 0;border-bottom:1px solid #ced8e8;text-align:right;font-variant-numeric:tabular-nums;">
            ${escapeHtml(formatNaira(line.lineTotal))}
          </td>
        </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>VANFIREZ MUSEUM Receipt — ${escapeHtml(receipt.reference)}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f4f7fb;color:#0b1c36;margin:0;padding:32px;}
    .sheet{max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #ced8e8;border-radius:10px;overflow:hidden;}
    .band{display:flex;align-items:center;gap:14px;background:#0b1c36;color:#f4f7fb;padding:22px 36px;border-bottom:3px solid #d4af5a;}
    .body{padding:32px 36px;}
    .kicker{font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af5a;margin:0;}
    .brand{font-family:Georgia,serif;font-size:20px;font-weight:700;letter-spacing:0.04em;margin:2px 0 0;}
    h1{font-family:Georgia,serif;font-size:30px;margin:0 0 4px;color:#0b1c36;}
    .meta{color:#475569;font-size:13px;margin:0 0 24px;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;border-top:1px solid #ced8e8;border-bottom:1px solid #ced8e8;padding:20px 0;margin-bottom:24px;font-size:13px;}
    table{width:100%;border-collapse:collapse;font-size:14px;}
    .total{display:flex;justify-content:space-between;font-size:18px;font-weight:700;padding-top:16px;border-top:2px solid #0b1c36;margin-top:8px;color:#0b1c36;}
    .note{margin-top:24px;background:#e7edf6;border:1px solid #ced8e8;border-left:3px solid #2c67bf;padding:12px 14px;border-radius:6px;font-size:12px;color:#475569;}
    @media print{body{background:#fff;padding:0;}.sheet{border:none;}}
  </style>
</head>
<body>
  <div class="sheet">
    <div class="band">
      <svg width="40" height="40" viewBox="0 0 512 512" aria-hidden="true">
        <polygon points="88,118 190,118 286,386 218,386" fill="#D4AF5A"/>
        <polygon points="190,118 268,200 220,230 162,152" fill="#B58E3D"/>
        <polygon points="322,118 424,118 286,386 244,334" fill="#3B7DD8"/>
        <polygon points="322,118 214,226 240,256 352,152" fill="#2A5FA8"/>
        <rect x="218" y="256" width="76" height="10" fill="#D4AF5A"/>
        <rect x="226" y="270" width="60" height="7" fill="#D4AF5A"/>
        <rect x="234" y="281" width="9" height="44" fill="#D4AF5A"/>
        <rect x="251.5" y="281" width="9" height="58" fill="#D4AF5A"/>
        <rect x="269" y="281" width="9" height="44" fill="#D4AF5A"/>
      </svg>
      <div>
        <p class="kicker">A Sub-Division of VANFIREZ GROUP</p>
        <p class="brand">VANFIREZ MUSEUM</p>
      </div>
    </div>
    <div class="body">
      <h1>Order Receipt</h1>
      <p class="meta">Reference: <strong>${escapeHtml(
        receipt.reference
      )}</strong> &middot; ${escapeHtml(receipt.createdAt)} &middot; ${escapeHtml(
        statusLabel
      )}</p>
      <div class="grid">
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#2c67bf;margin-bottom:6px;">Customer</div>
          <div><strong>${escapeHtml(receipt.customerName)}</strong></div>
          ${receipt.customerEmail ? `<div>${escapeHtml(receipt.customerEmail)}</div>` : ''}
          ${receipt.customerPhone ? `<div>${escapeHtml(receipt.customerPhone)}</div>` : ''}
        </div>
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#2c67bf;margin-bottom:6px;">Fulfillment</div>
          <div><strong>${escapeHtml(receipt.deliveryMethod)}</strong></div>
          ${receipt.address ? `<div>${escapeHtml(receipt.address)}</div>` : ''}
          ${receipt.flwRef ? `<div>Flutterwave Ref: ${escapeHtml(receipt.flwRef)}</div>` : ''}
        </div>
      </div>
      <table>${rowsHtml}</table>
      <div class="total">
        <span>${
          receipt.paymentStatus === 'paid'
            ? 'Total Paid (NGN)'
            : 'Subtotal before delivery'
        }</span>
        <span>${escapeHtml(formatNaira(receipt.subtotal))}</span>
      </div>
      <p class="note">${
        receipt.paymentStatus === 'paid'
          ? 'Verified payment confirmed via Flutterwave.'
          : 'Preview order summary only. No online payment has been charged for this draft.'
      }<br/>Questions? Contact ${escapeHtml(BUSINESS_OWNER_NAME)} at ${escapeHtml(BUSINESS_EMAIL)} or ${escapeHtml(BUSINESS_PHONE_DISPLAY)}.</p>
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

export function CheckoutSection({
  items,
  products,
  lastReceipt,
  onUpdateQuantity,
  onRemoveItem,
  onSubmitOrder,
  onClearReceipt,
  onOpenOrders,
  onBackToCollection,
}: CheckoutSectionProps) {
  const { hasPhysical, hasDigital, recommendedDelivery } = useMemo(() => {
    let physical = false;
    let digital = false;
    for (const item of items) {
      const p = products.find((prod) => prod.id === item.productId);
      if (p?.fulfillment === 'physical') physical = true;
      if (p?.fulfillment === 'digital') digital = true;
    }
    let recommended: DeliveryMethod = 'Digital delivery';
    if (physical && digital) recommended = 'Mixed order';
    else if (physical) recommended = 'Physical delivery';
    return {
      hasPhysical: physical,
      hasDigital: digital,
      recommendedDelivery: recommended,
    };
  }, [items, products]);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>(recommendedDelivery);
  const [address, setAddress] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [flwConfigured, setFlwConfigured] = useState<boolean | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [pendingHandoff, setPendingHandoff] =
    useState<PendingPaymentHandoff | null>(null);

  useEffect(() => {
    setDeliveryMethod(recommendedDelivery);
    setErrorMessage(null);
  }, [recommendedDelivery]);

  useEffect(() => {
    let active = true;
    fetch('/api/payments/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data && typeof data.configured === 'boolean') {
          setFlwConfigured(data.configured);
        }
      })
      .catch(() => {
        if (active) setFlwConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flwStatus = params.get('status');
    const txRef = params.get('tx_ref');
    const transactionId = params.get('transaction_id');

    if (!params.get('flw_callback') && !txRef && !transactionId) {
      return;
    }

    const cleanUrl = () => {
      const nextUrl = `${window.location.pathname}#checkout`;
      window.history.replaceState({}, '', nextUrl);
    };

    if (flwStatus === 'cancelled') {
      setErrorMessage(
        'Payment was cancelled on Flutterwave. Your bag items are still saved below.'
      );
      cleanUrl();
      return;
    }

    if (transactionId || txRef) {
      setIsVerifying(true);
      setErrorMessage(null);
      fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactionId, txRef }),
      })
        .then(async (res) => {
          const payload = (await res.json()) as {
            verified?: boolean;
            receipt?: OrderReceipt;
            error?: string;
          };
          if (!res.ok || !payload.verified || !payload.receipt) {
            throw new Error(
              payload.error || 'Could not verify Flutterwave transaction.'
            );
          }
          onSubmitOrder(payload.receipt);
          setPendingHandoff(null);
          cleanUrl();
        })
        .catch((err: unknown) => {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Unable to verify payment with Flutterwave.'
          );
          cleanUrl();
        })
        .finally(() => {
          setIsVerifying(false);
        });
    }
  }, [onSubmitOrder]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  const validateCheckoutInputs = (): string | null => {
    if (items.length === 0) {
      return 'Your shopping bag is currently empty. Add at least one item from the catalog above.';
    }
    if (!customerName.trim() || !customerEmail.trim() || !customerPhone.trim()) {
      return 'Please complete your full name, email address, and phone number.';
    }
    if (hasPhysical && hasDigital && deliveryMethod !== 'Mixed order') {
      return 'Your bag contains both digital and physical products. Please select Mixed order as the delivery method.';
    }
    if (hasPhysical && !hasDigital && deliveryMethod === 'Digital delivery') {
      return 'Your bag includes a physical item. Please choose Physical delivery or Mixed order.';
    }
    if (hasDigital && !hasPhysical && deliveryMethod === 'Physical delivery') {
      return 'Your bag contains digital items only. Please select Digital delivery.';
    }
    if (hasPhysical && !address.trim()) {
      return 'Please provide a street delivery address for physical products.';
    }
    return null;
  };

  const handlePayWithFlutterwave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const validationError = validateCheckoutInputs();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsInitializing(true);
    try {
      const response = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
          })),
          customer: {
            name: customerName.trim(),
            email: customerEmail.trim(),
            phone: customerPhone.trim(),
          },
          deliveryMethod,
          address: address.trim(),
        }),
      });

      const payload = (await response.json()) as {
        txRef?: string;
        paymentLink?: string;
        amount?: number;
        error?: string;
      };

      if (
        !response.ok ||
        !payload.paymentLink ||
        !payload.paymentLink.startsWith('https://') ||
        !payload.txRef
      ) {
        throw new Error(
          payload.error || 'Could not start Flutterwave payment session.'
        );
      }

      setPendingHandoff({
        txRef: payload.txRef,
        paymentLink: payload.paymentLink,
        amount: payload.amount ?? subtotal,
      });
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to connect to Flutterwave checkout.'
      );
    } finally {
      setIsInitializing(false);
    }
  };

  const handleVerifyPendingPayment = async () => {
    if (!pendingHandoff) return;
    setIsVerifying(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txRef: pendingHandoff.txRef }),
      });

      const payload = (await response.json()) as {
        verified?: boolean;
        receipt?: OrderReceipt;
        error?: string;
      };

      if (!response.ok || !payload.verified || !payload.receipt) {
        throw new Error(
          payload.error ||
            'Payment has not been confirmed yet. Complete payment in the Flutterwave window, then click Verify again.'
        );
      }

      onSubmitOrder(payload.receipt);
      setPendingHandoff(null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to verify payment status right now.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleGenerateLocalPreview = () => {
    setErrorMessage(null);
    const validationError = validateCheckoutInputs();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const randomCode = Math.floor(100000 + Math.random() * 900000);
    const receipt: OrderReceipt = {
      reference: `VFZ-${randomCode}`,
      createdAt: new Date().toLocaleString('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      customerPhone: customerPhone.trim(),
      deliveryMethod,
      address: address.trim(),
      items: items.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        return {
          name: product?.name ?? 'Catalog Item',
          variantLabel: item.variantLabel,
          quantity: item.quantity,
          lineTotal: item.unitPrice * item.quantity,
        };
      }),
      subtotal,
      paymentStatus: 'preview',
    };

    onSubmitOrder(receipt);
  };

  return (
    <section
      id="checkout"
      className="min-h-[70vh] bg-canvas py-10 text-fg transition-colors duration-300 lg:py-16"
    >
      <div className="mx-auto max-w-[1200px] px-6 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-frame pb-6">
            <div>
              {onBackToCollection && (
                <button
                  type="button"
                  onClick={onBackToCollection}
                  className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted transition-colors hover:text-accent-gold cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Collection</span>
                </button>
              )}
              <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-accent-gold uppercase">
                Order Desk · Flutterwave Checkout
              </p>
              <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                Bag Review &amp; Payment
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-fg-muted">
                Confirm your selected editions, validate delivery routing, and pay
                securely in Nigerian Naira (₦) via Flutterwave.
              </p>
            </div>
            {onOpenOrders && (
              <button
                type="button"
                onClick={onOpenOrders}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <History className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                <span>My Purchases</span>
              </button>
            )}
          </div>
        </Reveal>

        {isVerifying && (
          <div className="mt-8 flex items-center gap-3 rounded-lg border border-frame bg-panel p-5 text-sm text-fg">
            <RefreshCw
              className="h-4 w-4 animate-spin text-accent-gold"
              aria-hidden="true"
            />
            <span>Verifying transaction status with Flutterwave...</span>
          </div>
        )}

        {lastReceipt && items.length === 0 ? (
          <Reveal className="mt-10">
            <div className="rounded-lg border border-frame bg-panel p-8 lg:p-10">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-6">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-1 h-5 w-5 shrink-0 text-accent-gold"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent-gold">
                      {lastReceipt.paymentStatus === 'paid'
                        ? `Paid via Flutterwave · ${lastReceipt.reference}`
                        : `Order Preview Recorded · ${lastReceipt.reference}`}
                    </p>
                    <h3 className="mt-1 font-serif text-2xl font-semibold text-fg">
                      Thank you, {lastReceipt.customerName}
                    </h3>
                    <p className="mt-1 text-xs text-fg-muted">
                      {lastReceipt.createdAt} · {lastReceipt.deliveryMethod}
                      {lastReceipt.flwRef
                        ? ` · Ref ${lastReceipt.flwRef}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {onOpenOrders && (
                    <button
                      type="button"
                      onClick={onOpenOrders}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-cta px-4 py-2 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>View My Purchases</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadReceiptFile(lastReceipt)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearReceipt}
                    className="min-h-[40px] rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold cursor-pointer"
                  >
                    Start New Order
                  </button>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
                <div className="space-y-2 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-blue">
                    Customer Details
                  </p>
                  <p className="font-medium text-fg">
                    {lastReceipt.customerName}
                  </p>
                  {lastReceipt.customerEmail && (
                    <p className="text-fg-muted">{lastReceipt.customerEmail}</p>
                  )}
                  {lastReceipt.customerPhone && (
                    <p className="text-fg-muted">{lastReceipt.customerPhone}</p>
                  )}
                  {lastReceipt.address && (
                    <p className="pt-1 text-fg-muted">
                      <span className="font-medium text-fg">
                        Address / Notes:
                      </span>{' '}
                      {lastReceipt.address}
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-blue">
                    Itemized Summary
                  </p>
                  <ul className="mt-2 divide-y divide-frame text-sm">
                    {lastReceipt.items.map((line, index) => (
                      <li
                        key={`${line.name}-${index}`}
                        className="flex justify-between gap-4 py-2"
                      >
                        <span className="text-fg">
                          {line.name}{' '}
                          <span className="text-xs text-fg-muted">
                            ({line.variantLabel} × {line.quantity})
                          </span>
                        </span>
                        <span className="font-semibold text-fg tabular-nums shrink-0">
                          {formatNaira(line.lineTotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex justify-between border-t border-accent-gold pt-3 text-base font-semibold text-fg">
                    <span>
                      {lastReceipt.paymentStatus === 'paid'
                        ? 'Total Paid (NGN)'
                        : 'Subtotal before delivery'}
                    </span>
                    <span className="tabular-nums">
                      {formatNaira(lastReceipt.subtotal)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-start gap-2.5 rounded-md border border-accent-gold/50 bg-panel-alt px-4 py-3 text-xs leading-relaxed text-fg-muted">
                <Mail
                  className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                  aria-hidden="true"
                />
                <span>
                  {lastReceipt.paymentStatus === 'paid' ? (
                    lastReceipt.emailDeliveryStatus === 'sent' ? (
                      <>
                        <strong className="text-fg">Sent directly to your email!</strong>{' '}
                        We just delivered your digital item(s) to{' '}
                        <strong className="text-fg">{lastReceipt.customerEmail}</strong>.
                        You can also open them anytime under{' '}
                        <strong className="text-fg">My Purchases</strong>.
                      </>
                    ) : lastReceipt.hasDigitalItems ? (
                      <>
                        Payment verified via Flutterwave! Your order is recorded in{' '}
                        <strong className="text-fg">My Purchases</strong> — open it
                        anytime using{' '}
                        <strong className="text-fg">{lastReceipt.customerEmail}</strong>{' '}
                        to access your digital items and receipt.
                      </>
                    ) : (
                      'Verified payment confirmed through Flutterwave. You can view this order anytime under My Purchases.'
                    )
                  ) : (
                    'Local preview mode: no online payment was charged for this draft.'
                  )}
                </span>
              </div>
            </div>
          </Reveal>
        ) : (
          <Reveal delayMs={80} className="mt-10">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <div className="rounded-lg border border-frame bg-panel p-6">
                  <div className="flex items-center justify-between border-b border-frame pb-4">
                    <h3 className="font-serif text-2xl font-semibold text-fg">
                      Order Summary
                    </h3>
                    <span className="text-xs font-medium text-fg-muted tabular-nums">
                      {items.reduce((s, i) => s + i.quantity, 0)} items
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-sm text-fg-muted">
                        Your bag is empty. Select an item from the catalog to
                        prepare an order.
                      </p>
                      {onBackToCollection ? (
                        <button
                          type="button"
                          onClick={onBackToCollection}
                          className="mt-4 inline-flex min-h-[40px] items-center rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold cursor-pointer"
                        >
                          Return to Catalog
                        </button>
                      ) : (
                        <a
                          href="#collection"
                          className="mt-4 inline-flex min-h-[40px] items-center rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold"
                        >
                          Return to Catalog
                        </a>
                      )}
                    </div>
                  ) : (
                    <>
                      <ul className="divide-y divide-frame">
                        {items.map((item) => {
                          const product = products.find(
                            (p) => p.id === item.productId
                          );
                          if (!product) return null;
                          return (
                            <li key={item.key} className="py-4">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className="text-sm font-semibold text-fg">
                                    {product.name}
                                  </p>
                                  <p className="text-xs text-fg-muted">
                                    {item.variantLabel} ·{' '}
                                    {formatNaira(item.unitPrice)}
                                  </p>
                                </div>
                                <p className="text-sm font-semibold text-fg tabular-nums shrink-0">
                                  {formatNaira(item.unitPrice * item.quantity)}
                                </p>
                              </div>

                              <div className="mt-2.5 flex items-center justify-between">
                                <div className="inline-flex items-center rounded-md border border-frame bg-canvas">
                                  <button
                                    type="button"
                                    onClick={() => onUpdateQuantity(item.key, -1)}
                                    aria-label={`Decrease quantity of ${product.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center text-fg hover:bg-panel-alt cursor-pointer"
                                  >
                                    <Minus className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                  <span className="w-7 text-center text-xs font-semibold text-fg tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateQuantity(item.key, 1)}
                                    aria-label={`Increase quantity of ${product.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center text-fg hover:bg-panel-alt cursor-pointer"
                                  >
                                    <Plus className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onRemoveItem(item.key)}
                                  className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg cursor-pointer"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Remove</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="border-t border-frame pt-4">
                        <div className="flex justify-between text-xs text-fg-muted">
                          <span>Suggested fulfillment</span>
                          <span className="font-medium text-fg">
                            {recommendedDelivery}
                          </span>
                        </div>
                        <div className="mt-2 flex justify-between text-lg font-semibold text-fg">
                          <span>Total</span>
                          <span className="tabular-nums text-accent-gold">
                            {formatNaira(subtotal)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-fg-muted">
                          Applicable courier fees are confirmed prior to final
                          dispatch.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={(e) => {
                    if (flwConfigured === false) {
                      e.preventDefault();
                      handleGenerateLocalPreview();
                    } else {
                      void handlePayWithFlutterwave(e);
                    }
                  }}
                  className="rounded-lg border border-frame bg-panel p-6 lg:p-8"
                >
                  <div className="mb-6 flex items-start gap-2.5 rounded-md border border-frame bg-panel-alt px-4 py-3 text-xs leading-relaxed text-fg-muted">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                      aria-hidden="true"
                    />
                    <span>
                      {flwConfigured === false
                        ? 'Order preview mode is active right now. Live Flutterwave checkout activates automatically whenever a secret key is configured on a Node.js server.'
                        : 'Secured via Flutterwave Checkout. Totals are verified on the server before payment initialization.'}
                    </span>
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="mb-6 flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-red-500"
                        aria-hidden="true"
                      />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {pendingHandoff ? (
                    <div className="space-y-5 rounded-lg border border-frame bg-panel-alt p-6">
                      <div>
                        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent-gold">
                          Payment Session Ready · {pendingHandoff.txRef}
                        </p>
                        <h3 className="mt-1 font-serif text-2xl font-semibold text-fg">
                          Complete {formatNaira(pendingHandoff.amount)} on
                          Flutterwave
                        </h3>
                        <p className="mt-1.5 text-sm text-fg-muted">
                          Open the hosted Flutterwave checkout page below to pay
                          by card, bank transfer, or USSD, then verify your
                          payment.
                        </p>
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row">
                        <a
                          href={pendingHandoff.paymentLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-cta px-5 py-3 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover whitespace-nowrap"
                        >
                          <span>Open Flutterwave Checkout</span>
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>

                        <button
                          type="button"
                          disabled={isVerifying}
                          onClick={handleVerifyPendingPayment}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-frame bg-panel px-5 py-3 text-sm font-semibold text-fg transition-colors hover:border-accent-gold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${isVerifying ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Verify Payment</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingHandoff(null)}
                        className="text-xs font-medium text-fg-muted underline underline-offset-4 hover:text-fg cursor-pointer"
                      >
                        Edit customer or delivery details
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-5">
                      <div>
                        <label
                          htmlFor="checkout-name"
                          className="block text-xs font-semibold uppercase tracking-wider text-fg"
                        >
                          Full Name
                        </label>
                        <input
                          id="checkout-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Your full name"
                          className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="checkout-email"
                            className="block text-xs font-semibold uppercase tracking-wider text-fg"
                          >
                            Email Address
                          </label>
                          <input
                            id="checkout-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={customerEmail}
                            onChange={(e) => setCustomerEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-phone"
                            className="block text-xs font-semibold uppercase tracking-wider text-fg"
                          >
                            Phone Number
                          </label>
                          <input
                            id="checkout-phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="+234..."
                            className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-delivery"
                          className="block text-xs font-semibold uppercase tracking-wider text-fg"
                        >
                          Delivery Method
                        </label>
                        <select
                          id="checkout-delivery"
                          value={deliveryMethod}
                          onChange={(e) =>
                            setDeliveryMethod(e.target.value as DeliveryMethod)
                          }
                          className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg focus:border-accent-gold focus:outline-none"
                        >
                          <option value="Digital delivery">
                            Digital delivery (digital products only)
                          </option>
                          <option value="Physical delivery">
                            Physical delivery (physical products only)
                          </option>
                          <option value="Mixed order">
                            Mixed order (digital and physical)
                          </option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-address"
                          className="block text-xs font-semibold uppercase tracking-wider text-fg"
                        >
                          Delivery Address or Order Notes
                          {hasPhysical && (
                            <span className="ml-1.5 font-normal normal-case text-accent-gold">
                              (Required for physical items)
                            </span>
                          )}
                        </label>
                        <textarea
                          id="checkout-address"
                          rows={3}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder={
                            hasPhysical
                              ? 'Street address, city, state, and landmark for courier dispatch'
                              : 'Optional notes or consultation scheduling preferences'
                          }
                          className="mt-1.5 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                        <button
                          type="submit"
                          disabled={isInitializing || items.length === 0}
                          className="min-h-[46px] flex-1 rounded-md bg-cta px-6 py-3 text-sm font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
                        >
                          {flwConfigured === false
                            ? items.length > 0
                              ? `Review Order Summary (${formatNaira(subtotal)})`
                              : 'Review Order Summary'
                            : isInitializing
                              ? 'Connecting to Flutterwave...'
                              : items.length > 0
                                ? `Pay ${formatNaira(subtotal)} with Flutterwave`
                                : 'Pay with Flutterwave'}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </Reveal>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-frame bg-panel px-5 py-4 text-xs text-fg-muted">
          <p>
            <strong className="font-semibold text-fg">Need help with an order?</strong>{' '}
            Contact {BUSINESS_OWNER_NAME} directly.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={`mailto:${BUSINESS_EMAIL}`}
              className="inline-flex items-center gap-1.5 font-medium text-fg transition-colors hover:text-accent-gold"
            >
              <Mail className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
              <span>{BUSINESS_EMAIL}</span>
            </a>
            <a
              href={`tel:${BUSINESS_PHONE_RAW}`}
              className="inline-flex items-center gap-1.5 font-medium text-fg transition-colors hover:text-accent-gold"
            >
              <Phone className="h-3.5 w-3.5 text-accent-blue" aria-hidden="true" />
              <span className="tabular-nums">{BUSINESS_PHONE_DISPLAY}</span>
            </a>
            <a
              href={BUSINESS_TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-accent-gold transition-colors hover:text-fg"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Telegram</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

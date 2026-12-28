import { useEffect } from 'react';
import { X, Minus, Plus, Trash2, ArrowRight } from 'lucide-react';
import { formatNaira } from '../data/catalog';
import type { CartItem, Product } from '../types/store';

interface BagDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  products: Product[];
  onClose: () => void;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearBag: () => void;
  onProceedToCheckout: () => void;
}

export function BagDrawer({
  isOpen,
  items,
  products,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearBag,
  onProceedToCheckout,
}: BagDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bag-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="animate-slide-in-right flex h-full w-full max-w-md flex-col border-l border-frame bg-canvas text-fg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-frame px-6 py-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-widest text-accent-gold">
              Your Selection
            </p>
            <h2
              id="bag-drawer-title"
              className="font-serif text-2xl font-semibold text-fg tabular-nums"
            >
              Shopping Bag ({totalCount})
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-frame bg-panel text-fg transition-colors hover:bg-panel-alt cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="font-serif text-2xl font-medium text-fg">
                Your bag is empty
              </p>
              <p className="mt-2 max-w-xs text-sm text-fg-muted">
                Explore digital editions, courses, software services, and
                physical hardware from the catalog.
              </p>
              <a
                href="#collection"
                onClick={onClose}
                className="mt-6 inline-flex min-h-[42px] items-center rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover"
              >
                Browse Collection
              </a>
            </div>
          ) : (
            <ul className="divide-y divide-frame">
              {items.map((item) => {
                const product = products.find((p) => p.id === item.productId);
                if (!product) return null;
                return (
                  <li key={item.key} className="py-4 first:pt-0">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-mono text-[11px] text-accent-gold">
                          {product.accessionCode} · {product.category}
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-fg">
                          {product.name}
                        </h3>
                        <p className="text-xs text-fg-muted">
                          {item.variantLabel} · {formatNaira(item.unitPrice)} each
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-fg tabular-nums shrink-0">
                        {formatNaira(item.unitPrice * item.quantity)}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-md border border-frame bg-panel">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.key, -1)}
                          aria-label={`Decrease quantity of ${product.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center text-fg transition-colors hover:bg-panel-alt cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-xs font-semibold text-fg tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.key, 1)}
                          aria-label={`Increase quantity of ${product.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center text-fg transition-colors hover:bg-panel-alt cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.key)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted transition-colors hover:text-fg cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-frame bg-panel px-6 py-5">
            <div className="flex items-center justify-between text-base font-semibold text-fg">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatNaira(subtotal)}</span>
            </div>
            <p className="mt-1 text-xs text-fg-muted">
              Delivery fees, where applicable, are confirmed prior to payment.
            </p>

            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onProceedToCheckout}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-3 text-sm font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] cursor-pointer"
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onClearBag}
                className="min-h-[38px] w-full rounded-md border border-frame bg-canvas px-4 py-2 text-xs font-medium text-fg-muted transition-colors hover:text-fg cursor-pointer"
              >
                Clear Bag
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

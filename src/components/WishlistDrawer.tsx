import { useEffect } from 'react';
import { Heart, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { formatNaira } from '../data/catalog';
import { resolveDiscountedPrice } from '../lib/pricing';
import type { DiscountRule, Product } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface WishlistDrawerProps {
  isOpen: boolean;
  savedIds: string[];
  products: Product[];
  discounts?: DiscountRule[];
  onClose: () => void;
  onRemove: (productId: string) => void;
  onClearAll: () => void;
  onMoveToBag: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
}

export function WishlistDrawer({
  isOpen,
  savedIds,
  products,
  discounts = [],
  onClose,
  onRemove,
  onClearAll,
  onMoveToBag,
  onSelectProduct,
}: WishlistDrawerProps) {
  const { formatPrice, isConverted, currency } = useCurrency();

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const savedProducts = savedIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  const totalSavedValue = savedProducts.reduce((sum, product) => {
    const pricing = resolveDiscountedPrice(product.price, product, discounts);
    return sum + pricing.finalPrice;
  }, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wishlist-drawer-title"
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
              Saved for Later
            </p>
            <h2
              id="wishlist-drawer-title"
              className="flex items-center gap-2 font-serif text-2xl font-semibold text-fg tabular-nums"
            >
              <Heart className="h-5 w-5 fill-[#d4af5a] text-[#d4af5a]" aria-hidden="true" />
              <span>Wishlist ({savedProducts.length})</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wishlist"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-frame bg-panel text-fg transition-colors hover:bg-panel-alt cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {savedProducts.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Heart
                className="h-10 w-10 text-frame"
                aria-hidden="true"
              />
              <p className="mt-4 font-serif text-2xl font-medium text-fg">
                Your wishlist is empty
              </p>
              <p className="mt-2 max-w-xs text-sm text-fg-muted">
                Tap the heart icon on any item to save it for payday or move
                items out of your bag for later.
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
              {savedProducts.map((product) => {
                const pricing = resolveDiscountedPrice(
                  product.price,
                  product,
                  discounts
                );
                const stockQty =
                  typeof product.stockQty === 'number' ? product.stockQty : -1;
                const isSoldOut = stockQty === 0;
                const isLowStock = stockQty >= 1 && stockQty <= 5;

                return (
                  <li key={product.id} className="py-4 first:pt-0">
                    <div className="flex gap-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectProduct(product);
                        }}
                        className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-frame bg-panel cursor-pointer"
                        aria-label={`View ${product.name}`}
                      >
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.imageAlt || product.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ProductVisual product={product} />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[10px] text-accent-gold">
                          {product.accessionCode} · {product.category}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectProduct(product);
                          }}
                          className="mt-0.5 block w-full truncate text-left text-sm font-semibold text-fg hover:text-accent-gold cursor-pointer"
                        >
                          {product.name}
                        </button>

                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              pricing.savings > 0 ? 'text-accent-gold' : 'text-fg'
                            }`}
                          >
                            {formatPrice(pricing.finalPrice)}
                          </span>
                          {pricing.savings > 0 && (
                            <span className="text-[11px] text-fg-muted line-through tabular-nums">
                              {formatPrice(pricing.regularPrice)}
                            </span>
                          )}
                          {isSoldOut ? (
                            <span className="rounded bg-red-700/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Sold Out
                            </span>
                          ) : isLowStock ? (
                            <span className="rounded border border-amber-500/60 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums">
                              Only {stockQty} left
                            </span>
                          ) : null}
                        </div>

                        {isConverted && (
                          <p className="mt-0.5 text-[10px] text-fg-muted tabular-nums">
                            Est. {currency} · {formatNaira(pricing.finalPrice)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={isSoldOut}
                        onClick={() => onMoveToBag(product)}
                        className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isSoldOut
                            ? 'border border-frame bg-panel-alt text-fg-muted cursor-not-allowed'
                            : 'bg-cta text-cta-ink hover:bg-cta-hover cursor-pointer'
                        }`}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isSoldOut ? 'Out of Stock' : 'Move to Bag'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(product.id)}
                        aria-label={`Remove ${product.name} from wishlist`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-panel px-3 py-1.5 text-xs font-medium text-fg-muted transition-colors hover:border-red-400/60 hover:text-red-400 cursor-pointer"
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

        {savedProducts.length > 0 && (
          <div className="border-t border-frame bg-panel px-6 py-5">
            <div className="flex items-center justify-between text-sm font-bold text-fg">
              <span>Saved List Total</span>
              <span className="tabular-nums">{formatPrice(totalSavedValue)}</span>
            </div>
            <p className="mt-1 text-[11px] text-fg-muted">
              Saved privately on this device. Prices and stock update automatically
              when you come back.
            </p>
            <button
              type="button"
              onClick={onClearAll}
              className="mt-3 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-4 py-2 text-xs font-medium text-fg-muted transition-colors hover:text-fg cursor-pointer"
            >
              Clear Wishlist
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

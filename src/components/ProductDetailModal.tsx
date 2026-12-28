import { useEffect, useState } from 'react';
import { X, Minus, Plus, Check } from 'lucide-react';
import { formatNaira } from '../data/catalog';
import type { Product } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToBag: (
    product: Product,
    variantId: string,
    variantLabel: string,
    unitPrice: number,
    quantity: number
  ) => void;
  onBuyNow?: (
    product: Product,
    variantId: string,
    variantLabel: string,
    unitPrice: number,
    quantity: number
  ) => void;
}

export function ProductDetailModal({
  product,
  onClose,
  onAddToBag,
  onBuyNow,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (product) {
      setSelectedVariantId(product.variants[0]?.id ?? 'default');
      setQuantity(1);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];
  const unitPrice = product.price + (activeVariant?.priceDelta ?? 0);

  const handleConfirmAdd = () => {
    onAddToBag(
      product,
      activeVariant.id,
      activeVariant.label,
      unitPrice,
      quantity
    );
    onClose();
  };

  const handleBuyNow = () => {
    if (onBuyNow) {
      onBuyNow(
        product,
        activeVariant.id,
        activeVariant.label,
        unitPrice,
        quantity
      );
    } else {
      onAddToBag(
        product,
        activeVariant.id,
        activeVariant.label,
        unitPrice,
        quantity
      );
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-pop-in relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-frame bg-canvas text-fg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="header-glass sticky top-0 z-10 flex items-center justify-between border-b border-frame px-6 py-4 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <span className="font-mono font-medium text-accent-gold">
              {product.accessionCode}
            </span>
            <span aria-hidden="true">/</span>
            <span>{product.category}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-frame bg-panel text-fg transition-colors hover:bg-panel-alt cursor-pointer focus-visible:outline-2 focus-visible:outline-accent-gold"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-12 lg:p-8">
          <div className="space-y-6 lg:col-span-6">
            <div className="overflow-hidden rounded-lg border border-frame">
              <ProductVisual product={product} />
            </div>

            <dl className="divide-y divide-frame border-y border-frame text-xs">
              <div className="flex justify-between gap-4 py-3">
                <dt className="font-medium text-fg-muted">Format</dt>
                <dd className="text-right font-medium text-fg">
                  {product.specs.format}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="font-medium text-fg-muted">Delivery</dt>
                <dd className="text-right font-medium text-fg">
                  {product.specs.delivery}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="font-medium text-fg-muted">Scope</dt>
                <dd className="text-right font-medium text-fg">
                  {product.specs.scope}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="font-medium text-fg-muted">Availability</dt>
                <dd className="text-right font-medium text-accent-gold">
                  {product.specs.availability}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <h2
                id="pdp-title"
                className="font-serif text-3xl font-semibold tracking-tight text-fg sm:text-4xl"
              >
                {product.name}
              </h2>

              <p className="mt-3 text-2xl font-semibold text-fg tabular-nums">
                {formatNaira(unitPrice)}
              </p>

              <p className="mt-4 text-sm leading-relaxed text-fg-muted">
                {product.curatorialNote}
              </p>

              <div className="mt-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-fg">
                  Select Edition
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5">
                  {product.variants.map((variant) => {
                    const isSelected = variant.id === activeVariant.id;
                    const variantPrice = product.price + variant.priceDelta;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`flex items-start justify-between gap-4 rounded-md border p-3.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-accent-gold bg-panel-alt'
                            : 'border-frame bg-panel hover:border-accent-blue'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-fg">
                              {variant.label}
                            </span>
                            {isSelected && (
                              <Check
                                className="h-3.5 w-3.5 text-accent-gold"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-fg-muted">
                            {variant.note}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-fg tabular-nums shrink-0">
                          {formatNaira(variantPrice)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-frame pt-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="inline-flex items-center rounded-md border border-frame bg-panel">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="inline-flex h-11 w-11 items-center justify-center text-fg transition-colors hover:bg-panel-alt cursor-pointer"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="w-10 text-center text-sm font-semibold text-fg tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    aria-label="Increase quantity"
                    className="inline-flex h-11 w-11 items-center justify-center text-fg transition-colors hover:bg-panel-alt cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  className="min-h-[44px] flex-1 rounded-md border border-frame bg-panel px-5 py-3 text-sm font-semibold text-fg transition-all duration-150 hover:border-accent-gold hover:text-accent-gold active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold"
                >
                  <span className="tabular-nums">
                    Add to Bag — {formatNaira(unitPrice * quantity)}
                  </span>
                </button>
              </div>
              {onBuyNow && (
                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="mt-2.5 min-h-[46px] w-full rounded-md bg-cta px-6 py-3 text-sm font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
                >
                  <span className="tabular-nums">
                    Buy Now &amp; Go to Checkout — {formatNaira(unitPrice * quantity)}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

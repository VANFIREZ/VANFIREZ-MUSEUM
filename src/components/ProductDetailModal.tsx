import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Lock,
  Minus,
  Plus,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useWishlist } from '../contexts/WishlistContext';
import { formatNaira } from '../data/catalog';
import { submitProductReview } from '../lib/catalogService';
import { resolveDiscountedPrice } from '../lib/pricing';
import { getRelatedProducts } from '../lib/recommendations';
import type { DiscountRule, Product, ProductReview } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  allProducts?: Product[];
  discounts?: DiscountRule[];
  reviews?: ProductReview[];
  verifiedOrderRef?: string | null;
  openReviewOnLoad?: boolean;
  onPurchaseVerified?: (orderRefsByProduct: Record<string, string>) => void;
  onOpenOrders?: () => void;
  onSelectProduct?: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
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
  allProducts = [],
  discounts = [],
  reviews = [],
  verifiedOrderRef = null,
  openReviewOnLoad = false,
  onPurchaseVerified,
  onOpenOrders,
  onSelectProduct,
  onQuickAdd,
  onClose,
  onAddToBag,
  onBuyNow,
}: ProductDetailModalProps) {
  const { formatPrice, isConverted, currency } = useCurrency();
  const { isSaved, toggleSaved } = useWishlist();
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const reviewSectionRef = useRef<HTMLDivElement | null>(null);
  const reviewTrackRef = useRef<HTMLDivElement | null>(null);
  const [expandedReviewIds, setExpandedReviewIds] = useState<Record<string, boolean>>({});
  const [visibleReviewLimit, setVisibleReviewLimit] = useState(12);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [authorName, setAuthorName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const [showVerifyForm, setShowVerifyForm] = useState(false);
  const [verifyRefInput, setVerifyRefInput] = useState('');
  const [verifyEmailInput, setVerifyEmailInput] = useState('');
  const [verifyingPurchase, setVerifyingPurchase] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      setSelectedVariantId(product.variants[0]?.id ?? 'default');
      setQuantity(1);
      setActiveImageIndex(0);
      setExpandedReviewIds({});
      setVisibleReviewLimit(12);
      setShowReviewForm(Boolean(openReviewOnLoad && verifiedOrderRef));
      setAuthorName('');
      setRating(5);
      setComment('');
      setSubmittingReview(false);
      setSubmittedCount(0);
      setReviewError(null);
      setShowVerifyForm(false);
      setVerifyRefInput('');
      setVerifyEmailInput('');
      setVerifyingPurchase(false);
      setVerifyError(null);
      if (openReviewOnLoad) {
        window.setTimeout(() => {
          reviewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
    }
  }, [product, openReviewOnLoad, verifiedOrderRef]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  const galleryImages = useMemo(() => {
    if (!product) return [] as string[];
    const extras = Array.isArray(product.galleryUrls)
      ? product.galleryUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
      : [];
    if (product.image) {
      return [product.image, ...extras];
    }
    return extras;
  }, [product]);

  const productReviews = useMemo(() => {
    if (!product) return [] as ProductReview[];
    return reviews.filter((r) => r.status === 'approved' && r.productId === product.id);
  }, [product, reviews]);

  const averageRating = useMemo(() => {
    if (productReviews.length === 0) return 0;
    const total = productReviews.reduce((sum, r) => sum + r.rating, 0);
    return total / productReviews.length;
  }, [productReviews]);

  const relatedProducts = useMemo(() => {
    if (!product || allProducts.length === 0) return [];
    return getRelatedProducts([product], allProducts, [product.id], 3);
  }, [product, allProducts]);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];
  const regularUnitPrice = product.price + (activeVariant?.priceDelta ?? 0);
  const activePricing = resolveDiscountedPrice(regularUnitPrice, product, discounts);
  const unitPrice = activePricing.finalPrice;

  const stockQty = typeof product.stockQty === 'number' ? product.stockQty : -1;
  const isSoldOut = stockQty === 0;
  const isLowStock = stockQty >= 1 && stockQty <= 5;
  const maxSelectableQty = stockQty > 0 ? stockQty : 99;
  const hasPreviewLink =
    typeof product.previewUrl === 'string' &&
    product.previewUrl.trim().startsWith('https://');
  const activeImageSrc = galleryImages[activeImageIndex];

  const handleConfirmAdd = () => {
    if (isSoldOut || !activeVariant) return;
    onAddToBag(
      product,
      activeVariant.id,
      activeVariant.label,
      unitPrice,
      Math.min(quantity, maxSelectableQty)
    );
    onClose();
  };

  const handleBuyNow = () => {
    if (isSoldOut || !activeVariant) return;
    const qty = Math.min(quantity, maxSelectableQty);
    if (onBuyNow) {
      onBuyNow(
        product,
        activeVariant.id,
        activeVariant.label,
        unitPrice,
        qty
      );
    } else {
      onAddToBag(
        product,
        activeVariant.id,
        activeVariant.label,
        unitPrice,
        qty
      );
    }
    onClose();
  };

  const handleVerifyPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    const cleanRef = verifyRefInput.trim().toUpperCase();
    const cleanEmail = verifyEmailInput.trim().toLowerCase();
    if (!cleanRef || !/^VFZ-[A-Z0-9-]+$/.test(cleanRef)) {
      setVerifyError('Enter a valid order reference starting with VFZ-.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setVerifyError('Enter the exact email address you used at checkout.');
      return;
    }
    setVerifyingPurchase(true);
    try {
      const res = await fetch('/api/reviews/verify-purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          txRef: cleanRef,
          email: cleanEmail,
          productId: product.id,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        eligible?: boolean;
        orderRefsByProduct?: Record<string, string>;
        error?: string;
      } | null;
      if (!res.ok || !data?.eligible) {
        setVerifyError(
          data?.error || 'We could not confirm a paid purchase of this item for that reference and email.'
        );
        return;
      }
      if (data.orderRefsByProduct && onPurchaseVerified) {
        onPurchaseVerified(data.orderRefsByProduct);
      }
      setShowVerifyForm(false);
      setShowReviewForm(true);
    } catch {
      setVerifyError('Unable to verify your order right now. Please try again.');
    } finally {
      setVerifyingPurchase(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    if (!verifiedOrderRef) {
      setReviewError('Only verified buyers who have purchased this item can submit a review.');
      return;
    }
    const cleanName = authorName.trim();
    const cleanComment = comment.trim();
    if (cleanName.length < 2) {
      setReviewError('Please enter your name (at least 2 characters).');
      return;
    }
    if (cleanComment.length < 5) {
      setReviewError('Please write a short review (at least 5 characters).');
      return;
    }
    setSubmittingReview(true);
    try {
      await submitProductReview({
        productId: product.id,
        productName: product.name,
        authorName: cleanName,
        rating,
        comment: cleanComment,
        orderRef: verifiedOrderRef,
      });
      setSubmittedCount((c) => c + 1);
      setShowReviewForm(false);
      setAuthorName('');
      setComment('');
      setRating(5);
    } catch {
      setReviewError('Could not submit your review right now. Please try again.');
    } finally {
      setSubmittingReview(false);
    }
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
          <div className="space-y-4 lg:col-span-6">
            <div className="overflow-hidden rounded-lg border border-frame bg-panel">
              {activeImageSrc ? (
                <img
                  src={activeImageSrc}
                  alt={product.imageAlt || product.name}
                  className="aspect-[4/3] w-full object-cover"
                />
              ) : (
                <ProductVisual product={product} />
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="grid grid-cols-5 gap-2">
                {galleryImages.map((src, idx) => (
                  <button
                    key={`thumb-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    aria-label={`View photo ${idx + 1} of ${galleryImages.length}`}
                    className={`aspect-square overflow-hidden rounded-md border-2 transition-colors cursor-pointer ${
                      idx === activeImageIndex
                        ? 'border-accent-gold'
                        : 'border-frame opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={src}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {hasPreviewLink && (
              <a
                href={product.previewUrl?.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border-2 border-accent-gold/75 bg-accent-gold/10 px-4 py-2.5 text-xs font-bold text-fg transition-colors hover:border-accent-gold hover:bg-accent-gold/20"
              >
                <BookOpen className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>
                  {product.previewLabel?.trim() || 'Look Inside — Preview Sample'}
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
              </a>
            )}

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
                <dd
                  className={`text-right font-semibold ${
                    isSoldOut
                      ? 'text-red-400'
                      : isLowStock
                        ? 'text-amber-400'
                        : 'text-accent-gold'
                  }`}
                >
                  {isSoldOut
                    ? 'Sold Out'
                    : isLowStock
                      ? `Only ${stockQty} left in stock`
                      : stockQty > 5
                        ? `${stockQty} in stock`
                        : product.specs.availability}
                </dd>
              </div>
              {product.fulfillment === 'physical' &&
                typeof product.weightKg === 'number' &&
                product.weightKg > 0 && (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="font-medium text-fg-muted">Shipping Weight</dt>
                    <dd className="text-right font-medium text-fg tabular-nums">
                      {product.weightKg} kg
                    </dd>
                  </div>
                )}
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

              {product.sellerName && (
                <p className="mt-1.5 text-xs text-fg-muted">
                  Published by{' '}
                  <span className="font-semibold text-accent-gold">
                    {product.sellerName}
                  </span>{' '}
                  · Reviewed digital listing
                </p>
              )}

              {productReviews.length > 0 && (
                <div className="mt-2 flex items-center gap-1.5 text-xs">
                  <div className="flex items-center gap-0.5" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`h-3.5 w-3.5 ${
                          n <= Math.round(averageRating)
                            ? 'fill-[#d4af5a] text-[#d4af5a]'
                            : 'text-frame'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-bold text-fg tabular-nums">
                    {averageRating.toFixed(1)}
                  </span>
                  <span className="text-fg-muted tabular-nums">
                    ({productReviews.length}{' '}
                    {productReviews.length === 1 ? 'review' : 'reviews'})
                  </span>
                </div>
              )}

              {activePricing.savings > 0 ? (
                <div className="mt-3 rounded-lg border-2 border-accent-gold bg-accent-gold/10 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-accent-gold">
                      {activePricing.appliedRule?.label || 'Discount'} · {activePricing.badgeLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <p className="text-3xl font-extrabold text-fg tabular-nums">
                      {formatPrice(activePricing.finalPrice)}
                    </p>
                    <p className="text-base text-fg-muted line-through tabular-nums">
                      {formatPrice(activePricing.regularPrice)}
                    </p>
                    <p className="text-xs font-bold text-accent-gold tabular-nums">
                      Save {formatPrice(activePricing.savings)}
                    </p>
                  </div>
                  {isConverted && (
                    <p className="mt-1 text-[11px] text-fg-muted tabular-nums">
                      {currency} estimate · Exact checkout price: {formatNaira(activePricing.finalPrice)} (charged in NGN ₦)
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-2xl font-bold text-fg tabular-nums">
                    {formatPrice(unitPrice)}
                  </p>
                  {isConverted && (
                    <p className="mt-0.5 text-[11px] text-fg-muted tabular-nums">
                      {currency} estimate · Exact checkout price: {formatNaira(unitPrice)} (charged in NGN ₦)
                    </p>
                  )}
                </div>
              )}

              <p className="mt-4 text-sm leading-relaxed text-fg-muted">
                {product.curatorialNote}
              </p>

              <div className="mt-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-fg">
                  Select Edition
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5">
                  {product.variants.map((variant) => {
                    const isSelected = variant.id === activeVariant?.id;
                    const variantRegular = product.price + variant.priceDelta;
                    const variantPricing = resolveDiscountedPrice(
                      variantRegular,
                      product,
                      discounts
                    );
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
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-fg">
                              {variant.label}
                            </span>
                            {variant.priceDelta > 0 && (
                              <span className="rounded border border-accent-gold/50 bg-accent-gold/10 px-1.5 py-0.5 text-[10px] font-bold text-accent-gold tabular-nums">
                                +{formatPrice(variant.priceDelta)} bonus
                              </span>
                            )}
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
                        <div className="text-right shrink-0 tabular-nums">
                          <span className={`block text-sm font-extrabold ${variantPricing.savings > 0 ? 'text-accent-gold' : 'text-fg'}`}>
                            {formatPrice(variantPricing.finalPrice)}
                          </span>
                          {variantPricing.savings > 0 && (
                            <span className="block text-[11px] text-fg-muted line-through">
                              {formatPrice(variantPricing.regularPrice)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-frame pt-6">
              {isSoldOut ? (
                <div className="rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-center text-sm font-semibold text-red-300">
                  This item is currently sold out.
                </div>
              ) : (
                <>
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
                        disabled={quantity >= maxSelectableQty}
                        onClick={() =>
                          setQuantity((q) => Math.min(maxSelectableQty, q + 1))
                        }
                        aria-label="Increase quantity"
                        className="inline-flex h-11 w-11 items-center justify-center text-fg transition-colors hover:bg-panel-alt disabled:opacity-40 cursor-pointer"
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
                        Add to Bag — {formatPrice(unitPrice * quantity)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSaved(product.id)}
                      aria-label={
                        isSaved(product.id)
                          ? 'Remove from wishlist'
                          : 'Save to wishlist'
                      }
                      title={isSaved(product.id) ? 'Saved in wishlist' : 'Save for later'}
                      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                        isSaved(product.id)
                          ? 'border-accent-gold bg-accent-gold/10 text-accent-gold'
                          : 'border-frame bg-panel text-fg hover:border-accent-gold hover:text-accent-gold'
                      }`}
                    >
                      <Heart
                        className={`h-4 w-4 ${isSaved(product.id) ? 'fill-[#d4af5a]' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  {onBuyNow && (
                    <button
                      type="button"
                      onClick={handleBuyNow}
                      className="mt-2.5 min-h-[46px] w-full rounded-md bg-cta px-6 py-3 text-sm font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
                    >
                      <span className="tabular-nums">
                        Buy Now &amp; Go to Checkout — {formatPrice(unitPrice * quantity)}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {relatedProducts.length > 0 && (
          <div className="border-t border-frame bg-panel/30 px-6 py-5 lg:px-8">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-serif text-xl font-semibold text-fg">
                You May Also Like
              </h3>
              <span className="text-[11px] text-fg-muted">
                Pair items together to save on checkout
              </span>
            </div>
            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {relatedProducts.map((rel) => {
                const relPricing = resolveDiscountedPrice(rel.price, rel, discounts);
                return (
                  <div
                    key={rel.id}
                    className="flex flex-col justify-between gap-2.5 rounded-lg border border-frame bg-panel p-3"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct?.(rel)}
                      className="flex items-start gap-2.5 text-left cursor-pointer"
                    >
                      <div className="h-14 w-16 shrink-0 overflow-hidden rounded border border-frame bg-canvas">
                        {rel.image ? (
                          <img
                            src={rel.image}
                            alt={rel.imageAlt || rel.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ProductVisual product={rel} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold text-fg hover:text-accent-gold">
                          {rel.name}
                        </p>
                        <p className="mt-0.5 text-[11px] font-bold text-accent-gold tabular-nums">
                          {formatPrice(relPricing.finalPrice)}
                        </p>
                      </div>
                    </button>
                    {onQuickAdd && (
                      <button
                        type="button"
                        onClick={() => onQuickAdd(rel)}
                        className="inline-flex min-h-[32px] w-full items-center justify-center gap-1 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-2.5 py-1 text-[11px] font-semibold text-accent-gold hover:bg-accent-gold/20 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Add to Bag</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Customer Reviews Section */}
        <div
          ref={reviewSectionRef}
          className="border-t border-frame bg-panel/40 px-6 py-6 lg:px-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl font-semibold text-fg">
                Customer Reviews
              </h3>
              <p className="text-xs text-fg-muted">
                {productReviews.length === 0
                  ? 'No live reviews yet. Only customers who have bought this item can submit reviews.'
                  : `${averageRating.toFixed(1)} out of 5 based on ${productReviews.length} ${
                      productReviews.length === 1 ? 'review' : 'reviews'
                    }`}
              </p>
            </div>
            {verifiedOrderRef && !showReviewForm && (
              <button
                type="button"
                onClick={() => setShowReviewForm(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-accent-gold/70 bg-accent-gold/10 px-4 py-1.5 text-xs font-semibold text-accent-gold transition-colors hover:bg-accent-gold/20 cursor-pointer"
              >
                <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>
                  {submittedCount > 0 ? 'Write Another Review' : 'Write a Review'}
                </span>
              </button>
            )}
          </div>

          {!verifiedOrderRef && (
            <div className="mt-4 rounded-lg border border-frame bg-panel p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock
                    className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                    aria-hidden="true"
                  />
                  <div className="text-xs leading-relaxed text-fg-muted">
                    <p className="font-semibold text-fg">
                      Verified Buyers Only
                    </p>
                    <p className="mt-0.5">
                      Purchase this item first to unlock unlimited reviews. Already
                      bought it? Verify your purchase below.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowVerifyForm((v) => !v);
                      setVerifyError(null);
                    }}
                    className="min-h-[36px] rounded-md border border-accent-gold/60 bg-accent-gold/10 px-3.5 py-1.5 text-xs font-semibold text-accent-gold hover:bg-accent-gold/20 cursor-pointer"
                  >
                    Verify with Order Ref
                  </button>
                  {onOpenOrders && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenOrders();
                      }}
                      className="min-h-[36px] rounded-md border border-frame bg-canvas px-3.5 py-1.5 text-xs font-semibold text-fg hover:border-accent-gold cursor-pointer"
                    >
                      Sign in to My Purchases
                    </button>
                  )}
                </div>
              </div>

              {showVerifyForm && (
                <form
                  onSubmit={(e) => void handleVerifyPurchase(e)}
                  className="mt-4 space-y-3 border-t border-frame pt-3.5"
                >
                  {verifyError && (
                    <p role="alert" className="text-xs text-red-400">
                      {verifyError}
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="verify-order-ref"
                        className="block text-[11px] font-semibold text-fg"
                      >
                        Order Reference
                      </label>
                      <input
                        id="verify-order-ref"
                        type="text"
                        required
                        value={verifyRefInput}
                        onChange={(e) => setVerifyRefInput(e.target.value)}
                        placeholder="e.g. VFZ-1735..."
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 font-mono text-xs text-fg focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="verify-order-email"
                        className="block text-[11px] font-semibold text-fg"
                      >
                        Checkout Email
                      </label>
                      <input
                        id="verify-order-email"
                        type="email"
                        required
                        value={verifyEmailInput}
                        onChange={(e) => setVerifyEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowVerifyForm(false)}
                      className="min-h-[34px] rounded-md border border-frame bg-panel-alt px-3 py-1 text-xs text-fg-muted hover:text-fg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={verifyingPurchase}
                      className="min-h-[34px] rounded-md bg-cta px-4 py-1 text-xs font-semibold text-cta-ink hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
                    >
                      {verifyingPurchase ? 'Checking Order...' : 'Unlock Reviews'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {verifiedOrderRef && submittedCount > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-4 py-3 text-xs text-fg">
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                  aria-hidden="true"
                />
                <span>
                  Thank you! {submittedCount === 1 ? 'Your review has' : `${submittedCount} reviews have`}{' '}
                  been saved with your verified order and will appear publicly once
                  approved in Admin → Reviews.
                </span>
              </div>
              {!showReviewForm && (
                <button
                  type="button"
                  onClick={() => setShowReviewForm(true)}
                  className="shrink-0 rounded-md bg-cta px-3 py-1.5 text-[11px] font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
                >
                  Add Another Review
                </button>
              )}
            </div>
          )}

          {verifiedOrderRef && showReviewForm && (
            <form
              onSubmit={(e) => void handleSubmitReview(e)}
              className="mt-4 space-y-3 rounded-lg border border-accent-gold/40 bg-panel p-4"
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded border border-accent-gold/50 bg-accent-gold/10 px-2 py-0.5 font-semibold text-accent-gold">
                  <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                  <span>Verified Buyer</span>
                </span>
                <span className="font-mono text-fg-muted">
                  Order {verifiedOrderRef}
                </span>
              </div>
              {reviewError && (
                <p role="alert" className="text-xs text-red-400">
                  {reviewError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <div className="min-w-[200px] flex-1">
                  <label
                    htmlFor="review-author-name"
                    className="block text-xs font-semibold text-fg"
                  >
                    Your Name
                  </label>
                  <input
                    id="review-author-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="e.g. Chinedu O."
                    className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold text-fg">
                    Star Rating
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((starNum) => (
                      <button
                        key={starNum}
                        type="button"
                        onClick={() => setRating(starNum)}
                        aria-label={`Rate ${starNum} star${starNum === 1 ? '' : 's'}`}
                        className="p-0.5 cursor-pointer"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            starNum <= rating
                              ? 'fill-[#d4af5a] text-[#d4af5a]'
                              : 'text-frame'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label
                  htmlFor="review-comment"
                  className="block text-xs font-semibold text-fg"
                >
                  Your Review
                </label>
                <textarea
                  id="review-comment"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={800}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share what you liked or how helpful this product was..."
                  className="mt-1 w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReviewForm(false)}
                  className="min-h-[36px] rounded-md border border-frame bg-panel-alt px-3.5 py-1.5 text-xs text-fg-muted hover:text-fg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="min-h-[36px] rounded-md bg-cta px-4 py-1.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
              <p className="text-[11px] text-fg-muted">
                No email address is stored or shown publicly. As a verified buyer,
                you can add as many reviews as you like.
              </p>
            </form>
          )}

          {productReviews.length > 0 && (
            <div className="mt-5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-[11px] text-fg-muted">
                  Swipe or use arrows to browse ({productReviews.length}{' '}
                  {productReviews.length === 1 ? 'review' : 'reviews'})
                </p>
                {productReviews.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        reviewTrackRef.current?.scrollBy({
                          left: -300,
                          behavior: 'smooth',
                        })
                      }
                      aria-label="Scroll reviews left"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-frame bg-panel text-fg hover:border-accent-gold hover:text-accent-gold cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewTrackRef.current?.scrollBy({
                          left: 300,
                          behavior: 'smooth',
                        })
                      }
                      aria-label="Scroll reviews right"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-frame bg-panel text-fg hover:border-accent-gold hover:text-accent-gold cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              <div
                ref={reviewTrackRef}
                className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth"
              >
                {productReviews.slice(0, visibleReviewLimit).map((rev) => {
                  const isExpanded = Boolean(expandedReviewIds[rev.id]);
                  const isLong = rev.comment.length > 140;
                  return (
                    <article
                      key={rev.id}
                      className="flex w-[265px] shrink-0 snap-start flex-col justify-between rounded-lg border border-frame bg-panel p-4 sm:w-[290px]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`h-3 w-3 ${
                                  n <= rev.rating
                                    ? 'fill-[#d4af5a] text-[#d4af5a]'
                                    : 'text-frame'
                                }`}
                              />
                            ))}
                          </div>
                          {rev.createdAt && (
                            <span className="text-[10px] text-fg-muted">
                              {rev.createdAt}
                            </span>
                          )}
                        </div>
                        <p
                          className={`mt-2 text-xs leading-relaxed text-fg ${
                            isExpanded ? '' : 'line-clamp-4'
                          }`}
                        >
                          {rev.comment}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedReviewIds((prev) => ({
                                ...prev,
                                [rev.id]: !prev[rev.id],
                              }))
                            }
                            className="mt-1 text-[11px] font-semibold text-accent-gold hover:underline cursor-pointer"
                          >
                            {isExpanded ? 'Show less' : 'Read more'}
                          </button>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-frame/60 pt-2.5 text-[11px] text-fg-muted">
                        <span className="truncate font-semibold text-fg">
                          {rev.authorName}
                        </span>
                        {rev.verified && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-accent-gold/50 bg-accent-gold/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent-gold">
                            <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                            <span>Verified Buyer</span>
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}

                {productReviews.length > visibleReviewLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleReviewLimit((n) => n + 12)}
                    className="flex w-[160px] shrink-0 snap-start flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-accent-gold/60 bg-accent-gold/5 p-4 text-xs font-semibold text-accent-gold hover:bg-accent-gold/15 cursor-pointer"
                  >
                    <span>Load more</span>
                    <span className="text-[11px] font-normal text-fg-muted tabular-nums">
                      ({productReviews.length - visibleReviewLimit} left)
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

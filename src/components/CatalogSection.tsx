import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, ArrowUpRight, ChevronDown, Heart, Star, Tag } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useWishlist } from '../contexts/WishlistContext';
import { CATEGORIES, formatNaira } from '../data/catalog';
import {
  formatDiscountBadge,
  formatDiscountScopeLabel,
  resolveDiscountedPrice,
} from '../lib/pricing';
import type {
  DiscountRule,
  Product,
  ProductCategory,
  ProductReview,
} from '../types/store';
import { ProductVisual } from './ProductVisual';
import { Reveal } from './Reveal';

type SortOption = 'featured' | 'low' | 'high';
const PAGE_SIZE = 12;

interface CatalogSectionProps {
  products: Product[];
  discounts?: DiscountRule[];
  reviews?: ProductReview[];
  loading?: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => boolean | void;
}

export function CatalogSection({
  products,
  discounts = [],
  reviews = [],
  loading = false,
  onSelectProduct,
  onQuickAdd,
}: CatalogSectionProps) {
  const { formatPrice, isConverted, currency } = useCurrency();
  const { isSaved, toggleSaved } = useWishlist();
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const bannerDiscounts = useMemo(
    () => discounts.filter((d) => d.active && d.showBanner),
    [discounts]
  );

  const ratingsByProduct = useMemo(() => {
    const sums = new Map<string, { total: number; count: number }>();
    for (const rev of reviews) {
      if (rev.status !== 'approved') continue;
      const cur = sums.get(rev.productId) ?? { total: 0, count: 0 };
      cur.total += rev.rating;
      cur.count += 1;
      sums.set(rev.productId, cur);
    }
    const result: Record<string, { avg: number; count: number }> = {};
    for (const [pid, { total, count }] of sums.entries()) {
      result[pid] = { avg: total / count, count };
    }
    return result;
  }, [reviews]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [activeCategory, searchQuery, sortBy]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((item) => {
      const matchesCategory =
        activeCategory === 'All' || item.category === activeCategory;
      const matchesSearch =
        !q ||
        `${item.name} ${item.shortDescription} ${item.category} ${item.accessionCode}`
          .toLowerCase()
          .includes(q);
      return matchesCategory && matchesSearch;
    });

    if (sortBy === 'low') {
      return [...filtered].sort(
        (a, b) =>
          resolveDiscountedPrice(a.price, a, discounts).finalPrice -
          resolveDiscountedPrice(b.price, b, discounts).finalPrice
      );
    }
    if (sortBy === 'high') {
      return [...filtered].sort(
        (a, b) =>
          resolveDiscountedPrice(b.price, b, discounts).finalPrice -
          resolveDiscountedPrice(a.price, a, discounts).finalPrice
      );
    }
    return filtered;
  }, [products, activeCategory, searchQuery, sortBy, discounts]);

  const paginatedProducts = useMemo(
    () => visibleProducts.slice(0, visibleLimit),
    [visibleProducts, visibleLimit]
  );
  const remainingCount = Math.max(0, visibleProducts.length - paginatedProducts.length);

  const handleQuickAdd = (product: Product) => {
    const added = onQuickAdd(product);
    if (added === false) return;
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((current) => (current === product.id ? null : current));
    }, 1200);
  };

  return (
    <section
      id="collection"
      className="border-b border-frame bg-canvas py-16 text-fg transition-colors duration-300 lg:py-22"
    >
      <div className="mx-auto max-w-[1200px] px-6 lg:px-8">
        <Reveal>
          <div className="flex flex-col justify-between gap-4 border-b border-frame pb-6 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-accent-blue uppercase">
                Curated Collection
              </p>
              <h2 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                Archive &amp; Storefront
              </h2>
            </div>
            <p className="text-sm text-fg-muted tabular-nums">
              {loading
                ? 'Loading catalog...'
                : `Showing ${paginatedProducts.length} of ${visibleProducts.length} matching items`}
            </p>
          </div>
        </Reveal>

        {bannerDiscounts.length > 0 && (
          <Reveal delayMs={40}>
            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              {bannerDiscounts.map((rule) => (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-accent-gold bg-panel p-5 shadow-md"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                      <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-gold">
                        Limited Offer
                      </span>
                    </div>
                    <h3 className="mt-1 font-serif text-2xl font-bold text-fg">
                      {rule.label}
                    </h3>
                    {rule.note && (
                      <p className="mt-0.5 text-xs text-fg-muted">{rule.note}</p>
                    )}
                    <p className="mt-1.5 text-xs font-medium text-fg-muted">
                      On:{' '}
                      <strong className="text-fg">
                        {formatDiscountScopeLabel(rule, products)}
                      </strong>
                    </p>
                  </div>
                  <div className="shrink-0 rounded-lg bg-accent-gold px-4 py-2.5 text-center text-[#0b1c36]">
                    <p className="text-2xl font-extrabold leading-none tracking-tight tabular-nums">
                      {formatDiscountBadge(rule)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        )}

        <Reveal delayMs={60}>
          <div
            id="categories"
            className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
          >
            <div
              role="tablist"
              aria-label="Filter by category"
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-frame bg-panel p-1"
            >
              {CATEGORIES.map((category) => {
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveCategory(category)}
                    className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue ${
                      isActive
                        ? 'bg-cta text-cta-ink shadow-sm'
                        : 'text-fg-muted hover:bg-panel-alt hover:text-fg'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search catalog..."
                  aria-label="Search catalog products"
                  className="min-h-[42px] w-full rounded-md border border-frame bg-panel py-2 pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted/70 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort products"
                className="min-h-[42px] rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              >
                <option value="featured">Sort: Featured</option>
                <option value="low">Price: Low to High</option>
                <option value="high">Price: High to Low</option>
              </select>
            </div>
          </div>
        </Reveal>

        {visibleProducts.length === 0 ? (
          <div className="mt-10 rounded-lg border border-frame bg-panel px-6 py-16 text-center">
            <p className="font-serif text-2xl font-medium text-fg">
              No matching entries in the archive.
            </p>
            <p className="mt-2 text-sm text-fg-muted">
              Try clearing your search term or switching back to all categories.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setSearchQuery('');
              }}
              className="mt-6 min-h-[40px] rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors duration-150 hover:border-accent-gold hover:text-accent-gold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {paginatedProducts.map((product, index) => {
              const wasAdded = justAddedId === product.id;
              const pricing = resolveDiscountedPrice(product.price, product, discounts);
              const hasBonusEdition = product.variants.some((v) => v.priceDelta > 0);
              const stockQty =
                typeof product.stockQty === 'number' ? product.stockQty : -1;
              const isSoldOut = stockQty === 0;
              const isLowStock = stockQty >= 1 && stockQty <= 5;
              const ratingSummary = ratingsByProduct[product.id];
              return (
                <Reveal key={product.id} delayMs={Math.min((index % PAGE_SIZE) * 50, 240)}>
                  <article className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-frame bg-panel transition-all duration-300 ease-out hover:-translate-y-1 hover:border-accent-gold hover:shadow-xl">
                    <div
                      aria-hidden="true"
                      className="h-[2px] w-full bg-transparent transition-all duration-300 group-hover:bg-gradient-to-r group-hover:from-accent-gold group-hover:to-accent-blue"
                    />

                    {isSoldOut ? (
                      <div className="absolute left-3 top-3 z-10 rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white shadow-md">
                        Sold Out
                      </div>
                    ) : pricing.savings > 0 ? (
                      <div className="absolute left-3 top-3 z-10 rounded-md bg-accent-gold px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-[#0b1c36] shadow-md tabular-nums">
                        {pricing.badgeLabel}
                      </div>
                    ) : null}

                    <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleSaved(product.id)}
                        aria-label={
                          isSaved(product.id)
                            ? `Remove ${product.name} from wishlist`
                            : `Save ${product.name} to wishlist`
                        }
                        title={isSaved(product.id) ? 'Saved in wishlist' : 'Save for later'}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-frame/80 bg-canvas/85 text-fg shadow-md backdrop-blur-xs transition-colors hover:border-accent-gold cursor-pointer"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            isSaved(product.id)
                              ? 'fill-[#d4af5a] text-[#d4af5a]'
                              : 'text-fg'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {!isSoldOut && isLowStock && (
                        <div className="rounded-md border border-amber-500/70 bg-amber-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-200 shadow-md tabular-nums">
                          Only {stockQty} left
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue cursor-pointer"
                    >
                      <ProductVisual product={product} />
                    </button>

                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                        <span className="font-medium uppercase tracking-wider text-accent-blue">
                          {product.category}
                        </span>
                        <span className="font-mono text-[11px] text-accent-gold">
                          {product.accessionCode}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="mt-2.5 flex items-start justify-between gap-2 text-left group/title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue cursor-pointer"
                      >
                        <h3 className="font-serif text-2xl font-semibold leading-snug text-fg transition-colors group-hover/title:text-accent-gold">
                          {product.name}
                        </h3>
                        <ArrowUpRight
                          className="mt-1.5 h-4 w-4 shrink-0 text-fg-muted transition-transform duration-200 group-hover/title:translate-x-0.5 group-hover/title:-translate-y-0.5 group-hover/title:text-accent-gold"
                          aria-hidden="true"
                        />
                      </button>

                      <p className="mt-2 pb-4 text-sm leading-relaxed text-fg-muted">
                        {product.shortDescription}
                      </p>

                      {ratingSummary && ratingSummary.count > 0 && (
                        <div className="mb-4 flex items-center gap-1.5 text-xs">
                          <Star
                            className="h-3.5 w-3.5 fill-[#d4af5a] text-[#d4af5a]"
                            aria-hidden="true"
                          />
                          <span className="font-bold text-fg tabular-nums">
                            {ratingSummary.avg.toFixed(1)}
                          </span>
                          <span className="text-fg-muted tabular-nums">
                            ({ratingSummary.count}{' '}
                            {ratingSummary.count === 1 ? 'review' : 'reviews'})
                          </span>
                        </div>
                      )}

                      <div className="mt-auto flex items-center justify-between gap-4 border-t border-frame pt-4">
                        <div>
                          <span className="block text-[11px] text-fg-muted">
                            {product.fulfillment === 'physical'
                              ? 'Physical dispatch'
                              : hasBonusEdition
                                ? 'Digital · +bonus edition'
                                : 'Digital access'}
                          </span>
                          {pricing.savings > 0 ? (
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-lg font-extrabold text-accent-gold tabular-nums">
                                {formatPrice(pricing.finalPrice)}
                              </span>
                              <span className="text-xs text-fg-muted line-through tabular-nums">
                                {formatPrice(pricing.regularPrice)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-base font-bold text-fg tabular-nums">
                              {formatPrice(product.price)}
                            </span>
                          )}
                          {isConverted && (
                            <span className="block text-[10px] text-fg-muted tabular-nums">
                              Est. {currency} · {formatNaira(pricing.finalPrice)}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isSoldOut}
                          onClick={() => handleQuickAdd(product)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue ${
                            isSoldOut
                              ? 'border border-frame bg-panel-alt text-fg-muted cursor-not-allowed'
                              : wasAdded
                                ? 'bg-accent-blue text-white active:scale-[0.97] cursor-pointer'
                                : 'bg-cta text-cta-ink hover:bg-cta-hover active:scale-[0.97] cursor-pointer'
                          }`}
                        >
                          {!isSoldOut && (
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isSoldOut
                              ? 'Sold Out'
                              : wasAdded
                                ? 'Added'
                                : 'Add to Bag'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
          {remainingCount > 0 && (
            <div className="mt-10 flex flex-col items-center gap-3 text-center">
              <p className="text-xs text-fg-muted tabular-nums">
                Showing {paginatedProducts.length} of {visibleProducts.length} items
              </p>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-frame bg-panel px-6 py-2.5 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold cursor-pointer"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>
                  Load More ({Math.min(remainingCount, PAGE_SIZE)} of {remainingCount} remaining)
                </span>
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </section>
  );
}

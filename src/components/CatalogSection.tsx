import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, ArrowUpRight, ChevronDown } from 'lucide-react';
import { CATEGORIES, formatNaira } from '../data/catalog';
import type { Product, ProductCategory } from '../types/store';
import { ProductVisual } from './ProductVisual';
import { Reveal } from './Reveal';

type SortOption = 'featured' | 'low' | 'high';
const PAGE_SIZE = 12;

interface CatalogSectionProps {
  products: Product[];
  loading?: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
}

export function CatalogSection({
  products,
  loading = false,
  onSelectProduct,
  onQuickAdd,
}: CatalogSectionProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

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
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'high') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    return filtered;
  }, [products, activeCategory, searchQuery, sortBy]);

  const paginatedProducts = useMemo(
    () => visibleProducts.slice(0, visibleLimit),
    [visibleProducts, visibleLimit]
  );
  const remainingCount = Math.max(0, visibleProducts.length - paginatedProducts.length);

  const handleQuickAdd = (product: Product) => {
    onQuickAdd(product);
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
              return (
                <Reveal key={product.id} delayMs={Math.min((index % PAGE_SIZE) * 50, 240)}>
                  <article className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-frame bg-panel transition-all duration-300 ease-out hover:-translate-y-1 hover:border-accent-gold hover:shadow-xl">
                    <div
                      aria-hidden="true"
                      className="h-[2px] w-full bg-transparent transition-all duration-300 group-hover:bg-gradient-to-r group-hover:from-accent-gold group-hover:to-accent-blue"
                    />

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

                      <p className="mt-2 pb-5 text-sm leading-relaxed text-fg-muted">
                        {product.shortDescription}
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-4 border-t border-frame pt-4">
                        <div>
                          <span className="block text-[11px] text-fg-muted">
                            {product.fulfillment === 'physical'
                              ? 'Physical dispatch'
                              : 'Digital access'}
                          </span>
                          <span className="text-base font-semibold text-fg tabular-nums">
                            {formatNaira(product.price)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleQuickAdd(product)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue ${
                            wasAdded
                              ? 'bg-accent-blue text-white'
                              : 'bg-cta text-cta-ink hover:bg-cta-hover'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{wasAdded ? 'Added' : 'Add to Bag'}</span>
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

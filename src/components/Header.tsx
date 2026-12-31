import { Heart, History, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useWishlist } from '../contexts/WishlistContext';
import type { ThemeId } from '../hooks/useTheme';
import type { DisplayCurrency } from '../types/store';
import { BrandMark } from './BrandMark';
import { ThemeSwitcher } from './ThemeSwitcher';

interface HeaderProps {
  bagCount: number;
  activeView: 'store' | 'checkout' | 'admin' | 'orders' | 'policies' | 'sell';
  theme: ThemeId;
  onChangeTheme: (next: ThemeId) => void;
  onOpenBag: () => void;
  onOpenWishlist: () => void;
  onNavigateStore: (sectionId?: string) => void;
  onOpenCheckout: () => void;
  onOpenOrders: () => void;
  onOpenSell: () => void;
  onOpenAdmin: () => void;
}

export function Header({
  bagCount,
  activeView,
  theme,
  onChangeTheme,
  onOpenBag,
  onOpenWishlist,
  onNavigateStore,
  onOpenCheckout,
  onOpenOrders,
  onOpenSell,
  onOpenAdmin,
}: HeaderProps) {
  const { currency, setCurrency, currencyOptions } = useCurrency();
  const { savedCount } = useWishlist();
  return (
    <header className="header-glass sticky top-0 z-40 border-b border-frame backdrop-blur-md transition-colors duration-300">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-2 px-3.5 sm:gap-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onNavigateStore()}
          className="inline-flex min-w-0 shrink-0 items-center gap-2 text-left whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold"
        >
          <BrandMark size={28} />
          <span className="flex flex-col leading-none sm:flex-row sm:items-baseline sm:gap-1.5">
            <span className="font-serif text-[15px] font-semibold tracking-wide text-fg sm:text-xl">
              VANFIREZ
            </span>
            <span className="mt-0.5 font-sans text-[8.5px] font-semibold tracking-[0.22em] text-accent-gold uppercase sm:mt-0 sm:text-[11px] sm:tracking-[0.22em]">
              MUSEUM
            </span>
          </span>
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-fg-muted"
        >
          <button
            type="button"
            onClick={() => onNavigateStore('collection')}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold ${
              activeView === 'store'
                ? 'text-fg underline decoration-accent-gold decoration-2 underline-offset-[6px]'
                : ''
            }`}
          >
            Collection
          </button>
          <button
            type="button"
            onClick={() => onNavigateStore('division')}
            className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold"
          >
            Division
          </button>
          <button
            type="button"
            onClick={onOpenCheckout}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold ${
              activeView === 'checkout'
                ? 'font-semibold text-accent-gold underline decoration-accent-gold decoration-2 underline-offset-[6px]'
                : ''
            }`}
          >
            Checkout
          </button>
          <button
            type="button"
            onClick={onOpenOrders}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold ${
              activeView === 'orders'
                ? 'font-semibold text-accent-gold underline decoration-accent-gold decoration-2 underline-offset-[6px]'
                : ''
            }`}
          >
            My Purchases
          </button>
          <button
            type="button"
            onClick={onOpenSell}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold ${
              activeView === 'sell'
                ? 'font-semibold text-accent-gold underline decoration-accent-gold decoration-2 underline-offset-[6px]'
                : ''
            }`}
          >
            Sell Digital
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-gold ${
              activeView === 'admin'
                ? 'font-semibold text-accent-gold underline decoration-accent-gold decoration-2 underline-offset-[6px]'
                : ''
            }`}
          >
            Admin Catalog
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
            aria-label="Display currency"
            title="Prices shown as estimates — checkout is always charged in NGN (₦)"
            className="min-h-[38px] rounded-md border border-frame bg-panel px-2 py-1 text-[11px] font-semibold text-fg transition-colors hover:border-accent-gold focus:border-accent-gold focus:outline-none cursor-pointer sm:min-h-[40px] sm:px-2.5 sm:text-xs"
          >
            {currencyOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <ThemeSwitcher
            theme={theme}
            onChangeTheme={onChangeTheme}
            placement="header"
          />
          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label={`Open saved wishlist with ${savedCount} items`}
            title="Saved items (Wishlist)"
            className="relative inline-flex h-[38px] w-[38px] items-center justify-center rounded-md border border-frame bg-panel text-fg transition-colors hover:border-accent-gold hover:text-accent-gold shrink-0 sm:h-[40px] sm:w-[40px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold"
          >
            <Heart
              className={`h-4 w-4 ${savedCount > 0 ? 'fill-[#d4af5a] text-[#d4af5a]' : ''}`}
              aria-hidden="true"
            />
            {savedCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-gold px-1 text-[10px] font-bold text-[#0b1c36] tabular-nums">
                {savedCount > 99 ? '99+' : savedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenBag}
            aria-label={`Open shopping bag with ${bagCount} items`}
            className="hidden md:inline-flex min-h-[40px] items-center gap-2 rounded-md bg-cta px-3.5 py-2 text-xs font-semibold tracking-wide text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">Bag ({bagCount})</span>
          </button>
        </div>
      </div>

      {/* Clean labeled mobile navigation bar with Bag between My Purchases and Admin */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between gap-1 border-t border-frame/70 bg-panel/60 px-1.5 py-1.5 text-[10.5px] min-[380px]:px-2 min-[380px]:text-[11px] font-semibold"
      >
        <button
          type="button"
          onClick={() => onNavigateStore('collection')}
          className={`inline-flex min-h-[34px] items-center justify-center rounded-md px-1 min-[380px]:px-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeView === 'store'
              ? 'text-accent-gold'
              : 'text-fg-muted hover:text-fg'
          }`}
        >
          Collection
        </button>
        <button
          type="button"
          onClick={onOpenOrders}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md px-1 min-[380px]:px-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeView === 'orders'
              ? 'bg-panel-alt text-accent-gold'
              : 'text-fg hover:text-accent-gold'
          }`}
        >
          <History className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
          <span>My Purchases</span>
        </button>
        <button
          type="button"
          onClick={onOpenBag}
          aria-label={`Open shopping bag with ${bagCount} items`}
          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md bg-cta px-2 min-[380px]:px-2.5 text-cta-ink whitespace-nowrap shrink-0 transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
        >
          <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">Bag ({bagCount})</span>
        </button>
        <button
          type="button"
          onClick={onOpenAdmin}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md px-1 min-[380px]:px-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeView === 'admin'
              ? 'bg-panel-alt text-accent-gold'
              : 'text-fg-muted hover:text-accent-gold'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
          <span>Admin</span>
        </button>
      </nav>
    </header>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  isSignInWithEmailLink,
  onAuthStateChanged,
  signInWithEmailLink,
  type User,
} from 'firebase/auth';
import { AdminCatalog } from './components/AdminCatalog';
import { BagDrawer } from './components/BagDrawer';
import { CatalogSection } from './components/CatalogSection';
import { CheckoutSection } from './components/CheckoutSection';
import { DivisionSection } from './components/DivisionSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { OfflineBanner } from './components/OfflineBanner';
import {
  EMAIL_SIGNIN_TARGET_KEY,
  OrderHistoryPage,
} from './components/OrderHistoryPage';
import { PoliciesPage } from './components/PoliciesPage';
import { PreviewExportButton } from './components/PreviewExportButton';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SellDigitalPage } from './components/SellDigitalPage';
import { WishlistDrawer } from './components/WishlistDrawer';
import { CurrencyProvider } from './contexts/CurrencyContext';
import { useWishlist, WishlistProvider } from './contexts/WishlistContext';
import { PRODUCTS as STARTER_PRODUCTS } from './data/catalog';
import { useTheme } from './hooks/useTheme';
import {
  checkAdminAccess,
  fetchActiveDiscounts,
  fetchApprovedReviews,
  fetchDeliverySettings,
  fetchPublishedProducts,
  fetchStorePolicies,
} from './lib/catalogService';
import { DEFAULT_STORE_POLICIES } from './lib/defaultPolicies';
import { auth } from './lib/firebase';
import {
  DEFAULT_DELIVERY_SETTINGS,
  resolveDiscountedPrice,
} from './lib/pricing';
import type {
  CartItem,
  DeliverySettings,
  DiscountRule,
  OrderReceipt,
  Product,
  ProductReview,
  StorePolicies,
} from './types/store';

const BAG_STORAGE_KEY = 'vanfirez_museum_bag_v2';
const RECEIPT_STORAGE_KEY = 'vanfirez_museum_last_receipt_v1';
const VERIFIED_PURCHASES_KEY = 'vanfirez_verified_purchases_v1';
export const EMAIL_SIGNIN_STORAGE_KEY = 'vanfirez_email_signin_v1';

export default function App() {
  const { theme, setTheme } = useTheme();
  const [bagItems, setBagItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(BAG_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved) as CartItem[];
      return Array.isArray(parsed)
        ? parsed.filter((item) => typeof item.productId === 'string')
        : [];
    } catch {
      return [];
    }
  });

  const [lastReceipt, setLastReceipt] = useState<OrderReceipt | null>(() => {
    try {
      const saved = localStorage.getItem(RECEIPT_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as OrderReceipt) : null;
    } catch {
      return null;
    }
  });

  const [catalogProducts, setCatalogProducts] =
    useState<Product[]>(STARTER_PRODUCTS);
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings>(
    DEFAULT_DELIVERY_SETTINGS
  );
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [policies, setPolicies] = useState<StorePolicies>({
    ...DEFAULT_STORE_POLICIES,
  });
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [activeView, setActiveView] = useState<
    'store' | 'checkout' | 'admin' | 'orders' | 'policies' | 'sell'
  >(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      window.location.hash === '#checkout' ||
      params.has('flw_callback') ||
      params.has('tx_ref') ||
      params.has('transaction_id')
    ) {
      return 'checkout';
    }
    if (window.location.hash === '#orders' || params.get('view') === 'orders') {
      return 'orders';
    }
    if (window.location.hash === '#sell' || params.get('view') === 'sell') {
      return 'sell';
    }
    if (window.location.hash === '#policies') {
      return 'policies';
    }
    if (window.location.hash === '#admin') {
      return 'admin';
    }
    return 'store';
  });
  const [isBagOpen, setIsBagOpen] = useState(false);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [openReviewOnLoad, setOpenReviewOnLoad] = useState(false);
  const [verifiedPurchases, setVerifiedPurchases] = useState<
    Record<string, string>
  >(() => {
    try {
      const raw = localStorage.getItem(VERIFIED_PURCHASES_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const clean: Record<string, string> = {};
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && /^VFZ-[A-Z0-9-]+$/.test(v)) {
            clean[k] = v;
          }
        }
      }
      return clean;
    } catch {
      return {};
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [pendingEmailLink, setPendingEmailLink] = useState(false);
  const [emailLinkError, setEmailLinkError] = useState<string | null>(null);

  const loadStorefrontCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [
        liveProducts,
        liveDiscounts,
        liveDelivery,
        liveReviews,
        livePolicies,
      ] = await Promise.all([
        fetchPublishedProducts(),
        fetchActiveDiscounts().catch(() => [] as DiscountRule[]),
        fetchDeliverySettings().catch(() => DEFAULT_DELIVERY_SETTINGS),
        fetchApprovedReviews().catch(() => [] as ProductReview[]),
        fetchStorePolicies().catch(() => ({ ...DEFAULT_STORE_POLICIES })),
      ]);
      if (liveProducts.length > 0) {
        setCatalogProducts(liveProducts);
      } else {
        setCatalogProducts(STARTER_PRODUCTS);
      }
      setDiscounts(liveDiscounts);
      setDeliverySettings(liveDelivery);
      setReviews(liveReviews);
      setPolicies(livePolicies);
    } catch {
      setCatalogProducts(STARTER_PRODUCTS);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStorefrontCatalog();
  }, [loadStorefrontCatalog]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdmin(false);
        setIsSuperAdmin(false);
        setCheckingAccess(false);
        return;
      }

      setCheckingAccess(true);
      try {
        const access = await checkAdminAccess(nextUser);
        setIsAdmin(access.isAdmin);
        setIsSuperAdmin(access.isSuperAdmin);
      } catch {
        setIsAdmin(false);
        setIsSuperAdmin(false);
      } finally {
        setCheckingAccess(false);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const currentUrl = window.location.href;
    if (!isSignInWithEmailLink(auth, currentUrl)) return;

    const params = new URLSearchParams(window.location.search);
    let storedTarget: string | null = null;
    try {
      storedTarget = window.localStorage.getItem(EMAIL_SIGNIN_TARGET_KEY);
    } catch {
      storedTarget = null;
    }
    const targetView: 'admin' | 'orders' | 'sell' =
      params.get('view') === 'sell' ||
      window.location.hash === '#sell' ||
      storedTarget === 'sell'
        ? 'sell'
        : params.get('view') === 'orders' ||
            window.location.hash === '#orders' ||
            storedTarget === 'orders'
          ? 'orders'
          : 'admin';

    setActiveView(targetView);
    let savedEmail: string | null = null;
    try {
      savedEmail = window.localStorage.getItem(EMAIL_SIGNIN_STORAGE_KEY);
    } catch {
      savedEmail = null;
    }

    if (!savedEmail) {
      setPendingEmailLink(true);
      return;
    }

    if (targetView === 'admin') setCheckingAccess(true);
    signInWithEmailLink(auth, savedEmail, currentUrl)
      .then(() => {
        try {
          window.localStorage.removeItem(EMAIL_SIGNIN_STORAGE_KEY);
          window.localStorage.removeItem(EMAIL_SIGNIN_TARGET_KEY);
        } catch {
          // Ignore storage error
        }
        setPendingEmailLink(false);
        setEmailLinkError(null);
        window.history.replaceState({}, '', `${window.location.pathname}#${targetView}`);
      })
      .catch((err: unknown) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        setPendingEmailLink(false);
        setEmailLinkError(
          code === 'auth/invalid-action-code' || code === 'auth/expired-action-code'
            ? `This sign-in link has expired or was already used. Request a fresh link below. [${code}]`
            : `Could not finish email sign-in${code ? ` [${code}]` : ''}. Please request a new link below.`
        );
        setCheckingAccess(false);
        window.history.replaceState({}, '', `${window.location.pathname}#${targetView}`);
      });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') setActiveView('admin');
      else if (window.location.hash === '#orders') setActiveView('orders');
      else if (window.location.hash === '#sell') setActiveView('sell');
      else if (window.location.hash === '#policies') setActiveView('policies');
      else if (window.location.hash === '#checkout') setActiveView('checkout');
      else setActiveView('store');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(bagItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [bagItems]);

  useEffect(() => {
    try {
      if (lastReceipt) {
        localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(lastReceipt));
      } else {
        localStorage.removeItem(RECEIPT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [lastReceipt]);

  useEffect(() => {
    try {
      localStorage.setItem(
        VERIFIED_PURCHASES_KEY,
        JSON.stringify(verifiedPurchases)
      );
    } catch {
      // Ignore storage errors
    }
  }, [verifiedPurchases]);

  const mergeVerifiedPurchases = useCallback(
    (incoming: Record<string, string>) => {
      if (!incoming || Object.keys(incoming).length === 0) return;
      setVerifiedPurchases((prev) => {
        const next = { ...prev };
        for (const [pid, ref] of Object.entries(incoming)) {
          if (pid && typeof ref === 'string' && /^VFZ-[A-Z0-9-]+$/.test(ref)) {
            next[pid] = ref;
          }
        }
        return next;
      });
    },
    []
  );

  // Sync verified purchases from lastReceipt immediately after paying
  useEffect(() => {
    if (!lastReceipt || lastReceipt.paymentStatus !== 'paid') return;
    const ref = lastReceipt.reference?.trim().toUpperCase();
    if (!ref || !/^VFZ-[A-Z0-9-]+$/.test(ref)) return;
    const map: Record<string, string> = {};
    for (const line of lastReceipt.items) {
      if (line.name === 'Delivery') continue;
      const pid =
        line.productId ||
        catalogProducts.find((p) => p.name === line.name)?.id;
      if (pid) map[pid] = ref;
    }
    if (Object.keys(map).length > 0) {
      mergeVerifiedPurchases(map);
    }
  }, [lastReceipt, catalogProducts, mergeVerifiedPurchases]);

  // Sync verified purchases from Flutterwave for any signed-in customer
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    user
      .getIdToken()
      .then((idToken) =>
        fetch('/api/reviews/verify-purchase', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({}),
        })
      )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (data: { orderRefsByProduct?: Record<string, string> } | null) => {
          if (!cancelled && data?.orderRefsByProduct) {
            mergeVerifiedPurchases(data.orderRefsByProduct);
          }
        }
      )
      .catch(() => {
        // Non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, mergeVerifiedPurchases]);

  const handleReviewProduct = useCallback(
    (productId: string) => {
      const target = catalogProducts.find((p) => p.id === productId);
      if (!target) return;
      setOpenReviewOnLoad(true);
      setSelectedProduct(target);
    },
    [catalogProducts]
  );

  const bagCount = bagItems.reduce((sum, item) => sum + item.quantity, 0);

  const handleOpenCheckout = useCallback(() => {
    setActiveView('checkout');
    window.history.replaceState({}, '', `${window.location.pathname}#checkout`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavigateStore = useCallback((sectionId?: string) => {
    if (sectionId === 'checkout') {
      handleOpenCheckout();
      return;
    }
    setActiveView('store');
    if (sectionId) {
      window.history.replaceState({}, '', `${window.location.pathname}#${sectionId}`);
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.history.replaceState({}, '', window.location.pathname);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [handleOpenCheckout]);

  const handleOpenAdmin = useCallback(() => {
    setActiveView('admin');
    window.history.replaceState({}, '', `${window.location.pathname}#admin`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenOrders = useCallback(() => {
    setActiveView('orders');
    window.history.replaceState({}, '', `${window.location.pathname}#orders`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenPolicies = useCallback(() => {
    setActiveView('policies');
    window.history.replaceState({}, '', `${window.location.pathname}#policies`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenSell = useCallback(() => {
    setActiveView('sell');
    window.history.replaceState({}, '', `${window.location.pathname}#sell`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAddToBag = (
    product: Product,
    variantId: string,
    variantLabel: string,
    unitPrice: number,
    quantity: number
  ) => {
    const stockCap =
      typeof product.stockQty === 'number' && product.stockQty >= 0
        ? product.stockQty
        : null;
    if (stockCap === 0) return;

    const key = `${product.id}:${variantId}`;
    setBagItems((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        const nextQty =
          stockCap !== null
            ? Math.min(stockCap, existing.quantity + quantity)
            : existing.quantity + quantity;
        return prev.map((item) =>
          item.key === key ? { ...item, quantity: nextQty } : item
        );
      }
      const initialQty =
        stockCap !== null ? Math.min(stockCap, quantity) : quantity;
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantId,
          variantLabel,
          unitPrice,
          quantity: initialQty,
        },
      ];
    });
  };

  const handleQuickAdd = (product: Product): boolean => {
    const stockCap =
      typeof product.stockQty === 'number' && product.stockQty >= 0
        ? product.stockQty
        : null;
    if (stockCap === 0) return false;
    const defaultVariant = product.variants[0];
    if (!defaultVariant) return false;
    const resolved = resolveDiscountedPrice(
      product.price + defaultVariant.priceDelta,
      product,
      discounts
    );
    handleAddToBag(
      product,
      defaultVariant.id,
      defaultVariant.label,
      resolved.finalPrice,
      1
    );
    return true;
  };

  const handleUpdateQuantity = (key: string, delta: number) => {
    setBagItems((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const product = catalogProducts.find((p) => p.id === item.productId);
          const stockCap =
            typeof product?.stockQty === 'number' && product.stockQty >= 0
              ? product.stockQty
              : null;
          const rawNext = item.quantity + delta;
          const capped =
            stockCap !== null && delta > 0 ? Math.min(stockCap, rawNext) : rawNext;
          return { ...item, quantity: capped };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (key: string) => {
    setBagItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handleClearBag = () => {
    setBagItems([]);
  };

  const handleProceedToCheckout = () => {
    setIsBagOpen(false);
    handleOpenCheckout();
  };

  const handleBuyNow = (
    product: Product,
    variantId: string,
    variantLabel: string,
    unitPrice: number,
    quantity: number
  ) => {
    handleAddToBag(product, variantId, variantLabel, unitPrice, quantity);
    handleOpenCheckout();
  };

  const handleSubmitOrder = useCallback((receipt: OrderReceipt) => {
    setLastReceipt(receipt);
    setBagItems([]);
  }, []);

  return (
    <ErrorBoundary>
      <CurrencyProvider deliverySettings={deliverySettings}>
      <WishlistProvider>
      <div className="min-h-screen bg-canvas text-fg transition-colors duration-300">
        <Header
          bagCount={bagCount}
          activeView={activeView}
          theme={theme}
          onChangeTheme={setTheme}
          onOpenBag={() => setIsBagOpen(true)}
          onOpenWishlist={() => setIsWishlistOpen(true)}
          onNavigateStore={handleNavigateStore}
          onOpenCheckout={handleOpenCheckout}
          onOpenOrders={handleOpenOrders}
          onOpenSell={handleOpenSell}
          onOpenAdmin={handleOpenAdmin}
        />

        <main>
          {activeView === 'admin' ? (
            <AdminCatalog
              user={user}
              authReady={authReady}
              isAdmin={isAdmin}
              isSuperAdmin={isSuperAdmin}
              checkingAccess={checkingAccess}
              policies={policies}
              onBackToStorefront={() => handleNavigateStore()}
              onCatalogMutated={loadStorefrontCatalog}
              pendingEmailLink={pendingEmailLink}
              initialEmailLinkError={emailLinkError}
              onEmailLinkResolved={() => {
                setPendingEmailLink(false);
                setEmailLinkError(null);
                window.history.replaceState({}, '', `${window.location.pathname}#admin`);
              }}
            />
          ) : activeView === 'orders' ? (
            <OrderHistoryPage
              user={user}
              authReady={authReady}
              products={catalogProducts}
              policies={policies}
              onBackToStorefront={() => handleNavigateStore()}
              onReviewProduct={handleReviewProduct}
              pendingEmailLink={pendingEmailLink}
              initialEmailLinkError={emailLinkError}
              onEmailLinkResolved={() => {
                setPendingEmailLink(false);
                setEmailLinkError(null);
                window.history.replaceState({}, '', `${window.location.pathname}#orders`);
              }}
            />
          ) : activeView === 'sell' ? (
            <SellDigitalPage
              user={user}
              authReady={authReady}
              policies={policies}
              onBackToStorefront={() => handleNavigateStore()}
              pendingEmailLink={pendingEmailLink}
              initialEmailLinkError={emailLinkError}
              onEmailLinkResolved={() => {
                setPendingEmailLink(false);
                setEmailLinkError(null);
                window.history.replaceState({}, '', `${window.location.pathname}#sell`);
              }}
            />
          ) : activeView === 'policies' && (policies.published || isAdmin) ? (
            <PoliciesPage
              policies={policies}
              previewMode={!policies.published && isAdmin}
              onBack={() => handleNavigateStore()}
            />
          ) : activeView === 'checkout' ? (
            <CheckoutSection
              items={bagItems}
              products={catalogProducts}
              discounts={discounts}
              deliverySettings={deliverySettings}
              policies={policies}
              lastReceipt={lastReceipt}
              onUpdateQuantity={handleUpdateQuantity}
              onRemoveItem={handleRemoveItem}
              onQuickAdd={handleQuickAdd}
              onSubmitOrder={handleSubmitOrder}
              onClearReceipt={() => setLastReceipt(null)}
              onOpenOrders={handleOpenOrders}
              onReviewProduct={handleReviewProduct}
              onBackToCollection={() => handleNavigateStore('collection')}
            />
          ) : (
            <>
              <HeroSection
                onOpenAdmin={handleOpenAdmin}
                onOpenOrders={handleOpenOrders}
                onOpenSell={handleOpenSell}
              />
              <CatalogSection
                products={catalogProducts}
                discounts={discounts}
                reviews={reviews}
                loading={catalogLoading}
                onSelectProduct={(product) => {
                  setOpenReviewOnLoad(false);
                  setSelectedProduct(product);
                }}
                onQuickAdd={handleQuickAdd}
              />
              <DivisionSection />
            </>
          )}
        </main>

        <Footer
          theme={theme}
          onChangeTheme={setTheme}
          onNavigateStore={handleNavigateStore}
          onOpenCheckout={handleOpenCheckout}
          onOpenOrders={handleOpenOrders}
          onOpenSell={handleOpenSell}
          onOpenAdmin={handleOpenAdmin}
          showPoliciesLink={policies.published}
          onOpenPolicies={handleOpenPolicies}
        />

        <ProductDetailModal
          product={selectedProduct}
          allProducts={catalogProducts}
          discounts={discounts}
          reviews={reviews}
          verifiedOrderRef={
            selectedProduct ? verifiedPurchases[selectedProduct.id] ?? null : null
          }
          openReviewOnLoad={openReviewOnLoad}
          onPurchaseVerified={mergeVerifiedPurchases}
          onOpenOrders={handleOpenOrders}
          onSelectProduct={(next) => {
            setOpenReviewOnLoad(false);
            setSelectedProduct(next);
          }}
          onQuickAdd={handleQuickAdd}
          onClose={() => {
            setSelectedProduct(null);
            setOpenReviewOnLoad(false);
          }}
          onAddToBag={handleAddToBag}
          onBuyNow={handleBuyNow}
        />

        <BagDrawer
          isOpen={isBagOpen}
          items={bagItems}
          products={catalogProducts}
          discounts={discounts}
          onClose={() => setIsBagOpen(false)}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onQuickAdd={handleQuickAdd}
          onClearBag={handleClearBag}
          onProceedToCheckout={handleProceedToCheckout}
        />

        <WishlistDrawerBridge
          isOpen={isWishlistOpen}
          products={catalogProducts}
          discounts={discounts}
          onClose={() => setIsWishlistOpen(false)}
          onMoveToBag={(product) => handleQuickAdd(product)}
          onSelectProduct={(product) => {
            setOpenReviewOnLoad(false);
            setSelectedProduct(product);
          }}
        />

        <OfflineBanner />
        <PreviewExportButton />
      </div>
      </WishlistProvider>
      </CurrencyProvider>
    </ErrorBoundary>
  );
}

function WishlistDrawerBridge({
  isOpen,
  products,
  discounts,
  onClose,
  onMoveToBag,
  onSelectProduct,
}: {
  isOpen: boolean;
  products: Product[];
  discounts: DiscountRule[];
  onClose: () => void;
  onMoveToBag: (product: Product) => boolean;
  onSelectProduct: (product: Product) => void;
}) {
  const { savedIds, removeSaved, clearSaved } = useWishlist();
  return (
    <WishlistDrawer
      isOpen={isOpen}
      savedIds={savedIds}
      products={products}
      discounts={discounts}
      onClose={onClose}
      onRemove={removeSaved}
      onClearAll={clearSaved}
      onMoveToBag={(product) => {
        if (onMoveToBag(product)) {
          removeSaved(product.id);
        }
      }}
      onSelectProduct={onSelectProduct}
    />
  );
}

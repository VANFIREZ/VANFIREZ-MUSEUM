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
import { PreviewExportButton } from './components/PreviewExportButton';
import { ProductDetailModal } from './components/ProductDetailModal';
import { PRODUCTS as STARTER_PRODUCTS } from './data/catalog';
import { useTheme } from './hooks/useTheme';
import { checkAdminAccess, fetchPublishedProducts } from './lib/catalogService';
import { auth } from './lib/firebase';
import type { CartItem, OrderReceipt, Product } from './types/store';

const BAG_STORAGE_KEY = 'vanfirez_museum_bag_v2';
const RECEIPT_STORAGE_KEY = 'vanfirez_museum_last_receipt_v1';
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
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [activeView, setActiveView] = useState<'store' | 'checkout' | 'admin' | 'orders'>(() => {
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
    if (window.location.hash === '#admin') {
      return 'admin';
    }
    return 'store';
  });
  const [isBagOpen, setIsBagOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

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
      const liveProducts = await fetchPublishedProducts();
      if (liveProducts.length > 0) {
        setCatalogProducts(liveProducts);
      } else {
        setCatalogProducts(STARTER_PRODUCTS);
      }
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
    const targetView: 'admin' | 'orders' =
      params.get('view') === 'orders' ||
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

  const handleAddToBag = (
    product: Product,
    variantId: string,
    variantLabel: string,
    unitPrice: number,
    quantity: number
  ) => {
    const key = `${product.id}:${variantId}`;
    setBagItems((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantId,
          variantLabel,
          unitPrice,
          quantity,
        },
      ];
    });
  };

  const handleQuickAdd = (product: Product) => {
    const defaultVariant = product.variants[0];
    handleAddToBag(
      product,
      defaultVariant.id,
      defaultVariant.label,
      product.price + defaultVariant.priceDelta,
      1
    );
  };

  const handleUpdateQuantity = (key: string, delta: number) => {
    setBagItems((prev) =>
      prev
        .map((item) =>
          item.key === key
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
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
      <div className="min-h-screen bg-canvas text-fg transition-colors duration-300">
        <Header
          bagCount={bagCount}
          activeView={activeView}
          theme={theme}
          onChangeTheme={setTheme}
          onOpenBag={() => setIsBagOpen(true)}
          onNavigateStore={handleNavigateStore}
          onOpenCheckout={handleOpenCheckout}
          onOpenOrders={handleOpenOrders}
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
              onBackToStorefront={() => handleNavigateStore()}
              pendingEmailLink={pendingEmailLink}
              initialEmailLinkError={emailLinkError}
              onEmailLinkResolved={() => {
                setPendingEmailLink(false);
                setEmailLinkError(null);
                window.history.replaceState({}, '', `${window.location.pathname}#orders`);
              }}
            />
          ) : activeView === 'checkout' ? (
            <CheckoutSection
              items={bagItems}
              products={catalogProducts}
              lastReceipt={lastReceipt}
              onUpdateQuantity={handleUpdateQuantity}
              onRemoveItem={handleRemoveItem}
              onSubmitOrder={handleSubmitOrder}
              onClearReceipt={() => setLastReceipt(null)}
              onOpenOrders={handleOpenOrders}
              onBackToCollection={() => handleNavigateStore('collection')}
            />
          ) : (
            <>
              <HeroSection
                onOpenAdmin={handleOpenAdmin}
                onOpenOrders={handleOpenOrders}
              />
              <CatalogSection
                products={catalogProducts}
                loading={catalogLoading}
                onSelectProduct={(product) => setSelectedProduct(product)}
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
          onOpenAdmin={handleOpenAdmin}
        />

        <ProductDetailModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onAddToBag={handleAddToBag}
          onBuyNow={handleBuyNow}
        />

        <BagDrawer
          isOpen={isBagOpen}
          items={bagItems}
          products={catalogProducts}
          onClose={() => setIsBagOpen(false)}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onClearBag={handleClearBag}
          onProceedToCheckout={handleProceedToCheckout}
        />

        <OfflineBanner />
        <PreviewExportButton />
      </div>
    </ErrorBoundary>
  );
}

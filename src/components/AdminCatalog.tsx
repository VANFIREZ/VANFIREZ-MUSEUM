import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Lock,
  LogOut,
  Mail,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  Truck,
  UploadCloud,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatNaira, PRODUCTS as STARTER_PRODUCTS } from '../data/catalog';
import {
  addAuthorizedAdmin,
  createCatalogProduct,
  deleteCatalogProduct,
  deleteProductFile,
  deleteProductVaultEntry,
  fetchAllProductFiles,
  fetchAllProductsForAdmin,
  fetchAuthorizedAdmins,
  removeAuthorizedAdmin,
  seedStarterCatalog,
  syncEncryptedProductVault,
  updateCatalogProduct,
  upsertProductFile,
} from '../lib/catalogService';
import { auth, googleProvider, OWNER_EMAIL } from '../lib/firebase';
import { EMAIL_SIGNIN_TARGET_KEY } from './OrderHistoryPage';
import type {
  ValidatedDeliveryFile,
  ValidatedProductPayload,
} from '../lib/productValidation';
import { DEFAULT_STORE_POLICIES } from '../lib/defaultPolicies';
import { fetchAllSubmissionsForAdmin } from '../lib/marketplaceService';
import type {
  AdminMember,
  Product,
  ProductDeliveryFile,
  SellerSubmission,
  StorePolicies,
} from '../types/store';
import { AdminAnalyticsTab } from './AdminAnalyticsTab';
import { AdminCustomersTab } from './AdminCustomersTab';
import { AdminDeliveryTab } from './AdminDeliveryTab';
import { AdminDiscountsTab } from './AdminDiscountsTab';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminPoliciesTab } from './AdminPoliciesTab';
import { AdminProductModal } from './AdminProductModal';
import { AdminReviewsTab } from './AdminReviewsTab';
import { AdminSubmissionsTab } from './AdminSubmissionsTab';
import { ProductVisual } from './ProductVisual';
import { TermsModal } from './TermsModal';

interface AdminCatalogProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  checkingAccess: boolean;
  policies?: StorePolicies;
  onBackToStorefront: () => void;
  onCatalogMutated: () => Promise<void>;
  pendingEmailLink?: boolean;
  initialEmailLinkError?: string | null;
  onEmailLinkResolved?: () => void;
}

type AdminTab =
  | 'products'
  | 'submissions'
  | 'discounts'
  | 'delivery'
  | 'reviews'
  | 'policies'
  | 'orders'
  | 'analytics'
  | 'customers'
  | 'admins';

const EMAIL_SIGNIN_STORAGE_KEY = 'vanfirez_email_signin_v1';

export function AdminCatalog({
  user,
  authReady,
  isAdmin,
  isSuperAdmin,
  checkingAccess,
  policies = DEFAULT_STORE_POLICIES,
  onBackToStorefront,
  onCatalogMutated,
  pendingEmailLink = false,
  initialEmailLinkError = null,
  onEmailLinkResolved,
}: AdminCatalogProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [submissions, setSubmissions] = useState<SellerSubmission[]>([]);
  const [productFiles, setProductFiles] = useState<
    Record<string, ProductDeliveryFile>
  >({});
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [authError, setAuthError] = useState<string | null>(
    initialEmailLinkError
  );
  const [signingIn, setSigningIn] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [sendingLink, setSendingLink] = useState(false);
  const [emailLinkSentTo, setEmailLinkSentTo] = useState<string | null>(null);
  const [completingLink, setCompletingLink] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    setFeedback(null);
    try {
      const [list, filesMap, subList] = await Promise.all([
        fetchAllProductsForAdmin(),
        fetchAllProductFiles().catch(() => ({})),
        fetchAllSubmissionsForAdmin().catch(() => [] as SellerSubmission[]),
      ]);
      setProducts(list);
      setProductFiles(filesMap);
      setSubmissions(subList);
      if (user) {
        // Keep the server-encrypted vault aligned for automatic post-payment email delivery
        for (const [pid, f] of Object.entries(filesMap)) {
          const hasPrimary = Boolean(f?.deliveryUrl && f.deliveryUrl.startsWith('https://'));
          const hasSecondary = Boolean(f?.secondaryUrl && f.secondaryUrl.startsWith('https://'));
          if (f && (hasPrimary || hasSecondary)) {
            void syncEncryptedProductVault(
              pid,
              {
                deliveryUrl: f.deliveryUrl,
                fileLabel: f.fileLabel,
                deliveryNote: f.deliveryNote,
                secondaryUrl: f.secondaryUrl ?? '',
                secondaryLabel: f.secondaryLabel ?? '',
              },
              user
            );
          }
        }
      }
      if (isSuperAdmin) {
        const memberList = await fetchAuthorizedAdmins();
        setAdmins(memberList);
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Unable to load catalog records. Please verify your permissions and try again.',
      });
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin, isSuperAdmin, user]);

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadAdminData();
    }
  }, [authReady, isAdmin, loadAdminData]);

  const suggestedCode = useMemo(() => {
    const nextNumber = String(products.length + 1).padStart(2, '0');
    return `VFZ-PRD-${nextNumber}`;
  }, [products.length]);

  const stats = useMemo(() => {
    const published = products.filter((p) => p.published).length;
    return {
      total: products.length,
      published,
      drafts: products.length - published,
    };
  }, [products]);

  const { duplicateFileMatches, existingFileOwners } = useMemo(() => {
    const owners: { url: string; productId: string; productName: string }[] = [];
    const byUrl = new Map<string, { id: string; name: string }[]>();

    for (const p of products) {
      const primaryUrl = (productFiles[p.id]?.deliveryUrl || '').trim();
      const secondaryUrl = (productFiles[p.id]?.secondaryUrl || '').trim();
      const urls = new Set([primaryUrl, secondaryUrl].filter(Boolean));
      for (const url of urls) {
        owners.push({ url, productId: p.id, productName: p.name });
        const list = byUrl.get(url) ?? [];
        list.push({ id: p.id, name: p.name });
        byUrl.set(url, list);
      }
    }

    const dupes: Record<string, string[]> = {};
    for (const list of byUrl.values()) {
      if (list.length > 1) {
        for (const entry of list) {
          dupes[entry.id] = list
            .filter((other) => other.id !== entry.id)
            .map((other) => other.name);
        }
      }
    }

    return { duplicateFileMatches: dupes, existingFileOwners: owners };
  }, [products, productFiles]);

  const duplicateProductCount = Object.keys(duplicateFileMatches).length;

  const formatShortFilePreview = (rawUrl: string): string => {
    try {
      const u = new URL(rawUrl);
      const docMatch = u.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch && docMatch[1]) {
        return `Doc …${docMatch[1].slice(-8)}`;
      }
      const tail = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
      return tail.length > 24 ? `${tail.slice(0, 12)}…${tail.slice(-8)}` : tail;
    } catch {
      return rawUrl.slice(0, 22);
    }
  };

  const formatAuthError = useCallback((err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const hostname =
      typeof window !== 'undefined' ? window.location.hostname : 'this domain';

    if (code === 'auth/unauthorized-domain') {
      return `This website address (${hostname}) is not approved in Firebase yet. Open Firebase Authentication → Settings → Authorized domains, add "${hostname}" (no https://), then refresh and try again. [${code}]`;
    }
    if (code === 'auth/operation-not-allowed') {
      return `This sign-in method is turned off in Firebase. Open Firebase Authentication → Sign-in method, turn ON "Email link (passwordless sign-in)" under Email/Password (or Google), save, and try again. [${code}]`;
    }
    if (code === 'auth/popup-blocked') {
      return `Your browser blocked the sign-in pop-up window. Use the Email Sign-In Link above instead. [${code}]`;
    }
    if (code === 'auth/popup-closed-by-user') {
      return `Sign-in window closed before finishing login. Use the Email Sign-In Link above instead. [${code}]`;
    }
    if (code === 'auth/invalid-email') {
      return `Please enter a valid email address. [${code}]`;
    }
    if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
      return `This sign-in link has expired or was already used. Request a fresh link below. [${code}]`;
    }
    if (code === 'auth/network-request-failed') {
      return `Network connection interrupted while contacting Firebase. Check your internet connection and try again. [${code}]`;
    }
    if (code === 'auth/web-storage-unsupported') {
      return `Your browser is blocking cookies or site storage needed for sign-in. Turn off strict blocking/incognito or try Chrome. [${code}]`;
    }
    if (code) {
      return `Sign-in could not finish (${code}). Please try the Email Sign-In Link or share this code so I can fix it right away.`;
    }
    return 'Could not complete sign-in. Please try the Email Sign-In Link above or share a screenshot of this message.';
  }, []);

  useEffect(() => {
    if (initialEmailLinkError) {
      setAuthError(initialEmailLinkError);
    }
  }, [initialEmailLinkError]);

  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      setAuthError(formatAuthError(err));
    });
  }, [formatAuthError]);

  const handleSendEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    setAuthError(null);
    setEmailLinkSentTo(null);
    setSendingLink(true);
    try {
      const continueUrl = `${window.location.origin}${window.location.pathname}#admin`;
      await sendSignInLinkToEmail(auth, trimmed, {
        url: continueUrl,
        handleCodeInApp: true,
      });
      try {
        window.localStorage.setItem(EMAIL_SIGNIN_STORAGE_KEY, trimmed);
        window.localStorage.setItem(EMAIL_SIGNIN_TARGET_KEY, 'admin');
      } catch {
        // Ignore storage restrictions
      }
      setEmailLinkSentTo(trimmed);
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
    } finally {
      setSendingLink(false);
    }
  };

  const handleCompleteEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError('Please enter the exact email address you requested the link for.');
      return;
    }
    setAuthError(null);
    setCompletingLink(true);
    try {
      await signInWithEmailLink(auth, trimmed, window.location.href);
      try {
        window.localStorage.removeItem(EMAIL_SIGNIN_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
      onEmailLinkResolved?.();
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
    } finally {
      setCompletingLink(false);
    }
  };

  const handleSignIn = async () => {
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleRedirectSignIn = async () => {
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setFeedback(null);
    await signOut(auth);
  };

  const handleSaveProduct = async (
    productId: string,
    payload: ValidatedProductPayload,
    isEditing: boolean,
    deliveryFile: ValidatedDeliveryFile | null
  ) => {
    if (!user) return;
    if (isEditing) {
      await updateCatalogProduct(productId, payload);
      setFeedback({
        type: 'success',
        text: `Updated "${payload.name}" in the live catalog.`,
      });
    } else {
      await createCatalogProduct(productId, payload, user.uid);
      setFeedback({
        type: 'success',
        text: `Added "${payload.name}" to the live catalog.`,
      });
    }
    if (
      deliveryFile &&
      (deliveryFile.deliveryUrl ||
        deliveryFile.secondaryUrl ||
        deliveryFile.fileLabel ||
        deliveryFile.secondaryLabel ||
        deliveryFile.deliveryNote)
    ) {
      await upsertProductFile(productId, deliveryFile, user.uid);
      const hasAnyHttps =
        (deliveryFile.deliveryUrl && deliveryFile.deliveryUrl.startsWith('https://')) ||
        (deliveryFile.secondaryUrl && deliveryFile.secondaryUrl.startsWith('https://'));
      if (hasAnyHttps) {
        await syncEncryptedProductVault(productId, deliveryFile, user);
      } else {
        await deleteProductVaultEntry(productId);
      }
    } else if (deliveryFile && productFiles[productId]) {
      await deleteProductFile(productId).catch(() => undefined);
      await deleteProductVaultEntry(productId);
    }
    await loadAdminData();
    await onCatalogMutated();
  };

  const handleTogglePublished = async (product: Product) => {
    setFeedback(null);
    try {
      const nextPublished = !product.published;
      await updateCatalogProduct(product.id, {
        accessionCode: product.accessionCode,
        name: product.name,
        category: product.category,
        fulfillment: product.fulfillment,
        price: product.price,
        imageUrl: product.image ?? '',
        imageAlt: product.imageAlt,
        galleryUrls: product.galleryUrls ?? [],
        previewUrl: product.previewUrl ?? '',
        previewLabel: product.previewLabel ?? '',
        stockQty: product.stockQty ?? -1,
        weightKg: product.weightKg ?? 0,
        shortDescription: product.shortDescription,
        curatorialNote: product.curatorialNote,
        format: product.specs.format,
        delivery: product.specs.delivery,
        scope: product.specs.scope,
        availability: product.specs.availability,
        variants: product.variants,
        published: nextPublished,
        sortOrder: product.sortOrder ?? 100,
        ...(product.sellerName ? { sellerName: product.sellerName } : {}),
        ...(product.submissionId ? { submissionId: product.submissionId } : {}),
      });
      await loadAdminData();
      await onCatalogMutated();
      setFeedback({
        type: 'success',
        text: nextPublished
          ? `"${product.name}" is now published on the storefront.`
          : `"${product.name}" moved to draft.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not update visibility for "${product.name}".`,
      });
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setFeedback(null);
    try {
      await deleteCatalogProduct(product.id);
      await deleteProductFile(product.id).catch(() => undefined);
      await deleteProductVaultEntry(product.id);
      setConfirmDeleteId(null);
      await loadAdminData();
      await onCatalogMutated();
      setFeedback({
        type: 'success',
        text: `Removed "${product.name}" from the catalog.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not delete "${product.name}".`,
      });
    }
  };

  const handleImportStarter = async () => {
    if (!user) return;
    setIsSeeding(true);
    setFeedback(null);
    try {
      await seedStarterCatalog(STARTER_PRODUCTS, user.uid);
      await loadAdminData();
      await onCatalogMutated();
      setFeedback({
        type: 'success',
        text: 'Imported the 6 starter items into your live database. You can now edit, hide, or replace any of them.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Unable to import starter items right now.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isSuperAdmin) return;
    setAddingAdmin(true);
    setFeedback(null);
    try {
      const added = await addAuthorizedAdmin(
        newAdminEmail,
        newAdminName,
        user.uid
      );
      setNewAdminEmail('');
      setNewAdminName('');
      await loadAdminData();
      setFeedback({
        type: 'success',
        text: added.wasUpdated
          ? `Updated name label for existing admin ${added.email}.`
          : `Granted Admin Catalog access to ${added.email}.`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not grant admin access right now.';
      setFeedback({
        type: 'error',
        text: msg.startsWith('{')
          ? 'Could not save this admin account due to a permission check. Please confirm you are signed in as the owner account and try again.'
          : msg,
      });
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRevokeAdmin = async (member: AdminMember) => {
    setFeedback(null);
    try {
      await removeAuthorizedAdmin(member.id);
      setConfirmRevokeId(null);
      await loadAdminData();
      setFeedback({
        type: 'success',
        text: `Revoked catalog access for ${member.email}.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not revoke access for ${member.email}.`,
      });
    }
  };

  if (!authReady || checkingAccess) {
    return (
      <section className="mx-auto flex min-h-[65vh] max-w-[1200px] items-center justify-center bg-canvas px-6 py-16 text-fg">
        <div className="flex items-center gap-3 text-sm text-fg-muted">
          <RefreshCw
            className="h-4 w-4 animate-spin text-accent-gold"
            aria-hidden="true"
          />
          <span>Checking admin session...</span>
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="mx-auto flex min-h-[70vh] max-w-[1200px] items-center justify-center bg-canvas px-6 py-16 text-fg">
        <div className="animate-hero-enter w-full max-w-md rounded-lg border border-frame bg-panel p-8 shadow-xl lg:p-10">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-accent-gold">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restricted Area</span>
          </div>
          <h1 className="mt-3 font-serif text-3xl font-semibold text-fg">
            Admin Catalog
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">
            Enter your authorized email to receive a one-tap sign-in link (no
            password or pop-up needed), or continue with Google below.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-md border border-red-400/50 bg-red-500/10 px-3.5 py-2.5 text-xs text-fg"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-500"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </div>
          )}

          {emailLinkSentTo && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-3.5 py-3 text-xs leading-relaxed text-fg"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                aria-hidden="true"
              />
              <span>
                Sign-in link sent to{' '}
                <strong className="font-semibold">{emailLinkSentTo}</strong>.
                Open your email inbox (check Spam/Junk too) and tap the link to
                enter Admin Catalog directly.
              </span>
            </div>
          )}

          {pendingEmailLink ? (
            <form onSubmit={handleCompleteEmailLink} className="mt-6 space-y-3">
              <div>
                <label
                  htmlFor="admin-confirm-email"
                  className="block text-xs font-medium text-fg"
                >
                  Confirm your email to finish signing in
                </label>
                <input
                  id="admin-confirm-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Enter your email address"
                  className="mt-1.5 w-full rounded-md border border-frame bg-panel-alt px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/70 focus:border-accent-gold focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={completingLink || !termsAccepted}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-3 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>
                  {completingLink ? 'Signing in...' : 'Complete Sign-In'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSendEmailLink} className="mt-6 space-y-3">
              <div>
                <label
                  htmlFor="admin-email-input"
                  className="block text-xs font-medium text-fg"
                >
                  Authorized Admin Email
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  required
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-md border border-frame bg-panel-alt px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/70 focus:border-accent-gold focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={sendingLink || signingIn || !termsAccepted}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-3 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>
                  {sendingLink
                    ? 'Sending Sign-In Link...'
                    : 'Send One-Tap Sign-In Link'}
                </span>
              </button>
            </form>
          )}

          <label
            htmlFor="admin-login-terms"
            className="mt-4 flex items-start gap-2.5 rounded-md border border-frame bg-panel-alt px-3.5 py-2.5 text-xs leading-relaxed text-fg-muted cursor-pointer"
          >
            <input
              id="admin-login-terms"
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => {
                setTermsAccepted(e.target.checked);
                if (e.target.checked) setAuthError(null);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#d4af5a] cursor-pointer"
            />
            <span>
              I have read and agree to the{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setShowTermsModal(true);
                }}
                className="font-semibold text-accent-gold underline underline-offset-2 hover:text-fg cursor-pointer"
              >
                Terms &amp; Conditions
              </button>{' '}
              of VANFIREZ MUSEUM.
            </span>
          </label>

          <div className="my-5 flex items-center gap-3 text-[11px] font-mono uppercase tracking-widest text-fg-muted">
            <span className="h-px flex-1 bg-frame" aria-hidden="true" />
            <span>or</span>
            <span className="h-px flex-1 bg-frame" aria-hidden="true" />
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={signingIn || sendingLink || !termsAccepted}
              onClick={handleSignIn}
              className="min-h-[42px] w-full rounded-md border border-accent-gold/60 bg-panel px-4 py-2.5 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}
            </button>
            <button
              type="button"
              disabled={signingIn || sendingLink || !termsAccepted}
              onClick={() => void handleRedirectSignIn()}
              className="min-h-[40px] w-full rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-medium text-fg-muted transition-colors hover:border-accent-gold hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              Google Sign-In without pop-up (Redirect)
            </button>
            <button
              type="button"
              onClick={onBackToStorefront}
              className="mt-1 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Storefront</span>
            </button>
          </div>
        </div>

        <TermsModal
          isOpen={showTermsModal}
          policies={policies}
          onClose={() => setShowTermsModal(false)}
          onAccept={() => {
            setTermsAccepted(true);
            setAuthError(null);
          }}
        />
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="mx-auto flex min-h-[70vh] max-w-[1200px] items-center justify-center bg-canvas px-6 py-16 text-fg">
        <div className="animate-hero-enter w-full max-w-md rounded-lg border border-frame bg-panel p-8 shadow-xl lg:p-10">
          <p className="font-mono text-xs uppercase tracking-widest text-accent-gold">
            Access Restricted
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-fg">
            Not authorized
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">
            You are signed in as{' '}
            <span className="font-semibold text-fg">{user.email}</span>, which
            is not currently on the authorized admin list for VANFIREZ MUSEUM.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-fg-muted">
            Ask the store owner to grant access to this email address inside the
            Authorized Admins tab.
          </p>

          <div className="mt-7 flex flex-col gap-3">
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] w-full rounded-md bg-cta px-5 py-3 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover cursor-pointer"
            >
              Switch Google Account
            </button>
            <button
              type="button"
              onClick={onBackToStorefront}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Storefront</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto min-h-[75vh] max-w-[1200px] bg-canvas px-6 py-12 text-fg lg:px-8">
      <div className="flex flex-col justify-between gap-6 border-b border-frame pb-6 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <ShieldCheck
              className="h-3.5 w-3.5 text-accent-gold"
              aria-hidden="true"
            />
            <span className="font-medium uppercase tracking-widest text-accent-gold">
              {isSuperAdmin ? 'Owner Access' : 'Authorized Admin'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{user.email}</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
            Admin Catalog Manager
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('products');
              setEditingProduct(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-cta px-4 py-2 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Product</span>
          </button>
          <button
            type="button"
            onClick={onBackToStorefront}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Storefront</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAdminData()}
            disabled={loadingData}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-medium text-fg transition-colors hover:border-accent-gold disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-medium text-fg-muted transition-colors hover:text-fg whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-6 flex items-center justify-between gap-4 rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-frame bg-panel text-fg'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline underline-offset-2 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Admin sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-frame bg-panel p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'products'}
            onClick={() => setActiveTab('products')}
            className={`min-h-[38px] rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'products'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Products ({products.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'submissions'}
            onClick={() => setActiveTab('submissions')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'submissions'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Submissions
              {submissions.filter((s) => s.status === 'pending').length > 0
                ? ` (${submissions.filter((s) => s.status === 'pending').length})`
                : ''}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'discounts'}
            onClick={() => setActiveTab('discounts')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'discounts'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Discounts</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'delivery'}
            onClick={() => setActiveTab('delivery')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'delivery'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delivery</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reviews'}
            onClick={() => setActiveTab('reviews')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reviews'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reviews</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'policies'}
            onClick={() => setActiveTab('policies')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'policies'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Policies</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'orders'}
            onClick={() => setActiveTab('orders')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Transactions</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'analytics'}
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'analytics'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Analytics</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'customers'}
            onClick={() => setActiveTab('customers')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'customers'
                ? 'bg-cta text-cta-ink'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Customers</span>
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'admins'}
              onClick={() => setActiveTab('admins')}
              className={`min-h-[38px] rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'admins'
                  ? 'bg-cta text-cta-ink'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              Authorized Admins ({admins.length + 1})
            </button>
          )}
        </div>

        {activeTab === 'products' && (
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Product</span>
          </button>
        )}
      </div>

      {activeTab === 'products' ? (
        <div className="mt-8 space-y-6">
          <div className="grid grid-cols-3 gap-4 border-y border-frame py-5">
            <div>
              <p className="text-xs text-fg-muted">Total Catalog Items</p>
              <p className="mt-1 font-serif text-3xl font-semibold text-fg tabular-nums">
                {stats.total}
              </p>
            </div>
            <div>
              <p className="text-xs text-fg-muted">Published Live</p>
              <p className="mt-1 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
                {stats.published}
              </p>
            </div>
            <div>
              <p className="text-xs text-fg-muted">Drafts (Hidden)</p>
              <p className="mt-1 font-serif text-3xl font-semibold text-accent-blue tabular-nums">
                {stats.drafts}
              </p>
            </div>
          </div>

          {duplicateProductCount > 0 && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <p>
                <span className="font-semibold text-amber-300">
                  Duplicate file link detected:
                </span>{' '}
                {duplicateProductCount} digital products currently share the
                exact same download link. Click{' '}
                <span className="font-semibold text-fg">Edit</span> on the
                flagged product(s) below and paste each product&apos;s own link.
              </p>
            </div>
          )}

          {!loadingData && products.length === 0 ? (
            <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
              <h2 className="font-serif text-2xl font-semibold text-fg">
                Your live catalog is ready for your real products
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-fg-muted">
                No products have been saved to the database yet. Add your first
                real item directly, or import the 6 starter listings to edit or
                replace them.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setModalOpen(true);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add First Product</span>
                </button>
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={handleImportStarter}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-frame bg-panel-alt px-5 py-2.5 text-xs font-semibold text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSeeding ? 'Importing...' : 'Import 6 Starter Items'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-frame bg-panel">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="border-b border-frame bg-panel-alt text-[11px] uppercase tracking-wider text-fg-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Price</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-frame">
                  {products.map((product) => {
                    const isConfirmingDelete = confirmDeleteId === product.id;
                    return (
                      <tr key={product.id} className="hover:bg-panel-alt/50">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3.5">
                            <div className="w-20 shrink-0 overflow-hidden rounded border border-frame">
                              <ProductVisual product={product} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-mono text-[11px] text-accent-gold">
                                {product.accessionCode}
                              </p>
                              <p className="truncate font-serif text-lg font-semibold text-fg">
                                {product.name}
                              </p>
                              <p className="text-xs text-fg-muted">
                                {product.fulfillment === 'physical'
                                  ? 'Physical shipping'
                                  : 'Digital access'}{' '}
                                · {product.variants.length}{' '}
                                {product.variants.length === 1
                                  ? 'edition'
                                  : 'editions'}
                              </p>
                                {product.fulfillment === 'digital' && (() => {
                                  const attached = productFiles[product.id];
                                  const deliveryUrl = attached?.deliveryUrl || '';
                                  const secondaryUrl = attached?.secondaryUrl || '';
                                  const sharedWith = duplicateFileMatches[product.id] ?? [];
                                  return (
                                    <div className="mt-1 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                        <span
                                          className={`inline-flex items-center gap-1 font-medium ${
                                            deliveryUrl || secondaryUrl
                                              ? sharedWith.length > 0
                                                ? 'text-amber-500'
                                                : 'text-accent-gold'
                                              : 'text-red-400'
                                          }`}
                                        >
                                          <FileCheck2
                                            className="h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                          />
                                          <span>
                                            {deliveryUrl
                                              ? attached?.fileLabel ||
                                                formatShortFilePreview(deliveryUrl)
                                              : secondaryUrl
                                                ? attached?.secondaryLabel ||
                                                  formatShortFilePreview(secondaryUrl)
                                                : 'No file link yet'}
                                          </span>
                                        </span>
                                        {deliveryUrl && (
                                          <a
                                            href={deliveryUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 text-accent-blue hover:text-fg"
                                          >
                                            <span>Test</span>
                                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                          </a>
                                        )}
                                      </div>
                                      {deliveryUrl && secondaryUrl && (
                                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                          <span className="inline-flex items-center gap-1 font-medium text-accent-gold">
                                            <FileCheck2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            <span>
                                              {attached?.secondaryLabel ||
                                                formatShortFilePreview(secondaryUrl)}
                                            </span>
                                          </span>
                                          <a
                                            href={secondaryUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 text-accent-blue hover:text-fg"
                                          >
                                            <span>Test</span>
                                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                          </a>
                                        </div>
                                      )}
                                    {sharedWith.length > 0 && (
                                      <p className="text-[11px] font-medium text-amber-500">
                                        Same link as: {sharedWith.join(', ')}
                                      </p>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-fg-muted">
                          {product.category}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-fg tabular-nums">
                          {formatNaira(product.price)}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => void handleTogglePublished(product)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-fg underline underline-offset-4 decoration-frame hover:decoration-accent-gold cursor-pointer"
                          >
                            {product.published ? (
                              <>
                                <Eye
                                  className="h-3.5 w-3.5 text-accent-gold"
                                  aria-hidden="true"
                                />
                                <span>Published</span>
                              </>
                            ) : (
                              <>
                                <EyeOff
                                  className="h-3.5 w-3.5 text-fg-muted"
                                  aria-hidden="true"
                                />
                                <span className="text-fg-muted">Draft</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            {isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteProduct(product)
                                  }
                                  className="min-h-[34px] rounded-md bg-red-700 px-3 py-1 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[34px] rounded-md border border-frame bg-panel-alt px-3 py-1 text-xs font-medium text-fg cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(product);
                                    setModalOpen(true);
                                  }}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                                >
                                  <Edit3
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(product.id)}
                                  aria-label={`Delete ${product.name}`}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-canvas text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'submissions' ? (
        <AdminSubmissionsTab
          user={user}
          submissions={submissions}
          loading={loadingData}
          onRefresh={loadAdminData}
          onCatalogMutated={onCatalogMutated}
        />
      ) : activeTab === 'discounts' ? (
        <AdminDiscountsTab
          user={user}
          products={products}
          onDiscountsChanged={onCatalogMutated}
        />
      ) : activeTab === 'delivery' ? (
        <AdminDeliveryTab
          user={user}
          onSettingsChanged={onCatalogMutated}
        />
      ) : activeTab === 'reviews' ? (
        <AdminReviewsTab onReviewsChanged={onCatalogMutated} />
      ) : activeTab === 'policies' ? (
        <AdminPoliciesTab user={user} onPoliciesChanged={onCatalogMutated} />
      ) : activeTab === 'orders' ? (
        <AdminOrdersTab
          user={user}
          products={products}
          productFiles={productFiles}
        />
      ) : activeTab === 'analytics' ? (
        <AdminAnalyticsTab user={user} products={products} />
      ) : activeTab === 'customers' ? (
        <AdminCustomersTab user={user} />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <form
              onSubmit={handleAddAdmin}
              className="rounded-lg border border-frame bg-panel p-6"
            >
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Grant Admin Access</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-fg-muted">
                Add a colleague&apos;s verified Google email so they can sign in
                and manage catalog products. Only you (the owner) can add or
                revoke admins.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-email-input"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Google Email Address
                  </label>
                  <input
                    id="admin-email-input"
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="teammate@gmail.com"
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-name-input"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Name / Role Label
                  </label>
                  <input
                    id="admin-name-input"
                    type="text"
                    required
                    maxLength={100}
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="e.g. Store Manager"
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={addingAdmin}
                  className="min-h-[42px] w-full rounded-md bg-cta px-5 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
                >
                  {addingAdmin ? 'Adding...' : 'Authorize User'}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-lg border border-frame bg-panel">
              <div className="border-b border-frame bg-panel-alt px-5 py-3.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-fg">
                  Authorized Accounts
                </h2>
              </div>

              <ul className="divide-y divide-frame">
                <li className="flex items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-fg">
                      {OWNER_EMAIL}
                    </p>
                    <p className="text-xs text-fg-muted">
                      Primary Owner · Full catalog &amp; admin management
                    </p>
                  </div>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-accent-gold">
                    Owner
                  </span>
                </li>

                {admins.length === 0 ? (
                  <li className="px-5 py-8 text-center text-xs text-fg-muted">
                    No additional admins added yet. Only your owner account can
                    currently access the Admin Catalog.
                  </li>
                ) : (
                  admins.map((member) => {
                    const confirming = confirmRevokeId === member.id;
                    return (
                      <li
                        key={member.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-fg">
                            {member.email}
                          </p>
                          <p className="text-xs text-fg-muted">
                            {member.displayName}
                            {member.createdAt
                              ? ` · Added ${member.createdAt}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleRevokeAdmin(member)}
                                className="min-h-[34px] rounded-md bg-red-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                              >
                                Confirm Revoke
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="min-h-[34px] rounded-md border border-frame bg-panel-alt px-3 py-1 text-xs text-fg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(member.id)}
                              className="min-h-[36px] rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs font-medium text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          </div>
        </div>
      )}

      <AdminProductModal
        key={editingProduct?.id ?? (modalOpen ? 'new-product' : 'closed')}
        isOpen={modalOpen}
        editingProduct={editingProduct}
        initialDeliveryFile={
          editingProduct ? (productFiles[editingProduct.id] ?? null) : null
        }
        existingFileOwners={existingFileOwners}
        suggestedCode={suggestedCode}
        onClose={() => {
          setModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
      />
    </section>
  );
}

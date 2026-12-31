import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  ImagePlus,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import { DEFAULT_STORE_POLICIES } from '../lib/defaultPolicies';
import { auth, googleProvider } from '../lib/firebase';
import { compressDeviceImage } from '../lib/imageUpload';
import {
  createEmptySubmissionDraft,
  createSellerSubmission,
  DEFAULT_COMMISSION_PERCENT,
  deleteSellerSubmission,
  DIGITAL_MARKETPLACE_CATEGORIES,
  fetchMySubmissions,
  resubmitSellerSubmission,
  submissionToDraft,
  validateSellerSubmissionDraft,
} from '../lib/marketplaceService';
import type {
  DigitalProductCategory,
  SellerSubmission,
  SellerSubmissionDraft,
  SellerSubmissionStatus,
  StorePolicies,
} from '../types/store';
import {
  EMAIL_SIGNIN_STORAGE_KEY_ORDERS,
  EMAIL_SIGNIN_TARGET_KEY,
} from './OrderHistoryPage';
import { TermsModal } from './TermsModal';

interface SellDigitalPageProps {
  user: User | null;
  authReady: boolean;
  policies?: StorePolicies;
  onBackToStorefront: () => void;
  pendingEmailLink?: boolean;
  initialEmailLinkError?: string | null;
  onEmailLinkResolved?: () => void;
}

const STATUS_META: Record<
  SellerSubmissionStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Pending Review',
    className: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  },
  needs_changes: {
    label: 'Changes Requested',
    className: 'border-accent-blue/60 bg-accent-blue/10 text-accent-blue',
  },
  approved: {
    label: 'Approved & Live',
    className: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  },
  rejected: {
    label: 'Not Approved',
    className: 'border-red-400/50 bg-red-500/10 text-red-300',
  },
};

export function SellDigitalPage({
  user,
  authReady,
  policies = DEFAULT_STORE_POLICIES,
  onBackToStorefront,
  pendingEmailLink = false,
  initialEmailLinkError = null,
  onEmailLinkResolved,
}: SellDigitalPageProps) {
  const [activeTab, setActiveTab] = useState<'submit' | 'mine'>('submit');
  const [submissions, setSubmissions] = useState<SellerSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [draft, setDraft] = useState<SellerSubmissionDraft>(() =>
    createEmptySubmissionDraft()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auth states matching OrderHistoryPage / AdminCatalog
  const [emailInput, setEmailInput] = useState('');
  const [sendingLink, setSendingLink] = useState(false);
  const [completingLink, setCompletingLink] = useState(false);
  const [emailLinkSentTo, setEmailLinkSentTo] = useState<string | null>(null);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [authError, setAuthError] = useState<string | null>(
    initialEmailLinkError
  );
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const formatAuthError = useCallback((err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in window was closed before completing.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Pop-up was blocked. Use the one-tap email link above instead.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many requests. Please wait a minute and try again.';
    }
    if (
      code === 'auth/invalid-action-code' ||
      code === 'auth/expired-action-code'
    ) {
      return 'This sign-in link has expired or was already used. Request a fresh link below.';
    }
    return 'Unable to complete sign-in right now. Please try again.';
  }, []);

  useEffect(() => {
    if (initialEmailLinkError) setAuthError(initialEmailLinkError);
  }, [initialEmailLinkError]);

  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      setAuthError(formatAuthError(err));
    });
  }, [formatAuthError]);

  const loadMySubmissions = useCallback(async () => {
    if (!user) return;
    setLoadingSubs(true);
    try {
      const list = await fetchMySubmissions(user.uid);
      setSubmissions(list);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not load your submissions right now. Please refresh and try again.',
      });
    } finally {
      setLoadingSubs(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      setDraft((prev) => ({
        ...prev,
        sellerName: prev.sellerName || user.displayName || '',
      }));
      void loadMySubmissions();
    }
  }, [authReady, user, loadMySubmissions]);

  const earningsPreview = useMemo(() => {
    const raw = Number(draft.price);
    if (!Number.isFinite(raw) || raw < 100) {
      return { price: 0, fee: 0, net: 0 };
    }
    const price = Math.round(raw);
    const fee = Math.round((price * DEFAULT_COMMISSION_PERCENT) / 100);
    return { price, fee, net: price - fee };
  }, [draft.price]);

  const handleSendLink = async (e: React.FormEvent) => {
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
      const continueUrl = `${window.location.origin}${window.location.pathname}?view=sell#sell`;
      await sendSignInLinkToEmail(auth, trimmed, {
        url: continueUrl,
        handleCodeInApp: true,
      });
      try {
        window.localStorage.setItem(EMAIL_SIGNIN_STORAGE_KEY_ORDERS, trimmed);
        window.localStorage.setItem(EMAIL_SIGNIN_TARGET_KEY, 'sell');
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

  const handleCompleteLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError(
        'Please enter the exact email address you requested the link for.'
      );
      return;
    }
    setAuthError(null);
    setCompletingLink(true);
    try {
      await signInWithEmailLink(auth, trimmed, window.location.href);
      try {
        window.localStorage.removeItem(EMAIL_SIGNIN_STORAGE_KEY_ORDERS);
        window.localStorage.removeItem(EMAIL_SIGNIN_TARGET_KEY);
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

  const handleGoogleSignIn = async () => {
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setAuthError(null);
    setSigningInGoogle(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleGoogleRedirect = async () => {
    if (!termsAccepted) {
      setAuthError('Please agree to the Terms & Conditions before signing in.');
      return;
    }
    setAuthError(null);
    setSigningInGoogle(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
      setSigningInGoogle(false);
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setFeedback(null);
    try {
      const result = await compressDeviceImage(file);
      setDraft((prev) => ({ ...prev, imageUrl: result.dataUrl }));
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not process that cover image. Try another photo.',
      });
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);

    const validated = validateSellerSubmissionDraft(draft);
    if (!validated.ok) {
      setFeedback({ type: 'error', text: validated.error });
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await resubmitSellerSubmission(editingId, validated.data);
        setFeedback({
          type: 'success',
          text: `"${validated.data.title}" has been updated and resubmitted for manual review. Approval can take up to 7 days or longer.`,
        });
      } else {
        await createSellerSubmission(user, validated.data);
        setFeedback({
          type: 'success',
          text: `"${validated.data.title}" has been submitted for manual review! Please allow up to 7 days or longer for approval — you can track its status in My Submissions.`,
        });
      }
      setEditingId(null);
      setDraft(createEmptySubmissionDraft(validated.data.sellerName));
      await loadMySubmissions();
      setActiveTab('mine');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit right now.';
      setFeedback({
        type: 'error',
        text: msg.startsWith('{')
          ? 'Could not save your submission. Please verify all fields use valid HTTPS links and try again.'
          : msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (sub: SellerSubmission) => {
    setEditingId(sub.id);
    setDraft(submissionToDraft(sub));
    setFeedback(null);
    setActiveTab('submit');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (sub: SellerSubmission) => {
    setFeedback(null);
    try {
      await deleteSellerSubmission(sub.id);
      setConfirmDeleteId(null);
      if (editingId === sub.id) {
        setEditingId(null);
        setDraft(createEmptySubmissionDraft(user?.displayName || ''));
      }
      await loadMySubmissions();
      setFeedback({
        type: 'success',
        text: `Removed "${sub.title}" from your submissions.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not delete that submission right now.',
      });
    }
  };

  if (!authReady) {
    return (
      <section className="mx-auto max-w-[960px] px-6 py-24 text-center">
        <p className="text-sm text-fg-muted">Loading creator portal...</p>
      </section>
    );
  }

  const reviewNoticeBanner = (
    <div className="rounded-lg border border-accent-gold/50 bg-accent-gold/10 px-5 py-4">
      <div className="flex items-start gap-3">
        <Clock
          className="mt-0.5 h-5 w-5 shrink-0 text-accent-gold"
          aria-hidden="true"
        />
        <div className="space-y-1 text-xs leading-relaxed text-fg">
          <p className="font-semibold text-accent-gold uppercase tracking-wider text-[11px]">
            Manual Review · Digital Products Only
          </p>
          <p>
            Every submitted digital product must be reviewed and approved by the
            VANFIREZ MUSEUM team before it appears in the store.{' '}
            <strong className="font-semibold text-fg">
              Approval can take up to 7 days (a full week) or even longer
            </strong>
            , depending on review queue volume.
          </p>
          <p className="text-fg-muted">
            Digital goods only for now (eBooks, guides, courses, toolkits,
            templates). Physical products are not open yet and will be added in
            a future phase.
          </p>
        </div>
      </div>
    </div>
  );

  if (!user) {
    return (
      <section className="mx-auto max-w-[600px] px-6 py-14 lg:py-20">
        <div className="space-y-6">
          {reviewNoticeBanner}

          <div className="rounded-lg border border-frame bg-panel p-8 shadow-sm">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-accent-gold">
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              <span>Creator Marketplace</span>
            </div>
            <h1 className="mt-2 font-serif text-3xl font-semibold text-fg">
              Sell Digital Products
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              Anyone can submit an original eBook, course, study guide, or
              toolkit to VANFIREZ MUSEUM. Sign in with a verified email to
              submit your listing and track approval status privately.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 border-y border-frame py-3.5 text-center text-xs">
              <div>
                <p className="font-serif text-lg font-semibold text-accent-gold tabular-nums">
                  {100 - DEFAULT_COMMISSION_PERCENT}%
                </p>
                <p className="text-[11px] text-fg-muted">Creator Keeps</p>
              </div>
              <div>
                <p className="font-serif text-lg font-semibold text-accent-blue tabular-nums">
                  {DEFAULT_COMMISSION_PERCENT}%
                </p>
                <p className="text-[11px] text-fg-muted">Platform Fee</p>
              </div>
              <div>
                <p className="font-serif text-lg font-semibold text-fg tabular-nums">
                  7+ days
                </p>
                <p className="text-[11px] text-fg-muted">Review Time</p>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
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
                className="mt-5 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-4 py-3 text-xs leading-relaxed text-fg"
              >
                We sent a one-tap sign-in link to{' '}
                <strong>{emailLinkSentTo}</strong>. Open your email (check Spam
                or Promotions too) and tap the link to open the seller form.
              </div>
            )}

            <form
              onSubmit={pendingEmailLink ? handleCompleteLink : handleSendLink}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="seller-auth-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  {pendingEmailLink
                    ? 'Confirm Your Email to Finish'
                    : 'Your Email Address'}
                </label>
                <input
                  id="seller-auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 min-h-[44px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <label
                htmlFor="seller-login-terms"
                className="flex items-start gap-2.5 rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-fg-muted cursor-pointer"
              >
                <input
                  id="seller-login-terms"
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

              <button
                type="submit"
                disabled={sendingLink || completingLink || !termsAccepted}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>
                  {pendingEmailLink
                    ? completingLink
                      ? 'Verifying...'
                      : 'Open Creator Portal'
                    : sendingLink
                      ? 'Sending Link...'
                      : 'Email Me a One-Tap Sign-In Link'}
                </span>
              </button>
            </form>

            {!pendingEmailLink && (
              <div className="mt-6 border-t border-frame pt-5">
                <button
                  type="button"
                  disabled={signingInGoogle || !termsAccepted}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg transition-colors hover:border-accent-gold disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <span>
                    {signingInGoogle
                      ? 'Opening Google...'
                      : 'Continue with Google'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={signingInGoogle || !termsAccepted}
                  onClick={() => void handleGoogleRedirect()}
                  className="mt-2.5 w-full text-center text-[11px] font-medium text-fg-muted underline underline-offset-4 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  Pop-up blocked? Sign in with Google redirect
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onBackToStorefront}
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-accent-gold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Storefront</span>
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

  return (
    <section className="mx-auto max-w-[1040px] px-6 py-12 lg:py-16">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-6">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-accent-gold">
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Digital Creator Portal</span>
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold text-fg sm:text-4xl">
            Sell Your Digital Products
          </h1>
          <p className="mt-1 text-xs text-fg-muted">
            Signed in as <strong className="text-fg">{user.email}</strong> ·
            Your contact &amp; payout details are private and only visible to
            you and our reviewers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToStorefront}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Storefront</span>
          </button>
          <button
            type="button"
            onClick={() => void loadMySubmissions()}
            disabled={loadingSubs}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingSubs ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel-alt px-3.5 py-2 text-xs font-medium text-fg-muted hover:border-red-400 hover:text-fg cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="mt-6">{reviewNoticeBanner}</div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-5 flex items-start justify-between gap-4 rounded-md border px-4 py-3 text-xs leading-relaxed ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-accent-gold/60 bg-accent-gold/10 text-fg'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Seller portal sections"
        className="mt-7 inline-flex flex-wrap items-center gap-1 rounded-lg border border-frame bg-panel p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'submit'}
          onClick={() => setActiveTab('submit')}
          className={`min-h-[38px] rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'submit'
              ? 'bg-cta text-cta-ink'
              : 'text-fg-muted hover:text-fg'
          }`}
        >
          {editingId ? 'Edit Submission' : 'Submit Digital Product'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mine'}
          onClick={() => setActiveTab('mine')}
          className={`min-h-[38px] rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'mine'
              ? 'bg-cta text-cta-ink'
              : 'text-fg-muted hover:text-fg'
          }`}
        >
          My Submissions ({submissions.length})
        </button>
      </div>

      {activeTab === 'submit' ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-7 space-y-6 rounded-lg border border-frame bg-panel p-6 lg:p-8"
        >
          {editingId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent-blue/50 bg-accent-blue/10 px-4 py-3 text-xs text-fg">
              <span>
                Editing an existing submission. Saving resets its status to{' '}
                <strong>Pending Review</strong>.
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setDraft(
                    createEmptySubmissionDraft(user.displayName || '')
                  );
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
              >
                Cancel Edit
              </button>
            </div>
          )}

          {/* 1. Product details */}
          <div className="space-y-4">
            <h2 className="border-b border-frame pb-2 font-serif text-xl font-semibold text-fg">
              1. Digital Product Details
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="sub-title"
                  className="block text-xs font-semibold text-fg"
                >
                  Product Title *
                </label>
                <input
                  id="sub-title"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="e.g. Student Cashflow — 7 Phone-Only Hustles"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-category"
                  className="block text-xs font-semibold text-fg"
                >
                  Category (Digital Only) *
                </label>
                <select
                  id="sub-category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      category: e.target.value as DigitalProductCategory,
                    }))
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                >
                  {DIGITAL_MARKETPLACE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="sub-price"
                  className="block text-xs font-semibold text-fg"
                >
                  Selling Price in NGN (₦) *
                </label>
                <input
                  id="sub-price"
                  type="number"
                  required
                  min={100}
                  max={100000000}
                  step={50}
                  value={draft.price}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, price: e.target.value }))
                  }
                  placeholder="e.g. 5000"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                />
              </div>
            </div>

            {earningsPreview.price > 0 && (
              <div className="grid grid-cols-1 gap-3 rounded-md border border-frame bg-canvas px-4 py-3 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-fg-muted">Buyer Pays</p>
                  <p className="mt-0.5 font-semibold text-fg tabular-nums">
                    {formatNaira(earningsPreview.price)}
                  </p>
                </div>
                <div>
                  <p className="text-fg-muted">
                    Platform Fee ({DEFAULT_COMMISSION_PERCENT}% default)
                  </p>
                  <p className="mt-0.5 font-semibold text-accent-blue tabular-nums">
                    {formatNaira(earningsPreview.fee)}
                  </p>
                </div>
                <div>
                  <p className="text-fg-muted">Estimated You Keep</p>
                  <p className="mt-0.5 font-semibold text-accent-gold tabular-nums">
                    {formatNaira(earningsPreview.net)} per sale
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sub-format"
                  className="block text-xs font-semibold text-fg"
                >
                  Format / File Type
                </label>
                <input
                  id="sub-format"
                  type="text"
                  maxLength={160}
                  value={draft.format}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, format: e.target.value }))
                  }
                  placeholder="e.g. PDF eBook · 64 Pages"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-scope"
                  className="block text-xs font-semibold text-fg"
                >
                  License / What&apos;s Included
                </label>
                <input
                  id="sub-scope"
                  type="text"
                  maxLength={160}
                  value={draft.scope}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, scope: e.target.value }))
                  }
                  placeholder="e.g. Personal use + lifetime updates"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sub-short-desc"
                className="block text-xs font-semibold text-fg"
              >
                Short Storefront Summary (10–320 characters) *
              </label>
              <input
                id="sub-short-desc"
                type="text"
                required
                minLength={10}
                maxLength={320}
                value={draft.shortDescription}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, shortDescription: e.target.value }))
                }
                placeholder="One punchy sentence describing what buyers gain."
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sub-full-desc"
                className="block text-xs font-semibold text-fg"
              >
                Full Description (10–2,000 characters) *
              </label>
              <textarea
                id="sub-full-desc"
                required
                rows={4}
                minLength={10}
                maxLength={2000}
                value={draft.fullDescription}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, fullDescription: e.target.value }))
                }
                placeholder="Outline the chapters, who this is for, and the exact outcomes buyers can expect."
                className="mt-1.5 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm text-fg focus:border-accent-gold focus:outline-none"
              />
            </div>

            {/* Cover image */}
            <div className="space-y-2.5 rounded-md border border-frame bg-canvas p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="sub-image-url"
                  className="text-xs font-semibold text-fg"
                >
                  Cover Image (HTTPS URL or Upload)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={(e) => void handleImageFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3 py-1 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                    <span>
                      {uploadingImage ? 'Optimizing...' : 'Upload Cover'}
                    </span>
                  </button>
                  {draft.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, imageUrl: '' }))
                      }
                      className="text-xs font-medium text-fg-muted underline underline-offset-2 hover:text-red-400 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <input
                id="sub-image-url"
                type="text"
                value={
                  draft.imageUrl.startsWith('data:image/')
                    ? ''
                    : draft.imageUrl
                }
                onChange={(e) =>
                  setDraft((p) => ({ ...p, imageUrl: e.target.value }))
                }
                placeholder={
                  draft.imageUrl.startsWith('data:image/')
                    ? 'Compressed image uploaded from your device'
                    : 'https://example.com/cover.jpg (optional)'
                }
                className="min-h-[40px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-xs text-fg focus:border-accent-gold focus:outline-none"
              />
              {draft.imageUrl && (
                <div className="pt-1">
                  <img
                    src={draft.imageUrl}
                    alt="Cover preview"
                    className="h-32 w-auto rounded border border-frame object-cover"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 2. Private delivery link */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frame pb-2">
              <h2 className="font-serif text-xl font-semibold text-fg">
                2. Private Buyer Delivery File
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-gold">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Hidden until purchased</span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="sub-delivery-url"
                  className="block text-xs font-semibold text-fg"
                >
                  Primary Download Link (must start with https://) *
                </label>
                <input
                  id="sub-delivery-url"
                  type="url"
                  required
                  value={draft.deliveryUrl}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, deliveryUrl: e.target.value }))
                  }
                  placeholder="https://drive.google.com/file/d/..."
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-fg-muted">
                  Only shared automatically with verified paying buyers after
                  your product is approved. Make sure link permissions allow
                  &quot;Anyone with the link can view/download&quot;.
                </p>
              </div>

              <div>
                <label
                  htmlFor="sub-file-label"
                  className="block text-xs font-semibold text-fg"
                >
                  Primary File Label *
                </label>
                <input
                  id="sub-file-label"
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={draft.fileLabel}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, fileLabel: e.target.value }))
                  }
                  placeholder="e.g. Full eBook PDF (48 pages)"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-preview-url"
                  className="block text-xs font-semibold text-fg"
                >
                  Optional Public Sample / Preview Link
                </label>
                <input
                  id="sub-preview-url"
                  type="url"
                  value={draft.previewUrl}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, previewUrl: e.target.value }))
                  }
                  placeholder="https://... (optional Look Inside sample)"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-secondary-url"
                  className="block text-xs font-semibold text-fg"
                >
                  Optional Bonus / Second File Link
                </label>
                <input
                  id="sub-secondary-url"
                  type="url"
                  value={draft.secondaryUrl}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, secondaryUrl: e.target.value }))
                  }
                  placeholder="https://... (e.g. EPUB or worksheet pack)"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-secondary-label"
                  className="block text-xs font-semibold text-fg"
                >
                  Bonus / Second File Label
                </label>
                <input
                  id="sub-secondary-label"
                  type="text"
                  maxLength={160}
                  value={draft.secondaryLabel}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, secondaryLabel: e.target.value }))
                  }
                  placeholder="e.g. Printable Worksheet ZIP"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="sub-delivery-note"
                  className="block text-xs font-semibold text-fg"
                >
                  Buyer Instructions / Access Note (Optional)
                </label>
                <textarea
                  id="sub-delivery-note"
                  rows={2}
                  maxLength={1000}
                  value={draft.deliveryNote}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, deliveryNote: e.target.value }))
                  }
                  placeholder="Any password, reading tip, or support note for buyers after payment."
                  className="mt-1.5 w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 3. Creator & Payout Details (Strictly private) */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frame pb-2">
              <h2 className="font-serif text-xl font-semibold text-fg">
                3. Creator Info &amp; Payout Details
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-gold">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Private to you &amp; reviewers</span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sub-seller-name"
                  className="block text-xs font-semibold text-fg"
                >
                  Public Creator / Brand Name *
                </label>
                <input
                  id="sub-seller-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={draft.sellerName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, sellerName: e.target.value }))
                  }
                  placeholder="Shown publicly on your approved listing"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-seller-phone"
                  className="block text-xs font-semibold text-fg"
                >
                  Phone / WhatsApp / Telegram *
                </label>
                <input
                  id="sub-seller-phone"
                  type="text"
                  required
                  minLength={6}
                  maxLength={40}
                  value={draft.sellerPhone}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, sellerPhone: e.target.value }))
                  }
                  placeholder="e.g. +234 800 000 0000"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-bank-name"
                  className="block text-xs font-semibold text-fg"
                >
                  Payout Bank / Provider *
                </label>
                <input
                  id="sub-bank-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={draft.payoutBankName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, payoutBankName: e.target.value }))
                  }
                  placeholder="e.g. GTBank, OPay, Kuda, Access Bank"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sub-account-num"
                  className="block text-xs font-semibold text-fg"
                >
                  Payout Account Number *
                </label>
                <input
                  id="sub-account-num"
                  type="text"
                  required
                  minLength={6}
                  maxLength={20}
                  value={draft.payoutAccountNumber}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      payoutAccountNumber: e.target.value,
                    }))
                  }
                  placeholder="e.g. 0123456789"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 font-mono text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="sub-account-name"
                  className="block text-xs font-semibold text-fg"
                >
                  Account Holder Name *
                </label>
                <input
                  id="sub-account-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={draft.payoutAccountName}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      payoutAccountName: e.target.value,
                    }))
                  }
                  placeholder="Exact full name on your bank account"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Terms confirmation */}
          <label
            htmlFor="sub-terms-accepted"
            className="flex items-start gap-3 rounded-md border border-accent-gold/50 bg-accent-gold/10 px-4 py-3.5 text-xs leading-relaxed text-fg cursor-pointer"
          >
            <input
              id="sub-terms-accepted"
              type="checkbox"
              checked={draft.termsAccepted}
              onChange={(e) =>
                setDraft((p) => ({ ...p, termsAccepted: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#d4af5a] cursor-pointer"
            />
            <span>
              I confirm this is a <strong>digital product</strong> that I own or
              have the legal rights to sell, that my download link works
              properly, and I understand{' '}
              <strong>
                manual approval can take up to 7 days (a week) or even longer
              </strong>
              .
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-frame pt-5">
            <p className="text-xs text-fg-muted">
              Review time: up to 7+ days · Default platform fee:{' '}
              {DEFAULT_COMMISSION_PERCENT}%
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-md bg-cta px-6 py-3 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Submitting...'
                  : editingId
                    ? 'Save & Resubmit for Review'
                    : 'Submit for Approval'}
              </span>
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-7 space-y-4">
          {loadingSubs ? (
            <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
              Loading your submissions...
            </div>
          ) : submissions.length === 0 ? (
            <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
              <FileText
                className="mx-auto h-8 w-8 text-accent-gold/70"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-serif text-2xl font-semibold text-fg">
                No submissions yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">
                Submit your first eBook, course, or toolkit. Once approved
                (review may take 7+ days), it goes live automatically in the
                VANFIREZ MUSEUM store.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className="mt-5 inline-flex min-h-[42px] items-center rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
              >
                Submit a Digital Product
              </button>
            </div>
          ) : (
            submissions.map((sub) => {
              const meta = STATUS_META[sub.status];
              const canEdit =
                sub.status === 'pending' || sub.status === 'needs_changes';
              const canDelete = sub.status !== 'approved';
              const fee = Math.round((sub.price * sub.commissionPercent) / 100);
              const sellerNet = sub.price - fee;
              const isConfirming = confirmDeleteId === sub.id;

              return (
                <article
                  key={sub.id}
                  className="rounded-lg border border-frame bg-panel p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-4">
                    <div className="flex items-start gap-4">
                      {sub.imageUrl && (
                        <img
                          src={sub.imageUrl}
                          alt={sub.imageAlt || sub.title}
                          className="h-16 w-16 shrink-0 rounded border border-frame object-cover"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-fg-muted">
                            {sub.category}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-serif text-xl font-semibold text-fg">
                          {sub.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-fg-muted">
                          {sub.createdAt ? `Submitted ${sub.createdAt}` : 'Submitted'}{' '}
                          · Review takes up to 7+ days
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-serif text-2xl font-semibold text-fg tabular-nums">
                        {formatNaira(sub.price)}
                      </p>
                      <p className="text-[11px] text-fg-muted tabular-nums">
                        You earn {formatNaira(sellerNet)} ({100 - sub.commissionPercent}%)
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-fg-muted">
                    {sub.shortDescription}
                  </p>

                  {sub.adminNote && (
                    <div className="mt-4 rounded-md border border-accent-gold/40 bg-accent-gold/10 px-4 py-3 text-xs text-fg">
                      <p className="font-semibold uppercase tracking-wider text-[10px] text-accent-gold">
                        Reviewer Feedback
                      </p>
                      <p className="mt-1 leading-relaxed">{sub.adminNote}</p>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <a
                      href={sub.deliveryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-blue hover:text-fg"
                    >
                      <span>Check submitted file link</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(sub)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {sub.status === 'needs_changes'
                              ? 'Fix & Resubmit'
                              : 'Edit'}
                          </span>
                        </button>
                      )}
                      {canDelete &&
                        (isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDelete(sub)}
                              className="min-h-[34px] rounded-md bg-red-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] rounded-md border border-frame bg-panel-alt px-3 py-1 text-xs text-fg cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sub.id)}
                            aria-label={`Delete ${sub.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-canvas text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ))}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}

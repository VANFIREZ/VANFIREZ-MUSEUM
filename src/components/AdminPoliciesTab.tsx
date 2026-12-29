import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import { fetchStorePolicies, saveStorePolicies } from '../lib/catalogService';
import { DEFAULT_STORE_POLICIES } from '../lib/defaultPolicies';
import type { PolicyFaqItem, StorePolicies } from '../types/store';
import { PoliciesPage } from './PoliciesPage';

interface AdminPoliciesTabProps {
  user: User;
  onPoliciesChanged: () => Promise<void>;
}

export function AdminPoliciesTab({
  user,
  onPoliciesChanged,
}: AdminPoliciesTabProps) {
  const [policies, setPolicies] = useState<StorePolicies>({
    ...DEFAULT_STORE_POLICIES,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const current = await fetchStorePolicies();
      setPolicies(current);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const handleSave = async (nextPublished: boolean) => {
    setSaving(true);
    setFeedback(null);
    try {
      await saveStorePolicies(
        {
          published: nextPublished,
          refundPolicy: policies.refundPolicy,
          deliveryPolicy: policies.deliveryPolicy,
          privacyPolicy: policies.privacyPolicy,
          termsOfService: policies.termsOfService,
          faqItems: policies.faqItems,
        },
        user.uid
      );
      setPolicies((prev) => ({ ...prev, published: nextPublished }));
      await onPoliciesChanged();
      setFeedback({
        type: 'success',
        text: nextPublished
          ? 'Policies & FAQ are now published live! Customers can open them from your footer.'
          : 'Saved as Draft (hidden from customers). Preview and edit anytime before publishing.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not save policies right now. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFaq = (
    idx: number,
    field: keyof PolicyFaqItem,
    val: string
  ) => {
    setPolicies((prev) => ({
      ...prev,
      faqItems: prev.faqItems.map((item, i) =>
        i === idx ? { ...item, [field]: val } : item
      ),
    }));
  };

  const handleAddFaq = () => {
    if (policies.faqItems.length >= 20) return;
    setPolicies((prev) => ({
      ...prev,
      faqItems: [...prev.faqItems, { question: '', answer: '' }],
    }));
  };

  const handleRemoveFaq = (idx: number) => {
    setPolicies((prev) => ({
      ...prev,
      faqItems: prev.faqItems.filter((_, i) => i !== idx),
    }));
  };

  if (previewOpen) {
    return (
      <div className="mt-6 rounded-lg border border-frame bg-canvas">
        <PoliciesPage
          policies={policies}
          previewMode
          onBack={() => setPreviewOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-accent-gold" aria-hidden="true" />
            <h2 className="font-serif text-2xl font-semibold text-fg">
              Policies &amp; FAQ
            </h2>
            {policies.published ? (
              <span className="rounded border border-accent-gold/50 bg-accent-gold/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent-gold">
                Live on Storefront
              </span>
            ) : (
              <span className="rounded border border-amber-500/50 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                Draft — Hidden from Customers
              </span>
            )}
          </div>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-fg-muted">
            Read and edit every policy below so you understand and agree with
            every promise made to your buyers. Nothing shows on your public
            website until you click <strong className="text-fg">Publish Policies Live</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-semibold text-fg hover:border-accent-gold cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
            <span>Preview Page</span>
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave(false)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-frame bg-panel-alt px-4 py-2 text-xs font-semibold text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{policies.published ? 'Revert to Draft' : 'Save Draft'}</span>
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-cta px-4 py-2 text-xs font-semibold text-cta-ink hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {saving
                ? 'Saving...'
                : policies.published
                  ? 'Save Live Updates'
                  : 'Publish Policies Live'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-accent-gold/50 bg-accent-gold/10 text-fg'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel p-8 text-center text-sm text-fg-muted">
          Loading policies draft...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-lg border border-frame bg-panel p-5">
            <label
              htmlFor="pol-refund"
              className="block text-xs font-semibold uppercase tracking-wider text-accent-gold"
            >
              1. Refund &amp; Return Policy
            </label>
            <p className="mt-1 text-xs text-fg-muted">
              <strong>Why this matters:</strong> Protects you from unfair
              refund claims on downloadable PDFs/EPUBs while reassuring buyers
              that broken files or damaged physical goods will be fixed.
            </p>
            <textarea
              id="pol-refund"
              rows={6}
              maxLength={4000}
              value={policies.refundPolicy}
              onChange={(e) =>
                setPolicies((p) => ({ ...p, refundPolicy: e.target.value }))
              }
              className="mt-3 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-frame bg-panel p-5">
            <label
              htmlFor="pol-delivery"
              className="block text-xs font-semibold uppercase tracking-wider text-accent-gold"
            >
              2. Delivery &amp; Shipping Timeline
            </label>
            <p className="mt-1 text-xs text-fg-muted">
              <strong>Why this matters:</strong> Tells buyers how fast digital
              links arrive and sets clear expectations for Enugu State, Nigeria,
              and international delivery days so they don&apos;t panic after paying.
            </p>
            <textarea
              id="pol-delivery"
              rows={7}
              maxLength={4000}
              value={policies.deliveryPolicy}
              onChange={(e) =>
                setPolicies((p) => ({ ...p, deliveryPolicy: e.target.value }))
              }
              className="mt-3 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-frame bg-panel p-5">
            <label
              htmlFor="pol-privacy"
              className="block text-xs font-semibold uppercase tracking-wider text-accent-gold"
            >
              3. Privacy Policy
            </label>
            <p className="mt-1 text-xs text-fg-muted">
              <strong>Why this matters:</strong> Explains in plain words that
              you only collect details needed to deliver orders, never see card
              PINs (Flutterwave handles payments), and never sell emails.
            </p>
            <textarea
              id="pol-privacy"
              rows={6}
              maxLength={4000}
              value={policies.privacyPolicy}
              onChange={(e) =>
                setPolicies((p) => ({ ...p, privacyPolicy: e.target.value }))
              }
              className="mt-3 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-frame bg-panel p-5">
            <label
              htmlFor="pol-terms"
              className="block text-xs font-semibold uppercase tracking-wider text-accent-gold"
            >
              4. Terms of Service
            </label>
            <p className="mt-1 text-xs text-fg-muted">
              <strong>Why this matters:</strong> States your store rules—prices
              are in Naira (₦), paid digital books are for personal use (not to
              be resold or leaked), and where buyers contact you for help.
            </p>
            <textarea
              id="pol-terms"
              rows={6}
              maxLength={4000}
              value={policies.termsOfService}
              onChange={(e) =>
                setPolicies((p) => ({ ...p, termsOfService: e.target.value }))
              }
              className="mt-3 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-frame bg-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-accent-gold">
                  5. Frequently Asked Questions ({policies.faqItems.length})
                </p>
                <p className="mt-1 text-xs text-fg-muted">
                  Answers common buyer questions up front so fewer people hesitate
                  or have to message you before buying.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddFaq}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-panel-alt px-3 py-1.5 text-xs font-semibold text-fg hover:border-accent-gold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Question</span>
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {policies.faqItems.map((faq, idx) => (
                <div
                  key={idx}
                  className="rounded-md border border-frame bg-canvas p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
                      FAQ #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveFaq(idx)}
                      aria-label={`Remove FAQ ${idx + 1}`}
                      className="text-fg-muted hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={faq.question}
                    onChange={(e) =>
                      handleUpdateFaq(idx, 'question', e.target.value)
                    }
                    placeholder="Question..."
                    className="min-h-[38px] w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-sm font-medium text-fg focus:border-accent-gold focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={faq.answer}
                    onChange={(e) =>
                      handleUpdateFaq(idx, 'answer', e.target.value)
                    }
                    placeholder="Clear, friendly answer..."
                    className="w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-xs leading-relaxed text-fg focus:border-accent-gold focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

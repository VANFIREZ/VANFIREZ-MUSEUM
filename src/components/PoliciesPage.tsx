import { ArrowLeft, HelpCircle, Lock, ShieldCheck, Truck } from 'lucide-react';
import type { StorePolicies } from '../types/store';

interface PoliciesPageProps {
  policies: StorePolicies;
  previewMode?: boolean;
  onBack: () => void;
}

export function PoliciesPage({
  policies,
  previewMode = false,
  onBack,
}: PoliciesPageProps) {
  return (
    <section className="mx-auto min-h-[70vh] max-w-[920px] bg-canvas px-6 py-12 text-fg lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted transition-colors hover:text-accent-gold cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{previewMode ? 'Back to Editor' : 'Back to Store'}</span>
      </button>

      {previewMode && !policies.published && (
        <div className="mt-5 rounded-lg border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <strong className="font-semibold text-amber-300">
            Draft Preview Only:
          </strong>{' '}
          Customers cannot see this page yet. Go back to the editor and click{' '}
          <strong className="text-fg">Publish Policies Live</strong> when you
          are happy with every section.
        </div>
      )}

      <div className="mt-6 border-b border-frame pb-6">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-accent-gold">
          Customer Trust &amp; Information
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
          Store Policies &amp; FAQ
        </h1>
        {policies.updatedAt && (
          <p className="mt-2 text-xs text-fg-muted">
            Last updated {policies.updatedAt}
          </p>
        )}
      </div>

      <div className="mt-8 space-y-6">
        <article className="rounded-lg border border-frame bg-panel p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Refund &amp; Return Policy</span>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg-muted">
            {policies.refundPolicy}
          </p>
        </article>

        <article className="rounded-lg border border-frame bg-panel p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>Delivery &amp; Shipping Timeline</span>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg-muted">
            {policies.deliveryPolicy}
          </p>
        </article>

        <article className="rounded-lg border border-frame bg-panel p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Privacy Policy</span>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg-muted">
            {policies.privacyPolicy}
          </p>
        </article>

        <article className="rounded-lg border border-frame bg-panel p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Terms of Service</span>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg-muted">
            {policies.termsOfService}
          </p>
        </article>

        {policies.faqItems.length > 0 && (
          <div className="rounded-lg border border-frame bg-panel p-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Frequently Asked Questions</span>
            </div>
            <div className="mt-4 divide-y divide-frame">
              {policies.faqItems.map((faq, idx) => (
                <div key={`${faq.question}-${idx}`} className="py-4 first:pt-0 last:pb-0">
                  <h2 className="text-sm font-semibold text-fg">
                    {faq.question}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

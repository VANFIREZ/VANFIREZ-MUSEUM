import { useEffect, useState } from 'react';
import { Check, FileText, X } from 'lucide-react';
import type { StorePolicies } from '../types/store';

type PolicyTab = 'terms' | 'privacy' | 'refund' | 'delivery';

interface TermsModalProps {
  isOpen: boolean;
  policies: StorePolicies;
  initialTab?: PolicyTab;
  onClose: () => void;
  onAccept?: () => void;
}

const TAB_LABELS: { id: PolicyTab; label: string }[] = [
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'refund', label: 'Refunds' },
  { id: 'delivery', label: 'Delivery' },
];

export function TermsModal({
  isOpen,
  policies,
  initialTab = 'terms',
  onClose,
  onAccept,
}: TermsModalProps) {
  const [activeTab, setActiveTab] = useState<PolicyTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const content =
    activeTab === 'terms'
      ? policies.termsOfService
      : activeTab === 'privacy'
        ? policies.privacyPolicy
        : activeTab === 'refund'
          ? policies.refundPolicy
          : policies.deliveryPolicy;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-pop-in flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-frame bg-canvas text-fg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-frame bg-panel px-6 py-4">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-accent-gold" aria-hidden="true" />
            <h2
              id="terms-modal-title"
              className="font-serif text-xl font-semibold text-fg"
            >
              Terms &amp; Policies
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close terms and policies"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-canvas text-fg hover:border-accent-gold cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-frame bg-panel/60 px-6 py-2.5">
          {TAB_LABELS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-cta text-cta-ink'
                  : 'border border-frame bg-canvas text-fg-muted hover:text-fg'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <p className="whitespace-pre-line text-sm leading-relaxed text-fg">
            {content}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-frame bg-panel px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-md border border-frame bg-canvas px-4 py-2 text-xs font-semibold text-fg-muted hover:text-fg cursor-pointer"
          >
            Close
          </button>
          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-cta px-5 py-2 text-xs font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>I Agree &amp; Continue</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

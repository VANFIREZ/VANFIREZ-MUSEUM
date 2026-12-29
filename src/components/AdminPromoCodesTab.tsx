import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Percent,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import {
  deletePromoCode,
  fetchAllPromoCodesForAdmin,
  upsertPromoCode,
} from '../lib/catalogService';
import { formatDiscountBadge, formatDiscountScopeLabel } from '../lib/pricing';
import {
  isPromoExpired,
  MAX_APPROVED_EMAILS,
  normalizePromoCode,
  parseBulkEmails,
} from '../lib/promoHash';
import { slugifyDocId } from '../lib/productValidation';
import type {
  DiscountGroup,
  DiscountScope,
  DiscountType,
  FlutterwaveTransaction,
  Product,
  PromoCodeRule,
  PromoMode,
} from '../types/store';

interface AdminPromoCodesTabProps {
  user: User;
  products: Product[];
}

const GROUP_OPTIONS: { value: DiscountGroup; label: string }[] = [
  { value: 'digital', label: 'All Digital Products' },
  { value: 'physical', label: 'All Physical Products' },
  { value: 'Digital Products', label: 'Category: Digital Products' },
  { value: 'Education', label: 'Category: Education' },
  { value: 'Technology', label: 'Category: Technology' },
  { value: 'Physical Products', label: 'Category: Physical Products' },
];

const MODE_OPTIONS: {
  id: PromoMode;
  title: string;
  subtitle: string;
  icon: typeof KeyRound;
}[] = [
  {
    id: 'code_anyone',
    title: 'Single Promo Code',
    subtitle: 'Create 1 code (e.g. VIP20) and share it with 100 or 1,000 people.',
    icon: KeyRound,
  },
  {
    id: 'email_auto',
    title: 'Approved Email List',
    subtitle: 'Paste hundreds of emails—applies automatically when they enter their email.',
    icon: Mail,
  },
  {
    id: 'code_and_email',
    title: 'Code + Approved Emails',
    subtitle: 'Private list AND secret code, so nobody can share it with outsiders.',
    icon: Lock,
  },
];

export function AdminPromoCodesTab({
  user,
  products,
}: AdminPromoCodesTabProps) {
  const [rules, setRules] = useState<PromoCodeRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [editingRule, setEditingRule] = useState<PromoCodeRule | null>(null);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<PromoMode>('code_anyone');
  const [code, setCode] = useState('');
  const [emailsText, setEmailsText] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percentage');
  const [value, setValue] = useState('20');
  const [scope, setScope] = useState<DiscountScope>('all');
  const [targetGroup, setTargetGroup] = useState<DiscountGroup>('digital');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [expiresAt, setExpiresAt] = useState('');
  const [maxUses, setMaxUses] = useState('0');
  const [onePerEmail, setOnePerEmail] = useState(false);
  const [liveUsageByCode, setLiveUsageByCode] = useState<Record<string, number>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsedEmails = useMemo(() => parseBulkEmails(emailsText), [emailsText]);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const idToken = await user.getIdToken().catch(() => null);
      const [list, txRes] = await Promise.all([
        fetchAllPromoCodesForAdmin(),
        idToken
          ? fetch('/api/payments/transactions', {
              headers: { Authorization: `Bearer ${idToken}` },
              cache: 'no-store',
            }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setRules(list);
      if (txRes && txRes.ok) {
        const json = (await txRes.json().catch(() => null)) as {
          transactions?: FlutterwaveTransaction[];
        } | null;
        const txs = Array.isArray(json?.transactions) ? json.transactions : [];
        const counts: Record<string, number> = {};
        for (const tx of txs) {
          if (tx.status !== 'successful' || tx.currency !== 'NGN') continue;
          const codeKey = normalizePromoCode(tx.promoCode || '');
          if (codeKey) {
            counts[codeKey] = (counts[codeKey] ?? 0) + 1;
          }
        }
        setLiveUsageByCode(counts);
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not load private promo codes right now.',
      });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const resetForm = () => {
    setEditingRule(null);
    setLabel('');
    setNote('');
    setMode('code_anyone');
    setCode('');
    setEmailsText('');
    setDiscountType('percentage');
    setValue('20');
    setScope('all');
    setTargetGroup('digital');
    setProductIds([]);
    setActive(true);
    setExpiresAt('');
    setMaxUses('0');
    setOnePerEmail(false);
  };

  const handleEdit = (rule: PromoCodeRule) => {
    setEditingRule(rule);
    setLabel(rule.label);
    setNote(rule.note);
    setMode(rule.mode);
    setCode(rule.code);
    setEmailsText(rule.approvedEmails.join('\n'));
    setDiscountType(rule.discountType);
    setValue(String(rule.value));
    setScope(rule.scope);
    setTargetGroup(rule.targetGroup || 'digital');
    setProductIds(rule.productIds);
    setActive(rule.active);
    setExpiresAt(rule.expiresAt);
    setMaxUses(String(rule.maxUses ?? 0));
    setOnePerEmail(Boolean(rule.onePerEmail));
    setFeedback(null);
  };

  const handleUploadEmailFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setEmailsText((prev) => (prev.trim() ? `${prev}\n${text}` : text));
      setFeedback({
        type: 'success',
        text: `Imported emails from "${file.name}". Review the count below before saving.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not read that file. Please upload a .txt or .csv file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleProduct = (productId: string) => {
    setProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const handleCopyCode = async (rule: PromoCodeRule) => {
    if (!rule.code) return;
    try {
      await navigator.clipboard.writeText(rule.code);
      setCopiedId(rule.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFeedback({
        type: 'error',
        text: 'Give this offer a short name (for example, "Returning Buyers VIP").',
      });
      return;
    }

    const cleanCode = mode === 'email_auto' ? '' : normalizePromoCode(code);
    if (mode !== 'email_auto' && cleanCode.length < 2) {
      setFeedback({
        type: 'error',
        text: 'Enter a promo code with at least 2 letters or numbers (e.g. VIP20).',
      });
      return;
    }

    if (mode !== 'code_anyone' && parsedEmails.emails.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Paste at least one valid email address for the approved email list.',
      });
      return;
    }

    const numericValue = Math.round(Number(value));
    if (!Number.isFinite(numericValue)) {
      setFeedback({ type: 'error', text: 'Enter a valid discount number.' });
      return;
    }
    if (discountType === 'percentage' && (numericValue < 1 || numericValue > 99)) {
      setFeedback({
        type: 'error',
        text: 'Percentage off must be between 1 and 99.',
      });
      return;
    }
    if (discountType === 'fixed_price' && numericValue < 0) {
      setFeedback({
        type: 'error',
        text: 'Fixed sale price cannot be negative.',
      });
      return;
    }
    if (scope === 'selected' && productIds.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Select at least one product for this offer.',
      });
      return;
    }

    const ruleId =
      editingRule?.id ||
      `promo-${slugifyDocId(cleanLabel).slice(0, 28)}-${Date.now().toString(36)}`;

    setSaving(true);
    try {
      await upsertPromoCode(
        ruleId,
        {
          label: cleanLabel,
          note: note.trim(),
          mode,
          code: cleanCode,
          approvedEmails: mode === 'code_anyone' ? [] : parsedEmails.emails,
          discountType,
          value: numericValue,
          scope,
          targetGroup: scope === 'group' ? targetGroup : '',
          productIds: scope === 'selected' ? productIds : [],
          active,
          expiresAt: expiresAt.trim(),
          maxUses: Math.min(100000, Math.max(0, Math.round(Number(maxUses) || 0))),
          onePerEmail,
          usedCount: editingRule
            ? Math.max(
                editingRule.usedCount ?? 0,
                cleanCode ? (liveUsageByCode[cleanCode] ?? 0) : 0
              )
            : 0,
        },
        user.uid,
        editingRule
      );
      setFeedback({
        type: 'success',
        text: editingRule
          ? `Updated "${cleanLabel}". Checkout rules synced immediately.`
          : mode === 'code_anyone'
            ? `Created promo code "${cleanCode}". Share that single code with as many people as you want.`
            : `Saved "${cleanLabel}" for ${parsedEmails.emails.length} approved email${parsedEmails.emails.length === 1 ? '' : 's'}.`,
      });
      resetForm();
      await loadRules();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save this private discount right now.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule: PromoCodeRule) => {
    setFeedback(null);
    try {
      await upsertPromoCode(
        rule.id,
        {
          label: rule.label,
          note: rule.note,
          mode: rule.mode,
          code: rule.code,
          approvedEmails: rule.approvedEmails,
          discountType: rule.discountType,
          value: rule.value,
          scope: rule.scope,
          targetGroup: rule.targetGroup,
          productIds: rule.productIds,
          active: !rule.active,
          expiresAt: rule.expiresAt,
          maxUses: rule.maxUses ?? 0,
          onePerEmail: Boolean(rule.onePerEmail),
          usedCount: Math.max(
            rule.usedCount ?? 0,
            rule.code ? (liveUsageByCode[rule.code] ?? 0) : 0
          ),
        },
        user.uid,
        rule
      );
      await loadRules();
      setFeedback({
        type: 'success',
        text: !rule.active
          ? `"${rule.label}" is now active.`
          : `"${rule.label}" is now paused.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not update offer status right now.',
      });
    }
  };

  const handleDelete = async (rule: PromoCodeRule) => {
    setFeedback(null);
    try {
      const remaining = rules.filter((r) => r.id !== rule.id);
      await deletePromoCode(rule, remaining, user.uid);
      setConfirmDeleteId(null);
      if (editingRule?.id === rule.id) resetForm();
      await loadRules();
      setFeedback({
        type: 'success',
        text: `Deleted "${rule.label}".`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not delete this offer right now.',
      });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-frame bg-panel p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>
                {editingRule ? 'Edit Private Offer' : 'Create Private Offer'}
              </span>
            </div>
            {editingRule && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted hover:text-fg cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel edit</span>
              </button>
            )}
          </div>

          <p className="text-xs leading-relaxed text-fg-muted">
            Hidden from public visitors. Share{' '}
            <strong className="text-fg">one promo code</strong> with hundreds of
            buyers, or paste <strong className="text-fg">hundreds of emails</strong>{' '}
            at once into one list. Your email list is kept strictly private.
          </p>

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs ${
                feedback.type === 'error'
                  ? 'border-red-400/50 bg-red-500/10 text-fg'
                  : 'border-accent-gold/50 bg-accent-gold/10 text-fg'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div>
            <p className="block text-xs font-semibold uppercase tracking-wider text-fg">
              Who Can Use This Discount?
            </p>
            <div className="mt-2 space-y-2">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`flex w-full items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-accent-gold bg-accent-gold/10'
                        : 'border-frame bg-canvas hover:border-accent-gold/60'
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        selected ? 'text-accent-gold' : 'text-fg-muted'
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block text-xs font-semibold text-fg">
                        {opt.title}
                      </span>
                      <span className="block text-[11px] leading-snug text-fg-muted">
                        {opt.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="promo-label"
              className="block text-xs font-semibold uppercase tracking-wider text-fg"
            >
              Offer Name
            </label>
            <input
              id="promo-label"
              type="text"
              required
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Returning Buyers VIP"
              className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
            />
          </div>

          {mode !== 'email_auto' && (
            <div>
              <label
                htmlFor="promo-code"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                Promo Code
              </label>
              <input
                id="promo-code"
                type="text"
                required
                maxLength={32}
                value={code}
                onChange={(e) => setCode(normalizePromoCode(e.target.value))}
                placeholder="e.g. VIP20 or STUDENT2026"
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 font-mono text-sm font-semibold uppercase tracking-wider text-fg placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-fg-muted">
                Letters, numbers, dashes, or underscores. Share this one code
                with everyone you want to discount.
              </p>
            </div>
          )}

          {mode !== 'code_anyone' && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="promo-emails"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Approved Emails (Bulk Paste)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.csv,text/plain,text/csv"
                    onChange={(e) => void handleUploadEmailFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-frame bg-panel-alt px-2.5 py-1 text-[11px] font-medium text-fg hover:border-accent-gold cursor-pointer"
                  >
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    <span>Upload CSV / TXT</span>
                  </button>
                </div>
              </div>
              <textarea
                id="promo-emails"
                rows={5}
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                placeholder={'Paste hundreds of emails at once:\nfriend1@gmail.com\nfriend2@gmail.com, friend3@yahoo.com'}
                className="mt-1.5 w-full rounded-md border border-frame bg-canvas px-3.5 py-2.5 font-mono text-xs text-fg placeholder:font-sans placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-accent-gold tabular-nums">
                  <Users className="h-3 w-3" aria-hidden="true" />
                  {parsedEmails.emails.length} valid email
                  {parsedEmails.emails.length === 1 ? '' : 's'} ready
                </span>
                {parsedEmails.duplicatesSkipped > 0 && (
                  <span className="text-fg-muted">
                    ({parsedEmails.duplicatesSkipped} duplicate
                    {parsedEmails.duplicatesSkipped === 1 ? '' : 's'} removed)
                  </span>
                )}
                {parsedEmails.invalidCount > 0 && (
                  <span className="text-amber-400">
                    ({parsedEmails.invalidCount} skipped)
                  </span>
                )}
                {parsedEmails.truncated && (
                  <span className="text-amber-400">
                    Capped at {MAX_APPROVED_EMAILS} emails per rule.
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-fg-muted">
                Tip: Go to <strong className="text-fg">Customers → Copy All Emails (BCC)</strong> and paste them right here in one click.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="promo-type"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                Discount Type
              </label>
              <select
                id="promo-type"
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              >
                <option value="percentage">Percentage off (%)</option>
                <option value="fixed_price">Fixed sale price (₦)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="promo-value"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                {discountType === 'percentage' ? 'Percent Off (%)' : 'Sale Price (₦)'}
              </label>
              <input
                id="promo-value"
                type="number"
                required
                min={discountType === 'percentage' ? 1 : 0}
                max={discountType === 'percentage' ? 99 : 100000000}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="promo-scope"
              className="block text-xs font-semibold uppercase tracking-wider text-fg"
            >
              Applies To
            </label>
            <select
              id="promo-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as DiscountScope)}
              className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
            >
              <option value="all">All store products</option>
              <option value="group">A group (Digital, Physical, or Category)</option>
              <option value="selected">Specific selected product(s)</option>
            </select>
          </div>

          {scope === 'group' && (
            <div>
              <label
                htmlFor="promo-group"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                Target Group
              </label>
              <select
                id="promo-group"
                value={targetGroup}
                onChange={(e) => setTargetGroup(e.target.value as DiscountGroup)}
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              >
                {GROUP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'selected' && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-fg">
                Choose Products ({productIds.length} selected)
              </p>
              <div className="mt-1.5 max-h-44 space-y-1.5 overflow-y-auto rounded-md border border-frame bg-canvas p-2.5">
                {products.length === 0 ? (
                  <p className="text-xs text-fg-muted">
                    Add products first to target them individually.
                  </p>
                ) : (
                  products.map((product) => {
                    const checked = productIds.includes(product.id);
                    return (
                      <label
                        key={product.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-panel-alt"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleProduct(product.id)}
                            className="h-4 w-4 accent-[#d4af5a]"
                          />
                          <span className="font-medium text-fg">
                            {product.name}
                          </span>
                        </span>
                        <span className="text-fg-muted tabular-nums">
                          {formatNaira(product.price)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="promo-expires"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                Expiry Date (Optional)
              </label>
              <input
                id="promo-expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="promo-note"
                className="block text-xs font-semibold uppercase tracking-wider text-fg"
              >
                Buyer Note (Optional)
              </label>
              <input
                id="promo-note"
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Thank you for returning!"
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-md border border-frame bg-canvas p-3.5 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-gold">
              Usage Limits (Optional)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="promo-max-uses"
                  className="block text-[11px] font-semibold text-fg"
                >
                  Max Total Uses (0 = unlimited)
                </label>
                <input
                  id="promo-max-uses"
                  type="number"
                  min={0}
                  max={100000}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="e.g. 50"
                  className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
                  <input
                    type="checkbox"
                    checked={onePerEmail}
                    onChange={(e) => setOnePerEmail(e.target.checked)}
                    className="h-4 w-4 accent-[#d4af5a]"
                  />
                  <span>Limit to 1 use per email</span>
                </label>
              </div>
            </div>
            <p className="text-[11px] leading-snug text-fg-muted">
              Checked automatically against real paid Flutterwave orders so nobody
              can exceed your cap.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 accent-[#d4af5a]"
            />
            <span>Active right away</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
          >
            {editingRule ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {saving
                ? 'Syncing offer...'
                : editingRule
                  ? 'Save Offer Changes'
                  : 'Create Private Offer'}
            </span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-7">
        <div className="flex items-center justify-between border-b border-frame pb-3">
          <div className="flex items-center gap-2">
            <Percent className="h-4 w-4 text-accent-gold" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-fg">
              Saved Private Offers ({rules.length})
            </h2>
          </div>
          <span className="text-xs text-fg-muted">
            Verified securely at checkout
          </span>
        </div>

        {loading ? (
          <div className="mt-6 rounded-lg border border-frame bg-panel p-8 text-center text-sm text-fg-muted">
            Loading private offers...
          </div>
        ) : rules.length === 0 ? (
          <div className="mt-6 rounded-lg border border-frame bg-panel p-8 text-center">
            <KeyRound
              className="mx-auto h-7 w-7 text-accent-gold"
              aria-hidden="true"
            />
            <p className="mt-3 font-serif text-xl font-semibold text-fg">
              No private offers yet
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-fg-muted">
              Create one promo code to share with any group of buyers, or paste
              hundreds of approved email addresses to reward specific people
              automatically at checkout.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {rules.map((rule) => {
              const expired = isPromoExpired(rule.expiresAt);
              const confirming = confirmDeleteId === rule.id;
              const badge = formatDiscountBadge({
                id: rule.id,
                label: rule.label,
                note: rule.note,
                discountType: rule.discountType,
                value: rule.value,
                scope: rule.scope,
                targetGroup: rule.targetGroup,
                productIds: rule.productIds,
                active: rule.active,
                showBanner: false,
              });
              const modeLabel =
                rule.mode === 'code_anyone'
                  ? 'Single Promo Code'
                  : rule.mode === 'email_auto'
                    ? 'Email Auto-Apply'
                    : 'Code + Approved Emails';

              return (
                <article
                  key={rule.id}
                  className="rounded-lg border border-frame bg-panel p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-cta px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-cta-ink">
                          {badge}
                        </span>
                        <span className="rounded border border-frame bg-panel-alt px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                          {modeLabel}
                        </span>
                        {expired ? (
                          <span className="rounded border border-red-400/50 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-400">
                            Expired
                          </span>
                        ) : rule.active ? (
                          <span className="rounded border border-accent-gold/50 bg-accent-gold/10 px-2 py-0.5 text-[11px] font-medium text-accent-gold">
                            Active
                          </span>
                        ) : (
                          <span className="rounded border border-frame bg-panel-alt px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                            Paused
                          </span>
                        )}
                        {(() => {
                          const liveUsed = rule.code ? (liveUsageByCode[rule.code] ?? 0) : 0;
                          const effectiveUsed = Math.max(rule.usedCount ?? 0, liveUsed);
                          const cap = rule.maxUses ?? 0;
                          const isMaxed = cap > 0 && effectiveUsed >= cap;
                          return (
                            <>
                              {(cap > 0 || effectiveUsed > 0) && (
                                <span
                                  className={`rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                                    isMaxed
                                      ? 'border-red-400/50 bg-red-500/10 text-red-400'
                                      : 'border-accent-blue/50 bg-accent-blue/10 text-fg'
                                  }`}
                                >
                                  {cap > 0
                                    ? `${effectiveUsed} / ${cap} used${isMaxed ? ' (Full)' : ''}`
                                    : `${effectiveUsed} used`}
                                </span>
                              )}
                              {rule.onePerEmail && (
                                <span className="rounded border border-frame bg-panel-alt px-2 py-0.5 text-[11px] font-medium text-accent-gold">
                                  1 per email
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>

                      <h3 className="mt-2 font-serif text-xl font-semibold text-fg">
                        {rule.label}
                      </h3>

                      {rule.code && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="rounded border border-accent-gold/50 bg-canvas px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-accent-gold">
                            {rule.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(rule)}
                            className="inline-flex items-center gap-1 rounded border border-frame bg-panel-alt px-2 py-1 text-[11px] font-medium text-fg hover:border-accent-gold cursor-pointer"
                          >
                            {copiedId === rule.id ? (
                              <>
                                <Check className="h-3 w-3 text-accent-gold" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Copy code</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      <p className="mt-2 text-xs text-fg-muted">
                        Applies to:{' '}
                        <span className="font-medium text-fg">
                          {formatDiscountScopeLabel(
                            {
                              id: rule.id,
                              label: rule.label,
                              note: rule.note,
                              discountType: rule.discountType,
                              value: rule.value,
                              scope: rule.scope,
                              targetGroup: rule.targetGroup,
                              productIds: rule.productIds,
                              active: rule.active,
                              showBanner: false,
                            },
                            products
                          )}
                        </span>
                        {rule.mode !== 'code_anyone' && (
                          <>
                            {' · '}
                            <span className="font-semibold text-fg tabular-nums">
                              {rule.approvedEmails.length} approved email
                              {rule.approvedEmails.length === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                        {rule.expiresAt && ` · Ends ${rule.expiresAt}`}
                      </p>
                      {rule.note && (
                        <p className="mt-1 text-xs italic text-fg-muted">
                          &ldquo;{rule.note}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(rule)}
                        title={rule.active ? 'Pause offer' : 'Activate offer'}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                      >
                        {rule.active ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                        )}
                        <span>{rule.active ? 'Pause' : 'Enable'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(rule)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      {confirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDelete(rule)}
                            className="min-h-[36px] rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] rounded-md border border-frame bg-panel-alt px-2.5 py-1 text-xs text-fg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rule.id)}
                          aria-label={`Delete ${rule.label}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-canvas text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

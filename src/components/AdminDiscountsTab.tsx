import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Percent,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { AdminPromoCodesTab } from './AdminPromoCodesTab';
import { formatNaira } from '../data/catalog';
import {
  deleteDiscount,
  fetchAllDiscountsForAdmin,
  upsertDiscount,
} from '../lib/catalogService';
import {
  computeRulePrice,
  doesDiscountMatchProduct,
  formatDiscountBadge,
  formatDiscountScopeLabel,
} from '../lib/pricing';
import { slugifyDocId } from '../lib/productValidation';
import type {
  DiscountGroup,
  DiscountRule,
  DiscountScope,
  DiscountType,
  Product,
} from '../types/store';

interface AdminDiscountsTabProps {
  user: User;
  products: Product[];
  onDiscountsChanged: () => Promise<void>;
}

const GROUP_OPTIONS: { value: DiscountGroup; label: string }[] = [
  { value: 'digital', label: 'All Digital Products' },
  { value: 'physical', label: 'All Physical Products' },
  { value: 'Digital Products', label: 'Category: Digital Products' },
  { value: 'Education', label: 'Category: Education' },
  { value: 'Technology', label: 'Category: Technology' },
  { value: 'Physical Products', label: 'Category: Physical Products' },
];

export function AdminDiscountsTab({
  user,
  products,
  onDiscountsChanged,
}: AdminDiscountsTabProps) {
  const [section, setSection] = useState<'public' | 'private'>('public');
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percentage');
  const [value, setValue] = useState('20');
  const [scope, setScope] = useState<DiscountScope>('all');
  const [targetGroup, setTargetGroup] = useState<DiscountGroup>('digital');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [showBanner, setShowBanner] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadDiscounts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllDiscountsForAdmin();
      setDiscounts(list);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not load saved discounts right now.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscounts();
  }, [loadDiscounts]);

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setNote('');
    setDiscountType('percentage');
    setValue('20');
    setScope('all');
    setTargetGroup('digital');
    setProductIds([]);
    setActive(true);
    setShowBanner(true);
  };

  const handleEdit = (rule: DiscountRule) => {
    setEditingId(rule.id);
    setLabel(rule.label);
    setNote(rule.note);
    setDiscountType(rule.discountType);
    setValue(String(rule.value));
    setScope(rule.scope);
    setTargetGroup(rule.targetGroup || 'digital');
    setProductIds(rule.productIds);
    setActive(rule.active);
    setShowBanner(rule.showBanner);
    setFeedback(null);
  };

  const toggleProductId = (pid: string) => {
    setProductIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const draftRule: DiscountRule = useMemo(
    () => ({
      id: editingId || 'preview',
      label: label.trim() || 'Special Offer',
      note: note.trim(),
      discountType,
      value: Number(value) || 0,
      scope,
      targetGroup: scope === 'group' ? targetGroup : '',
      productIds: scope === 'selected' ? productIds : [],
      active: true,
      showBanner,
    }),
    [editingId, label, note, discountType, value, scope, targetGroup, productIds, showBanner]
  );

  const previewMatches = useMemo(() => {
    return products
      .filter((p) => doesDiscountMatchProduct(draftRule, p))
      .map((p) => ({
        product: p,
        discounted: computeRulePrice(p.price, draftRule),
      }));
  }, [products, draftRule]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFeedback({ type: 'error', text: 'Enter a bold headline for this discount.' });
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
        text: 'Percentage off must be between 1% and 99%.',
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
        text: 'Select at least one product for this discount.',
      });
      return;
    }

    const id =
      editingId ||
      `${slugifyDocId(cleanLabel).slice(0, 32)}-${Date.now().toString(36)}`;

    setSaving(true);
    try {
      await upsertDiscount(
        id,
        {
          label: cleanLabel,
          note: note.trim(),
          discountType,
          value: numericValue,
          scope,
          targetGroup: scope === 'group' ? targetGroup : '',
          productIds: scope === 'selected' ? productIds : [],
          active,
          showBanner,
        },
        user.uid
      );
      setFeedback({
        type: 'success',
        text: editingId
          ? `Updated "${cleanLabel}". Live prices refreshed.`
          : `Created "${cleanLabel}". Live prices refreshed.`,
      });
      resetForm();
      await loadDiscounts();
      await onDiscountsChanged();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save discount right now.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule: DiscountRule) => {
    setFeedback(null);
    try {
      await upsertDiscount(
        rule.id,
        {
          label: rule.label,
          note: rule.note,
          discountType: rule.discountType,
          value: rule.value,
          scope: rule.scope,
          targetGroup: rule.targetGroup,
          productIds: rule.productIds,
          active: !rule.active,
          showBanner: rule.showBanner,
        },
        user.uid
      );
      await loadDiscounts();
      await onDiscountsChanged();
      setFeedback({
        type: 'success',
        text: !rule.active
          ? `"${rule.label}" is now live on your store.`
          : `"${rule.label}" is now paused (hidden from buyers).`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not update discount status right now.',
      });
    }
  };

  const handleDelete = async (rule: DiscountRule) => {
    setFeedback(null);
    try {
      await deleteDiscount(rule.id);
      setConfirmDeleteId(null);
      if (editingId === rule.id) resetForm();
      await loadDiscounts();
      await onDiscountsChanged();
      setFeedback({
        type: 'success',
        text: `Deleted "${rule.label}".`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not delete this discount right now.',
      });
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-frame bg-panel p-1">
        <button
          type="button"
          onClick={() => setSection('public')}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            section === 'public'
              ? 'bg-cta text-cta-ink'
              : 'text-fg-muted hover:text-fg'
          }`}
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Public Store Discounts</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('private')}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            section === 'private'
              ? 'bg-cta text-cta-ink'
              : 'text-fg-muted hover:text-fg'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Private / Promo Codes</span>
        </button>
      </div>

      {section === 'private' ? (
        <AdminPromoCodesTab user={user} products={products} />
      ) : (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-frame bg-panel p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
              <Tag className="h-4 w-4" aria-hidden="true" />
              <span>{editingId ? 'Edit Discount' : 'Create Discount'}</span>
            </div>
            {editingId && (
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
            <label
              htmlFor="disc-label"
              className="block text-xs font-semibold uppercase tracking-wider text-fg"
            >
              Bold Panel Headline
            </label>
            <input
              id="disc-label"
              type="text"
              required
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Launch Sale, Weekend Promo"
              className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="disc-note"
              className="block text-xs font-medium text-fg"
            >
              Short Note (Optional)
            </label>
            <input
              id="disc-note"
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Limited-time price for early readers"
              className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDiscountType('percentage');
                if (Number(value) > 99 || Number(value) < 1) setValue('20');
              }}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                discountType === 'percentage'
                  ? 'border-accent-gold bg-cta text-cta-ink'
                  : 'border-frame bg-canvas text-fg-muted hover:text-fg'
              }`}
            >
              <Percent className="h-3.5 w-3.5" aria-hidden="true" />
              <span>% Off</span>
            </button>
            <button
              type="button"
              onClick={() => setDiscountType('fixed_price')}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                discountType === 'fixed_price'
                  ? 'border-accent-gold bg-cta text-cta-ink'
                  : 'border-frame bg-canvas text-fg-muted hover:text-fg'
              }`}
            >
              <span>₦ Fixed Price</span>
            </button>
          </div>

          <div>
            <label
              htmlFor="disc-value"
              className="block text-xs font-semibold uppercase tracking-wider text-fg"
            >
              {discountType === 'percentage'
                ? 'Percentage Off (1–99%)'
                : 'Fixed Sale Price (₦ NGN)'}
            </label>
            <input
              id="disc-value"
              type="number"
              required
              min={discountType === 'percentage' ? 1 : 0}
              max={discountType === 'percentage' ? 99 : 100000000}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
            />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-fg">
              Apply To
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'group', label: 'Group' },
                  { id: 'selected', label: 'Selected' },
                ] as { id: DiscountScope; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`min-h-[38px] rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    scope === opt.id
                      ? 'border-accent-gold bg-panel-alt text-accent-gold'
                      : 'border-frame bg-canvas text-fg-muted hover:text-fg'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {scope === 'group' && (
            <div>
              <label
                htmlFor="disc-group"
                className="block text-xs font-medium text-fg"
              >
                Choose Group
              </label>
              <select
                id="disc-group"
                value={targetGroup}
                onChange={(e) => setTargetGroup(e.target.value as DiscountGroup)}
                className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
              >
                {GROUP_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'selected' && (
            <div>
              <p className="text-xs font-medium text-fg">
                Select Product(s) ({productIds.length} chosen)
              </p>
              <div className="mt-1.5 max-h-48 space-y-1.5 overflow-y-auto rounded-md border border-frame bg-canvas p-2.5">
                {products.length === 0 ? (
                  <p className="text-xs text-fg-muted">No products saved yet.</p>
                ) : (
                  products.map((p) => {
                    const checked = productIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-panel-alt"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProductId(p.id)}
                            className="h-4 w-4 accent-[#d4af5a]"
                          />
                          <span className="truncate font-medium text-fg">
                            {p.name}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-fg-muted tabular-nums">
                          {formatNaira(p.price)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-md border border-frame bg-canvas p-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-fg">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-[#d4af5a]"
              />
              <span>Active (apply discount live on storefront &amp; checkout)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-fg">
              <input
                type="checkbox"
                checked={showBanner}
                onChange={(e) => setShowBanner(e.target.checked)}
                className="h-4 w-4 accent-[#d4af5a]"
              />
              <span>Show bold discount panel at top of catalog</span>
            </label>
          </div>

          <div className="rounded-md border border-accent-gold/50 bg-accent-gold/10 p-3 text-xs">
            <p className="font-semibold uppercase tracking-wider text-accent-gold">
              Live Price Preview ({previewMatches.length} item
              {previewMatches.length === 1 ? '' : 's'})
            </p>
            {previewMatches.length === 0 ? (
              <p className="mt-1 text-fg-muted">
                No products match this selection yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-1">
                {previewMatches.slice(0, 4).map(({ product, discounted }) => (
                  <li
                    key={product.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-fg">{product.name}</span>
                    <span className="shrink-0 tabular-nums">
                      {discounted !== null ? (
                        <>
                          <span className="mr-1.5 text-fg-muted line-through">
                            {formatNaira(product.price)}
                          </span>
                          <span className="font-extrabold text-accent-gold">
                            {formatNaira(discounted)}
                          </span>
                        </>
                      ) : (
                        <span className="text-fg-muted">No change</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-cta px-5 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>
              {saving
                ? 'Saving...'
                : editingId
                  ? 'Save Discount Changes'
                  : 'Create Discount'}
            </span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between border-b border-frame pb-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-fg">
              Active &amp; Saved Discounts
            </h2>
            <p className="text-xs text-fg-muted">
              Discounted totals are verified on the server during Flutterwave
              checkout.
            </p>
          </div>
          <span className="font-mono text-xs text-accent-gold tabular-nums">
            {discounts.filter((d) => d.active).length} live
          </span>
        </div>

        {loading ? (
          <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
            Loading discounts...
          </div>
        ) : discounts.length === 0 ? (
          <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
            <Tag className="mx-auto h-7 w-7 text-accent-gold/70" aria-hidden="true" />
            <p className="mt-3 font-serif text-xl font-semibold text-fg">
              No discounts set yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-fg-muted">
              Create your first percentage-off or fixed-price promotion on the
              left to display bold discount panels and sale prices.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {discounts.map((rule) => {
              const isConfirming = confirmDeleteId === rule.id;
              return (
                <article
                  key={rule.id}
                  className={`rounded-lg border p-5 transition-colors ${
                    rule.active
                      ? 'border-accent-gold/60 bg-panel'
                      : 'border-frame bg-panel/60 opacity-80'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-xl font-bold text-fg">
                          {rule.label}
                        </h3>
                        <span className="rounded-md bg-accent-gold px-2.5 py-0.5 text-xs font-extrabold text-[#0b1c36] tabular-nums">
                          {formatDiscountBadge(rule)}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            rule.active ? 'text-accent-gold' : 'text-fg-muted'
                          }`}
                        >
                          {rule.active ? 'Live' : 'Paused'}
                        </span>
                      </div>
                      {rule.note && (
                        <p className="mt-1 text-xs text-fg-muted">{rule.note}</p>
                      )}
                      <p className="mt-1.5 text-xs text-fg-muted">
                        Applies to:{' '}
                        <strong className="text-fg">
                          {formatDiscountScopeLabel(rule, products)}
                        </strong>
                        {rule.showBanner ? ' · Bold top panel ON' : ' · Panel hidden'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(rule)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                      >
                        {rule.active ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{rule.active ? 'Pause' : 'Activate'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(rule)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDelete(rule)}
                            className="min-h-[36px] rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] rounded-md border border-frame bg-canvas px-2.5 py-1.5 text-xs text-fg cursor-pointer"
                          >
                            No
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
      )}
    </div>
  );
}

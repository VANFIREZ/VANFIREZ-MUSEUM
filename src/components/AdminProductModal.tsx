import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  FileText,
  ImagePlus,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CURATED_IMAGE_PRESETS } from '../data/catalog';
import { compressDeviceImage } from '../lib/imageUpload';
import {
  ALLOWED_CATEGORIES,
  LIMITS,
  slugifyDocId,
  validateDeliveryFile,
  validateProductDraft,
  type ValidatedDeliveryFile,
  type ValidatedProductPayload,
} from '../lib/productValidation';
import type {
  FulfillmentType,
  Product,
  ProductCategory,
  ProductDeliveryFile,
  ProductDraft,
} from '../types/store';
import { ProductVisual } from './ProductVisual';

interface AdminProductModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  initialDeliveryFile?: ProductDeliveryFile | null;
  existingFileOwners?: { url: string; productId: string; productName: string }[];
  suggestedCode: string;
  onClose: () => void;
  onSave: (
    productId: string,
    payload: ValidatedProductPayload,
    isEditing: boolean,
    deliveryFile: ValidatedDeliveryFile | null
  ) => Promise<void>;
}

function buildInitialDraft(
  product: Product | null,
  suggestedCode: string
): ProductDraft {
  if (product) {
    return {
      id: product.id,
      accessionCode: product.accessionCode,
      name: product.name,
      category: product.category,
      fulfillment: product.fulfillment,
      price: String(product.price),
      imageUrl: product.image ?? '',
      imageAlt: product.imageAlt,
      galleryUrls: product.galleryUrls ?? [],
      previewUrl: product.previewUrl ?? '',
      previewLabel: product.previewLabel ?? '',
      stockQty:
        typeof product.stockQty === 'number' && product.stockQty >= 0
          ? String(product.stockQty)
          : '',
      weightKg:
        typeof product.weightKg === 'number' && product.weightKg > 0
          ? String(product.weightKg)
          : '',
      shortDescription: product.shortDescription,
      curatorialNote: product.curatorialNote,
      format: product.specs.format,
      delivery: product.specs.delivery,
      scope: product.specs.scope,
      availability: product.specs.availability,
      variants: product.variants.map((v) => ({
        id: v.id,
        label: v.label,
        priceDelta: String(v.priceDelta),
        note: v.note,
      })),
      published: product.published ?? true,
      sortOrder: String(product.sortOrder ?? 100),
    };
  }

  return {
    accessionCode: suggestedCode,
    name: '',
    category: 'Digital Products',
    fulfillment: 'digital',
    price: '',
    imageUrl: '',
    imageAlt: '',
    galleryUrls: [],
    previewUrl: '',
    previewLabel: '',
    stockQty: '',
    weightKg: '',
    shortDescription: '',
    curatorialNote: '',
    format: '',
    delivery: '',
    scope: '',
    availability: '',
    variants: [
      {
        id: 'standard',
        label: 'Standard Edition',
        priceDelta: '0',
        note: 'Primary catalog release',
      },
    ],
    published: true,
    sortOrder: '100',
  };
}

export function AdminProductModal({
  isOpen,
  editingProduct,
  initialDeliveryFile = null,
  existingFileOwners = [],
  suggestedCode,
  onClose,
  onSave,
}: AdminProductModalProps) {
  const [draft, setDraft] = useState<ProductDraft>(() =>
    buildInitialDraft(editingProduct, suggestedCode)
  );
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [secondaryUrl, setSecondaryUrl] = useState('');
  const [secondaryLabel, setSecondaryLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [uploadMeta, setUploadMeta] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(buildInitialDraft(editingProduct, suggestedCode));
      setDeliveryUrl(initialDeliveryFile?.deliveryUrl ?? '');
      setFileLabel(initialDeliveryFile?.fileLabel ?? '');
      setDeliveryNote(initialDeliveryFile?.deliveryNote ?? '');
      setSecondaryUrl(initialDeliveryFile?.secondaryUrl ?? '');
      setSecondaryLabel(initialDeliveryFile?.secondaryLabel ?? '');
      setError(null);
      setIsSaving(false);
      setUploadingImage(false);
      setUploadingGallery(false);
      setGalleryUrlInput('');
      setUploadMeta(
        editingProduct?.image?.startsWith('data:image/')
          ? 'Device photo attached'
          : null
      );
    }
  }, [isOpen, editingProduct, initialDeliveryFile, suggestedCode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const isDeviceUpload = draft.imageUrl.startsWith('data:image/');

  const previewProduct: Product = {
    id: editingProduct?.id ?? 'preview-item',
    accessionCode: draft.accessionCode || suggestedCode,
    name: draft.name || 'Product Title',
    category: draft.category,
    fulfillment: draft.fulfillment,
    price: Number(draft.price) || 0,
    image: draft.imageUrl.trim() || undefined,
    imageAlt: draft.imageAlt || draft.name || 'Product preview',
    shortDescription: draft.shortDescription,
    curatorialNote: draft.curatorialNote,
    specs: {
      format:
        draft.format ||
        (draft.fulfillment === 'physical'
          ? 'Physical Product'
          : 'Digital Edition'),
      delivery: draft.delivery,
      scope: draft.scope,
      availability: draft.availability,
    },
    variants: [],
  };

  const handleDeviceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setUploadingImage(true);
    try {
      const result = await compressDeviceImage(file);
      setDraft((prev) => ({
        ...prev,
        imageUrl: result.dataUrl,
        imageAlt:
          prev.imageAlt.trim() || prev.name.trim() || file.name.replace(/\.[^.]+$/, ''),
      }));
      setUploadMeta(
        `Uploaded from device · ${result.width}×${result.height} · ${result.sizeKB} KB`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not process the selected image.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleClearImage = () => {
    setDraft((prev) => ({ ...prev, imageUrl: '' }));
    setUploadMeta(null);
  };

  const handleAddGalleryUrl = () => {
    const clean = galleryUrlInput.trim();
    if (!clean) return;
    const current = draft.galleryUrls ?? [];
    if (current.length >= 4) {
      setError('You can attach up to 4 extra gallery photos per product.');
      return;
    }
    if (!/^https:\/\/[^\s]+$/.test(clean)) {
      setError('Gallery photo URL must start with https://');
      return;
    }
    setError(null);
    setDraft((prev) => ({
      ...prev,
      galleryUrls: [...(prev.galleryUrls ?? []), clean].slice(0, 4),
    }));
    setGalleryUrlInput('');
  };

  const handleGalleryFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const current = draft.galleryUrls ?? [];
    if (current.length >= 4) {
      setError('You can attach up to 4 extra gallery photos per product.');
      return;
    }
    setError(null);
    setUploadingGallery(true);
    try {
      // Keep each extra gallery image under ~110 KB so total doc stays safely under Firestore 1 MiB limit
      const result = await compressDeviceImage(file, 145_000);
      setDraft((prev) => ({
        ...prev,
        galleryUrls: [...(prev.galleryUrls ?? []), result.dataUrl].slice(0, 4),
      }));
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not optimize that gallery photo.'
      );
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleRemoveGalleryPhoto = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      galleryUrls: (prev.galleryUrls ?? []).filter((_, i) => i !== idx),
    }));
  };

  const handleAddVariant = () => {
    if (draft.variants.length >= LIMITS.variantsMax) return;
    setDraft((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        {
          id: `edition-${prev.variants.length + 1}`,
          label: '',
          priceDelta: '0',
          note: '',
        },
      ],
    }));
  };

  const handleRemoveVariant = (index: number) => {
    if (draft.variants.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, idx) => idx !== index),
    }));
  };

  const handleUpdateVariant = (
    index: number,
    field: 'label' | 'priceDelta' | 'note',
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      variants: prev.variants.map((v, idx) =>
        idx === index ? { ...v, [field]: value } : v
      ),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const result = validateProductDraft(draft);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    const docId = editingProduct
      ? editingProduct.id
      : slugifyDocId(`${result.data.accessionCode}-${result.data.name}`);

    let validatedFile: ValidatedDeliveryFile | null = null;
    if (result.data.fulfillment === 'digital') {
      const fileResult = validateDeliveryFile({
        deliveryUrl,
        fileLabel,
        deliveryNote,
        secondaryUrl,
        secondaryLabel,
      });
      if (!fileResult.ok) {
        setError(fileResult.error);
        return;
      }
      validatedFile = fileResult.data;
    }

    setIsSaving(true);
    try {
      await onSave(docId, result.data, Boolean(editingProduct), validatedFile);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save product right now. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-product-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="animate-pop-in relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-frame bg-canvas text-fg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="header-glass sticky top-0 z-10 flex items-center justify-between border-b border-frame px-6 py-4 backdrop-blur-sm">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-accent-gold">
              Admin Catalog Editor
            </p>
            <h2
              id="admin-product-modal-title"
              className="font-serif text-2xl font-semibold text-fg"
            >
              {editingProduct ? `Edit ${editingProduct.name}` : 'Add New Product'}
            </h2>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close product editor"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-frame bg-panel text-fg transition-colors hover:bg-panel-alt disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8 p-6 lg:p-8">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-fg"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-500"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="prod-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Product Name
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    maxLength={LIMITS.nameMax}
                    value={draft.name}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g. Workshop Hydraulics Manual"
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-code"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Catalog Code
                  </label>
                  <input
                    id="prod-code"
                    type="text"
                    required
                    maxLength={LIMITS.accessionMax}
                    value={draft.accessionCode}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        accessionCode: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VFZ-DIG-07"
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 font-mono text-sm uppercase text-fg focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-price"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Base Price (₦)
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    required
                    min={0}
                    max={LIMITS.priceMax}
                    step={1}
                    value={draft.price}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, price: e.target.value }))
                    }
                    placeholder="5000"
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-category"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Category
                  </label>
                  <select
                    id="prod-category"
                    value={draft.category}
                    onChange={(e) => {
                      const cat = e.target.value as ProductCategory;
                      setDraft((prev) => ({
                        ...prev,
                        category: cat,
                        fulfillment:
                          cat === 'Physical Products'
                            ? 'physical'
                            : prev.fulfillment,
                      }));
                    }}
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                  >
                    {ALLOWED_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="prod-fulfillment"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Delivery Type
                  </label>
                  <select
                    id="prod-fulfillment"
                    value={draft.fulfillment}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        fulfillment: e.target.value as FulfillmentType,
                      }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                  >
                    <option value="digital">Digital access / service</option>
                    <option value="physical">Physical shipping</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="prod-short-desc"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Short Description
                </label>
                <textarea
                  id="prod-short-desc"
                  required
                  rows={2}
                  maxLength={LIMITS.shortDescMax}
                  value={draft.shortDescription}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      shortDescription: e.target.value,
                    }))
                  }
                  placeholder="Shown directly on the storefront product card."
                  className="mt-1.5 w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-curatorial-note"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Full Description (Optional)
                </label>
                <textarea
                  id="prod-curatorial-note"
                  rows={3}
                  maxLength={LIMITS.curatorialMax}
                  value={draft.curatorialNote}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      curatorialNote: e.target.value,
                    }))
                  }
                  placeholder="Expanded details shown when a visitor opens the product modal."
                  className="mt-1.5 w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              {draft.fulfillment === 'digital' && (
                <div className="rounded-lg border border-accent-gold/60 bg-accent-gold/5 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Digital Product Delivery (PDF / Book / File Link)</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-fg-muted">
                    Keep your real file private! Upload your PDF, eBook, ZIP, or
                    course folder to Google Drive or Dropbox and paste the{' '}
                    <code className="font-mono text-fg">https://</code> link
                    below. Regular storefront visitors can{' '}
                    <strong className="text-fg">never</strong> see this link—it
                    is saved privately for your Admin Orders delivery.
                  </p>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="prod-delivery-url"
                        className="block text-xs font-semibold text-fg"
                      >
                        Private File / Download Link
                      </label>
                      {deliveryUrl.trim().startsWith('https://') && (
                        <a
                          href={deliveryUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-blue hover:text-fg"
                        >
                          <span>Test Link</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <input
                      id="prod-delivery-url"
                      type="url"
                      maxLength={2000}
                      value={deliveryUrl}
                      onChange={(e) => setDeliveryUrl(e.target.value)}
                      placeholder="https://drive.google.com/file/d/..."
                      className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                    />
                    {(() => {
                      const trimmed = deliveryUrl.trim();
                      if (!trimmed) return null;
                      const matches = existingFileOwners.filter(
                        (item) =>
                          item.url.trim() === trimmed &&
                          item.productId !== editingProduct?.id
                      );
                      if (matches.length === 0) return null;
                      return (
                        <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-fg">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                          <span>
                            Heads up: this exact link is already attached to{' '}
                            <strong>
                              {matches.map((m) => m.productName).join(', ')}
                            </strong>
                            . Double-check that you pasted the right file for this product.
                          </span>
                        </p>
                      );
                    })()}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="prod-file-label"
                        className="block text-xs font-medium text-fg"
                      >
                        File Label (Optional)
                      </label>
                      <input
                        id="prod-file-label"
                        type="text"
                        maxLength={160}
                        value={fileLabel}
                        onChange={(e) => setFileLabel(e.target.value)}
                        placeholder="e.g. Learning Guide PDF (42 pages)"
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="prod-delivery-note"
                        className="block text-xs font-medium text-fg"
                      >
                        Buyer Instructions (Optional)
                      </label>
                      <input
                        id="prod-delivery-note"
                        type="text"
                        maxLength={1000}
                        value={deliveryNote}
                        onChange={(e) => setDeliveryNote(e.target.value)}
                        placeholder="e.g. Tap link to download PDF"
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="border-t border-accent-gold/30 pt-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="prod-secondary-url"
                        className="block text-xs font-semibold text-fg"
                      >
                        Second File Link — EPUB / Bonus (Optional)
                      </label>
                      {secondaryUrl.trim().startsWith('https://') && (
                        <a
                          href={secondaryUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-blue hover:text-fg"
                        >
                          <span>Test Link</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <input
                      id="prod-secondary-url"
                      type="url"
                      maxLength={2000}
                      value={secondaryUrl}
                      onChange={(e) => setSecondaryUrl(e.target.value)}
                      placeholder="https://drive.google.com/file/d/... (EPUB or bonus file)"
                      className="min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                    />
                    {(() => {
                      const trimmed = secondaryUrl.trim();
                      if (!trimmed) return null;
                      const sameAsPrimary = trimmed === deliveryUrl.trim();
                      const matches = existingFileOwners.filter(
                        (item) =>
                          item.url.trim() === trimmed &&
                          item.productId !== editingProduct?.id
                      );
                      if (!sameAsPrimary && matches.length === 0) return null;
                      return (
                        <p className="flex items-start gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-fg">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                          <span>
                            {sameAsPrimary
                              ? 'Heads up: your EPUB / second file link is identical to your primary file link.'
                              : `Heads up: this link is already attached to ${matches.map((m) => m.productName).join(', ')}.`}
                          </span>
                        </p>
                      );
                    })()}
                    <div>
                      <label
                        htmlFor="prod-secondary-label"
                        className="block text-xs font-medium text-fg"
                      >
                        Second File Label (Optional)
                      </label>
                      <input
                        id="prod-secondary-label"
                        type="text"
                        maxLength={160}
                        value={secondaryLabel}
                        onChange={(e) => setSecondaryLabel(e.target.value)}
                        placeholder="e.g. EPUB Edition (for e-readers)"
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-frame">
                <ProductVisual product={previewProduct} />
              </div>

              {/* Device upload control */}
              <div className="rounded-md border border-dashed border-accent-gold/55 bg-panel p-3.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => void handleDeviceFileChange(e)}
                  className="sr-only"
                  aria-label="Upload product image from your device"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-md bg-cta px-3.5 py-2 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    {uploadingImage ? (
                      <RefreshCw
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {uploadingImage
                        ? 'Optimizing...'
                        : 'Upload Photo from Device'}
                    </span>
                  </button>

                  {draft.imageUrl && (
                    <button
                      type="button"
                      onClick={handleClearImage}
                      className="inline-flex min-h-[38px] items-center rounded-md border border-frame bg-panel-alt px-3 py-1.5 text-xs font-medium text-fg hover:border-accent-gold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-fg-muted">
                  {uploadMeta
                    ? uploadMeta
                    : 'Choose a JPG, PNG, WebP, or AVIF photo from your phone or computer. It is resized and saved automatically.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="prod-image-preset"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Or Pick an Image Preset
                </label>
                <select
                  id="prod-image-preset"
                  value={
                    isDeviceUpload
                      ? 'device'
                      : CURATED_IMAGE_PRESETS.some(
                            (p) => p.url === draft.imageUrl
                          )
                        ? draft.imageUrl
                        : 'custom'
                  }
                  onChange={(e) => {
                    if (
                      e.target.value !== 'custom' &&
                      e.target.value !== 'device'
                    ) {
                      setDraft((prev) => ({
                        ...prev,
                        imageUrl: e.target.value,
                      }));
                      setUploadMeta(null);
                    }
                  }}
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg focus:border-accent-gold focus:outline-none"
                >
                  {isDeviceUpload && (
                    <option value="device">Uploaded from device</option>
                  )}
                  {CURATED_IMAGE_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.url}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="custom">Hosted HTTPS image URL</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="prod-image-url"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Or Paste Hosted Image URL
                </label>
                <input
                  id="prod-image-url"
                  type="text"
                  maxLength={2000}
                  value={isDeviceUpload ? '' : draft.imageUrl}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, imageUrl: e.target.value }));
                    setUploadMeta(null);
                  }}
                  placeholder={
                    isDeviceUpload
                      ? 'Using device photo (click Remove to paste a URL)'
                      : 'https://... (leave blank for specimen plate)'
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-image-alt"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Image Alt Text (Optional)
                </label>
                <input
                  id="prod-image-alt"
                  type="text"
                  maxLength={LIMITS.imageAltMax}
                  value={draft.imageAlt}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, imageAlt: e.target.value }))
                  }
                  placeholder="Short visual description for accessibility"
                  className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="prod-sort-order"
                    className="block text-xs font-semibold uppercase tracking-wider text-fg"
                  >
                    Sort Order
                  </label>
                  <input
                    id="prod-sort-order"
                    type="number"
                    min={0}
                    max={LIMITS.sortOrderMax}
                    value={draft.sortOrder}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        sortOrder: e.target.value,
                      }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>

                <label className="mt-6 flex min-h-[42px] items-center gap-2.5 rounded-md border border-frame bg-panel px-3 text-sm font-medium text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.published}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        published: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-[#d4af5a]"
                  />
                  <span>Published</span>
                </label>
              </div>

              {/* Stock quantity */}
              <div className="rounded-md border border-frame bg-panel p-3.5">
                <label
                  htmlFor="prod-stock-qty"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Stock Quantity (Optional)
                </label>
                <input
                  id="prod-stock-qty"
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  value={draft.stockQty ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, stockQty: e.target.value }))
                  }
                  placeholder="Leave blank for unlimited"
                  className="mt-1.5 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg tabular-nums placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-fg-muted">
                  Leave blank for unlimited (ideal for digital files). Enter{' '}
                  <strong className="text-fg">0</strong> to mark Sold Out, or a
                  number like <strong className="text-fg">5</strong> to show
                  &ldquo;Only 5 left&rdquo; and prevent overselling.
                </p>
              </div>

              {/* Shipping weight (for physical goods) */}
              <div className="rounded-md border border-frame bg-panel p-3.5">
                <label
                  htmlFor="prod-weight-kg"
                  className="block text-xs font-semibold uppercase tracking-wider text-fg"
                >
                  Shipping Weight in kg (Optional)
                </label>
                <input
                  id="prod-weight-kg"
                  type="number"
                  min={0}
                  max={1000}
                  step="0.01"
                  value={draft.weightKg ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, weightKg: e.target.value }))
                  }
                  placeholder="e.g. 0.5 or 2.5 (leave blank for 0 kg)"
                  className="mt-1.5 min-h-[40px] w-full rounded-md border border-frame bg-canvas px-3 py-2 text-xs text-fg tabular-nums placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-fg-muted">
                  Used for physical orders to calculate total parcel weight.
                  Above your included weight in{' '}
                  <strong className="text-fg">Admin → Delivery</strong>, extra
                  kg fees apply automatically. Leave blank or{' '}
                  <strong className="text-fg">0</strong> for digital items.
                </p>
              </div>

              {/* Extra Gallery Photos (up to 4) */}
              <div className="rounded-md border border-frame bg-panel p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fg">
                    <ImagePlus className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                    <span>Extra Gallery Photos ({(draft.galleryUrls ?? []).length}/4)</span>
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-fg-muted">
                  Add extra angles, inside pages, or packaging photos. HTTPS
                  links load fastest; device photos are auto-resized.
                </p>

                {(draft.galleryUrls ?? []).length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {(draft.galleryUrls ?? []).map((url, idx) => (
                      <div
                        key={`gal-${idx}`}
                        className="group relative aspect-square overflow-hidden rounded border border-frame bg-canvas"
                      >
                        <img
                          src={url}
                          alt={`Gallery view ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveGalleryPhoto(idx)}
                          aria-label={`Remove gallery photo ${idx + 1}`}
                          className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded bg-black/75 text-white hover:bg-red-700 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {(draft.galleryUrls ?? []).length < 4 && (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={galleryUrlInput}
                        onChange={(e) => setGalleryUrlInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddGalleryUrl();
                          }
                        }}
                        placeholder="Paste https:// image URL"
                        aria-label="Extra gallery photo URL"
                        className="min-h-[38px] min-w-0 flex-1 rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddGalleryUrl}
                        className="min-h-[38px] shrink-0 rounded-md border border-frame bg-panel-alt px-3 py-1.5 text-xs font-semibold text-fg hover:border-accent-gold hover:text-accent-gold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <input
                      ref={galleryFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) => void handleGalleryFileChange(e)}
                      className="sr-only"
                      aria-label="Upload extra gallery photo from device"
                    />
                    <button
                      type="button"
                      disabled={uploadingGallery}
                      onClick={() => galleryFileInputRef.current?.click()}
                      className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-accent-gold/50 bg-canvas px-3 py-1.5 text-[11px] font-semibold text-fg hover:border-accent-gold disabled:opacity-60 cursor-pointer"
                    >
                      {uploadingGallery ? (
                        <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>
                        {uploadingGallery
                          ? 'Compressing...'
                          : 'Or Upload Extra Photo from Device'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Book Look Inside / Free Preview Link */}
              <div className="rounded-md border border-frame bg-panel p-3.5 space-y-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fg">
                  <BookOpen className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                  <span>&ldquo;Look Inside&rdquo; Sample Link (Optional)</span>
                </span>
                <p className="text-[11px] leading-relaxed text-fg-muted">
                  Share a free sample chapter, preview PDF, or demo video so
                  buyers feel confident before paying.
                </p>
                <input
                  id="prod-preview-url"
                  type="url"
                  maxLength={2000}
                  value={draft.previewUrl ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, previewUrl: e.target.value }))
                  }
                  placeholder="https://drive.google.com/... (public sample)"
                  aria-label="Sample preview link"
                  className="min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
                <input
                  id="prod-preview-label"
                  type="text"
                  maxLength={80}
                  value={draft.previewLabel ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      previewLabel: e.target.value,
                    }))
                  }
                  placeholder="Button label (e.g. Look Inside — Free Chapter)"
                  aria-label="Sample preview button label"
                  className="min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-frame pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg">
              Specifications (Optional)
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="text"
                maxLength={LIMITS.formatMax}
                value={draft.format}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, format: e.target.value }))
                }
                placeholder="Format (e.g. Indexed PDF, 4-Piece Kit)"
                aria-label="Product format"
                className="min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
              <input
                type="text"
                maxLength={LIMITS.deliveryMax}
                value={draft.delivery}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, delivery: e.target.value }))
                }
                placeholder="Delivery (e.g. Instant digital dispatch)"
                aria-label="Product delivery"
                className="min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
              <input
                type="text"
                maxLength={LIMITS.scopeMax}
                value={draft.scope}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, scope: e.target.value }))
                }
                placeholder="Scope (e.g. 8 modules + checklists)"
                aria-label="Product scope"
                className="min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
              <input
                type="text"
                maxLength={LIMITS.availabilityMax}
                value={draft.availability}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    availability: e.target.value,
                  }))
                }
                placeholder="Availability (e.g. In stock)"
                aria-label="Product availability"
                className="min-h-[42px] w-full rounded-md border border-frame bg-panel px-3.5 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
            </div>
          </div>

          <div className="border-t border-frame pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-fg">
                  Editions &amp; Variants
                </p>
                <p className="text-xs text-fg-muted">
                  Base price applies to extra price ₦0. Add optional upgrades
                  below (max {LIMITS.variantsMax}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {draft.fulfillment === 'digital' && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        variants: [
                          {
                            id: 'pdf-only',
                            label: 'PDF Edition',
                            priceDelta: '0',
                            note: 'Fixed base price · Complete PDF download',
                          },
                          {
                            id: 'pdf-epub-bundle',
                            label: 'PDF + EPUB Bundle',
                            priceDelta: '1000',
                            note: 'Includes PDF plus bonus EPUB e-reader edition',
                          },
                        ],
                      }))
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-accent-gold/60 bg-accent-gold/10 px-3.5 py-1.5 text-xs font-semibold text-accent-gold transition-colors hover:bg-accent-gold/20 cursor-pointer"
                  >
                    <span>Set PDF + EPUB Bonus</span>
                  </button>
                )}
                {draft.variants.length < LIMITS.variantsMax && (
                  <button
                    type="button"
                    onClick={handleAddVariant}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:border-accent-gold hover:text-accent-gold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Edition</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {draft.variants.map((variant, idx) => (
                <div
                  key={`${variant.id}-${idx}`}
                  className="grid grid-cols-1 gap-3 rounded-md border border-frame bg-panel p-3.5 sm:grid-cols-12 sm:items-center"
                >
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.variantLabelMax}
                    value={variant.label}
                    onChange={(e) =>
                      handleUpdateVariant(idx, 'label', e.target.value)
                    }
                    placeholder="Edition label"
                    aria-label={`Edition ${idx + 1} label`}
                    className="min-h-[40px] rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg sm:col-span-4 focus:border-accent-gold focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    max={LIMITS.priceMax}
                    value={variant.priceDelta}
                    onChange={(e) =>
                      handleUpdateVariant(idx, 'priceDelta', e.target.value)
                    }
                    placeholder="+₦ Extra"
                    aria-label={`Edition ${idx + 1} extra price in Naira`}
                    className="min-h-[40px] rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg tabular-nums sm:col-span-2 focus:border-accent-gold focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={LIMITS.variantNoteMax}
                    value={variant.note}
                    onChange={(e) =>
                      handleUpdateVariant(idx, 'note', e.target.value)
                    }
                    placeholder="Short note (what's included)"
                    aria-label={`Edition ${idx + 1} note`}
                    className="min-h-[40px] rounded-md border border-frame bg-canvas px-3 py-2 text-sm text-fg sm:col-span-5 focus:border-accent-gold focus:outline-none"
                  />
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={draft.variants.length <= 1}
                      onClick={() => handleRemoveVariant(idx)}
                      aria-label={`Remove edition ${idx + 1}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-panel-alt hover:text-fg disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-frame pt-6">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[42px] rounded-md border border-frame bg-panel px-5 py-2.5 text-sm font-medium text-fg transition-colors hover:bg-panel-alt disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || uploadingImage || uploadingGallery}
              className="min-h-[42px] rounded-md bg-cta px-6 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
            >
              {isSaving
                ? 'Saving...'
                : editingProduct
                  ? 'Save Changes'
                  : 'Create Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

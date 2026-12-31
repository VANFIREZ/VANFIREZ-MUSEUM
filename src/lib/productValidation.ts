import type { ProductCategory, ProductDraft, ProductVariant } from '../types/store';

// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const ACCESSION_CODE_PATTERN = /^[A-Z0-9-]+$/;
export const VARIANT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const IMAGE_URL_PATTERN =
  /^($|https:\/\/[^\s]+$|\/src\/assets\/images\/[a-zA-Z0-9_\-/]+\.(jpg|jpeg|png|webp|avif)$|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$)/;
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const LIMITS = {
  docIdMax: 128,
  accessionMin: 3,
  accessionMax: 32,
  nameMin: 2,
  nameMax: 120,
  imageUrlMax: 360000,
  imageAltMax: 240,
  shortDescMin: 4,
  shortDescMax: 320,
  curatorialMax: 2000,
  formatMax: 160,
  deliveryMax: 160,
  scopeMax: 160,
  availabilityMax: 120,
  variantsMin: 1,
  variantsMax: 10,
  variantIdMax: 48,
  variantLabelMax: 80,
  variantNoteMax: 200,
  priceMax: 100000000,
  sortOrderMax: 10000,
  emailMin: 5,
  emailMax: 160,
  displayNameMax: 100,
} as const;

export const ALLOWED_CATEGORIES: ProductCategory[] = [
  'Digital Products',
  'Education',
  'Technology',
  'Physical Products',
];

export function slugifyDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

export interface ValidatedProductPayload {
  accessionCode: string;
  name: string;
  category: ProductCategory;
  fulfillment: 'digital' | 'physical';
  price: number;
  imageUrl: string;
  imageAlt: string;
  galleryUrls: string[];
  previewUrl: string;
  previewLabel: string;
  stockQty: number;
  weightKg: number;
  shortDescription: string;
  curatorialNote: string;
  format: string;
  delivery: string;
  scope: string;
  availability: string;
  variants: ProductVariant[];
  published: boolean;
  sortOrder: number;
  sellerName?: string;
  submissionId?: string;
}

export function validateProductDraft(
  draft: ProductDraft
): { ok: true; data: ValidatedProductPayload } | { ok: false; error: string } {
  const accessionCode = draft.accessionCode.trim().toUpperCase();
  if (
    accessionCode.length < LIMITS.accessionMin ||
    accessionCode.length > LIMITS.accessionMax ||
    !ACCESSION_CODE_PATTERN.test(accessionCode)
  ) {
    return {
      ok: false,
      error:
        'Catalog code must be 3–32 characters using uppercase letters, numbers, or hyphens (e.g. VFZ-DIG-07).',
    };
  }

  const name = draft.name.trim();
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) {
    return {
      ok: false,
      error: 'Product name must be between 2 and 120 characters.',
    };
  }

  if (!ALLOWED_CATEGORIES.includes(draft.category)) {
    return { ok: false, error: 'Please select a valid catalog category.' };
  }

  if (draft.fulfillment !== 'digital' && draft.fulfillment !== 'physical') {
    return { ok: false, error: 'Please select digital or physical fulfillment.' };
  }

  const price = Number(draft.price);
  if (!Number.isFinite(price) || price < 0 || price > LIMITS.priceMax) {
    return {
      ok: false,
      error: 'Price must be a valid Naira amount between 0 and 100,000,000.',
    };
  }

  const imageUrl = draft.imageUrl.trim();
  const isDataUri = imageUrl.startsWith('data:image/');
  if (
    imageUrl.length > LIMITS.imageUrlMax ||
    (!isDataUri && imageUrl.length > 2000) ||
    !IMAGE_URL_PATTERN.test(imageUrl)
  ) {
    return {
      ok: false,
      error:
        'Image must be an https:// link, a compressed JPG/PNG/WebP upload from your device (under 260 KB), or left blank.',
    };
  }

  const imageAlt = (draft.imageAlt.trim() || `${name} product visual`).slice(
    0,
    LIMITS.imageAltMax
  );

  const rawGallery = Array.isArray(draft.galleryUrls) ? draft.galleryUrls : [];
  const galleryUrls: string[] = [];
  for (const item of rawGallery.slice(0, 4)) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    const itemIsDataUri = clean.startsWith('data:image/');
    if (
      clean.length > LIMITS.imageUrlMax ||
      (!itemIsDataUri && clean.length > 2000) ||
      !IMAGE_URL_PATTERN.test(clean)
    ) {
      return {
        ok: false,
        error:
          'Each extra gallery photo must be a valid https:// link or compressed JPG/PNG/WebP image under 260 KB.',
      };
    }
    galleryUrls.push(clean);
  }

  const previewUrl = (draft.previewUrl ?? '').trim();
  if (
    previewUrl &&
    (previewUrl.length > 2000 || !/^https:\/\/[^\s]+$/.test(previewUrl))
  ) {
    return {
      ok: false,
      error:
        'Sample / Look Inside preview link must start with https:// (or be left blank).',
    };
  }
  const previewLabel = (draft.previewLabel ?? '').trim().slice(0, 80);

  const rawStock = (draft.stockQty ?? '').trim();
  let stockQty = -1;
  if (rawStock !== '') {
    const parsedStock = Math.round(Number(rawStock));
    if (!Number.isFinite(parsedStock) || parsedStock < -1 || parsedStock > 100000) {
      return {
        ok: false,
        error: 'Stock quantity must be blank (unlimited), 0 (sold out), or up to 100,000.',
      };
    }
    stockQty = parsedStock;
  }

  const rawWeight = (draft.weightKg ?? '').trim();
  let weightKg = 0;
  if (rawWeight !== '') {
    const parsedWeight = Number(rawWeight);
    if (!Number.isFinite(parsedWeight) || parsedWeight < 0 || parsedWeight > 1000) {
      return {
        ok: false,
        error: 'Shipping weight must be blank (0 kg) or between 0 and 1,000 kg.',
      };
    }
    weightKg = Math.round(parsedWeight * 100) / 100;
  }

  const shortDescription = draft.shortDescription.trim();
  if (
    shortDescription.length < LIMITS.shortDescMin ||
    shortDescription.length > LIMITS.shortDescMax
  ) {
    return {
      ok: false,
      error: 'Short description must be between 4 and 320 characters.',
    };
  }

  const curatorialNote = draft.curatorialNote
    .trim()
    .slice(0, LIMITS.curatorialMax);
  const format = draft.format.trim().slice(0, LIMITS.formatMax);
  const delivery = draft.delivery.trim().slice(0, LIMITS.deliveryMax);
  const scope = draft.scope.trim().slice(0, LIMITS.scopeMax);
  const availability = draft.availability.trim().slice(0, LIMITS.availabilityMax);

  const sortOrderRaw = draft.sortOrder.trim() === '' ? 100 : Number(draft.sortOrder);
  if (
    !Number.isFinite(sortOrderRaw) ||
    sortOrderRaw < 0 ||
    sortOrderRaw > LIMITS.sortOrderMax
  ) {
    return {
      ok: false,
      error: 'Display order must be a number between 0 and 10,000.',
    };
  }

  if (
    draft.variants.length < LIMITS.variantsMin ||
    draft.variants.length > LIMITS.variantsMax
  ) {
    return {
      ok: false,
      error: 'Include between 1 and 10 purchasable editions/variants.',
    };
  }

  const variants: ProductVariant[] = [];
  const usedIds = new Set<string>();
  for (let i = 0; i < draft.variants.length; i++) {
    const raw = draft.variants[i];
    const label = raw.label.trim().slice(0, LIMITS.variantLabelMax);
    if (!label) {
      return {
        ok: false,
        error: `Edition #${i + 1} needs a label (for example, "Standard Edition").`,
      };
    }

    let id = raw.id.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    if (!id) id = slugifyDocId(label);
    id = id.slice(0, LIMITS.variantIdMax);
    if (!VARIANT_ID_PATTERN.test(id)) {
      id = `edition-${i + 1}`;
    }
    if (usedIds.has(id)) {
      id = `${id.slice(0, LIMITS.variantIdMax - 3)}-${i + 1}`;
    }
    usedIds.add(id);

    const priceDelta = raw.priceDelta.trim() === '' ? 0 : Number(raw.priceDelta);
    if (
      !Number.isFinite(priceDelta) ||
      priceDelta < 0 ||
      priceDelta > LIMITS.priceMax
    ) {
      return {
        ok: false,
        error: `Edition "${label}" extra price must be 0 or higher.`,
      };
    }

    variants.push({
      id,
      label,
      priceDelta: Math.round(priceDelta),
      note: raw.note.trim().slice(0, LIMITS.variantNoteMax),
    });
  }

  return {
    ok: true,
    data: {
      accessionCode,
      name,
      category: draft.category,
      fulfillment: draft.fulfillment,
      price: Math.round(price),
      imageUrl,
      imageAlt,
      galleryUrls,
      previewUrl,
      previewLabel,
      stockQty,
      weightKg,
      shortDescription,
      curatorialNote: curatorialNote || shortDescription,
      format:
        format ||
        (draft.fulfillment === 'physical' ? 'Physical Product' : 'Digital Edition'),
      delivery:
        delivery ||
        (draft.fulfillment === 'physical'
          ? 'Courier dispatch (3–5 business days)'
          : 'Instant digital dispatch after confirmation'),
      scope: scope || 'Standard edition',
      availability:
        availability ||
        (draft.fulfillment === 'physical'
          ? 'In stock'
          : 'Available · Immediate release'),
      variants,
      published: Boolean(draft.published),
      sortOrder: Math.round(sortOrderRaw),
    },
  };
}

export const DELIVERY_URL_PATTERN = /^($|https:\/\/[^\s]+$)/;

export interface ValidatedDeliveryFile {
  deliveryUrl: string;
  fileLabel: string;
  deliveryNote: string;
  secondaryUrl: string;
  secondaryLabel: string;
}

export function validateDeliveryFile(input: {
  deliveryUrl: string;
  fileLabel: string;
  deliveryNote: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
}): { ok: true; data: ValidatedDeliveryFile } | { ok: false; error: string } {
  const deliveryUrl = input.deliveryUrl.trim();
  if (deliveryUrl.length > 2000 || !DELIVERY_URL_PATTERN.test(deliveryUrl)) {
    return {
      ok: false,
      error:
        'Primary file link must start with https:// (for example a Google Drive, Dropbox, or direct PDF link) or be left blank.',
    };
  }
  const secondaryUrl = (input.secondaryUrl ?? '').trim();
  if (secondaryUrl.length > 2000 || !DELIVERY_URL_PATTERN.test(secondaryUrl)) {
    return {
      ok: false,
      error:
        'Second file link (EPUB / Bonus) must start with https:// or be left blank.',
    };
  }
  const fileLabel = input.fileLabel.trim().slice(0, 160);
  const deliveryNote = input.deliveryNote.trim().slice(0, 1000);
  const secondaryLabel = (input.secondaryLabel ?? '').trim().slice(0, 160);
  return {
    ok: true,
    data: { deliveryUrl, fileLabel, deliveryNote, secondaryUrl, secondaryLabel },
  };
}

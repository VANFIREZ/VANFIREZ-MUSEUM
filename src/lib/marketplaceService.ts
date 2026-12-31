import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  createCatalogProduct,
  syncEncryptedProductVault,
  updateCatalogProduct,
  upsertProductFile,
} from './catalogService';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DOC_ID_PATTERN,
  EMAIL_PATTERN,
  LIMITS,
  slugifyDocId,
} from './productValidation';
import type {
  DigitalProductCategory,
  SellerSubmission,
  SellerSubmissionDraft,
  SellerSubmissionStatus,
} from '../types/store';

export const DEFAULT_COMMISSION_PERCENT = 15;
export const DIGITAL_MARKETPLACE_CATEGORIES: DigitalProductCategory[] = [
  'Digital Products',
  'Education',
  'Technology',
];

const SUBMISSION_IMAGE_PATTERN =
  /^($|https:\/\/[^\s]+$|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$)/;
const HTTPS_ONLY_PATTERN = /^https:\/\/[^\s]+$/;
const ACCOUNT_NUMBER_PATTERN = /^[0-9 ]+$/;

const STATUS_PRIORITY: Record<SellerSubmissionStatus, number> = {
  pending: 0,
  needs_changes: 1,
  approved: 2,
  rejected: 3,
};

export interface ValidatedSubmissionPayload {
  sellerName: string;
  sellerPhone: string;
  title: string;
  category: DigitalProductCategory;
  fulfillment: 'digital';
  price: number;
  imageUrl: string;
  imageAlt: string;
  previewUrl: string;
  previewLabel: string;
  shortDescription: string;
  fullDescription: string;
  format: string;
  scope: string;
  deliveryUrl: string;
  fileLabel: string;
  deliveryNote: string;
  secondaryUrl: string;
  secondaryLabel: string;
  payoutBankName: string;
  payoutAccountNumber: string;
  payoutAccountName: string;
  termsAccepted: boolean;
}

export function createEmptySubmissionDraft(
  defaultSellerName = ''
): SellerSubmissionDraft {
  return {
    title: '',
    category: 'Digital Products',
    price: '',
    imageUrl: '',
    imageAlt: '',
    previewUrl: '',
    previewLabel: '',
    shortDescription: '',
    fullDescription: '',
    format: 'PDF Guide / Digital Download',
    scope: 'Personal use license',
    deliveryUrl: '',
    fileLabel: '',
    deliveryNote: '',
    secondaryUrl: '',
    secondaryLabel: '',
    sellerName: defaultSellerName,
    sellerPhone: '',
    payoutBankName: '',
    payoutAccountNumber: '',
    payoutAccountName: '',
    termsAccepted: false,
  };
}

export function submissionToDraft(
  sub: SellerSubmission
): SellerSubmissionDraft {
  return {
    title: sub.title,
    category: sub.category,
    price: String(sub.price),
    imageUrl: sub.imageUrl,
    imageAlt: sub.imageAlt,
    previewUrl: sub.previewUrl,
    previewLabel: sub.previewLabel,
    shortDescription: sub.shortDescription,
    fullDescription: sub.fullDescription,
    format: sub.format,
    scope: sub.scope,
    deliveryUrl: sub.deliveryUrl,
    fileLabel: sub.fileLabel,
    deliveryNote: sub.deliveryNote,
    secondaryUrl: sub.secondaryUrl,
    secondaryLabel: sub.secondaryLabel,
    sellerName: sub.sellerName,
    sellerPhone: sub.sellerPhone,
    payoutBankName: sub.payoutBankName,
    payoutAccountNumber: sub.payoutAccountNumber,
    payoutAccountName: sub.payoutAccountName,
    termsAccepted: true,
  };
}

export function validateSellerSubmissionDraft(
  draft: SellerSubmissionDraft
): { ok: true; data: ValidatedSubmissionPayload } | { ok: false; error: string } {
  const title = draft.title.trim();
  if (title.length < 2 || title.length > 120) {
    return {
      ok: false,
      error: 'Product title must be between 2 and 120 characters.',
    };
  }

  if (!DIGITAL_MARKETPLACE_CATEGORIES.includes(draft.category)) {
    return {
      ok: false,
      error:
        'Only Digital Products, Education, and Technology are accepted right now. Physical products are coming later.',
    };
  }

  const price = Math.round(Number(draft.price));
  if (!Number.isFinite(price) || price < 100 || price > LIMITS.priceMax) {
    return {
      ok: false,
      error: 'Price must be between ₦100 and ₦100,000,000.',
    };
  }

  const imageUrl = draft.imageUrl.trim();
  const isDataUri = imageUrl.startsWith('data:image/');
  if (
    imageUrl.length > 360000 ||
    (!isDataUri && imageUrl.length > 2000) ||
    !SUBMISSION_IMAGE_PATTERN.test(imageUrl)
  ) {
    return {
      ok: false,
      error:
        'Cover image must be a valid https:// link, a compressed JPG/PNG/WebP image upload under 260 KB, or left blank.',
    };
  }

  const imageAlt = (draft.imageAlt.trim() || `${title} cover visual`).slice(0, 240);

  const previewUrl = draft.previewUrl.trim();
  if (
    previewUrl &&
    (previewUrl.length > 2000 || !HTTPS_ONLY_PATTERN.test(previewUrl))
  ) {
    return {
      ok: false,
      error:
        'Preview / sample link must start with https:// (or be left blank).',
    };
  }
  const previewLabel = draft.previewLabel.trim().slice(0, 80);

  const shortDescription = draft.shortDescription.trim();
  if (shortDescription.length < 10 || shortDescription.length > 320) {
    return {
      ok: false,
      error: 'Short summary must be between 10 and 320 characters.',
    };
  }

  const fullDescription = draft.fullDescription.trim();
  if (fullDescription.length < 10 || fullDescription.length > 2000) {
    return {
      ok: false,
      error: 'Full description must be between 10 and 2,000 characters.',
    };
  }

  const format = draft.format.trim().slice(0, 160) || 'Digital Download';
  const scope = draft.scope.trim().slice(0, 160) || 'Personal use license';

  const deliveryUrl = draft.deliveryUrl.trim();
  if (
    deliveryUrl.length < 12 ||
    deliveryUrl.length > 2000 ||
    !HTTPS_ONLY_PATTERN.test(deliveryUrl)
  ) {
    return {
      ok: false,
      error:
        'Please provide a valid private https:// download link for buyers (e.g. Google Drive, Dropbox, or direct PDF URL).',
    };
  }

  const fileLabel = draft.fileLabel.trim();
  if (fileLabel.length < 2 || fileLabel.length > 160) {
    return {
      ok: false,
      error:
        'Please add a clear file label (2–160 characters, e.g. "Full eBook PDF · 48 pages").',
    };
  }

  const deliveryNote = draft.deliveryNote.trim().slice(0, 1000);

  const secondaryUrl = draft.secondaryUrl.trim();
  if (
    secondaryUrl &&
    (secondaryUrl.length > 2000 || !HTTPS_ONLY_PATTERN.test(secondaryUrl))
  ) {
    return {
      ok: false,
      error: 'Bonus / secondary file link must start with https:// (or be left blank).',
    };
  }
  const secondaryLabel = draft.secondaryLabel.trim().slice(0, 160);

  const sellerName = draft.sellerName.trim();
  if (sellerName.length < 2 || sellerName.length > 80) {
    return {
      ok: false,
      error: 'Creator / brand name must be between 2 and 80 characters.',
    };
  }

  const sellerPhone = draft.sellerPhone.trim();
  if (sellerPhone.length < 6 || sellerPhone.length > 40) {
    return {
      ok: false,
      error: 'Please enter a reachable phone or Telegram handle (6–40 characters).',
    };
  }

  const payoutBankName = draft.payoutBankName.trim();
  if (payoutBankName.length < 2 || payoutBankName.length > 80) {
    return {
      ok: false,
      error: 'Please enter your payout bank or mobile money provider name.',
    };
  }

  const payoutAccountNumber = draft.payoutAccountNumber.trim();
  if (
    payoutAccountNumber.length < 6 ||
    payoutAccountNumber.length > 20 ||
    !ACCOUNT_NUMBER_PATTERN.test(payoutAccountNumber)
  ) {
    return {
      ok: false,
      error:
        'Payout account number must be 6–20 digits (spaces allowed, no letters).',
    };
  }

  const payoutAccountName = draft.payoutAccountName.trim();
  if (payoutAccountName.length < 2 || payoutAccountName.length > 100) {
    return {
      ok: false,
      error: 'Please enter the exact account name matching your payout account.',
    };
  }

  if (!draft.termsAccepted) {
    return {
      ok: false,
      error:
        'Please confirm you own the rights to sell this digital product and understand manual review can take 7 days or longer.',
    };
  }

  return {
    ok: true,
    data: {
      sellerName,
      sellerPhone,
      title,
      category: draft.category,
      fulfillment: 'digital',
      price,
      imageUrl,
      imageAlt,
      previewUrl,
      previewLabel,
      shortDescription,
      fullDescription,
      format,
      scope,
      deliveryUrl,
      fileLabel,
      deliveryNote,
      secondaryUrl,
      secondaryLabel,
      payoutBankName,
      payoutAccountNumber,
      payoutAccountName,
      termsAccepted: true,
    },
  };
}

function formatTimestamp(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'string') return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    const d = (ts as Timestamp).toDate();
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-NG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return '';
}

function tsToMillis(ts: unknown): number {
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    const ms = (ts as Timestamp).toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function mapSubmissionDoc(
  id: string,
  data: DocumentData
): { item: SellerSubmission; sortMs: number } {
  const rawCategory = String(data.category ?? 'Digital Products');
  const category: DigitalProductCategory =
    rawCategory === 'Education' || rawCategory === 'Technology'
      ? rawCategory
      : 'Digital Products';

  const rawStatus = String(data.status ?? 'pending');
  const status: SellerSubmissionStatus =
    rawStatus === 'needs_changes' ||
    rawStatus === 'approved' ||
    rawStatus === 'rejected'
      ? rawStatus
      : 'pending';

  return {
    item: {
      id,
      sellerUid: String(data.sellerUid ?? ''),
      sellerEmail: String(data.sellerEmail ?? ''),
      sellerName: String(data.sellerName ?? ''),
      sellerPhone: String(data.sellerPhone ?? ''),
      title: String(data.title ?? ''),
      category,
      fulfillment: 'digital',
      price: Number(data.price ?? 0),
      imageUrl: String(data.imageUrl ?? ''),
      imageAlt: String(data.imageAlt ?? ''),
      previewUrl: String(data.previewUrl ?? ''),
      previewLabel: String(data.previewLabel ?? ''),
      shortDescription: String(data.shortDescription ?? ''),
      fullDescription: String(data.fullDescription ?? ''),
      format: String(data.format ?? ''),
      scope: String(data.scope ?? ''),
      deliveryUrl: String(data.deliveryUrl ?? ''),
      fileLabel: String(data.fileLabel ?? ''),
      deliveryNote: String(data.deliveryNote ?? ''),
      secondaryUrl: String(data.secondaryUrl ?? ''),
      secondaryLabel: String(data.secondaryLabel ?? ''),
      payoutBankName: String(data.payoutBankName ?? ''),
      payoutAccountNumber: String(data.payoutAccountNumber ?? ''),
      payoutAccountName: String(data.payoutAccountName ?? ''),
      termsAccepted: Boolean(data.termsAccepted),
      status,
      commissionPercent: Number.isFinite(Number(data.commissionPercent))
        ? Number(data.commissionPercent)
        : DEFAULT_COMMISSION_PERCENT,
      adminNote: String(data.adminNote ?? ''),
      approvedProductId: String(data.approvedProductId ?? ''),
      reviewedBy:
        typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
      reviewedAt: formatTimestamp(data.reviewedAt) || undefined,
      createdAt: formatTimestamp(data.createdAt) || undefined,
      updatedAt: formatTimestamp(data.updatedAt) || undefined,
    },
    sortMs: tsToMillis(data.updatedAt) || tsToMillis(data.createdAt),
  };
}

export async function fetchMySubmissions(
  sellerUid: string
): Promise<SellerSubmission[]> {
  const path = 'sellerSubmissions';
  try {
    const q = query(
      collection(db, path),
      where('sellerUid', '==', sellerUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data()))
      .sort((a, b) => b.sortMs - a.sortMs)
      .map((entry) => entry.item);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllSubmissionsForAdmin(): Promise<
  SellerSubmission[]
> {
  const path = 'sellerSubmissions';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data()))
      .sort((a, b) => {
        const pDiff =
          STATUS_PRIORITY[a.item.status] - STATUS_PRIORITY[b.item.status];
        if (pDiff !== 0) return pDiff;
        return b.sortMs - a.sortMs;
      })
      .map((entry) => entry.item);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function generateSubmissionId(title: string): string {
  const slug = slugifyDocId(title).slice(0, 32);
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-5);
  return `sub-${slug}-${ts}${rand}`.slice(0, 80);
}

export async function createSellerSubmission(
  user: User,
  payload: ValidatedSubmissionPayload
): Promise<string> {
  const email = (user.email ?? '').trim().toLowerCase();
  if (!email || !EMAIL_PATTERN.test(email) || !user.emailVerified) {
    throw new Error(
      'Please sign in with a verified email address before submitting a product.'
    );
  }

  const submissionId = generateSubmissionId(payload.title);
  if (!DOC_ID_PATTERN.test(submissionId)) {
    throw new Error('Could not generate a valid submission ID.');
  }

  const path = `sellerSubmissions/${submissionId}`;
  try {
    await setDoc(doc(db, 'sellerSubmissions', submissionId), {
      sellerUid: user.uid,
      sellerEmail: email,
      ...payload,
      status: 'pending',
      commissionPercent: DEFAULT_COMMISSION_PERCENT,
      adminNote: '',
      approvedProductId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return submissionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resubmitSellerSubmission(
  submissionId: string,
  payload: ValidatedSubmissionPayload
): Promise<void> {
  if (!DOC_ID_PATTERN.test(submissionId)) {
    throw new Error('Invalid submission ID.');
  }
  const path = `sellerSubmissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'sellerSubmissions', submissionId), {
      ...payload,
      status: 'pending',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSellerSubmission(
  submissionId: string
): Promise<void> {
  if (!DOC_ID_PATTERN.test(submissionId)) {
    throw new Error('Invalid submission ID.');
  }
  const path = `sellerSubmissions/${submissionId}`;
  try {
    await deleteDoc(doc(db, 'sellerSubmissions', submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function moderateSellerSubmission(
  submissionId: string,
  adminUid: string,
  updates: {
    status: SellerSubmissionStatus;
    adminNote: string;
    commissionPercent: number;
    approvedProductId?: string;
  }
): Promise<void> {
  if (!DOC_ID_PATTERN.test(submissionId)) {
    throw new Error('Invalid submission ID.');
  }
  const commission = Math.min(
    50,
    Math.max(0, Math.round(Number(updates.commissionPercent) || 0))
  );
  const path = `sellerSubmissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'sellerSubmissions', submissionId), {
      status: updates.status,
      adminNote: updates.adminNote.trim().slice(0, 800),
      commissionPercent: commission,
      approvedProductId: updates.approvedProductId ?? '',
      reviewedBy: adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function buildMarketplaceProductId(sub: SellerSubmission): string {
  if (
    sub.approvedProductId &&
    DOC_ID_PATTERN.test(sub.approvedProductId) &&
    sub.approvedProductId.length <= 120
  ) {
    return sub.approvedProductId;
  }
  const slug = slugifyDocId(sub.title).slice(0, 36);
  const tail = sub.id.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase();
  return `mkt-${slug}-${tail}`.slice(0, 80);
}

function buildMarketplaceAccessionCode(sub: SellerSubmission): string {
  const catCode =
    sub.category === 'Education'
      ? 'EDU'
      : sub.category === 'Technology'
        ? 'TEC'
        : 'DIG';
  const suffix = sub.id
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-5)
    .toUpperCase();
  return `VFZ-MKT-${catCode}-${suffix}`.slice(0, 32);
}

export async function approveAndPublishSubmission(
  sub: SellerSubmission,
  adminUser: User,
  options: {
    commissionPercent: number;
    adminNote: string;
  }
): Promise<{ productId: string; accessionCode: string }> {
  const productId = buildMarketplaceProductId(sub);
  const accessionCode = buildMarketplaceAccessionCode(sub);
  const commission = Math.min(
    50,
    Math.max(0, Math.round(Number(options.commissionPercent) || 0))
  );
  const alreadyExists = Boolean(sub.approvedProductId);

  const productPayload = {
    accessionCode,
    name: sub.title.trim().slice(0, 120),
    category: sub.category,
    fulfillment: 'digital' as const,
    price: Math.round(sub.price),
    imageUrl: sub.imageUrl,
    imageAlt: (sub.imageAlt || `${sub.title} cover visual`).slice(0, 240),
    galleryUrls: [] as string[],
    previewUrl: sub.previewUrl || '',
    previewLabel: sub.previewLabel || '',
    stockQty: -1,
    weightKg: 0,
    shortDescription: sub.shortDescription.trim().slice(0, 320),
    curatorialNote: sub.fullDescription.trim().slice(0, 2000),
    format: (sub.format || 'Digital Download').slice(0, 160),
    delivery: 'Instant digital dispatch after payment confirmation',
    scope: (sub.scope || `Creator edition by ${sub.sellerName}`).slice(0, 160),
    availability: 'Available · Instant digital delivery',
    variants: [
      {
        id: 'standard',
        label: 'Standard Edition',
        priceDelta: 0,
        note: sub.fileLabel.slice(0, 200),
      },
    ],
    published: true,
    sortOrder: 500,
    sellerName: sub.sellerName.trim().slice(0, 80),
    submissionId: sub.id,
  };

  if (alreadyExists) {
    await updateCatalogProduct(productId, productPayload);
  } else {
    await createCatalogProduct(productId, productPayload, adminUser.uid);
  }

  const deliveryFile = {
    deliveryUrl: sub.deliveryUrl.trim(),
    fileLabel: sub.fileLabel.trim().slice(0, 160),
    deliveryNote: sub.deliveryNote.trim().slice(0, 1000),
    secondaryUrl: (sub.secondaryUrl || '').trim(),
    secondaryLabel: (sub.secondaryLabel || '').trim().slice(0, 160),
  };

  await upsertProductFile(productId, deliveryFile, adminUser.uid);

  if (
    deliveryFile.deliveryUrl.startsWith('https://') ||
    deliveryFile.secondaryUrl.startsWith('https://')
  ) {
    await syncEncryptedProductVault(productId, deliveryFile, adminUser);
  }

  await moderateSellerSubmission(sub.id, adminUser.uid, {
    status: 'approved',
    adminNote:
      options.adminNote.trim() ||
      'Approved and published to the VANFIREZ MUSEUM storefront.',
    commissionPercent: commission,
    approvedProductId: productId,
  });

  return { productId, accessionCode };
}

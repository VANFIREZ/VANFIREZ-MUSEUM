import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  emailToAdminKey,
  handleFirestoreError,
  OWNER_EMAIL,
  OperationType,
} from './firebase';
import {
  DOC_ID_PATTERN,
  EMAIL_PATTERN,
  LIMITS,
  type ValidatedDeliveryFile,
  type ValidatedProductPayload,
} from './productValidation';
import { DEFAULT_DELIVERY_SETTINGS } from './pricing';
import { DEFAULT_STORE_POLICIES } from './defaultPolicies';
import {
  computePromoGrantKey,
  MAX_APPROVED_EMAILS,
  normalizeEmail,
  normalizePromoCode,
} from './promoHash';
import type {
  AdminMember,
  DeliverySettings,
  DiscountGroup,
  DiscountRule,
  DiscountScope,
  DiscountType,
  FulfillmentStatus,
  OrderFulfillmentRecord,
  PolicyFaqItem,
  Product,
  ProductReview,
  PromoCodeRule,
  PromoMode,
  ProductDeliveryFile,
  ProductVariant,
  StorePolicies,
} from '../types/store';

function mapProductDoc(id: string, data: DocumentData): Product {
  const rawVariants = Array.isArray(data.variants) ? data.variants : [];
  const variants: ProductVariant[] =
    rawVariants.length > 0
      ? rawVariants.map((v: DocumentData, idx: number) => ({
          id: typeof v?.id === 'string' && v.id ? v.id : `edition-${idx + 1}`,
          label: typeof v?.label === 'string' ? v.label : 'Standard Edition',
          priceDelta: Number.isFinite(Number(v?.priceDelta))
            ? Number(v.priceDelta)
            : 0,
          note: typeof v?.note === 'string' ? v.note : '',
        }))
      : [
          {
            id: 'standard',
            label: 'Standard Edition',
            priceDelta: 0,
            note: '',
          },
        ];

  return {
    id,
    accessionCode: String(data.accessionCode ?? ''),
    name: String(data.name ?? ''),
    category: data.category,
    fulfillment: data.fulfillment === 'physical' ? 'physical' : 'digital',
    price: Number(data.price ?? 0),
    image: typeof data.imageUrl === 'string' && data.imageUrl ? data.imageUrl : undefined,
    imageAlt: String(data.imageAlt ?? data.name ?? ''),
    galleryUrls: Array.isArray(data.galleryUrls)
      ? data.galleryUrls
          .map((u) => String(u ?? '').trim())
          .filter(Boolean)
          .slice(0, 4)
      : [],
    previewUrl: typeof data.previewUrl === 'string' ? data.previewUrl.trim() : '',
    previewLabel:
      typeof data.previewLabel === 'string' ? data.previewLabel.trim() : '',
    stockQty:
      typeof data.stockQty === 'number' && Number.isFinite(data.stockQty)
        ? Math.round(data.stockQty)
        : -1,
    weightKg:
      typeof data.weightKg === 'number' && Number.isFinite(data.weightKg) && data.weightKg > 0
        ? Math.round(data.weightKg * 100) / 100
        : 0,
    shortDescription: String(data.shortDescription ?? ''),
    curatorialNote: String(data.curatorialNote ?? data.shortDescription ?? ''),
    specs: {
      format: String(data.format ?? ''),
      delivery: String(data.delivery ?? ''),
      scope: String(data.scope ?? ''),
      availability: String(data.availability ?? ''),
    },
    variants,
    published: Boolean(data.published),
    sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 100,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
    sellerName:
      typeof data.sellerName === 'string' && data.sellerName.trim()
        ? data.sellerName.trim()
        : undefined,
    submissionId:
      typeof data.submissionId === 'string' && data.submissionId.trim()
        ? data.submissionId.trim()
        : undefined,
    source: 'firestore',
  };
}

function sortProducts(list: Product[]): Product[] {
  return [...list].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 100) - (b.sortOrder ?? 100);
    if (orderDiff !== 0) return orderDiff;
    return a.accessionCode.localeCompare(b.accessionCode);
  });
}

export async function fetchPublishedProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(
      collection(db, path),
      where('published', '==', true),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return sortProducts(snapshot.docs.map((d) => mapProductDoc(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllProductsForAdmin(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(100));
    const snapshot = await getDocs(q);
    return sortProducts(snapshot.docs.map((d) => mapProductDoc(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkAdminAccess(user: User | null): Promise<{
  isAdmin: boolean;
  isSuperAdmin: boolean;
}> {
  if (!user || !user.email || !user.emailVerified) {
    return { isAdmin: false, isSuperAdmin: false };
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === OWNER_EMAIL) {
    return { isAdmin: true, isSuperAdmin: true };
  }

  const key = emailToAdminKey(normalizedEmail);
  const path = `admins/${key}`;
  try {
    const snap = await getDoc(doc(db, 'admins', key));
    return { isAdmin: snap.exists(), isSuperAdmin: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createCatalogProduct(
  productId: string,
  payload: ValidatedProductPayload,
  creatorUid: string
): Promise<void> {
  if (!DOC_ID_PATTERN.test(productId) || productId.length > LIMITS.docIdMax) {
    throw new Error('Invalid product ID format.');
  }
  const path = `products/${productId}`;
  try {
    await setDoc(doc(db, 'products', productId), {
      ...payload,
      createdBy: creatorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCatalogProduct(
  productId: string,
  payload: ValidatedProductPayload
): Promise<void> {
  if (!DOC_ID_PATTERN.test(productId) || productId.length > LIMITS.docIdMax) {
    throw new Error('Invalid product ID format.');
  }
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCatalogProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterCatalog(
  starterProducts: Product[],
  creatorUid: string
): Promise<void> {
  const path = 'products';
  try {
    const batch = writeBatch(db);
    starterProducts.forEach((item, index) => {
      const ref = doc(db, 'products', item.id);
      batch.set(ref, {
        accessionCode: item.accessionCode,
        name: item.name,
        category: item.category,
        fulfillment: item.fulfillment,
        price: item.price,
        imageUrl: item.image ?? '',
        imageAlt: item.imageAlt,
        shortDescription: item.shortDescription,
        curatorialNote: item.curatorialNote,
        format: item.specs.format,
        delivery: item.specs.delivery,
        scope: item.specs.scope,
        availability: item.specs.availability,
        variants: item.variants,
        published: true,
        sortOrder: (index + 1) * 10,
        createdBy: creatorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAuthorizedAdmins(): Promise<AdminMember[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
        return {
          id: d.id,
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? ''),
          role: 'admin' as const,
          addedBy: String(data.addedBy ?? ''),
          createdAt: ts
            ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
            : undefined,
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAuthorizedAdmin(
  rawEmail: string,
  rawDisplayName: string,
  ownerUid: string
): Promise<AdminMember & { wasUpdated?: boolean }> {
  const email = rawEmail.trim().toLowerCase();
  const displayName = rawDisplayName.trim().slice(0, LIMITS.displayNameMax);

  if (
    email.length < LIMITS.emailMin ||
    email.length > LIMITS.emailMax ||
    !EMAIL_PATTERN.test(email)
  ) {
    throw new Error('Please enter a valid Google email address.');
  }
  if (!displayName) {
    throw new Error('Please enter a name or role label for this user.');
  }
  if (email === OWNER_EMAIL) {
    throw new Error('The primary owner account already has full access.');
  }

  const adminId = emailToAdminKey(email);
  const path = `admins/${adminId}`;
  const adminRef = doc(db, 'admins', adminId);
  let opType: OperationType = OperationType.CREATE;
  try {
    const existingSnap = await getDoc(adminRef);
    if (existingSnap.exists()) {
      opType = OperationType.UPDATE;
      await updateDoc(adminRef, { displayName });
      const existingData = existingSnap.data();
      const ts = existingData.createdAt?.toDate
        ? existingData.createdAt.toDate()
        : null;
      return {
        id: adminId,
        email,
        displayName,
        role: 'admin',
        addedBy: String(existingData.addedBy ?? ownerUid),
        createdAt: ts
          ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
          : undefined,
        wasUpdated: true,
      };
    }

    await setDoc(adminRef, {
      email,
      displayName,
      role: 'admin',
      addedBy: ownerUid,
      createdAt: serverTimestamp(),
    });
    return {
      id: adminId,
      email,
      displayName,
      role: 'admin',
      addedBy: ownerUid,
      createdAt: 'Just now',
      wasUpdated: false,
    };
  } catch (error) {
    handleFirestoreError(error, opType, path);
  }
}

export async function removeAuthorizedAdmin(adminId: string): Promise<void> {
  const path = `admins/${adminId}`;
  try {
    await deleteDoc(doc(db, 'admins', adminId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAllProductFiles(): Promise<Record<string, ProductDeliveryFile>> {
  const path = 'productFiles';
  try {
    const q = query(collection(db, path), limit(100));
    const snapshot = await getDocs(q);
    const map: Record<string, ProductDeliveryFile> = {};
    for (const d of snapshot.docs) {
      const data = d.data();
      const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
      map[d.id] = {
        productId: d.id,
        deliveryUrl: String(data.deliveryUrl ?? ''),
        fileLabel: String(data.fileLabel ?? ''),
        deliveryNote: String(data.deliveryNote ?? ''),
        secondaryUrl: String(data.secondaryUrl ?? ''),
        secondaryLabel: String(data.secondaryLabel ?? ''),
        updatedAt: ts
          ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
          : undefined,
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertProductFile(
  productId: string,
  payload: ValidatedDeliveryFile,
  adminUid: string
): Promise<void> {
  if (!DOC_ID_PATTERN.test(productId) || productId.length > LIMITS.docIdMax) {
    throw new Error('Invalid product ID format.');
  }
  const path = `productFiles/${productId}`;
  try {
    await setDoc(doc(db, 'productFiles', productId), {
      deliveryUrl: payload.deliveryUrl,
      fileLabel: payload.fileLabel,
      deliveryNote: payload.deliveryNote,
      secondaryUrl: payload.secondaryUrl,
      secondaryLabel: payload.secondaryLabel,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFile(productId: string): Promise<void> {
  const path = `productFiles/${productId}`;
  try {
    await deleteDoc(doc(db, 'productFiles', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncEncryptedProductVault(
  productId: string,
  payload: ValidatedDeliveryFile,
  adminUser: User
): Promise<boolean> {
  if (!DOC_ID_PATTERN.test(productId) || productId.length > LIMITS.docIdMax) {
    return false;
  }
  const hasPrimary = Boolean(payload.deliveryUrl && payload.deliveryUrl.startsWith('https://'));
  const hasSecondary = Boolean(payload.secondaryUrl && payload.secondaryUrl.startsWith('https://'));
  if (!hasPrimary && !hasSecondary) {
    await deleteDoc(doc(db, 'productVault', productId)).catch(() => undefined);
    return false;
  }
  try {
    const idToken = await adminUser.getIdToken();
    const res = await fetch('/api/admin/encrypt-delivery', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        deliveryUrl: hasPrimary ? payload.deliveryUrl : payload.secondaryUrl,
        fileLabel: hasPrimary ? payload.fileLabel : payload.secondaryLabel,
        deliveryNote: payload.deliveryNote,
        secondaryUrl: hasPrimary && hasSecondary ? payload.secondaryUrl : '',
        secondaryLabel: hasPrimary && hasSecondary ? payload.secondaryLabel : '',
      }),
    });
    if (!res.ok) return false;
    const encrypted = (await res.json().catch(() => null)) as {
      ciphertext?: string;
      iv?: string;
      tag?: string;
    } | null;
    if (!encrypted?.ciphertext || !encrypted?.iv || !encrypted?.tag) {
      return false;
    }
    await setDoc(doc(db, 'productVault', productId), {
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      tag: encrypted.tag,
      updatedBy: adminUser.uid,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteProductVaultEntry(productId: string): Promise<void> {
  await deleteDoc(doc(db, 'productVault', productId)).catch(() => undefined);
}

export async function fetchOrderFulfillments(): Promise<
  Record<string, OrderFulfillmentRecord>
> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(500));
    const snapshot = await getDocs(q);
    const map: Record<string, OrderFulfillmentRecord> = {};
    for (const d of snapshot.docs) {
      const data = d.data();
      const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
      const rawStatus = String(data.fulfillmentStatus ?? 'pending');
      const fulfillmentStatus: FulfillmentStatus =
        rawStatus === 'packed' || rawStatus === 'shipped' || rawStatus === 'delivered'
          ? rawStatus
          : 'pending';
      map[d.id] = {
        txRef: String(data.txRef ?? d.id),
        transactionId: String(data.transactionId ?? ''),
        customerEmail: String(data.customerEmail ?? ''),
        customerName: String(data.customerName ?? ''),
        amount: Number(data.amount ?? 0),
        fulfillmentStatus,
        deliveryNote: String(data.deliveryNote ?? ''),
        courierName:
          typeof data.courierName === 'string' ? data.courierName : undefined,
        trackingCode:
          typeof data.trackingCode === 'string' ? data.trackingCode : undefined,
        riderPhone:
          typeof data.riderPhone === 'string' ? data.riderPhone : undefined,
        paidAt: typeof data.paidAt === 'string' ? data.paidAt : undefined,
        itemsSummary:
          typeof data.itemsSummary === 'string' ? data.itemsSummary : undefined,
        deliveryZone:
          typeof data.deliveryZone === 'string' ? data.deliveryZone : undefined,
        promoCode:
          typeof data.promoCode === 'string' ? data.promoCode : undefined,
        updatedAt: ts
          ? ts.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
          : undefined,
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOrderFulfillment(
  record: {
    txRef: string;
    transactionId: string;
    customerEmail: string;
    customerName: string;
    amount: number;
    fulfillmentStatus: FulfillmentStatus;
    deliveryNote: string;
    courierName?: string;
    trackingCode?: string;
    riderPhone?: string;
    paidAt?: string;
    itemsSummary?: string;
    deliveryZone?: string;
    promoCode?: string;
  },
  adminUid: string
): Promise<void> {
  const safeId = record.txRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!safeId) throw new Error('Invalid order reference.');
  const path = `orders/${safeId}`;
  try {
    const docPayload: Record<string, unknown> = {
      txRef: safeId,
      transactionId: record.transactionId.slice(0, 64),
      customerEmail: record.customerEmail.trim().slice(0, 160),
      customerName: record.customerName.trim().slice(0, 120),
      amount: Math.max(0, Math.round(record.amount)),
      fulfillmentStatus: record.fulfillmentStatus,
      deliveryNote: record.deliveryNote.trim().slice(0, 500),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };
    if (record.courierName !== undefined) {
      docPayload.courierName = record.courierName.trim().slice(0, 80);
    }
    if (record.trackingCode !== undefined) {
      docPayload.trackingCode = record.trackingCode.trim().slice(0, 100);
    }
    if (record.riderPhone !== undefined) {
      docPayload.riderPhone = record.riderPhone.trim().slice(0, 32);
    }
    if (record.paidAt) {
      docPayload.paidAt = record.paidAt.slice(0, 48);
    }
    if (record.itemsSummary) {
      docPayload.itemsSummary = record.itemsSummary.slice(0, 400);
    }
    if (record.deliveryZone) {
      docPayload.deliveryZone = record.deliveryZone.trim().slice(0, 32);
    }
    if (record.promoCode) {
      docPayload.promoCode = record.promoCode.trim().toUpperCase().slice(0, 32);
    }
    await setDoc(doc(db, 'orders', safeId), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapDiscountDoc(id: string, data: DocumentData): DiscountRule {
  const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
  const rawType = String(data.discountType ?? 'percentage');
  const discountType: DiscountType =
    rawType === 'fixed_price' ? 'fixed_price' : 'percentage';
  const rawScope = String(data.scope ?? 'all');
  const scope: DiscountScope =
    rawScope === 'group' || rawScope === 'selected' ? rawScope : 'all';
  const allowedGroups = new Set<string>([
    '',
    'digital',
    'physical',
    'Digital Products',
    'Education',
    'Technology',
    'Physical Products',
  ]);
  const rawGroup = String(data.targetGroup ?? '');
  const targetGroup: DiscountGroup = allowedGroups.has(rawGroup)
    ? (rawGroup as DiscountGroup)
    : '';
  const productIds = Array.isArray(data.productIds)
    ? data.productIds
        .map((v) => String(v ?? '').trim())
        .filter((v) => v.length > 0)
        .slice(0, 100)
    : [];

  return {
    id,
    label: String(data.label ?? ''),
    note: String(data.note ?? ''),
    discountType,
    value: Number(data.value ?? 0) || 0,
    scope,
    targetGroup,
    productIds,
    active: Boolean(data.active),
    showBanner: Boolean(data.showBanner),
    updatedAt: ts
      ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
      : undefined,
  };
}

export async function fetchActiveDiscounts(): Promise<DiscountRule[]> {
  const path = 'discounts';
  try {
    const q = query(
      collection(db, path),
      where('active', '==', true),
      limit(50)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapDiscountDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllDiscountsForAdmin(): Promise<DiscountRule[]> {
  const path = 'discounts';
  try {
    const q = query(collection(db, path), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapDiscountDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertDiscount(
  discountId: string,
  payload: Omit<DiscountRule, 'id' | 'updatedAt'>,
  adminUid: string
): Promise<void> {
  if (!DOC_ID_PATTERN.test(discountId) || discountId.length > LIMITS.docIdMax) {
    throw new Error('Invalid discount ID.');
  }
  const path = `discounts/${discountId}`;
  try {
    await setDoc(doc(db, 'discounts', discountId), {
      label: payload.label.trim().slice(0, 80),
      note: payload.note.trim().slice(0, 240),
      discountType: payload.discountType,
      value: Math.round(Number(payload.value) || 0),
      scope: payload.scope,
      targetGroup: payload.scope === 'group' ? payload.targetGroup : '',
      productIds:
        payload.scope === 'selected'
          ? Array.from(
              new Set(payload.productIds.filter((id) => DOC_ID_PATTERN.test(id)))
            ).slice(0, 100)
          : [],
      active: Boolean(payload.active),
      showBanner: Boolean(payload.showBanner),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDiscount(discountId: string): Promise<void> {
  const path = `discounts/${discountId}`;
  try {
    await deleteDoc(doc(db, 'discounts', discountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchDeliverySettings(): Promise<DeliverySettings> {
  const path = 'settings/delivery';
  try {
    const snap = await getDoc(doc(db, 'settings', 'delivery'));
    if (!snap.exists()) {
      return { ...DEFAULT_DELIVERY_SETTINGS };
    }
    const data = snap.data();
    const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
    return {
      enuguFee: Math.max(0, Math.round(Number(data.enuguFee ?? DEFAULT_DELIVERY_SETTINGS.enuguFee) || 0)),
      nigeriaFee: Math.max(0, Math.round(Number(data.nigeriaFee ?? DEFAULT_DELIVERY_SETTINGS.nigeriaFee) || 0)),
      outsideAfricaFee: Math.max(
        0,
        Math.round(Number(data.outsideAfricaFee ?? DEFAULT_DELIVERY_SETTINGS.outsideAfricaFee) || 0)
      ),
      includedWeightKg: Math.max(
        0,
        Number(data.includedWeightKg ?? DEFAULT_DELIVERY_SETTINGS.includedWeightKg ?? 2) || 0
      ),
      enuguPerKgFee: Math.max(
        0,
        Math.round(Number(data.enuguPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.enuguPerKgFee ?? 500) || 0)
      ),
      nigeriaPerKgFee: Math.max(
        0,
        Math.round(Number(data.nigeriaPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.nigeriaPerKgFee ?? 1000) || 0)
      ),
      outsideAfricaPerKgFee: Math.max(
        0,
        Math.round(
          Number(
            data.outsideAfricaPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.outsideAfricaPerKgFee ?? 5000
          ) || 0
        )
      ),
      maxWeightKg: Math.max(
        0,
        Number(data.maxWeightKg ?? DEFAULT_DELIVERY_SETTINGS.maxWeightKg ?? 20) || 0
      ),
      usdRate: Math.max(
        1,
        Number(data.usdRate ?? DEFAULT_DELIVERY_SETTINGS.usdRate ?? 1550) || 1550
      ),
      gbpRate: Math.max(
        1,
        Number(data.gbpRate ?? DEFAULT_DELIVERY_SETTINGS.gbpRate ?? 1980) || 1980
      ),
      eurRate: Math.max(
        1,
        Number(data.eurRate ?? DEFAULT_DELIVERY_SETTINGS.eurRate ?? 1680) || 1680
      ),
      note: String(data.note ?? ''),
      updatedAt: ts
        ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
        : undefined,
    };
  } catch {
    return { ...DEFAULT_DELIVERY_SETTINGS };
  }
}

export async function saveDeliverySettings(
  settings: Omit<DeliverySettings, 'updatedAt'>,
  adminUid: string
): Promise<void> {
  const path = 'settings/delivery';
  try {
    await setDoc(doc(db, 'settings', 'delivery'), {
      enuguFee: Math.min(10000000, Math.max(0, Math.round(Number(settings.enuguFee) || 0))),
      nigeriaFee: Math.min(10000000, Math.max(0, Math.round(Number(settings.nigeriaFee) || 0))),
      outsideAfricaFee: Math.min(
        10000000,
        Math.max(0, Math.round(Number(settings.outsideAfricaFee) || 0))
      ),
      includedWeightKg: Math.min(
        1000,
        Math.max(0, Math.round((Number(settings.includedWeightKg ?? 2) || 0) * 100) / 100)
      ),
      enuguPerKgFee: Math.min(
        1000000,
        Math.max(0, Math.round(Number(settings.enuguPerKgFee ?? 500) || 0))
      ),
      nigeriaPerKgFee: Math.min(
        1000000,
        Math.max(0, Math.round(Number(settings.nigeriaPerKgFee ?? 1000) || 0))
      ),
      outsideAfricaPerKgFee: Math.min(
        1000000,
        Math.max(0, Math.round(Number(settings.outsideAfricaPerKgFee ?? 5000) || 0))
      ),
      maxWeightKg: Math.min(
        10000,
        Math.max(0, Math.round((Number(settings.maxWeightKg ?? 20) || 0) * 100) / 100)
      ),
      usdRate: Math.min(1000000, Math.max(1, Math.round(Number(settings.usdRate ?? 1550) || 1550))),
      gbpRate: Math.min(1000000, Math.max(1, Math.round(Number(settings.gbpRate ?? 1980) || 1980))),
      eurRate: Math.min(1000000, Math.max(1, Math.round(Number(settings.eurRate ?? 1680) || 1680))),
      note: settings.note.trim().slice(0, 240),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapPromoCodeDoc(id: string, data: DocumentData): PromoCodeRule {
  const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
  const rawMode = String(data.mode ?? 'code_anyone');
  const mode: PromoMode =
    rawMode === 'email_auto' || rawMode === 'code_and_email'
      ? rawMode
      : 'code_anyone';
  const rawType = String(data.discountType ?? 'percentage');
  const discountType: DiscountType =
    rawType === 'fixed_price' ? 'fixed_price' : 'percentage';
  const rawScope = String(data.scope ?? 'all');
  const scope: DiscountScope =
    rawScope === 'group' || rawScope === 'selected' ? rawScope : 'all';
  const allowedGroups = new Set<string>([
    '',
    'digital',
    'physical',
    'Digital Products',
    'Education',
    'Technology',
    'Physical Products',
  ]);
  const rawGroup = String(data.targetGroup ?? '');
  const targetGroup: DiscountGroup = allowedGroups.has(rawGroup)
    ? (rawGroup as DiscountGroup)
    : '';
  const productIds = Array.isArray(data.productIds)
    ? data.productIds
        .map((v) => String(v ?? '').trim())
        .filter((v) => v.length > 0)
        .slice(0, 100)
    : [];
  const approvedEmails = Array.isArray(data.approvedEmails)
    ? data.approvedEmails
        .map((v) => normalizeEmail(String(v ?? '')))
        .filter((v) => EMAIL_PATTERN.test(v))
        .slice(0, MAX_APPROVED_EMAILS)
    : [];

  return {
    id,
    label: String(data.label ?? ''),
    note: String(data.note ?? ''),
    mode,
    code: normalizePromoCode(String(data.code ?? '')),
    approvedEmails,
    discountType,
    value: Number(data.value ?? 0) || 0,
    scope,
    targetGroup,
    productIds,
    active: Boolean(data.active),
    expiresAt: String(data.expiresAt ?? ''),
    maxUses: Math.min(100000, Math.max(0, Math.round(Number(data.maxUses ?? 0) || 0))),
    onePerEmail: Boolean(data.onePerEmail),
    usedCount: Math.min(1000000, Math.max(0, Math.round(Number(data.usedCount ?? 0) || 0))),
    updatedAt: ts
      ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
      : undefined,
  };
}

async function computeGrantKeysForRule(
  rule: Pick<PromoCodeRule, 'mode' | 'code' | 'approvedEmails'>
): Promise<string[]> {
  const keys: string[] = [];
  if (rule.mode === 'code_anyone') {
    const cleanCode = normalizePromoCode(rule.code);
    if (cleanCode.length >= 2) {
      keys.push(await computePromoGrantKey('c', cleanCode, ''));
    }
    return keys;
  }
  if (rule.mode === 'email_auto') {
    for (const email of rule.approvedEmails) {
      const cleanEmail = normalizeEmail(email);
      if (EMAIL_PATTERN.test(cleanEmail)) {
        keys.push(await computePromoGrantKey('e', '', cleanEmail));
      }
    }
    return keys;
  }
  const cleanCode = normalizePromoCode(rule.code);
  if (cleanCode.length < 2) return keys;
  for (const email of rule.approvedEmails) {
    const cleanEmail = normalizeEmail(email);
    if (EMAIL_PATTERN.test(cleanEmail)) {
      keys.push(await computePromoGrantKey('ce', cleanCode, cleanEmail));
    }
  }
  return keys;
}

async function commitBatchedGrantOps(
  ops: Array<
    | { kind: 'set'; key: string; payload: Record<string, unknown> }
    | { kind: 'delete'; key: string }
  >
): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      const ref = doc(db, 'promoGrants', op.key);
      if (op.kind === 'set') {
        batch.set(ref, op.payload);
      } else {
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

export async function fetchAllPromoCodesForAdmin(): Promise<PromoCodeRule[]> {
  const path = 'promoCodes';
  try {
    const q = query(collection(db, path), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapPromoCodeDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertPromoCode(
  ruleId: string,
  payload: Omit<PromoCodeRule, 'id' | 'updatedAt'>,
  adminUid: string,
  previousRule?: PromoCodeRule | null
): Promise<void> {
  if (!DOC_ID_PATTERN.test(ruleId) || ruleId.length > LIMITS.docIdMax) {
    throw new Error('Invalid promo rule ID.');
  }

  const cleanCode =
    payload.mode === 'email_auto' ? '' : normalizePromoCode(payload.code);
  const cleanEmails =
    payload.mode === 'code_anyone'
      ? []
      : Array.from(
          new Set(
            payload.approvedEmails
              .map((e) => normalizeEmail(e))
              .filter((e) => EMAIL_PATTERN.test(e) && e.length <= 160)
          )
        ).slice(0, MAX_APPROVED_EMAILS);
  const cleanProductIds =
    payload.scope === 'selected'
      ? Array.from(
          new Set(payload.productIds.filter((id) => DOC_ID_PATTERN.test(id)))
        ).slice(0, 100)
      : [];
  const cleanExpires = /^\d{4}-\d{2}-\d{2}$/.test(payload.expiresAt.trim())
    ? payload.expiresAt.trim()
    : '';
  const cleanTargetGroup = payload.scope === 'group' ? payload.targetGroup : '';

  const ruleDoc = {
    label: payload.label.trim().slice(0, 80),
    note: payload.note.trim().slice(0, 240),
    mode: payload.mode,
    code: cleanCode,
    approvedEmails: cleanEmails,
    discountType: payload.discountType,
    value: Math.round(Number(payload.value) || 0),
    scope: payload.scope,
    targetGroup: cleanTargetGroup,
    productIds: cleanProductIds,
    active: Boolean(payload.active),
    expiresAt: cleanExpires,
    maxUses: Math.min(100000, Math.max(0, Math.round(Number(payload.maxUses ?? 0) || 0))),
    onePerEmail: Boolean(payload.onePerEmail),
    usedCount: Math.min(1000000, Math.max(0, Math.round(Number(payload.usedCount ?? 0) || 0))),
    updatedBy: adminUid,
    updatedAt: serverTimestamp(),
  };

  const path = `promoCodes/${ruleId}`;
  try {
    await setDoc(doc(db, 'promoCodes', ruleId), ruleDoc);

    const newKeys = await computeGrantKeysForRule({
      mode: payload.mode,
      code: cleanCode,
      approvedEmails: cleanEmails,
    });
    const newKeySet = new Set(newKeys);
    const oldKeys = previousRule
      ? await computeGrantKeysForRule(previousRule)
      : [];

    const grantPayload = {
      ruleId,
      label: ruleDoc.label,
      note: ruleDoc.note,
      mode: ruleDoc.mode,
      discountType: ruleDoc.discountType,
      value: ruleDoc.value,
      scope: ruleDoc.scope,
      targetGroup: ruleDoc.targetGroup,
      productIds: ruleDoc.productIds,
      active: ruleDoc.active,
      expiresAt: ruleDoc.expiresAt,
      maxUses: ruleDoc.maxUses,
      onePerEmail: ruleDoc.onePerEmail,
      usedCount: ruleDoc.usedCount,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };

    const ops: Array<
      | { kind: 'set'; key: string; payload: Record<string, unknown> }
      | { kind: 'delete'; key: string }
    > = [];

    for (const oldKey of oldKeys) {
      if (!newKeySet.has(oldKey)) {
        ops.push({ kind: 'delete', key: oldKey });
      }
    }
    for (const key of newKeys) {
      ops.push({ kind: 'set', key, payload: grantPayload });
    }

    if (ops.length > 0) {
      await commitBatchedGrantOps(ops);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePromoCode(
  rule: PromoCodeRule,
  remainingRules: PromoCodeRule[],
  adminUid: string
): Promise<void> {
  const path = `promoCodes/${rule.id}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', rule.id));

    const keysToDelete = await computeGrantKeysForRule(rule);
    if (keysToDelete.length === 0) return;

    // For email_auto grants, preserve any remaining active rule covering the same email
    const fallbackByKey = new Map<string, PromoCodeRule>();
    if (rule.mode === 'email_auto') {
      for (const other of remainingRules) {
        if (other.id === rule.id || other.mode !== 'email_auto' || !other.active) {
          continue;
        }
        const otherKeys = await computeGrantKeysForRule(other);
        for (const k of otherKeys) {
          if (!fallbackByKey.has(k)) {
            fallbackByKey.set(k, other);
          }
        }
      }
    }

    const ops: Array<
      | { kind: 'set'; key: string; payload: Record<string, unknown> }
      | { kind: 'delete'; key: string }
    > = [];

    for (const key of keysToDelete) {
      const replacement = fallbackByKey.get(key);
      if (replacement) {
        ops.push({
          kind: 'set',
          key,
          payload: {
            ruleId: replacement.id,
            label: replacement.label,
            note: replacement.note,
            mode: replacement.mode,
            discountType: replacement.discountType,
            value: Math.round(Number(replacement.value) || 0),
            scope: replacement.scope,
            targetGroup: replacement.scope === 'group' ? replacement.targetGroup : '',
            productIds: replacement.scope === 'selected' ? replacement.productIds : [],
            active: replacement.active,
            expiresAt: replacement.expiresAt,
            maxUses: Math.min(100000, Math.max(0, Math.round(Number(replacement.maxUses ?? 0) || 0))),
            onePerEmail: Boolean(replacement.onePerEmail),
            usedCount: Math.min(1000000, Math.max(0, Math.round(Number(replacement.usedCount ?? 0) || 0))),
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        ops.push({ kind: 'delete', key });
      }
    }

    await commitBatchedGrantOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapReviewDoc(id: string, data: DocumentData): ProductReview {
  const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
  return {
    id,
    productId: String(data.productId ?? ''),
    productName: String(data.productName ?? ''),
    authorName: String(data.authorName ?? 'Customer'),
    rating: Math.min(5, Math.max(1, Math.round(Number(data.rating ?? 5) || 5))),
    comment: String(data.comment ?? ''),
    verified: Boolean(data.verified),
    status: data.status === 'approved' ? 'approved' : 'pending',
    orderRef: typeof data.orderRef === 'string' && data.orderRef ? data.orderRef : undefined,
    createdAt: ts
      ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
      : undefined,
  };
}

export async function fetchApprovedReviews(): Promise<ProductReview[]> {
  const path = 'reviews';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'approved'),
      limit(300)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapReviewDoc(d.id, d.data()));
  } catch {
    return [];
  }
}

export async function fetchAllReviewsForAdmin(): Promise<ProductReview[]> {
  const path = 'reviews';
  try {
    const q = query(collection(db, path), limit(300));
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((d) => mapReviewDoc(d.id, d.data()));
    return list.sort((a, b) => (a.status === b.status ? 0 : a.status === 'pending' ? -1 : 1));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitProductReview(input: {
  productId: string;
  productName: string;
  authorName: string;
  rating: number;
  comment: string;
  orderRef?: string;
}): Promise<void> {
  const reviewId = `rev-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const path = `reviews/${reviewId}`;
  const cleanOrderRef =
    typeof input.orderRef === 'string'
      ? input.orderRef.trim().toUpperCase().slice(0, 80)
      : '';
  const payload: Record<string, unknown> = {
    productId: input.productId.trim().slice(0, 128),
    productName: input.productName.trim().slice(0, 120),
    authorName: input.authorName.trim().slice(0, 60),
    rating: Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5))),
    comment: input.comment.trim().slice(0, 800),
    verified: false,
    status: 'pending',
    createdAt: serverTimestamp(),
  };
  if (cleanOrderRef && /^VFZ-[A-Z0-9-]+$/.test(cleanOrderRef)) {
    payload.orderRef = cleanOrderRef;
  }
  try {
    await setDoc(doc(db, 'reviews', reviewId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProductReview(
  reviewId: string,
  updates: { status: 'pending' | 'approved'; verified: boolean }
): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      status: updates.status,
      verified: Boolean(updates.verified),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductReview(reviewId: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchStorePolicies(): Promise<StorePolicies> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'policies'));
    if (!snap.exists()) {
      return { ...DEFAULT_STORE_POLICIES };
    }
    const data = snap.data();
    const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
    const rawFaqs = Array.isArray(data.faqItems) ? data.faqItems : [];
    const faqItems: PolicyFaqItem[] = rawFaqs
      .map((item: DocumentData) => ({
        question: String(item?.question ?? '').trim().slice(0, 200),
        answer: String(item?.answer ?? '').trim().slice(0, 1000),
      }))
      .filter((item) => item.question && item.answer)
      .slice(0, 20);
    return {
      published: Boolean(data.published),
      refundPolicy: String(data.refundPolicy ?? DEFAULT_STORE_POLICIES.refundPolicy),
      deliveryPolicy: String(data.deliveryPolicy ?? DEFAULT_STORE_POLICIES.deliveryPolicy),
      privacyPolicy: String(data.privacyPolicy ?? DEFAULT_STORE_POLICIES.privacyPolicy),
      termsOfService: String(data.termsOfService ?? DEFAULT_STORE_POLICIES.termsOfService),
      faqItems: faqItems.length > 0 ? faqItems : DEFAULT_STORE_POLICIES.faqItems,
      updatedAt: ts
        ? ts.toLocaleDateString('en-NG', { dateStyle: 'medium' })
        : undefined,
    };
  } catch {
    return { ...DEFAULT_STORE_POLICIES };
  }
}

export async function saveStorePolicies(
  policies: Omit<StorePolicies, 'updatedAt'>,
  adminUid: string
): Promise<void> {
  const path = 'settings/policies';
  try {
    const cleanFaqs = policies.faqItems
      .map((item) => ({
        question: item.question.trim().slice(0, 200),
        answer: item.answer.trim().slice(0, 1000),
      }))
      .filter((item) => item.question && item.answer)
      .slice(0, 20);
    await setDoc(doc(db, 'settings', 'policies'), {
      published: Boolean(policies.published),
      refundPolicy: policies.refundPolicy.trim().slice(0, 4000),
      deliveryPolicy: policies.deliveryPolicy.trim().slice(0, 4000),
      privacyPolicy: policies.privacyPolicy.trim().slice(0, 4000),
      termsOfService: policies.termsOfService.trim().slice(0, 4000),
      faqItems: cleanFaqs,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}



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
import type {
  AdminMember,
  OrderFulfillmentRecord,
  Product,
  ProductDeliveryFile,
  ProductVariant,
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
  if (!payload.deliveryUrl || !payload.deliveryUrl.startsWith('https://')) {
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
        deliveryUrl: payload.deliveryUrl,
        fileLabel: payload.fileLabel,
        deliveryNote: payload.deliveryNote,
      }),
    });
    if (!res.ok) return false;
    const encrypted = (await res.json()) as {
      ciphertext?: string;
      iv?: string;
      tag?: string;
    };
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
      map[d.id] = {
        txRef: String(data.txRef ?? d.id),
        transactionId: String(data.transactionId ?? ''),
        customerEmail: String(data.customerEmail ?? ''),
        customerName: String(data.customerName ?? ''),
        amount: Number(data.amount ?? 0),
        fulfillmentStatus:
          data.fulfillmentStatus === 'delivered' ? 'delivered' : 'pending',
        deliveryNote: String(data.deliveryNote ?? ''),
        paidAt: typeof data.paidAt === 'string' ? data.paidAt : undefined,
        itemsSummary:
          typeof data.itemsSummary === 'string' ? data.itemsSummary : undefined,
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
    fulfillmentStatus: 'pending' | 'delivered';
    deliveryNote: string;
    paidAt?: string;
    itemsSummary?: string;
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
    if (record.paidAt) {
      docPayload.paidAt = record.paidAt.slice(0, 48);
    }
    if (record.itemsSummary) {
      docPayload.itemsSummary = record.itemsSummary.slice(0, 400);
    }
    await setDoc(doc(db, 'orders', safeId), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

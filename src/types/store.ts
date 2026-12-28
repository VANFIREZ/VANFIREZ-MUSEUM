export type ProductCategory =
  | 'Digital Products'
  | 'Education'
  | 'Technology'
  | 'Physical Products';

export type FulfillmentType = 'digital' | 'physical';

export interface ProductVariant {
  id: string;
  label: string;
  priceDelta: number;
  note: string;
}

export interface Product {
  id: string;
  accessionCode: string;
  name: string;
  category: ProductCategory;
  fulfillment: FulfillmentType;
  price: number;
  image?: string;
  imageAlt: string;
  shortDescription: string;
  curatorialNote: string;
  specs: {
    format: string;
    delivery: string;
    scope: string;
    availability: string;
  };
  variants: ProductVariant[];
  published?: boolean;
  sortOrder?: number;
  createdBy?: string;
  source?: 'firestore' | 'starter';
}

export interface ProductDraft {
  id?: string;
  accessionCode: string;
  name: string;
  category: ProductCategory;
  fulfillment: FulfillmentType;
  price: string;
  imageUrl: string;
  imageAlt: string;
  shortDescription: string;
  curatorialNote: string;
  format: string;
  delivery: string;
  scope: string;
  availability: string;
  variants: {
    id: string;
    label: string;
    priceDelta: string;
    note: string;
  }[];
  published: boolean;
  sortOrder: string;
  deliveryUrl?: string;
  fileLabel?: string;
  deliveryNote?: string;
}

export interface ProductDeliveryFile {
  productId: string;
  deliveryUrl: string;
  fileLabel: string;
  deliveryNote: string;
  updatedAt?: string;
}

export interface OrderFulfillmentRecord {
  txRef: string;
  transactionId: string;
  customerEmail: string;
  customerName: string;
  amount: number;
  fulfillmentStatus: 'pending' | 'delivered';
  deliveryNote: string;
  paidAt?: string;
  itemsSummary?: string;
  updatedAt?: string;
}

export interface FlutterwaveTransaction {
  id: string;
  txRef: string;
  flwRef: string;
  amount: number;
  chargedAmount: number;
  currency: string;
  status: string;
  paymentType: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryMethod: string;
  address: string;
  itemsSummary: string;
  itemsSpec: string;
}

export interface AdminMember {
  id: string;
  email: string;
  displayName: string;
  role: 'admin';
  addedBy: string;
  createdAt?: string;
}

export interface CartItem {
  key: string;
  productId: string;
  variantId: string;
  variantLabel: string;
  unitPrice: number;
  quantity: number;
}

export type DeliveryMethod =
  | 'Digital delivery'
  | 'Physical delivery'
  | 'Mixed order';

export interface OrderReceipt {
  reference: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  items: {
    name: string;
    variantLabel: string;
    quantity: number;
    lineTotal: number;
  }[];
  subtotal: number;
  paymentStatus?: 'paid' | 'preview';
  paymentProvider?: 'Flutterwave';
  transactionId?: string;
  flwRef?: string;
  hasDigitalItems?: boolean;
  emailDeliveryStatus?: 'sent' | 'not_configured' | 'no_file' | 'failed';
}

export interface CustomerOrderDeliveryItem {
  productId: string;
  name: string;
  fileLabel: string;
  deliveryUrl: string;
  deliveryNote: string;
}

export interface CustomerOrderHistoryItem {
  id: string;
  txRef: string;
  flwRef: string;
  amount: number;
  currency: string;
  createdAt: string;
  deliveryMethod: string;
  address: string;
  itemsSummary: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  digitalFiles: CustomerOrderDeliveryItem[];
}

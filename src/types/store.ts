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

export type DiscountType = 'percentage' | 'fixed_price';
export type DiscountScope = 'all' | 'group' | 'selected';
export type DiscountGroup =
  | ''
  | 'digital'
  | 'physical'
  | ProductCategory;

export interface DiscountRule {
  id: string;
  label: string;
  note: string;
  discountType: DiscountType;
  value: number;
  scope: DiscountScope;
  targetGroup: DiscountGroup;
  productIds: string[];
  active: boolean;
  showBanner: boolean;
  updatedAt?: string;
}

export type PromoMode = 'code_anyone' | 'email_auto' | 'code_and_email';

export interface PromoCodeRule {
  id: string;
  label: string;
  note: string;
  mode: PromoMode;
  code: string;
  approvedEmails: string[];
  discountType: DiscountType;
  value: number;
  scope: DiscountScope;
  targetGroup: DiscountGroup;
  productIds: string[];
  active: boolean;
  expiresAt: string;
  maxUses?: number;
  onePerEmail?: boolean;
  usedCount?: number;
  updatedAt?: string;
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
  galleryUrls?: string[];
  previewUrl?: string;
  previewLabel?: string;
  stockQty?: number;
  weightKg?: number;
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
  sellerName?: string;
  submissionId?: string;
  source?: 'firestore' | 'starter';
}

export type DigitalProductCategory =
  | 'Digital Products'
  | 'Education'
  | 'Technology';

export type SellerSubmissionStatus =
  | 'pending'
  | 'needs_changes'
  | 'approved'
  | 'rejected';

export interface SellerSubmission {
  id: string;
  sellerUid: string;
  sellerEmail: string;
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
  status: SellerSubmissionStatus;
  commissionPercent: number;
  adminNote: string;
  approvedProductId: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SellerSubmissionDraft {
  title: string;
  category: DigitalProductCategory;
  price: string;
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
  sellerName: string;
  sellerPhone: string;
  payoutBankName: string;
  payoutAccountNumber: string;
  payoutAccountName: string;
  termsAccepted: boolean;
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
  galleryUrls?: string[];
  previewUrl?: string;
  previewLabel?: string;
  stockQty?: string;
  weightKg?: string;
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
  secondaryUrl?: string;
  secondaryLabel?: string;
}

export interface ProductDeliveryFile {
  productId: string;
  deliveryUrl: string;
  fileLabel: string;
  deliveryNote: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
  updatedAt?: string;
}

export type FulfillmentStatus = 'pending' | 'packed' | 'shipped' | 'delivered';

export interface OrderFulfillmentRecord {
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
  updatedAt?: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  productName: string;
  authorName: string;
  rating: number;
  comment: string;
  verified: boolean;
  status: 'pending' | 'approved';
  orderRef?: string;
  createdAt?: string;
}

export interface PolicyFaqItem {
  question: string;
  answer: string;
}

export interface StorePolicies {
  published: boolean;
  refundPolicy: string;
  deliveryPolicy: string;
  privacyPolicy: string;
  termsOfService: string;
  faqItems: PolicyFaqItem[];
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
  deliveryZone?: string;
  promoCode?: string;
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

export type DeliveryZone = 'enugu' | 'nigeria' | 'outside_africa';

export type DisplayCurrency = 'NGN' | 'USD' | 'GBP' | 'EUR';

export interface DeliverySettings {
  enuguFee: number;
  nigeriaFee: number;
  outsideAfricaFee: number;
  includedWeightKg?: number;
  enuguPerKgFee?: number;
  nigeriaPerKgFee?: number;
  outsideAfricaPerKgFee?: number;
  maxWeightKg?: number;
  usdRate?: number;
  gbpRate?: number;
  eurRate?: number;
  note: string;
  updatedAt?: string;
}

export interface OrderReceipt {
  reference: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  items: {
    productId?: string;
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
  secondaryUrl?: string;
  secondaryLabel?: string;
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
  productIds?: string[];
  digitalFiles: CustomerOrderDeliveryItem[];
}

import { formatNaira } from '../data/catalog';
import type {
  DeliverySettings,
  DeliveryZone,
  DiscountRule,
  Product,
} from '../types/store';

export interface ResolvedPrice {
  regularPrice: number;
  finalPrice: number;
  savings: number;
  percentOff: number;
  badgeLabel: string;
  appliedRule: DiscountRule | null;
}

export function doesDiscountMatchProduct(
  rule: DiscountRule,
  product: Pick<Product, 'id' | 'category' | 'fulfillment'>
): boolean {
  if (!rule.active) return false;
  if (rule.scope === 'all') return true;
  if (rule.scope === 'group') {
    if (rule.targetGroup === 'digital') return product.fulfillment === 'digital';
    if (rule.targetGroup === 'physical') return product.fulfillment === 'physical';
    return rule.targetGroup !== '' && product.category === rule.targetGroup;
  }
  if (rule.scope === 'selected') {
    return Array.isArray(rule.productIds) && rule.productIds.includes(product.id);
  }
  return false;
}

export function computeRulePrice(
  regularPrice: number,
  rule: DiscountRule
): number | null {
  if (!Number.isFinite(regularPrice) || regularPrice <= 0) return null;
  if (rule.discountType === 'percentage') {
    const pct = Math.min(99, Math.max(0, Number(rule.value) || 0));
    if (pct <= 0) return null;
    const discounted = Math.max(0, Math.round(regularPrice * (1 - pct / 100)));
    return discounted < regularPrice ? discounted : null;
  }
  const fixed = Math.max(0, Math.round(Number(rule.value) || 0));
  return fixed < regularPrice ? fixed : null;
}

export function formatDiscountBadge(rule: DiscountRule): string {
  if (rule.discountType === 'percentage') {
    return `${Math.round(rule.value)}% OFF`;
  }
  return `NOW ${formatNaira(Math.round(rule.value))}`;
}

export function formatDiscountScopeLabel(
  rule: DiscountRule,
  products: Product[]
): string {
  if (rule.scope === 'all') return 'All store products';
  if (rule.scope === 'group') {
    if (rule.targetGroup === 'digital') return 'All Digital products';
    if (rule.targetGroup === 'physical') return 'All Physical products';
    return rule.targetGroup || 'Selected group';
  }
  const matched = rule.productIds
    .map((id) => products.find((p) => p.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  if (matched.length === 0) return `${rule.productIds.length} selected product(s)`;
  if (matched.length <= 2) return matched.join(' & ');
  return `${matched.slice(0, 2).join(', ')} + ${matched.length - 2} more`;
}

export function resolveDiscountedPrice(
  regularPrice: number,
  product: Pick<Product, 'id' | 'category' | 'fulfillment'>,
  discounts: DiscountRule[]
): ResolvedPrice {
  let bestPrice = regularPrice;
  let bestRule: DiscountRule | null = null;

  for (const rule of discounts) {
    if (!doesDiscountMatchProduct(rule, product)) continue;
    const candidate = computeRulePrice(regularPrice, rule);
    if (candidate !== null && candidate < bestPrice) {
      bestPrice = candidate;
      bestRule = rule;
    }
  }

  const savings = Math.max(0, regularPrice - bestPrice);
  const percentOff =
    regularPrice > 0 && savings > 0
      ? Math.round((savings / regularPrice) * 100)
      : 0;

  return {
    regularPrice,
    finalPrice: bestPrice,
    savings,
    percentOff,
    badgeLabel: bestRule
      ? bestRule.discountType === 'percentage'
        ? `${Math.round(bestRule.value)}% OFF`
        : `${percentOff}% OFF`
      : '',
    appliedRule: bestRule,
  };
}

export function resolveCartItemUnitPrice(
  regularUnitPrice: number,
  product: Product | undefined,
  discounts: DiscountRule[]
): ResolvedPrice {
  if (!product) {
    return {
      regularPrice: regularUnitPrice,
      finalPrice: regularUnitPrice,
      savings: 0,
      percentOff: 0,
      badgeLabel: '',
      appliedRule: null,
    };
  }
  return resolveDiscountedPrice(regularUnitPrice, product, discounts);
}

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  enuguFee: 2000,
  nigeriaFee: 5000,
  outsideAfricaFee: 25000,
  includedWeightKg: 2,
  enuguPerKgFee: 500,
  nigeriaPerKgFee: 1000,
  outsideAfricaPerKgFee: 5000,
  maxWeightKg: 20,
  usdRate: 1550,
  gbpRate: 1980,
  eurRate: 1680,
  note: '',
};

export interface DeliveryZoneOption {
  id: DeliveryZone;
  label: string;
  shortLabel: string;
  description: string;
}

export const DELIVERY_ZONE_OPTIONS: DeliveryZoneOption[] = [
  {
    id: 'enugu',
    label: 'Within Enugu State',
    shortLabel: 'Enugu State',
    description: 'Local rider / dispatch within Enugu State',
  },
  {
    id: 'nigeria',
    label: 'Within Nigeria (Other States)',
    shortLabel: 'Within Nigeria',
    description: 'Interstate courier delivery across Nigeria',
  },
  {
    id: 'outside_africa',
    label: 'Outside Africa (International)',
    shortLabel: 'Outside Africa',
    description: 'International courier shipping outside Africa',
  },
];

export function getDeliveryFeeForZone(
  zone: DeliveryZone,
  settings: DeliverySettings = DEFAULT_DELIVERY_SETTINGS
): number {
  switch (zone) {
    case 'enugu':
      return Math.max(0, Math.round(Number(settings.enuguFee) || 0));
    case 'nigeria':
      return Math.max(0, Math.round(Number(settings.nigeriaFee) || 0));
    case 'outside_africa':
      return Math.max(0, Math.round(Number(settings.outsideAfricaFee) || 0));
    default:
      return 0;
  }
}

export function getPerKgFeeForZone(
  zone: DeliveryZone,
  settings: DeliverySettings = DEFAULT_DELIVERY_SETTINGS
): number {
  switch (zone) {
    case 'enugu':
      return Math.max(
        0,
        Math.round(Number(settings.enuguPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.enuguPerKgFee) || 0)
      );
    case 'nigeria':
      return Math.max(
        0,
        Math.round(
          Number(settings.nigeriaPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.nigeriaPerKgFee) || 0
        )
      );
    case 'outside_africa':
      return Math.max(
        0,
        Math.round(
          Number(
            settings.outsideAfricaPerKgFee ?? DEFAULT_DELIVERY_SETTINGS.outsideAfricaPerKgFee
          ) || 0
        )
      );
    default:
      return 0;
  }
}

export interface ShippingQuote {
  baseFee: number;
  includedWeightKg: number;
  totalWeightKg: number;
  extraWeightKg: number;
  perKgFee: number;
  extraFee: number;
  totalFee: number;
  maxWeightKg: number;
  exceedsMaxWeight: boolean;
}

export function computeShippingQuote(
  zone: DeliveryZone,
  rawTotalWeightKg: number,
  settings: DeliverySettings = DEFAULT_DELIVERY_SETTINGS
): ShippingQuote {
  const baseFee = getDeliveryFeeForZone(zone, settings);
  const perKgFee = getPerKgFeeForZone(zone, settings);
  const includedWeightKg = Math.max(
    0,
    Number(settings.includedWeightKg ?? DEFAULT_DELIVERY_SETTINGS.includedWeightKg ?? 2) || 0
  );
  const maxWeightKg = Math.max(
    0,
    Number(settings.maxWeightKg ?? DEFAULT_DELIVERY_SETTINGS.maxWeightKg ?? 0) || 0
  );
  const totalWeightKg = Math.max(0, Math.round(rawTotalWeightKg * 100) / 100);
  const extraWeightKg =
    totalWeightKg > includedWeightKg ? Math.ceil(totalWeightKg - includedWeightKg) : 0;
  const extraFee = extraWeightKg * perKgFee;
  const totalFee = baseFee + extraFee;
  const exceedsMaxWeight = maxWeightKg > 0 && totalWeightKg > maxWeightKg;
  return {
    baseFee,
    includedWeightKg,
    totalWeightKg,
    extraWeightKg,
    perKgFee,
    extraFee,
    totalFee,
    maxWeightKg,
    exceedsMaxWeight,
  };
}

export function getDeliveryZoneLabel(zone: DeliveryZone): string {
  return (
    DELIVERY_ZONE_OPTIONS.find((opt) => opt.id === zone)?.label ??
    'Within Nigeria (Other States)'
  );
}

export function getDeliveryZoneShortLabel(zone: DeliveryZone): string {
  return (
    DELIVERY_ZONE_OPTIONS.find((opt) => opt.id === zone)?.shortLabel ??
    'Within Nigeria'
  );
}

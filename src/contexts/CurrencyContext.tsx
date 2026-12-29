import { createContext, useContext, useMemo, useState } from 'react';
import { formatNaira } from '../data/catalog';
import { DEFAULT_DELIVERY_SETTINGS } from '../lib/pricing';
import type { DeliverySettings, DisplayCurrency } from '../types/store';

const CURRENCY_STORAGE_KEY = 'vanfirez_display_currency_v1';

const CURRENCY_META: Record<DisplayCurrency, { symbol: string; label: string }> = {
  NGN: { symbol: '₦', label: 'NGN (₦)' },
  USD: { symbol: '$', label: 'USD ($)' },
  GBP: { symbol: '£', label: 'GBP (£)' },
  EUR: { symbol: '€', label: 'EUR (€)' },
};

interface CurrencyContextValue {
  currency: DisplayCurrency;
  setCurrency: (next: DisplayCurrency) => void;
  formatPrice: (ngnAmount: number) => string;
  formatEstimate: (ngnAmount: number) => string | null;
  isConverted: boolean;
  rateForCurrent: number;
  currencyOptions: { id: DisplayCurrency; label: string }[];
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'NGN',
  setCurrency: () => undefined,
  formatPrice: (amount) => formatNaira(amount),
  formatEstimate: () => null,
  isConverted: false,
  rateForCurrent: 1,
  currencyOptions: Object.entries(CURRENCY_META).map(([id, meta]) => ({
    id: id as DisplayCurrency,
    label: meta.label,
  })),
});

export function CurrencyProvider({
  deliverySettings = DEFAULT_DELIVERY_SETTINGS,
  children,
}: {
  deliverySettings?: DeliverySettings;
  children: React.ReactNode;
}) {
  const [currency, setCurrencyState] = useState<DisplayCurrency>(() => {
    try {
      const saved = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved === 'NGN' || saved === 'USD' || saved === 'GBP' || saved === 'EUR') {
        return saved;
      }
    } catch {
      // Ignore storage restrictions
    }
    return 'NGN';
  });

  const setCurrency = (next: DisplayCurrency) => {
    setCurrencyState(next);
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions
    }
  };

  const value = useMemo<CurrencyContextValue>(() => {
    const usdRate = Math.max(
      1,
      Number(deliverySettings.usdRate ?? DEFAULT_DELIVERY_SETTINGS.usdRate ?? 1550) || 1550
    );
    const gbpRate = Math.max(
      1,
      Number(deliverySettings.gbpRate ?? DEFAULT_DELIVERY_SETTINGS.gbpRate ?? 1980) || 1980
    );
    const eurRate = Math.max(
      1,
      Number(deliverySettings.eurRate ?? DEFAULT_DELIVERY_SETTINGS.eurRate ?? 1680) || 1680
    );

    const rateForCurrent =
      currency === 'USD'
        ? usdRate
        : currency === 'GBP'
          ? gbpRate
          : currency === 'EUR'
            ? eurRate
            : 1;

    const formatForeign = (ngnAmount: number): string => {
      const converted = ngnAmount / rateForCurrent;
      const meta = CURRENCY_META[currency];
      return `≈ ${meta.symbol}${converted.toLocaleString('en-US', {
        minimumFractionDigits: converted < 100 ? 2 : 0,
        maximumFractionDigits: converted < 100 ? 2 : 2,
      })}`;
    };

    const formatPrice = (ngnAmount: number): string => {
      if (currency === 'NGN') return formatNaira(ngnAmount);
      return formatForeign(ngnAmount);
    };

    const formatEstimate = (ngnAmount: number): string | null => {
      if (currency === 'NGN' || ngnAmount <= 0) return null;
      return formatForeign(ngnAmount);
    };

    return {
      currency,
      setCurrency,
      formatPrice,
      formatEstimate,
      isConverted: currency !== 'NGN',
      rateForCurrent,
      currencyOptions: Object.entries(CURRENCY_META).map(([id, meta]) => ({
        id: id as DisplayCurrency,
        label: meta.label,
      })),
    };
  }, [currency, deliverySettings.usdRate, deliverySettings.gbpRate, deliverySettings.eurRate]);

  return (
    <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
  );
}

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}

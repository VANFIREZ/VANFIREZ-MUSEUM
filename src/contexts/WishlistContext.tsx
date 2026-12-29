import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const WISHLIST_STORAGE_KEY = 'vanfirez_museum_wishlist_v1';

interface WishlistContextValue {
  savedIds: string[];
  savedCount: number;
  isSaved: (productId: string) => boolean;
  toggleSaved: (productId: string) => void;
  addSaved: (productId: string) => void;
  removeSaved: (productId: string) => void;
  clearSaved: () => void;
}

const WishlistContext = createContext<WishlistContextValue>({
  savedIds: [],
  savedCount: 0,
  isSaved: () => false,
  toggleSaved: () => undefined,
  addSaved: () => undefined,
  removeSaved: () => undefined,
  clearSaved: () => undefined,
});

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return Array.from(
        new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0))
      ).slice(0, 100);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [savedIds]);

  const isSaved = useCallback(
    (productId: string) => savedIds.includes(productId),
    [savedIds]
  );

  const addSaved = useCallback((productId: string) => {
    if (!productId) return;
    setSavedIds((prev) =>
      prev.includes(productId) ? prev : [productId, ...prev].slice(0, 100)
    );
  }, []);

  const removeSaved = useCallback((productId: string) => {
    setSavedIds((prev) => prev.filter((id) => id !== productId));
  }, []);

  const toggleSaved = useCallback((productId: string) => {
    if (!productId) return;
    setSavedIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [productId, ...prev].slice(0, 100)
    );
  }, []);

  const clearSaved = useCallback(() => {
    setSavedIds([]);
  }, []);

  const value = useMemo<WishlistContextValue>(
    () => ({
      savedIds,
      savedCount: savedIds.length,
      isSaved,
      toggleSaved,
      addSaved,
      removeSaved,
      clearSaved,
    }),
    [savedIds, isSaved, toggleSaved, addSaved, removeSaved, clearSaved]
  );

  return (
    <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  return useContext(WishlistContext);
}

import type { Product } from '../types/store';

/**
 * Picks complementary products for "You May Also Like" and checkout/bag
 * bundle nudges. Prioritizes pairing digital guides with physical items or
 * related items in the same category, excluding sold-out items and anything
 * already in `excludeIds`.
 */
export function getRelatedProducts(
  anchorProducts: Product[],
  allProducts: Product[],
  excludeIds: string[],
  limit = 3
): Product[] {
  if (allProducts.length === 0 || limit <= 0) return [];
  const excluded = new Set(excludeIds);
  const anchorCategories = new Set(anchorProducts.map((p) => p.category));
  const anchorFulfillments = new Set(anchorProducts.map((p) => p.fulfillment));
  const hasOnlyDigital =
    anchorFulfillments.size === 1 && anchorFulfillments.has('digital');
  const hasOnlyPhysical =
    anchorFulfillments.size === 1 && anchorFulfillments.has('physical');

  const candidates = allProducts.filter((p) => {
    if (excluded.has(p.id)) return false;
    if (p.published === false) return false;
    if (typeof p.stockQty === 'number' && p.stockQty === 0) return false;
    return true;
  });

  if (candidates.length === 0) return [];

  const scored = candidates.map((candidate) => {
    let score = 0;
    if (anchorCategories.has(candidate.category)) score += 3;
    // Encourage cross-sell bundles (book/guide + physical item or vice versa)
    if (hasOnlyDigital && candidate.fulfillment === 'physical') score += 4;
    if (hasOnlyPhysical && candidate.fulfillment === 'digital') score += 4;
    // Prefer Education + Digital Products pairings
    if (
      (anchorCategories.has('Education') && candidate.category === 'Digital Products') ||
      (anchorCategories.has('Digital Products') && candidate.category === 'Education')
    ) {
      score += 2;
    }
    if (candidate.image) score += 1;
    // Deterministic slight preference for earlier sortOrder
    score += Math.max(0, 100 - (candidate.sortOrder ?? 100)) * 0.005;
    return { candidate, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.candidate);
}

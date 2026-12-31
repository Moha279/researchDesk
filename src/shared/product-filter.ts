// Filters for one store's product list on the shop page (filters spec §2).
import type { ProductOffer, ShopProduct } from './shop.ts';

export interface ProductFilter {
  q?: string;
  priceFrom?: number;
  priceTo?: number;
  inStock?: boolean;
  onSale?: boolean;
  type?: string;
  vendor?: string;
  launched?: 30 | 90;
  bundle?: boolean;
  subscription?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Offers are read for a sample of products, so the bundle/subscription filters leave the rest out and say so. */
export function filterProducts(
  products: ShopProduct[],
  offers: ProductOffer[] | null,
  f: ProductFilter,
  now: Date,
): { products: ShopProduct[]; leftOut: { reason: string; count: number }[] } {
  const q = f.q?.trim().toLowerCase();
  const byId = new Map((offers ?? []).map((o) => [o.productId, o]));
  const needsOffers = f.bundle || f.subscription;
  let unread = 0;
  const kept = products.filter((p) => {
    if (q && !`${p.title} ${p.productType} ${p.vendor}`.toLowerCase().includes(q)) return false;
    if (f.priceFrom !== undefined && (p.price === null || p.price < f.priceFrom)) return false;
    if (f.priceTo !== undefined && (p.price === null || p.price > f.priceTo)) return false;
    if (f.inStock && !p.available) return false;
    if (f.onSale && !(p.price !== null && p.compareAtPrice !== null && p.compareAtPrice > p.price)) return false;
    if (f.type && p.productType !== f.type) return false;
    if (f.vendor && p.vendor !== f.vendor) return false;
    if (f.launched && !(p.createdAt && now.getTime() - Date.parse(p.createdAt) <= f.launched * DAY_MS)) return false;
    if (needsOffers) {
      const o = byId.get(p.id);
      if (!o) {
        unread++;
        return false;
      }
      if (f.bundle && o.tiers.length < 2) return false;
      if (f.subscription && o.subscriptions.length === 0) return false;
    }
    return true;
  });
  return { products: kept, leftOut: unread ? [{ reason: 'offers not read for them', count: unread }] : [] };
}

const distinct = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export const productTypes = (products: ShopProduct[]) => distinct(products.map((p) => p.productType));
export const vendors = (products: ShopProduct[]) => distinct(products.map((p) => p.vendor));

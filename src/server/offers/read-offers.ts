// Reads offers for a store's newest products, politely (spec §4).
import { buildOffer, extractTextOffers, parseProductJs } from './parse-offers.ts';
import type { Fetcher } from '../shopspy/lookup.ts';
import type { ProductOffer, ShopProduct } from '../../shared/shop.ts';

export interface OfferReadResult {
  offers: ProductOffer[];
  unavailableReason: string | null;
}

export const OFFER_PRODUCT_LIMIT = 30;

export async function readOffers(
  origin: string,
  products: ShopProduct[],
  /** `first`: a product id read before the newest ones (the hero), within the same limit. */
  opts: { fetcher: Fetcher; allowed: (path: string) => boolean; pauseMs?: number; limit?: number; first?: string },
): Promise<OfferReadResult> {
  if (!opts.allowed('/products/')) {
    return {
      offers: [],
      unavailableReason: "The store's robots.txt asks tools not to read its product pages, so offers are not available.",
    };
  }
  const pause = opts.pauseMs ?? 1500;
  const hero = products.filter((p) => p.id === opts.first);
  const newest = [
    ...hero,
    ...[...products].filter((p) => p.id !== opts.first).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
  ].slice(0, opts.limit ?? OFFER_PRODUCT_LIMIT);

  const offers: ProductOffer[] = [];
  for (const [i, product] of newest.entries()) {
    if (i > 0) await sleep(pause);
    const path = `/products/${product.handle}`;
    if (!opts.allowed(path)) continue;
    const js = await get(opts.fetcher, `${origin}${path}.js`);
    const data = js ? parseProductJs(js) : null;
    if (!data) continue; // not readable: skip this product
    await sleep(pause);
    const html = (await get(opts.fetcher, `${origin}${path}`)) ?? '';
    offers.push(buildOffer(product, data, extractTextOffers(html)));
  }
  return {
    offers,
    unavailableReason: offers.length === 0 && newest.length > 0 ? "This store's product pages could not be read." : null,
  };
}

async function get(fetcher: Fetcher, url: string): Promise<string | null> {
  try {
    const res = await fetcher(url);
    return res.status === 200 ? res.body : null;
  } catch {
    return null;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Fetches a store's public pages politely and turns them into a FetchedShop.
import { isBestSellerCollection, parseCollections, parseHomepage, parseProductsPage, parseShopMeta } from './parse.ts';
import type { FetchedShop } from './shops-repo.ts';
import { detectPlatforms } from '../review-platforms.ts';
import type { RankPoint, ShopProduct } from '../../shared/shop.ts';
import {
  assertPublicHost,
  fetchPublicResponse,
  httpFetcher,
  isPrivateIp,
  isPublicWebPage,
  LookupError,
  readBoundedBody,
  readRobots,
  ResponseTooLargeError,
  sleep,
  USER_AGENT,
  type Fetcher,
  type FetchResponse,
} from '../http-fetch.ts';

export {
  assertPublicHost,
  fetchPublicResponse,
  httpFetcher,
  isPrivateIp,
  isPublicWebPage,
  LookupError,
  readBoundedBody,
  readRobots,
  ResponseTooLargeError,
  sleep,
  USER_AGENT,
  type Fetcher,
  type FetchResponse,
};

const PRODUCTS_PER_PAGE = 250;
const MAX_PRODUCT_PAGES = 4;
const MAX_BEST_SELLER_LISTS = 1; // the largest list only: two extra reads per check // up to 1,000 products: enough for DTC brands, light on the store
const PAUSE_BETWEEN_PAGES_MS = 400;

export interface LookupOptions {
  fetcher?: Fetcher;
  pauseMs?: number;
}

export async function lookupShop(domain: string, options: LookupOptions = {}): Promise<FetchedShop> {
  const fetcher = options.fetcher ?? httpFetcher;
  const pause = options.pauseMs ?? PAUSE_BETWEEN_PAGES_MS;
  const notes: string[] = [];

  // 1. Homepage (follow redirects: brand.com may live at www.brand.com or brand.co.uk).
  let home: FetchResponse;
  try {
    home = await fetcher(`https://${domain}/`);
  } catch (error) {
    throw new LookupError(`Could not reach ${domain}. Check the spelling, or the site may be down.`, { cause: error });
  }
  if (home.status >= 400) {
    throw new LookupError(`${domain} answered with an error (HTTP ${home.status}). It may block automated visits.`);
  }
  const finalUrl = new URL(home.finalUrl);
  if (!isPublicWebPage(finalUrl)) {
    throw new LookupError(`${domain} redirected to a non-public address.`);
  }
  const origin = finalUrl.origin;
  const info = parseHomepage(home.body);
  const reviewPlatforms = detectPlatforms(home.body);

  // 2. robots.txt decides what else we may read.
  const robots = await readRobots(fetcher, origin);
  const allowed = robots.allowed;

  // 3. Store facts. The homepage shows prices in the visitor's local currency, but product prices
  //    are in the store's base currency, which /meta.json gives along with its home country.
  let country: string | null = null;
  if (info.isShopify && allowed('/meta.json')) {
    try {
      const res = await fetcher(`${origin}/meta.json`);
      const meta = parseShopMeta(res.status === 200 ? res.body : '');
      if (meta.currency) info.currency = meta.currency;
      country = meta.country;
    } catch {
      // Keep the homepage's currency.
    }
  }

  // 4. Product feed (Shopify stores publish /products.json).
  let products: ShopProduct[] | null = null;
  let truncated = false;
  if (!info.isShopify) {
    notes.push('This store does not run on Shopify, so its product list is not available.');
  } else if (robots.unreachable) {
    notes.push("The store's robots.txt could not be read right now, so its product list was skipped this time.");
  } else if (!allowed('/products.json')) {
    notes.push("The store's robots.txt asks tools not to read its product list, so it was skipped.");
  } else {
    products = [];
    for (let page = 1; page <= MAX_PRODUCT_PAGES; page++) {
      if (page > 1) await sleep(pause);
      let res: FetchResponse;
      try {
        res = await fetcher(`${origin}/products.json?limit=${PRODUCTS_PER_PAGE}&page=${page}`);
      } catch {
        res = { status: 0, contentType: '', body: '', finalUrl: '' };
      }
      const batch = res.status === 200 ? parseProductsPage(res.body, `${origin}/`) : null;
      if (batch === null) {
        if (page === 1) {
          products = null;
          notes.push('This store hides its product list (custom storefront), so products are not available.');
        } else {
          truncated = true;
          notes.push('Only part of the product list could be read.');
        }
        break;
      }
      products.push(...batch);
      if (batch.length < PRODUCTS_PER_PAGE) break;
      if (page === MAX_PRODUCT_PAGES) {
        truncated = true;
        notes.push(`This store has more than ${MAX_PRODUCT_PAGES * PRODUCTS_PER_PAGE} products; the first ones were read.`);
      }
    }
  }

  // 5. The store's own best-seller lists (largest 3), only where robots.txt allows. The "best-selling"
  //    sort order itself is off limits: Shopify's robots.txt disallows /collections/*sort_by*.
  // null = couldn't read (the shop page then shows no list); [] = read, and none found or allowed.
  let bestSellers: FetchedShop['bestSellers'] = null;
  if (info.isShopify && !robots.unreachable && !allowed('/collections.json')) bestSellers = [];
  else if (info.isShopify && !robots.unreachable) {
    await sleep(pause);
    try {
      const res = await fetcher(`${origin}/collections.json?limit=250`);
      if (res.status === 200) {
        bestSellers = [];
        const lists = parseCollections(res.body)
          .filter(isBestSellerCollection)
          .sort((a, b) => b.productsCount - a.productsCount)
          .slice(0, MAX_BEST_SELLER_LISTS);
        for (const c of lists) {
          const path = `/collections/${encodeURIComponent(c.handle)}/products.json`;
          if (!allowed(`/collections/${encodeURIComponent(c.handle)}`) || !allowed(path)) continue;
          await sleep(pause);
          const list = await fetcher(`${origin}${path}?limit=250`).catch(() => null);
          const items = list && list.status === 200 ? parseProductsPage(list.body, `${origin}/`) : null;
          if (!items) throw new Error('best-seller list unreadable'); // not "no list": try again next check
          bestSellers.push({ handle: c.handle, title: c.title, productIds: items.map((p) => p.id) });
        }
      }
    } catch {
      bestSellers = null;
    }
  }

  // 6. Traffic rank (Tranco, free). Missing for sites outside the top million.
  const ranks = await trancoRanks(domain, fetcher);
  if (ranks.length === 0) notes.push('No traffic rank: the site is outside the Tranco top 1 million, or the rank could not be read.');

  return {
    domain,
    url: `${origin}/`,
    home: info,
    country,
    products: products ? dedupe(products) : null,
    productsTruncated: truncated,
    ranks,
    notes,
    bestSellers,
    reviewPlatforms,
  };
}

export async function trancoRanks(domain: string, fetcher: Fetcher): Promise<RankPoint[]> {
  try {
    const res = await fetcher(`https://tranco-list.eu/api/ranks/domain/${encodeURIComponent(domain)}`);
    if (res.status !== 200) return [];
    const data = JSON.parse(res.body) as { ranks?: { date?: string; rank?: number }[] };
    return (data.ranks ?? [])
      .filter((r) => typeof r.date === 'string' && typeof r.rank === 'number')
      .map((r) => ({ date: r.date!, rank: r.rank! }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}

function dedupe(products: ShopProduct[]): ShopProduct[] {
  const byId = new Map<string, ShopProduct>();
  for (const p of products) byId.set(p.id, p);
  return [...byId.values()];
}

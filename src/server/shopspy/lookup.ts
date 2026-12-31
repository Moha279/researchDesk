// Fetches a store's public pages politely and turns them into a FetchedShop.
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isBestSellerCollection, parseCollections, parseHomepage, parseProductsPage, parseShopMeta, robotsAllows } from './parse.ts';
import type { FetchedShop } from './shops-repo.ts';
import { detectPlatforms } from '../review-platforms.ts';
import type { RankPoint, ShopProduct } from '../../shared/shop.ts';

export interface FetchResponse {
  status: number;
  contentType: string;
  body: string;
  finalUrl: string;
}

/** Network access, injectable so tests never touch the internet. */
export type Fetcher = (url: string) => Promise<FetchResponse>;

export class LookupError extends Error {}

/** The server said the page is bigger than we read; callers that can do without it skip it. */
export class ResponseTooLargeError extends Error {
  constructor(bytes: number) {
    super(`Response too large (${bytes} bytes).`);
  }
}

export const USER_AGENT = 'Mozilla/5.0 (compatible; BrandPilot/0.2; e-commerce research tool)';
const PRODUCTS_PER_PAGE = 250;
const MAX_PRODUCT_PAGES = 4;
const MAX_BEST_SELLER_LISTS = 1; // the largest list only: two extra reads per check // up to 1,000 products: enough for DTC brands, light on the store
const PAUSE_BETWEEN_PAGES_MS = 400;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Expands any valid IPv6 literal (including `::` and trailing IPv4 quad) into 8 16-bit groups. */
function parseIpv6Groups(ip: string): number[] | null {
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (i === tokens.length - 1 && tok.includes('.')) {
        if (isIP(tok) !== 4) return null;
        const [a, b, c, d] = tok.split('.').map(Number) as [number, number, number, number];
        out.push((a << 8) | b, (c << 8) | d);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  };
  const left = parsePart(halves[0]!);
  const right = halves.length === 2 ? parsePart(halves[1]!) : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** True when an IPv4 or IPv6 address belongs to a private, loopback, link-local, or unspecified range. */
export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]!;
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v === 6) {
    const g = parseIpv6Groups(ip);
    if (!g) return true;
    const isAllZeroPrefix = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
    const embeddedV4 = `${g[6]! >> 8}.${g[6]! & 0xff}.${g[7]! >> 8}.${g[7]! & 0xff}`;
    if (isAllZeroPrefix && g[5] === 0) return true; // ::/96 (unspecified, ::1, IPv4-compatible)
    if (isAllZeroPrefix && g[5] === 0xffff) return isPrivateIp(embeddedV4); // ::ffff:0:0/96 IPv4-mapped
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
      return isPrivateIp(embeddedV4); // 64:ff9b::/96 NAT64
    }
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
    if ((g[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((g[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g[0]! & 0xffc0) === 0xfec0) return true; // fec0::/10 deprecated site-local
    if ((g[0]! & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

/** http(s) on a named public host: not localhost, not an IP address, not a name without a dot. */
export function isPublicWebPage(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const unwrapped = host.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol)) return false;
  if (!host.includes('.') || isIP(unwrapped) !== 0) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  return true;
}

export async function assertPublicHost(url: URL): Promise<void> {
  if (!isPublicWebPage(url)) throw new LookupError(`Refused non-public URL (${url.hostname}).`);
  const resolved = await dnsLookup(url.hostname, { all: true });
  if (resolved.length === 0 || resolved.some((r) => isPrivateIp(r.address))) {
    throw new LookupError(`Refused private network address for ${url.hostname}.`);
  }
}

/** Fetches a public URL while manually validating redirect hops against private IPs. */
export async function fetchPublicResponse(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 20_000,
): Promise<{ res: Response; finalUrl: string }> {
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // shortcut: DNS is checked before fetch (0-TTL DNS rebinding window), upgrade to an IP-pinning socket dispatcher before deploying multi-tenant SaaS.
    await assertPublicHost(current);
    const res = await fetch(current.href, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const location = res.headers.get('location');
    if (REDIRECT_STATUSES.has(res.status) && location) {
      await res.body?.cancel();
      if (hop === MAX_REDIRECTS) {
        throw new LookupError(`Too many redirects while fetching ${current.hostname}.`);
      }
      try {
        current = new URL(location, current);
      } catch {
        throw new LookupError(`Invalid redirect URL from ${current.hostname}.`);
      }
      continue;
    }
    return { res, finalUrl: current.href };
  }
  throw new LookupError(`Too many redirects while fetching ${url}.`);
}

/** Streams a Response body up to `maxBytes`, aborting early if a chunked stream exceeds the cap. */
export async function readBoundedBody(res: Response, maxBytes: number = MAX_BODY_BYTES): Promise<string> {
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > maxBytes) {
    await res.body?.cancel();
    throw new ResponseTooLargeError(length);
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ResponseTooLargeError(total);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8').decode(combined);
}

export const httpFetcher: Fetcher = async (url) => {
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // shortcut: DNS is checked before fetch (0-TTL DNS rebinding window), upgrade to an IP-pinning socket dispatcher before deploying multi-tenant SaaS.
    await assertPublicHost(current);
    const res = await fetch(current.href, {
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    const location = res.headers.get('location');
    if (REDIRECT_STATUSES.has(res.status) && location) {
      await res.body?.cancel();
      if (hop === MAX_REDIRECTS) {
        throw new LookupError(`Too many redirects while fetching ${current.hostname}.`);
      }
      try {
        current = new URL(location, current);
      } catch {
        throw new LookupError(`Invalid redirect URL from ${current.hostname}.`);
      }
      continue;
    }
    const body = await readBoundedBody(res, MAX_BODY_BYTES);
    return {
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      body,
      finalUrl: current.href,
    };
  }
  throw new LookupError(`Too many redirects while fetching ${url}.`);
};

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

/**
 * A store's robots.txt rules. A missing file (4xx) allows everything; a server error (5xx) or no
 * answer means "read nothing else" until the next check, as the robots.txt standard (RFC 9309) asks.
 */
export async function readRobots(
  fetcher: Fetcher,
  origin: string,
): Promise<{ allowed: (path: string) => boolean; unreachable: boolean }> {
  const nothing = { allowed: () => false, unreachable: true };
  let res: FetchResponse;
  try {
    res = await fetcher(`${origin}/robots.txt`);
  } catch {
    return nothing;
  }
  if (res.status >= 500 || res.status === 0) return nothing;
  return { allowed: robotsAllows(res.status < 400 ? res.body : null), unreachable: false };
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

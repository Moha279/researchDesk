// Pure parsing of public storefront data. No network here, so it is easy to test.
import type {
  MonthCount,
  ShopProduct,
  ShopStats,
  Socials,
  TechCategory,
  TechHit,
} from '../../shared/shop.ts';

// ---------- input ----------

export { adLibraryLinks, domainFromQuery } from '../../shared/query.ts';

// ---------- homepage ----------

export interface HomepageInfo {
  name: string | null;
  description: string | null;
  imageUrl: string | null;
  isShopify: boolean;
  myshopifyDomain: string | null;
  theme: string | null;
  currency: string | null;
  socials: Socials;
  tech: TechHit[];
}

// Each signature is a substring searched in the page source (lower-cased).
const TECH_SIGNATURES: { name: string; category: TechCategory; match: string[] }[] = [
  { name: 'Judge.me', category: 'Reviews', match: ['judge.me'] },
  { name: 'Okendo', category: 'Reviews', match: ['okendo.io'] },
  { name: 'Loox', category: 'Reviews', match: ['loox.io'] },
  { name: 'Yotpo', category: 'Reviews', match: ['yotpo.com'] },
  { name: 'Stamped', category: 'Reviews', match: ['stamped.io'] },
  { name: 'Reviews.io', category: 'Reviews', match: ['reviews.io'] },
  { name: 'Junip', category: 'Reviews', match: ['juniphq.com'] },
  { name: 'Klaviyo', category: 'Email & SMS', match: ['klaviyo.com'] },
  { name: 'Attentive', category: 'Email & SMS', match: ['attn.tv', 'attentivemobile'] },
  { name: 'Postscript', category: 'Email & SMS', match: ['postscript.io'] },
  { name: 'Omnisend', category: 'Email & SMS', match: ['omnisend'] },
  { name: 'Recharge', category: 'Subscriptions', match: ['rechargecdn', 'rechargeapps', 'rechargepayments'] },
  { name: 'Skio', category: 'Subscriptions', match: ['skio.com'] },
  { name: 'Loop Subscriptions', category: 'Subscriptions', match: ['loopsubscriptions'] },
  { name: 'Appstle', category: 'Subscriptions', match: ['appstle'] },
  { name: 'Smartrr', category: 'Subscriptions', match: ['smartrr'] },
  { name: 'Stay.ai', category: 'Subscriptions', match: ['stay.ai', 'retextion'] },
  { name: 'Kaching Bundles', category: 'Bundles & upsells', match: ['kaching'] },
  { name: 'Rebuy', category: 'Bundles & upsells', match: ['rebuyengine'] },
  { name: 'AfterSell', category: 'Bundles & upsells', match: ['aftersell'] },
  { name: 'Zipify', category: 'Bundles & upsells', match: ['zipify'] },
  { name: 'UpCart', category: 'Bundles & upsells', match: ['upcart'] },
  { name: 'Replo', category: 'Page builder', match: ['replocdn', 'replo.app'] },
  { name: 'GemPages', category: 'Page builder', match: ['gempages'] },
  { name: 'PageFly', category: 'Page builder', match: ['pagefly'] },
  { name: 'Shogun', category: 'Page builder', match: ['getshogun', 'shogun-'] },
  { name: 'GoAffPro', category: 'Affiliate', match: ['goaffpro'] },
  { name: 'UpPromote', category: 'Affiliate', match: ['uppromote'] },
  { name: 'Refersion', category: 'Affiliate', match: ['refersion'] },
  { name: 'Gorgias', category: 'Support', match: ['gorgias'] },
  { name: 'Tidio', category: 'Support', match: ['tidio'] },
  { name: 'Zendesk', category: 'Support', match: ['zdassets', 'zendesk'] },
  { name: 'Richpanel', category: 'Support', match: ['richpanel'] },
  { name: 'Triple Whale', category: 'Analytics & attribution', match: ['triplewhale', 'config-security.com'] },
  { name: 'Elevar', category: 'Analytics & attribution', match: ['getelevar'] },
  { name: 'Northbeam', category: 'Analytics & attribution', match: ['northbeam'] },
  { name: 'Hotjar', category: 'Analytics & attribution', match: ['hotjar'] },
  { name: 'Microsoft Clarity', category: 'Analytics & attribution', match: ['clarity.ms'] },
  { name: 'Intelligems', category: 'A/B testing', match: ['intelligems'] },
  { name: 'Privy', category: 'Pop-ups', match: ['privy.com'] },
  { name: 'Justuno', category: 'Pop-ups', match: ['justuno'] },
  { name: 'OptiMonk', category: 'Pop-ups', match: ['optimonk'] },
  { name: 'Shop Pay', category: 'Payments', match: ['shop.app'] },
  { name: 'Klarna', category: 'Payments', match: ['klarna'] },
  { name: 'Afterpay', category: 'Payments', match: ['afterpay'] },
  { name: 'PayPal', category: 'Payments', match: ['paypal.com'] },
  { name: 'Meta pixel', category: 'Ad pixel', match: ['connect.facebook.net', "fbq('init'", 'fbq("init"'] },
  { name: 'TikTok pixel', category: 'Ad pixel', match: ['analytics.tiktok.com', 'ttq.load'] },
  { name: 'Google Ads / Analytics', category: 'Ad pixel', match: ['googletagmanager.com', 'gtag('] },
  { name: 'Pinterest tag', category: 'Ad pixel', match: ['pintrk', 's.pinimg.com/ct'] },
  { name: 'Snapchat pixel', category: 'Ad pixel', match: ['sc-static.net/scevent'] },
  { name: 'Reddit pixel', category: 'Ad pixel', match: ['redditstatic.com/ads'] },
  { name: 'AppLovin', category: 'Ad pixel', match: ['applovin'] },
];

const SOCIAL_PATTERNS: { key: keyof Socials; re: RegExp; base: string }[] = [
  { key: 'facebook', re: /facebook\.com\/(?!sharer|share|tr\b|tr\?|plugins|dialog|ads)([A-Za-z0-9._-]{2,})/i, base: 'https://www.facebook.com/' },
  { key: 'instagram', re: /instagram\.com\/(?!p\/|explore|reel)([A-Za-z0-9._]{2,})/i, base: 'https://www.instagram.com/' },
  { key: 'tiktok', re: /tiktok\.com\/@([A-Za-z0-9._]{2,})/i, base: 'https://www.tiktok.com/@' },
  { key: 'youtube', re: /youtube\.com\/(@[A-Za-z0-9._-]{2,}|channel\/[A-Za-z0-9_-]{10,}|c\/[A-Za-z0-9._-]{2,})/i, base: 'https://www.youtube.com/' },
  { key: 'pinterest', re: /pinterest\.com\/(?!pin\/)([A-Za-z0-9._-]{2,})/i, base: 'https://www.pinterest.com/' },
];

export function parseHomepage(html: string): HomepageInfo {
  const lower = html.toLowerCase();
  const meta = (property: string) => {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
      'i',
    );
    const m = html.match(re);
    const value = m ? decodeEntities((m[1] ?? m[2] ?? '').trim()) : '';
    return value || null;
  };

  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const name = meta('og:site_name') ?? (title ? decodeEntities(title.split(/[|–—-]/)[0].trim()) || null : null);

  const myshopify = html.match(/Shopify\.shop\s*=\s*"([a-z0-9-]+\.myshopify\.com)"/i)?.[1] ?? null;
  const isShopify = Boolean(myshopify) || hasUrlHost(html, 'cdn.shopify.com') || lower.includes('shopify.theme');

  let theme: string | null = null;
  const themeJson = html.match(/Shopify\.theme\s*=\s*(\{[^;]*?\})\s*;/)?.[1];
  if (themeJson) {
    try {
      const parsed = JSON.parse(themeJson) as { name?: string; schema_name?: string };
      theme = parsed.schema_name ?? parsed.name ?? null;
    } catch {
      theme = null;
    }
  }

  const currency =
    html.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/)?.[1] ??
    html.match(/"currency(?:Code)?"\s*:\s*"([A-Z]{3})"/)?.[1] ??
    null;

  const socials: Socials = {};
  for (const { key, re, base } of SOCIAL_PATTERNS) {
    const m = html.match(re);
    if (m) socials[key] = base + m[1].replace(/[._-]+$/, '');
  }

  const tech: TechHit[] = TECH_SIGNATURES.filter((s) => s.match.some((needle) => lower.includes(needle))).map(
    ({ name, category }) => ({ name, category }),
  );

  return {
    name,
    description: meta('og:description') ?? meta('description'),
    imageUrl: absoluteHttp(meta('og:image')),
    isShopify,
    myshopifyDomain: myshopify,
    theme,
    currency,
    socials,
    tech,
  };
}

// ---------- meta.json ----------

/** Shopify's /meta.json: the store's base currency and home country. */
export function parseShopMeta(body: string): { currency: string | null; country: string | null } {
  try {
    const data = JSON.parse(body) as { currency?: unknown; country?: unknown };
    const currency = typeof data.currency === 'string' && /^[A-Z]{3}$/.test(data.currency) ? data.currency : null;
    const country = typeof data.country === 'string' && /^[A-Z]{2}$/.test(data.country) ? data.country : null;
    return { currency, country };
  } catch {
    return { currency: null, country: null };
  }
}

// ---------- products.json ----------

interface RawVariant {
  id?: number | string;
  title?: string;
  price?: string | number | null;
  compare_at_price?: string | number | null;
  available?: boolean;
}

interface RawProduct {
  id?: number | string;
  title?: string;
  handle?: string;
  vendor?: string;
  product_type?: string;
  created_at?: string;
  published_at?: string | null;
  images?: { src?: string }[];
  variants?: RawVariant[];
}

/** Returns null when the body is not a Shopify products feed. */
export function parseProductsPage(body: string, storeUrl: string): ShopProduct[] | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const list = (data as { products?: unknown })?.products;
  if (!Array.isArray(list)) return null;
  return (list as RawProduct[]).filter((p) => p && p.id !== undefined && p.title).map((p) => toProduct(p, storeUrl));
}

function toProduct(p: RawProduct, storeUrl: string): ShopProduct {
  const variants = (p.variants ?? []).map((v) => ({
    price: money(v.price),
    compareAt: money(v.compare_at_price),
    available: v.available !== false,
  }));
  const priced = variants.filter((v) => v.price !== null);
  const price = priced.length ? Math.min(...priced.map((v) => v.price!)) : null;
  const atPrice = priced.filter((v) => v.price === price && v.compareAt !== null && v.compareAt > v.price!);
  const compareAtPrice = atPrice.length ? Math.max(...atPrice.map((v) => v.compareAt!)) : null;
  const handle = p.handle ?? String(p.id);
  return {
    id: String(p.id),
    title: String(p.title).trim(),
    handle,
    url: new URL(`/products/${handle}`, storeUrl).toString(),
    imageUrl: absoluteHttp(p.images?.[0]?.src ?? null),
    productType: p.product_type ?? '',
    vendor: p.vendor ?? '',
    price,
    compareAtPrice,
    available: variants.length === 0 ? true : variants.some((v) => v.available),
    createdAt: isoOrNull(p.created_at),
    publishedAt: isoOrNull(p.published_at),
    variants: (p.variants ?? []).map((v, i) => ({
      id: String(v.id ?? i),
      title: String(v.title ?? '').trim(),
      price: money(v.price),
      available: v.available !== false,
    })),
  };
}

/** A store's public list of collections (/collections.json). Empty when the body isn't one. */
export function parseCollections(body: string): { handle: string; title: string; productsCount: number }[] {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return [];
  }
  const list = (data as { collections?: unknown })?.collections;
  if (!Array.isArray(list)) return [];
  return (list as { handle?: unknown; title?: unknown; products_count?: unknown }[])
    .filter((c) => typeof c?.handle === 'string')
    .map((c) => ({ handle: String(c.handle), title: String(c.title ?? c.handle), productsCount: Number(c.products_count) || 0 }));
}

/** The store's own best-seller list: "Best Sellers", "Our Bestsellers", "Top sellers", "Most popular" — never "Best for …". */
export function isBestSellerCollection(c: { handle: string; title: string }): boolean {
  const text = `${c.title} ${c.handle}`.toLowerCase();
  return /\b(?:best[\s-]?sell(?:ers?|ing)|top[\s-]?sell(?:ers?|ing)|most[\s-]?popular)\b/.test(text);
}

// ---------- derived numbers ----------

export function computeStats(products: ShopProduct[], now: Date): ShopStats {
  const day = 24 * 60 * 60 * 1000;
  const age = (p: ShopProduct) => (p.createdAt ? now.getTime() - Date.parse(p.createdAt) : Infinity);
  const prices = products.map((p) => p.price).filter((x): x is number => x !== null && x > 0).sort((a, b) => a - b);
  const priced = products.filter((p) => p.price !== null && p.price > 0);
  return {
    productCount: products.length,
    newLast30d: products.filter((p) => age(p) <= 30 * day).length,
    newLast90d: products.filter((p) => age(p) <= 90 * day).length,
    minPrice: prices.length ? prices[0] : null,
    maxPrice: prices.length ? prices[prices.length - 1] : null,
    medianPrice: prices.length ? Math.round(median(prices) * 100) / 100 : null,
    onSaleShare: priced.length ? priced.filter((p) => p.compareAtPrice !== null).length / priced.length : null,
    inStockShare: products.length ? products.filter((p) => p.available).length / products.length : null,
  };
}

/** Products created per month for the 12 months up to `now`, oldest first. */
export function launchesByMonth(products: ShopProduct[], now: Date): MonthCount[] {
  const months: MonthCount[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ month: d.toISOString().slice(0, 7), count: 0 });
  }
  const index = new Map(months.map((m, i) => [m.month, i]));
  for (const p of products) {
    const i = p.createdAt ? index.get(p.createdAt.slice(0, 7)) : undefined;
    if (i !== undefined) months[i].count++;
  }
  return months;
}

// ---------- robots.txt ----------

/** Rules for "BrandPilot" (RFC 9309 exact/prefix match) if present, else "User-agent: *". */
export function robotsAllows(robotsTxt: string | null): (path: string) => boolean {
  if (!robotsTxt) return () => true;
  const starRules: { allow: boolean; pattern: string }[] = [];
  const botRules: { allow: boolean; pattern: string }[] = [];
  let hasBotGroup = false;
  let inStarGroup = false;
  let inBotGroup = false;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [field, ...rest] = line.split(':');
    const key = field.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      const agent = value.toLowerCase();
      const isStar = agent === '*';
      const isBot = agent === 'brandpilot' || agent.startsWith('brandpilot/');
      if (isBot) hasBotGroup = true;
      // Consecutive User-agent lines share one group.
      inStarGroup = lastWasAgent ? inStarGroup || isStar : isStar;
      inBotGroup = lastWasAgent ? inBotGroup || isBot : isBot;
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key !== 'allow' && key !== 'disallow') continue;
    if (value) {
      if (inStarGroup) starRules.push({ allow: key === 'allow', pattern: value });
      if (inBotGroup) botRules.push({ allow: key === 'allow', pattern: value });
    }
  }
  const rules = hasBotGroup ? botRules : starRules;
  const matchRobotsPattern = (pattern: string, path: string): boolean => {
    const endAnchored = pattern.endsWith('$');
    const clean = endAnchored ? pattern.slice(0, -1) : pattern;
    const parts = clean.split('*');
    if (!path.startsWith(parts[0]!)) return false;
    let pos = parts[0]!.length;
    if (parts.length === 1) return endAnchored ? path.length === pos : true;
    for (let i = 1; i < parts.length - 1; i++) {
      const part = parts[i]!;
      if (!part) continue;
      const idx = path.indexOf(part, pos);
      if (idx === -1) return false;
      pos = idx + part.length;
    }
    const last = parts[parts.length - 1]!;
    if (endAnchored) return last === '' ? true : path.length - last.length >= pos && path.endsWith(last);
    return last === '' ? true : path.indexOf(last, pos) !== -1;
  };
  return (path: string) => {
    // Longest matching rule wins; Allow wins ties.
    let best: { allow: boolean; length: number } | null = null;
    for (const r of rules) {
      if (!matchRobotsPattern(r.pattern, path)) continue;
      if (!best || r.pattern.length > best.length || (r.pattern.length === best.length && r.allow)) {
        best = { allow: r.allow, length: r.pattern.length };
      }
    }
    return best ? best.allow : true;
  };
}

// ---------- helpers ----------

function money(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function absoluteHttp(url: string | null): string | null {
  if (!url) return null;
  const withScheme = url.startsWith('//') ? `https:${url}` : url;
  return /^https?:\/\//i.test(withScheme) ? withScheme : null;
}

function hasUrlHost(html: string, host: string): boolean {
  for (const m of html.matchAll(/(?:https?:)?\/\/([a-z0-9.-]+)/gi)) {
    if (m[1].toLowerCase() === host) return true;
  }
  return false;
}

const SHOP_ENTITIES: Record<string, string> = { amp: '&', quot: '"', '#39': "'", '#x27': "'", lt: '<', gt: '>' };

function decodeEntities(text: string): string {
  return text.replace(/&(amp|quot|#39|#x27|lt|gt);/g, (m, k: string) => SHOP_ENTITIES[k] ?? m);
}

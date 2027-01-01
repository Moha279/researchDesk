// Reading offers from a product's public data and page text (spec §4). No network here.
import { absoluteHttp } from '../shopspy/parse.ts';
import { stripHtmlBlocks, stripHtmlTags } from '../../shared/strip-html.ts';
import type { OfferTier, ProductOffer, ShopProduct } from '../../shared/shop.ts';

export interface ProductJs {
  id: string | null;
  variants: { title: string; price: number; available: boolean; requiresSellingPlan?: boolean; subPrice?: number | null }[];
  subscriptions: { label: string; percent: number }[];
  /** The product description (HTML). */
  description?: string;
  /** The product's own images, for spotting a label image. */
  media?: { src: string; alt: string | null }[];
  /** Sold only on a subscription plan. */
  requiresSellingPlan?: boolean;
}

interface RawProductJs {
  id?: number | string;
  variants?: {
    title?: string;
    price?: number;
    available?: boolean;
    requires_selling_plan?: boolean;
    selling_plan_allocations?: { price?: number }[];
  }[];
  description?: string;
  media?: { src?: string; alt?: string | null }[];
  images?: string[];
  requires_selling_plan?: boolean;
  selling_plan_groups?: {
    selling_plans?: { name?: string; price_adjustments?: { value_type?: string; value?: number }[] }[];
  }[];
}

/** Shopify's /products/<handle>.js. Prices there are in cents. Returns null when it isn't that data. */
export function parseProductJs(body: string): ProductJs | null {
  let data: RawProductJs;
  try {
    data = JSON.parse(body) as RawProductJs;
  } catch {
    return null;
  }
  if (!Array.isArray(data?.variants)) return null;
  const subscriptions: ProductJs['subscriptions'] = [];
  for (const group of data.selling_plan_groups ?? []) {
    for (const plan of group.selling_plans ?? []) {
      const adjustment = plan.price_adjustments?.[0];
      if (adjustment?.value_type !== 'percentage' || typeof adjustment.value !== 'number' || !plan.name) continue;
      // 90%+ off is a free sample or trial plan, not a subscribe & save discount.
      if (adjustment.value <= 0 || adjustment.value >= 90) continue;
      if (!subscriptions.some((s) => s.label === plan.name && s.percent === adjustment.value)) {
        subscriptions.push({ label: plan.name, percent: adjustment.value });
      }
    }
  }
  return {
    id: data.id !== undefined && data.id !== null ? String(data.id) : null,
    variants: data.variants
      .filter((v) => typeof v.price === 'number')
      .map((v) => {
        const sub = v.selling_plan_allocations?.find((a) => typeof a.price === 'number')?.price;
        return {
          title: String(v.title ?? ''),
          price: v.price! / 100,
          available: v.available !== false,
          requiresSellingPlan: v.requires_selling_plan === true,
          subPrice: typeof sub === 'number' ? sub / 100 : null,
        };
      }),
    subscriptions,
    description: typeof data.description === 'string' ? data.description : undefined,
    media: Array.isArray(data.media)
      ? data.media
          .filter((m) => typeof m?.src === 'string')
          .map((m) => ({ src: absoluteHttp(m.src!), alt: typeof m.alt === 'string' ? m.alt : null }))
          .filter((m): m is { src: string; alt: string | null } => m.src !== null)
      : Array.isArray(data.images)
        ? data.images
            .filter((s): s is string => typeof s === 'string')
            .map((src) => absoluteHttp(src))
            .filter((src): src is string => src !== null)
            .map((src) => ({ src, alt: null }))
        : undefined,
    requiresSellingPlan: data.requires_selling_plan === true,
  };
}

/**
 * Units in a variant: "Buy 2 Get 1 Free" → 3, "3-Pack" → 3, "Low Sugar / 84 Packs" → 84, "3 Month Supply" → 3.
 * Kept as it was (not the price map's packCount) so stored offers don't all look "changed".
 */
export function bundleQuantity(title: string): number | null {
  const buyGet = title.match(/buy\s*(\d+)(?:\s*get\s*(\d+)(?:\s*free)?)?/i);
  if (buyGet) {
    const qty = Number(buyGet[1]) + Number(buyGet[2] ?? 0);
    return Number.isFinite(qty) && qty > 0 ? qty : null;
  }
  const pack = title.match(/(\d+)\s*[- ]?\s*(packs?|bottles?|bags?|jars?|boxes|box|tubs?|pouches|pouch|bundles?|months?)\b/i);
  if (!pack) return null;
  const qty = Number(pack[1]);
  return Number.isFinite(qty) && qty > 0 ? qty : null;
}

export type TextOffers = Pick<ProductOffer, 'guarantee' | 'freeGift' | 'freeShipping' | 'trial' | 'pack'>;

/** Best-guess offers from the page text. Each value keeps a short quote so the user can judge it. */
export function extractTextOffers(html: string): TextOffers {
  const text = stripHtmlTags(stripHtmlBlocks(html, ['script', 'style']))
    .replace(/&(nbsp|#160|amp);/g, (_, e: string) => (e === 'amp' ? '&' : ' '))
    .replace(/\s+/g, ' ');

  const guarantee = text.match(/(\d{2,3})[- ]day[^.<]{0,30}?(?:guarantee|money[- ]back|refund)/i);
  const pack = text.match(/(\d{2,4})\s*(capsules|gummies|soft ?chews|chews|tablets|servings|scoops|sticks|packs|tabs)\b/i);
  const find = (re: RegExp) => {
    const m = text.match(re);
    return m ? quoteAround(text, m.index!, m[0].length) : null;
  };
  return {
    guarantee: guarantee ? { days: Number(guarantee[1]), quote: quoteAround(text, guarantee.index!, guarantee[0].length) } : null,
    freeGift: find(/free gifts?\b/i),
    freeShipping: find(/free (?:shipping|delivery)\b/i),
    trial: find(/\b(?:trial|sample) (?:pack|offer|size|kit)\b|risk[- ]free trial/i),
    pack: pack ? { count: Number(pack[1]), unit: pack[2].toLowerCase().replace(/\s+/g, ''), quote: quoteAround(text, pack.index!, pack[0].length) } : null,
  };
}

export function buildOffer(product: ShopProduct, js: ProductJs | null, text: TextOffers): ProductOffer {
  const tiers: OfferTier[] = (js?.variants ?? []).flatMap((v) => {
    const quantity = bundleQuantity(v.title);
    if (quantity === null) return [];
    return [{ label: v.title, price: v.price, quantity, unitPrice: round2(v.price / quantity) }];
  });
  const base = product.price ?? js?.variants[0]?.price ?? null;
  return {
    productId: product.id,
    title: product.title,
    url: product.url,
    tiers,
    subscriptions: js?.subscriptions ?? [],
    ...text,
    unitPrice: text.pack && base !== null ? { value: round2(base / text.pack.count), unit: singular(text.pack.unit) } : null,
  };
}

/** Only exact store data, so a misread page never looks like an offer change. */
export function exactOfferKey(o: ProductOffer): string {
  return JSON.stringify({
    tiers: o.tiers.map((t) => [t.label, t.price]),
    subscriptions: o.subscriptions.map((s) => [s.label, s.percent]),
  });
}

/** "Across 26 products: 60-day guarantee on 15 · bundles on 12 (up to Buy 3 Get 2 Free) · …". */
export function offerHeadline(offers: ProductOffer[]): string {
  if (offers.length === 0) return 'No offers found.';
  const parts: string[] = [];

  const guaranteed = offers.filter((o) => o.guarantee);
  const days = mostCommon(guaranteed.map((o) => o.guarantee!.days));
  parts.push(days ? `${days.value}-day guarantee on ${guaranteed.length}` : 'no guarantee found');

  const bundled = offers.filter((o) => o.tiers.length >= 2);
  if (bundled.length) {
    const biggest = bundled.flatMap((o) => o.tiers).reduce((a, b) => ((b.quantity ?? 0) > (a.quantity ?? 0) ? b : a));
    parts.push(`bundles on ${bundled.length} (up to ${biggest.label})`);
  } else {
    parts.push('no bundles');
  }

  const subscribed = offers.filter((o) => o.subscriptions.length);
  const best = Math.max(0, ...subscribed.flatMap((o) => o.subscriptions.map((s) => s.percent)));
  parts.push(subscribed.length ? `subscribe & save on ${subscribed.length} (up to ${best}%)` : 'no subscription');

  // Found on every page usually means a store-wide banner rather than a product's own offer.
  const count = (pick: (o: ProductOffer) => unknown, label: string) => {
    const n = offers.filter(pick).length;
    if (n && n === offers.length && n >= 3) parts.push(`${label} site-wide`);
    else if (n) parts.push(`${label} on ${n}`);
  };
  count((o) => o.freeShipping, 'free shipping');
  count((o) => o.freeGift, 'free gift');
  count((o) => o.trial, 'trial offer');
  return `Across ${offers.length} product${offers.length === 1 ? '' : 's'}: ${parts.join(' · ')}`;
}

function mostCommon(values: number[]): { value: number; count: number } | null {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: { value: number; count: number } | null = null;
  for (const [value, count] of counts) if (!best || count > best.count) best = { value, count };
  return best;
}

function quoteAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 25);
  const quote = text.slice(start, index + length + 35).trim();
  return (start > 0 ? '…' : '') + quote + (index + length + 35 < text.length ? '…' : '');
}

function singular(unit: string): string {
  if (unit === 'gummies') return 'gummy';
  return unit.replace(/s$/, '');
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

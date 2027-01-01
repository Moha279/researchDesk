// Finds a store's review platform in its HTML and reads the public data the platform serves to its
// own widgets (verified reviews spec). Each platform host's robots.txt is respected.
import { readRobots, sleep, type Fetcher } from './http-fetch.ts';
import { shapeWarning, SOURCE_LABEL, type PlatformInfo, type ReviewReading, type ReviewSource } from '../shared/reviews.ts';

export { shapeWarning, SOURCE_LABEL, type PlatformInfo, type ReviewReading, type ReviewSource };

/** Platforms we can name but not read yet, found by the scripts a page loads (not by words in text). */
const UNREADABLE: [string, RegExp][] = [
  ['Yotpo', /<script[^<>]*\ssrc=["'][^"']*yotpo\.com/i],
  ['Loox', /<script[^<>]*\ssrc=["'][^"']*loox\.io/i],
  ['Stamped', /<script[^<>]*\ssrc=["'][^"']*stamped\.io/i],
  ['Reviews.io', /<script[^<>]*\ssrc=["'][^"']*reviews\.(?:io|co\.uk)/i],
  ['Junip', /<script[^<>]*\ssrc=["'][^"']*junip\.co/i],
];

export function detectPlatforms(html: string): PlatformInfo {
  const okendo = okendoKey(html);
  // Judge.me's widget, settings or script, not just its name in text.
  const usesJudgeme = /class=["'][^"']*\bjdgm-|jdgmSettings|<script[^<>]*\ssrc=["'][^"']*judge\.me/i.test(html);
  const myshopify = (
    html.match(/Shopify\.shop\s*=\s*["']([a-z0-9][a-z0-9-]*\.myshopify\.com)["']/i)?.[1] ??
    html.match(/\b([a-z0-9][a-z0-9-]*\.myshopify\.com)\b/i)?.[1]
  )?.toLowerCase();
  const product: PlatformInfo['product'] = okendo
    ? { source: 'okendo', key: okendo.toLowerCase() }
    : usesJudgeme && myshopify
      ? { source: 'judgeme', key: myshopify }
      : null;
  const box = html.match(/<div[^<>]*class=["'][^"']*trustpilot-widget[^<>]*>/i)?.[0] ?? '';
  const unit = box.match(/data-businessunit-id=["']([\w-]+)["']/i)?.[1];
  const template = box.match(/data-template-id=["']([\w-]+)["']/i)?.[1];
  return {
    product,
    trustpilot: unit && template ? { unit, template } : null,
    unreadable: UNREADABLE.filter(([, re]) => re.test(html)).map(([name]) => name),
  };
}

/** Okendo's store id: a subscriberId with Okendo named close by (other apps use the same key name). */
function okendoKey(html: string): string | undefined {
  const attr = html.match(/data-oke-reviews-subscriber-id=["']([0-9a-f-]{36})["']/i)?.[1];
  if (attr) return attr.toLowerCase();
  for (const m of html.matchAll(/subscriber_?id["']?\s*[:=]\s*["']([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']/gi)) {
    const near = html.slice(Math.max(0, m.index! - 400), m.index! + 400);
    if (/okendo|\boke[A-Z_-]/.test(near)) return m[1].toLowerCase();
  }
  return undefined;
}

export function productReviewUrl(p: NonNullable<PlatformInfo['product']>, productId: string): string {
  if (p.source === 'okendo') return `https://api.okendo.io/v1/stores/${p.key}/products/shopify-${productId}/review_aggregate`;
  const q = new URLSearchParams({ url: p.key, shop_domain: p.key, platform: 'shopify', page: '1', per_page: '1', product_id: productId });
  return `https://judge.me/reviews/reviews_for_widget?${q}`;
}

/** The store-wide total: Okendo's store aggregate, else an embedded TrustBox. */
export function storeReviewUrl(info: PlatformInfo): { url: string; source: ReviewSource } | null {
  if (info.product?.source === 'okendo') return { url: `https://api.okendo.io/v1/stores/${info.product.key}/review_aggregate`, source: 'okendo' };
  return trustboxUrl(info);
}

export function trustboxUrl(info: PlatformInfo): { url: string; source: ReviewSource } | null {
  if (!info.trustpilot) return null;
  const q = new URLSearchParams({ businessUnitId: info.trustpilot.unit, locale: 'en-US' });
  return { url: `https://widget.trustpilot.com/trustbox-data/${info.trustpilot.template}?${q}`, source: 'trustpilot' };
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** A platform's answer as a reading, or null when it isn't the data we expect (never 0 by mistake). */
export function parseReviewAnswer(source: ReviewSource, body: string): ReviewReading | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (source === 'okendo') {
    const a = data.reviewAggregate as Record<string, unknown> | undefined;
    const count = num(a?.ratingAndReviewCount);
    if (!a || count === null || count < 0) return null;
    const levels = a.ratingAndReviewCountByLevel as Record<string, unknown> | undefined;
    const hasLevels = levels !== null && levels !== undefined && typeof levels === 'object';
    const l5 = hasLevels ? num(levels.level5Count) : null;
    const l1 = hasLevels ? num(levels.level1Count) : null;
    const l2 = hasLevels ? num(levels.level2Count) : null;
    const total = num(a.ratingAndReviewValuesTotal);
    return {
      source, count,
      rating: count && total !== null ? total / count : null,
      fiveShare: count && l5 !== null ? l5 / count : null,
      lowShare: count && l1 !== null && l2 !== null ? (l1 + l2) / count : null,
      asOf: day(a.dateUpdated),
    };
  }
  if (source === 'judgeme') {
    const count = num(data.number_of_reviews);
    if (count === null || count < 0) return null;
    return { source, count, rating: count ? num(data.average_rating) : null, fiveShare: null, lowShare: null, asOf: null };
  }
  const entity = data.businessEntity as Record<string, unknown> | undefined;
  const reviews = (entity?.numberOfReviews ?? {}) as Record<string, unknown>;
  const count = num(reviews.total);
  if (!entity || count === null || count < 0) return null;
  const five = num(reviews.fiveStars);
  const one = num(reviews.oneStar);
  const two = num(reviews.twoStars);
  return {
    source, count,
    rating: num(entity.trustScore),
    fiveShare: count && five !== null ? five / count : null,
    lowShare: count && one !== null && two !== null ? (one + two) / count : null,
    asOf: null,
  };
}

// Reads to one platform host take turns across the whole app (searches run checks side by side),
// with a gap between them, and each host's robots.txt is read once and kept for 12 hours.
const lanes = new Map<string, Promise<unknown>>();
const sharedRobots = new Map<string, (path: string) => boolean>();
let sharedRobotsSince = Date.now();
const ROBOTS_KEEP_MS = 12 * 60 * 60 * 1000;

/** One platform read, in turn with other reads to the same host. Any failure → null. */
export async function readReviews(
  url: string,
  source: ReviewSource,
  fetcher: Fetcher,
  robots: Map<string, (path: string) => boolean> = sharedRobots,
  opts: { gapMs?: number } = {},
): Promise<ReviewReading | null> {
  if (robots === sharedRobots && Date.now() - sharedRobotsSince > ROBOTS_KEEP_MS) {
    sharedRobots.clear();
    sharedRobotsSince = Date.now();
  }
  const origin = new URL(url).origin;
  const run = (lanes.get(origin) ?? Promise.resolve()).then(() => readOnce(url, source, fetcher, robots));
  const gap = opts.gapMs ?? 1500;
  lanes.set(origin, run.then(() => sleep(gap), () => sleep(gap)));
  return run;
}

async function readOnce(
  url: string,
  source: ReviewSource,
  fetcher: Fetcher,
  robots: Map<string, (path: string) => boolean>,
): Promise<ReviewReading | null> {
  const u = new URL(url);
  let allowed = robots.get(u.origin);
  if (!allowed) {
    const res = await readRobots(fetcher, u.origin);
    if (res.unreachable) return null; // never cache a temporary failure as a 12-hour deny
    allowed = res.allowed;
    robots.set(u.origin, allowed);
  }
  if (!allowed(u.pathname)) return null;
  try {
    const res = await fetcher(url);
    return res.status === 200 ? parseReviewAnswer(source, res.body) : null;
  } catch {
    return null;
  }
}


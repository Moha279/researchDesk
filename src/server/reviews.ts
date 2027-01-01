// Review counts as a free growth signal for tracked shops (spec §5).
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from './db.ts';
import { httpFetcher, readRobots, type Fetcher } from './shopspy/lookup.ts';
import type { ShopsRepo } from './shopspy/shops-repo.ts';
import type { ReviewSeries, ShopProduct } from '../shared/shop.ts';
import { detectPlatforms, productReviewUrl, readReviews, storeReviewUrl, trustboxUrl } from './review-platforms.ts';
import { NO_PLATFORM_NOTE, SOURCE_LABEL, type PlatformInfo, type ReviewReading, type ReviewSource } from '../shared/reviews.ts';

export const REVIEW_SET_SIZE = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
type Row = Record<string, unknown>;

/**
 * The largest "reviewCount" the page publishes. Written by the brand's own page, so it is a claim:
 * the teardown lists it under "Claims (unverified)", and it is never stored or scored.
 */
export function extractReviewCount(html: string): number | null {
  let best: number | null = null;
  for (const m of html.matchAll(/"reviewCount"\s*:\s*"?([\d,]+)"?/g)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n) && (best === null || n > best)) best = n;
  }
  return best;
}

/**
 * The fixed set of products whose reviews are counted: the first 10 in the store's own order when
 * tracking starts. Re-picked only when more than half of the set has disappeared.
 * `heroId`: the brand's hero product is always counted too, as one extra row when it isn't in the set;
 * an older hero row is replaced, so the set never grows past 11.
 */
export function ensureReviewSet(db: DatabaseSync, domain: string, products: ShopProduct[], now = new Date(), heroId?: string): ShopProduct[] {
  return transaction(db, () => {
    const set = pickReviewSet(db, domain, products, now);
    const hero = heroId ? products.find((p) => p.id === heroId) : undefined;
    if (!hero || set.some((p) => p.id === hero.id)) return set;
    const base = basePickedAt(db, domain);
    const at = now.toISOString();
    // Keep hero's timestamp strictly distinct from base so same-ms swaps never collide or drop base rows.
    const heroAt = at === base ? new Date(Date.parse(base) + 1).toISOString() : at;
    // Rows outside the base pick are earlier heroes: drop them so only the current hero is extra.
    db.prepare('DELETE FROM review_set WHERE domain = $domain AND picked_at != $base').run({ domain, base });
    db.prepare('INSERT INTO review_set (domain, product_id, handle, picked_at) VALUES ($domain, $id, $handle, $at)').run({
      domain, id: hero.id, handle: hero.handle, at: heroAt,
    });
    const kept = new Set(
      (db.prepare('SELECT product_id FROM review_set WHERE domain = $domain').all({ domain }) as Row[]).map((r) => String(r.product_id)),
    );
    return [...set.filter((p) => kept.has(p.id) && p.id !== hero.id), hero];
  });
}

/** When the base set was picked: the time most rows share (a hero row is added on its own). */
function basePickedAt(db: DatabaseSync, domain: string): string | null {
  const row = db
    .prepare('SELECT picked_at FROM review_set WHERE domain = $domain GROUP BY picked_at ORDER BY COUNT(*) DESC, picked_at LIMIT 1')
    .get({ domain }) as Row | undefined;
  return row ? String(row.picked_at) : null;
}

function pickReviewSet(db: DatabaseSync, domain: string, products: ShopProduct[], now: Date): ShopProduct[] {
  const current = (db.prepare('SELECT product_id FROM review_set WHERE domain = $domain ORDER BY rowid').all({ domain }) as Row[]).map(
    (r) => String(r.product_id),
  );
  const byId = new Map(products.map((p) => [p.id, p]));
  const stillThere = current.filter((id) => byId.has(id));
  if (current.length > 0 && stillThere.length >= current.length / 2) {
    return stillThere.map((id) => byId.get(id)!);
  }
  const picked = products.slice(0, REVIEW_SET_SIZE);
  transaction(db, () => {
    db.prepare('DELETE FROM review_set WHERE domain = $domain').run({ domain });
    const insert = db.prepare(
      'INSERT INTO review_set (domain, product_id, handle, picked_at) VALUES ($domain, $id, $handle, $at)',
    );
    for (const p of picked) insert.run({ domain, id: p.id, handle: p.handle, at: now.toISOString() });
  });
  return picked;
}

/** Product readings from a review platform, each stored with its source. */
export function storeReviewCounts(db: DatabaseSync, domain: string, date: string, readings: Map<string, ReviewReading>): void {
  const insert = db.prepare(
    `INSERT INTO review_counts (domain, product_id, date, count, source, rating, five_share, low_share)
     VALUES ($domain, $id, $date, $count, $source, $rating, $five, $low)
     ON CONFLICT DO UPDATE SET count = excluded.count, source = excluded.source, rating = excluded.rating,
       five_share = excluded.five_share, low_share = excluded.low_share`,
  );
  transaction(db, () => {
    for (const [id, r] of readings) {
      insert.run({ domain, id, date, count: r.count, source: r.source, rating: r.rating, five: r.fiveShare, low: r.lowShare });
    }
  });
}

/** A store-wide total (Okendo's store aggregate or a Trustpilot TrustBox). */
export function storeStoreReviewCount(db: DatabaseSync, domain: string, date: string, r: ReviewReading): void {
  db.prepare(
    `INSERT INTO store_review_counts (domain, date, source, count, rating, five_share, low_share)
     VALUES ($domain, $date, $source, $count, $rating, $five, $low)
     ON CONFLICT DO UPDATE SET count = excluded.count, rating = excluded.rating, five_share = excluded.five_share, low_share = excluded.low_share`,
  ).run({ domain, date, source: r.source, count: r.count, rating: r.rating, five: r.fiveShare, low: r.lowShare });
}

const toReading = (r: Row): ReviewReading => ({
  source: r.source as ReviewSource,
  count: Number(r.count),
  rating: r.rating === null ? null : Number(r.rating),
  fiveShare: r.five_share === null ? null : Number(r.five_share),
  lowShare: r.low_share === null ? null : Number(r.low_share),
  asOf: String(r.date),
});

/** The newest platform reading for one product, or null. */
export function latestProductReading(db: DatabaseSync, domain: string, productId: string): ReviewReading | null {
  const row = db
    .prepare('SELECT * FROM review_counts WHERE domain = $domain AND product_id = $id AND source IS NOT NULL ORDER BY date DESC LIMIT 1')
    .get({ domain, id: productId }) as Row | undefined;
  return row ? toReading(row) : null;
}

/** The newest store-wide reading from a source (or any non-Trustpilot source when `source` is 'store'). */
export function latestStoreReading(db: DatabaseSync, domain: string, source: 'store' | 'trustpilot'): ReviewReading | null {
  const row = db
    .prepare(
      `SELECT * FROM store_review_counts WHERE domain = $domain AND ($source = 'trustpilot') = (source = 'trustpilot')
       ORDER BY date DESC LIMIT 1`,
    )
    .get({ domain, source }) as Row | undefined;
  return row ? toReading(row) : null;
}

/** Store totals for the scorecard when there are no product readings: the store aggregate, else Trustpilot. */
export function storeTotals(db: DatabaseSync, domain: string): { source: ReviewSource; points: { date: string; count: number }[] } | null {
  const rows = db
    .prepare(
      `SELECT date, source, count FROM store_review_counts WHERE domain = $domain
       ORDER BY source = 'trustpilot', date`,
    )
    .all({ domain }) as Row[];
  if (!rows.length) return null;
  const source = rows[0].source as ReviewSource;
  return { source, points: rows.filter((r) => r.source === source).map((r) => ({ date: String(r.date), count: Number(r.count) })) };
}

/**
 * Daily totals where each step only counts products seen on both days, so a product joining or
 * leaving never fakes a jump. The last point is today's real total. Only platform readings count;
 * without product readings the store-wide total is used.
 */
export function reviewSeries(db: DatabaseSync, domain: string, now?: Date): ReviewSeries | null {
  const rows = db
    .prepare('SELECT product_id, date, count, source FROM review_counts WHERE domain = $domain AND source IS NOT NULL ORDER BY date')
    .all({ domain }) as Row[];
  if (rows.length === 0) {
    const store = storeTotals(db, domain);
    if (!store) return null;
    const points = store.points.map((p) => ({ date: p.date, value: p.count }));
    return finishSeries(points, `${SOURCE_LABEL[store.source]} (whole store)`, false, now);
  }
  const byDate = new Map<string, Map<string, number>>();
  const sourceOf = new Map<string, string>(); // date|product → source
  for (const r of rows) {
    const date = String(r.date);
    if (!byDate.has(date)) byDate.set(date, new Map());
    byDate.get(date)!.set(String(r.product_id), Number(r.count));
    sourceOf.set(`${date}|${r.product_id}`, String(r.source));
  }
  let sourceChanged = false;
  const dates = [...byDate.keys()].sort();
  const last = byDate.get(dates[dates.length - 1])!;
  const total = [...last.values()].reduce((a, b) => a + b, 0);

  const values = new Array<number>(dates.length);
  const breaks = new Set<number>(); // step index i has zero overlapping same-source products between dates[i] and dates[i+1]
  values[dates.length - 1] = total;
  for (let i = dates.length - 2; i >= 0; i--) {
    const prev = byDate.get(dates[i])!;
    const cur = byDate.get(dates[i + 1])!;
    let growth = 0;
    let sharedIds = 0;
    for (const [id, count] of cur) {
      if (!prev.has(id)) continue;
      sharedIds++;
      // A count from another platform is not comparable: the switch is not growth.
      if (sourceOf.get(`${dates[i]}|${id}`) !== sourceOf.get(`${dates[i + 1]}|${id}`)) {
        sourceChanged = true;
        continue;
      }
      growth += count - prev.get(id)!;
    }
    if (sharedIds === 0) breaks.add(i);
    values[i] = values[i + 1] - growth;
  }
  const pickedAt = basePickedAt(db, domain);
  const sources = [...new Set(rows.map((r) => SOURCE_LABEL[r.source as ReviewSource]))].join(', ');
  return finishSeries(
    dates.map((date, i) => ({ date, value: values[i] })),
    sources,
    sourceChanged || (pickedAt !== null && pickedAt.slice(0, 10) > dates[0]),
    now,
    breaks,
  );
}

const STALE_REVIEW_DAYS = 14;

function finishSeries(
  points: { date: string; value: number }[],
  source: string,
  setChanged: boolean,
  now?: Date,
  breaks: ReadonlySet<number> = new Set(),
): ReviewSeries {
  const total = points[points.length - 1].value;
  const firstMs = Date.parse(points[0].date);
  const lastMs = Date.parse(points[points.length - 1].date);
  const isStale = now !== undefined && now.getTime() - lastMs > STALE_REVIEW_DAYS * DAY_MS;
  const growthOver = (days: number) => {
    if (isStale || points.length < 2) return null;
    if (Math.round((lastMs - firstMs) / DAY_MS) < days) return null;
    const target = lastMs - days * DAY_MS;
    let beforeIdx = 0;
    for (let i = 1; i < points.length - 1; i++) {
      if (Math.abs(Date.parse(points[i].date) - target) < Math.abs(Date.parse(points[beforeIdx].date) - target)) {
        beforeIdx = i;
      }
    }
    const before = points[beforeIdx];
    // A large gap (e.g. a lone old reading + 2 recent days) cannot stand in for a 7- or 30-day window.
    const maxGap = Math.max(1, Math.round(days * 0.1));
    if (Math.abs(Date.parse(before.date) - target) > maxGap * DAY_MS) return null;
    // Disjoint product sets inside the window cannot be compared as growth.
    for (let k = beforeIdx; k < points.length - 1; k++) {
      if (breaks.has(k)) return null;
    }
    return total - before.value;
  };
  return { points, total, growth7d: growthOver(7), growth30d: growthOver(30), setChanged, source };
}

/** Growth over the last `days` days, or null without enough history for that window. */
export function reviewGrowth(db: DatabaseSync, domain: string, days: number, now?: Date): { total: number; growth: number } | null {
  const series = reviewSeries(db, domain, now);
  if (!series) return null;
  const growth = days <= 7 ? series.growth7d : series.growth30d;
  return growth === null ? null : { total: series.total, growth };
}

/** The review platforms saved for a store (found on its homepage or hero page), or null. */
export function savedPlatforms(db: DatabaseSync, domain: string): PlatformInfo | null {
  const row = db.prepare('SELECT review_platforms FROM shops WHERE domain = $domain').get({ domain }) as Row | undefined;
  return row?.review_platforms ? (JSON.parse(String(row.review_platforms)) as PlatformInfo) : null;
}

const hasReadable = (p: PlatformInfo | null) => !!p && (!!p.product || !!p.trustpilot);

/**
 * Reads review counts from the store's review platform, at most once per day. Every check reads the
 * hero product and the store total; tracked shops also read their fixed review set. Reviews written
 * on the store's own pages are never counted.
 */
export async function checkReviews(
  domain: string,
  products: ShopProduct[],
  deps: { shops: ShopsRepo; fetcher?: Fetcher; pauseMs?: number; now?: () => Date },
): Promise<void> {
  const db = deps.shops.db;
  const now = (deps.now ?? (() => new Date()))();
  const today = now.toISOString().slice(0, 10);
  const row = db.prepare('SELECT reviews_read_on FROM shops WHERE domain = $domain').get({ domain }) as Row | undefined;
  if (!row || row.reviews_read_on === today) return;
  const report = deps.shops.getReport(domain, now);
  if (!report) return;
  const fetcher = deps.fetcher ?? httpFetcher;
  const gap = { gapMs: deps.pauseMs ?? 1500 };
  const heroId = report.scorecard.hero?.id;
  const hero = products.find((p) => p.id === heroId);

  let info = savedPlatforms(db, domain);
  const origin = new URL(report.url).origin;
  const storeRobots = await readRobots(fetcher, origin);
  const blocked = !storeRobots.unreachable && !storeRobots.allowed('/products/');
  if (!info?.product && hero && !probedRecently(info, now)) {
    // No product-level platform known (the homepage may show only a TrustBox, or nothing): look at the
    // hero's own page, at most once a month, if the store allows it.
    if (storeRobots.unreachable && !hasReadable(info)) return; // try again at the next check
    if (!storeRobots.unreachable && storeRobots.allowed(`/products/${hero.handle}`)) {
      try {
        const res = await fetcher(`${origin}/products/${hero.handle}`);
        if (res.status === 200) {
          info = mergePlatforms(info, { ...detectPlatforms(res.body), probedOn: today });
          writePlatforms(db, domain, info);
        }
      } catch {
        if (!hasReadable(info)) return; // try again at the next check
      }
    }
  }

  const markRead = () => db.prepare('UPDATE shops SET reviews_read_on = $today WHERE domain = $domain').run({ domain, today });
  if (!info || !hasReadable(info)) {
    setReviewsUnavailable(
      db,
      domain,
      blocked
        ? "The store's robots.txt asks tools not to read its product pages, and no review platform was found on its homepage."
        : info?.unreadable.length
          ? `Reviews by ${info.unreadable.join(', ')} — not readable yet.`
          : NO_PLATFORM_NOTE,
    );
    markRead();
    return;
  }

  const readings = new Map<string, ReviewReading>();
  if (info.product) {
    const set = report.tracked ? ensureReviewSet(db, domain, products, now, heroId) : hero ? [hero] : [];
    for (const p of set) {
      const r = await readReviews(productReviewUrl(info.product, p.id), info.product.source, fetcher, undefined, gap);
      if (r) readings.set(p.id, r);
    }
  }
  const store = storeReviewUrl(info);
  const extra = info.product?.source === 'okendo' ? trustboxUrl(info) : null;
  let storeReadings = 0;
  for (const s of [store, extra]) {
    if (!s) continue;
    const r = await readReviews(s.url, s.source, fetcher, undefined, gap);
    if (r) {
      storeStoreReviewCount(db, domain, today, r);
      storeReadings++;
    }
  }
  if (readings.size) storeReviewCounts(db, domain, today, readings);
  const name = SOURCE_LABEL[info.product?.source ?? 'trustpilot'];
  if (!readings.size && !storeReadings) {
    // Nothing came back: try again tomorrow; after 3 days the platform may have changed, so forget it
    // and look for the store's review platform again.
    const failures = (info.failures ?? 0) + 1;
    const forget = failures >= 3;
    writePlatforms(db, domain, forget ? { ...info, product: null, failures: 0, probedOn: undefined } : { ...info, failures });
    setReviewsUnavailable(
      db,
      domain,
      forget
        ? `${name} could not be read for 3 days; looking for the store's review platform again.`
        : `${name} could not be read today; trying again tomorrow.`,
    );
    markRead();
    return;
  }
  if (info.failures) writePlatforms(db, domain, { ...info, failures: 0 });
  setReviewsUnavailable(db, domain, blocked ? `Product pages are blocked; counts come from ${name}.` : null);
  markRead();
}

/** Adds what a page shows to what is known: a find never wipes out a platform seen earlier. */
function mergePlatforms(known: PlatformInfo | null, found: PlatformInfo): PlatformInfo {
  return {
    product: found.product ?? known?.product ?? null,
    trustpilot: found.trustpilot ?? known?.trustpilot ?? null,
    unreadable: [...new Set([...(known?.unreadable ?? []), ...found.unreadable])],
    probedOn: found.probedOn ?? known?.probedOn,
    failures: found.product && found.product.key !== known?.product?.key ? 0 : known?.failures,
  };
}

const probedRecently = (info: PlatformInfo | null, now: Date) =>
  !!info?.probedOn && now.getTime() - Date.parse(info.probedOn) < 30 * DAY_MS;

function writePlatforms(db: DatabaseSync, domain: string, info: PlatformInfo): void {
  db.prepare('UPDATE shops SET review_platforms = $p WHERE domain = $domain').run({ domain, p: JSON.stringify(info) });
}

/** Saves platforms found on a store's homepage, merged with what is already known. */
export function savePlatforms(db: DatabaseSync, domain: string, info: PlatformInfo): void {
  writePlatforms(db, domain, mergePlatforms(savedPlatforms(db, domain), info));
}

/** Why a shop has no review line, or a note about where counts come from (null when all is well). */
function setReviewsUnavailable(db: DatabaseSync, domain: string, reason: string | null): void {
  db.prepare('UPDATE shops SET reviews_unavailable = $reason WHERE domain = $domain').run({ domain, reason });
}

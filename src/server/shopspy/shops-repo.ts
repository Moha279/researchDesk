import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../db.ts';
import { getOfferSummary } from '../offers/offers-repo.ts';
import { latestProductReading, latestStoreReading, reviewSeries, savedPlatforms, savePlatforms, storeTotals } from '../reviews.ts';
import { shapeWarning, type PlatformInfo, type ReviewSource } from '../../shared/reviews.ts';
import { getStoreAge } from '../store-age.ts';
import { getPolicySummary } from '../policies/policies-repo.ts';
import { getFunnelSummary } from '../funnels/funnels-repo.ts';
import { buildScorecard } from '../../shared/scorecard.ts';
import { NotFoundError, ValidationError } from '../repo.ts';
import type { Niche } from '../../shared/types.ts';
import { computeStats, launchesByMonth, type HomepageInfo } from './parse.ts';
import type { ProductChange, RankPoint, ShopProduct, ShopReport, ShopSummary, TechHit } from '../../shared/shop.ts';

/** What one live check of a store produced, before it is stored. */
export interface FetchedShop {
  domain: string;
  url: string;
  home: HomepageInfo;
  country: string | null;
  products: ShopProduct[] | null; // null: the store does not publish its product feed
  productsTruncated: boolean;
  ranks: RankPoint[];
  notes: string[];
  /** The store's own best-seller lists; null when not read, [] when read and none found. */
  bestSellers?: { handle: string; title: string; productIds: string[] }[] | null;
  /** Review platforms found on the homepage. */
  reviewPlatforms?: PlatformInfo;
}

export type ShopsRepo = ReturnType<typeof createShopsRepo>;

type Row = Record<string, unknown>;

export function createShopsRepo(db: DatabaseSync) {
  function getRow(domain: string): Row | undefined {
    return db.prepare('SELECT * FROM shops WHERE domain = $domain').get({ domain }) as Row | undefined;
  }

  /** Stores a check, works out what changed since the last one, and returns the full report. */
  function saveCheck(f: FetchedShop, now: Date): ShopReport {
    const stamp = now.toISOString();
    return transaction(db, () => {
      const previous = getRow(f.domain);

      db.prepare(
        `INSERT INTO shops (domain, url, name, description, image_url, is_shopify, myshopify_domain, theme, currency,
                            country, socials, tech, products_available, products_truncated, notes, first_checked_at, last_checked_at)
         VALUES ($domain, $url, $name, $description, $imageUrl, $isShopify, $myshopify, $theme, $currency,
                 $country, $socials, $tech, $productsAvailable, $truncated, $notes, $stamp, $stamp)
         ON CONFLICT(domain) DO UPDATE SET
           url = excluded.url, name = excluded.name, description = excluded.description, image_url = excluded.image_url,
           is_shopify = excluded.is_shopify, myshopify_domain = excluded.myshopify_domain, theme = excluded.theme,
           currency = excluded.currency, country = excluded.country, socials = excluded.socials, tech = excluded.tech,
           products_available = excluded.products_available, products_truncated = excluded.products_truncated,
           notes = excluded.notes, last_checked_at = excluded.last_checked_at, last_error = NULL`,
      ).run({
        domain: f.domain,
        url: f.url,
        name: f.home.name ?? f.domain,
        description: f.home.description,
        imageUrl: f.home.imageUrl,
        isShopify: f.home.isShopify ? 1 : 0,
        myshopify: f.home.myshopifyDomain,
        theme: f.home.theme,
        currency: f.home.currency,
        country: f.country,
        socials: JSON.stringify(f.home.socials),
        tech: JSON.stringify(f.home.tech),
        productsAvailable: f.products ? 1 : 0,
        truncated: f.productsTruncated ? 1 : 0,
        notes: JSON.stringify(f.notes),
        stamp,
      });

      const changes: ProductChange[] = [];
      if (f.products) {
        // Only compare when the last check also saw the product feed; the first check is the baseline.
        const compare = previous !== undefined && Number(previous.products_available) === 1;
        changes.push(...storeProducts(f.domain, f.products, f.productsTruncated, compare, stamp));
        storeVariants(f.domain, f.products);
      }
      if (f.reviewPlatforms) savePlatforms(db, f.domain, f.reviewPlatforms);
      if (f.bestSellers) storeBestSellers(f.domain, f.bestSellers, stamp);
      // Couldn't read this time: stop showing the last list as if it were current.
      else if (f.bestSellers === null) db.prepare('UPDATE shops SET bestsellers_read_at = NULL WHERE domain = $domain').run({ domain: f.domain });
      if (previous) changes.push(...appChanges(JSON.parse(String(previous.tech)), f.home.tech, f.url));
      recordChanges(f.domain, changes, stamp);

      const insertRank = db.prepare(
        'INSERT INTO shop_ranks (domain, date, rank) VALUES ($domain, $date, $rank) ON CONFLICT DO UPDATE SET rank = excluded.rank',
      );
      for (const r of f.ranks) insertRank.run({ domain: f.domain, date: r.date, rank: r.rank });

      const stats = f.products ? computeStats(f.products, now) : null;
      db.prepare(
        `INSERT INTO shop_snapshots (domain, checked_at, product_count, in_stock, new_last_30d, median_price, rank)
         VALUES ($domain, $stamp, $count, $inStock, $new30, $median, $rank)`,
      ).run({
        domain: f.domain,
        stamp,
        count: stats?.productCount ?? null,
        inStock: f.products ? f.products.filter((p) => p.available).length : null,
        new30: stats?.newLast30d ?? null,
        median: stats?.medianPrice ?? null,
        rank: f.ranks.length ? f.ranks[f.ranks.length - 1].rank : null,
      });

      return getReport(f.domain, now)!;
    });
  }

  /** Stores changes found at `stamp`. Also used by other checks (offers) that find changes. */
  function recordChanges(domain: string, changes: ProductChange[], stamp: string) {
    const insert = db.prepare(
      `INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url, old_price, new_price, detail)
       VALUES ($domain, $stamp, $kind, $productId, $title, $url, $oldPrice, $newPrice, $detail)`,
    );
    for (const c of changes) {
      insert.run({
        domain,
        stamp,
        kind: c.kind,
        productId: c.productId,
        title: c.title,
        url: c.url,
        oldPrice: c.oldPrice ?? null,
        newPrice: c.newPrice ?? null,
        detail: c.detail ?? null,
      });
    }
  }

  /** The current variants of each product (for the price map); replaced on every check. */
  function storeVariants(domain: string, products: ShopProduct[]): void {
    db.prepare('DELETE FROM shop_variants WHERE domain = $domain').run({ domain });
    const insert = db.prepare(
      `INSERT OR REPLACE INTO shop_variants (domain, product_id, variant_id, title, price, available)
       VALUES ($domain, $product, $variant, $title, $price, $available)`,
    );
    for (const p of products) {
      for (const v of p.variants ?? []) {
        insert.run({ domain, product: p.id, variant: v.id, title: v.title, price: v.price, available: v.available ? 1 : 0 });
      }
    }
  }

  /** One snapshot of every best-seller list per check, so later checks can show moves. */
  function storeBestSellers(domain: string, lists: NonNullable<FetchedShop['bestSellers']>, stamp: string): void {
    const insert = db.prepare(
      `INSERT OR IGNORE INTO shop_bestsellers (domain, checked_at, handle, title, product_id, position)
       VALUES ($domain, $stamp, $handle, $title, $product, $position)`,
    );
    for (const l of lists) l.productIds.forEach((id, i) => insert.run({ domain, stamp, handle: l.handle, title: l.title, product: id, position: i + 1 }));
    db.prepare('UPDATE shops SET bestsellers_read_at = $stamp WHERE domain = $domain').run({ domain, stamp });
  }

  /** The largest list of the latest snapshot. */
  function bestSellersOf(domain: string, readAt: string | null): ShopReport['bestSellers'] {
    if (!readAt) return null;
    const rows = db
      .prepare('SELECT handle, title, product_id, position FROM shop_bestsellers WHERE domain = $domain AND checked_at = $readAt')
      .all({ domain, readAt }) as Row[];
    const lists = new Map<string, { handle: string; title: string; positions: Record<string, number> }>();
    for (const r of rows) {
      const key = String(r.handle);
      const l = lists.get(key) ?? { handle: key, title: String(r.title), positions: {} };
      l.positions[String(r.product_id)] = Number(r.position);
      lists.set(key, l);
    }
    const largest = [...lists.values()].sort((a, b) => Object.keys(b.positions).length - Object.keys(a.positions).length)[0];
    return largest ? { ...largest, size: Object.keys(largest.positions).length } : null;
  }

  function storeProducts(
    domain: string,
    products: ShopProduct[],
    truncated: boolean,
    compare: boolean,
    stamp: string,
  ): ProductChange[] {
    const existing = new Map<string, Row>();
    for (const row of db
      .prepare('SELECT * FROM shop_products WHERE domain = $domain AND removed_at IS NULL')
      .all({ domain }) as Row[]) {
      existing.set(String(row.product_id), row);
    }

    const changes: ProductChange[] = [];
    const upsert = db.prepare(
      `INSERT INTO shop_products (domain, product_id, title, handle, url, image_url, product_type, vendor, price,
                                  compare_at_price, available, created_at, published_at, first_seen_at, last_seen_at)
       VALUES ($domain, $id, $title, $handle, $url, $imageUrl, $productType, $vendor, $price, $compareAt, $available,
               $createdAt, $publishedAt, $stamp, $stamp)
       ON CONFLICT(domain, product_id) DO UPDATE SET
         title = excluded.title, handle = excluded.handle, url = excluded.url, image_url = excluded.image_url,
         product_type = excluded.product_type, vendor = excluded.vendor, price = excluded.price,
         compare_at_price = excluded.compare_at_price, available = excluded.available,
         created_at = excluded.created_at, published_at = excluded.published_at,
         last_seen_at = excluded.last_seen_at, removed_at = NULL`,
    );

    const seen = new Set<string>();
    for (const p of products) {
      seen.add(p.id);
      const before = existing.get(p.id);
      if (compare && !before) {
        changes.push({ kind: 'new', productId: p.id, title: p.title, url: p.url, newPrice: p.price });
      } else if (compare && before && before.price !== null && p.price !== null && Number(before.price) !== p.price) {
        changes.push({
          kind: 'price',
          productId: p.id,
          title: p.title,
          url: p.url,
          oldPrice: Number(before.price),
          newPrice: p.price,
        });
      }
      upsert.run({
        domain,
        id: p.id,
        title: p.title,
        handle: p.handle,
        url: p.url,
        imageUrl: p.imageUrl,
        productType: p.productType,
        vendor: p.vendor,
        price: p.price,
        compareAt: p.compareAtPrice,
        available: p.available ? 1 : 0,
        createdAt: p.createdAt,
        publishedAt: p.publishedAt,
        stamp,
      });
    }

    // A partial read cannot tell a removed product from one we did not reach.
    if (!truncated) {
      const markRemoved = db.prepare(
        'UPDATE shop_products SET removed_at = $stamp WHERE domain = $domain AND product_id = $id',
      );
      for (const [id, row] of existing) {
        if (seen.has(id)) continue;
        markRemoved.run({ stamp, domain, id });
        if (compare) {
          changes.push({
            kind: 'removed',
            productId: id,
            title: String(row.title),
            url: String(row.url),
            oldPrice: row.price === null ? null : Number(row.price),
          });
        }
      }
    }
    return changes;
  }

  function getReport(domain: string, now: Date = new Date()): ShopReport | null {
    const row = getRow(domain);
    if (!row) return null;
    const productsAvailable = Number(row.products_available) === 1;
    const products = productsAvailable
      ? (db
          .prepare(
            `SELECT * FROM shop_products WHERE domain = $domain AND removed_at IS NULL
             ORDER BY coalesce(created_at, first_seen_at) DESC, product_id DESC`,
          )
          .all({ domain }) as Row[]).map(toProduct)
      : [];
    const ranks = (db
      .prepare('SELECT date, rank FROM shop_ranks WHERE domain = $domain ORDER BY date')
      .all({ domain }) as Row[]).map((r) => ({ date: String(r.date), rank: Number(r.rank) }));
    const checks = db
      .prepare('SELECT checked_at FROM shop_snapshots WHERE domain = $domain ORDER BY checked_at DESC LIMIT 2')
      .all({ domain }) as Row[];
    const changes = (db
      .prepare(
        `SELECT * FROM shop_changes WHERE domain = $domain AND detected_at = $last
         ORDER BY CASE kind WHEN 'new' THEN 0 WHEN 'price' THEN 1 ELSE 2 END, title`,
      )
      .all({ domain, last: row.last_checked_at as string }) as Row[]).map((c) => ({
      kind: c.kind as ProductChange['kind'],
      productId: String(c.product_id),
      title: String(c.title),
      url: String(c.url),
      oldPrice: c.old_price === null ? null : Number(c.old_price),
      newPrice: c.new_price === null ? null : Number(c.new_price),
      detail: (c.detail as string | null) ?? null,
    }));

    const age = getStoreAge(db, domain);
    const bestSellers = bestSellersOf(domain, (row.bestsellers_read_at as string | null) ?? null);
    const offers = getOfferSummary(db, domain);
    // The latest platform's readings only: a count from another platform is not comparable.
    const latestReviews = db
      .prepare('SELECT date AS d, source FROM review_counts WHERE domain = $domain AND source IS NOT NULL ORDER BY date DESC LIMIT 1')
      .get({ domain }) as Row | undefined;
    const reviewCounts = latestReviews
      ? (db
          .prepare('SELECT date, product_id, count FROM review_counts WHERE domain = $domain AND source = $source AND date >= $from')
          .all({
            domain,
            source: String(latestReviews.source),
            from: new Date(Date.parse(String(latestReviews.d)) - 45 * 86_400_000).toISOString().slice(0, 10),
          }) as Row[]).map(
          (r) => ({ date: String(r.date), productId: String(r.product_id), count: Number(r.count) }),
        )
      : [];
    const variantCounts = Object.fromEntries(
      (db.prepare('SELECT product_id, COUNT(*) AS n FROM shop_variants WHERE domain = $domain GROUP BY product_id').all({ domain }) as Row[]).map(
        (r) => [String(r.product_id), Number(r.n)],
      ),
    );
    const offerChanges90d = Number(
      (db
        .prepare("SELECT COUNT(*) AS n FROM shop_changes WHERE domain = $domain AND kind = 'offer_change' AND detected_at >= $from")
        .get({ domain, from: new Date(now.getTime() - 90 * 86_400_000).toISOString() }) as Row).n,
    );
    const storeReviews = storeTotals(db, domain);
    const reviewSourceLabel =
      (db.prepare('SELECT source FROM review_counts WHERE domain = $domain AND source IS NOT NULL ORDER BY date DESC LIMIT 1').get({ domain }) as Row | undefined)
        ?.source as ReviewSource | undefined ?? storeReviews?.source ?? null;
    const scorecard = buildScorecard({
      now,
      productsAvailable,
      products,
      currency: (row.currency as string | null) ?? null,
      ranks,
      reviewCounts,
      offers: offers ? offers.products : null,
      age,
      bestSellerPositions: bestSellers?.positions ?? null,
      variantCounts,
      heroPick: (row.hero_product_id as string | null) ?? null,
      offerChanges90d,
      reviewSource: reviewSourceLabel,
      storeReviewCounts: storeReviews?.points ?? [],
    });
    const heroReading = scorecard.hero ? latestProductReading(db, domain, scorecard.hero.id) : null;

    return {
      domain,
      url: String(row.url),
      name: String(row.name),
      description: (row.description as string | null) ?? null,
      imageUrl: (row.image_url as string | null) ?? null,
      isShopify: Number(row.is_shopify) === 1,
      myshopifyDomain: (row.myshopify_domain as string | null) ?? null,
      theme: (row.theme as string | null) ?? null,
      currency: (row.currency as string | null) ?? null,
      country: (row.country as string | null) ?? null,
      socials: JSON.parse(String(row.socials)),
      tech: JSON.parse(String(row.tech)),
      productsAvailable,
      productsTruncated: Number(row.products_truncated) === 1,
      products,
      stats: computeStats(products, now),
      launchesByMonth: launchesByMonth(products, now),
      ranks,
      changes,
      previousCheckAt: checks[1] ? String(checks[1].checked_at) : null,
      checkedAt: String(row.last_checked_at),
      tracked: Number(row.tracked) === 1,
      niche: row.niche_id === null || row.niche_id === undefined ? null : Number(row.niche_id),
      lastError: (row.last_error as string | null) ?? null,
      offers,
      policies: getPolicySummary(db, domain),
      funnels: getFunnelSummary(db, domain),
      reviews: reviewSeries(db, domain),
      reviewsUnavailable: (row.reviews_unavailable as string | null) ?? null,
      age,
      bestSellers,
      bestSellersRead: row.bestsellers_read_at != null,
      notes: JSON.parse(String(row.notes)),
      scorecard,
      mine: Number(row.is_mine) === 1,
      reviewPlatforms: {
        found: savedPlatforms(db, domain),
        hero: heroReading,
        store: latestStoreReading(db, domain, 'store'),
        trustpilot: latestStoreReading(db, domain, 'trustpilot'),
        shapeWarning: shapeWarning(heroReading),
      },
    };
  }

  function listShops(): ShopSummary[] {
    const rows = db
      .prepare(
        `SELECT s.domain, s.name, s.image_url, s.tracked, s.last_checked_at, s.products_available,
           (SELECT product_count FROM shop_snapshots x WHERE x.domain = s.domain ORDER BY checked_at DESC LIMIT 1) AS product_count,
           (SELECT rank FROM shop_ranks r WHERE r.domain = s.domain ORDER BY date DESC LIMIT 1) AS latest_rank
         FROM shops s ORDER BY s.tracked DESC, s.last_checked_at DESC`,
      )
      .all() as Row[];
    return rows.map(toSummary);
  }

  /** Previously looked-up shops whose name or domain contains the text. */
  function searchShops(text: string): ShopSummary[] {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const compact = q.replace(/[\s'&.-]+/g, ''); // "calm paws" also finds calmpaws.com
    return listShops().filter(
      (s) => s.name.toLowerCase().includes(q) || s.domain.includes(q) || s.domain.replace(/[.-]/g, '').includes(compact),
    );
  }

  function setTracked(domain: string, tracked: boolean): void {
    const { changes } = db
      .prepare('UPDATE shops SET tracked = $tracked WHERE domain = $domain')
      .run({ domain, tracked: tracked ? 1 : 0 });
    if (changes === 0) throw new NotFoundError('Shop not found. Search for it first.');
  }

  function setNiche(domain: string, niche: Niche | null): void {
    if (niche !== null && !db.prepare('SELECT 1 FROM niches WHERE id = $niche').get({ niche })) throw new ValidationError('Unknown niche.');
    const { changes } = db.prepare('UPDATE shops SET niche_id = $niche WHERE domain = $domain').run({ domain, niche });
    if (changes === 0) throw new NotFoundError('Shop not found. Search for it first.');
  }

  /** The user's hero product, or null to pick it automatically again. */
  function setHero(domain: string, productId: string | null): void {
    if (!getRow(domain)) throw new NotFoundError('Shop not found. Search for it first.');
    if (productId !== null && !db.prepare('SELECT 1 FROM shop_products WHERE domain = $domain AND product_id = $id AND removed_at IS NULL').get({ domain, id: productId })) {
      throw new ValidationError('That product is not in this store.');
    }
    db.prepare('UPDATE shops SET hero_product_id = $id WHERE domain = $domain').run({ domain, id: productId });
  }

  /** Marks the user's own store; only one store is ever marked. */
  function setMine(domain: string, mine: boolean): void {
    if (!getRow(domain)) throw new NotFoundError('Shop not found. Search for it first.');
    transaction(db, () => {
      if (mine) db.prepare('UPDATE shops SET is_mine = 0 WHERE is_mine = 1').run();
      db.prepare('UPDATE shops SET is_mine = $mine WHERE domain = $domain').run({ domain, mine: mine ? 1 : 0 });
    });
  }

  function setLastError(domain: string, message: string | null): void {
    db.prepare('UPDATE shops SET last_error = $message WHERE domain = $domain').run({ domain, message });
  }

  function deleteShop(domain: string): void {
    const { changes } = db.prepare('DELETE FROM shops WHERE domain = $domain').run({ domain });
    if (changes === 0) throw new NotFoundError('Shop not found.');
  }

  /** Tracked shops not checked within `maxAgeMs`, oldest first. */
  function trackedDue(now: Date, maxAgeMs: number): string[] {
    const cutoff = new Date(now.getTime() - maxAgeMs).toISOString();
    return (db
      .prepare('SELECT domain FROM shops WHERE tracked = 1 AND last_checked_at < $cutoff ORDER BY last_checked_at')
      .all({ cutoff }) as Row[]).map((r) => String(r.domain));
  }

  function lastCheckedAt(domain: string): Date | null {
    const row = getRow(domain);
    return row ? new Date(String(row.last_checked_at)) : null;
  }

  return {
    db, // for reports that read several tables (Watch, Trends)
    saveCheck,
    recordChanges,
    getReport,
    listShops,
    searchShops,
    setTracked,
    setNiche,
    setHero,
    setMine,
    setLastError,
    deleteShop,
    trackedDue,
    lastCheckedAt,
  };
}

/** Apps that appeared or disappeared on the homepage since the last check. */
function appChanges(before: TechHit[], after: TechHit[], url: string): ProductChange[] {
  const had = new Set(before.map((t) => t.name));
  const has = new Set(after.map((t) => t.name));
  return [
    ...[...has].filter((n) => !had.has(n)).map((n) => ({ kind: 'app_added' as const, productId: `app:${n}`, title: n, url })),
    ...[...had].filter((n) => !has.has(n)).map((n) => ({ kind: 'app_removed' as const, productId: `app:${n}`, title: n, url })),
  ];
}

function toProduct(row: Row): ShopProduct {
  return {
    id: String(row.product_id),
    title: String(row.title),
    handle: String(row.handle),
    url: String(row.url),
    imageUrl: (row.image_url as string | null) ?? null,
    productType: String(row.product_type),
    vendor: String(row.vendor),
    price: row.price === null ? null : Number(row.price),
    compareAtPrice: row.compare_at_price === null ? null : Number(row.compare_at_price),
    available: Number(row.available) === 1,
    createdAt: (row.created_at as string | null) ?? null,
    publishedAt: (row.published_at as string | null) ?? null,
  };
}

function toSummary(row: Row): ShopSummary {
  return {
    domain: String(row.domain),
    name: String(row.name),
    imageUrl: (row.image_url as string | null) ?? null,
    productCount: row.product_count === null ? 0 : Number(row.product_count),
    productsAvailable: row.products_available === undefined ? undefined : Number(row.products_available) === 1,
    latestRank: row.latest_rank === null ? null : Number(row.latest_rank),
    tracked: Number(row.tracked) === 1,
    checkedAt: String(row.last_checked_at),
  };
}

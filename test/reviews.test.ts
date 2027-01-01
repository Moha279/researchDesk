import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import {
  ensureReviewSet,
  extractReviewCount,
  reviewSeries,
  storeReviewCounts,
  storeStoreReviewCount,
} from '../src/server/reviews.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const rd = (count: number) => ({ source: 'okendo' as const, count, rating: null, fiveShare: null, lowShare: null, asOf: null });

function product(n: number): ShopProduct {
  return {
    id: `p${n}`,
    title: `Product ${n}`,
    handle: `product-${n}`,
    url: `https://shop.example/products/product-${n}`,
    imageUrl: null,
    productType: '',
    vendor: '',
    price: 10,
    compareAtPrice: null,
    available: true,
    createdAt: null,
    publishedAt: null,
  };
}

function shopDb() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(
    {
      domain: 'shop.example',
      url: 'https://shop.example/',
      home: { name: 'Shop', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
      country: 'US',
      products: [],
      productsTruncated: false,
      ranks: [],
      notes: [],
    },
    new Date('2026-10-01T00:00:00Z'),
  );
  return { db, shops };
}

test('review count: the largest count published on the page', () => {
  assert.equal(extractReviewCount(fixture('pluto-collagen.html')), 80);
  assert.equal(extractReviewCount('<script type="application/ld+json">{"aggregateRating":{"reviewCount":"1,234"}}</script>'), 1234);
  assert.equal(extractReviewCount('<html><p>No reviews yet</p></html>'), null);
});

test('the review set is the first 10 products in store order and stays fixed', () => {
  const { db } = shopDb();
  const first = ensureReviewSet(db, 'shop.example', Array.from({ length: 15 }, (_, i) => product(i + 1)));
  assert.deepEqual(first.map((p) => p.id), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']);
  const again = ensureReviewSet(db, 'shop.example', [product(20), ...Array.from({ length: 10 }, (_, i) => product(i + 1))]);
  assert.deepEqual(again.map((p) => p.id), first.map((p) => p.id));
});

test('the set is re-picked when more than half of it is gone', () => {
  const { db } = shopDb();
  ensureReviewSet(db, 'shop.example', Array.from({ length: 10 }, (_, i) => product(i + 1)));
  const remaining = [product(1), product(2), product(3), product(4), ...Array.from({ length: 8 }, (_, i) => product(i + 30))];
  const picked = ensureReviewSet(db, 'shop.example', remaining);
  assert.equal(picked[0].id, 'p1');
  assert.equal(picked[4].id, 'p30');
});

test('growth only counts products present on both days; the total is today’s real total', () => {
  const { db } = shopDb();
  storeReviewCounts(db, 'shop.example', '2026-10-01', new Map([['p1', rd(10)], ['p2', rd(20)]]));
  storeReviewCounts(db, 'shop.example', '2026-10-02', new Map([['p1', rd(15)], ['p2', rd(20)], ['p3', rd(100)]]));
  const series = reviewSeries(db, 'shop.example')!;
  assert.deepEqual(series.points, [
    { date: '2026-10-01', value: 130 },
    { date: '2026-10-02', value: 135 },
  ]);
  assert.equal(series.total, 135);
  assert.equal(series.growth7d, null);
  assert.equal(series.growth30d, null);
  assert.equal(reviewSeries(db, 'nothing.example'), null);
});

test('growth7d and growth30d are null until readings cover the window', () => {
  const { db } = shopDb();
  storeReviewCounts(db, 'shop.example', '2026-10-01', new Map([['p1', rd(100)]]));
  storeReviewCounts(db, 'shop.example', '2026-10-07', new Map([['p1', rd(120)]]));
  let series = reviewSeries(db, 'shop.example')!;
  assert.equal(series.growth7d, null);
  assert.equal(series.growth30d, null);

  storeReviewCounts(db, 'shop.example', '2026-10-23', new Map([['p1', rd(150)]]));
  storeReviewCounts(db, 'shop.example', '2026-10-30', new Map([['p1', rd(175)]]));
  series = reviewSeries(db, 'shop.example')!;
  assert.equal(series.growth7d, 25);
  assert.equal(series.growth30d, null);

  const { db: db2 } = shopDb();
  storeReviewCounts(db2, 'shop.example', '2026-11-16', new Map([['p1', rd(100)]]));
  storeReviewCounts(db2, 'shop.example', '2026-12-09', new Map([['p1', rd(140)]]));
  storeReviewCounts(db2, 'shop.example', '2026-12-16', new Map([['p1', rd(155)]]));
  const full = reviewSeries(db2, 'shop.example')!;
  assert.equal(full.growth7d, 15);
  assert.equal(full.growth30d, 55);
});

test('growth is null when a gap leaves no reading near the window start', () => {
  const { db } = shopDb();
  storeReviewCounts(db, 'shop.example', '2026-11-16', new Map([['p1', rd(100)]]));
  storeReviewCounts(db, 'shop.example', '2026-12-16', new Map([['p1', rd(160)]]));
  const sparse = reviewSeries(db, 'shop.example')!;
  assert.equal(sparse.growth30d, 60);
  assert.equal(sparse.growth7d, null);

  const { db: db2 } = shopDb();
  storeReviewCounts(db2, 'shop.example', '2026-10-01', new Map([['p1', rd(50)]]));
  storeReviewCounts(db2, 'shop.example', '2026-12-14', new Map([['p1', rd(200)]]));
  storeReviewCounts(db2, 'shop.example', '2026-12-15', new Map([['p1', rd(205)]]));
  storeReviewCounts(db2, 'shop.example', '2026-12-16', new Map([['p1', rd(210)]]));
  const gapped = reviewSeries(db2, 'shop.example')!;
  assert.equal(gapped.growth7d, null);
  assert.equal(gapped.growth30d, null);
});

test('store-wide review series also requires enough history for 7d and 30d growth', () => {
  const { db } = shopDb();
  const tp = (count: number) => ({ source: 'trustpilot' as const, count, rating: 4.5, fiveShare: null, lowShare: null, asOf: null });
  storeStoreReviewCount(db, 'shop.example', '2026-10-01', tp(200));
  storeStoreReviewCount(db, 'shop.example', '2026-10-03', tp(210));
  let series = reviewSeries(db, 'shop.example')!;
  assert.equal(series.growth7d, null);
  assert.equal(series.growth30d, null);

  storeStoreReviewCount(db, 'shop.example', '2026-10-31', tp(260));
  series = reviewSeries(db, 'shop.example')!;
  assert.equal(series.growth30d, 60);
  assert.equal(series.growth7d, null);
});

test('maxGap allows 3 days off for 30d and 1 day off for 7d, rejecting larger gaps', () => {
  const seriesFor = (entries: [string, number][]) => {
    const { db } = shopDb();
    for (const [date, count] of entries) storeReviewCounts(db, 'shop.example', date, new Map([['p1', rd(count)]]));
    return reviewSeries(db, 'shop.example')!;
  };

  assert.equal(seriesFor([['2026-09-01', 50], ['2026-10-03', 100], ['2026-10-30', 140]]).growth30d, 40);
  assert.equal(seriesFor([['2026-09-27', 90], ['2026-10-30', 140]]).growth30d, 50);
  assert.equal(seriesFor([['2026-09-01', 50], ['2026-10-04', 100], ['2026-10-30', 140]]).growth30d, null);
  assert.equal(seriesFor([['2026-09-26', 90], ['2026-10-30', 140]]).growth30d, null);

  assert.equal(seriesFor([['2026-10-01', 50], ['2026-10-24', 100], ['2026-10-30', 120]]).growth7d, 20);
  assert.equal(seriesFor([['2026-10-22', 100], ['2026-10-30', 120]]).growth7d, 20);
  assert.equal(seriesFor([['2026-10-01', 50], ['2026-10-25', 100], ['2026-10-30', 120]]).growth7d, null);
  assert.equal(seriesFor([['2026-10-21', 100], ['2026-10-30', 120]]).growth7d, null);
});

test('single point, zero growth, and negative growth', () => {
  const { db } = shopDb();
  storeReviewCounts(db, 'shop.example', '2026-10-01', new Map([['p1', rd(100)]]));
  let s = reviewSeries(db, 'shop.example')!;
  assert.equal(s.growth7d, null);
  assert.equal(s.growth30d, null);

  storeReviewCounts(db, 'shop.example', '2026-10-31', new Map([['p1', rd(100)]]));
  s = reviewSeries(db, 'shop.example')!;
  assert.equal(s.growth30d, 0);

  const { db: db2 } = shopDb();
  storeReviewCounts(db2, 'shop.example', '2026-10-01', new Map([['p1', rd(100)]]));
  storeReviewCounts(db2, 'shop.example', '2026-10-31', new Map([['p1', rd(95)]]));
  assert.equal(reviewSeries(db2, 'shop.example')!.growth30d, -5);
});

test('disjoint consecutive product sets break growth, stale readings return null when now is passed, and same-ms hero keeps set <= 11', () => {
  const { db } = shopDb();
  storeReviewCounts(db, 'shop.example', '2026-10-01', new Map([['p1', rd(10)]]));
  storeReviewCounts(db, 'shop.example', '2026-10-05', new Map([['p2', rd(20)]]));
  storeReviewCounts(db, 'shop.example', '2026-10-09', new Map([['p2', rd(25)]]));
  const broken = reviewSeries(db, 'shop.example')!;
  assert.equal(broken.growth7d, null);

  const { db: db2 } = shopDb();
  storeReviewCounts(db2, 'shop.example', '2026-10-01', new Map([['p1', rd(100)]]));
  storeReviewCounts(db2, 'shop.example', '2026-10-08', new Map([['p1', rd(120)]]));
  assert.equal(reviewSeries(db2, 'shop.example', new Date('2026-10-10T00:00:00Z'))!.growth7d, 20);
  assert.equal(reviewSeries(db2, 'shop.example', new Date('2026-11-01T00:00:00Z'))!.growth7d, null);

  const { db: db3 } = shopDb();
  const fixedNow = new Date('2026-10-15T12:00:00.000Z');
  const items = Array.from({ length: 12 }, (_, i) => product(i + 1));
  ensureReviewSet(db3, 'shop.example', items, fixedNow, 'p12');
  ensureReviewSet(db3, 'shop.example', items, fixedNow, 'p11');
  const rows = db3.prepare("SELECT product_id FROM review_set WHERE domain = 'shop.example'").all() as { product_id: string }[];
  assert.ok(rows.length <= 11, `expected <= 11 review_set rows, got ${rows.length}`);
  assert.ok(rows.some((r) => r.product_id === 'p11'));
  assert.ok(!rows.some((r) => r.product_id === 'p12'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { checkReviews, reviewSeries, storeReviewCounts } from '../src/server/reviews.ts';
import { checkShop } from '../src/server/shopspy/check.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const SUB = 'dd2481cc-501c-4fcf-965b-37696229c8b9';
const OKENDO_PAGE = `<html><script type="application/json" id="oke-reviews-settings">{"subscriberId":"${SUB}"}</script><p>"reviewCount": 900</p></html>`;

function product(id: string, createdAt = '2024-01-01T00:00:00Z'): ShopProduct {
  return {
    id, title: `Product ${id}`, handle: `p-${id}`, url: `https://shop.example/products/p-${id}`, imageUrl: null, productType: '',
    vendor: '', price: 30, compareAtPrice: null, available: true, createdAt, publishedAt: null,
  };
}
function fetched(products: ShopProduct[], over: Partial<FetchedShop> = {}): FetchedShop {
  return {
    domain: 'shop.example', url: 'https://shop.example/',
    home: { name: 'Shop', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
    country: 'US', products, productsTruncated: false, ranks: [], notes: [], ...over,
  };
}
function setup(tracked = true) {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const products = [product('1', '2022-01-01T00:00:00Z'), product('2')];
  shops.saveCheck(fetched(products), new Date('2026-10-01T00:00:00Z'));
  if (tracked) shops.setTracked('shop.example', true);
  return { db, shops, products };
}
type Routes = Record<string, { status?: number; body: string }>;
function fake(routes: Routes, storeRobots = 'User-agent: *\nDisallow: /checkout') {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    if (url === 'https://shop.example/robots.txt') return { status: 200, contentType: 'text/plain', body: storeRobots, finalUrl: url };
    if (url.endsWith('/robots.txt')) return { status: 404, contentType: 'text/plain', body: '', finalUrl: url };
    const hit = routes[url] ?? { status: 404, body: '' };
    return { status: hit.status ?? 200, contentType: 'application/json', body: hit.body, finalUrl: url };
  };
  return { fetcher, calls };
}
const okendoRoutes: Routes = {
  'https://shop.example/products/p-1': { body: OKENDO_PAGE },
  [`https://api.okendo.io/v1/stores/${SUB}/products/shopify-1/review_aggregate`]: { body: fixture('okendo-product.json') },
  [`https://api.okendo.io/v1/stores/${SUB}/products/shopify-2/review_aggregate`]: { body: fixture('okendo-product.json').replace('"ratingAndReviewCount": 13195', '"ratingAndReviewCount": 40') },
  [`https://api.okendo.io/v1/stores/${SUB}/review_aggregate`]: { body: fixture('okendo-store.json') },
};
const NOW = () => new Date('2026-10-22T10:00:00Z');

test('tracking stores platform counts with their source', async () => {
  const { db, shops, products } = setup();
  const { fetcher } = fake(okendoRoutes);
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  const rows = db.prepare('SELECT product_id, count, source FROM review_counts ORDER BY product_id').all() as { product_id: string; count: number; source: string }[];
  assert.deepEqual(rows.map((r) => [r.product_id, r.count, r.source]), [['1', 13195, 'okendo'], ['2', 40, 'okendo']]);
  const store = db.prepare('SELECT count, source FROM store_review_counts').get() as { count: number; source: string };
  assert.deepEqual([store.count, store.source], [16416, 'okendo']);
  const report = shops.getReport('shop.example')!;
  assert.equal(report.reviewPlatforms.hero?.count, 13195);
  assert.equal(report.reviewPlatforms.found?.product?.source, 'okendo');
  assert.equal(report.reviews?.source, 'Okendo');
  assert.equal(report.reviewsUnavailable, null);
});

test('page-only counts are never stored', async () => {
  const { db, shops, products } = setup();
  const { fetcher } = fake({ 'https://shop.example/products/p-1': { body: '<p>"reviewCount": 900 · 4.9 stars from 900 reviews</p>' } });
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM review_counts').get() as { n: number }).n, 0);
  assert.match(shops.getReport('shop.example')!.reviewsUnavailable ?? '', /No review platform found/);
});

test('platforms named but not readable say so', async () => {
  const { shops, products } = setup();
  const { fetcher } = fake({ 'https://shop.example/products/p-1': { body: '<script src="https://staticw2.yotpo.com/a/widget.js"></script>' } });
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  assert.match(shops.getReport('shop.example')!.reviewsUnavailable ?? '', /Yotpo — not readable yet/);
});

test('reviews are read once per day', async () => {
  const { shops, products } = setup();
  const { fetcher, calls } = fake(okendoRoutes);
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  const before = calls.length;
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: () => new Date('2026-10-22T20:00:00Z') });
  assert.equal(calls.length, before);
});

test('blocked product pages still get platform counts', async () => {
  const { db, shops, products } = setup();
  db.prepare('UPDATE shops SET review_platforms = $p').run({ p: JSON.stringify({ product: { source: 'okendo', key: SUB }, trustpilot: null, unreadable: [] }) });
  const { fetcher, calls } = fake(okendoRoutes, 'User-agent: *\nDisallow: /products');
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  assert.ok(!calls.some((u) => u === 'https://shop.example/products/p-1'));
  assert.equal(shops.getReport('shop.example')!.reviewPlatforms.hero?.count, 13195);
  assert.match(shops.getReport('shop.example')!.reviewsUnavailable ?? '', /Product pages are blocked; counts come from Okendo/);
});

test('the homepage platform is saved on a check and untracked shops read the hero only', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const products = [product('1', '2022-01-01T00:00:00Z'), product('2')];
  const { fetcher, calls } = fake(okendoRoutes);
  const reviews = (domain: string, ps: ShopProduct[]) => checkReviews(domain, ps, { shops, fetcher, pauseMs: 0, now: NOW });
  await checkShop('shop.example', {
    shops, reviews, waitForExtras: true, now: NOW,
    lookup: async () => fetched(products, { reviewPlatforms: { product: { source: 'okendo', key: SUB }, trustpilot: null, unreadable: [] } }),
  });
  assert.ok(!calls.some((u) => u === 'https://shop.example/products/p-1'), 'platform known from the homepage');
  assert.equal(calls.filter((c) => c.includes('/products/shopify-')).length, 1, 'untracked: hero only');
  assert.equal(shops.getReport('shop.example')!.reviewPlatforms.hero?.count, 13195);
});

test('series ignores unsourced rows and falls back to store totals', () => {
  const { db } = setup();
  db.prepare("INSERT INTO review_counts (domain, product_id, date, count) VALUES ('shop.example', '1', '2026-10-01', 999)").run();
  assert.equal(reviewSeries(db, 'shop.example'), null);
  const add = (date: string, count: number) =>
    db.prepare("INSERT INTO store_review_counts (domain, date, source, count) VALUES ('shop.example', $date, 'trustpilot', $count)").run({ date, count });
  add('2026-10-01', 100);
  add('2026-10-20', 130);
  const s = reviewSeries(db, 'shop.example')!;
  assert.equal(s.total, 130);
  assert.equal(s.source, 'Trustpilot (whole store)');
});

test('scorecard reviews say where they come from', async () => {
  const { shops, products, db } = setup();
  const { fetcher } = fake(okendoRoutes);
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: () => new Date('2026-09-22T10:00:00Z') });
  db.prepare("UPDATE shops SET reviews_read_on = NULL").run();
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  const reviews = shops.getReport('shop.example', NOW())!.scorecard.signals.find((s) => s.id === 'reviews')!;
  assert.ok(reviews.reason.includes('via Okendo'), reviews.reason);
});

test('migration 14', () => {
  const db = openDatabase(':memory:');
  assert.ok((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version >= 14);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'store_review_counts'").get());
});

test('a store that hides its products still gets a review-platform answer', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const { fetcher } = fake({});
  const reviews = (domain: string, ps: ShopProduct[]) => checkReviews(domain, ps, { shops, fetcher, pauseMs: 0, now: NOW });
  await checkShop('shop.example', { shops, reviews, waitForExtras: true, now: NOW, lookup: async () => fetched([], { products: null }) });
  assert.match(shops.getReport('shop.example')!.reviewsUnavailable ?? '', /No review platform found/);
});

test('a TrustBox on the homepage does not hide Okendo on the product page', async () => {
  const { db, shops, products } = setup(false);
  db.prepare('UPDATE shops SET review_platforms = $p').run({ p: JSON.stringify({ product: null, trustpilot: { unit: 'u1', template: 't1' }, unreadable: [] }) });
  const { fetcher } = fake(okendoRoutes);
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: NOW });
  const p = shops.getReport('shop.example')!.reviewPlatforms;
  assert.equal(p.found?.product?.source, 'okendo');
  assert.equal(p.found?.trustpilot?.unit, 'u1');
  assert.equal(p.hero?.count, 13195);
});

test('a platform that keeps failing is read once a day and forgotten after 3 days', async () => {
  const { db, shops, products } = setup(false);
  db.prepare('UPDATE shops SET review_platforms = $p').run({ p: JSON.stringify({ product: { source: 'okendo', key: SUB }, trustpilot: null, unreadable: [] }) });
  const { fetcher, calls } = fake({ 'https://shop.example/products/p-1': { body: '<p>plain page</p>' } });
  const day = (d: number) => () => new Date(`2026-10-${20 + d}T10:00:00Z`);
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: day(0) });
  assert.match(shops.getReport('shop.example')!.reviewsUnavailable ?? '', /could not be read today/);
  const before = calls.length;
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: () => new Date('2026-10-20T20:00:00Z') });
  assert.equal(calls.length, before, 'marked read for the day');
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: day(1) });
  await checkReviews('shop.example', products, { shops, fetcher, pauseMs: 0, now: day(2) });
  assert.equal(shops.getReport('shop.example')!.reviewPlatforms.found?.product ?? null, null, 'forgotten so detection runs again');
});

test('a source change is not growth', () => {
  const { db } = setup();
  const rd = (count: number, source: 'okendo' | 'judgeme') => ({ source, count, rating: null, fiveShare: null, lowShare: null, asOf: null });
  storeReviewCounts(db, 'shop.example', '2026-09-20', new Map([['1', rd(100, 'judgeme')]]));
  storeReviewCounts(db, 'shop.example', '2026-10-20', new Map([['1', rd(5000, 'okendo')]]));
  const s = reviewSeries(db, 'shop.example')!;
  assert.equal(s.growth30d, 0);
  assert.equal(s.setChanged, true);
});

test('the scorecard compares counts from one platform only', () => {
  const { db, shops } = setup();
  const rd = (count: number, source: 'okendo' | 'judgeme') => ({ source, count, rating: null, fiveShare: null, lowShare: null, asOf: null });
  storeReviewCounts(db, 'shop.example', '2026-09-25', new Map([['1', rd(100, 'judgeme')]]));
  storeReviewCounts(db, 'shop.example', '2026-10-20', new Map([['1', rd(5000, 'okendo')]]));
  const s = shops.getReport('shop.example', NOW())!.scorecard.signals.find((x) => x.id === 'reviews')!;
  assert.equal(s.score, null, s.reason);
});

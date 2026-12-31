import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { readOffers } from '../src/server/offers/read-offers.ts';
import { ensureReviewSet, reviewSeries, storeReviewCounts } from '../src/server/reviews.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const rd = (count: number) => ({ source: 'okendo' as const, count, rating: null, fiveShare: null, lowShare: null, asOf: null });

function product(id: string, createdAt = '2025-01-01T00:00:00.000Z'): ShopProduct {
  return {
    id, title: `Product ${id}`, handle: `p-${id}`, url: `https://shop.example/products/p-${id}`, imageUrl: null, productType: '',
    vendor: '', price: 30, compareAtPrice: null, available: true, createdAt, publishedAt: null,
  };
}
function fetched(products: ShopProduct[]): FetchedShop {
  return {
    domain: 'shop.example', url: 'https://shop.example/',
    home: { name: 'Shop', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
    country: 'US', products, productsTruncated: false, ranks: [], notes: [],
  };
}

test('the shop report has a scorecard', () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  shops.saveCheck(fetched([product('1'), product('2')]), new Date());
  const s = shops.getReport('shop.example')!.scorecard;
  assert.equal(s.signals.length, 5);
  assert.ok(s.hero);
  assert.equal(s.hero.how, 'oldest product');
});

test('hero pick stored and cleared', () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  shops.saveCheck(fetched([product('1'), product('2')]), new Date());
  shops.setHero('shop.example', '2');
  assert.deepEqual([shops.getReport('shop.example')!.scorecard.hero?.id, shops.getReport('shop.example')!.scorecard.hero?.how], ['2', 'your pick']);
  shops.setHero('shop.example', null);
  assert.notEqual(shops.getReport('shop.example')!.scorecard.hero?.how, 'your pick');
});

test('PATCH hero', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched([product('1'), product('2')]), new Date());
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops } });
  const patch = (hero: unknown) =>
    app.request('/api/shops/shop.example', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hero }) });
  const ok = await patch('2');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).scorecard.hero.id, '2');
  assert.equal((await patch('nope')).status, 400);
  assert.equal((await patch(5)).status, 400);
  assert.equal((await patch(null)).status, 200);
});

test('offers reader reads the hero first', async () => {
  const products = Array.from({ length: 40 }, (_, i) => product(String(i), `2026-0${1 + (i % 9)}-${String(10 + (i % 18)).padStart(2, '0')}T00:00:00Z`));
  products[39] = product('hero', '2020-01-01T00:00:00Z');
  const seen: string[] = [];
  const fetcher: Fetcher = async (url) => {
    seen.push(url);
    return { status: 404, contentType: 'text/html', body: '', finalUrl: url };
  };
  await readOffers('https://shop.example', products, { fetcher, allowed: () => true, pauseMs: 0, first: 'hero' });
  assert.equal(seen[0], 'https://shop.example/products/p-hero.js');
  assert.equal(seen.length, 30);
});

test('review set includes the hero', () => {
  const db = openDatabase(':memory:');
  const products = Array.from({ length: 15 }, (_, i) => product(String(i)));
  createShopsRepo(db).saveCheck(fetched(products), new Date());
  ensureReviewSet(db, 'shop.example', products);
  const set = ensureReviewSet(db, 'shop.example', products, new Date(), '14');
  assert.equal(set.length, 11);
  assert.ok(set.some((p) => p.id === '14'));
  assert.equal(ensureReviewSet(db, 'shop.example', products, new Date(), '14').length, 11);
});

test('offer changes in the last 90 days are counted', () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched([product('1')]), new Date());
  const add = (at: string) =>
    db.prepare(
      `INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url) VALUES ('shop.example', $at, 'offer_change', '1', 'P', 'u')`,
    ).run({ at });
  add(new Date(Date.now() - 10 * 86_400_000).toISOString());
  add(new Date(Date.now() - 100 * 86_400_000).toISOString());
  assert.equal(shops.getReport('shop.example')!.scorecard.offerChanges90d, 1);
});

test('migration 13', () => {
  const db = openDatabase(':memory:');
  assert.ok((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version >= 13);
  assert.ok((db.prepare('PRAGMA table_info(shops)').all() as { name: string }[]).some((c) => c.name === 'hero_product_id'));
});

test('the hero row does not mark the review set as changed, and only one hero row is kept', () => {
  const db = openDatabase(':memory:');
  const products = Array.from({ length: 15 }, (_, i) => product(String(i)));
  createShopsRepo(db).saveCheck(fetched(products), new Date());
  ensureReviewSet(db, 'shop.example', products, new Date('2026-09-01T00:00:00Z'));
  storeReviewCounts(db, 'shop.example', '2026-09-02', new Map([['0', rd(10)]]));
  ensureReviewSet(db, 'shop.example', products, new Date('2026-10-01T00:00:00Z'), '13');
  storeReviewCounts(db, 'shop.example', '2026-10-02', new Map([['0', rd(12)]]));
  assert.equal(reviewSeries(db, 'shop.example')?.setChanged, false);
  const set = ensureReviewSet(db, 'shop.example', products, new Date('2026-10-05T00:00:00Z'), '14');
  assert.equal(set.length, 11);
  assert.ok(set.some((p) => p.id === '14') && !set.some((p) => p.id === '13'));
});

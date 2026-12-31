import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterLibrary, libraryCsv, toLibraryRow, type LibraryRow } from '../src/shared/library.ts';
import type { ProductOffer, ShopReport } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-21T10:00:00Z');

function report(over: Partial<ShopReport> = {}): ShopReport {
  return {
    domain: 'calmpaws.example', url: 'https://calmpaws.example/', name: 'Calm Paws', description: null, imageUrl: null,
    isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', country: 'US', socials: {}, tech: [],
    productsAvailable: true, productsTruncated: false, products: [],
    stats: { productCount: 40, newLast30d: 2, newLast90d: 5, minPrice: 10, maxPrice: 50, medianPrice: 25, onSaleShare: 0, inStockShare: 1 },
    launchesByMonth: [], ranks: [], changes: [], previousCheckAt: null, checkedAt: '2026-10-20T10:00:00Z', tracked: false,
    niche: null, lastError: null, offers: null, reviews: null, reviewsUnavailable: null, policies: null, age: null, bestSellers: null, bestSellersRead: false, notes: [], scorecard: { score: null, basedOn: 0, total: 5, hero: null, heroNote: null, signals: [], offerChanges90d: 0 }, mine: false, reviewPlatforms: { found: null, hero: null, store: null, trustpilot: null, shapeWarning: false },
    ...over,
  };
}

const offer = (over: Partial<ProductOffer>): ProductOffer => ({
  productId: '1', title: 'Chews', url: 'https://x/products/chews', tiers: [], subscriptions: [], guarantee: null,
  freeGift: null, freeShipping: null, trial: null, pack: null, unitPrice: null, ...over,
});

function row(over: Partial<LibraryRow>): LibraryRow {
  return {
    domain: 'a.example', name: 'A', niche: null, country: 'US', currency: 'USD', productsAvailable: true, productCount: 40,
    new30d: 0, new90d: 0, medianPrice: 25, medianUsd: 25, rank: null, reviewGrowth30d: null, offersRead: true, bundles: false,
    subscriptions: false, apps: [], age: null, tracked: false, checkedAt: '2026-10-20T10:00:00Z',
    momentum: null, momentumBasedOn: 0, hero: null, ...over,
  };
}

const ALL = { key: 'name' as const, desc: false };
const domains = (r: { rows: LibraryRow[] }) => r.rows.map((x) => x.domain);

test('a row carries the numbers My shops shows', () => {
  const r = toLibraryRow(
    report({
      currency: 'EUR',
      stats: { ...report().stats, medianPrice: 24 },
      tech: [{ name: 'Klaviyo', category: 'Email & SMS' }, { name: 'Judge.me', category: 'Reviews' }, { name: 'Klaviyo', category: 'Email & SMS' }],
      offers: { readAt: '', headline: '', unavailableReason: null, products: [offer({ tiers: [{ label: '1', quantity: 1 } as never, { label: '3', quantity: 3 } as never, { label: '6', quantity: 6 } as never] })] },
    }),
    { EUR: 1, USD: 1.1 },
  );
  assert.equal(r.medianPrice, 24);
  assert.equal(r.medianUsd, 26.4);
  assert.equal(r.bundles, true);
  assert.equal(r.subscriptions, false);
  assert.equal(r.offersRead, true);
  assert.deepEqual(r.apps, ['Judge.me', 'Klaviyo']);
  assert.equal(toLibraryRow(report({ currency: 'EUR' }), null).medianUsd, null);
  assert.equal(toLibraryRow(report(), null).medianUsd, 25, 'USD needs no rates');
});

test('filters by niche, country, tracked, product count and rank', () => {
  const rows = [
    row({ domain: 'a', name: 'A', niche: 2, country: 'GB', tracked: true, productCount: 30, rank: 50_000 }),
    row({ domain: 'b', name: 'B', niche: 1, country: 'US', productCount: 120, rank: 300_000 }),
    row({ domain: 'c', name: 'C', niche: null, country: null, productCount: 500, rank: null }),
  ];
  assert.deepEqual(domains(filterLibrary(rows, { niche: 2 }, ALL, NOW)), ['a']);
  assert.deepEqual(domains(filterLibrary(rows, { niche: 'none' }, ALL, NOW)), ['c']);
  assert.deepEqual(domains(filterLibrary(rows, { country: 'unknown' }, ALL, NOW)), ['c']);
  assert.deepEqual(domains(filterLibrary(rows, { country: 'US' }, ALL, NOW)), ['b']);
  assert.deepEqual(domains(filterLibrary(rows, { tracked: true }, ALL, NOW)), ['a']);
  assert.deepEqual(domains(filterLibrary(rows, { products: '50to200' }, ALL, NOW)), ['b']);
  assert.deepEqual(domains(filterLibrary(rows, { products: 'gt200' }, ALL, NOW)), ['c']);
  assert.deepEqual(domains(filterLibrary(rows, { rank: 'top100k' }, ALL, NOW)), ['a']);
  assert.deepEqual(domains(filterLibrary(rows, { rank: 'top500k' }, ALL, NOW)), ['a', 'b']);
  assert.deepEqual(domains(filterLibrary(rows, { rank: 'unranked' }, ALL, NOW)), ['c']);
  assert.deepEqual(domains(filterLibrary(rows, { q: 'b' }, ALL, NOW)), ['b']);
});

test('price filter uses dollars and says who was left out', () => {
  const rows = [row({ domain: 'cheap', medianUsd: 15 }), row({ domain: 'mid', medianUsd: 30 }), row({ domain: 'eur', medianUsd: null, medianPrice: 12, currency: 'EUR' })];
  const res = filterLibrary(rows, { price: 'lt20' }, ALL, NOW);
  assert.deepEqual(domains(res), ['cheap']);
  assert.deepEqual(res.leftOut, [{ reason: 'no price in dollars', count: 1 }]);
});

test('offer, launch and age filters leave out rows without that data', () => {
  const rows = [
    row({ domain: 'b1', bundles: true, new30d: 3, age: { registeredAt: '2026-03-10', firstArchivedAt: null } }),
    row({ domain: 'b2', offersRead: false, productsAvailable: false }),
    row({ domain: 'b3', bundles: false, age: { registeredAt: '2015-01-01', firstArchivedAt: null } }),
  ];
  const bundles = filterLibrary(rows, { bundles: true }, ALL, NOW);
  assert.deepEqual(domains(bundles), ['b1']);
  assert.deepEqual(bundles.leftOut, [{ reason: 'offers not read yet', count: 1 }]);
  const fresh = filterLibrary(rows, { newStore: true }, ALL, NOW);
  assert.deepEqual(domains(fresh), ['b1']);
  assert.deepEqual(fresh.leftOut, [{ reason: 'age not known yet', count: 1 }]);
  const launched = filterLibrary(rows, { launched: 30 }, ALL, NOW);
  assert.deepEqual(domains(launched), ['b1']);
  assert.deepEqual(launched.leftOut, [{ reason: 'no product list', count: 1 }]);
});

test('a store without a product list is shown, and sorting keeps nulls last', () => {
  const rows = [row({ domain: 'r2', name: 'R2', rank: 2000 }), row({ domain: 'none', name: 'N', productsAvailable: false, country: null, rank: null }), row({ domain: 'r1', name: 'R1', rank: 1000 })];
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'rank', desc: false }, NOW)), ['r1', 'r2', 'none']);
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'rank', desc: true }, NOW)), ['r2', 'r1', 'none']);
  assert.equal(filterLibrary(rows, {}, ALL, NOW).leftOut.length, 0);
});

test('a chosen country leaves out stores whose country is not known, and says so', () => {
  const rows = [row({ domain: 'us', country: 'US' }), row({ domain: 'gb', country: 'GB' }), row({ domain: 'nocountry', country: null })];
  const res = filterLibrary(rows, { country: 'US' }, ALL, NOW);
  assert.deepEqual(domains(res), ['us']);
  assert.deepEqual(res.leftOut, [{ reason: 'country not known', count: 1 }]);
});

test('stores without a product list sort last by product count and launches', () => {
  const rows = [row({ domain: 'small', name: 'S', productCount: 5 }), row({ domain: 'none', name: 'N', productsAvailable: false, productCount: 0 }), row({ domain: 'big', name: 'B', productCount: 90 })];
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'productCount', desc: false }, NOW)), ['small', 'big', 'none']);
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'new30d', desc: true }, NOW)).at(-1), 'none');
});

test('momentum column: from the scorecard, sorted with blanks last', () => {
  const sc = (score: number | null, basedOn: number) => ({
    score, basedOn, total: 5, heroNote: null, signals: [], offerChanges90d: 0,
    hero: { id: '1', title: 'Hero Chews', price: 30, imageUrl: null, url: '', how: 'oldest product' as const },
  });
  const r = toLibraryRow(report({ scorecard: sc(64, 3) }), null);
  assert.deepEqual([r.momentum, r.momentumBasedOn, r.hero], [64, 3, 'Hero Chews']);
  const rows = [row({ domain: 'a', name: 'A', momentum: 40 }), row({ domain: 'b', name: 'B', momentum: null }), row({ domain: 'c', name: 'C', momentum: 90 })];
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'momentum', desc: true }, NOW)), ['c', 'a', 'b']);
  assert.deepEqual(domains(filterLibrary(rows, {}, { key: 'momentum', desc: false }, NOW)), ['a', 'c', 'b']);
});

test('My shops CSV', () => {
  const csv = libraryCsv([row({ domain: 'a.example', name: 'A, Inc', momentum: 64, momentumBasedOn: 3, hero: 'Hero Chews', rank: 1200 })]);
  const [head, line] = csv.split('\r\n');
  assert.equal(head, 'Store,Domain,Niche,Country,Products,New in 90 days,Median ≈ $,Traffic rank,Momentum,Signals,Hero product');
  assert.ok(line.startsWith('"A, Inc",a.example,'), line);
  assert.ok(line.endsWith(',1200,64,3 of 5,Hero Chews'), line);
});

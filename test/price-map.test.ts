import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { buildPriceMap } from '../src/server/price-map.ts';
import { matchesKeyword, priceSummary, type PriceRow } from '../src/shared/price-map.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

type V = { id: string; title: string; price: number | null };
function product(id: string, title: string, price: number | null, variants: V[] | undefined): ShopProduct {
  return {
    id, title, handle: id, url: `https://x/products/${id}`, imageUrl: null, productType: '', vendor: '', price, compareAtPrice: null,
    available: true, createdAt: null, publishedAt: null,
    variants: variants?.map((v) => ({ ...v, available: true })),
  };
}
function shop(domain: string, currency: string, products: ShopProduct[], bestSellers?: FetchedShop['bestSellers']): FetchedShop {
  return {
    domain, url: `https://${domain}/`,
    home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency, socials: {}, tech: [] },
    country: 'US', products, productsTruncated: false, ranks: [], notes: [], bestSellers,
  };
}
const RATES = { EUR: 1, USD: 1.1 };

test('keyword matching with minus words', () => {
  assert.equal(matchesKeyword('Hip & Joint Soft Chews', 'joint chews'), true);
  assert.equal(matchesKeyword('Hip & Joint Soft Chews', 'chews joint'), true);
  assert.equal(matchesKeyword('Collagen Powder', 'collagen -powder'), false);
  assert.equal(matchesKeyword('Collagen Capsules', 'collagen -powder'), true);
  assert.equal(matchesKeyword('Collagen Powder', '-powder'), false);
  assert.equal(matchesKeyword('Collagen Powder', ''), false);
});

test('per-unit prices per tab, in dollars', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(shop('a.example', 'USD', [product('1', 'Joint Chews', 30, [{ id: '11', title: '60 Chews', price: 30 }, { id: '12', title: '120 Chews', price: 50 }])]), new Date());
  repo.saveCheck(shop('b.example', 'EUR', [product('2', 'Joint Soft Chews 90 chews', 36, [{ id: '21', title: 'Default Title', price: 36 }])]), new Date());
  const map = buildPriceMap(db, { keyword: 'joint chews', niche: null, domains: [], inStock: false, eurRates: RATES });
  const chew = map.tabs.find((t) => t.tab === 'chew')!;
  // Sorted by price in dollars: a's $0.42 per chew is cheaper than b's 0.40 EUR ($0.44).
  assert.deepEqual(chew.rows.map((r) => [r.domain, Math.round(r.perUnit * 10000) / 10000]), [['a.example', 0.4167], ['b.example', 0.4], ['a.example', 0.5]]);
  assert.equal(chew.rows[0].perUnitUsd, 0.4167); // 4 decimals, so tiny per-unit prices keep their cents
  assert.equal(chew.rows[1].perUnitUsd, 0.44);
  assert.equal(chew.unitWord, 'per gummy');
  assert.equal(map.ratesAvailable, true);
  assert.deepEqual(map.olderStores, []);
});

test('flavour variants once; free items never cheapest; no size means per product', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(
    shop('a.example', 'USD', [
      product('1', 'Joint Chews 60 count', 25, [{ id: '11', title: 'Berry', price: 27 }, { id: '12', title: 'Lemon', price: 25 }]),
      product('2', 'Free Joint Chews Sample', 0, [{ id: '21', title: '10 chews', price: 0 }]),
      product('3', 'Joint Support Dog Bed', 89, [{ id: '31', title: 'Large / Grey', price: 89 }, { id: '32', title: 'Small / Grey', price: 59 }]),
    ]),
    new Date(),
  );
  const map = buildPriceMap(db, { keyword: 'joint', niche: null, domains: [], inStock: false, eurRates: null });
  const piece = map.tabs.find((t) => t.tab === 'piece')!;
  assert.deepEqual(piece.rows.map((r) => [r.productId, r.price]), [['1', 25]]);
  const perProduct = map.tabs.find((t) => t.tab === 'product')!;
  assert.deepEqual(perProduct.rows.map((r) => [r.productId, r.variant, r.price]), [['3', 'Small / Grey', 59], ['3', 'Large / Grey', 89]]);
  assert.ok(!map.tabs.some((t) => t.rows.some((r) => r.price <= 0)));
});

test('older data is used and marked until the store is refreshed', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(shop('old.example', 'USD', [product('1', 'Liver Detox 60 capsules', 30, undefined)]), new Date());
  const map = buildPriceMap(db, { keyword: 'liver', niche: null, domains: [], inStock: false, eurRates: null });
  const pill = map.tabs.find((t) => t.tab === 'pill')!;
  assert.equal(pill.rows[0].olderData, true);
  assert.equal(pill.rows[0].perUnit, 0.5);
  assert.deepEqual(map.olderStores, ['old.example']);
});

test('only chosen stores, in-stock filter and an empty keyword', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(shop('a.example', 'USD', [product('1', 'Liver 60 capsules', 30, [{ id: '1', title: 'Default Title', price: 30 }])]), new Date());
  const soldOut = product('2', 'Liver 90 capsules', 40, [{ id: '2', title: 'Default Title', price: 40 }]);
  repo.saveCheck(shop('b.example', 'USD', [{ ...soldOut, available: false, variants: soldOut.variants!.map((v) => ({ ...v, available: false })) }]), new Date());
  const only = buildPriceMap(db, { keyword: 'liver', niche: null, domains: ['b.example'], inStock: false, eurRates: null });
  assert.deepEqual(only.tabs.flatMap((t) => t.rows.map((r) => r.domain)), ['b.example']);
  const inStock = buildPriceMap(db, { keyword: 'liver', niche: null, domains: [], inStock: true, eurRates: null });
  assert.deepEqual(inStock.tabs.flatMap((t) => t.rows.map((r) => r.domain)), ['a.example']);
  const empty = buildPriceMap(db, { keyword: '  ', niche: null, domains: [], inStock: false, eurRates: null });
  assert.deepEqual(empty.tabs, []);
  assert.equal(empty.message, 'Type what product to compare.');
});

test('summary sentence names the unit and an empty range', () => {
  const rows = [0.3, 0.4, 0.42, 0.9, 1.0, 1.2].map((v) => ({ perUnitUsd: v }) as PriceRow);
  const s = priceSummary(rows, 'per capsule');
  assert.match(s, /Cheapest \$0\.30, most expensive \$1\.20 per capsule; median \$0\.66\./);
  assert.match(s, /Nobody sells between \$0\.42 and \$0\.90 per capsule\./);
  const even = [0.5, 0.52, 0.55, 0.57].map((v) => ({ perUnitUsd: v }) as PriceRow);
  assert.ok(!/Nobody sells/.test(priceSummary(even, 'per capsule')));
  assert.equal(priceSummary([], 'per capsule'), '');
});

test('best-seller place on rows', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(
    shop('a.example', 'USD', [product('7', 'Liver 60 capsules', 30, [{ id: '1', title: 'Default Title', price: 30 }])], [
      { handle: 'our-best-sellers', title: 'Our Best Sellers', productIds: ['5', '6', '7'] },
    ]),
    new Date(),
  );
  const row = buildPriceMap(db, { keyword: 'liver', niche: null, domains: [], inStock: false, eurRates: null }).tabs[0].rows[0];
  assert.deepEqual(row.bestSeller, { position: 3, list: 'Our Best Sellers' });
});

test('keyword words match from the start of a word', () => {
  assert.equal(matchesKeyword('Vitamin E Serum with Hyaluronic Acid', 'vitamin c serum'), false);
  assert.equal(matchesKeyword('Vitamin C Serum 30ml', 'vitamin c serum'), true);
  assert.equal(matchesKeyword('Bedding for dogs, education', 'cat bed'), false);
  assert.equal(matchesKeyword('Grass-fed Steak', 'tea'), false);
  assert.equal(matchesKeyword('Joint Chews', 'chew'), true);
});

test('tiny per-unit prices keep their cents and never become 0', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(shop('a.example', 'USD', [product('1', 'Toothpicks 1000 ct', 4, [{ id: '1', title: 'Default Title', price: 4 }])]), new Date());
  repo.saveCheck(shop('b.example', 'EUR', [product('2', 'Toothpicks 500 ct', 4, [{ id: '2', title: 'Default Title', price: 4 }])]), new Date());
  const rows = buildPriceMap(db, { keyword: 'toothpicks', niche: null, domains: [], inStock: false, eurRates: RATES }).tabs[0].rows;
  assert.deepEqual(rows.map((r) => r.perUnitUsd), [0.004, 0.0088]);
});

test('bare pack variants use the per pack tab, separate from real piece counts', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  repo.saveCheck(
    shop('a.example', 'USD', [
      product('1', 'Sleep Gummies', 39.95, [
        { id: '11', title: '1 Pack', price: 39.95 },
        { id: '12', title: '3 Pack', price: 89.85 },
      ]),
      product('2', 'Sleep Patches', 24, [{ id: '21', title: '60 pieces', price: 24 }]),
    ]),
    new Date(),
  );
  const map = buildPriceMap(db, { keyword: 'sleep', niche: null, domains: [], inStock: false, eurRates: null });
  const pack = map.tabs.find((t) => t.tab === 'pack')!;
  assert.ok(pack, 'expected a pack tab');
  assert.equal(pack.label, 'Per pack');
  assert.equal(pack.unitWord, 'per pack');
  assert.equal(pack.rows[0].perUnit, 29.95);
  assert.match(pack.summary, /per pack/);
  const piece = map.tabs.find((t) => t.tab === 'piece')!;
  assert.ok(piece, 'expected a piece tab');
  assert.equal(piece.unitWord, 'per piece');
  assert.equal(piece.rows[0].perUnit, 0.4);
});

test('very broad searches send a capped number of rows but summarise all of them', () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  const many = Array.from({ length: 1500 }, (_, i) => product(String(i), `Capsules ${i + 1} count`, 10 + i, [{ id: String(i), title: 'Default Title', price: 10 + i }]));
  repo.saveCheck(shop('a.example', 'USD', many), new Date());
  const tab = buildPriceMap(db, { keyword: 'capsules', niche: null, domains: [], inStock: false, eurRates: null }).tabs[0];
  assert.equal(tab.total, 1500);
  assert.ok(tab.rows.length <= 600);
  assert.equal(tab.rows[0].perUnitUsd, Math.min(...tab.rows.map((r) => r.perUnitUsd!)));
});

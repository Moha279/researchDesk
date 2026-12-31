import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterProducts, productTypes, vendors } from '../src/shared/product-filter.ts';
import type { ProductOffer, ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-21T10:00:00Z');

function p(id: string, over: Partial<ShopProduct> = {}): ShopProduct {
  return {
    id, title: `Product ${id}`, handle: `p-${id}`, url: `https://x/products/p-${id}`, imageUrl: null, productType: '', vendor: '',
    price: 10, compareAtPrice: null, available: true, createdAt: '2025-01-01T00:00:00Z', publishedAt: null, ...over,
  };
}

const offer = (productId: string, over: Partial<ProductOffer> = {}): ProductOffer => ({
  productId, title: '', url: '', tiers: [], subscriptions: [], guarantee: null, freeGift: null, freeShipping: null,
  trial: null, pack: null, unitPrice: null, ...over,
});

const ids = (r: { products: ShopProduct[] }) => r.products.map((x) => x.id);

test('price range, stock and sale', () => {
  const list = [p('a', { price: 10 }), p('b', { price: 25 }), p('c', { price: null }), p('d', { price: 60, compareAtPrice: 80 }), p('e', { price: 30, available: false })];
  assert.deepEqual(ids(filterProducts(list, null, { priceFrom: 20, priceTo: 50 }, NOW)), ['b', 'e']);
  assert.deepEqual(ids(filterProducts(list, null, { onSale: true }, NOW)), ['d']);
  assert.deepEqual(ids(filterProducts(list, null, { inStock: true }, NOW)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(filterProducts(list, null, { priceTo: 5 }, NOW)), []);
  assert.deepEqual(ids(filterProducts(list, null, { q: 'product b' }, NOW)), ['b']);
});

test('type, vendor and launched', () => {
  const list = [
    p('a', { productType: 'Chews', vendor: 'Calm', createdAt: '2026-10-10T00:00:00Z' }),
    p('b', { productType: 'Oil', vendor: 'Calm', createdAt: '2026-08-01T00:00:00Z' }),
    p('c', { productType: 'Chews', vendor: 'Other', createdAt: null }),
  ];
  assert.deepEqual(ids(filterProducts(list, null, { type: 'Chews' }, NOW)), ['a', 'c']);
  assert.deepEqual(ids(filterProducts(list, null, { vendor: 'Calm' }, NOW)), ['a', 'b']);
  assert.deepEqual(ids(filterProducts(list, null, { launched: 30 }, NOW)), ['a']);
  assert.deepEqual(ids(filterProducts(list, null, { launched: 90 }, NOW)), ['a', 'b']);
});

test('bundle filter leaves out products without offer data', () => {
  const list = [p('a'), p('b'), p('c')];
  const offers = [offer('a', { tiers: [{ label: '1', price: 10, quantity: 1, unitPrice: 10 }, { label: '3', price: 25, quantity: 3, unitPrice: 8.33 }] }), offer('b', { subscriptions: [{ label: 'Monthly', percent: 15 }] })];
  const bundles = filterProducts(list, offers, { bundle: true }, NOW);
  assert.deepEqual(ids(bundles), ['a']);
  assert.deepEqual(bundles.leftOut, [{ reason: 'offers not read for them', count: 1 }]);
  assert.deepEqual(ids(filterProducts(list, offers, { subscription: true }, NOW)), ['b']);
  assert.deepEqual(filterProducts(list, offers, {}, NOW).leftOut, []);
});

test('types and vendors lists', () => {
  const list = [p('a', { productType: 'Oil', vendor: 'B' }), p('b', { productType: '', vendor: 'A' }), p('c', { productType: 'Chews', vendor: 'A' })];
  assert.deepEqual(productTypes(list), ['Chews', 'Oil']);
  assert.deepEqual(vendors(list), ['A', 'B']);
});

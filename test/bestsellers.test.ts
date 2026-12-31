import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { lookupShop, type Fetcher } from '../src/server/shopspy/lookup.ts';
import { isBestSellerCollection, parseCollections } from '../src/server/shopspy/parse.ts';

const HOME = '<html><head><meta property="og:site_name" content="Calm Paws"><script>Shopify.shop = "calm-paws.myshopify.com";</script></head><body></body></html>';

function product(id: number, variants: { id: number; title: string; price: string }[]) {
  return { id, title: `Joint Chews ${id}`, handle: `p-${id}`, created_at: '2026-09-01T00:00:00Z', variants: variants.map((v) => ({ ...v, available: true })) };
}

function fakeStore(state: { products: object[]; robots?: string; collections?: object[]; lists?: Record<string, number[]> }) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const ok = (body: string, contentType = 'application/json') => ({ status: 200, contentType, body, finalUrl: url });
    const path = new URL(url).pathname;
    if (url === 'https://calmpaws.example/') return ok(HOME, 'text/html');
    if (path === '/robots.txt') return ok(state.robots ?? 'User-agent: *\nDisallow: /collections/*sort_by*', 'text/plain');
    if (url.includes('tranco-list.eu')) return ok(JSON.stringify({ ranks: [] }));
    if (path === '/meta.json') return ok(JSON.stringify({ currency: 'USD', country: 'US' }));
    if (path === '/collections.json') return ok(JSON.stringify({ collections: state.collections ?? [] }));
    const list = path.match(/^\/collections\/([^/]+)\/products\.json$/);
    if (list) return ok(JSON.stringify({ products: (state.lists?.[list[1]] ?? []).map((id) => ({ id, title: `P${id}`, handle: `p-${id}`, variants: [] })) }));
    const page = Number(new URL(url).searchParams.get('page'));
    return ok(JSON.stringify({ products: page === 1 ? state.products : [] }));
  };
  return { fetcher, calls };
}

const COLLECTIONS = [
  { handle: 'our-best-sellers', title: 'Our Best Sellers', products_count: 3 },
  { handle: 'best-for-warm-weather', title: 'Best for warm weather', products_count: 50 },
  { handle: 'mens-bestsellers', title: 'Mens Bestsellers', products_count: 9 },
  { handle: 'community-favorites', title: 'Community favorites', products_count: 80 },
];

test('best-seller collection names', () => {
  assert.equal(isBestSellerCollection({ handle: 'our-best-sellers', title: 'Our Best Sellers' }), true);
  assert.equal(isBestSellerCollection({ handle: 'top-sellers', title: 'Top Sellers' }), true);
  assert.equal(isBestSellerCollection({ handle: 'most-popular', title: 'Most Popular' }), true);
  assert.equal(isBestSellerCollection({ handle: 'bestseller', title: 'Bestseller' }), true);
  assert.equal(isBestSellerCollection({ handle: 'best-for-warm-weather', title: 'Best for warm weather' }), false);
  assert.equal(isBestSellerCollection({ handle: 'favorites-lois-y', title: 'Favorites of Lois Y' }), false);
  assert.deepEqual(parseCollections(JSON.stringify({ collections: COLLECTIONS })).map((c) => c.productsCount), [3, 50, 9, 80]);
  assert.deepEqual(parseCollections('<html>'), []);
});

test("best-seller lists are read from the store's own collections", async () => {
  const { fetcher, calls } = fakeStore({ products: [product(1, [])], collections: COLLECTIONS, lists: { 'our-best-sellers': [3, 1, 2], 'mens-bestsellers': [7, 8] } });
  const shop = await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 });
  // Only the largest list is read (spec: two small extra reads per check).
  assert.deepEqual(shop.bestSellers, [{ handle: 'mens-bestsellers', title: 'Mens Bestsellers', productIds: ['7', '8'] }]);
  assert.ok(!calls.some((u) => u.includes('best-for-warm-weather')));
  assert.ok(!calls.some((u) => u.includes('sort_by')));
});

test('robots.txt blocking collections means no best-seller reads', async () => {
  const { fetcher, calls } = fakeStore({ products: [product(1, [])], robots: 'User-agent: *\nDisallow: /collections', collections: COLLECTIONS });
  const shop = await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 });
  // Blocked counts as read with no list, so the shop page can say so.
  assert.deepEqual(shop.bestSellers, []);
  assert.ok(!calls.some((u) => new URL(u).pathname.startsWith('/collections')));
  const repo = createShopsRepo(openDatabase(':memory:'));
  const report = repo.saveCheck(shop, new Date());
  assert.equal(report.bestSellersRead, true);
  assert.equal(report.bestSellers, null);
});

test('variants are stored and replaced on the next check', async () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  const store = { products: [product(1, [{ id: 11, title: '60 Chews', price: '30.00' }, { id: 12, title: '120 Chews', price: '50.00' }])] };
  const { fetcher } = fakeStore(store);
  repo.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-01'));
  const variants = () => (db.prepare('SELECT variant_id, title, price FROM shop_variants ORDER BY variant_id').all() as { variant_id: string; title: string; price: number }[]).map((v) => [v.variant_id, v.title, v.price]);
  assert.deepEqual(variants(), [['11', '60 Chews', 30], ['12', '120 Chews', 50]]);
  store.products = [product(1, [{ id: 11, title: '60 Chews', price: '28.00' }])];
  repo.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-02'));
  assert.deepEqual(variants(), [['11', '60 Chews', 28]]);
});

test('each check adds a best-seller snapshot; the report shows the largest list', async () => {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  const state = { products: [product(1, []), product(2, [])], collections: COLLECTIONS.slice(0, 1), lists: { 'our-best-sellers': [2, 1] } };
  const { fetcher } = fakeStore(state);
  repo.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-01'));
  state.lists = { 'our-best-sellers': [1, 2] };
  const report = repo.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-02'));
  assert.equal((db.prepare('SELECT COUNT(DISTINCT checked_at) AS n FROM shop_bestsellers').get() as { n: number }).n, 2);
  assert.deepEqual(report.bestSellers, { handle: 'our-best-sellers', title: 'Our Best Sellers', size: 2, positions: { '1': 1, '2': 2 } });
  assert.equal(report.bestSellersRead, true);
  // A store with no best-seller collection says so.
  const none = fakeStore({ products: [product(1, [])], collections: [] });
  const r2 = createShopsRepo(openDatabase(':memory:')).saveCheck(await lookupShop('calmpaws.example', { fetcher: none.fetcher, pauseMs: 0 }), new Date());
  assert.equal(r2.bestSellersRead, true);
  assert.equal(r2.bestSellers, null);
});

test('robots.txt blocking says "no list"; a failed read clears an old list', async () => {
  const blocked = fakeStore({ products: [product(1, [])], robots: 'User-agent: *\nDisallow: /collections', collections: COLLECTIONS });
  const repo = createShopsRepo(openDatabase(':memory:'));
  const shop = await lookupShop('calmpaws.example', { fetcher: blocked.fetcher, pauseMs: 0 });
  assert.deepEqual(shop.bestSellers, []);
  const r = repo.saveCheck(shop, new Date('2026-10-01'));
  assert.equal(r.bestSellersRead, true);
  assert.equal(r.bestSellers, null);
  // A list read once, then a check where collections.json fails: the old list is no longer shown.
  const ok = fakeStore({ products: [product(1, [])], collections: COLLECTIONS.slice(0, 1), lists: { 'our-best-sellers': [1] } });
  repo.saveCheck(await lookupShop('calmpaws.example', { fetcher: ok.fetcher, pauseMs: 0 }), new Date('2026-10-02'));
  const failing: Fetcher = async (url) => (new URL(url).pathname === '/collections.json' ? { status: 503, contentType: 'text/plain', body: 'busy', finalUrl: url } : ok.fetcher(url));
  const after = repo.saveCheck(await lookupShop('calmpaws.example', { fetcher: failing, pauseMs: 0 }), new Date('2026-10-03'));
  assert.equal(after.bestSellersRead, false);
  assert.equal(after.bestSellers, null);
});

test('only the largest best-seller list is read (two extra reads per check)', async () => {
  const { fetcher, calls } = fakeStore({ products: [product(1, [])], collections: COLLECTIONS, lists: { 'our-best-sellers': [3], 'mens-bestsellers': [7] } });
  const shop = await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 });
  assert.deepEqual(shop.bestSellers!.map((l) => l.handle), ['mens-bestsellers']);
  assert.equal(calls.filter((u) => new URL(u).pathname.startsWith('/collections')).length, 2);
});

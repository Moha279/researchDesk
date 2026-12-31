import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { lookupShop, readRobots, type Fetcher } from '../src/server/shopspy/lookup.ts';

// The homepage shows the visitor's local currency (EUR); the store's base currency is USD.
const HOME = `<html><head><meta property="og:site_name" content="Calm Paws">
<script>Shopify.shop = "calm-paws.myshopify.com"; Shopify.currency = {"active":"EUR","rate":"0.9"};</script></head><body></body></html>`;

function product(id: number, price: string, created = '2026-09-01T00:00:00Z') {
  return { id, title: `Product ${id}`, handle: `p-${id}`, created_at: created, variants: [{ price, available: true }] };
}

/** A fake store. `products` can be swapped between checks to simulate changes. */
function fakeStore(state: { products: object[]; robots?: string; ranks?: object[]; home?: string }) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const ok = (body: string, contentType = 'application/json') => ({ status: 200, contentType, body, finalUrl: url });
    if (url === 'https://calmpaws.example/') return ok(state.home ?? HOME, 'text/html');
    if (url.endsWith('/robots.txt')) return ok(state.robots ?? 'User-agent: *\nDisallow: /checkout', 'text/plain');
    if (url.includes('tranco-list.eu')) return ok(JSON.stringify({ ranks: state.ranks ?? [] }));
    if (url.endsWith('/meta.json')) return ok(JSON.stringify({ currency: 'USD', country: 'US' }));
    const page = Number(new URL(url).searchParams.get('page'));
    return ok(JSON.stringify({ products: page === 1 ? state.products : [] }));
  };
  return { fetcher, calls };
}

test('first lookup stores the baseline; later lookups report launches, removals and price moves', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  const store = { products: [product(1, '20.00'), product(2, '30.00'), product(3, '40.00')] };
  const { fetcher } = fakeStore(store);

  const first = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-01T00:00:00Z'));
  assert.equal(first.name, 'Calm Paws');
  assert.equal(first.currency, 'USD');
  assert.equal(first.country, 'US');
  assert.equal(first.stats.productCount, 3);
  assert.deepEqual(first.changes, []);
  assert.equal(first.previousCheckAt, null);

  store.products = [product(1, '20.00'), product(2, '25.00'), product(4, '50.00', '2026-10-01T12:00:00Z')];
  const second = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-02T00:00:00Z'));

  assert.equal(second.stats.productCount, 3);
  assert.deepEqual(
    second.changes.map((c) => [c.kind, c.productId, c.oldPrice ?? null, c.newPrice ?? null]),
    [
      ['new', '4', null, 50],
      ['price', '2', 30, 25],
      ['removed', '3', 40, null],
    ],
  );
  assert.equal(second.previousCheckAt, '2026-10-01T00:00:00.000Z');
  assert.equal(second.products[0].id, '4'); // newest first
});

test('robots.txt can forbid the product list', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  const { fetcher, calls } = fakeStore({ products: [product(1, '10')], robots: 'User-agent: *\nDisallow: /products' });
  const report = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date());
  assert.equal(report.productsAvailable, false);
  assert.ok(report.notes.some((n) => n.includes('robots.txt')));
  assert.ok(!calls.some((u) => u.includes('products.json')));
});

test('non-Shopify sites still give a report without products', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  const { fetcher } = fakeStore({ products: [], home: '<html><title>Big Store</title></html>' });
  const report = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date());
  assert.equal(report.isShopify, false);
  assert.equal(report.productsAvailable, false);
  assert.equal(report.name, 'Big Store');
});

test('Tranco ranks are stored and kept across checks', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  const store = {
    products: [product(1, '10')],
    ranks: [
      { date: '2026-10-02', rank: 9000 },
      { date: '2026-10-01', rank: 9500 },
    ],
  };
  const { fetcher } = fakeStore(store);
  shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-02T00:00:00Z'));
  store.ranks = [{ date: '2026-10-03', rank: 8000 }];
  const report = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-03T00:00:00Z'));
  assert.deepEqual(report.ranks.map((r) => r.rank), [9500, 9000, 8000]);
  assert.equal(shops.listShops()[0].latestRank, 8000);
});

test('a site that cannot be reached gives a readable error', async () => {
  const fetcher: Fetcher = async () => {
    throw new Error('getaddrinfo ENOTFOUND');
  };
  await assert.rejects(lookupShop('nope.example', { fetcher }), /Could not reach nope\.example/);
});

test('tracking and due shops', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  const { fetcher } = fakeStore({ products: [product(1, '10')] });
  shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date('2026-10-01T00:00:00Z'));
  assert.deepEqual(shops.trackedDue(new Date('2026-10-03T00:00:00Z'), 86_400_000), []);
  shops.setTracked('calmpaws.example', true);
  assert.deepEqual(shops.trackedDue(new Date('2026-10-03T00:00:00Z'), 86_400_000), ['calmpaws.example']);
  assert.deepEqual(shops.trackedDue(new Date('2026-10-01T12:00:00Z'), 86_400_000), []);
  assert.deepEqual(shops.searchShops('calm').map((s) => s.domain), ['calmpaws.example']);
});

test('a robots.txt server error means read nothing else this time', async () => {
  const { fetcher: base } = fakeStore({ products: [product(1, '10')] });
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    if (url.endsWith('/robots.txt')) return { status: 503, contentType: 'text/plain', body: 'busy', finalUrl: url };
    return base(url);
  };
  const shops = createShopsRepo(openDatabase(':memory:'));
  const report = shops.saveCheck(await lookupShop('calmpaws.example', { fetcher, pauseMs: 0 }), new Date());
  assert.equal(report.productsAvailable, false);
  assert.ok(report.notes.some((n) => n.includes('could not be read')));
  assert.ok(!calls.some((u) => u.includes('products.json') || u.includes('meta.json')));
});

test('readRobots: missing file allows all, server error or no answer allows nothing', async () => {
  const answer = (status: number): Fetcher => async (url) => ({ status, contentType: 'text/plain', body: '', finalUrl: url });
  assert.equal((await readRobots(answer(404), 'https://a.example')).allowed('/products.json'), true);
  const down = await readRobots(answer(500), 'https://a.example');
  assert.equal(down.allowed('/products.json'), false);
  assert.equal(down.unreachable, true);
  const offline = await readRobots(async () => {
    throw new Error('offline');
  }, 'https://a.example');
  assert.equal(offline.unreachable, true);
});

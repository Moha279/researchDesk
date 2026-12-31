import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/server/db.ts';
import { createRepo, NotFoundError, ValidationError } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { ResponseTooLargeError, type Fetcher, type FetchResponse } from '../src/server/shopspy/lookup.ts';
import { readTeardown } from '../src/server/teardown/read-page.ts';
import { createTeardownRepo } from '../src/server/teardown/teardown-repo.ts';
import { teardownGroupScores, type TeardownResult } from '../src/shared/teardown.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const ROBOTS = 'User-agent: *\nDisallow: /checkout';

type Answer = Partial<FetchResponse> | Error;
function fakeFetcher(answers: Record<string, Answer>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const a = answers[url] ?? (url.endsWith('/robots.txt') ? { body: ROBOTS, contentType: 'text/plain' } : { status: 404, body: '' });
    if (a instanceof Error) throw a;
    return { status: 200, contentType: 'text/html; charset=utf-8', body: '', finalUrl: url, ...a };
  };
  return { fetcher, calls };
}
const page = (body = fixture('teardown-en.html')): Answer => ({ body });
const deps = (fetcher: Fetcher) => ({ fetcher, health: () => true, pauseMs: 0 });

test('reads a Shopify product page and its product data', async () => {
  const { fetcher, calls } = fakeFetcher({
    'https://shop.example/products/joint-chews': page(fixture('teardown-bare.html')),
    'https://shop.example/products/joint-chews.js': { body: fixture('gruns-product.js.json'), contentType: 'application/json' },
  });
  const r = await readTeardown('shop.example/products/joint-chews', deps(fetcher));
  assert.deepEqual(calls, [
    'https://shop.example/robots.txt',
    'https://shop.example/products/joint-chews',
    'https://shop.example/products/joint-chews.js',
  ]);
  assert.equal(r.handle, 'joint-chews');
  assert.equal(r.items.find((i) => i.id === 'bundles')!.status, 'found');
  assert.equal(r.items.find((i) => i.id === 'subscription')!.status, 'found');
});

test('product data failing still gives a teardown', async () => {
  const { fetcher } = fakeFetcher({ 'https://shop.example/products/a': page() });
  const r = await readTeardown('https://shop.example/products/a', deps(fetcher));
  assert.equal(r.items.length, 14);
  assert.ok(r.score > 0);
});

test('robots.txt blocking', async () => {
  const blocked = fakeFetcher({ 'https://shop.example/robots.txt': { body: 'User-agent: *\nDisallow: /products/' } });
  await assert.rejects(readTeardown('https://shop.example/products/a', deps(blocked.fetcher)), /robots\.txt/);
  assert.deepEqual(blocked.calls, ['https://shop.example/robots.txt']);
  const down = fakeFetcher({ 'https://shop.example/robots.txt': { status: 503, body: '' } });
  await assert.rejects(readTeardown('https://shop.example/products/a', deps(down.fetcher)), /robots\.txt/);
});

test("redirect to another domain checks that domain's robots", async () => {
  const moved = (robots: string) =>
    fakeFetcher({
      'https://old.example/products/a': { body: fixture('teardown-en.html'), finalUrl: 'https://new.example/products/a' },
      'https://new.example/robots.txt': { body: robots },
    });
  await assert.rejects(readTeardown('https://old.example/products/a', deps(moved('User-agent: *\nDisallow: /products/').fetcher)), /robots\.txt/);
  const r = await readTeardown('https://old.example/products/a', deps(moved(ROBOTS).fetcher));
  assert.equal(r.pageKey, 'new.example/products/a');
  assert.equal(r.domain, 'new.example');
});

test('bad links', async () => {
  const { fetcher, calls } = fakeFetcher({});
  for (const link of ['', 'javascript:alert(1)', 'ftp://x.com/a', 'http://localhost:5317/', 'https://192.168.0.1/', 'not a link', 'https://[::1]/a']) {
    await assert.rejects(readTeardown(link, deps(fetcher)), ValidationError, link);
  }
  assert.deepEqual(calls, []);
});

test('non-HTML and error answers', async () => {
  const pdf = fakeFetcher({ 'https://shop.example/a.pdf': { contentType: 'application/pdf', body: '%PDF' } });
  await assert.rejects(readTeardown('https://shop.example/a.pdf', deps(pdf.fetcher)), /not a web page/);
  const missing = fakeFetcher({ 'https://shop.example/products/gone': { status: 404 } });
  await assert.rejects(readTeardown('https://shop.example/products/gone', deps(missing.fetcher)), /HTTP 404/);
  const big = fakeFetcher({ 'https://shop.example/products/big': new ResponseTooLargeError(9e6) });
  await assert.rejects(readTeardown('https://shop.example/products/big', deps(big.fetcher)), /too large/);
  const down = fakeFetcher({ 'https://shop.example/products/x': new Error('ECONNRESET') });
  await assert.rejects(readTeardown('https://shop.example/products/x', deps(down.fetcher)), /Could not reach shop\.example/);
});

test('non-product pages skip product data', async () => {
  const { fetcher, calls } = fakeFetcher({ 'https://shop.example/pages/about': page('<h1>About us</h1>') });
  const r = await readTeardown('https://shop.example/pages/about', deps(fetcher));
  assert.equal(calls.some((c) => c.endsWith('.js')), false);
  assert.equal(r.isProductPage, false);
});

function result(over: Partial<TeardownResult> = {}): TeardownResult {
  return {
    url: 'https://shop.example/products/a', finalUrl: 'https://shop.example/products/a', pageKey: 'shop.example/products/a',
    domain: 'shop.example', handle: 'a', title: 'A', isProductPage: true, risky: [], riskyPenalty: 0, score: 8,
    items: [
      { id: 'headline', group: 'Message', label: 'Clear headline', points: 8, earned: 8, status: 'found', quotes: [], note: null },
      { id: 'video', group: 'Media', label: 'Video', points: 2, earned: 0, status: 'missing', quotes: [], note: null },
    ],
    ...over,
  };
}

test('storage, previous and delete', () => {
  const repo = createTeardownRepo(openDatabase(':memory:'));
  const first = repo.save(result(), new Date('2026-10-01T10:00:00Z'));
  const second = repo.save(result({ score: 20 }), new Date('2026-10-20T10:00:00Z'));
  repo.save(result({ pageKey: 'shop.example/products/b' }), new Date('2026-10-10T10:00:00Z'));
  const t = repo.get(second)!;
  assert.equal(t.previous?.id, first);
  assert.deepEqual(t.previous?.found, ['headline']);
  assert.equal(t.previous?.score, 8);
  assert.equal(repo.get(first)!.previous, null);
  assert.deepEqual(repo.list().map((s) => s.id), [second, second + 1, first]);
  repo.remove(first);
  assert.equal(repo.get(first), null);
  assert.equal(repo.get(second)!.previous, null);
  assert.throws(() => repo.remove(999), NotFoundError);
});

const fetched = (domain: string): FetchedShop => ({
  domain, url: `https://${domain}/`,
  home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
  country: 'US', products: [], productsTruncated: false, ranks: [], notes: [],
});

test('shop link and niche health', () => {
  const db = openDatabase(':memory:');
  createShopsRepo(db).saveCheck(fetched('shop.example'), new Date());
  db.prepare('UPDATE niches SET health_checks = 0 WHERE id = 1').run();
  db.prepare("UPDATE shops SET niche_id = 1 WHERE domain = 'shop.example'").run();
  const repo = createTeardownRepo(db);
  assert.equal(repo.healthFor('shop.example'), false);
  assert.equal(repo.healthFor('other.example'), true);
  const id = repo.save(result(), new Date());
  assert.deepEqual(repo.get(id)!.shop, { domain: 'shop.example', niche: 1 });
  const other = repo.save(result({ domain: 'other.example', pageKey: 'other.example/products/a' }), new Date());
  assert.equal(repo.get(other)!.shop, null);
});

test('API', async () => {
  const { fetcher, calls } = fakeFetcher({
    'https://shop.example/products/a?variant=1': page(),
    'https://shop.example/collections/x/products/a': page(),
  });
  const app = createApp({ repo: createRepo(openDatabase(':memory:')), uploadsDir: '.', teardownFetcher: fetcher, teardownPauseMs: 0 });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const [a, b] = await Promise.all([
    call('POST', '/api/teardowns', { url: 'https://shop.example/products/a?variant=1' }),
    call('POST', '/api/teardowns', { url: 'https://shop.example/collections/x/products/a' }),
  ]);
  assert.equal(a.status, 201);
  assert.equal(a.body.id, b.body.id);
  assert.equal(calls.filter((c) => !c.endsWith('robots.txt') && !c.endsWith('.js')).length, 1);
  assert.equal((await call('GET', '/api/teardowns')).body[0].id, a.body.id);
  assert.equal((await call('GET', `/api/teardowns/${a.body.id}`)).body.score, a.body.score);
  assert.equal((await call('DELETE', `/api/teardowns/${a.body.id}`)).status, 204);
  assert.equal((await call('GET', `/api/teardowns/${a.body.id}`)).status, 404);
  assert.equal((await call('POST', '/api/teardowns', { url: 'localhost' })).status, 400);
  assert.equal((await call('POST', '/api/teardowns', {})).status, 400);
});

test('migration 12', () => {
  const db = openDatabase(':memory:');
  assert.ok((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version >= 12);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'teardowns'").get());
});

test('redirects to local addresses are refused', async () => {
  for (const target of ['http://127.0.0.1:5317/', 'http://localhost/a', 'http://192.168.1.1/admin', 'http://[::1]/']) {
    const { fetcher } = fakeFetcher({ 'https://shop.example/products/a': { body: fixture('teardown-en.html'), finalUrl: target } });
    await assert.rejects(readTeardown('https://shop.example/products/a', deps(fetcher)), /not a public page/, target);
  }
  const { fetcher } = fakeFetcher({});
  await assert.rejects(readTeardown('https://localhost./a', deps(fetcher)), ValidationError);
});

test('a same-site redirect to a blocked path is refused', async () => {
  const { fetcher } = fakeFetcher({
    'https://shop.example/robots.txt': { body: 'User-agent: *\nDisallow: /p/' },
    'https://shop.example/products/a': { body: fixture('teardown-en.html'), finalUrl: 'https://shop.example/p/a' },
  });
  await assert.rejects(readTeardown('https://shop.example/products/a', deps(fetcher)), /robots\.txt/);
});

test('a malformed request body is a 400', async () => {
  const app = createApp({ repo: createRepo(openDatabase(':memory:')), uploadsDir: '.', teardownFetcher: fakeFetcher({}).fetcher });
  const res = await app.request('/api/teardowns', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nope' });
  assert.equal(res.status, 400);
});

test('teardownGroupScores summarizes earned vs total points per category', () => {
  const groups = teardownGroupScores([
    { id: 'headline', group: 'Message', label: 'Clear headline', points: 8, earned: 8, status: 'found', quotes: [], note: null },
    { id: 'benefits', group: 'Message', label: 'Benefits / promise', points: 14, earned: 7, status: 'maybe', quotes: [], note: null },
    { id: 'reviews', group: 'Proof', label: 'Verified reviews', points: 14, earned: 14, status: 'found', quotes: [], note: null },
    { id: 'video', group: 'Media', label: 'Video', points: 2, earned: 0, status: 'missing', quotes: [], note: null },
  ]);
  assert.deepEqual(groups, [
    { group: 'Message', earned: 15, total: 22, percent: 68, foundCount: 1, itemCount: 2 },
    { group: 'Proof', earned: 14, total: 14, percent: 100, foundCount: 1, itemCount: 1 },
    { group: 'Media', earned: 0, total: 2, percent: 0, foundCount: 0, itemCount: 1 },
  ]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { cdxUrl, findOfferPhrases, getHistory, loadHistory, parseCdx, parseSnapshot } from '../src/server/wayback.ts';
import { ResponseTooLargeError, type Fetcher } from '../src/server/shopspy/lookup.ts';

const CDX = JSON.stringify([
  ['timestamp', 'original'],
  ['20250214114512', 'https://shop.example/'],
  ['20250310015422', 'https://shop.example/'],
  ['20250405120000', 'https://shop.example/'],
]);

const page = (title: string, h1: string, extra = '') =>
  `<html><head><title>${title}</title></head><body><h1 class="hero"><span>${h1}</span></h1><p>${extra}</p></body></html>`;

function setup() {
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
    new Date('2026-10-20T00:00:00Z'),
  );
  return db;
}

test('the archive index query asks for one HTML snapshot per month', () => {
  const url = cdxUrl('shop.example', '202410');
  assert.match(url, /^https:\/\/web\.archive\.org\/cdx\/search\/cdx\?url=shop\.example&/);
  assert.match(url, /from=202410/);
  assert.match(url, /collapse=timestamp:6/);
  assert.match(url, /filter=statuscode:200/);
});

test('reading the archive index', () => {
  assert.deepEqual(parseCdx(CDX).map((r) => r.timestamp), ['20250214114512', '20250310015422', '20250405120000']);
  assert.deepEqual(parseCdx('[]'), []);
  assert.deepEqual(parseCdx('not json'), []);
});

test('offer phrases, in the order they appear', () => {
  assert.deepEqual(findOfferPhrases('Get 50% OFF + Free Gift. 60-day money-back guarantee'), [
    '50% off',
    'free gift',
    '60-day money-back guarantee',
  ]);
  assert.deepEqual(findOfferPhrases('Buy 2 Get 1 Free! Subscribe & Save. Free shipping over $50'), [
    'buy 2 get 1 free',
    'subscribe & save',
    'free shipping',
  ]);
});

test('title and main headline from an archived page', () => {
  assert.deepEqual(parseSnapshot(page('Shop | Gut gummies', 'Feel better   in 7 days', '20% off today')), {
    title: 'Shop | Gut gummies',
    headline: 'Feel better in 7 days',
    phrases: ['20% off'],
  });
  assert.deepEqual(parseSnapshot('<html></html>'), { title: null, headline: null, phrases: [] });
});

function fakeArchive(pages: Record<string, { status: number; body: string }>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    if (url.includes('/cdx/search/cdx')) return { status: 200, contentType: 'application/json', body: CDX, finalUrl: url };
    const ts = url.match(/\/web\/(\d{14})id_\//)?.[1] ?? '';
    const p = pages[ts] ?? { status: 404, body: '' };
    return { status: p.status, contentType: 'text/html', body: p.body, finalUrl: url };
  };
  return { fetcher, calls };
}

test('loading history stores one row per month and marks new offer phrases', async () => {
  const db = setup();
  const { fetcher, calls } = fakeArchive({
    '20250214114512': { status: 200, body: page('Shop', 'Feel better', '60-day guarantee') },
    '20250310015422': { status: 200, body: page('Shop', 'Feel better', '60-day guarantee. Free gift with first order') },
    '20250405120000': { status: 200, body: page('Shop', 'Spring sale', '30% off. Free gift') },
  });
  const result = await loadHistory(db, 'shop.example', { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') });
  assert.equal(result.stoppedEarly, false);
  assert.deepEqual(result.snapshots.map((s) => s.date), ['2025-02', '2025-03', '2025-04']);
  assert.deepEqual(result.snapshots.map((s) => s.newPhrases), [[], ['free gift'], ['30% off']]);
  assert.match(result.snapshots[0].archiveUrl, /^https:\/\/web\.archive\.org\/web\/20250214114512\//);

  const before = calls.length;
  await loadHistory(db, 'shop.example', { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') });
  assert.equal(calls.length, before + 1); // only the index again; months already stored are not re-read
  assert.equal(getHistory(db, 'shop.example').length, 3);
});

test('stops politely when the archive rate-limits, keeping what loaded', async () => {
  const db = setup();
  const { fetcher } = fakeArchive({
    '20250214114512': { status: 200, body: page('Shop', 'One') },
    '20250310015422': { status: 429, body: 'Too many requests' },
  });
  const result = await loadHistory(db, 'shop.example', { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') });
  assert.equal(result.stoppedEarly, true);
  assert.equal(result.snapshots.length, 1);
  assert.match(result.message ?? '', /stopped answering/);
});

test('no archived copies', async () => {
  const db = setup();
  const fetcher: Fetcher = async (url) => ({ status: 200, contentType: 'application/json', body: '[]', finalUrl: url });
  const result = await loadHistory(db, 'shop.example', { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') });
  assert.deepEqual(result.snapshots, []);
  assert.equal(result.message, 'No archived copies found for this site.');
});

test('history API: load on request, read back later, 404 for unknown shops', async () => {
  const { createApp } = await import('../src/server/app.ts');
  const { createRepo } = await import('../src/server/repo.ts');
  const db = setup();
  const shops = createShopsRepo(db);
  const { fetcher } = fakeArchive({ '20250214114512': { status: 200, body: page('Shop', 'Hello', 'Free gift') } });
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: { shops, history: (domain) => loadHistory(db, domain, { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') }) },
  });
  const empty = (await (await app.request('/api/shops/shop.example/history')).json()) as { snapshots: unknown[] };
  assert.deepEqual(empty.snapshots, []);
  const loaded = (await (await app.request('/api/shops/shop.example/history', { method: 'POST' })).json()) as {
    snapshots: { headline: string }[];
  };
  assert.equal(loaded.snapshots[0].headline, 'Hello');
  const again = (await (await app.request('/api/shops/shop.example/history')).json()) as { snapshots: unknown[] };
  assert.equal(again.snapshots.length, 1);
  assert.equal((await app.request('/api/shops/nope.example/history', { method: 'POST' })).status, 404);
});

test('headline ignores logo code inside the heading; "30 day" and "30-day" are the same phrase', () => {
  const html = `<title>Shop</title><h1><svg><style>.logo-fill{fill:#ffc62d}</style><path d="M0"/></svg> Superfood Gummies</h1>
    <p>30 day guarantee · 30-day guarantee</p>`;
  const parsed = parseSnapshot(html);
  assert.equal(parsed.headline, 'Superfood Gummies');
  assert.deepEqual(parsed.phrases, ['30-day guarantee']);
});

test('an archived page over 8 MB is skipped, not a reason to stop', async () => {
  const db = setup();
  const { fetcher: base } = fakeArchive({
    '20250214114512': { status: 200, body: page('Shop', 'One') },
    '20250405120000': { status: 200, body: page('Shop', 'Three') },
  });
  const fetcher: Fetcher = async (url) => {
    if (url.includes('20250310015422id_')) throw new ResponseTooLargeError(9_000_000);
    return base(url);
  };
  const result = await loadHistory(db, 'shop.example', { fetcher, pauseMs: 0, now: new Date('2026-10-20T00:00:00Z') });
  assert.equal(result.stoppedEarly, false);
  assert.deepEqual(result.snapshots.map((s) => s.headline), ['One', 'Three']);
});

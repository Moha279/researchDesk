import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { createNichesRepo } from '../src/server/niches.ts';
import { buildTrends } from '../src/server/trends.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-21T10:00:00Z');

function product(domain: string, n: number, title: string): ShopProduct {
  return {
    id: `${domain}-${n}`, title, handle: `p-${n}`, url: `https://${domain}/products/p-${n}`, imageUrl: null, productType: '',
    vendor: '', price: 20, compareAtPrice: null, available: true, createdAt: '2026-10-18T00:00:00Z', publishedAt: null,
  };
}

function fetched(domain: string, titles: string[] = []): FetchedShop {
  return {
    domain, url: `https://${domain}/`,
    home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
    country: 'US', products: titles.map((t, i) => product(domain, i, t)), productsTruncated: false, ranks: [], notes: [],
  };
}

function setup() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const niches = createNichesRepo(db);
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops } });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { db, shops, niches, call };
}

test('an unknown niche id is refused', async () => {
  const { shops, call } = setup();
  shops.saveCheck(fetched('a.example'), NOW);
  assert.equal((await call('PATCH', '/api/shops/a.example', { niche: 99 })).status, 400);
  assert.equal((await call('PATCH', '/api/shops/a.example', { niche: 'pets' })).status, 400);
  const ok = await call('PATCH', '/api/shops/a.example', { niche: 2 });
  assert.equal(ok.body.niche, 2);
  assert.equal((await call('POST', '/api/items', { type: 'ad', title: 'x', niche: 99 })).status, 400);
  const item = await call('POST', '/api/items', { type: 'ad', title: 'x', niche: 1 });
  assert.equal(item.body.niche, 1);
  const filtered = await call('GET', '/api/items?niche=1');
  assert.equal(filtered.body.length, 1);
  assert.equal((await call('GET', '/api/items?niche=2')).body.length, 0);
  assert.equal((await call('GET', '/api/items?niche=none')).body.length, 0);
});

test("trends skip the viewed niche's ignore words", () => {
  const { db, shops, niches } = setup();
  const skin = niches.create({ name: 'Skin care', trendIgnore: ['serum'] });
  for (const d of ['s1.example', 's2.example']) {
    shops.saveCheck(fetched(d, ['Glow Serum Night']), NOW);
    shops.setNiche(d, skin.id);
  }
  for (const d of ['p1.example', 'p2.example']) {
    shops.saveCheck(fetched(d, ['Serum Shine']), NOW);
    shops.setNiche(d, 2);
  }
  const terms = (niche: number | null) => buildTrends(db, { days: 30, niche, now: NOW }).map((t) => t.term);
  assert.ok(!terms(skin.id).includes('serum'));
  assert.ok(terms(skin.id).includes('glow'));
  assert.ok(terms(2).includes('serum'), 'Pet Supplies does not ignore "serum"');
  assert.ok(!terms(null).includes('serum'), 'all niches: every niche\'s ignore words');
});

test('watch filters by niche id', async () => {
  const { shops, call } = setup();
  for (const [d, n] of [['a.example', 1], ['b.example', 2]] as const) {
    shops.saveCheck(fetched(d), NOW);
    shops.setTracked(d, true);
    shops.setNiche(d, n);
  }
  const watch = await call('GET', '/api/watch?days=7&niche=2');
  assert.deepEqual(watch.body.shops.map((s: { domain: string }) => s.domain), ['b.example']);
  assert.equal(watch.body.niche, 2);
});

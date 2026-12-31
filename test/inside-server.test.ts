import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { createTeardownRepo } from '../src/server/teardown/teardown-repo.ts';
import { buildInside } from '../src/server/inside.ts';
import { nameKey, type Active, type InsideRead } from '../src/shared/inside.ts';
import type { TeardownResult } from '../src/shared/teardown.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-22T10:00:00Z');
const product = (domain: string, handle: string, price: number): ShopProduct => ({
  id: `${domain}-${handle}`, title: `${handle} title`, handle, url: `https://${domain}/products/${handle}`, imageUrl: null, productType: '',
  vendor: '', price, compareAtPrice: null, available: true, createdAt: '2022-01-01T00:00:00Z', publishedAt: null,
});
const fetched = (domain: string, products: ShopProduct[], currency = 'USD'): FetchedShop => ({
  domain, url: `https://${domain}/`,
  home: { name: domain.split('.')[0], description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency, socials: {}, tech: [] },
  country: 'US', products, productsTruncated: false, ranks: [], notes: [],
});
const act = (raw: string, amount: number | null): Active => ({
  name: raw, key: nameKey(raw), amount, unit: amount === null ? null : 'mg', dv: null, note: null, inBlend: false, raw,
});
const inside = (over: Partial<InsideRead>): InsideRead => ({
  status: 'full', actives: [], blends: [], servingSize: null, servings: 30, other: null, contains: null, freeOf: null, specs: [], images: [],
  clinicalClaim: false, price: { amount: 30, kind: 'one-time' }, ...over,
});
const teardown = (url: string, read: InsideRead | undefined): TeardownResult => {
  const u = new URL(url);
  const key = `${u.hostname.replace(/^www\./, '')}${u.pathname}`.toLowerCase();
  return {
    url, finalUrl: url, pageKey: key, domain: u.hostname.replace(/^www\./, ''), handle: u.pathname.split('/').pop()!, title: 'T',
    isProductPage: true, items: [], risky: [], riskyPenalty: 0, score: 50, version: 2, inside: read,
  };
};

function world() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const teardowns = createTeardownRepo(db);
  for (const [domain, currency] of [['alpha.example', 'USD'], ['beta.example', 'EUR'], ['gamma.example', 'USD'], ['mine.example', 'USD']] as const) {
    shops.saveCheck(fetched(domain, [product(domain, 'hero', 45)], currency), NOW);
    shops.setNiche(domain, 1);
  }
  shops.setMine('mine.example', true);
  // alpha: an older read, then a newer one on a locale path and the www host.
  teardowns.save(teardown('https://alpha.example/products/hero', inside({ actives: [act('Inositol', 100)] })), new Date('2026-10-01T00:00:00Z'));
  teardowns.save(teardown('https://www.alpha.example/en-us/products/hero', inside({ actives: [act('Milk Thistle', 300)] })), new Date('2026-10-20T00:00:00Z'));
  // beta: read before what's inside existed.
  teardowns.save(teardown('https://beta.example/products/hero', undefined), new Date('2026-10-20T00:00:00Z'));
  // mine: read, with milk thistle too.
  teardowns.save(teardown('https://mine.example/products/hero', inside({ actives: [act('Silymarin', 200)] })), new Date('2026-10-20T00:00:00Z'));
  // gamma: never read.
  return { db, shops };
}

test('heroes in Gaps order with My store first; newest teardown wins, locale path and www matched', () => {
  const { shops } = world();
  const r = buildInside(shops, { niche: 1, eurRates: null, now: NOW });
  assert.equal(r.heroes[0].domain, 'mine.example');
  assert.equal(r.heroes[0].mine, true);
  const alpha = r.heroes.find((h) => h.domain === 'alpha.example')!;
  assert.equal(alpha.read?.actives[0].raw, 'Milk Thistle');
  assert.ok(alpha.teardownId);
  assert.equal(alpha.readAt, '2026-10-20T00:00:00.000Z');
  assert.deepEqual(alpha.costPerServing, { usd: 1, amount: 1, kind: 'one-time' });
  const thistle = r.rows.find((row) => row.key === 'milk thistle')!;
  assert.equal(thistle.usedBy, 2);
});

test('an old teardown has no read but keeps its id; a hero never read has neither', () => {
  const { shops } = world();
  const r = buildInside(shops, { niche: 1, eurRates: null, now: NOW });
  const beta = r.heroes.find((h) => h.domain === 'beta.example')!;
  assert.equal(beta.read, null);
  assert.ok(beta.teardownId);
  const gamma = r.heroes.find((h) => h.domain === 'gamma.example')!;
  assert.equal(gamma.read, null);
  assert.equal(gamma.teardownId, null);
});

test('cost per serving uses the hero currency and the rates', () => {
  const { db, shops } = world();
  createTeardownRepo(db).save(teardown('https://beta.example/products/hero', inside({ actives: [act('Inositol', 100)] })), new Date('2026-10-21T00:00:00Z'));
  const without = buildInside(shops, { niche: 1, eurRates: null, now: NOW });
  const beta = () => without.heroes.find((h) => h.domain === 'beta.example')!;
  assert.deepEqual(beta().costPerServing, { usd: null, amount: 1, kind: 'one-time' });
  assert.equal(without.ratesMissing, true);
  const withRates = buildInside(shops, { niche: 1, eurRates: { EUR: 1, USD: 1.1 }, now: NOW });
  assert.equal(withRates.heroes.find((h) => h.domain === 'beta.example')!.costPerServing?.usd, 1.1);
});

test('API: what is inside', async () => {
  const { db } = world();
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops: createShopsRepo(db), rates: async () => null } });
  const res = await app.request('/api/inside?niche=1');
  assert.equal(res.status, 200);
  const body = (await res.json()) as { heroes: unknown[]; mineNiche: number | null };
  assert.equal(body.heroes.length, 4);
  assert.equal(body.mineNiche, 1);
});

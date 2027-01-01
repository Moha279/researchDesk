import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { LookupError } from '../src/server/shopspy/lookup.ts';

function fetched(domain: string): FetchedShop {
  return {
    domain,
    url: `https://${domain}/`,
    home: {
      name: 'Calm Paws',
      description: null,
      imageUrl: null,
      isShopify: true,
      myshopifyDomain: null,
      theme: 'Dawn',
      currency: 'USD',
      socials: {},
      tech: [],
    },
    country: 'US',
    products: [],
    productsTruncated: false,
    ranks: [],
    notes: [],
  };
}

function setup() {
  const db = openDatabase(':memory:');
  const lookups: string[] = [];
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: {
      shops: createShopsRepo(db),
      lookup: async (domain) => {
        lookups.push(domain);
        if (domain === 'down.example') throw new LookupError('Could not reach down.example.');
        return fetched(domain);
      },
    },
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { call, lookups };
}

test('searching a website checks the store once and reuses the fresh result', async () => {
  const { call, lookups } = setup();
  const first = await call('POST', '/api/lookup', { query: 'https://www.CalmPaws.example/products/x' });
  assert.equal(first.status, 200);
  assert.equal(first.body.kind, 'shop');
  assert.equal(first.body.report.domain, 'calmpaws.example');
  assert.match(first.body.links.meta, /q=Calm%20Paws/);
  assert.match(first.body.links.google, /domain=calmpaws\.example/);

  await call('POST', '/api/lookup', { query: 'calmpaws.example' });
  assert.deepEqual(lookups, ['calmpaws.example']);

  await call('POST', '/api/lookup', { query: 'calmpaws.example', refresh: true });
  assert.deepEqual(lookups, ['calmpaws.example', 'calmpaws.example']);
});

test('searching a name returns ad library links and earlier matches', async () => {
  const { call, lookups } = setup();
  await call('POST', '/api/lookup', { query: 'calmpaws.example' });
  const res = await call('POST', '/api/lookup', { query: 'calm paws' });
  assert.equal(res.body.kind, 'name');
  assert.equal(res.body.links.google, null);
  assert.match(res.body.links.tiktok, /adv_name=calm%20paws/);
  assert.deepEqual(res.body.matches.map((m: { domain: string }) => m.domain), ['calmpaws.example']);
  const byDomainWords = await call('POST', '/api/lookup', { query: 'CALMPAWS' });
  assert.deepEqual(byDomainWords.body.matches.map((m: { domain: string }) => m.domain), ['calmpaws.example']);
  assert.deepEqual((await call('POST', '/api/lookup', { query: 'joint chews' })).body.matches, []);
  assert.deepEqual(lookups, ['calmpaws.example']);
});

test('tracking, listing and errors', async () => {
  const { call } = setup();
  await call('POST', '/api/lookup', { query: 'calmpaws.example' });
  const tracked = await call('PATCH', '/api/shops/calmpaws.example', { tracked: true });
  assert.equal(tracked.body.tracked, true);
  assert.equal((await call('GET', '/api/shops')).body[0].tracked, true);
  const badPatch = await call('PATCH', '/api/shops/calmpaws.example', { tracked: false, niche: 'bad' });
  assert.equal(badPatch.status, 400);
  assert.equal((await call('GET', '/api/shops')).body[0].tracked, true);
  const badMinePatch = await call('PATCH', '/api/shops/calmpaws.example', { mine: true, niche: 'bad' });
  assert.equal(badMinePatch.status, 400);
  assert.equal((await call('GET', '/api/shops/calmpaws.example')).body.report.mine, false);
  assert.equal((await call('GET', '/api/shops/calmpaws.example')).body.report.theme, 'Dawn');
  assert.equal((await call('GET', '/api/shops/unknown.example')).status, 404);

  const down = await call('POST', '/api/lookup', { query: 'down.example' });
  assert.equal(down.status, 502);
  assert.equal(down.body.error, 'Could not reach down.example.');
  assert.equal((await call('POST', '/api/lookup', { query: '   ' })).status, 400);

  assert.equal((await call('DELETE', '/api/shops/calmpaws.example')).status, 204);
  assert.deepEqual((await call('GET', '/api/shops')).body, []);
});

test('library endpoint lists every looked-up shop with rates', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('a.example'), new Date());
  const euro = fetched('b.example');
  shops.saveCheck({ ...euro, home: { ...euro.home, currency: 'EUR' } }, new Date());
  const make = (rates: () => Promise<Record<string, number> | null>) =>
    createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops, rates } });
  const withRates = await (await make(async () => ({ EUR: 1, USD: 1.1 })).request('/api/library')).json() as { rows: { domain: string }[]; ratesAvailable: boolean };
  assert.deepEqual(withRates.rows.map((r) => r.domain).sort(), ['a.example', 'b.example']);
  assert.equal(withRates.ratesAvailable, true);
  const without = await (await make(async () => null).request('/api/library')).json() as { ratesAvailable: boolean };
  assert.equal(without.ratesAvailable, false);
});

test('library endpoint asks for exchange rates only when a store is not in USD', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('a.example'), new Date());
  let calls = 0;
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops, rates: async () => (calls++, null) } });
  const res = (await (await app.request('/api/library')).json()) as { ratesAvailable: boolean };
  assert.equal(calls, 0);
  assert.equal(res.ratesAvailable, true);
});

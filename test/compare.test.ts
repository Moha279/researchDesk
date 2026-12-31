import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { createRateCache, parseEcbRates, toUsd } from '../src/server/fx.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

const ECB = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope><Cube><Cube time='2026-10-16'>
<Cube currency='USD' rate='1.0800'/><Cube currency='GBP' rate='0.8600'/><Cube currency='AUD' rate='1.6500'/>
</Cube></Cube></gesmes:Envelope>`;

test('ECB rates and converting to US dollars', () => {
  const rates = parseEcbRates(ECB);
  assert.deepEqual(rates, { EUR: 1, USD: 1.08, GBP: 0.86, AUD: 1.65 });
  assert.equal(toUsd(10, 'GBP', rates), 12.56);
  assert.equal(toUsd(10, 'EUR', rates), 10.8);
  assert.equal(toUsd(10, 'USD', rates), 10);
  assert.equal(toUsd(10, 'XYZ', rates), null);
  assert.deepEqual(parseEcbRates('<html>down</html>'), null);
});

test('rates are cached for 12 hours and failures give null', async () => {
  let calls = 0;
  const ok: Fetcher = async (url) => {
    calls++;
    return { status: 200, contentType: 'text/xml', body: ECB, finalUrl: url };
  };
  const cache = createRateCache(ok);
  await cache.get(new Date('2026-10-16T08:00:00Z'));
  await cache.get(new Date('2026-10-16T19:00:00Z'));
  assert.equal(calls, 1);
  await cache.get(new Date('2026-10-16T21:00:00Z'));
  assert.equal(calls, 2);

  const down = createRateCache(async () => {
    throw new Error('offline');
  });
  assert.equal(await down.get(new Date()), null);
});

test('a failed rates read is remembered for 30 minutes so Compare does not keep waiting on ECB', async () => {
  let calls = 0;
  const down = createRateCache(async () => {
    calls++;
    throw new Error('offline');
  });
  await down.get(new Date('2026-10-16T08:00:00Z'));
  await down.get(new Date('2026-10-16T08:20:00Z'));
  assert.equal(calls, 1);
  await down.get(new Date('2026-10-16T08:31:00Z'));
  assert.equal(calls, 2);
});

function fetched(domain: string, currency: string): FetchedShop {
  return {
    domain,
    url: `https://${domain}/`,
    home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency, socials: {}, tech: [] },
    country: null,
    products: [],
    productsTruncated: false,
    ranks: [],
    notes: [],
  };
}

test('compare API: 2–4 shops, rates only when currencies differ, still works when rates fail', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('a.example', 'USD'), new Date());
  shops.saveCheck(fetched('b.example', 'USD'), new Date());
  shops.saveCheck(fetched('c.example', 'GBP'), new Date());
  let rateCalls = 0;
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: {
      shops,
      rates: async () => {
        rateCalls++;
        return null; // ECB down
      },
    },
  });
  const same = (await (await app.request('/api/compare?domains=a.example,b.example')).json()) as {
    shops: { domain: string }[];
    mixedCurrencies: boolean;
    eurRates: unknown;
  };
  assert.deepEqual(same.shops.map((s) => s.domain), ['a.example', 'b.example']);
  assert.equal(same.mixedCurrencies, false);
  assert.equal(rateCalls, 0);

  const mixed = await app.request('/api/compare?domains=a.example,c.example');
  assert.equal(mixed.status, 200);
  const body = (await mixed.json()) as { mixedCurrencies: boolean; eurRates: unknown };
  assert.equal(body.mixedCurrencies, true);
  assert.equal(body.eurRates, null);
  assert.equal(rateCalls, 1);

  assert.equal((await app.request('/api/compare?domains=a.example')).status, 400);
  const missing = (await (await app.request('/api/compare?domains=a.example,zzz.example')).json()) as {
    shops: { domain: string }[];
    missing: string[];
  };
  assert.deepEqual(missing.missing, ['zzz.example']);
});

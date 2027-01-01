import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { bundleQuantity, buildOffer, extractTextOffers, offerHeadline, parseProductJs } from '../src/server/offers/parse-offers.ts';
import { readOffers } from '../src/server/offers/read-offers.ts';
import { saveOffers } from '../src/server/offers/offers-repo.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function product(handle: string, title: string, price: number, createdAt = '2026-09-01T00:00:00.000Z'): ShopProduct {
  return {
    id: handle,
    title,
    handle,
    url: `https://shop.example/products/${handle}`,
    imageUrl: null,
    productType: '',
    vendor: '',
    price,
    compareAtPrice: null,
    available: true,
    createdAt,
    publishedAt: createdAt,
  };
}

test('bundle quantities from variant names', () => {
  assert.equal(bundleQuantity('Buy 1'), 1);
  assert.equal(bundleQuantity('Buy 2 Get 1 Free'), 3);
  assert.equal(bundleQuantity('Buy 3 Get 2 Free'), 5);
  assert.equal(bundleQuantity('3-Pack'), 3);
  assert.equal(bundleQuantity('3 Pack'), 3);
  assert.equal(bundleQuantity('3 Bottles'), 3);
  assert.equal(bundleQuantity('Low Sugar / 84 Packs'), 84);
  assert.equal(bundleQuantity('Chicken / Large'), null);
  assert.equal(bundleQuantity('Default Title'), null);
});

test('Pluto collagen: bundle tiers, guarantee, free shipping and price per serving', () => {
  const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
  const text = extractTextOffers(fixture('pluto-collagen.html'));
  const offer = buildOffer(product('advanced-liquid-collagen', 'Advanced Liquid Collagen', 37.99), js, text);
  assert.deepEqual(
    offer.tiers.map((t) => [t.label, t.price, t.quantity, t.unitPrice]),
    [
      ['Buy 1', 37.99, 1, 37.99],
      ['Buy 2 Get 1 Free', 60, 3, 20],
      ['Buy 3 Get 2 Free', 83.2, 5, 16.64],
    ],
  );
  assert.equal(offer.guarantee?.days, 60);
  assert.match(offer.guarantee!.quote, /60-day money-back guarantee/);
  assert.match(offer.freeShipping ?? '', /Free shipping/i);
  assert.equal(offer.subscriptions.length, 0);
  assert.deepEqual(offer.pack && [offer.pack.count, offer.pack.unit], [30, 'servings']);
  assert.deepEqual(offer.unitPrice, { value: 1.27, unit: 'serving' });
});

test('Grüns: subscribe & save percentages, without duplicates', () => {
  const js = parseProductJs(fixture('gruns-product.js.json'))!;
  assert.deepEqual(js.subscriptions, [
    { label: 'Every 4 Weeks', percent: 25 },
    { label: 'Every 12 Weeks', percent: 30 },
  ]);
  const offer = buildOffer(product('gruns-daily', 'Grüns Daily', 70.38), js, extractTextOffers('<p>30-day guarantee</p>'));
  assert.deepEqual(offer.tiers.map((t) => [t.label, t.quantity, t.unitPrice]), [
    ['Low Sugar / 28 Packs', 28, 2.51],
    ['Low Sugar / 84 Packs', 84, 2.51],
  ]);
  assert.equal(offer.guarantee?.days, 30);
});

test('not a product feed', () => {
  assert.equal(parseProductJs('<html>Not found</html>'), null);
});

test('headline counts how many products have each offer', () => {
  const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
  const text = extractTextOffers(fixture('pluto-collagen.html'));
  const plain = buildOffer(product('c', 'C', 9), { id: null, variants: [], subscriptions: [] }, extractTextOffers('<p>nothing</p>'));
  const offers = [buildOffer(product('a', 'A', 37.99), js, text), buildOffer(product('b', 'B', 37.99), js, text), plain];
  assert.equal(
    offerHeadline(offers),
    'Across 3 products: 60-day guarantee on 2 · bundles on 2 (up to Buy 3 Get 2 Free) · no subscription · free shipping on 2',
  );
  assert.equal(offerHeadline([]), 'No offers found.');
});

test('a 100% "subscription" is a free sample, not a discount', () => {
  const js = parseProductJs(
    JSON.stringify({
      variants: [{ title: 'Default Title', price: 100 }],
      selling_plan_groups: [{ selling_plans: [
        { name: 'Free sample', price_adjustments: [{ value_type: 'percentage', value: 100 }] },
        { name: 'Every 30 days', price_adjustments: [{ value_type: 'percentage', value: 20 }] },
      ] }],
    }),
  )!;
  assert.deepEqual(js.subscriptions, [{ label: 'Every 30 days', percent: 20 }]);
});

function fakeStore(pages: Record<string, string>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const path = new URL(url).pathname;
    const body = pages[path];
    return { status: body === undefined ? 404 : 200, contentType: 'text/html', body: body ?? 'Not found', finalUrl: url };
  };
  return { fetcher, calls };
}

test('reads the newest products, skipping ones that fail', async () => {
  const { fetcher, calls } = fakeStore({
    '/products/advanced-liquid-collagen.js': fixture('pluto-collagen.js.json'),
    '/products/advanced-liquid-collagen': fixture('pluto-collagen.html'),
  });
  const products = [
    product('old-thing', 'Old', 10, '2024-01-01T00:00:00.000Z'),
    product('advanced-liquid-collagen', 'Collagen', 37.99, '2026-09-01T00:00:00.000Z'),
  ];
  const result = await readOffers('https://shop.example', products, { fetcher, allowed: () => true, pauseMs: 0, limit: 1 });
  assert.equal(result.unavailableReason, null);
  assert.deepEqual(result.offers.map((o) => o.productId), ['advanced-liquid-collagen']);
  assert.ok(!calls.some((u) => u.includes('old-thing')));
});

test('robots.txt blocking product pages means no reads and a clear reason', async () => {
  const { fetcher, calls } = fakeStore({});
  const result = await readOffers('https://shop.example', [product('a', 'A', 10)], {
    fetcher,
    allowed: (path) => !path.startsWith('/products'),
    pauseMs: 0,
  });
  assert.deepEqual(result.offers, []);
  assert.match(result.unavailableReason ?? '', /robots\.txt/);
  assert.equal(calls.length, 0);
});

test('offer changes: exact store data alerts, page-text guesses do not', async () => {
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
    new Date('2026-10-01T00:00:00Z'),
  );
  const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
  const p = product('advanced-liquid-collagen', 'Collagen', 37.99);
  const first = buildOffer(p, js, extractTextOffers(fixture('pluto-collagen.html')));
  saveOffers(shops, 'shop.example', { offers: [first], unavailableReason: null }, new Date('2026-10-01T00:00:00Z'));

  const textOnly = { ...first, guarantee: { days: 30, quote: '30-day guarantee' } };
  saveOffers(shops, 'shop.example', { offers: [textOnly], unavailableReason: null }, new Date('2026-10-08T00:00:00Z'));
  const priced = { ...first, tiers: first.tiers.map((t, i) => (i === 1 ? { ...t, price: 55, unitPrice: 18.33 } : t)) };
  saveOffers(shops, 'shop.example', { offers: [priced], unavailableReason: null }, new Date('2026-10-15T00:00:00Z'));

  const changes = db.prepare("SELECT kind, title, detail FROM shop_changes WHERE kind = 'offer_change'").all() as {
    detail: string;
  }[];
  assert.equal(changes.length, 1);
  assert.match(changes[0].detail, /Buy 2 Get 1 Free \$60\.00 → \$55\.00/);
  const report = shops.getReport('shop.example')!;
  assert.equal(report.offers?.products.length, 1);
  assert.equal(report.offers?.readAt, '2026-10-15T00:00:00.000Z');
});

test('Read offers endpoint: reads once, then reuses a read from the last 24 hours', async () => {
  const { createApp } = await import('../src/server/app.ts');
  const { createRepo } = await import('../src/server/repo.ts');
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(
    {
      domain: 'shop.example',
      url: 'https://shop.example/',
      home: { name: 'Shop', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
      country: 'US',
      products: [product('advanced-liquid-collagen', 'Collagen', 37.99)],
      productsTruncated: false,
      ranks: [],
      notes: [],
    },
    new Date(),
  );
  let reads = 0;
  const offers = async (domain: string) => {
    reads++;
    const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
    const offer = buildOffer(product('advanced-liquid-collagen', 'Collagen', 37.99), js, extractTextOffers(fixture('pluto-collagen.html')));
    saveOffers(shops, domain, { offers: [offer], unavailableReason: null }, new Date());
  };
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops, lookup: async () => { throw new Error('no network'); }, offers } });
  const first = await app.request('/api/shops/shop.example/offers', { method: 'POST' });
  assert.equal(first.status, 200);
  const body = (await first.json()) as { report: { offers: { headline: string } } };
  assert.match(body.report.offers.headline, /60-day guarantee/);
  await app.request('/api/shops/shop.example/offers', { method: 'POST' });
  assert.equal(reads, 1);
  assert.equal((await app.request('/api/shops/unknown.example/offers', { method: 'POST' })).status, 404);
});

test('an extra found on every product (3+) is reported as site-wide', () => {
  const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
  const text = extractTextOffers(fixture('pluto-collagen.html'));
  const offers = ['a', 'b', 'c'].map((h) => buildOffer(product(h, h, 37.99), js, text));
  assert.match(offerHeadline(offers), /free shipping site-wide$/);
});

test('a failed read keeps the date of the last good read, so old offers never look fresh', async () => {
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
    new Date('2026-10-01T00:00:00Z'),
  );
  const js = parseProductJs(fixture('pluto-collagen.js.json'))!;
  const offer = buildOffer(product('advanced-liquid-collagen', 'Collagen', 37.99), js, extractTextOffers(fixture('pluto-collagen.html')));
  saveOffers(shops, 'shop.example', { offers: [offer], unavailableReason: null }, new Date('2026-10-01T00:00:00Z'));
  saveOffers(shops, 'shop.example', { offers: [], unavailableReason: "This store's product pages could not be read." }, new Date('2026-10-20T00:00:00Z'));
  const summary = shops.getReport('shop.example')!.offers!;
  assert.equal(summary.readAt, '2026-10-01T00:00:00.000Z');
  assert.equal(summary.products.length, 1);
  assert.match(summary.unavailableReason ?? '', /could not be read/);
});

test('pauses between a product\'s data read and its page read', async () => {
  const times: Record<string, number> = {};
  const { fetcher: base } = fakeStore({
    '/products/advanced-liquid-collagen.js': fixture('pluto-collagen.js.json'),
    '/products/advanced-liquid-collagen': fixture('pluto-collagen.html'),
  });
  const fetcher: Fetcher = async (url) => {
    times[new URL(url).pathname] = Date.now();
    return base(url);
  };
  await readOffers('https://shop.example', [product('advanced-liquid-collagen', 'Collagen', 37.99)], { fetcher, allowed: () => true, pauseMs: 40 });
  const gap = times['/products/advanced-liquid-collagen'] - times['/products/advanced-liquid-collagen.js'];
  assert.ok(gap >= 35, `waited only ${gap} ms`);
});

test('offer tiers keep their old reading (no false "offer changed" alerts)', () => {
  assert.equal(bundleQuantity('3 Month Supply'), 3);
  assert.equal(bundleQuantity('Pack of 3'), null);
  assert.equal(bundleQuantity('Buy 2 Get 1 Free'), 3);
  assert.equal(bundleQuantity('0-pack'), null);
});

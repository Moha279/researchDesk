import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { saveOffers } from '../src/server/offers/offers-repo.ts';
import { storeReviewCounts } from '../src/server/reviews.ts';
import { buildGaps } from '../src/server/gaps.ts';
import type { ProductOffer, ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-22T10:00:00Z');
let n = 0;
function product(title: string, price: number, over: Partial<ShopProduct> = {}): ShopProduct {
  n++;
  return {
    id: `p${n}`, title, handle: `h${n}`, url: `https://x/products/h${n}`, imageUrl: null, productType: '', vendor: '',
    price, compareAtPrice: null, available: true, createdAt: '2022-01-01T00:00:00Z', publishedAt: null, ...over,
  };
}
function fetched(domain: string, products: ShopProduct[] | null, currency = 'USD'): FetchedShop {
  return {
    domain, url: `https://${domain}/`,
    home: { name: domain.split('.')[0], description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency, socials: {}, tech: [] },
    country: 'US', products, productsTruncated: false, ranks: [], notes: [],
  };
}
const offer = (productId: string, over: Partial<ProductOffer> = {}): ProductOffer => ({
  productId, title: '', url: '', tiers: [], subscriptions: [], guarantee: null, freeGift: null, freeShipping: null, trial: null, pack: null, unitPrice: null, ...over,
});
const reading = (count: number) => ({ source: 'okendo' as const, count, rating: 4.8, fiveShare: null, lowShare: null, asOf: null });

function world() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const add = (domain: string, products: ShopProduct[] | null, currency = 'USD', niche: number | null = 1) => {
    shops.saveCheck(fetched(domain, products, currency), NOW);
    if (niche !== null) shops.setNiche(domain, niche);
    return products?.[0];
  };
  const a = add('alpha.example', [product('Liver Detox Shot', 39, { productType: 'Liquid' }), product('Liver Powder Refill', 25, { createdAt: '2025-06-01T00:00:00Z' })]);
  const b = add('beta.example', [product('Milk Thistle Liver Capsules', 29)]);
  const c = add('gamma.example', [product('Liver Support Capsules', 45)]);
  add('delta.example', null);
  const e = add('euro.example', [product('Leber Kapseln', 30)], 'EUR');
  const mine = add('mine.example', [product('Liver Gummies', 42)]);
  saveOffers(shops, 'alpha.example', { offers: [offer(a!.id, { tiers: [{ label: '3 Shots', price: 99, quantity: 3, unitPrice: 33 }], subscriptions: [{ label: 'Monthly', percent: 20 }], guarantee: { days: 30, quote: '' } })], unavailableReason: null }, NOW);
  saveOffers(shops, 'beta.example', { offers: [offer(b!.id, { guarantee: { days: 30, quote: '' } })], unavailableReason: null }, NOW);
  saveOffers(shops, 'mine.example', { offers: [offer(mine!.id, { subscriptions: [{ label: 'Monthly', percent: 15 }] })], unavailableReason: null }, NOW);
  storeReviewCounts(db, 'alpha.example', '2026-10-21', new Map([[a!.id, reading(13195)]]));
  storeReviewCounts(db, 'beta.example', '2026-10-21', new Map([[b!.id, reading(120)]]));
  // A count written on gamma's page is never stored as a reading, so gamma has no verified reviews.
  shops.setMine('mine.example', true);
  return { db, shops, ids: { a: a!.id, b: b!.id, c: c!.id, e: e!.id, mine: mine!.id } };
}

test('the hero map leaves My store out of every number', () => {
  const { shops } = world();
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.deepEqual(r.heroes.map((h) => h.shopName).sort(), ['alpha', 'beta', 'euro', 'gamma']);
  assert.equal(r.mine?.title, 'Liver Gummies');
  assert.equal(r.thin, true);
  assert.equal(r.noProducts, 1);
  const alpha = r.heroes.find((h) => h.shopName === 'alpha')!;
  assert.equal(alpha.form, 'liquid');
  assert.deepEqual(alpha.offers, { read: true, bundle: true, subscription: 20, guarantee: 30 });
  assert.deepEqual(alpha.reviews, { count: 13195, source: 'Okendo', wholeStore: false });
  assert.equal(r.heroes.find((h) => h.shopName === 'gamma')!.reviews, null);
  assert.deepEqual(r.cards.forms.counts, [{ form: 'capsules', heroes: 3 }, { form: 'liquid', heroes: 1 }]);
  assert.deepEqual(r.cards.forms.open, ['powder'], 'a form sold in the niche that no hero leads with');
});

test('price bands, rates and offers', () => {
  const { shops } = world();
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.equal(r.ratesMissing, true);
  assert.equal(r.cards.bands.leftOut, 1);
  assert.deepEqual(r.cards.bands.counts.map((b) => [b.band, b.heroes, b.empty]), [
    ['<$20', 0, false], ['$20–35', 1, false], ['$35–50', 2, false], ['$50–75', 0, false], ['$75+', 0, false],
  ]);
  const withRates = buildGaps(shops, { niche: 1, inStock: false, eurRates: { EUR: 1, USD: 1.1 }, now: NOW });
  assert.equal(withRates.heroes.find((h) => h.shopName === 'euro')!.priceUsd, 33);
  assert.equal(withRates.ratesMissing, false);
  assert.deepEqual(
    { read: r.cards.offers.read, notRead: r.cards.offers.notRead, bundle: r.cards.offers.bundle, subscription: r.cards.offers.subscription, guarantee: r.cards.offers.guarantee },
    { read: 2, notRead: 2, bundle: 1, subscription: 1, guarantee: 2 },
  );
  assert.equal(r.cards.offers.commonGuaranteeDays, 30);
  assert.deepEqual(r.cards.proof.leaders.map((l) => l.count), [13195, 120]);
  assert.equal(r.cards.proof.none, 2);
});

test('crowded words and unique angles', () => {
  const { shops } = world();
  const w = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW }).cards.words;
  assert.ok(w.crowded.some((x) => x.term === 'liver' && x.heroes === 3), JSON.stringify(w.crowded));
  assert.ok(w.unique.some((x) => x.term === 'milk thistle' && x.shopName === 'beta'), JSON.stringify(w.unique));
});

test('where My store stands', () => {
  const { shops } = world();
  const you = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW }).you.join('\n');
  assert.ok(you.includes('You: gummies (only you)'), you);
  assert.ok(you.includes('$42 (the $35–50 band has 2 others)'), you);
  assert.ok(you.includes('No guarantee; 2 of 2 others have one'), you);
  assert.ok(you.includes('No verified reviews yet'), you);
});

test('the My store mark moves, and a store in another niche still shows', () => {
  const { shops, db } = world();
  shops.setMine('beta.example', true);
  const marked = (db.prepare('SELECT domain FROM shops WHERE is_mine = 1').all() as { domain: string }[]).map((r) => r.domain);
  assert.deepEqual(marked, ['beta.example']);
  assert.equal(shops.getReport('beta.example')!.mine, true);
  shops.setMine('beta.example', false);
  assert.equal(shops.getReport('beta.example')!.mine, false);
  shops.setMine('mine.example', true);
  shops.setNiche('mine.example', 2);
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.equal(r.mineElsewhere, true);
  assert.equal(r.mine?.title, 'Liver Gummies');
});

test('in-stock filter keeps My store', () => {
  const { shops } = world();
  shops.saveCheck(fetched('mine.example', [product('Liver Gummies', 42, { available: false })]), NOW);
  const r = buildGaps(shops, { niche: 1, inStock: true, eurRates: null, now: NOW });
  assert.ok(r.mine);
});

test('API: gaps and the mine mark', async () => {
  const { db } = world();
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops: createShopsRepo(db), rates: async () => null } });
  const res = await app.request('/api/gaps?niche=1');
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { heroes: unknown[] }).heroes.length, 4);
  const patch = await app.request('/api/shops/alpha.example', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mine: true }) });
  assert.equal(((await patch.json()) as { mine: boolean }).mine, true);
  const bad = await app.request('/api/shops/alpha.example', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mine: 'yes' }) });
  assert.equal(bad.status, 400);
});

test('migration 15', () => {
  const db = openDatabase(':memory:');
  assert.ok((db.prepare('PRAGMA table_info(shops)').all() as { name: string }[]).some((c) => c.name === 'is_mine'));
});

test('brand names are not positioning angles, and an unclear form says so', () => {
  const { shops } = world();
  shops.saveCheck(fetched('omega.example', [product('Omega Liver Calm', 40)]), NOW);
  shops.setNiche('omega.example', 1);
  shops.saveCheck(fetched('mine.example', [product('Liver Reset', 42)]), NOW);
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.ok(!r.cards.words.unique.some((w) => w.term === 'omega' || w.term.includes('omega')), JSON.stringify(r.cards.words.unique));
  assert.ok(r.cards.words.unique.some((w) => w.term === 'calm'), JSON.stringify(r.cards.words.unique));
  assert.ok(r.you[0].startsWith('You: form not clear from the product name'), r.you[0]);
});

test('heroes with an unclear form are counted apart, not as forms', () => {
  const { shops } = world();
  shops.saveCheck(fetched('omega.example', [product('Omega Liver Calm', 40, { productType: 'Supplement' })]), NOW);
  shops.setNiche('omega.example', 1);
  const f = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW }).cards.forms;
  assert.ok(!f.counts.some((c) => c.form === 'Supplement'), JSON.stringify(f));
  assert.equal(f.unclear, 1);
});

test('a marked store without a hero is still known, with its niche', () => {
  const { shops } = world();
  shops.setMine('delta.example', true);
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.equal(r.mine, null);
  assert.equal(r.mineDomain, 'delta.example');
  assert.equal(r.mineNiche, 1);
});

test('price oddities: no price is not a missing rate, $0 is no price, domains split into brand words', () => {
  const { shops } = world();
  shops.saveCheck(fetched('euro.example', [product('Leber Kapseln', 0)], 'EUR'), NOW);
  shops.saveCheck(fetched('get-dose.example', [product('Get Dose Liver Shot', 40)]), NOW);
  shops.setNiche('get-dose.example', 1);
  const r = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW });
  assert.equal(r.ratesMissing, false);
  assert.equal(r.heroes.find((h) => h.shopName === 'euro')!.priceUsd, null);
  assert.ok(!r.cards.words.unique.some((w) => w.term.includes('dose')), JSON.stringify(r.cards.words.unique));
});

test('bare pack hero variants report per pack instead of per piece', () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(
    fetched('gummy.example', [
      product('Sleep Gummies', 39.95, {
        variants: [
          { id: 'v1', title: '1 Pack', price: 39.95, available: true },
          { id: 'v2', title: '3 Pack', price: 89.85, available: true },
        ],
      }),
    ]),
    NOW,
  );
  shops.setNiche('gummy.example', 1);
  const hero = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW }).heroes[0]!;
  assert.deepEqual(hero.perUnit, { amount: 29.95, usd: 29.95, currency: 'USD', unitWord: 'per pack', tab: 'pack' });
});

test('wording when nobody else does it', () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('solo.example', [product('Solo Gummies', 30)]), NOW);
  shops.setNiche('solo.example', 1);
  shops.setMine('solo.example', true);
  const you = buildGaps(shops, { niche: 1, inStock: false, eurRates: null, now: NOW }).you.join(' | ');
  assert.ok(you.includes('You: gummies (no other heroes yet)'), you);
});

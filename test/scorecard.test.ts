import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScorecard, pickHero, scorecardLines, type ScorecardInput, type SignalId } from '../src/shared/scorecard.ts';
import type { ProductOffer, ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-22T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

function product(id: string, over: Partial<ShopProduct> = {}): ShopProduct {
  return {
    id, title: `Product ${id}`, handle: id, url: `https://x/products/${id}`, imageUrl: null, productType: '', vendor: '',
    price: 30, compareAtPrice: null, available: true, createdAt: '2024-01-01T00:00:00Z', publishedAt: null, ...over,
  };
}
function offer(productId: string, over: Partial<ProductOffer> = {}): ProductOffer {
  return {
    productId, title: '', url: '', tiers: [], subscriptions: [], guarantee: null, freeGift: null, freeShipping: null,
    trial: null, pack: null, unitPrice: null, ...over,
  };
}
function base(over: Partial<ScorecardInput> = {}): ScorecardInput {
  return {
    now: NOW, productsAvailable: true, products: [product('a'), product('b')], currency: 'USD', ranks: [], reviewCounts: [],
    offers: null, age: null, bestSellerPositions: null, variantCounts: {}, heroPick: null, offerChanges90d: 0, reviewSource: null, storeReviewCounts: [], ...over,
  };
}
const signal = (input: ScorecardInput, id: SignalId) => buildScorecard(input).signals.find((s) => s.id === id)!;

test('traffic: rising rank scores above 50', () => {
  const s = signal(base({ ranks: [{ date: daysAgo(30), rank: 459_362 }, { date: daysAgo(0), rank: 401_000 }] }), 'traffic');
  assert.equal(s.score, 82);
  assert.equal(s.reason, 'Rank 459k → 401k over the 30 days the score looks at');
});

test('traffic: falling rank clamps at 0', () => {
  assert.equal(signal(base({ ranks: [{ date: daysAgo(30), rank: 100_000 }, { date: daysAgo(0), rank: 150_000 }] }), 'traffic').score, 0);
});

test('traffic: too little history is missing', () => {
  const s = signal(base({ ranks: [{ date: daysAgo(10), rank: 100_000 }, { date: daysAgo(0), rank: 90_000 }] }), 'traffic');
  assert.equal(s.score, null);
  assert.ok(s.reason.includes('rank history'), s.reason);
  assert.equal(signal(base(), 'traffic').score, null);
});

test('traffic: 21 days are scaled to 30', () => {
  const s = signal(base({ ranks: [{ date: daysAgo(21), rank: 100_000 }, { date: daysAgo(0), rank: 90_000 }] }), 'traffic');
  assert.equal(s.score, 86);
  assert.ok(s.reason.includes('the 21 days the score looks at'), s.reason);
});

test('traffic: the window starts at the oldest rank in the last 45 days', () => {
  const ranks = [
    { date: daysAgo(200), rank: 900_000 },
    { date: daysAgo(40), rank: 100_000 },
    { date: daysAgo(30), rank: 95_000 },
    { date: daysAgo(0), rank: 90_000 },
  ];
  // 100k → 90k over 40 days = 10% → 7.5% per 30 days → 50 + 18.75
  assert.equal(signal(base({ ranks }), 'traffic').score, 69);
});

test('reviews: only products present on both dates count', () => {
  const reviewCounts = [
    { date: daysAgo(30), productId: 'a', count: 100 },
    { date: daysAgo(0), productId: 'a', count: 110 },
    { date: daysAgo(0), productId: 'b', count: 5_000 },
  ];
  assert.equal(signal(base({ reviewCounts }), 'reviews').score, 100);
});

test('reviews: 5% in 30 days scores 50; short spans are missing', () => {
  const counts = (from: number) => [
    { date: daysAgo(from), productId: 'a', count: 200 },
    { date: daysAgo(0), productId: 'a', count: 210 },
  ];
  assert.equal(signal(base({ reviewCounts: counts(30) }), 'reviews').score, 50);
  const short = signal(base({ reviewCounts: counts(7) }), 'reviews');
  assert.equal(short.score, null);
  assert.ok(short.reason.includes('Track this store daily'), short.reason);
});

test('offers: the hero bundle, subscription and guarantee', () => {
  const full = offer('a', {
    tiers: [{ label: '1 Bottle', price: 30, quantity: 1, unitPrice: 30 }, { label: '3 Bottles', price: 75, quantity: 3, unitPrice: 25 }],
    subscriptions: [{ label: 'Monthly', percent: 20 }],
    guarantee: { days: 60, quote: '' },
  });
  assert.equal(signal(base({ offers: [full] }), 'offers').score, 100);
  const singles = offer('a', { tiers: [{ label: '60 caps', price: 30, quantity: 1, unitPrice: 30 }], guarantee: { days: 30, quote: '' } });
  assert.equal(signal(base({ offers: [singles] }), 'offers').score, 30);
  const other = signal(base({ offers: [offer('b', { guarantee: { days: 30, quote: '' } })] }), 'offers');
  assert.equal(other.score, null);
  assert.ok(other.reason.includes('not read yet'), other.reason);
  assert.equal(signal(base(), 'offers').score, null);
});

test('new items: 0, 1, 2, 3 in 90 days', () => {
  const recent = (n: number) => [
    ...Array.from({ length: n }, (_, i) => product(`n${i}`, { createdAt: `${daysAgo(10)}T00:00:00Z` })),
    product('old'),
  ];
  assert.deepEqual([0, 1, 2, 3].map((n) => signal(base({ products: recent(n) }), 'newItems').score), [0, 50, 75, 100]);
  assert.equal(signal(base({ productsAvailable: false, products: [] }), 'newItems').score, null);
});

test('newness: the later date wins', () => {
  assert.equal(signal(base({ age: { registeredAt: '2010-05-01', firstArchivedAt: '2026-03-01' } }), 'newness').score, 100);
  assert.equal(signal(base({ age: { registeredAt: '2024-04-22', firstArchivedAt: null } }), 'newness').score, 50);
  assert.equal(signal(base({ age: { registeredAt: '2015-01-01', firstArchivedAt: '2015-02-01' } }), 'newness').score, 10);
  assert.equal(signal(base(), 'newness').score, null);
});

test('newness: the reason names the date it counts from, and the domain date when that is older', () => {
  const reason = (registeredAt: string | null, firstArchivedAt: string | null) => signal(base({ age: { registeredAt, firstArchivedAt } }), 'newness').reason;
  assert.equal(reason('2014-10-17', '2021-12-25'), 'First archived page copy from 2021-12, about 4 years ago (domain registered in 2014)');
  assert.equal(reason('2024-04-22', '2020-01-01'), 'Domain registered in 2024-04, about 2 years ago');
  assert.equal(reason(null, '2026-08-01'), 'First archived page copy from 2026-08, about 3 months ago');
  assert.match(reason('2026-09-25', null), /about 1 month ago/);
});

test('score is re-weighted over signals with data', () => {
  const s = buildScorecard(
    base({
      productsAvailable: false, products: [],
      ranks: [{ date: daysAgo(30), rank: 100_000 }, { date: daysAgo(0), rank: 88_000 }], // +12% → 80
      age: { registeredAt: '2026-01-01', firstArchivedAt: null }, // 100
    }),
  );
  assert.equal(s.basedOn, 2);
  assert.equal(s.score, 87);
  assert.equal(s.hero, null);
});

test('one signal gives no score', () => {
  const s = buildScorecard(base({ productsAvailable: false, products: [], age: { registeredAt: '2026-01-01', firstArchivedAt: null } }));
  assert.equal(s.basedOn, 1);
  assert.equal(s.score, null);
});

test('hero order', () => {
  const products = [product('a'), product('b', { available: true }), product('c')];
  assert.equal(pickHero(base({ products }))?.how, 'oldest product');
  assert.deepEqual(pickHero(base({ products, variantCounts: { b: 4, c: 2 } })), { product: products[1], how: 'most variants' });
  const reviewCounts = [{ date: daysAgo(1), productId: 'c', count: 900 }, { date: daysAgo(1), productId: 'a', count: 10 }];
  assert.deepEqual(pickHero(base({ products, reviewCounts, variantCounts: { b: 4 } })), { product: products[2], how: 'most reviews' });
  assert.deepEqual(pickHero(base({ products, reviewCounts, bestSellerPositions: { b: 1, a: 2 } })), { product: products[1], how: 'best seller #1' });
  assert.deepEqual(pickHero(base({ products, heroPick: 'c', bestSellerPositions: { b: 1 } })), { product: products[2], how: 'your pick' });
  assert.equal(pickHero(base({ products: [], productsAvailable: false })), null);
});

test('a stale hero pick falls back with a note', () => {
  const s = buildScorecard(base({ heroPick: 'gone' }));
  assert.equal(s.hero?.id, 'a');
  assert.equal(s.heroNote, 'The main product you picked is no longer in the store.');
});

test('lines for Ask Claude', () => {
  const s = buildScorecard(base({ ranks: [{ date: daysAgo(30), rank: 100_000 }, { date: daysAgo(0), rank: 88_000 }], age: { registeredAt: '2026-01-01', firstArchivedAt: null } }));
  const text = scorecardLines(s, 'USD').join('\n');
  assert.ok(text.includes(`Momentum ${s.score} / 100`), text);
  assert.ok(text.includes('momentum from public signals — not sales'));
  assert.ok(text.includes('Product a'));
  assert.ok(text.includes('based on 4 of 5 signals') || text.includes(`based on ${s.basedOn} of 5 signals`));
});

test('without other clues the hero is the oldest paid product', () => {
  const products = [
    product('launch', { createdAt: '2026-09-01T00:00:00Z' }),
    product('gift', { title: 'FREE - Storage Jar', createdAt: '2019-01-01T00:00:00Z' }),
    product('hero', { createdAt: '2021-03-01T00:00:00Z' }),
    product('zero', { price: 0, createdAt: '2018-01-01T00:00:00Z' }),
  ];
  assert.deepEqual(pickHero(base({ products })), { product: products[2], how: 'oldest product' });
});

test('reviews: from 0 to some reviews is full growth', () => {
  const reviewCounts = [{ date: daysAgo(30), productId: 'a', count: 0 }, { date: daysAgo(0), productId: 'a', count: 80 }];
  const s = signal(base({ reviewCounts }), 'reviews');
  assert.equal(s.score, 100);
  assert.ok(s.reason.includes('0 → 80'), s.reason);
});

test('old readings are not current momentum', () => {
  const ranks = [{ date: daysAgo(120), rank: 100_000 }, { date: daysAgo(90), rank: 80_000 }];
  const t = signal(base({ ranks }), 'traffic');
  assert.equal(t.score, null);
  assert.ok(t.reason.includes('too old'), t.reason);
  const reviewCounts = [{ date: daysAgo(80), productId: 'a', count: 100 }, { date: daysAgo(50), productId: 'a', count: 120 }];
  assert.equal(signal(base({ reviewCounts }), 'reviews').score, null);
  const fresh = signal(base({ ranks: [{ date: daysAgo(35), rank: 100_000 }, { date: daysAgo(3), rank: 90_000 }] }), 'traffic');
  assert.equal(fresh.asOf, daysAgo(3));
});

test('ties on reviews pick the same hero every time', () => {
  const products = [product('b'), product('a')];
  const reviewCounts = [{ date: daysAgo(1), productId: 'b', count: 50 }, { date: daysAgo(1), productId: 'a', count: 50 }];
  assert.equal(pickHero(base({ products, reviewCounts }))?.product.id, 'a');
  assert.equal(pickHero(base({ products, reviewCounts: [...reviewCounts].reverse() }))?.product.id, 'a');
});

test('new items leave out the hero and free gifts', () => {
  const products = [
    product('hero', { createdAt: `${daysAgo(20)}T00:00:00Z` }),
    product('gift', { title: 'FREE - Storage Jar', createdAt: `${daysAgo(10)}T00:00:00Z` }),
  ];
  assert.equal(signal(base({ products, heroPick: 'hero' }), 'newItems').score, 0);
});

test('a stale pick has no note when the store hides its products', () => {
  assert.equal(buildScorecard(base({ heroPick: 'x', products: [], productsAvailable: false })).heroNote, null);
});

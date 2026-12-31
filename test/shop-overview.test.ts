import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankChangeText, readAll, shopTakeaway, sortChanges } from '../src/shared/shop-overview.ts';
import type { ProductChange } from '../src/shared/shop.ts';

const signal = (id: string, score: number | null) => ({ id, label: id, weight: 10, score, reason: '' });
const base = {
  scorecard: { score: 47, signals: [signal('traffic', 31), signal('newItems', 100)] },
  ranks: [
    { date: '2026-11-14', rank: 270000 },
    { date: '2026-12-14', rank: 320000 },
  ],
  productsAvailable: true,
  launchesByMonth: [0, 6, 9, 3, 0, 4].map((count, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}`, count })),
  offers: null,
  policies: null,
  funnels: null,
  mine: false,
} as unknown as Parameters<typeof shopTakeaway>[0];

test('shopTakeaway names the mix of signals and the next step', () => {
  assert.equal(
    shopTakeaway(base),
    'The signs are mixed: traffic is falling, but new products still come out, slower than before. Next: press Scan this store to add their offers, shipping rules and landing pages.',
  );
});

test('shopTakeaway names only what a scan can still add', () => {
  const read = {} as never;
  assert.match(shopTakeaway({ ...base, offers: read, policies: read }), /Scan this store to add their landing pages\.$/);
  // A store that hides its products has no offers to read, so the scan is complete without them.
  assert.match(shopTakeaway({ ...base, productsAvailable: false, policies: read, funnels: read }), /Next: look at their offers and profit\.$/);
});

const launches = (counts: number[]) => counts.map((count, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}`, count }));

test('shopTakeaway gives the same launch verdict as the launch chart', () => {
  const text = (counts: number[], newItems = 100) =>
    shopTakeaway({
      ...base,
      launchesByMonth: launches(counts),
      scorecard: { ...base.scorecard, signals: [signal('newItems', newItems)] } as never,
    });
  assert.match(text([0, 1, 0, 2, 2, 2]), /new products come out faster than before/);
  assert.match(text([0, 6, 9, 1, 0, 0], 50), /traffic is falling and new products come out slower than before\./);
  assert.match(text([0, 0, 0, 0, 0, 0], 0), /no new products came out in the last 12 months/);
  assert.doesNotMatch(text([1, 1, 1, 1, 1, 1]), /new products/);
  assert.doesNotMatch(shopTakeaway({ ...base, productsAvailable: false }), /new products/);
});

test('rankChangeText says which way the rank moved, how far and over how many days', () => {
  const at = (from: number, to: number) => rankChangeText([{ date: '2026-11-14', rank: from }, { date: '2026-12-14', rank: to }]);
  assert.equal(at(270_403, 320_269), 'Traffic falling · down 49,866 places in 30 days');
  assert.equal(at(320_269, 270_403), 'Traffic growing · up 49,866 places in 30 days');
  assert.equal(at(100_000, 100_000), 'Stable · no change in 30 days');
  assert.equal(rankChangeText([]), null);
});

test('shopTakeaway says so when there is not enough data', () => {
  const text = shopTakeaway({ ...base, scorecard: { ...base.scorecard, score: null, signals: [] }, ranks: [], productsAvailable: false });
  assert.match(text, /^There is not enough data yet/);
});

test('shopTakeaway never claims growth from missing signals, and skips the next step on your own store', () => {
  const text = shopTakeaway({
    ...base,
    mine: true,
    ranks: [],
    productsAvailable: false,
    scorecard: { ...base.scorecard, score: 80, signals: [signal('traffic', null), signal('reviews', 80), signal('newItems', 50)] } as never,
  });
  assert.equal(text, 'The signs are good: reviews are growing.');
});

test('sortChanges puts new products and price changes first and removed ones last', () => {
  const c = (kind: string, productId: string) => ({ kind, productId }) as unknown as ProductChange;
  const sorted = sortChanges([c('removed', '1'), c('app_added', '2'), c('price', '3'), c('new', '4'), c('removed', '5'), c('offer_change', '6')]);
  assert.deepEqual(sorted.map((x) => x.productId), ['4', '3', '6', '2', '1', '5']);
});

test('readAll runs one read after another and goes on after a failure', async () => {
  const log: string[] = [];
  const step = (name: string, fail = false) => ({
    name,
    run: async () => {
      log.push(`start ${name}`);
      await Promise.resolve();
      log.push(`end ${name}`);
      if (fail) throw new Error('Store said no');
    },
  });
  const failures = await readAll([step('offers', true), step('policies'), step('landing pages')], (name, i) => log.push(`${i + 1} ${name}`), () => true);
  assert.deepEqual(log, [
    '1 offers', 'start offers', 'end offers',
    '2 policies', 'start policies', 'end policies',
    '3 landing pages', 'start landing pages', 'end landing pages',
  ]);
  assert.deepEqual(failures, [{ name: 'offers', message: 'Store said no' }]);
});

test('readAll stops when the page shows another shop', async () => {
  let runs = 0;
  await readAll(
    [{ name: 'a', run: async () => void runs++ }, { name: 'b', run: async () => void runs++ }],
    () => {},
    () => runs === 0,
  );
  assert.equal(runs, 1);
});

test('shopTakeaway does not say zero new reviews when the score only rounds to zero', () => {
  const text = shopTakeaway({ ...base, ranks: [], productsAvailable: false, scorecard: { ...base.scorecard, signals: [signal('reviews', 0)] } as never });
  assert.match(text, /few or no new reviews came in/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nicheColour, nicheHealthChecks, nicheName, nicheTags, setNiches } from '../src/shared/niche-registry.ts';
import { restoreLibraryState } from '../src/shared/remembered-shapes.ts';
import { restoreDraftNiche } from '../src/shared/niches.ts';

const LIST = [
  { id: 1, name: 'Health & Supplements', colour: '#8a5a00', tags: ['joint', 'sleep'], trendIgnore: [], healthChecks: true, position: 2 },
  { id: 2, name: 'Pet Supplies', colour: '#2b5c9a', tags: ['calming'], trendIgnore: [], healthChecks: true, position: 3 },
  { id: 5, name: 'Skin care', colour: '#8e3a6e', tags: ['serum', 'joint'], trendIgnore: [], healthChecks: false, position: 1 },
];

test('the registry answers names, colours, tags and health checks', () => {
  setNiches(LIST);
  assert.equal(nicheName(5), 'Skin care');
  assert.equal(nicheName(null), null);
  assert.equal(nicheName(99), null);
  assert.equal(nicheColour(2), '#2b5c9a');
  assert.deepEqual(nicheTags(5), ['serum', 'joint']);
  assert.deepEqual(nicheTags(null), ['serum', 'joint', 'sleep', 'calming'], 'all niches, in list order, without repeats');
  assert.equal(nicheHealthChecks(5), false);
  assert.equal(nicheHealthChecks(null), true);
  assert.equal(nicheHealthChecks(99), true, 'unknown niche keeps the protection');
});

test('old saved niche words map to the starter niches; gone ids fall back to any', () => {
  setNiches(LIST);
  const d = { filter: {}, sort: { key: 'checkedAt' as const, desc: true } };
  assert.equal(restoreLibraryState({ filter: { niche: 'pets' }, sort: d.sort }, d).filter.niche, 2);
  assert.equal(restoreLibraryState({ filter: { niche: 'health' }, sort: d.sort }, d).filter.niche, 1);
  assert.equal(restoreLibraryState({ filter: { niche: 99 }, sort: d.sort }, d).filter.niche, undefined);
  assert.equal(restoreLibraryState({ filter: { niche: 'none' }, sort: d.sort }, d).filter.niche, 'none');
  assert.equal(restoreDraftNiche('pets', LIST), 2);
  assert.equal(restoreDraftNiche(5, LIST), 5);
  assert.equal(restoreDraftNiche(99, LIST), null);
  assert.equal(restoreDraftNiche('', LIST), null);
});

test('texts without a niche say "all my niches"', async () => {
  setNiches(LIST);
  const { shopPrompt } = await import('../src/shared/claude-export.ts');
  const base = {
    domain: 'x.example', url: 'https://x.example/', name: 'X', description: null, imageUrl: null, isShopify: true,
    myshopifyDomain: null, theme: null, currency: 'USD', country: 'US', socials: {}, tech: [], productsAvailable: true,
    productsTruncated: false, products: [],
    stats: { productCount: 0, newLast30d: 0, newLast90d: 0, minPrice: null, maxPrice: null, medianPrice: null, onSaleShare: null, inStockShare: null },
    launchesByMonth: [], ranks: [], changes: [], previousCheckAt: null, checkedAt: '', tracked: false, lastError: null,
    offers: null, reviews: null, reviewsUnavailable: null, policies: null, age: null, bestSellers: null, bestSellersRead: false, notes: [], scorecard: { score: null, basedOn: 0, total: 5, hero: null, heroNote: null, signals: [], offerChanges90d: 0 }, mine: false, reviewPlatforms: { found: null, hero: null, store: null, trustpilot: null, shapeWarning: false },
  };
  assert.match(shopPrompt({ ...base, niche: null }), /all my niches/);
  assert.match(shopPrompt({ ...base, niche: 5 }), /Skin care/);
});

test('a saved niche filter is kept while the niche list has not loaded yet', () => {
  setNiches([]);
  const d = { filter: {}, sort: { key: 'checkedAt' as const, desc: true } };
  assert.equal(restoreLibraryState({ filter: { niche: 5 }, sort: d.sort }, d).filter.niche, 5);
  setNiches(LIST);
});

test('a niche that no longer exists falls back to "any" once the list has loaded', async () => {
  const { validNiche } = await import('../src/shared/niche-registry.ts');
  assert.equal(validNiche(5, LIST, true), 5);
  assert.equal(validNiche(99, LIST, true), null);
  assert.equal(validNiche('none', LIST, true), 'none');
  assert.equal(validNiche(99, [], false), 99, 'kept until the list has loaded');
  assert.equal(validNiche(null, LIST, true), null);
});

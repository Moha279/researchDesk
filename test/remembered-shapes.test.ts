import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  restoreAdsDoctorState,
  restoreGapsState,
  restoreInsideState,
  restoreLibraryState,
  restoreMarginState,
  restoreScriptPacerState,
  restoreTrendsState,
  restoreWatchFilter,
} from '../src/shared/remembered-shapes.ts';

test('saved Watch filters with a wrong shape fall back to the defaults', () => {
  const d = { types: [], onlyChanged: true, sort: 'changes' as const };
  assert.deepEqual(restoreWatchFilter({ types: null }, d), d);
  assert.deepEqual(restoreWatchFilter({ types: ['drop', 'joy'], onlyChanged: false, sort: 'rank' }, d), { types: ['drop'], onlyChanged: false, sort: 'rank' });
  assert.deepEqual(restoreWatchFilter('garbage', d), d);
});

test('saved Trends filters with a wrong shape fall back to the defaults', () => {
  const d = { country: '', minShops: 2 as const, hide: [] as string[] };
  assert.deepEqual(restoreTrendsState({ hide: 'organic' }, d), d);
  assert.deepEqual(restoreTrendsState({ country: 'GB', minShops: 7, hide: ['gummies', 4] }, d), { country: 'GB', minShops: 2, hide: ['gummies'] });
});

test('saved My shops state with a wrong shape falls back to the defaults', () => {
  const d = { filter: {}, sort: { key: 'checkedAt' as const, desc: true } };
  assert.deepEqual(restoreLibraryState({ filter: null }, d), d);
  assert.deepEqual(restoreLibraryState({ filter: { tracked: true, price: 'cheap' }, sort: { key: 'nope', desc: 1 } }, d), { filter: { tracked: true }, sort: d.sort });
  assert.deepEqual(restoreLibraryState({ filter: { country: 'GB', launched: 30 }, sort: { key: 'rank', desc: false } }, d), { filter: { country: 'GB', launched: 30 }, sort: { key: 'rank', desc: false } });
});

test('saved Price map searches with a wrong shape fall back to the defaults', async () => {
  const { restorePriceState } = await import('../src/shared/remembered-shapes.ts');
  const d = { keyword: '', niche: null, domains: [] as string[], inStock: false };
  assert.deepEqual(restorePriceState(null, d), d);
  assert.deepEqual(restorePriceState({ keyword: 'liver', niche: 'x', domains: ['a.com', 3], inStock: 'yes' }, d), { keyword: 'liver', niche: null, domains: ['a.com'], inStock: false });
  assert.deepEqual(restorePriceState({ keyword: 'x'.repeat(300), niche: 2, domains: 'a', inStock: true }, d), { keyword: 'x'.repeat(200), niche: 2, domains: [], inStock: true });
});

test('Gaps choices are restored safely', () => {
  const d = { niche: null, inStock: false, nicheChosen: false };
  assert.deepEqual(restoreGapsState({ niche: 2, inStock: true }, d), { niche: 2, inStock: true, nicheChosen: false });
  assert.deepEqual(restoreGapsState({ niche: 'x', inStock: 'yes' }, d), d);
  assert.deepEqual(restoreGapsState(null, d), d);
});

test("What's inside choices are restored safely", () => {
  const d = { niche: null, nicheChosen: false };
  assert.deepEqual(restoreInsideState({ niche: 3, nicheChosen: true }, d), { niche: 3, nicheChosen: true });
  assert.deepEqual(restoreInsideState({ niche: 1.5, nicheChosen: 'no' }, d), d);
  assert.deepEqual(restoreInsideState('x', d), d);
});

test('Margin calculator inputs are restored safely', () => {
  const d = { unitCost: '8', shippingCost: '5', shippingCharged: '5', feePercent: '2.9', feeFixed: '0.30' };
  assert.deepEqual(
    restoreMarginState({ unitCost: '10', shippingCost: 12, shippingCharged: '4.99', feePercent: '3.5', feeFixed: null }, d),
    { unitCost: '10', shippingCost: '5', shippingCharged: '4.99', feePercent: '3.5', feeFixed: '0.30' },
  );
  assert.deepEqual(restoreMarginState(null, d), d);
});

test('ScriptPacerState is restored safely with mode guard and text length cap', async () => {
  const { SCRIPT_TEMPLATES } = await import('../src/shared/script-pacer.ts');
  const d = { mode: 'vsl' as const, text: SCRIPT_TEMPLATES[0]!.text };
  assert.deepEqual(restoreScriptPacerState(null, d), d);
  assert.deepEqual(restoreScriptPacerState({ mode: 'bad', text: 123 }, d), d);
  assert.deepEqual(
    restoreScriptPacerState({ mode: 'kling', text: 'A'.repeat(15_000) }, d),
    { mode: 'kling', text: 'A'.repeat(12_000) },
  );
});

test('AdsDoctorState clamps negatives, enforces integer counts, and filters redLinesChecked IDs', async () => {
  const {
    DEFAULT_GOOGLE_SHOPPING_INPUT,
    DEFAULT_META_ADSET_INPUT,
    DEFAULT_SEARCH_TERMS,
  } = await import('../src/shared/ads-doctor.ts');
  const d = {
    platform: 'meta' as const,
    meta: DEFAULT_META_ADSET_INPUT,
    google: DEFAULT_GOOGLE_SHOPPING_INPUT,
    searchTerms: DEFAULT_SEARCH_TERMS,
  };
  assert.deepEqual(restoreAdsDoctorState('bad', d), d);

  const restored = restoreAdsDoctorState(
    {
      platform: 'google',
      meta: {
        spend: -10,
        breakEvenCpp: NaN,
        purchases: 2.9,
        addToCarts: -3,
        linkCtrPercent: 2.2,
        linkCpc: 1.1,
        hookRatePercent: 34,
        frequency: 1.5,
        daysRunning: 3,
      },
      google: {
        title: 'T'.repeat(350),
        brandName: 'B'.repeat(150),
        headTerm: 'H'.repeat(150),
        monthlyBudget: -50,
        breakEvenRoas: 2.5,
        currentRoas: 'x',
        currentCpo: 20,
        breakEvenCpo: 30,
        redLinesChecked: ['address', 'bogus-id', 'address', 'checkout'],
      },
      searchTerms: 'Q'.repeat(6_000),
    },
    d,
  );
  assert.equal(restored.platform, 'google');
  assert.equal(restored.meta.spend, d.meta.spend);
  assert.equal(restored.meta.breakEvenCpp, d.meta.breakEvenCpp);
  assert.equal(restored.meta.purchases, 2);
  assert.equal(restored.meta.addToCarts, d.meta.addToCarts);
  assert.equal(restored.meta.linkCtrPercent, 2.2);
  assert.equal(restored.google.title.length, 300);
  assert.equal(restored.google.brandName.length, 100);
  assert.equal(restored.google.headTerm.length, 100);
  assert.equal(restored.google.monthlyBudget, d.google.monthlyBudget);
  assert.equal(restored.google.currentRoas, d.google.currentRoas);
  assert.deepEqual(restored.google.redLinesChecked, ['address', 'checkout']);
  assert.equal(restored.searchTerms.length, 5_000);

  const clamped = restoreAdsDoctorState(
    {
      platform: 'meta',
      meta: {
        spend: Infinity,
        breakEvenCpp: -Infinity,
        purchases: 10,
        addToCarts: 5,
        linkCtrPercent: 250,
        linkCpc: 5000,
        hookRatePercent: 180,
        frequency: 999,
        daysRunning: 9999,
      },
      google: { currentRoas: 500, breakEvenRoas: 150 },
    },
    d,
  );
  assert.equal(clamped.meta.spend, d.meta.spend);
  assert.equal(clamped.meta.breakEvenCpp, d.meta.breakEvenCpp);
  assert.equal(clamped.meta.linkCtrPercent, 100);
  assert.equal(clamped.meta.linkCpc, 1000);
  assert.equal(clamped.meta.hookRatePercent, 100);
  assert.equal(clamped.meta.frequency, 100);
  assert.equal(clamped.meta.daysRunning, 3650);
  assert.equal(clamped.google.currentRoas, 100);
  assert.equal(clamped.google.breakEvenRoas, 100);
});

test('restoreHeroActiveId validates saved candidate ID strings cleanly', async () => {
  const { restoreHeroActiveId } = await import('../src/shared/remembered-shapes.ts');
  assert.equal(restoreHeroActiveId(null, 'c1'), 'c1');
  assert.equal(restoreHeroActiveId(123, 'c1'), 'c1');
  assert.equal(restoreHeroActiveId('   ', 'c1'), 'c1');
  assert.equal(restoreHeroActiveId(' c-123 ', 'c1'), 'c-123');
  assert.equal(restoreHeroActiveId('x'.repeat(60), 'c1'), 'x'.repeat(40));
});

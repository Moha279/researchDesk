import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMAND_NOTE, formOf, gapsCsv, gapsPrompt, openFormsForDisplay, priceBand, sortHeroes, thinNote, type GapsResult, type HeroRow } from '../src/shared/gaps.ts';
import { restoreGapsState } from '../src/shared/remembered-shapes.ts';

test('form of a hero', () => {
  assert.equal(formOf('Joint Chews for Dogs', [], '').form, 'chews');
  assert.equal(formOf('Magnesium Complex', ['60 Capsules'], '').form, 'capsules');
  assert.equal(formOf('Kollagen Pulver', [], '').form, 'powder');
  assert.equal(formOf('Dose for your Liver', ['2oz / 24 Pack'], 'Liquid').form, 'liquid');
  assert.equal(formOf('Sleep Gummies', ['Vegan Kapseln'], '').form, 'gummies', 'title wins over variants');
  assert.equal(formOf('Vitamin D3 Tropfen', [], '').form, 'liquid');
  assert.deepEqual(formOf('Gift Card', [], 'Gift Card'), { form: 'Gift Card', listed: false });
  assert.deepEqual(formOf('Mystery Box', [], ''), { form: 'other', listed: false });
  assert.equal(formOf('Magnesium Complex', ['60 Capsules'], '').listed, true);
});

test('unknown product forms never appear as open opportunities', () => {
  assert.deepEqual(openFormsForDisplay({ counts: [], open: ['gummies', 'softgels'], unclear: 1 }), []);
  assert.deepEqual(openFormsForDisplay({ counts: [{ form: 'capsules', heroes: 2 }], open: ['powder'], unclear: 0 }), ['powder']);
});

test('thin Gaps caution says the map can change as more stores are added', () => {
  assert.equal(thinNote(3), 'Only 3 main products so far, so this can change.');
  assert.equal(thinNote(1), 'Only 1 main product so far, so this can change.');
});

test('price bands', () => {
  assert.deepEqual([19.99, 20, 34.99, 35, 50, 74.99, 75, 120].map(priceBand), ['<$20', '$20–35', '$20–35', '$35–50', '$50–75', '$50–75', '$75+', '$75+']);
});

const hero = (over: Partial<HeroRow> = {}): HeroRow => ({
  domain: 'a.example', shopName: 'A, Inc', mine: false, productId: '1', title: 'Liver Shot', url: 'https://a.example/products/x', imageUrl: null,
  form: 'liquid', formListed: true, price: 39, currency: 'USD', priceUsd: 39,
  perUnit: { usd: 1.62, amount: 1.62, currency: 'USD', unitWord: 'per serving', tab: 'serving' },
  offers: { read: true, bundle: true, subscription: 20, guarantee: 30 },
  reviews: { count: 13195, source: 'Okendo', wholeStore: false }, momentum: 53, available: true, ...over,
});
const result = (heroes: HeroRow[]): GapsResult => ({
  niche: 1, heroes, mine: null, mineDomain: null, mineNiche: null, mineElsewhere: false, thin: true, noProducts: 1, ratesMissing: false, you: [],
  cards: {
    forms: { counts: [{ form: 'liquid', heroes: 1 }], open: ['powder'], unclear: 0 },
    bands: { counts: [{ band: '$35–50', heroes: 1, empty: false }], leftOut: 0, byForm: [] },
    offers: { read: 1, notRead: 0, bundle: 1, subscription: 1, guarantee: 1, commonGuaranteeDays: 30, standout: [] },
    proof: { leaders: [{ shopName: 'A, Inc', count: 13195 }], median: 13195, none: 0 },
    words: { crowded: [], unique: [{ term: 'shot', shopName: 'A, Inc' }] },
  },
});

test('CSV of the hero map', () => {
  const [head, line] = gapsCsv(result([hero()])).split('\r\n');
  assert.equal(head, 'Store,My store,Hero product,Form,Price,Currency,Price ≈ $,Band,Price per unit ≈ $,Unit,Bundle,Subscription,Guarantee days,Verified reviews,Review source,Momentum,Link');
  assert.equal(line, '"A, Inc",,Liver Shot,liquid,39,USD,39,$35–50,1.62,per serving,yes,20%,30,13195,Okendo,53,https://a.example/products/x');
});

test('Ask Claude for positioning options', () => {
  const text = gapsPrompt(result([hero(), hero({ shopName: 'B', title: 'Milk Thistle Caps', reviews: null })]), 'Health & Supplements');
  for (const part of ['3 positioning options', DEMAND_NOTE, 'verified', 'Liver Shot', 'Milk Thistle Caps', 'no verified reviews', 'Open forms: powder']) {
    assert.ok(text.includes(part), part);
  }
});

test('the Ask Claude text does not call a form open while some forms are unknown', () => {
  const r = result([hero()]);
  const text = gapsPrompt({ ...r, cards: { ...r.cards, forms: { ...r.cards.forms, open: ['powder'], unclear: 1 } } }, 'Pets');
  assert.ok(!text.includes('Open forms'));
});

test('form from the pack size read on the page, then volume sizes', () => {
  assert.equal(formOf('Happy Liver', [], 'Supplement', { pack: 'capsules' }).form, 'capsules');
  assert.equal(formOf('Happy Liver', [], 'Supplement', { pack: 'gummies' }).form, 'gummies');
  assert.equal(formOf('Liver Reset', ['500 ml'], 'Supplement', { volume: true }).form, 'liquid');
  assert.deepEqual(formOf('Happy Liver', [], 'Supplement', {}), { form: 'Supplement', listed: false });
});

test('"Öl" is a word, not any word ending in -ol', () => {
  assert.equal(formOf('Cholesterol Control', [], '').listed, false);
  assert.equal(formOf('Hanf Öl 10%', [], '').form, 'serum');
  assert.equal(formOf('CBD Oil', [], '').form, 'serum');
});

test('form words that misfire in other niches', () => {
  assert.equal(formOf('Tea Tree Oil', [], '').form, 'serum');
  assert.notEqual(formOf('Cotton Tea Towel', [], '').form, 'tea');
  assert.notEqual(formOf('Baseball Caps', [], '').form, 'capsules');
  assert.equal(formOf('Milk Thistle Caps', [], '').form, 'capsules');
  assert.notEqual(formOf('Salbei Bonbons', [], '').form, 'cream');
  assert.equal(formOf('Ringelblumen Salbe', [], '').form, 'cream');
});

test('sorting heroes keeps missing values last, also for price per unit', () => {
  const h = (domain: string, perUnit: number | null, tab = 'pill') => ({
    domain, shopName: domain, mine: false, productId: domain, title: domain, url: '', imageUrl: null, form: 'other', formListed: false,
    price: 10, currency: 'USD', priceUsd: 10, perUnit: perUnit === null ? null : { usd: perUnit, amount: perUnit, currency: 'USD', unitWord: 'per capsule', tab },
    offers: { read: false, bundle: false, subscription: null, guarantee: null }, reviews: null, momentum: null, available: true,
  });
  const rows = [h('none', null), h('b', 0.5), h('a', 0.2)];
  assert.deepEqual(sortHeroes(rows, 'perUnit', false).map((r) => r.domain), ['a', 'b', 'none']);
  assert.deepEqual(sortHeroes(rows, 'perUnit', true).map((r) => r.domain), ['b', 'a', 'none']);
  const forms = [{ ...h('x', null), form: 'Supplement', formListed: false }, { ...h('y', null), form: 'capsules', formListed: true }];
  assert.deepEqual(sortHeroes(forms, 'form', false).map((r) => r.domain), ['y', 'x'], 'unclear sorts as "unclear"');
});

test('Gaps choices remember whether the niche was chosen', () => {
  const d = { niche: null, inStock: false, nicheChosen: false };
  assert.deepEqual(restoreGapsState({ niche: 2, inStock: false, nicheChosen: true }, d), { niche: 2, inStock: false, nicheChosen: true });
});

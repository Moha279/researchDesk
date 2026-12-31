import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packCount, readSizes, sizesFor, TAB_LABELS, TAB_UNIT_WORDS } from '../src/shared/sizes.ts';

const one = (text: string) => {
  const s = readSizes(text);
  assert.equal(s.length, 1, `${text}: ${JSON.stringify(s)}`);
  return s[0];
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.2, `${a} vs ${b}`);

test('counts, weights and volumes', () => {
  assert.deepEqual(one('60 Capsules'), { tab: 'pill', amount: 60, text: '60 Capsules' });
  assert.deepEqual([one('120ct').tab, one('120ct').amount], ['piece', 120]);
  assert.equal(one('8 fl oz').tab, 'volume');
  near(one('8 fl oz').amount, 236.6);
  assert.equal(one('1 lb').tab, 'weight');
  near(one('1 lb').amount, 453.6);
  assert.deepEqual([one('250ml').tab, one('250ml').amount], ['volume', 250]);
  assert.deepEqual([one('2 kg').tab, one('2 kg').amount], ['weight', 2000]);
  assert.deepEqual([one('16 oz bag').tab, Math.round(one('16 oz bag').amount)], ['weight', 454]);
  assert.deepEqual([one('30 Soft Chews').tab, one('30 Soft Chews').amount], ['chew', 30]);
  assert.deepEqual([one('30 servings').tab, one('30 servings').amount], ['serving', 30]);
  assert.deepEqual([one('90 softgels').tab, one('90 softgels').amount], ['pill', 90]);
  assert.deepEqual(readSizes('Liver Support Formula'), []);
});

test('packs multiply', () => {
  assert.deepEqual([one('3 x 60 capsules').tab, one('3 x 60 capsules').amount], ['pill', 180]);
  assert.equal(one('2-Pack / 60 Gummies').amount, 120);
  assert.equal(one('60 capsules - 2 pack').amount, 120);
  const bogo = sizesFor('Liver Support 60 Capsules', 'Buy 2 Get 1 Free');
  assert.deepEqual(bogo.map((s) => [s.tab, s.amount]), [['pill', 180]]);
  assert.deepEqual([one('3 pack').tab, one('3 pack').amount], ['pack', 3]);
  assert.deepEqual([one('60 pieces').tab, one('60 pieces').amount], ['piece', 60]);
  assert.deepEqual(sizesFor('Sleep Gummies', '3 Pack').map((s) => [s.tab, s.amount]), [['pack', 3]]);
  assert.deepEqual([one('Low Sugar / 84 Packs').tab, one('Low Sugar / 84 Packs').amount], ['pack', 84]);
  assert.equal(TAB_UNIT_WORDS.pack, 'per pack');
  assert.equal(TAB_LABELS.pack, 'Per pack');
  assert.equal(TAB_UNIT_WORDS.piece, 'per piece');
  assert.equal(packCount('Pack of 4'), 4);
  assert.equal(packCount('Buy 2 Get 1 Free'), 3);
  assert.equal(packCount('3-Pack'), 3);
  assert.equal(packCount('Low Sugar / 84 Packs'), 84);
  assert.equal(packCount('Single'), null);
});

test('two kinds and two tabs', () => {
  assert.deepEqual(readSizes('60 gummies, 150 g').map((s) => s.tab), ['chew', 'weight']);
  assert.deepEqual(readSizes('60 capsules (30 servings)').map((s) => s.tab), ['pill', 'serving']);
  assert.deepEqual(readSizes('60 caps, 2 x 30 caps').map((s) => [s.tab, s.amount]), [['pill', 60]]);
});

test('variant beats title; flavour-only variants keep the title size', () => {
  assert.deepEqual(sizesFor('Gut Health 30 capsules', '90 Capsules').map((s) => s.amount), [90]);
  assert.deepEqual(sizesFor('Gut Health 30 capsules', 'Berry').map((s) => s.amount), [30]);
  assert.deepEqual(sizesFor('Gut Health 30 capsules', null).map((s) => s.amount), [30]);
  assert.deepEqual(sizesFor('Dog Bed', 'Large / Grey'), []);
  assert.deepEqual(sizesFor('Dog Bed', 'Default Title'), []);
});

test('subscribe words never change the size', () => {
  assert.deepEqual(sizesFor('Collagen 300 g', 'Subscribe & Save').map((s) => [s.tab, s.amount]), [['weight', 300]]);
  assert.deepEqual(sizesFor('Collagen 300 g', 'One-time purchase').map((s) => s.amount), [300]);
});

test('plain "oz" is volume for liquids, and marked unclear otherwise', () => {
  const drink = sizesFor('Daily Liver Shot 2 oz', null, 'Drinks');
  assert.deepEqual(drink.map((s) => s.tab), ['volume']);
  assert.ok(Math.abs(drink[0].amount - 59.14) < 0.1);
  assert.deepEqual(sizesFor('Cold Pressed Juice', '16 oz').map((s) => s.tab), ['volume']);
  const unclear = sizesFor('Dose for your Liver', '20oz / 6 Pack', 'Liver Product');
  assert.deepEqual(unclear.map((s) => s.tab), ['weight']);
  assert.match(unclear[0].text, /could be fl oz/);
  assert.deepEqual(sizesFor('Beef Jerky 3 oz', null).map((s) => s.text), ['3 oz (could be fl oz)']);
  assert.deepEqual(sizesFor('Shampoo 8 fl oz', null).map((s) => s.tab), ['volume'], 'fl oz is always volume');
});

test('numbers inside names are not sizes', () => {
  for (const name of ['Omega-3 Softgels', 'B12 Gummies', 'Vitamin D3 Gummies', 'CoQ10 Softgels', 'Ashwagandha KSM-66 Capsules', 'Q10 Capsules 30', 'Kids 2-in-1 Chews', '5-HTP Capsules']) {
    assert.deepEqual(readSizes(name), [], name);
  }
  assert.deepEqual(readSizes('Vitamin D3 K2 Gummies 60 Count').map((s) => [s.tab, s.amount]), [['piece', 60]]);
  assert.deepEqual(readSizes('Omega-3 Fish Oil 120 Softgels').map((s) => [s.tab, s.amount]), [['pill', 120]]);
});

test('thousands separators', () => {
  assert.deepEqual(readSizes('1,000 Tablets').map((s) => s.amount), [1000]);
  assert.deepEqual(readSizes('1.000 Tabs').map((s) => s.amount), [1000]);
  assert.deepEqual(readSizes('2,5 kg').map((s) => s.amount), [2500]);
  assert.deepEqual(readSizes('1.5 L').map((s) => s.amount), [1500]);
});

test('nutrition amounts are not pack weights', () => {
  assert.deepEqual(readSizes('Protein Bar 20g Protein (12 Bars)'), []);
  assert.deepEqual(readSizes('Collagen Powder 10g Protein 300g').map((s) => [s.tab, s.amount]), [['weight', 300]]);
  assert.deepEqual(readSizes('Brownies 1g sugar 12 count').map((s) => [s.tab, s.amount]), [['piece', 12]]);
});

test('coffee beans in oz stay weight; a coffee drink is volume', () => {
  assert.deepEqual(sizesFor('Dark Roast Coffee 12oz', null).map((s) => s.tab), ['weight']);
  assert.deepEqual(sizesFor('Cold Brew Coffee 12 oz Can', null).map((s) => s.tab), ['volume']);
});

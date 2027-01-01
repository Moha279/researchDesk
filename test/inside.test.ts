import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  costPerServing, flagsOf, insideCsv, insideLines, insidePrompt, insideRows, nameKey, STATUS_TEXT,
  type Active, type InsideHero, type InsideRead, type InsideResult,
} from '../src/shared/inside.ts';
import { teardownReportText, type Teardown } from '../src/shared/teardown.ts';

const empty: InsideRead = {
  status: 'none', actives: [], blends: [], servingSize: null, servings: null, other: null, contains: null, freeOf: null,
  specs: [], images: [], clinicalClaim: false, price: null,
};
const act = (raw: string, amount: number | null, extra: Partial<Active> = {}): Active => ({
  name: raw, key: nameKey(raw), amount, unit: amount === null ? null : 'mg', dv: null, note: null, inBlend: false, raw, ...extra,
});
const hero = (domain: string, read: InsideRead | null, extra: Partial<InsideHero> = {}): InsideHero => ({
  domain, shopName: domain, mine: false, title: `${domain} hero`, url: `https://${domain}/products/hero`, currency: 'USD',
  teardownId: read ? 1 : null, readAt: read ? '2026-10-22T00:00:00Z' : null, read, costPerServing: null, flags: read ? flagsOf(read) : [], ...extra,
});

test('names match across brands; turmeric stays apart from curcumin', () => {
  const thistle = nameKey('Organic Milk Thistle ( Silybum marianum ) Extract 30:1 (Seed)');
  assert.equal(thistle, 'milk thistle');
  assert.equal(nameKey('Milk Thistle (80% Silymarin)'), thistle);
  assert.equal(nameKey('Silymarin'), thistle);
  assert.equal(nameKey('N-Acetyl-L-Cysteine'), 'nac');
  assert.equal(nameKey('N-Acetyl-Cysteine (NAC)'), 'nac');
  assert.equal(nameKey('NAC'), 'nac');
  assert.equal(nameKey('Choline (as Choline Citrate)'), nameKey('Choline Bitartrate'));
  assert.notEqual(nameKey('Turmeric'), nameKey('Curcumin'));
  assert.equal(nameKey('Tumeric Extract'), 'turmeric');
});

test('cost per serving from the price and the servings', () => {
  const r: InsideRead = { ...empty, status: 'full', servings: 30, price: { amount: 50, kind: 'one-time' } };
  assert.deepEqual(costPerServing(r, 'USD', null), { usd: 1.67, amount: 1.67, kind: 'one-time' });
  assert.deepEqual(costPerServing(r, 'EUR', null), { usd: null, amount: 1.67, kind: 'one-time' });
  assert.deepEqual(costPerServing(r, 'EUR', { EUR: 1, USD: 1.1 }), { usd: 1.83, amount: 1.67, kind: 'one-time' });
  assert.equal(costPerServing({ ...r, servings: null }, 'USD', null), null);
  assert.equal(costPerServing({ ...r, price: null }, 'USD', null), null);
});

test('flags are facts from the page text', () => {
  const blend: InsideRead = { ...empty, status: 'full', servings: 30, blends: [{ name: 'X Blend', total: 100, unit: 'mg', members: [] }] };
  assert.deepEqual(flagsOf(blend), ['Hidden doses: proprietary blend (100 mg total)']);
  assert.deepEqual(flagsOf({ ...blend, blends: [{ name: 'X Blend', total: null, unit: null, members: [] }] }), ['Hidden doses: proprietary blend']);
  assert.deepEqual(flagsOf({ ...empty, status: 'names', clinicalClaim: true }), [
    'Clinical doses claimed — no amounts in the page text (images not read)',
  ]);
  assert.deepEqual(flagsOf({ ...empty, status: 'full', servings: 30, clinicalClaim: true }), []);
  assert.deepEqual(flagsOf({ ...empty, status: 'full', servings: 20 }), [
    'Under 30 servings — 30 servings is not always 30 days; check the daily use',
  ]);
});

test('side by side: one row per matched ingredient, notes kept, tags only when they mean something', () => {
  const livana: InsideRead = {
    ...empty, status: 'full', servings: 30,
    actives: [
      act('Organic Milk Thistle ( Silybum marianum ) Extract 30:1 (Seed)', 200, { note: '30:1' }),
      act('N-Acetyl-L-Cysteine', null, { inBlend: true }),
    ],
  };
  const uvola: InsideRead = { ...empty, status: 'amounts', actives: [act('Milk Thistle Extract', 300), act('Inositol', 200)] };
  const ritual: InsideRead = { ...empty, status: 'names', actives: [act('Milk Thistle (80% Silymarin)', null, { note: '80% Silymarin' }), act('N-Acetyl-Cysteine (NAC)', null)] };
  const heroes = [hero('livana.com', livana), hero('uvola.com', uvola), hero('ritual.shop', ritual), hero('dose.co', null)];
  const { rows, specs } = insideRows(heroes);
  assert.equal(specs, false);
  const thistle = rows.find((r) => r.key === 'milk thistle')!;
  assert.equal(rows[0], thistle);
  assert.equal(thistle.usedBy, 3);
  assert.equal(thistle.tag, 'everyone');
  assert.equal(thistle.cells['livana.com']!.text, '200 mg · 30:1');
  assert.equal(thistle.cells['uvola.com']!.text, '300 mg');
  assert.equal(thistle.cells['ritual.shop']!.text, 'listed, no dose · 80% Silymarin');
  assert.equal(thistle.cells['dose.co'], null);
  const nac = rows.find((r) => r.key === 'nac')!;
  assert.equal(nac.cells['livana.com']!.text, 'in blend');
  assert.equal(nac.usedBy, 2);
  assert.equal(nac.tag, null);
  assert.equal(rows.find((r) => r.key === 'inositol')!.tag, 'only one');

  // With two read heroes, sharing an ingredient is not "everyone".
  const two = insideRows([hero('livana.com', livana), hero('uvola.com', uvola)]);
  assert.equal(two.rows.find((r) => r.key === 'milk thistle')!.tag, null);
});

test('specs niches compare spec keys', () => {
  const a: InsideRead = { ...empty, specs: [{ key: 'material', value: 'cotton' }] };
  const b: InsideRead = { ...empty, specs: [{ key: 'material', value: 'linen' }, { key: 'weight', value: '300 g' }] };
  const { rows, specs } = insideRows([hero('a.com', a), hero('b.com', b)]);
  assert.equal(specs, true);
  assert.equal(rows[0].key, 'material');
  assert.equal(rows[0].cells['b.com']!.text, 'linen');
});

const result = (): InsideResult => {
  const livana: InsideRead = {
    ...empty, status: 'full', servings: 30, price: { amount: 50, kind: 'one-time' },
    actives: [act('Milk Thistle', 200)], blends: [{ name: 'LivaSorb Proprietary Blend', total: 100, unit: 'mg', members: ['NAC'] }],
  };
  const heroes = [hero('livana.com', livana, { title: 'Complete Liver Support', costPerServing: { usd: 1.67, amount: 1.67, kind: 'one-time' } }), hero('dose.co', null, { title: 'Dose for your liver' })];
  return { niche: null, mineNiche: null, heroes, ...insideRows(heroes), ratesMissing: false };
};

test('CSV: one row per ingredient and hero', () => {
  const csv = insideCsv(result());
  assert.equal(
    csv.split('\r\n')[0],
    'Store,Hero product,Ingredient as written,Matched name,Amount,Unit,% DV,Note,In blend,Status,Servings,Cost per serving ≈ $,Price used',
  );
  assert.ok(csv.includes('livana.com,Complete Liver Support,Milk Thistle,milk thistle,200,mg'), csv);
});

test('Ask Claude names the limits and every hero and flag', () => {
  const p = insidePrompt(result(), 'Liver');
  for (const s of ["as written on the brands' pages", 'not checked', 'published research', 'Complete Liver Support', 'Dose for your liver', 'Hidden doses: proprietary blend (100 mg total)']) {
    assert.ok(p.includes(s), s);
  }
});

test('the teardown report includes what is inside', () => {
  const base = {
    id: 1, url: 'https://x.com/products/a', finalUrl: 'https://x.com/products/a', pageKey: 'x.com/products/a', domain: 'x.com', handle: 'a',
    title: 'A', isProductPage: true, items: [], risky: [], riskyPenalty: 0, score: 50, version: 2 as const, readAt: '2026-10-22T00:00:00Z',
    shop: null, previous: null,
  } satisfies Teardown;
  assert.ok(!teardownReportText(base).includes("What's inside"));
  const withInside = teardownReportText({ ...base, inside: { ...empty, status: 'amounts', actives: [act('Inositol', 200)] } });
  assert.ok(withInside.includes("What's inside"));
  assert.ok(withInside.includes(STATUS_TEXT.amounts));
  assert.ok(withInside.includes('Inositol: 200 mg'));
  assert.deepEqual(insideLines({ ...empty }), [STATUS_TEXT.none]);
});

test('plant parts do not split an ingredient into two rows', () => {
  assert.equal(nameKey('Dandelion Root Extract'), nameKey('Organic Dandelion Extract'));
  assert.equal(nameKey('Artichoke Leaf Extract'), nameKey('Artichoke ( Cynara scolymus ) Extract 4:1 (Leaf)'));
  assert.equal(nameKey('Beet Root Powder'), 'beet');
  assert.notEqual(nameKey('Turmeric Root'), nameKey('Curcumin'));
});

test('costPerServing guards zero, negative, and non-finite inputs', () => {
  const zero = costPerServing({ ...empty, servings: 0, price: { amount: 30, kind: 'one-time' } }, 'USD', null);
  assert.equal(zero, null);
  const neg = costPerServing({ ...empty, servings: 30, price: { amount: -10, kind: 'one-time' } }, 'USD', null);
  assert.equal(neg, null);
  const inf = costPerServing({ ...empty, servings: Number.POSITIVE_INFINITY, price: { amount: 30, kind: 'one-time' } }, 'USD', null);
  assert.equal(inf, null);
  const ok = costPerServing({ ...empty, servings: 30, price: { amount: 60, kind: 'one-time' } }, 'USD', null);
  assert.equal(ok?.amount, 2);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readInside } from '../src/server/teardown/inside-read.ts';
import { analysePage, pageContent, pageText } from '../src/server/teardown/analyse.ts';
import { parseProductJs, type ProductJs } from '../src/server/offers/parse-offers.ts';
import type { Active, InsideRead } from '../src/shared/inside.ts';

// Fixtures: the cleaned text lines of four real hero pages (2026-10-22) and their product .js.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/inside/${name}`, import.meta.url), 'utf8');
const lines = (name: string) => fixture(`${name}.txt`).split(/\r?\n/);
const js = (name: string) => parseProductJs(fixture(`${name}.js.json`));
const read = (name: string) => readInside(lines(name), js(name));
const active = (r: InsideRead, re: RegExp) => r.actives.find((a) => re.test(a.raw));
const textLines = (text: string) => text.split('\n');

test('Livana: full label, blend with members, other ingredients, one-bottle price', () => {
  const r = read('livana');
  assert.equal(r.status, 'full');
  assert.equal(r.servings, 30);
  assert.ok(r.servingSize?.includes('2 mL'), String(r.servingSize));
  const choline = active(r, /^Choline/)!;
  assert.equal(choline.amount, 50);
  assert.equal(choline.unit, 'mg');
  assert.equal(choline.dv, '9%');
  assert.ok(choline.note?.includes('Choline Citrate'), String(choline.note));
  const thistle = active(r, /Milk Thistle/)!;
  assert.equal(thistle.amount, 200);
  assert.ok(thistle.note?.includes('30:1'), String(thistle.note));
  assert.equal(r.blends.length, 1);
  assert.equal(r.blends[0].name, 'LivaSorb Proprietary Blend');
  assert.equal(r.blends[0].total, 100);
  assert.equal(r.blends[0].unit, 'mg');
  assert.ok(r.blends[0].members.some((m) => m.startsWith('N-Acetyl-L-Cysteine')), JSON.stringify(r.blends[0].members));
  assert.ok(r.actives.some((a) => a.inBlend && /N-Acetyl/.test(a.raw)), 'NAC is in the blend');
  assert.equal(r.actives.filter((a) => a.amount !== null).length, 6);
  assert.ok(r.other?.startsWith('Organic glycerin'), String(r.other));
  assert.ok(r.contains?.startsWith('Choline'), String(r.contains));
  assert.ok(r.freeOf?.startsWith('Soy'), String(r.freeOf));
  assert.ok(!r.actives.some((a) => a.amount === 250 || a.amount === 23), 'no line from the price list or the herb note');
  assert.deepEqual(r.price, { amount: 50, kind: 'one-time' });
});

test('Uvola: amounts without a serving size; counter lines ignored', () => {
  const r = read('uvola');
  assert.equal(r.status, 'amounts');
  assert.equal(r.actives.length, 8);
  const thistle = active(r, /Milk Thistle/)!;
  assert.equal(thistle.amount, 300);
  assert.equal(thistle.unit, 'mg');
  assert.equal(r.servings, null);
  assert.ok(!r.actives.some((a) => a.amount === 0));
  assert.deepEqual(r.price, { amount: 46, kind: 'one-time' });
});

test('Ritual: names only, clinical claim, 30-day supply, subscription price', () => {
  const r = read('ritual');
  assert.equal(r.status, 'names');
  assert.ok(r.actives.length >= 3, JSON.stringify(r.actives));
  for (const a of r.actives) assert.equal(a.amount, null);
  const thistle = active(r, /Milk Thistle/)!;
  assert.ok(thistle.note?.includes('80% Silymarin'), String(thistle.note));
  assert.ok(active(r, /NAC|N-Acetyl/));
  assert.ok(active(r, /Choline/));
  assert.equal(r.clinicalClaim, true);
  assert.equal(r.servings, 30);
  assert.deepEqual(r.price, { amount: 34.99, kind: 'sub' });
});

test('Dose: nothing found; cross-sold label images are not product media', () => {
  const r = read('dose');
  assert.equal(r.status, 'none');
  assert.deepEqual(r.images, []);
  assert.deepEqual(r.specs, []);
});

test('a label image among the product media is pointed to when the text has no label', () => {
  const r = readInside(['Welcome', 'Buy now'], js('livana'));
  assert.equal(r.status, 'image');
  assert.equal(r.images.length, 1);
  assert.ok(r.images[0].includes('livana-supplement-facts'));
});

test('non-http label image schemes are dropped by both parseProductJs and readInside', () => {
  const parsed = parseProductJs(JSON.stringify({
    id: 1,
    variants: [],
    media: [
      { src: 'javascript:alert(1)//supplement-facts.png', alt: null },
      { src: 'data:text/html,supplement-facts.png', alt: null },
      { src: '//cdn.example/supplement-facts.png', alt: null },
    ],
  }));
  assert.deepEqual(parsed?.media?.map((m) => m.src), ['https://cdn.example/supplement-facts.png']);

  const direct = readInside(['Welcome'], {
    id: '1',
    variants: [],
    subscriptions: [],
    media: [
      { src: 'javascript:alert(1)//supplement-facts.png', alt: null },
      { src: 'data:text/html,supplement-facts.png', alt: null },
      { src: 'https://cdn.example/supplement-facts.png', alt: null },
    ],
  });
  assert.deepEqual(direct.images, ['https://cdn.example/supplement-facts.png']);
});

test('specs and materials for other niches', () => {
  const html =
    '<main><h1>Linen Shirt</h1><p>Material: 100% organic cotton</p><table><tr><td>Capacity</td><td>500 ml</td></tr></table>' +
    '<p>Gewicht: 300 g</p><p>Our story is long and nice.</p></main>';
  const r = readInside(pageText(pageContent(html).html).split('\n'), null);
  assert.equal(r.status, 'none');
  assert.deepEqual(
    r.specs.map((s) => [s.key, s.value]),
    [['material', '100% organic cotton'], ['capacity', '500 ml'], ['gewicht', '300 g']],
  );
});

test('units, percent as note or amount, %DV only after an amount', () => {
  const r = readInside(
    textLines(
      'Supplement Facts\nServing Size 2 Capsules\nServings Per Container 30\nVitamin D3 - 25 mcg\nProbiotic Mix 10 billion CFU\nVitamin E 15 IU\nNiacinamide 10%\nTurmeric (95% curcuminoids) 500 mg\nZinc (as Zinc Gluconate) 15 mg 136%',
    ),
    null,
  );
  const by = (re: RegExp) => active(r, re)!;
  assert.deepEqual([by(/D3/).amount, by(/D3/).unit], [25, 'mcg']);
  assert.deepEqual([by(/Probiotic/).amount, by(/Probiotic/).unit], [10, 'billion CFU']);
  assert.deepEqual([by(/Vitamin E/).amount, by(/Vitamin E/).unit], [15, 'IU']);
  assert.deepEqual([by(/Niacinamide/).amount, by(/Niacinamide/).unit], [10, '%']);
  const turmeric = by(/Turmeric/);
  assert.equal(turmeric.amount, 500);
  assert.equal(turmeric.note, '95% curcuminoids');
  const zinc = by(/Zinc/);
  assert.deepEqual([zinc.amount, zinc.dv], [15, '136%']);
  assert.ok(zinc.note?.includes('Zinc Gluconate'));
  assert.equal(r.status, 'full');
});

test('servings from a pack line', () => {
  const r = readInside(textLines('Ingredients\nMagnesium - 200 mg\nAdd to cart\n60 capsules, 2 per serving'), null);
  assert.equal(r.servings, 30);
});

test('a page with no amounts nor names but a clinical claim is still nothing found', () => {
  const r = readInside(textLines('Clinically dosed for real results\nShop now'), null);
  assert.equal(r.status, 'none');
  assert.equal(r.clinicalClaim, true);
});

test('the description is read when the page text has no label', () => {
  const base = js('uvola')!;
  const withLabel: ProductJs = { ...base, description: '<p>Ingredients:</p><p>Milk Thistle - 250 mg</p>' };
  const r = readInside(['Hello'], withLabel, { descriptionLines: textLines('Ingredients:\nMilk Thistle - 250 mg') });
  assert.equal(r.status, 'amounts');
  assert.equal(r.actives[0].amount, 250);
});

test('a teardown carries what is inside', () => {
  const html = '<main><h1>Liver Caps</h1><h2>Supplement Facts</h2><p>Servings Per Container 30</p><p>Milk Thistle - 300 mg</p></main>';
  const url = 'https://shop.example/products/liver-caps';
  const t = analysePage(html, { url, finalUrl: url, productJs: null, health: true });
  assert.equal(t.version, 2);
  assert.equal(t.inside?.status, 'full');
  assert.equal((t.inside?.actives[0] as Active).amount, 300);
});

// ---------- final review regressions ----------

test('menu and tab words are never ingredients', () => {
  const tabs = readInside(textLines('Description\nIngredients\nHow to Use\nShipping & Returns\nOur liver formula is made with care in small batches, and every batch is checked before it ships to you.'), null);
  assert.equal(tabs.status, 'none');
  const nav = readInside(
    textLines(
      'Ingredients\nScience\nReviews\nAbout Us\nContact\nFAQ\nSubscribe\nKey Ingredients\nMilk Thistle (80% Silymarin)\nThe gold standard in liver protection, used for centuries and backed by many randomized controlled trials in adults.\nN-Acetyl-Cysteine (NAC)\nThe direct building block your body uses to produce glutathione, the master antioxidant that handles toxin clearance.',
    ),
    null,
  );
  assert.equal(nav.status, 'names');
  assert.deepEqual(nav.actives.map((a) => a.key), ['milk thistle', 'nac']);
});

test('counter and marketing percentages are not actives', () => {
  const r = readInside(textLines('Supplement Facts\nMilk Thistle 300 mg\nAbsorption 98%\nHappy customers 0 %\nSatisfied 97%'), null);
  assert.deepEqual(r.actives.map((a) => a.raw), ['Milk Thistle 300 mg']);
});

test('review lines and cross-sells do not join the label', () => {
  const reviews = readInside(
    textLines('Supplement Facts\nServings Per Container 30\nMilk Thistle - 300 mg\nTrusted by 34,423+ people\nVerified Buyer\nCustomers love it\nFAQ\nZinc - 5 mg'),
    null,
  );
  assert.deepEqual(reviews.actives.map((a) => a.key), ['milk thistle']);
  const upsell = readInside(textLines('Ingredients\nInositol - 200 mg\nYou may also like\nSleep Gummies\nMelatonin 5mg'), null);
  assert.deepEqual(upsell.actives.map((a) => a.key), ['inositol']);
});

test('servings are not taken from bundle lines', () => {
  const r = readInside(textLines('Supplement Facts\nMilk Thistle - 300 mg\nAdd to cart\n3 Bottles - 90 Day Supply\n1 Bottle - 30 Day Supply'), null);
  assert.equal(r.servings, 30);
});

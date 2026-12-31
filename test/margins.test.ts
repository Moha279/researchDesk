import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomOfferOptions,
  formatOfferPlanMarkdown,
  OFFER_PRESETS,
  offerLabPrompt,
  sameOfferPreset,
} from '../src/shared/margins.ts';
import { DEFAULT_MRR_INPUT, simulateMrr24Months } from '../src/shared/mrr.ts';
import {
  buildMarginOptions,
  calculateMargins,
  evaluateMarginGuardrails,
  freeShippingThresholdOf,
  marginInsight,
  recommendOffer,
  simulateAdCpa,
  summarizeOfferAdvice,
  type MarginRow,
} from '../src/shared/margins.ts';
import type { ProductOffer } from '../src/shared/shop.ts';
import type { PolicySummary } from '../src/shared/policies.ts';

const sampleOffer: ProductOffer = {
  productId: '1',
  title: 'Calm Chews',
  url: 'https://shop.example/products/calm-chews',
  tiers: [
    { label: '1 Bottle', price: 40, quantity: 1, unitPrice: 40 },
    { label: '2 Bottles', price: 72, quantity: 2, unitPrice: 36 },
    { label: '3 Bottles', price: 96, quantity: 3, unitPrice: 32 },
  ],
  subscriptions: [
    { label: 'Monthly', percent: 15 },
    { label: 'Every 2 months', percent: 20 },
  ],
  guarantee: null,
  freeGift: null,
  freeShipping: null,
  trial: null,
  pack: null,
  unitPrice: null,
};

test('builds options from 1 unit, bundles, and highest subscription discount', () => {
  const options = buildMarginOptions({ price: 40 }, sampleOffer);
  assert.deepEqual(
    options.map((o) => ({ label: o.label, quantity: o.quantity, price: o.price, kind: o.kind })),
    [
      { label: '1 Bottle', quantity: 1, price: 40, kind: 'one-time' },
      { label: 'Subscribe & save (-20%)', quantity: 1, price: 32, kind: 'subscription' },
      { label: '2 Bottles', quantity: 2, price: 72, kind: 'bundle' },
      { label: '3 Bottles', quantity: 3, price: 96, kind: 'bundle' },
    ],
  );

  // Without offers, falls back to 1 unit at product.price
  assert.deepEqual(buildMarginOptions({ price: 35 }, null), [
    { label: '1 unit', quantity: 1, price: 35, kind: 'one-time' },
  ]);
});

test('calculates revenue, cost, profit (break-even CPA), margin %, and break-even ROAS', () => {
  const options = buildMarginOptions({ price: 40 }, sampleOffer);
  const rows = calculateMargins(options, {
    unitCost: 8,
    shippingCost: 5,
    shippingCharged: 6,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: 50,
  });

  const single = rows.find((r) => r.label === '1 Bottle')!;
  assert.equal(single.shippingPaid, 6);
  assert.equal(single.revenue, 46);
  assert.equal(single.cogs, 8);
  assert.equal(single.paymentFee, 1.63);
  assert.equal(single.totalCost, 14.63);
  assert.equal(single.profit, 31.37);
  assert.equal(single.breakEvenCpa, 31.37);
  assert.equal(single.marginPercent, 68);
  assert.equal(single.breakEvenRoas, 1.28);

  const pack3 = rows.find((r) => r.label === '3 Bottles')!;
  assert.equal(pack3.shippingPaid, 0);
  assert.equal(pack3.revenue, 96);
  assert.equal(pack3.cogs, 24);
  assert.equal(pack3.paymentFee, 3.08);
  assert.equal(pack3.totalCost, 32.08);
  assert.equal(pack3.profit, 63.92);
  assert.equal(pack3.breakEvenCpa, 63.92);
  assert.equal(pack3.marginPercent, 67);
  assert.equal(pack3.breakEvenRoas, 1.5);
});

test('negative or zero profit gives null breakEvenRoas and warning insight', () => {
  const options = buildMarginOptions({ price: 40 }, null);
  const rows = calculateMargins(options, {
    unitCost: 30,
    shippingCost: 15,
    shippingCharged: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: null,
  });
  assert.ok(rows[0].profit <= 0);
  assert.equal(rows[0].breakEvenRoas, null);
  const reading = marginInsight(rows, 'USD');
  assert.match(reading ?? '', /loses money before ad spend/i);
});

test('freeShippingThresholdOf picks matching currency or all-orders = 0', () => {
  const makeSummary = (freeShipping: PolicySummary['facts']['freeShipping']): PolicySummary => ({
    readAt: '2026-10-01T00:00:00Z',
    lastTryAt: '2026-10-01T00:00:00Z',
    lastError: null,
    pages: [],
    facts: {
      freeShipping,
      delivery: [],
      returnDays: [],
      returnShipping: [],
      guaranteeDays: [],
      shipsTo: {
        US: { status: 'unknown', source: null },
        UK: { status: 'unknown', source: null },
        DE: { status: 'unknown', source: null },
        CA: { status: 'unknown', source: null },
        AU: { status: 'unknown', source: null },
        NZ: { status: 'unknown', source: null },
      },
      welcome: { kind: 'none' },
      disagree: [],
    },
  });

  const src = { sentence: 'Free shipping', url: 'https://shop.example/' };
  assert.equal(freeShippingThresholdOf(null, 'USD'), null);
  assert.equal(freeShippingThresholdOf(makeSummary([{ value: { kind: 'all' }, market: null, source: src }]), 'USD'), 0);
  assert.equal(
    freeShippingThresholdOf(makeSummary([{ value: { kind: 'over', amount: 50, currency: 'USD' }, market: 'US', source: src }]), 'USD'),
    50,
  );
  assert.equal(
    freeShippingThresholdOf(makeSummary([{ value: { kind: 'over', amount: 50, currency: 'EUR' }, market: 'DE', source: src }]), 'USD'),
    null,
  );
});

test('simulateAdCpa computes net profit, ROAS, and 100%-stacked revenue shares', () => {
  const row = {
    label: '1 Bottle',
    quantity: 1,
    price: 40,
    kind: 'one-time' as const,
    shippingPaid: 5,
    revenue: 45,
    cogs: 8,
    paymentFee: 1.61,
    totalCost: 14.61,
    profit: 30.39,
    marginPercent: 68,
    breakEvenCpa: 30.39,
    breakEvenRoas: 1.32,
  };

  const at20 = simulateAdCpa(row, 20);
  assert.equal(at20.netProfit, 10.39);
  assert.equal(at20.profitable, true);
  assert.equal(at20.roasAtTarget, 2);
  assert.equal(at20.cogsShare, 18);
  assert.equal(at20.feeShipShare, 15);
  assert.equal(at20.profitShare, 67);
  assert.equal(at20.cogsShare + at20.feeShipShare + at20.profitShare, 100);

  const at35 = simulateAdCpa(row, 35);
  assert.equal(at35.netProfit, -4.61);
  assert.equal(at35.profitable, false);
});

test('calculateMargins supports optional extraUnitShipping for multi-unit parcel tiers', () => {
  const options = buildMarginOptions({ price: 40 }, sampleOffer);
  const rows = calculateMargins(options, {
    unitCost: 8,
    shippingCost: 5,
    extraUnitShipping: 1.5,
    shippingCharged: 5,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: 50,
  });

  const single = rows.find((r) => r.quantity === 1)!;
  const pack3 = rows.find((r) => r.quantity === 3)!;
  // 1 unit parcel = 5.00 + 1.61 fee + 8 = 14.61; 3 units = 24 + (5.00 + 2*1.50) + 3.08 = 35.08
  assert.equal(single.totalCost, 14.61);
  assert.equal(pack3.totalCost, 35.08);
  assert.equal(pack3.profit, 60.92);
});

test('evaluateMarginGuardrails flags <50% margin, >50% discount, $0 single-unit shipping, and daily cost', () => {
  const healthy = {
    label: '2 Bottles',
    quantity: 2,
    price: 64.99,
    kind: 'bundle' as const,
    shippingPaid: 0,
    revenue: 64.99,
    cogs: 14,
    paymentFee: 2.18,
    totalCost: 22.68,
    profit: 42.31,
    marginPercent: 65,
    breakEvenCpa: 42.31,
    breakEvenRoas: 1.54,
  };
  const g1 = evaluateMarginGuardrails(healthy, 39.99, 30);
  assert.equal(g1.marginBand, 'target');
  assert.equal(g1.discountPercent, 19);
  assert.equal(g1.discountOverCap, false);
  assert.equal(g1.dailyCost, 1.08);

  const weak = {
    ...healthy,
    label: '1 Bottle',
    kind: 'one-time' as const,
    quantity: 1,
    price: 25,
    revenue: 25,
    profit: 9,
    marginPercent: 36,
  };
  const g2 = evaluateMarginGuardrails(weak, 60, 30);
  assert.equal(g2.marginBand, 'fail');
  assert.equal(g2.discountOverCap, true);
  assert.equal(g2.zeroSingleShippingWarn, true);
  assert.match(g2.verdict, /below 50%/i);
});

test('OFFER_PRESETS produce 4 profitable options with >= 60% margin on 3-pack', () => {
  assert.equal(OFFER_PRESETS.length, 3);
  for (const preset of OFFER_PRESETS) {
    const options = buildCustomOfferOptions(preset.offer);
    assert.equal(options.length, 4, `${preset.id}: options`);
    const rows = calculateMargins(options, {
      unitCost: Number(preset.costs.unitCost),
      shippingCost: Number(preset.costs.shippingCost),
      extraUnitShipping: Number(preset.costs.extraUnitShipping ?? 0),
      shippingCharged: Number(preset.costs.shippingCharged),
      feePercent: Number(preset.costs.feePercent),
      feeFixed: Number(preset.costs.feeFixed),
      freeShippingOver: preset.offer.freeShippingOver,
    });
    for (const row of rows) {
      assert.ok(row.profit > 0, `${preset.id} ${row.label}: profit`);
    }
    const pack3 = rows.find((r) => r.quantity === 3)!;
    assert.ok(pack3.marginPercent >= 60, `${preset.id}: pack3 margin ${pack3.marginPercent}`);
  }
});

test('buildCustomOfferOptions builds 1/sub/2-pack/3-pack cleanly and guards bad inputs', () => {
  const opts = buildCustomOfferOptions({
    productName: 'MagSleep',
    singlePrice: 40,
    subDiscountPercent: 20,
    twoPackDiscountPercent: 15,
    threePackDiscountPercent: 25,
    freeShippingOver: 50,
  });
  assert.deepEqual(
    opts.map((o) => ({ label: o.label, quantity: o.quantity, price: o.price, kind: o.kind })),
    [
      { label: '1 unit', quantity: 1, price: 40, kind: 'one-time' },
      { label: 'Subscribe & save (-20%)', quantity: 1, price: 32, kind: 'subscription' },
      { label: '2-Pack (-15%)', quantity: 2, price: 68, kind: 'bundle' },
      { label: '3-Pack (-25%)', quantity: 3, price: 90, kind: 'bundle' },
    ],
  );

  const noSub = buildCustomOfferOptions({
    productName: 'Test',
    singlePrice: 30,
    subDiscountPercent: 0,
    twoPackDiscountPercent: 120,
    threePackDiscountPercent: -5,
    freeShippingOver: 0,
  });
  assert.equal(noSub.some((o) => o.kind === 'subscription'), false);
  const clampedPack2 = noSub.find((o) => o.quantity === 2)!;
  assert.equal(clampedPack2.price, 3);
  assert.equal(noSub.find((o) => o.quantity === 3)!.price, 90);

  assert.deepEqual(
    buildCustomOfferOptions({
      productName: 'Bad',
      singlePrice: 0,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 10,
      threePackDiscountPercent: 20,
      freeShippingOver: 50,
    }),
    [],
  );
  assert.deepEqual(
    buildCustomOfferOptions({
      productName: 'NaN',
      singlePrice: Number.NaN,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 10,
      threePackDiscountPercent: 20,
      freeShippingOver: 50,
    }),
    [],
  );
});

test('offerLabPrompt formats product, break-even CPAs, daily cost, and MRR under 6000 chars', () => {
  const preset = OFFER_PRESETS[0]!;
  const options = buildCustomOfferOptions(preset.offer);
  const rows = calculateMargins(options, {
    unitCost: Number(preset.costs.unitCost),
    shippingCost: Number(preset.costs.shippingCost),
    extraUnitShipping: Number(preset.costs.extraUnitShipping ?? 0),
    shippingCharged: Number(preset.costs.shippingCharged),
    feePercent: Number(preset.costs.feePercent),
    feeFixed: Number(preset.costs.feeFixed),
    freeShippingOver: preset.offer.freeShippingOver,
  });
  const mrr = simulateMrr24Months(DEFAULT_MRR_INPUT);
  const prompt = offerLabPrompt({
    offer: preset.offer,
    rows,
    daysPerUnit: 30,
    targetCpa: 18,
    mrr,
  });
  assert.ok(prompt.includes(preset.offer.productName));
  assert.ok(prompt.includes('Break-even CPA'));
  assert.ok(prompt.includes('/day'));
  assert.ok(prompt.includes('24-Month MRR'));
  assert.ok(prompt.length <= 6_000, `prompt length ${prompt.length}`);

  const negOptions = buildCustomOfferOptions({
    productName: 'ThinSku',
    singlePrice: 20,
    subDiscountPercent: 20,
    twoPackDiscountPercent: 10,
    threePackDiscountPercent: 15,
    freeShippingOver: 0,
  });
  const negRows = calculateMargins(negOptions, {
    unitCost: 18,
    shippingCost: 6,
    shippingCharged: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: null,
  });
  const offPrompt = offerLabPrompt({
    offer: {
      productName: 'ThinSku',
      singlePrice: 20,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 10,
      threePackDiscountPercent: 15,
      freeShippingOver: 0,
    },
    rows: negRows,
    daysPerUnit: 30,
    targetCpa: 15,
    mrr,
  });
  assert.match(offPrompt, /Off \(buyer pays shipping on all tiers\)/);
  assert.match(offPrompt, /-\$/);
  assert.doesNotMatch(offPrompt, /\$-\d/);
});

test('sameOfferPreset matches numeric string forms cleanly and formatOfferPlanMarkdown exports complete Offer & MRR doc', () => {
  const lean = OFFER_PRESETS[0]!;
  assert.equal(sameOfferPreset({ ...lean.offer }, { ...lean.costs, unitCost: '8.00' }, lean), true);
  assert.equal(sameOfferPreset({ ...lean.offer, twoPackDiscountPercent: 15 }, { ...lean.costs }, lean), false);
  assert.equal(sameOfferPreset({ ...lean.offer, threePackDiscountPercent: 25 }, { ...lean.costs }, lean), false);
  assert.equal(sameOfferPreset({ ...lean.offer, freeShippingOver: 75 }, { ...lean.costs }, lean), false);
  assert.equal(sameOfferPreset({ ...lean.offer }, { ...lean.costs, shippingCost: '7' }, lean), false);

  const mrr = simulateMrr24Months(DEFAULT_MRR_INPUT);
  const badOffer = {
    productName: 'Sleep | Complex\nPlus',
    singlePrice: 20,
    subDiscountPercent: 55,
    twoPackDiscountPercent: 10,
    threePackDiscountPercent: 15,
    freeShippingOver: 0,
  };
  const badRows = calculateMargins(buildCustomOfferOptions(badOffer), {
    unitCost: 14,
    shippingCost: 4,
    extraUnitShipping: 1,
    shippingCharged: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: null,
  });
  const md = formatOfferPlanMarkdown({
    offer: badOffer,
    rows: badRows,
    daysPerUnit: 30,
    targetCpa: 12,
    mrr,
    adOffInYear2: true,
    retentionReading: 'Balanced retention wins 2.1x.',
  });

  assert.match(md, /^# Offer & MRR Plan — Sleep \| Complex Plus/);
  assert.match(md, /\| 1 unit \|/);
  assert.match(md, /FAIL \(<50%\)/);
  assert.match(md, />50% discount/);
  assert.match(md, /\$0 1-unit ship/);
  assert.match(md, /## 24-Month MRR Summary/);
  assert.match(md, /3-Month LTV ceiling/);
  assert.match(md, /OFF \(Months 13–24\)/);
  assert.match(md, /Balanced retention wins 2\.1x\./);

  const emptyMd = formatOfferPlanMarkdown({
    offer: { ...lean.offer, productName: '   ', singlePrice: 0 },
    rows: [],
    daysPerUnit: 30,
    targetCpa: -10,
    mrr,
    adOffInYear2: false,
  });
  assert.match(emptyMd, /^# Offer & MRR Plan — Hero Consumable/);
  assert.match(emptyMd, /Target CPA: \$0\.00/);
  assert.match(emptyMd, /No priced tiers configured yet/);
  assert.match(emptyMd, /ON \(continuous growth\)/);

  const gbpMd = formatOfferPlanMarkdown({
    offer: { ...lean.offer, productName: 'UK Calm — Blend', freeShippingOver: 0 },
    rows: calculateMargins([{ label: '1 Bottle', quantity: 1, price: 40, kind: 'one-time' }], {
      unitCost: 8,
      shippingCost: 5,
      shippingCharged: 4,
      feePercent: 2.9,
      feeFixed: 0.3,
      freeShippingOver: null,
    }),
    daysPerUnit: 30,
    targetCpa: 15,
    mrr,
    adOffInYear2: true,
    currency: 'GBP',
    freeShippingNote: 'Standard buyer\nshipping',
  });
  assert.match(gbpMd, /Free shipping threshold: Standard buyer shipping/);
  assert.match(gbpMd, /Target CPA: £15\.00/);
  assert.match(gbpMd, /\| 1 Bottle \| £40\.00 \| £4\.00 \| £1\.33\/day \|/);
  assert.match(gbpMd, /Net @ £15\.00 CPA/);
  assert.match(gbpMd, /## 24-Month MRR Summary \(USD\)/);
});

test('bundle guardrails and summarizeOfferAdvice never tell bundles to add bundles, and presets match names', () => {
  for (const p of OFFER_PRESETS) {
    assert.ok(
      p.label.toLowerCase().startsWith(p.offer.productName.toLowerCase()),
      `${p.label} should match ${p.offer.productName}`,
    );
  }
  const bundleWarn = {
    label: '2-Pack (-12%)',
    quantity: 2,
    price: 68,
    kind: 'bundle' as const,
    shippingPaid: 0,
    revenue: 68,
    cogs: 16,
    paymentFee: 2.27,
    totalCost: 24.77,
    profit: 43.23,
    marginPercent: 61,
    breakEvenCpa: 43.23,
    breakEvenRoas: 1.57,
  };
  const g = evaluateMarginGuardrails(bundleWarn, 39, 30);
  assert.doesNotMatch(g.verdict, /add bundles|add multi-packs|multi-packs or/i);
  const shared = summarizeOfferAdvice([bundleWarn], 39, 30);
  assert.ok(shared);
  assert.doesNotMatch(shared, /add bundles|multi-packs or/i);
  assert.doesNotMatch(marginInsight([bundleWarn], 'USD') ?? '', /\bROAS\b/);
});

test('the ad return in the reading uses the shop currency', () => {
  const row = { label: '1 unit', kind: 'one-time', quantity: 1, breakEvenCpa: 30, breakEvenRoas: 1.6 } as MarginRow;
  assert.match(marginInsight([row], 'USD')!, /\$1\.60 in sales per \$1\.00 on ads/);
  assert.match(marginInsight([row], 'GBP')!, /£1\.60 in sales per £1\.00 on ads/);
});

test('recommendOffer leads with the highest profit after ads and explains Fair, low-margin, and losing cases', () => {
  assert.equal(recommendOffer([], 19, 39), null);

  // Default Sleep capsules ($39) preset at $19 ad cost: 3-Pack keeps $39.59 with 63% Fair share.
  const preset = OFFER_PRESETS[0]!;
  const rows = calculateMargins(buildCustomOfferOptions(preset.offer), {
    unitCost: Number(preset.costs.unitCost),
    shippingCost: Number(preset.costs.shippingCost),
    extraUnitShipping: Number(preset.costs.extraUnitShipping),
    shippingCharged: Number(preset.costs.shippingCharged),
    feePercent: Number(preset.costs.feePercent),
    feeFixed: Number(preset.costs.feeFixed),
    freeShippingOver: preset.offer.freeShippingOver,
  });

  const fairRec = recommendOffer(rows, 19, preset.offer.singlePrice, 'USD', 30)!;
  assert.equal(fairRec.bestIndex, 3);
  assert.equal(fairRec.tone, 'good');
  assert.equal(
    fairRec.text,
    'Sell the 3-Pack: you keep $39.59 per sale after ads, the most of these four. Its share is 63%, under the 65% target.',
  );

  // When ad cost exceeds every option's break-even CPA, say every option loses money and what to change.
  const allLoseAds = recommendOffer(rows, 65, preset.offer.singlePrice, 'USD', 30)!;
  assert.equal(allLoseAds.bestIndex, null);
  assert.equal(allLoseAds.tone, 'bad');
  assert.match(allLoseAds.text, /Every option loses money at \$65\.00 in ads per sale/i);
  assert.match(allLoseAds.text, /Lower your ad cost|raise the price/i);

  // When the winning option reaches >= 65% Good target, no Fair caveat is added.
  const goodRows = calculateMargins(buildCustomOfferOptions({ ...preset.offer, singlePrice: 55 }), {
    unitCost: 8,
    shippingCost: 5,
    extraUnitShipping: 1.5,
    shippingCharged: 4.99,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: 60,
  });
  const goodRec = recommendOffer(goodRows, 20, 55, 'USD', 30)!;
  assert.equal(goodRec.bestIndex, 3);
  assert.equal(goodRec.tone, 'good');
  assert.match(goodRec.text, /^Sell the 3-Pack: you keep \$\d+\.\d{2} per sale after ads, the most of these four\.$/);
  assert.doesNotMatch(goodRec.text, /under the 65% target/);

  // When every option loses money even before ads.
  const beforeAdsLoss = calculateMargins([{ label: '1 unit', quantity: 1, price: 15, kind: 'one-time' }], {
    unitCost: 14,
    shippingCost: 5,
    shippingCharged: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: null,
  });
  const lossRec = recommendOffer(beforeAdsLoss, 0, 15, 'USD', 30)!;
  assert.equal(lossRec.bestIndex, null);
  assert.equal(lossRec.tone, 'bad');
  assert.match(lossRec.text, /Every option loses money at these costs/i);
  assert.match(lossRec.text, /Raise the price/i);

  // When profitable at $0 ads but margin is under the 50% floor, warn clearly.
  const thinRows = calculateMargins([{ label: '1 unit', quantity: 1, price: 30, kind: 'one-time' }], {
    unitCost: 14,
    shippingCost: 5,
    shippingCharged: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    freeShippingOver: null,
  });
  const thinRec = recommendOffer(thinRows, 0, 30, 'GBP', 30)!;
  assert.equal(thinRec.bestIndex, 0);
  assert.equal(thinRec.tone, 'warn');
  assert.match(thinRec.text, /^Sell 1 unit: you keep £\d+\.\d{2} per sale after ads\./);
  assert.match(thinRec.text, /under the 50% minimum/);
});

const overCapCosts = { unitCost: 4, shippingCost: 5, extraUnitShipping: 1.5, shippingCharged: 4.99, feePercent: 2.9, feeFixed: 0.3, freeShippingOver: 50 };
const overCapRows = () =>
  calculateMargins(
    [
      { label: '1 unit', quantity: 1, price: 60, kind: 'one-time' },
      { label: '3-Pack', quantity: 3, price: 72, kind: 'bundle' },
    ],
    overCapCosts,
  );

test('recommendOffer never recommends an option over the 50% discount limit', () => {
  const rec = recommendOffer(overCapRows(), 10, 60, 'USD', 30)!;
  assert.equal(rec.bestIndex, 0);
  assert.equal(rec.tone, 'good');
  assert.equal(
    rec.text,
    'Sell 1 unit: you keep $38.96 per sale after ads. The 3-Pack keeps more, but its 60% discount is over the 50% limit.',
  );

  // Also check when the allowed fallback option is under the 65% target.
  const warnFallback = calculateMargins(
    [
      { label: '1 unit', quantity: 1, price: 40, kind: 'one-time' },
      { label: '5-Pack', quantity: 5, price: 95, kind: 'bundle' },
    ],
    { unitCost: 12, shippingCost: 4, extraUnitShipping: 0, shippingCharged: 4, feePercent: 2.9, feeFixed: 0.3, freeShippingOver: 50 },
  );
  const recWarn = recommendOffer(warnFallback, 10, 40, 'USD', 30)!;
  assert.equal(recWarn.bestIndex, 0);
  assert.equal(
    recWarn.text,
    'Sell 1 unit: you keep $16.42 per sale after ads. Its share is 60%, under the 65% target. The 5-Pack keeps more, but its 53% discount is over the 50% limit.',
  );
});

test('recommendOffer says so when every option that keeps money is over the discount limit', () => {
  const rec = recommendOffer(overCapRows().slice(1), 10, 60, 'USD', 30)!;
  assert.equal(rec.bestIndex, null);
  assert.equal(rec.tone, 'warn');
  assert.equal(rec.text, 'No option to recommend. The 3-Pack keeps money, but its 60% discount is over the 50% limit. Raise its price.');
});

test('an unknown shop currency shows plain numbers, never a dollar sign', () => {
  const rows = overCapRows();
  assert.doesNotMatch(recommendOffer(rows, 10, 60, null, 30)!.text, /\$/);
  const md = formatOfferPlanMarkdown({
    offer: { ...OFFER_PRESETS[0]!.offer, singlePrice: 60, freeShippingOver: 50 },
    rows,
    daysPerUnit: 30,
    targetCpa: 10,
    mrr: { threeMonthLtv: 0, year1RenewalProfit: 0, year2RenewalProfit: 0, endActiveSubscribers: 0 } as never,
    adOffInYear2: false,
    currency: null,
  });
  assert.match(md, /Target CPA: 10\.00/);
  assert.match(md, /\| 1 unit \| 60\.00 \|/);
});

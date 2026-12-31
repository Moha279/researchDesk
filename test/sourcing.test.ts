import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCreatorUtmLink,
  buildSupplierMessage,
  DEFAULT_SOURCING_INPUT,
  evaluateFactoryGate,
  evaluateSourcingPlan,
  FACTORY_GATE_ITEMS,
  formatPrelaunchChecklistMarkdown,
  LEAN_FIVE_APPS,
  POST_PURCHASE_EMAILS,
  PRELAUNCH_TEST_STEPS,
} from '../src/shared/sourcing.ts';
import { restoreSourcingState } from '../src/shared/remembered-shapes.ts';

test('evaluateSourcingPlan enforces 40/60 cap, flags >=30% cheap outliers and calculates stockout/holidays', () => {
  const res = evaluateSourcingPlan({
    totalCapital: 10000,
    quotes: [
      { supplier: 'Factory A', moq: 500, unitPrice: 5.0, freightPerUnit: 1.5 }, // 3250 = 32.5% <= 40%
      { supplier: 'Factory B', moq: 500, unitPrice: 5.2, freightPerUnit: 1.5 },
      { supplier: 'Suspicious C', moq: 500, unitPrice: 3.1, freightPerUnit: 1.5 }, // >=30% below median 5.0
    ],
    pickedIndex: 0,
    dailyUnitsSold: 10,
    currentStockUnits: 450,
    productionDays: 20,
    qcDays: 4,
    shippingDays: 12,
    customsDays: 4,
    orderMonth: 1, // CNY warning
  });

  assert.equal(res.inventoryOutlay, 3250);
  assert.equal(res.inventorySharePercent, 33);
  assert.equal(res.passes40Rule, true);
  assert.equal(res.reservedForAdsOps, 6750);
  assert.deepEqual(res.suspiciouslyCheapSuppliers, ['Suspicious C']);
  assert.equal(res.totalLeadDays, 43); // 20 + 3 buffer + 4 + 12 + 4
  assert.equal(res.daysOfStockLeft, 45);
  assert.equal(res.reorderInDays, 2);
  assert.match(res.holidayWarning ?? '', /CNY|Lunar/i);

  const over = evaluateSourcingPlan({
    ...DEFAULT_SOURCING_INPUT,
    totalCapital: 5000,
    quotes: [{ supplier: 'Big MOQ', moq: 1000, unitPrice: 4.5, freightPerUnit: 1.0 }], // 5500 > 40%
    pickedIndex: 0,
    orderMonth: 10,
  });
  assert.equal(over.passes40Rule, false);
  assert.match(over.holidayWarning ?? '', /October|Golden Week/i);
});

test('evaluateFactoryGate locks deposit until 10/10 verified and builds 4 English outreach templates', () => {
  assert.equal(FACTORY_GATE_ITEMS.length, 10);
  const partial = evaluateFactoryGate(FACTORY_GATE_ITEMS.slice(0, 7).map((i) => i.id));
  assert.equal(partial.score, 7);
  assert.equal(partial.canPayDeposit, false);
  assert.equal(partial.missingCritical.length, 3);

  const full = evaluateFactoryGate(FACTORY_GATE_ITEMS.map((i) => i.id));
  assert.equal(full.score, 10);
  assert.equal(full.canPayDeposit, true);

  for (const kind of ['rfq', 'verification', 'sample', 'negotiation'] as const) {
    const msg = buildSupplierMessage(kind, {
      brandName: 'RestRoot',
      productName: 'Magnesium Sleep Capsules',
      targetMoq: 500,
      specs: '60 veg capsules, 200mg Mg Glycinate + 100mg L-Theanine',
    });
    assert.ok(msg.includes('RestRoot'));
    assert.ok(msg.length > 80);
  }
});

test('launch lists and buildCreatorUtmLink work cleanly', () => {
  assert.equal(PRELAUNCH_TEST_STEPS.length, 6);
  assert.equal(LEAN_FIVE_APPS.length, 5);
  assert.equal(POST_PURCHASE_EMAILS.length, 5);

  const utm = buildCreatorUtmLink({
    storeUrl: 'https://restroot.example/products/sleep',
    handle: '@sarah_wellness',
    code: 'SARAH20',
    discountPercent: 20,
  });
  assert.match(utm.url, /utm_source=creator/);
  assert.match(utm.url, /utm_campaign=sarah_wellness/);
  assert.match(utm.url, /discount=SARAH20/);
  assert.equal(utm.commissionOk, true);
});

test('restoreSourcingState restores safely and ignores bad shapes', () => {
  const fallback = { input: DEFAULT_SOURCING_INPUT, checkedFactoryIds: [] as string[], checkedLaunchIds: [] as string[] };
  assert.deepEqual(restoreSourcingState(null, fallback), fallback);
  const restored = restoreSourcingState({ input: { totalCapital: 12000 }, checkedFactoryIds: ['license-bank'] }, fallback);
  assert.equal(restored.input.totalCapital, 12000);
  assert.deepEqual(restored.checkedFactoryIds, ['license-bank']);
});

test('sourcing hardens URL UTM parsing, $0 capital, index-based cheap flags and 6-point verification template', () => {
  const zeroCap = evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 0 });
  assert.equal(zeroCap.passes40Rule, false);
  assert.equal(zeroCap.reservedForAdsOps, 0);
  assert.match(zeroCap.summary, /capital/i);

  const dupSuppliers = evaluateSourcingPlan({
    ...DEFAULT_SOURCING_INPUT,
    quotes: [
      { supplier: 'Same', moq: 500, unitPrice: 5.0, freightPerUnit: 1.0 },
      { supplier: 'Same', moq: 500, unitPrice: 5.2, freightPerUnit: 1.0 },
      { supplier: 'Same', moq: 500, unitPrice: 3.0, freightPerUnit: 1.0 }, // index 2 is >=30% cheaper
    ],
  });
  assert.deepEqual(dupSuppliers.suspiciouslyCheapIndices, [2]);

  const verifyMsg = buildSupplierMessage('verification', {
    brandName: 'RestRoot',
    productName: 'Sleep',
    targetMoq: 500,
    specs: '60 caps',
  });
  assert.match(verifyMsg, /6\./);

  const hashUrl = buildCreatorUtmLink({
    storeUrl: 'https://restroot.example/products/sleep#reviews',
    handle: 'amy',
    code: 'AMY15',
    discountPercent: 15,
  });
  assert.equal(hashUrl.validUrl, true);
  assert.match(hashUrl.url, /\?utm_source=creator.*#reviews$/);

  const badScheme = buildCreatorUtmLink({
    storeUrl: 'javascript:alert(1)',
    handle: 'amy',
    code: 'AMY15',
    discountPercent: 15,
  });
  assert.equal(badScheme.validUrl, false);
  assert.match(badScheme.url, /^https:\/\/yourbrand\.com\//);

  const blankUrl = buildCreatorUtmLink({
    storeUrl: '   ',
    handle: 'amy',
    code: 'AMY15',
    discountPercent: 15,
  });
  assert.equal(blankUrl.validUrl, false);
  assert.match(blankUrl.url, /^https:\/\/yourbrand\.com\//);

  const nanRes = evaluateSourcingPlan({
    ...DEFAULT_SOURCING_INPUT,
    totalCapital: Number.NaN,
    dailyUnitsSold: Number.NaN,
    currentStockUnits: Number.NaN,
    productionDays: Number.NaN,
    quotes: [{ supplier: 'N', moq: Number.NaN, unitPrice: Number.NaN, freightPerUnit: Number.NaN }],
  });
  assert.equal(Number.isFinite(nanRes.inventoryOutlay), true);
  assert.equal(Number.isFinite(nanRes.inventorySharePercent), true);
  assert.equal(Number.isFinite(nanRes.totalLeadDays), true);
  assert.equal(nanRes.passes40Rule, false);
});

test('SOURCING_PRESETS, quote editing helpers, and formatSourcingPlanMarkdown handle presets and edge cases', async () => {
  const {
    addSourcingQuote,
    cloneSourcingInput,
    formatSourcingPlanMarkdown,
    removeSourcingQuote,
    sameSourcingInput,
    SOURCING_PRESETS,
  } = await import('../src/shared/sourcing.ts');
  assert.deepEqual(
    SOURCING_PRESETS.map((p) => p.id),
    ['lean-5k', 'standard-10k', 'funded-25k'],
  );
  for (const preset of SOURCING_PRESETS) {
    assert.ok(preset.label.trim(), preset.id);
    const ev = evaluateSourcingPlan(preset.input);
    assert.equal(ev.passes40Rule, true, `${preset.id}: ${ev.summary}`);
  }
  assert.ok(evaluateSourcingPlan(SOURCING_PRESETS[0]!.input).suspiciouslyCheapIndices.length >= 1);
  assert.ok(evaluateSourcingPlan(SOURCING_PRESETS[2]!.input).suspiciouslyCheapIndices.length >= 1);

  const cloned = cloneSourcingInput(SOURCING_PRESETS[0]!.input);
  assert.equal(sameSourcingInput(cloned, SOURCING_PRESETS[0]!.input), true);
  cloned.quotes[0]!.supplier = 'Changed';
  assert.notEqual(SOURCING_PRESETS[0]!.input.quotes[0]!.supplier, 'Changed');
  assert.equal(sameSourcingInput(cloned, SOURCING_PRESETS[0]!.input), false);

  let qState = cloneSourcingInput(DEFAULT_SOURCING_INPUT);
  for (let i = 0; i < 5; i++) qState = addSourcingQuote(qState);
  assert.equal(qState.quotes.length, 6);
  qState = removeSourcingQuote({ ...qState, pickedIndex: 3 }, 1);
  assert.equal(qState.quotes.length, 5);
  assert.equal(qState.pickedIndex, 2);
  qState = removeSourcingQuote({ ...qState, pickedIndex: 4 }, 4);
  assert.equal(qState.pickedIndex, 3);
  while (qState.quotes.length > 1) qState = removeSourcingQuote(qState, 0);
  assert.equal(removeSourcingQuote(qState, 0).quotes.length, 1);

  const mdLocked = formatSourcingPlanMarkdown(SOURCING_PRESETS[2]!.input, ['license-bank', 'mfg-scope']);
  assert.match(mdLocked, /# Sourcing & 40\/60 Capital Plan/);
  assert.match(mdLocked, /Total Capital:\*\* \$25,000/);
  assert.match(mdLocked, /40\/60 Gate:\*\* PASS/);
  assert.match(mdLocked, /Holiday Warning:/);
  assert.match(mdLocked, /GMP Partner A.*\[Picked\]/);
  assert.match(mdLocked, /Discount Broker C.*AUDIT >=30% cheaper/);
  assert.match(mdLocked, /2\/10 Verified · DEPOSIT LOCKED/);
  assert.match(mdLocked, /Missing Checks \(8\):/);

  const mdFull = formatSourcingPlanMarkdown(
    SOURCING_PRESETS[0]!.input,
    FACTORY_GATE_ITEMS.map((i) => i.id),
  );
  assert.match(mdFull, /10\/10 Verified · Safe for 30% Deposit/);
  assert.doesNotMatch(mdFull, /Holiday Warning:/);

  const mdZeroCapAndDaily = formatSourcingPlanMarkdown(
    {
      ...cloneSourcingInput(DEFAULT_SOURCING_INPUT),
      totalCapital: 0,
      dailyUnitsSold: 0,
      quotes: [{ supplier: '  \n  ', moq: 500, unitPrice: 5, freightPerUnit: 1 }],
      pickedIndex: 99,
    },
    [],
  );
  assert.match(mdZeroCapAndDaily, /MISSING CAPITAL/);
  assert.match(mdZeroCapAndDaily, /First PO Outlay \(Supplier 1\):/);
  assert.match(mdZeroCapAndDaily, /Stock Runway:\*\* N\/A \(0\/day/);
  assert.match(mdZeroCapAndDaily, /Reorder Trigger:\*\* N\/A/);
});

test('formatPrelaunchChecklistMarkdown exports unique Launch & Retention counts, 5 apps, and optional UTM link', () => {
  const md = formatPrelaunchChecklistMarkdown(['mobile-speed', 'e-d0', 'mobile-speed', 'unknown-id'], {
    url: 'https://brand.example/products/sleep?utm_source=creator',
    note: '20% sweet spot',
    code: 'VIP20',
    discountPercent: 20,
  });
  assert.match(md, /^# Pre-Launch & Retention Checklist \(2\/11 done\)/);
  assert.match(md, /## 6-Step Mobile Test Order \(1\/6\)/);
  assert.match(md, /## 5-Email Post-Purchase Retention \(1\/5\)/);
  assert.match(md, /- \[x\] 1\. Open your product page and cart on mobile data/);
  assert.match(md, /- \[ \] 3\. Subscribe, then skip and cancel/);
  assert.match(md, /- \[x\] \*\*Day 0 \(Instant\):\*\*/);
  assert.match(md, /- \[ \] \*\*Day 30 \(Review \+ Loyalty\):\*\*/);
  assert.match(md, /## Lean 5-App Shopify Stack/);
  for (const app of LEAN_FIVE_APPS) assert.ok(md.includes(app.name), app.name);
  assert.match(md, /## Creator Affiliate UTM Link/);
  assert.match(md, /VIP20/);
  assert.match(md, /20% sweet spot/);

  const empty = formatPrelaunchChecklistMarkdown([]);
  assert.match(empty, /^# Pre-Launch & Retention Checklist \(0\/11 done\)/);
  assert.doesNotMatch(empty, /## Creator Affiliate UTM Link/);

  const edgeUtm = formatPrelaunchChecklistMarkdown([], {
    url: '  https://brand.example/a\n?x=1  ',
    note: '   \n  ',
    code: '  CODE\n20  ',
    discountPercent: Number.NaN,
  });
  assert.match(edgeUtm, /- URL: https:\/\/brand\.example\/a \?x=1/);
  assert.match(edgeUtm, /- Code: CODE 20 · Commission: 0%/);
  assert.match(edgeUtm, /- Note: \(none\)/);
});

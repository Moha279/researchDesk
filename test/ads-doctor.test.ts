import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditGoogleShopping,
  diagnoseMetaAdSet,
  GOOGLE_MERCHANT_RED_LINES,
  googleActionPlanText,
  META_DIAGNOSTIC_PRESETS,
  metaActionPlanText,
} from '../src/shared/ads-doctor.ts';

test('diagnoseMetaAdSet enforces 24h kill, clarity bottleneck, scale +20% and rollback -10%', () => {
  const kill24 = diagnoseMetaAdSet({
    spend: 35,
    breakEvenCpp: 30,
    purchases: 0,
    addToCarts: 0,
    linkCtrPercent: 0.7,
    linkCpc: 2.35,
    hookRatePercent: 28,
    frequency: 1.1,
    daysRunning: 1,
  });
  assert.equal(kill24.action, 'kill-24h');

  const lpBottleneck = diagnoseMetaAdSet({
    spend: 38,
    breakEvenCpp: 30,
    purchases: 0,
    addToCarts: 3,
    linkCtrPercent: 2.1,
    linkCpc: 0.95,
    hookRatePercent: 34,
    frequency: 1.2,
    daysRunning: 1,
  });
  assert.equal(lpBottleneck.action, 'fix-landing-page');
  assert.match(lpBottleneck.reason, /Clarity/i);

  const scale = diagnoseMetaAdSet({
    spend: 100,
    breakEvenCpp: 35,
    purchases: 5,
    addToCarts: 12,
    linkCtrPercent: 2.0,
    linkCpc: 0.85,
    hookRatePercent: 38,
    frequency: 1.4,
    daysRunning: 4,
  });
  assert.equal(scale.action, 'scale-plus-20');

  const rollback = diagnoseMetaAdSet({
    spend: 180,
    breakEvenCpp: 30,
    purchases: 4, // CPP = 45 > 30
    addToCarts: 8,
    linkCtrPercent: 1.7,
    linkCpc: 1.1,
    hookRatePercent: 31,
    frequency: 1.8,
    daysRunning: 4,
  });
  assert.equal(rollback.action, 'rollback-minus-10');
});

test('auditGoogleShopping checks 150-char front-loaded titles, 10 red lines, 70/20/10 split and 2x CPO pause', () => {
  assert.equal(GOOGLE_MERCHANT_RED_LINES.length, 10);
  const res = auditGoogleShopping({
    title: 'RestRoot Magnesium Glycinate Sleep Capsules 60ct - Nighttime Calm Support for Adults',
    brandName: 'RestRoot',
    headTerm: 'Magnesium',
    monthlyBudget: 1000,
    breakEvenRoas: 2.0,
    currentRoas: 2.6,
    currentCpo: 25,
    breakEvenCpo: 30,
    redLinesChecked: GOOGLE_MERCHANT_RED_LINES.map((r) => r.id),
  });

  assert.equal(res.titleLengthOk, true);
  assert.equal(res.frontLoadedOk, true);
  assert.deepEqual(res.budgetSplit, { shopping: 700, brandSearch: 200, reserve: 100 });
  assert.equal(res.roasAction, 'scale-plus-20');

  const pauseRes = auditGoogleShopping({
    title: 'X'.repeat(160),
    brandName: 'RestRoot',
    headTerm: 'Magnesium',
    monthlyBudget: 1000,
    breakEvenRoas: 2.0,
    currentRoas: 0.8,
    currentCpo: 62, // >= 2x 30
    breakEvenCpo: 30,
    redLinesChecked: [],
  });
  assert.equal(pauseRes.titleLengthOk, false);
  assert.equal(pauseRes.frontLoadedOk, false);
  assert.equal(pauseRes.roasAction, 'pause-2x-cpo');
});

test('ads-doctor guards $0 spend, classifies hook-vs-body bottlenecks, and exports 10 custom columns', async () => {
  const { diagnoseCreativeBottleneck, META_CUSTOM_COLUMNS, metaColumnsSetupText } = await import(
    '../src/shared/ads-doctor.ts'
  );
  const zeroSpend = diagnoseMetaAdSet({
    spend: 0,
    breakEvenCpp: 0,
    purchases: 0,
    addToCarts: 0,
    linkCtrPercent: 0,
    linkCpc: 0,
    hookRatePercent: 0,
    frequency: 0,
    daysRunning: 0,
  });
  assert.equal(zeroSpend.action, 'hold');

  const zeroBe = diagnoseMetaAdSet({
    spend: 35,
    breakEvenCpp: 0,
    purchases: 0,
    addToCarts: 1,
    linkCtrPercent: 1.4,
    linkCpc: 1.1,
    hookRatePercent: 28,
    frequency: 1.1,
    daysRunning: 1,
  });
  assert.equal(zeroBe.action, 'hold');

  const bodyFail = diagnoseCreativeBottleneck({
    hookRatePercent: 27,
    linkCtrPercent: 0.7,
    purchases: 0,
    spend: 20,
    breakEvenCpp: 30,
  });
  assert.equal(bodyFail.focus, 'rewrite-body');

  const hookFail = diagnoseCreativeBottleneck({
    hookRatePercent: 18,
    linkCtrPercent: 1.2,
    purchases: 0,
    spend: 40,
    breakEvenCpp: 30,
  });
  assert.equal(hookFail.focus, 'new-hooks');

  const awaitingSpend = diagnoseCreativeBottleneck({
    hookRatePercent: 10,
    linkCtrPercent: 0.5,
    purchases: 0,
    spend: 0,
    breakEvenCpp: 30,
  });
  assert.equal(awaitingSpend.focus, 'healthy');

  assert.equal(META_CUSTOM_COLUMNS.length, 10);
  const colsText = metaColumnsSetupText();
  assert.match(colsText, /Link Clicks/i);
  assert.match(colsText, /Hook Rate/i);
});

test('META_DIAGNOSTIC_PRESETS map to 4 distinct verdicts and action plans export concrete metrics', () => {
  assert.deepEqual(
    META_DIAGNOSTIC_PRESETS.map((p) => p.id),
    ['lp-bottleneck', 'kill-24h', 'scale-winner', 'fatigue-rotate'],
  );
  const expectedActions = ['fix-landing-page', 'kill-24h', 'scale-plus-20', 'rotate-creative'];
  META_DIAGNOSTIC_PRESETS.forEach((preset, idx) => {
    assert.equal(diagnoseMetaAdSet(preset.input).action, expectedActions[idx]);
  });

  const scalePlan = metaActionPlanText(META_DIAGNOSTIC_PRESETS[2]!.input);
  assert.match(scalePlan, /Raise budget \+20%/);
  assert.match(scalePlan, /Creative Check:/);

  const zeroPlan = metaActionPlanText({
    ...META_DIAGNOSTIC_PRESETS[0]!.input,
    spend: 0,
  });
  assert.match(zeroPlan, /Enter Live Ad Spend/);
  assert.doesNotMatch(zeroPlan, /Creative Check:/);

  const partialGoogle = googleActionPlanText({
    title: 'RestRoot Magnesium Sleep Complex Capsules 60ct - Nighttime Calm Support',
    brandName: 'RestRoot',
    headTerm: 'Magnesium',
    monthlyBudget: 1500,
    breakEvenRoas: 2.0,
    currentRoas: 2.3,
    currentCpo: 28,
    breakEvenCpo: 35,
    redLinesChecked: ['address', 'policies'],
  });
  assert.match(partialGoogle, /Front-Loaded First 70: PASS/);
  assert.match(partialGoogle, /\$1050 Shopping \/ \$300 Brand \/ \$150 Test/);
  assert.match(partialGoogle, /Missing Red Lines \(8\):/);

  const fullGoogle = googleActionPlanText({
    title: 'RestRoot Magnesium Sleep Complex Capsules 60ct',
    brandName: 'RestRoot',
    headTerm: 'Magnesium',
    monthlyBudget: 1000,
    breakEvenRoas: 2.0,
    currentRoas: 2.6,
    currentCpo: 24,
    breakEvenCpo: 35,
    redLinesChecked: GOOGLE_MERCHANT_RED_LINES.map((r) => r.id),
  });
  assert.match(fullGoogle, /All 10\/10 Merchant Red Lines passed/);
});

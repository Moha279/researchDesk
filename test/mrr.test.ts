import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareRetentionOffers,
  DEFAULT_MRR_INPUT,
  MRR_SCENARIO_PRESETS,
  sameMrrInput,
  simulateMrr24Months,
} from '../src/shared/mrr.ts';
import { restoreMrrState, type MrrState } from '../src/shared/remembered-shapes.ts';

test('simulateMrr24Months reproduces Month 1, Month 2 compounding, and Year-2 zero-ads shutdown', () => {
  const sim = simulateMrr24Months(DEFAULT_MRR_INPUT);
  assert.equal(sim.months.length, 24);

  const m1 = sim.months[0];
  assert.equal(m1.month, 1);
  assert.equal(m1.newSales, 25_000);
  assert.equal(m1.recurringRevenue, 0);
  assert.equal(m1.activeSubscribers, 350); // 500 buyers * 70%

  const m2 = sim.months[1];
  assert.equal(m2.newSales, 30_000); // 25k * 1.2
  assert.equal(m2.recurringRevenue, 17_500); // 350 * 50
  assert.equal(m2.totalRevenue, 47_500);
  assert.equal(m2.renewalProfit, 14_000); // 17,500 * 80%

  const m13 = sim.months[12];
  assert.equal(m13.newSales, 0);
  assert.equal(m13.adSpend, 0);
  assert.ok(m13.recurringRevenue > 0);
  assert.ok(m13.renewalProfit > 0);

  const m24 = sim.months[23];
  assert.ok(m24.activeSubscribers < m13.activeSubscribers);
  assert.ok(sim.year2RenewalProfit > 0);
  assert.ok(sim.threeMonthLtv > DEFAULT_MRR_INPUT.aov);
});

test('compareRetentionOffers proves balanced Subscribe & Save beats heavy front-end discounting', () => {
  const cmp = compareRetentionOffers({
    visitors: 1000,
    monthlyPrice: 34,
    discountCrPercent: 3.0,
    discountRetentionMonths: 2,
    balancedCrPercent: 2.5,
    balancedRetentionMonths: 5,
  });
  assert.equal(cmp.discountTotalRevenue, 2040);
  assert.equal(cmp.balancedTotalRevenue, 4250);
  assert.ok(cmp.revenueMultiplier >= 2);
  assert.match(cmp.reading, /4,250/);
});

test('restoreMrrState sanitizes malformed browser values', () => {
  const d: MrrState = {
    month1NewRevenue: '25000',
    aov: '50',
    monthlyGrowthPercent: '20',
    subAdoptionPercent: '70',
    monthlyChurnPercent: '10',
    renewalMarginPercent: '80',
    adSpendPercent: '35',
    adOffInYear2: true,
  };
  assert.deepEqual(restoreMrrState(null, d), d);
  const restored = restoreMrrState({ aov: 'bad', adOffInYear2: false, subAdoptionPercent: '65' }, d);
  assert.equal(restored.aov, '50');
  assert.equal(restored.adOffInYear2, false);
  assert.equal(restored.subAdoptionPercent, '65');
});

test('MRR_SCENARIO_PRESETS model 4 distinct retention curves with deep equality checks', () => {
  assert.equal(MRR_SCENARIO_PRESETS.length, 4);
  assert.deepEqual(
    MRR_SCENARIO_PRESETS.map((p) => p.id),
    ['lean-launch', 'benchmark', 'high-churn', 'scale-on'],
  );

  const benchmark = MRR_SCENARIO_PRESETS.find((p) => p.id === 'benchmark')!;
  const highChurn = MRR_SCENARIO_PRESETS.find((p) => p.id === 'high-churn')!;
  const scaleOn = MRR_SCENARIO_PRESETS.find((p) => p.id === 'scale-on')!;

  const benchSim = simulateMrr24Months(benchmark.input);
  const churnSim = simulateMrr24Months(highChurn.input);
  const scaleSim = simulateMrr24Months(scaleOn.input);

  assert.ok(churnSim.year2RenewalProfit < benchSim.year2RenewalProfit);
  assert.equal(benchSim.months[12]!.newSales, 0);
  assert.ok(scaleSim.months[12]!.newSales > 0);

  assert.equal(sameMrrInput({ ...benchmark.input }, benchmark.input), true);
  assert.equal(sameMrrInput({ ...benchmark.input, monthlyChurnPercent: 18 }, benchmark.input), false);
  assert.equal(sameMrrInput({ ...benchmark.input, adOffFromMonth: null }, benchmark.input), false);
});

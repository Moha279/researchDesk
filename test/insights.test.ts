import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axisLabelIndexes, barLabelLayout, countInsight, daySpan, gaugeArc, isFlatSeries, launchInsight, lineAreaPath, niceTicks, portfolioPulse, rankInsight, rowPriceSpread, voiceBreakdown } from '../src/shared/insights.ts';

const MONTHS = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
const months = (counts: number[]) => MONTHS.map((month, i) => ({ month, count: counts[i] }));

test('launches: last 3 months vs previous 3', () => {
  const ins = launchInsight(months([1, 0, 1, 2, 0, 1, 5, 1, 3, 4, 2, 0]));
  assert.equal(ins.tone, 'bad');
  assert.equal(ins.headline, 'Launching slower');
  assert.deepEqual(ins.stats.map((s) => s.value), ['20', '1.7', '6 vs 9 ▼', 'May (5)']);
  assert.deepEqual(ins.stats.map((s) => s.label), ['Last 12 months', 'Average / month', 'Last 3 months', 'Busiest month']);
  assert.match(ins.sentence, /6 new products in the last 3 calendar months, down from 9 in the 3 before/);
  assert.equal(ins.reading, 'Last 3 months: 6 new, the 3 before: 9. Average 1.7 a month, most in May (5).');
});

test('launches: more in the last 3 months is faster', () => {
  const ins = launchInsight(months([1, 0, 1, 2, 0, 1, 4, 2, 0, 5, 1, 3]));
  assert.equal(ins.tone, 'good');
  assert.equal(ins.headline, 'Launching faster');
  assert.equal(ins.stats[2].value, '9 vs 6 ▲');
});

test('launches: equal halves are steady', () => {
  const ins = launchInsight(months([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]));
  assert.equal(ins.tone, 'neutral');
  assert.equal(ins.headline, 'Steady');
  assert.equal(ins.stats[2].value, '3 vs 3 =');
});

test('launches: nothing launched', () => {
  const ins = launchInsight(months(new Array(12).fill(0)));
  assert.equal(ins.headline, 'No launches');
  assert.equal(ins.stats[3].value, '—');
  assert.equal(ins.reading, 'No new products in the last 12 months.');
});

test('rank: 30-day change uses the point closest to 30 days before the latest', () => {
  const ranks = [
    { date: '2026-09-10', rank: 268_100 },
    { date: '2026-09-18', rank: 265_822 },
    { date: '2026-10-01', rank: 249_800 },
    { date: '2026-10-18', rank: 253_422 },
  ];
  const ins = rankInsight(ranks)!;
  assert.equal(ins.tone, 'good');
  assert.equal(ins.headline, 'Traffic growing');
  assert.deepEqual(ins.stats.map((s) => s.value), ['#253,422', '▲ 12,400', '#249,800', '#268,100']);
  assert.match(ins.sentence, /climbed 12,400 places in 30 days/);
  assert.equal(ins.reading, 'Best #249,800 on Oct 1, worst #268,100 on Sep 10.');
  const flat = [{ date: '2026-09-18', rank: 100_000 }, { date: '2026-10-18', rank: 100_000 }];
  assert.equal(rankInsight(flat)!.reading, '#100,000 since Sep 18.');
});

test('rank: change under 3% is stable, a big drop is falling', () => {
  assert.equal(rankInsight([{ date: '2026-09-18', rank: 100_000 }, { date: '2026-10-18', rank: 98_000 }])!.headline, 'Stable');
  const falling = rankInsight([{ date: '2026-09-18', rank: 100_000 }, { date: '2026-10-18', rank: 120_000 }])!;
  assert.equal(falling.headline, 'Traffic falling');
  assert.equal(falling.tone, 'bad');
  assert.equal(falling.stats[1].value, '▼ 20,000');
  assert.equal(rankInsight([{ date: '2026-10-18', rank: 5 }]), null);
});

test('count: growth over 7 and 30 days', () => {
  const ins = countInsight(
    [
      { date: '2026-09-18', value: 1000 },
      { date: '2026-10-11', value: 1900 },
      { date: '2026-10-18', value: 2240 },
    ],
    'reviews',
  )!;
  assert.equal(ins.tone, 'good');
  assert.deepEqual(ins.stats.map((s) => s.value), ['2,240', '+340', '+1,240', '41.3']);
  assert.match(ins.sentence, /\+1,240 in 30 days/);
  assert.equal(ins.reading, '2,240 reviews counted today: +1,240 in 30 days, +340 in the last 7, about 41.3 a day.');
  assert.equal(countInsight([{ date: '2026-10-18', value: 3 }], 'reviews'), null);
});

test('count: 7-day stat is — when no reading is near 7 days ago', () => {
  const gapped = countInsight(
    [
      { date: '2026-11-16', value: 100 },
      { date: '2026-12-16', value: 160 },
    ],
    'reviews',
  )!;
  assert.equal(gapped.stats[1].value, '—');
  assert.equal(gapped.stats[2].value, '+60');
  assert.doesNotMatch(gapped.reading, /in the last 7/);

  const short = countInsight(
    [
      { date: '2026-12-10', value: 100 },
      { date: '2026-12-16', value: 112 },
    ],
    'reviews',
  )!;
  assert.equal(short.stats[1].value, '—');
  assert.doesNotMatch(short.reading, /in the last 7/);
});

test('axis labels: first and last always show, and none sits too close to the last', () => {
  assert.deepEqual(axisLabelIndexes(32, 540, 70), [0, 6, 12, 18, 24, 31]);
  assert.deepEqual(axisLabelIndexes(3, 540, 70), [0, 1, 2]);
  assert.deepEqual(axisLabelIndexes(30, 200, 70), [0, 11, 29]);
  assert.deepEqual(axisLabelIndexes(1, 540, 70), [0]);
  assert.deepEqual(axisLabelIndexes(0, 540, 70), []);
});

test('bar labels: short English months fit on 1 row, Arabic months use 2 rows on desktop and thin only when 2 rows do not fit', () => {
  const en = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ar = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const all12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  // Typical desktop half-width card plot area (~454 px): all 12 English labels fit on 1 row.
  assert.deepEqual(barLabelLayout(en, 454), { indexes: all12, rows: 1 });
  assert.deepEqual(barLabelLayout(en, 454).indexes, all12);
  // Same width in Arabic: 6-letter month names fit cleanly on 2 staggered rows, so all 12 show (including September).
  assert.deepEqual(barLabelLayout(ar, 454), { indexes: all12, rows: 2 });
  assert.deepEqual(barLabelLayout(ar, 454).indexes, all12);
  // Narrow screen (~250 px): even 2 rows do not fit Arabic months, so it thins while keeping the last month.
  const arNarrow = barLabelLayout(ar, 250);
  assert.equal(arNarrow.rows, 1);
  assert.equal(arNarrow.indexes[arNarrow.indexes.length - 1], 11);
  assert.ok(arNarrow.indexes.length <= 5 && arNarrow.indexes.length >= 3);
  assert.deepEqual(barLabelLayout([], 454), { indexes: [], rows: 1 });
  assert.deepEqual(barLabelLayout(['Dec'], 454), { indexes: [0], rows: 1 });
});

test('isFlatSeries detects unchanged series with at least two points', () => {
  assert.equal(isFlatSeries([]), false);
  assert.equal(isFlatSeries([{ value: 17 }]), false);
  assert.equal(isFlatSeries([{ value: 17 }, { value: 17 }, { value: 17 }]), true);
  assert.equal(isFlatSeries([{ value: 17 }, { value: 18 }]), false);
  assert.equal(isFlatSeries([{ value: 17 }, { value: 16 }]), false);
});

test('day span counts the days between the first and last point', () => {
  assert.equal(daySpan([]), 0);
  assert.equal(daySpan([{ date: '2026-12-15' }, { date: '2026-12-14' }]), 1);
  assert.equal(daySpan([{ date: '2026-12-01' }, { date: '2026-12-15' }]), 14);
});

test('niceTicks rounds and covers the range', () => {
  assert.deepEqual(niceTicks(0, 5), [0, 2, 4, 6]);
  assert.deepEqual(niceTicks(249_800, 268_100), [245_000, 250_000, 255_000, 260_000, 265_000, 270_000]);
  assert.deepEqual(niceTicks(0, 0), [0, 1]);
});

test('lineAreaPath builds closed SVG line and area paths to baselineY', () => {
  const { line, area } = lineAreaPath(
    [
      { x: 50, y: 100 },
      { x: 150, y: 40 },
      { x: 250, y: 80 },
    ],
    160,
  );
  assert.equal(line, 'M50,100 L150,40 L250,80');
  assert.equal(area, 'M50,160 L50,100 L150,40 L250,80 L250,160 Z');

  assert.deepEqual(lineAreaPath([{ x: 50, y: 100 }], 160), { line: 'M50,100', area: '' });
  assert.deepEqual(lineAreaPath([], 160), { line: '', area: '' });
});

test('rowPriceSpread computes min, max, and median for price map rows', () => {
  assert.deepEqual(rowPriceSpread([20, 50, 30]), { min: 20, max: 50, median: 30, hasSpread: true });
  assert.deepEqual(rowPriceSpread([20, 40, 30, 50]), { min: 20, max: 50, median: 35, hasSpread: true });
  assert.deepEqual(rowPriceSpread([25]), { min: 25, max: 25, median: 25, hasSpread: false });
  assert.deepEqual(rowPriceSpread([25, 25]), { min: 25, max: 25, median: 25, hasSpread: false });
  assert.equal(rowPriceSpread([]), null);
});

test('gaugeArc computes semi-circle arc dashoffset and tier for 0..100 score', () => {
  const arc = gaugeArc(75, 48);
  const expectedCirc = Math.round(Math.PI * 48 * 100) / 100;
  assert.equal(arc.circumference, expectedCirc);
  assert.equal(arc.filled, Math.round(expectedCirc * 0.75 * 100) / 100);
  assert.equal(arc.clamped, 75);
  assert.equal(arc.tier, 'high');

  assert.equal(gaugeArc(69).tier, 'mid');
  assert.equal(gaugeArc(40).tier, 'mid');
  assert.equal(gaugeArc(39).tier, 'low');
  assert.equal(gaugeArc(-10).clamped, 0);
  assert.equal(gaugeArc(120).clamped, 100);
});

test('portfolioPulse summarizes total shops, tracked, ranked, and total products', () => {
  assert.deepEqual(
    portfolioPulse([
      { productCount: 20, latestRank: 150000, tracked: true },
      { productCount: 15, latestRank: null, tracked: false },
      { productCount: 45, latestRank: 80000, tracked: true },
    ]),
    { totalShops: 3, trackedCount: 2, rankedCount: 2, totalProducts: 80 },
  );
  assert.deepEqual(portfolioPulse([]), { totalShops: 0, trackedCount: 0, rankedCount: 0, totalProducts: 0 });
});

test('voiceBreakdown computes count and 0..100 share for desire, pain, objection, result', () => {
  assert.deepEqual(
    voiceBreakdown(
      [
        ['desire', 2],
        ['pain', 5],
        ['objection', 1],
        ['result', 2],
      ],
      10,
    ),
    [
      { kind: 'desire', count: 2, share: 20 },
      { kind: 'pain', count: 5, share: 50 },
      { kind: 'objection', count: 1, share: 10 },
      { kind: 'result', count: 2, share: 20 },
    ],
  );
  assert.deepEqual(
    voiceBreakdown(
      [
        ['desire', 0],
        ['pain', 0],
      ],
      0,
    ),
    [
      { kind: 'desire', count: 0, share: 0 },
      { kind: 'pain', count: 0, share: 0 },
    ],
  );
});

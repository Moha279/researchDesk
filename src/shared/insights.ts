// Turns chart data into key numbers and one plain-language sentence (spec §0).
import type { MonthCount, RankPoint } from './shop.ts';

export type Tone = 'good' | 'bad' | 'neutral';

export interface Insight {
  tone: Tone;
  headline: string;
  sentence: string;
  /** The one line under the chart: only figures the page does not show elsewhere. */
  reading: string;
  stats: { label: string; value: string; tone?: Tone }[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const STABLE_RANK_SHARE = 0.03; // rank moves under 3% count as stable
const num = (n: number) => Math.round(n).toLocaleString('en');

export function launchInsight(months: MonthCount[]): Insight {
  const total = months.reduce((sum, m) => sum + m.count, 0);
  const last3 = months.slice(-3).reduce((sum, m) => sum + m.count, 0);
  const prev3 = months.slice(-6, -3).reduce((sum, m) => sum + m.count, 0);
  const busiest = months.reduce<MonthCount | null>((best, m) => (m.count > (best?.count ?? 0) ? m : best), null);
  const average = (total / Math.max(1, months.length)).toFixed(1);
  const busiestText = busiest ? `${monthName(busiest.month)} (${busiest.count})` : '—';
  const arrow = last3 > prev3 ? '▲' : last3 < prev3 ? '▼' : '=';
  const tone: Tone = last3 > prev3 ? 'good' : last3 < prev3 ? 'bad' : 'neutral';

  let headline: string;
  let sentence: string;
  if (total === 0) {
    headline = 'No launches';
    sentence = 'No new products in the last 12 months.';
  } else if (last3 > prev3) {
    headline = 'Launching faster';
    sentence = `${headline}: ${last3} new products in the last 3 calendar months, up from ${prev3} in the 3 before. A brand pushing new products is usually growing.`;
  } else if (last3 < prev3) {
    headline = 'Launching slower';
    sentence = `${headline}: ${last3} new products in the last 3 calendar months, down from ${prev3} in the 3 before.`;
  } else {
    headline = 'Steady';
    sentence = `${headline}: ${last3} new products in the last 3 calendar months, the same as in the 3 before.`;
  }

  return {
    tone: total === 0 ? 'neutral' : tone,
    headline,
    sentence,
    reading: busiest
      ? `Last 3 months: ${last3} new, the 3 before: ${prev3}. Average ${average} a month, most in ${busiestText}.`
      : sentence,
    stats: [
      { label: 'Last 12 months', value: String(total) },
      { label: 'Average / month', value: average },
      { label: 'Last 3 months', value: `${last3} vs ${prev3} ${arrow}`, tone },
      { label: 'Busiest month', value: busiestText },
    ],
  };
}

export function rankInsight(ranks: RankPoint[]): Insight | null {
  if (ranks.length < 2) return null;
  const sorted = [...ranks].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const before = pointNear(sorted, latest.date, 30, (r) => r.date)!;
  const climbed = before.rank - latest.rank; // positive = more visitors
  const best = sorted.reduce((a, b) => (b.rank < a.rank ? b : a));
  const worst = sorted.reduce((a, b) => (b.rank > a.rank ? b : a));
  const days = daysBetween(before.date, latest.date);
  const stable = Math.abs(climbed) / before.rank < STABLE_RANK_SHARE;
  const tone: Tone = stable ? 'neutral' : climbed > 0 ? 'good' : 'bad';
  const change = climbed === 0 ? '0' : `${climbed > 0 ? '▲' : '▼'} ${num(Math.abs(climbed))}`;

  const headline = stable ? 'Stable' : climbed > 0 ? 'Traffic growing' : 'Traffic falling';
  const sentence = stable
    ? `Stable: the rank moved ${num(Math.abs(climbed))} places in ${days} days, so traffic is about the same.`
    : climbed > 0
      ? `Traffic growing: the site climbed ${num(climbed)} places in ${days} days, so more people visit it than before.`
      : `Traffic falling: the site dropped ${num(-climbed)} places in ${days} days, so fewer people visit it than before.`;

  return {
    tone,
    headline,
    sentence,
    reading:
      best.rank === worst.rank
        ? `#${num(best.rank)} since ${dayName(best.date)}.`
        : `Best #${num(best.rank)} on ${dayName(best.date)}, worst #${num(worst.rank)} on ${dayName(worst.date)}.`,
    stats: [
      { label: 'Today', value: `#${num(latest.rank)}` },
      { label: `${days}-day change`, value: change, tone },
      { label: 'Best', value: `#${num(best.rank)}` },
      { label: 'Worst', value: `#${num(worst.rank)}` },
    ],
  };
}

/** Growth of a running total (e.g. review count). */
export function countInsight(points: { date: string; value: number }[], what: string): Insight | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const week = pointNear(sorted, latest.date, 7, (p) => p.date)!;
  const month = pointNear(sorted, latest.date, 30, (p) => p.date)!;
  const weekDays = daysBetween(week.date, latest.date);
  const growth7 = daySpan(sorted) >= 7 && Math.abs(weekDays - 7) <= 1 ? latest.value - week.value : null;
  const growth30 = latest.value - month.value;
  const days = Math.max(1, daysBetween(month.date, latest.date));
  const tone: Tone = growth30 > 0 ? 'good' : growth30 < 0 ? 'bad' : 'neutral';
  const signed = (n: number) => `${n > 0 ? '+' : ''}${num(n)}`;
  const What = what.charAt(0).toUpperCase() + what.slice(1);
  const headline = growth30 > 0 ? `${What} growing` : growth30 < 0 ? `${What} going down` : `No new ${what}`;
  const sentence = growth30 === 0 ? `No new ${what} in ${days} days.` : `${headline}: ${signed(growth30)} in ${days} days.`;
  const average = (growth30 / days).toFixed(1);
  return {
    tone,
    headline,
    sentence,
    reading: `${num(latest.value)} ${what} counted today: ${signed(growth30)} in ${days} days${growth7 !== null ? `, ${signed(growth7)} in the last 7` : ''}, about ${average} a day.`,
    stats: [
      { label: 'Total today', value: num(latest.value) },
      { label: 'New in 7 days', value: growth7 === null ? '—' : signed(growth7) },
      { label: `New in ${days} days`, value: signed(growth30), tone },
      { label: 'Average per day', value: average },
    ],
  };
}

/** Days between the first and the last dated point; 0 without points. */
export function daySpan(points: { date: string }[]): number {
  if (points.length === 0) return 0;
  const dates = points.map((p) => p.date).sort();
  return daysBetween(dates[0], dates[dates.length - 1]);
}

/** True when a series has at least two points and every point has the exact same value. */
export function isFlatSeries(points: { value: number }[]): boolean {
  return points.length >= 2 && points.every((p) => p.value === points[0]!.value);
}

export interface BarLabelLayout {
  indexes: number[];
  rows: 1 | 2;
}

/**
 * Fits all bar labels on one row when they fit side by side, on two staggered rows when every
 * second label fits on its own row, and thins (keeping the last bar) only when even two rows do not fit.
 */
export function barLabelLayout(labels: string[], plotWidth: number): BarLabelLayout {
  const count = labels.length;
  if (count <= 0) return { indexes: [], rows: 1 };
  if (count === 1) return { indexes: [0], rows: 1 };
  const longest = Math.max(...labels.map((l) => l.length));
  // 12px labels need ~7px per character plus breathing room between neighbours.
  const minSlot = Math.max(24, longest * 7 + 12);
  const slot = plotWidth > 0 ? plotWidth / count : 0;
  if (slot >= minSlot) return { indexes: Array.from({ length: count }, (_, i) => i), rows: 1 };
  if (slot * 2 >= minSlot) return { indexes: Array.from({ length: count }, (_, i) => i), rows: 2 };
  const step = slot > 0 ? Math.max(1, Math.ceil(minSlot / slot)) : count;
  const indexes: number[] = [];
  for (let i = count - 1; i >= 0; i -= step) indexes.push(i);
  return { indexes: indexes.reverse(), rows: 1 };
}

/**
 * Which points get an axis label: about six, at least `minGap` px apart, always the first and the last.
 * A label too close to the last one is skipped, so two dates never overlap.
 */
export function axisLabelIndexes(count: number, plotWidth: number, minGap: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const step = plotWidth / (count - 1);
  const every = Math.max(1, Math.ceil(count / 6), Math.ceil(minGap / step));
  const last = count - 1;
  const indexes: number[] = [];
  for (let i = 0; i < last; i += every) {
    if (i === 0 || (last - i) * step >= minGap) indexes.push(i);
  }
  return [...indexes, last];
}

/** 4–6 round values covering min..max, for chart axes. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (max === min) return [min, min + 1];
  const rough = (max - min) / (count - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return ticks;
}

export interface ChartXY {
  x: number;
  y: number;
}

/** SVG path strings for a polyline and its closed area fill down to `baselineY`. */
export function lineAreaPath(points: ChartXY[], baselineY: number): { line: string; area: string } {
  if (points.length === 0) return { line: '', area: '' };
  const coords = points.map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`);
  const line = `M${coords.join(' L')}`;
  if (points.length < 2) return { line, area: '' };
  const firstX = Math.round(points[0].x * 10) / 10;
  const lastX = Math.round(points[points.length - 1].x * 10) / 10;
  const base = Math.round(baselineY * 10) / 10;
  const area = `M${firstX},${base} L${coords.join(' L')} L${lastX},${base} Z`;
  return { line, area };
}

export interface PriceSpread {
  min: number;
  max: number;
  median: number;
  hasSpread: boolean;
}

/** Min, max, and median price for a row of store products on the price map. */
export function rowPriceSpread(values: number[]): PriceSpread | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { min, max, median, hasSpread: max > min };
}

export interface GaugeMetrics {
  clamped: number;
  circumference: number;
  filled: number;
  tier: 'high' | 'mid' | 'low';
}

/** Semi-circle arc metrics (180 deg) for a 0..100 score gauge. */
export function gaugeArc(score: number, radius = 48): GaugeMetrics {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const circumference = Math.round(Math.PI * radius * 100) / 100;
  const filled = Math.round(circumference * (clamped / 100) * 100) / 100;
  const tier: 'high' | 'mid' | 'low' = clamped >= 70 ? 'high' : clamped >= 40 ? 'mid' : 'low';
  return { clamped, circumference, filled, tier };
}

export interface PortfolioPulse {
  totalShops: number;
  trackedCount: number;
  rankedCount: number;
  totalProducts: number;
}

/** High-level KPI counts across looked-up shops for the Search & My Shops command strip. */
export function portfolioPulse(
  shops: { productCount: number; latestRank?: number | null; rank?: number | null; tracked: boolean }[],
): PortfolioPulse {
  let trackedCount = 0;
  let rankedCount = 0;
  let totalProducts = 0;
  for (const s of shops) {
    if (s.tracked) trackedCount++;
    const r = s.latestRank !== undefined ? s.latestRank : s.rank;
    if (r !== null && r !== undefined) rankedCount++;
    totalProducts += Math.max(0, s.productCount || 0);
  }
  return { totalShops: shops.length, trackedCount, rankedCount, totalProducts };
}

export interface VoiceCardStat<K extends string = string> {
  kind: K;
  count: number;
  share: number;
}

/** Computes 0..100 percentage share for each voice-of-customer category card. */
export function voiceBreakdown<K extends string>(entries: [K, number][], totalSentences: number): VoiceCardStat<K>[] {
  const denom = Math.max(1, totalSentences);
  return entries.map(([kind, count]) => ({
    kind,
    count,
    share: totalSentences > 0 ? Math.min(100, Math.round((count / denom) * 100)) : 0,
  }));
}

/** The earliest-enough point: the one closest to `days` before `latestDate` (never the latest itself). */
function pointNear<T>(sorted: T[], latestDate: string, days: number, dateOf: (t: T) => string): T | undefined {
  const target = Date.parse(latestDate) - days * DAY_MS;
  const candidates = sorted.slice(0, -1);
  return candidates.reduce<T | undefined>((best, p) => {
    if (!best) return p;
    return Math.abs(Date.parse(dateOf(p)) - target) < Math.abs(Date.parse(dateOf(best)) - target) ? p : best;
  }, undefined);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}

function dayName(date: string): string {
  return new Date(date).toLocaleString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
}

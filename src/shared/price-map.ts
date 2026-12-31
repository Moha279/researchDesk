// Price map: shapes shared with the page, keyword matching and the summary sentence (price map spec).
import type { UnitTab } from './sizes.ts';

export interface PriceRow {
  domain: string;
  shopName: string;
  productId: string;
  title: string;
  url: string;
  variant: string | null;
  sizeText: string; // the words the size was read from ('' for "per product")
  amount: number;
  tab: UnitTab;
  price: number; // store currency
  currency: string | null;
  perUnit: number; // store currency, per the tab's unit
  perUnitUsd: number | null; // ≈ $; null without exchange rates
  bestSeller: { position: number; list: string } | null;
  available: boolean;
  olderData: boolean; // the store was checked before variants were kept
}

export interface PriceTab {
  tab: UnitTab;
  label: string;
  unitWord: string;
  rows: PriceRow[]; // the cheapest and priciest when there are very many
  total: number; // all matching rows (the summary uses all of them)
  summary: string;
}

export interface PriceMapResult {
  tabs: PriceTab[];
  olderStores: string[];
  ratesAvailable: boolean;
  message: string | null;
}

/**
 * Every plain word starts a word in the text ("chew" finds "chews", "c" doesn't find "acid") and no
 * "-word" does. No plain words matches nothing.
 */
export function matchesKeyword(text: string, keyword: string): boolean {
  const words = keyword.toLowerCase().split(/\s+/).filter(Boolean);
  const plus = words.filter((w) => !w.startsWith('-'));
  const minus = words.filter((w) => w.startsWith('-') && w.length > 1).map((w) => w.slice(1));
  const has = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(text);
  return plus.length > 0 && plus.every(has) && !minus.some(has);
}

const dollars = (v: number) => `$${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}`;

function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

/**
 * "Cheapest $0.30, most expensive $1.20 per capsule; median $0.66." plus, when the middle half of
 * the prices has a gap wider than a quarter of the median: "Nobody sells between $a and $b per capsule."
 */
export function priceSummary(rows: Pick<PriceRow, 'perUnitUsd'>[], unitWord: string): string {
  const values = rows.map((r) => r.perUnitUsd).filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (values.length === 0) return '';
  const median = quantile(values, 0.5);
  let text = `Cheapest ${dollars(values[0])}, most expensive ${dollars(values[values.length - 1])} ${unitWord}; median ${dollars(median)}.`;
  const q1 = quantile(values, 0.25);
  const q3 = quantile(values, 0.75);
  let gap: [number, number] | null = null;
  for (let i = 0; i < values.length - 1; i++) {
    const [a, b] = [values[i], values[i + 1]];
    if (a >= q1 && b <= q3 && (!gap || b - a > gap[1] - gap[0])) gap = [a, b];
  }
  if (gap && gap[1] - gap[0] > median * 0.25) text += ` Nobody sells between ${dollars(gap[0])} and ${dollars(gap[1])} ${unitWord}.`;
  return text;
}

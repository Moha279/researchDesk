// My shops: one row per looked-up store, and the filters over them (filters spec §1).
// Missing data never counts as "no": a filter that needs it leaves the row out and says why.
import { toUsd } from './currency.ts';
import { toCsv } from './csv.ts';
import { nicheName } from './niche-registry.ts';
import type { StoreAge } from './discover.ts';
import type { ShopReport } from './shop.ts';
import type { Niche } from './types.ts';

export const LIBRARY_PRICE_LABEL = '≈ $, converted';

export interface LibraryRow {
  domain: string;
  name: string;
  niche: Niche | null;
  country: string | null;
  currency: string | null;
  productsAvailable: boolean;
  productCount: number;
  new30d: number;
  new90d: number;
  medianPrice: number | null; // store currency
  medianUsd: number | null;
  rank: number | null;
  reviewGrowth30d: number | null;
  offersRead: boolean;
  bundles: boolean;
  subscriptions: boolean;
  apps: string[];
  age: StoreAge | null;
  tracked: boolean;
  checkedAt: string;
  momentum: number | null; // brand scorecard; null with fewer than 2 signals
  momentumBasedOn: number;
  hero: string | null; // hero product title
}

export function toLibraryRow(r: ShopReport, eurRates: Record<string, number> | null): LibraryRow {
  const median = r.stats.medianPrice;
  const currency = r.currency;
  const medianUsd =
    median === null ? null : currency === 'USD' ? median : currency && eurRates ? toUsd(median, currency, eurRates) : null;
  const offers = r.offers?.products ?? [];
  return {
    domain: r.domain,
    name: r.name,
    niche: r.niche,
    country: r.country,
    currency,
    productsAvailable: r.productsAvailable,
    productCount: r.stats.productCount,
    new30d: r.stats.newLast30d,
    new90d: r.stats.newLast90d,
    medianPrice: median,
    medianUsd,
    rank: r.ranks.length ? r.ranks[r.ranks.length - 1].rank : null,
    reviewGrowth30d: r.reviews?.growth30d ?? null,
    offersRead: r.offers !== null,
    bundles: offers.some((o) => o.tiers.length >= 2),
    subscriptions: offers.some((o) => o.subscriptions.length > 0),
    apps: [...new Set(r.tech.map((t) => t.name))].sort((a, b) => a.localeCompare(b)),
    age: r.age,
    tracked: r.tracked,
    checkedAt: r.checkedAt,
    momentum: r.scorecard.score,
    momentumBasedOn: r.scorecard.basedOn,
    hero: r.scorecard.hero?.title ?? null,
  };
}

export interface LibraryFilter {
  q?: string;
  niche?: Niche | 'none';
  country?: string; // ISO code, or 'unknown'
  tracked?: boolean;
  products?: 'lt50' | '50to200' | 'gt200';
  price?: 'lt20' | '20to50' | 'gt50';
  launched?: 30 | 90;
  bundles?: boolean;
  subscriptions?: boolean;
  app?: string;
  rank?: 'top100k' | 'top500k' | 'ranked' | 'unranked';
  newStore?: boolean;
}

export type LibrarySortKey = 'name' | 'niche' | 'country' | 'productCount' | 'new30d' | 'medianUsd' | 'rank' | 'reviewGrowth30d' | 'checkedAt' | 'momentum';
export interface LibrarySort {
  key: LibrarySortKey;
  desc: boolean;
}

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** A check on one row: true/false, or the reason the row's data can't answer it. */
type Check = (r: LibraryRow, now: Date) => boolean | string;

function checks(f: LibraryFilter): Check[] {
  const out: Check[] = [];
  const q = f.q?.trim().toLowerCase();
  if (q) out.push((r) => r.name.toLowerCase().includes(q) || r.domain.includes(q));
  if (f.niche) out.push((r) => (f.niche === 'none' ? r.niche === null : r.niche === f.niche));
  if (f.country) {
    out.push((r) => (f.country === 'unknown' ? r.country === null : r.country === null ? 'country not known' : r.country === f.country));
  }
  if (f.tracked) out.push((r) => r.tracked);
  if (f.products) {
    out.push((r) => {
      if (!r.productsAvailable) return 'no product list';
      return f.products === 'lt50' ? r.productCount < 50 : f.products === '50to200' ? r.productCount >= 50 && r.productCount <= 200 : r.productCount > 200;
    });
  }
  if (f.price) {
    out.push((r) => {
      if (!r.productsAvailable || r.medianPrice === null) return 'no product list';
      if (r.medianUsd === null) return 'no price in dollars';
      const p = r.medianUsd;
      return f.price === 'lt20' ? p < 20 : f.price === '20to50' ? p >= 20 && p <= 50 : p > 50;
    });
  }
  if (f.launched) out.push((r) => (!r.productsAvailable ? 'no product list' : (f.launched === 30 ? r.new30d : r.new90d) > 0));
  if (f.bundles) out.push((r) => (r.offersRead ? r.bundles : 'offers not read yet'));
  if (f.subscriptions) out.push((r) => (r.offersRead ? r.subscriptions : 'offers not read yet'));
  if (f.app) out.push((r) => r.apps.includes(f.app!));
  if (f.rank) {
    out.push((r) =>
      f.rank === 'unranked' ? r.rank === null : r.rank !== null && (f.rank === 'ranked' || r.rank <= (f.rank === 'top100k' ? 100_000 : 500_000)),
    );
  }
  if (f.newStore) {
    out.push((r, now) => {
      const since = r.age?.registeredAt ?? r.age?.firstArchivedAt;
      return since ? now.getTime() - Date.parse(since) < YEAR_MS : 'age not known yet';
    });
  }
  return out;
}

/** My shops as CSV, in the order shown. */
export function libraryCsv(rows: LibraryRow[]): string {
  return toCsv([
    ['Store', 'Domain', 'Niche', 'Country', 'Products', 'New in 90 days', 'Median ≈ $', 'Traffic rank', 'Momentum', 'Signals', 'Hero product'],
    ...rows.map((r) => [
      r.name, r.domain, nicheName(r.niche) ?? '', r.country ?? '',
      r.productsAvailable ? r.productCount : null, r.productsAvailable ? r.new90d : null,
      r.medianUsd, r.rank, r.momentum, `${r.momentumBasedOn} of 5`, r.hero ?? '',
    ]),
  ]);
}

export function filterLibrary(
  rows: LibraryRow[],
  f: LibraryFilter,
  sort: LibrarySort,
  now: Date,
): { rows: LibraryRow[]; leftOut: { reason: string; count: number }[] } {
  const tests = checks(f);
  const leftOut = new Map<string, number>();
  const kept = rows.filter((r) => {
    let reason: string | null = null;
    for (const t of tests) {
      const ok = t(r, now);
      if (ok === false) return false; // a clear "no" wins over missing data
      if (typeof ok === 'string') reason ??= ok;
    }
    if (reason) {
      leftOut.set(reason, (leftOut.get(reason) ?? 0) + 1);
      return false;
    }
    return true;
  });
  const value = (r: LibraryRow): string | number | null => {
    // A store without a product list shows "—" for these, so it sorts with the other blanks.
    if (!r.productsAvailable && (sort.key === 'productCount' || sort.key === 'new30d')) return null;
    const v = r[sort.key];
    return typeof v === 'string' ? v.toLowerCase() : (v as number | null);
  };
  kept.sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) return va === vb ? a.name.localeCompare(b.name) : va === null ? 1 : -1; // nulls last both ways
    const cmp = va < vb ? -1 : va > vb ? 1 : 0;
    return (sort.desc ? -cmp : cmp) || a.name.localeCompare(b.name);
  });
  return { rows: kept, leftOut: [...leftOut].map(([reason, count]) => ({ reason, count })) };
}

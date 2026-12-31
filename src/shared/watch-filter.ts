// Watch filters (filters spec §3) and the summary numbers, which follow what is shown.
import type { WatchReport, WatchShop } from './watch.ts';

export const WATCH_TYPES = ['new', 'removed', 'drop', 'rise', 'apps', 'offers', 'policies', 'funnels'] as const;
export type WatchType = (typeof WATCH_TYPES)[number];

export const WATCH_TYPE_LABELS: Record<WatchType, string> = {
  new: 'New products',
  removed: 'Removed',
  drop: 'Price drops',
  rise: 'Price rises',
  apps: 'App changes',
  offers: 'Offer changes',
  policies: 'Policy changes',
  funnels: 'Funnel pages',
};

export type WatchSort = 'changes' | 'rank' | 'name';

export interface WatchFilter {
  types: WatchType[]; // empty = all
  onlyChanged: boolean;
  sort: WatchSort;
}

type Change = WatchShop['changes'][number];

function typeOf(c: Change): WatchType | null {
  if (c.kind === 'new') return 'new';
  if (c.kind === 'removed') return 'removed';
  if (c.kind === 'app_added' || c.kind === 'app_removed') return 'apps';
  if (c.kind === 'offer_change') return 'offers';
  if (c.kind === 'policy_change') return 'policies';
  if (c.kind === 'funnel_change') return 'funnels';
  if (c.kind === 'price' && c.oldPrice != null && c.newPrice != null) return c.newPrice < c.oldPrice ? 'drop' : c.newPrice > c.oldPrice ? 'rise' : null;
  return null;
}

export function summarize(shops: WatchShop[]): WatchReport['summary'] {
  const all = shops.flatMap((s) => s.changes.map(typeOf));
  const count = (t: WatchType) => all.filter((x) => x === t).length;
  return {
    shopsChanged: shops.filter((s) => s.changes.length > 0).length,
    newProducts: count('new'),
    removed: count('removed'),
    priceDrops: count('drop'),
    priceRises: count('rise'),
    appChanges: count('apps'),
    offerChanges: count('offers'),
    policyChanges: count('policies'),
    funnelChanges: count('funnels'),
  };
}

export function filterWatch(r: WatchReport, f: WatchFilter): WatchReport {
  const keep = (c: Change) => {
    if (f.types.length === 0) return true;
    const t = typeOf(c);
    return t !== null && f.types.includes(t);
  };
  let shops = r.shops.map((s) => ({ ...s, changes: s.changes.filter(keep) }));
  if (f.onlyChanged) shops = shops.filter((s) => s.changes.length > 0);
  const byName = (a: WatchShop, b: WatchShop) => a.name.localeCompare(b.name);
  if (f.sort === 'name') shops.sort(byName);
  else if (f.sort === 'rank') {
    shops.sort((a, b) => {
      if (!a.rank || !b.rank) return a.rank === b.rank ? byName(a, b) : a.rank ? -1 : 1;
      return b.rank.change - a.rank.change || byName(a, b);
    });
  } else shops.sort((a, b) => b.changes.length - a.changes.length || byName(a, b));
  return { ...r, shops, summary: summarize(shops) };
}

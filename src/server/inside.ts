// What's inside side by side (what's inside spec): the Gaps heroes of a niche, each with its newest teardown's label.
import type { ShopsRepo } from './shopspy/shops-repo.ts';
import { buildGaps } from './gaps.ts';
import { createTeardownRepo } from './teardown/teardown-repo.ts';
import { costPerServing, flagsOf, insideRows, type InsideHero, type InsideResult } from '../shared/inside.ts';
import { pageKey } from '../shared/teardown.ts';
import type { HeroRow } from '../shared/gaps.ts';

export function buildInside(
  shops: ShopsRepo,
  opts: { niche: number | null; eurRates: Record<string, number> | null; now?: Date },
): InsideResult {
  // The same heroes as the Gaps page, so both pages agree on who they are.
  const gaps = buildGaps(shops, { niche: opts.niche, inStock: false, eurRates: opts.eurRates, now: opts.now });
  const teardowns = createTeardownRepo(shops.db);
  let ratesMissing = false;

  const toHero = (h: HeroRow): InsideHero => {
    const handle = h.url.match(/\/products\/([^/?#]+)/)?.[1]?.toLowerCase() ?? null;
    const t = teardowns.latestFor(h.domain, handle, pageKey(h.url));
    const read = t?.result.inside ?? null;
    const cost = read ? costPerServing(read, h.currency, opts.eurRates) : null;
    if (cost && cost.usd === null) ratesMissing = true;
    return {
      domain: h.domain,
      shopName: h.shopName,
      mine: h.mine,
      title: h.title,
      url: h.url,
      currency: h.currency,
      teardownId: t?.id ?? null,
      readAt: t?.readAt ?? null,
      read,
      costPerServing: cost,
      flags: read ? flagsOf(read) : [],
    };
  };

  const heroes = [...(gaps.mine ? [gaps.mine] : []), ...gaps.heroes].map(toHero);
  return { niche: opts.niche, mineNiche: gaps.mineNiche, heroes, ...insideRows(heroes), ratesMissing };
}

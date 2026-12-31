// Reads and stores offers for a shop that has already been looked up.
import { httpFetcher, LookupError, readRobots, type Fetcher } from '../shopspy/lookup.ts';
import type { ShopsRepo } from '../shopspy/shops-repo.ts';
import { readOffers } from './read-offers.ts';
import { saveOffers } from './offers-repo.ts';

export async function checkOffers(
  domain: string,
  deps: { shops: ShopsRepo; fetcher?: Fetcher; pauseMs?: number; now?: () => Date },
): Promise<void> {
  const report = deps.shops.getReport(domain);
  if (!report) return;
  const now = deps.now ?? (() => new Date());
  if (!report.productsAvailable) {
    saveOffers(deps.shops, domain, { offers: [], unavailableReason: 'This store hides its product list, so offers are not available.' }, now());
    return;
  }
  const fetcher = deps.fetcher ?? httpFetcher;
  const origin = new URL(report.url).origin;
  const robots = await readRobots(fetcher, origin);
  // Keep the last offers instead of storing an empty read.
  if (robots.unreachable) throw new LookupError("The store's robots.txt could not be read right now, so offers were not read. Try again later.");
  const result = await readOffers(origin, report.products, {
    fetcher,
    allowed: robots.allowed,
    pauseMs: deps.pauseMs,
    first: report.scorecard.hero?.id,
  });
  saveOffers(deps.shops, domain, result, now());
}

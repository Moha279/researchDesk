// One store check, used by search refreshes, the daily tracker and "Check all now".
import { lookupShop } from './lookup.ts';
import type { FetchedShop, ShopsRepo } from './shops-repo.ts';
import type { ShopProduct, ShopReport } from '../../shared/shop.ts';
import { offersReadAt } from '../offers/offers-repo.ts';
import { policiesReadAt } from '../policies/policies-repo.ts';
import { funnelsReadAt } from '../funnels/funnels-repo.ts';

export interface CheckDeps {
  shops: ShopsRepo;
  lookup?: (domain: string) => Promise<FetchedShop>;
  now?: () => Date;
  /** Re-reads offers of tracked shops whose last read is older than offersEveryMs. */
  offers?: (domain: string) => Promise<void>;
  /** Re-reads offer & policies pages of tracked shops on the same weekly rhythm as offers. */
  policies?: (domain: string) => Promise<void>;
  /** Re-reads sitemap funnel pages of tracked shops on the same weekly rhythm as offers. */
  funnels?: (domain: string) => Promise<void>;
  offersEveryMs?: number;
  /** Reads review-platform counts after each check (the reader itself limits this to once a day). */
  reviews?: (domain: string, products: ShopProduct[]) => Promise<void>;
  /**
   * Wait for the review and offer reads before returning. The daily tracker waits, so it reads one
   * store at a time; searches don't, so the user gets the report in seconds.
   */
  waitForExtras?: boolean;
}

interface RunningCheck {
  report: Promise<ShopReport>;
  /** Settles when the review and offer reads are done (right away when there are none). */
  extras: Promise<void>;
}

// Checks still running, per database, so a search and the daily tracker never read the same
// store twice at once. Keyed by repo so separate test databases never share entries.
const running = new WeakMap<ShopsRepo, Map<string, RunningCheck>>();

/** Reads the store, stores what changed, and remembers a failure on the shop so Watch can show it. */
export async function checkShop(domain: string, deps: CheckDeps): Promise<ShopReport> {
  let perRepo = running.get(deps.shops);
  if (!perRepo) running.set(deps.shops, (perRepo = new Map()));
  let current = perRepo.get(domain);
  if (!current) {
    const started = startCheck(domain, deps);
    const forget = () => {
      if (perRepo.get(domain) === started) perRepo.delete(domain);
    };
    started.extras.then(forget, forget);
    perRepo.set(domain, started);
    current = started;
  }
  const report = await current.report;
  if (!deps.waitForExtras) return report;
  await current.extras;
  return deps.shops.getReport(domain)!;
}

function startCheck(domain: string, deps: CheckDeps): RunningCheck {
  const lookup = deps.lookup ?? ((d: string) => lookupShop(d));
  const now = deps.now ?? (() => new Date());
  const saved = (async () => {
    try {
      const fetched = await lookup(domain);
      return { fetched, report: deps.shops.saveCheck(fetched, now()) };
    } catch (error) {
      deps.shops.setLastError(domain, error instanceof Error ? error.message : String(error));
      throw error;
    }
  })();
  const extras = saved.then(
    (s) => readExtras(domain, s.fetched, s.report.tracked, deps, now),
    () => undefined,
  );
  return { report: saved.then((s) => s.report), extras };
}

/**
 * Review-platform counts for every shop (the hero and the store total; the whole review set when
 * tracked), and weekly offers for tracked shops. Failures are logged, never thrown.
 */
async function readExtras(domain: string, fetched: FetchedShop, tracked: boolean, deps: CheckDeps, now: () => Date): Promise<void> {
  const warn = (what: string) => (e: unknown) =>
    console.warn(`${what} for ${domain}: ${e instanceof Error ? e.message : e}`);
  // Stores that hide their product list still get a platform answer (store totals or "none found").
  if (deps.reviews) await deps.reviews(domain, fetched.products ?? []).catch(warn('Reviews'));
  if (tracked && deps.offers && deps.offersEveryMs !== undefined) {
    const last = offersReadAt(deps.shops.db, domain);
    if (!last || now().getTime() - last.getTime() >= deps.offersEveryMs) await deps.offers(domain).catch(warn('Offers'));
  }
  if (tracked && deps.policies && deps.offersEveryMs !== undefined) {
    const last = policiesReadAt(deps.shops.db, domain);
    if (!last || now().getTime() - last.getTime() >= deps.offersEveryMs) await deps.policies(domain).catch(warn('Policies'));
  }
  if (tracked && deps.funnels && deps.offersEveryMs !== undefined) {
    const last = funnelsReadAt(deps.shops.db, domain);
    if (!last || now().getTime() - last.getTime() >= deps.offersEveryMs) await deps.funnels(domain).catch(warn('Funnels'));
  }
}

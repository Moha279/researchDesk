import type { Hono } from 'hono';
import { ValidationError } from '../repo.ts';
import { transaction } from '../db.ts';
import { jsonBody } from '../http-helpers.ts';
import { adLibraryLinks, domainFromQuery } from './parse.ts';
import { lookupShop as liveLookup, type LookupOptions, type Fetcher } from './lookup.ts';
import type { FetchedShop, ShopsRepo } from './shops-repo.ts';
import type { HistoryResult, LookupResult, ShopProduct, ShopReport } from '../../shared/shop.ts';
import { getHistory } from '../wayback.ts';
import { parseNicheParam } from '../../shared/niches.ts';
import { checkShop } from './check.ts';
import { buildWatchReport } from '../watch.ts';
import { buildTrends } from '../trends.ts';
import { checkDemand, listDemandChecks } from '../demand.ts';
import { offersReadAt } from '../offers/offers-repo.ts';
import { toLibraryRow } from '../../shared/library.ts';
import { getPolicySummary } from '../policies/policies-repo.ts';
import { comparePolicies, type PolicyFacts } from '../../shared/policies.ts';
import { buildPriceMap } from '../price-map.ts';
import { buildGaps } from '../gaps.ts';
import { buildInside } from '../inside.ts';

export interface ShopRouteDeps {
  shops: ShopsRepo;
  lookup?: (domain: string, options?: LookupOptions) => Promise<FetchedShop>;
  /** Reads and stores a shop's offers. Passed in by main.ts so tests never touch the network. */
  offers?: (domain: string) => Promise<void>;
  /** Reads the shop's offer & policies pages. Passed in by main.ts so tests never touch the network. */
  policies?: (domain: string) => Promise<void>;
  /** Reads the shop's sitemap funnel pages. Passed in by main.ts so tests never touch the network. */
  funnels?: (domain: string) => Promise<void>;
  reviews?: (domain: string, products: ShopProduct[]) => Promise<void>;
  /** Exchange rates per 1 EUR for Compare; null when unavailable. */
  rates?: () => Promise<Record<string, number> | null>;
  /** Loads homepage history from the Wayback Machine. */
  history?: (domain: string) => Promise<HistoryResult>;
  /** Called when a shop's report is shown (main.ts reads its store age). */
  onShopViewed?: (domain: string) => void;
  /** Network access for demand & FDA checks; tests pass a fake. */
  demandFetcher?: Fetcher;
}

const OFFERS_FRESH_FOR_MS = 24 * 60 * 60 * 1000;
export const OFFERS_WEEKLY_MS = 7 * 24 * 60 * 60 * 1000;

/** A stored check younger than this is shown as-is unless the user asks to refresh. */
export const FRESH_FOR_MS = 6 * 60 * 60 * 1000;

export function registerShopRoutes(
  app: Hono,
  { shops, lookup = liveLookup, offers, policies, funnels, reviews, rates, history, onShopViewed, demandFetcher }: ShopRouteDeps,
) {
  // Two clicks on the same shop (or a click during the daily check) share one network check; checkShop handles that.
  const check = (domain: string, refresh: boolean): Promise<ShopReport> => {
    const last = shops.lastCheckedAt(domain);
    if (!refresh && last && Date.now() - last.getTime() < FRESH_FOR_MS) {
      return Promise.resolve(shops.getReport(domain)!);
    }
    return checkShop(domain, { shops, lookup, offers, policies, funnels, offersEveryMs: OFFERS_WEEKLY_MS, reviews });
  };

  app.post('/api/lookup', async (c) => {
    const body = await jsonBody(c);
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) throw new ValidationError('Type a website, brand or product name.');
    if (query.length > 200) throw new ValidationError('That search is too long.');

    const domain = domainFromQuery(query);
    if (!domain) {
      const result: LookupResult = {
        kind: 'name',
        query,
        links: adLibraryLinks(query, null),
        matches: shops.searchShops(query),
      };
      return c.json(result);
    }
    const report = await check(domain, body.refresh === true);
    onShopViewed?.(domain);
    const result: LookupResult = { kind: 'shop', report, links: linksFor(report) };
    return c.json(result);
  });

  app.get('/api/shops', (c) => c.json(shops.listShops()));

  // Price map: per-unit prices of matching products across looked-up stores (price map spec).
  app.get('/api/prices', async (c) => {
    const keyword = (c.req.query('q') ?? '').slice(0, 200);
    const parsed = parseNicheParam(c.req.query('niche'));
    const domains = (c.req.query('domains') ?? '').split(',').map((d) => d.trim()).filter(Boolean).slice(0, 200);
    const inStock = c.req.query('inStock') === '1';
    const needsRates = !!shops.db.prepare("SELECT 1 FROM shops WHERE currency IS NOT NULL AND currency != 'USD' LIMIT 1").get();
    const eurRates = needsRates && rates ? await rates() : null;
    return c.json(buildPriceMap(shops.db, { keyword, niche: typeof parsed === 'number' ? parsed : null, domains, inStock, eurRates }));
  });

  // Gap finder: the hero map of a niche (gap finder spec). Rates from the same 12-hour cache.
  app.get('/api/gaps', async (c) => {
    const parsed = parseNicheParam(c.req.query('niche'));
    const needsRates = !!shops.db.prepare("SELECT 1 FROM shops WHERE currency IS NOT NULL AND currency != 'USD' LIMIT 1").get();
    const eurRates = needsRates && rates ? await rates() : null;
    return c.json(buildGaps(shops, { niche: typeof parsed === 'number' ? parsed : null, inStock: c.req.query('inStock') === '1', eurRates }));
  });

  // What's inside: the heroes of a niche side by side, from their teardowns (what's inside spec).
  app.get('/api/inside', async (c) => {
    const parsed = parseNicheParam(c.req.query('niche'));
    const needsRates = !!shops.db.prepare("SELECT 1 FROM shops WHERE currency IS NOT NULL AND currency != 'USD' LIMIT 1").get();
    const eurRates = needsRates && rates ? await rates() : null;
    return c.json(buildInside(shops, { niche: typeof parsed === 'number' ? parsed : null, eurRates }));
  });

  // My shops: every looked-up store as one row. Rates come from the 12-hour cache Compare uses.
  app.get('/api/library', async (c) => {
    const reports = shops
      .listShops()
      .map((s) => shops.getReport(s.domain))
      .filter((r): r is ShopReport => r !== null);
    // Rates are only needed when a store doesn't price in USD (an offline read can take up to 20 seconds).
    const needsRates = reports.some((r) => r.currency && r.currency !== 'USD');
    const eurRates = needsRates && rates ? await rates() : null;
    const rows = reports.map((r) => toLibraryRow(r, eurRates));
    return c.json({ rows, ratesAvailable: !needsRates || eurRates !== null });
  });

  app.get('/api/shops/:domain', (c) => {
    const report = shops.getReport(c.req.param('domain'));
    if (!report) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    onShopViewed?.(report.domain);
    const result: LookupResult = { kind: 'shop', report, links: linksFor(report) };
    return c.json(result);
  });

  app.patch('/api/shops/:domain', async (c) => {
    const domain = c.req.param('domain');
    const body = await jsonBody(c);
    // Check every field before changing any, so a bad one never leaves a half-done update.
    if (body.mine !== undefined && typeof body.mine !== 'boolean') throw new ValidationError('mine must be true or false.');
    if (body.hero !== undefined && body.hero !== null && typeof body.hero !== 'string') throw new ValidationError('hero must be a product id or null.');
    if (body.tracked !== undefined && typeof body.tracked !== 'boolean') throw new ValidationError('tracked must be true or false.');
    if (body.niche !== undefined && body.niche !== null && !(typeof body.niche === 'number' && Number.isInteger(body.niche))) {
      throw new ValidationError('Unknown niche.');
    }
    let shouldCheck = false;
    transaction(shops.db, () => {
      if (body.niche !== undefined) shops.setNiche(domain, body.niche as number | null);
      if (body.hero !== undefined) shops.setHero(domain, body.hero as string | null);
      if (body.mine !== undefined) shops.setMine(domain, body.mine as boolean);
      if (body.tracked !== undefined) {
        const wasTracked = shops.getReport(domain)?.tracked;
        shops.setTracked(domain, body.tracked as boolean);
        shouldCheck = Boolean(body.tracked && !wasTracked && (reviews || offers));
      }
    });
    // Start the first review count and offer read after committing instead of waiting for tomorrow's check.
    if (shouldCheck) void check(domain, true).catch(() => {});
    return c.json(shops.getReport(domain));
  });

  // Offers are read at most once a day per shop; a fresh read is reused.
  const offersInFlight = new Map<string, Promise<void>>();
  app.post('/api/shops/:domain/offers', async (c) => {
    const domain = c.req.param('domain');
    if (!shops.getReport(domain)) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    if (!offers) return c.json({ error: 'Reading offers is not available.' }, 501);
    const last = offersReadAt(shops.db, domain);
    if (!last || Date.now() - last.getTime() >= OFFERS_FRESH_FOR_MS) {
      let running = offersInFlight.get(domain);
      if (!running) {
        running = offers(domain).finally(() => offersInFlight.delete(domain));
        offersInFlight.set(domain, running);
      }
      await running;
    }
    const report = shops.getReport(domain);
    if (!report) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    const result: LookupResult = { kind: 'shop', report, links: linksFor(report) };
    return c.json(result);
  });

  // Offer & policies: read on click; two clicks on the same shop share one read.
  const policiesInFlight = new Map<string, Promise<void>>();
  app.post('/api/shops/:domain/policies', async (c) => {
    const domain = c.req.param('domain');
    if (!shops.getReport(domain)) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    if (!policies) return c.json({ error: 'Reading policies is not available.' }, 501);
    let running = policiesInFlight.get(domain);
    if (!running) {
      running = policies(domain).finally(() => policiesInFlight.delete(domain));
      policiesInFlight.set(domain, running);
    }
    await running;
    const report = shops.getReport(domain);
    if (!report) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    const result: LookupResult = { kind: 'shop', report, links: linksFor(report) };
    return c.json(result);
  });

  // You vs this shop vs the middle value of My store's niche (shops with a policy read).
  app.get('/api/shops/:domain/policy-peers', async (c) => {
    const domain = c.req.param('domain');
    const mine = shops.db.prepare('SELECT domain, niche_id FROM shops WHERE is_mine = 1 LIMIT 1').get() as
      | { domain: string; niche_id: number | null }
      | undefined;
    const myRead = mine ? getPolicySummary(shops.db, mine.domain) : null;
    if (!mine || !myRead || mine.niche_id === null) return c.json({ myStore: mine?.domain ?? null, lines: [] });
    const peers = (
      shops.db.prepare('SELECT domain FROM shops WHERE niche_id = $n AND domain != $mine').all({ n: mine.niche_id, mine: mine.domain }) as { domain: string }[]
    )
      .map((r) => getPolicySummary(shops.db, r.domain)?.facts)
      .filter((f): f is PolicyFacts => !!f);
    const thisShop = domain === mine.domain ? null : (getPolicySummary(shops.db, domain)?.facts ?? null);
    // Exchange rates only when an amount isn't in dollars.
    const needsRates = [myRead.facts, ...peers].some((f) => f.freeShipping.some((v) => v.value.kind === 'over' && v.value.currency !== 'USD'));
    const eurRates = needsRates && rates ? await rates() : null;
    return c.json({ myStore: mine.domain, lines: comparePolicies(myRead.facts, thisShop, peers, eurRates) });
  });

  // Funnel & landing pages: read on click; two clicks on the same shop share one read.
  const funnelsInFlight = new Map<string, Promise<void>>();
  app.post('/api/shops/:domain/funnels', async (c) => {
    const domain = c.req.param('domain');
    if (!shops.getReport(domain)) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    if (!funnels) return c.json({ error: 'Reading funnels is not available.' }, 501);
    let running = funnelsInFlight.get(domain);
    if (!running) {
      running = funnels(domain).finally(() => funnelsInFlight.delete(domain));
      funnelsInFlight.set(domain, running);
    }
    await running;
    const report = shops.getReport(domain);
    if (!report) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    const result: LookupResult = { kind: 'shop', report, links: linksFor(report) };
    return c.json(result);
  });

  app.get('/api/shops/:domain/history', (c) => {
    const domain = c.req.param('domain');
    if (!shops.getReport(domain)) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    const result: HistoryResult = { snapshots: getHistory(shops.db, domain), stoppedEarly: false, message: null };
    return c.json(result);
  });

  const historyInFlight = new Map<string, Promise<HistoryResult>>();
  app.post('/api/shops/:domain/history', async (c) => {
    const domain = c.req.param('domain');
    if (!shops.getReport(domain)) return c.json({ error: 'Shop not found. Search for it first.' }, 404);
    if (!history) return c.json({ error: 'Loading history is not available.' }, 501);
    let running = historyInFlight.get(domain);
    if (!running) {
      running = history(domain).finally(() => historyInFlight.delete(domain));
      historyInFlight.set(domain, running);
    }
    return c.json(await running);
  });

  app.get('/api/compare', async (c) => {
    const domains = [...new Set((c.req.query('domains') ?? '').split(',').map((d) => d.trim()).filter(Boolean))];
    if (domains.length < 2 || domains.length > 4) throw new ValidationError('Pick 2 to 4 shops to compare.');
    const found = domains.map((d) => shops.getReport(d)).filter((r): r is ShopReport => r !== null);
    const currencies = new Set(found.map((r) => r.currency).filter(Boolean));
    const mixedCurrencies = currencies.size > 1;
    const eurRates = mixedCurrencies && rates ? await rates() : null;
    return c.json({
      shops: found,
      missing: domains.filter((d) => !found.some((r) => r.domain === d)),
      mixedCurrencies,
      eurRates,
    });
  });

  app.get('/api/trends', (c) => {
    const days = c.req.query('days') === '90' ? 90 : 30;
    const nicheParam = c.req.query('niche');
    const parsed = parseNicheParam(nicheParam);
    const niche = typeof parsed === 'number' ? parsed : null;
    const countryParam = c.req.query('country') ?? '';
    const country = /^[A-Z]{2}$/.test(countryParam) ? countryParam : null;
    const min = Number(c.req.query('min'));
    const minShops = min === 3 || min === 5 ? min : 2;
    const hide = (c.req.query('hide') ?? '').split(',').map((w) => w.trim()).filter(Boolean).slice(0, 30);
    return c.json(buildTrends(shops.db, { days, niche, now: new Date(), country, minShops, hide }));
  });

  // Countries of looked-up shops, for the Trends country filter.
  app.get('/api/trends/countries', (c) => {
    const rows = shops.db.prepare('SELECT DISTINCT country FROM shops WHERE country IS NOT NULL ORDER BY country').all() as { country: string }[];
    return c.json(rows.map((r) => r.country));
  });

  app.get('/api/demand', (c) => c.json(listDemandChecks(shops.db)));

  app.post('/api/demand', async (c) => {
    const body = await jsonBody(c);
    const query = typeof body.query === 'string' ? body.query : '';
    return c.json(await checkDemand(shops.db, query, { refresh: body.refresh === true, fetcher: demandFetcher }));
  });

  app.get('/api/watch', (c) => {
    const days = c.req.query('days') === '30' ? 30 : 7;
    const nicheParam = c.req.query('niche');
    const parsed = parseNicheParam(nicheParam);
    const niche = typeof parsed === 'number' ? parsed : null;
    return c.json(buildWatchReport(shops.db, { days, niche, now: new Date() }));
  });

  // Checks tracked shops one after another; one failure does not stop the rest.
  app.post('/api/watch/check-all', async (c) => {
    let checked = 0;
    const failed: string[] = [];
    for (const s of shops.listShops().filter((x) => x.tracked)) {
      try {
        await check(s.domain, true);
        checked++;
      } catch {
        failed.push(s.domain);
      }
    }
    return c.json({ checked, failed });
  });

  app.delete('/api/shops/:domain', (c) => {
    shops.deleteShop(c.req.param('domain'));
    return c.body(null, 204);
  });

  return { check };
}

/** Ad library searches work best with the brand name; Google's center searches by domain. */
function linksFor(report: ShopReport) {
  const name = report.name && report.name !== report.domain ? report.name : report.domain;
  return adLibraryLinks(name, report.domain);
}

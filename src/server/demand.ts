// Reads free public demand & safety signals: Wikimedia Pageviews (EN + DE) and openFDA CAERS.
// Results are cached in SQLite for 24 hours; all network access goes through `Fetcher`.
import type { DatabaseSync } from 'node:sqlite';
import { ValidationError } from './repo.ts';
import { httpFetcher, type Fetcher } from './shopspy/lookup.ts';
import {
  buildWikiSeries,
  parseFdaEvents,
  parseOpenSearch,
  parseResolvedTitle,
  parseWikiPageviews,
  toWikiTitle,
  trendLinksFor,
  type DemandResult,
  type DemandSummary,
  type FdaSummary,
  type WikiSeries,
} from '../shared/demand.ts';

const FRESH_FOR_MS = 24 * 60 * 60 * 1000;
const MAX_TERM = 100;

function wikiRange(now: Date): { start: string; end: string } {
  const fmt = (d: Date) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}00`;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  // Views are counted up to this day, so it must be the last day of the last full month.
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  return { start: fmt(start), end: fmt(end) };
}

async function fetchJson(fetcher: Fetcher, url: string): Promise<{ status: number; body: string } | null> {
  try {
    const res = await fetcher(url);
    return { status: res.status, body: res.body };
  } catch {
    return null;
  }
}

async function readWiki(
  lang: 'en' | 'de',
  term: string,
  range: { start: string; end: string },
  fetcher: Fetcher,
): Promise<WikiSeries> {
  const pageviewsUrl = (title: string) =>
    `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${lang}.wikipedia/all-access/user/${encodeURIComponent(title)}/monthly/${range.start}/${range.end}`;

  const directTitle = toWikiTitle(term);
  if (!directTitle) return buildWikiSeries(lang, null, []);

  const unread: WikiSeries = {
    ...buildWikiSeries(lang, null, []),
    sentence: 'Wikipedia could not be read right now. Try again in a few minutes.',
    unread: true,
  };
  const failed = (res: { status: number } | null) => res?.status !== 200 && res?.status !== 404;

  // A redirect page has its own small view count, so the real article is found first.
  const api = `https://${lang}.wikipedia.org/w/api.php`;
  const page = await fetchJson(fetcher, `${api}?action=query&titles=${encodeURIComponent(directTitle)}&redirects=1&format=json`);
  if (failed(page)) return unread;
  let title = page?.status === 200 ? parseResolvedTitle(page.body) : null;
  if (!title) {
    const search = await fetchJson(
      fetcher,
      `${api}?action=opensearch&search=${encodeURIComponent(term.trim())}&limit=1&namespace=0&redirects=resolve&format=json`,
    );
    if (failed(search)) return unread;
    title = search?.status === 200 ? parseOpenSearch(search.body) : null;
  }
  if (title) {
    const views = await fetchJson(fetcher, pageviewsUrl(title));
    if (failed(views)) return unread;
    const parsed = views?.status === 200 ? parseWikiPageviews(views.body) : null;
    if (parsed) return buildWikiSeries(lang, parsed.article, parsed.points);
  }

  return buildWikiSeries(lang, null, []);
}

async function readFda(term: string, fetcher: Fetcher): Promise<FdaSummary> {
  const clean = term.trim().replace(/"/g, '');
  if (!clean) return { status: 'ok', totalReports: 0, topReactions: [] };
  const expr = `products.name_brand:"${clean}"`;
  const base = `https://api.fda.gov/food/event.json?search=${encodeURIComponent(expr)}`;
  const searchRes = await fetchJson(fetcher, `${base}&limit=1`);
  let countRes: { status: number; body: string } | null = null;
  if (searchRes?.status === 200) {
    try {
      const total = Number((JSON.parse(searchRes.body) as { meta?: { results?: { total?: unknown } } })?.meta?.results?.total ?? 0);
      if (total > 0) countRes = await fetchJson(fetcher, `${base}&count=reactions.exact&limit=5`);
    } catch {
      // parseFdaEvents will handle invalid JSON cleanly
    }
  }
  return parseFdaEvents(searchRes, countRes);
}

/** Recent cached demand checks, newest first. */
export function listDemandChecks(db: DatabaseSync): DemandSummary[] {
  const rows = db.prepare('SELECT data FROM demand_checks ORDER BY checked_at DESC LIMIT 20').all() as { data: string }[];
  return rows.map((r) => {
    const d = JSON.parse(r.data) as DemandResult;
    return {
      term: d.term,
      checkedAt: d.checkedAt,
      enChangePercent: d.en.changePercent,
      deChangePercent: d.de.changePercent,
      fdaReports: d.fda.totalReports,
    };
  });
}

const running = new WeakMap<DatabaseSync, Map<string, Promise<DemandResult>>>();

/** Checks public Wikipedia demand (EN + DE) and openFDA CAERS safety reports for a topic or ingredient. */
export async function checkDemand(
  db: DatabaseSync,
  rawQuery: string,
  opts: { refresh?: boolean; fetcher?: Fetcher; now?: () => Date } = {},
): Promise<DemandResult> {
  const term = rawQuery.trim().replace(/\s+/g, ' ');
  if (!term) throw new ValidationError('Type an ingredient or topic to check.');
  if (term.length > MAX_TERM) throw new ValidationError('That search is too long (max 100 characters).');

  const key = term.toLowerCase();
  const now = opts.now ?? (() => new Date());
  if (!opts.refresh) {
    const cached = db.prepare('SELECT checked_at, data FROM demand_checks WHERE term = $key').get({ key }) as
      | { checked_at: string; data: string }
      | undefined;
    if (cached && now().getTime() - Date.parse(cached.checked_at) < FRESH_FOR_MS) {
      return JSON.parse(cached.data) as DemandResult;
    }
  }

  let perDb = running.get(db);
  if (!perDb) running.set(db, (perDb = new Map()));
  let inFlight = perDb.get(key);
  if (!inFlight) {
    const fetcher = opts.fetcher ?? httpFetcher;
    inFlight = (async () => {
      const stamp = now();
      const range = wikiRange(stamp);
      const [en, de, fda] = await Promise.all([
        readWiki('en', term, range, fetcher),
        readWiki('de', term, range, fetcher),
        readFda(term, fetcher),
      ]);
      const result: DemandResult = {
        term,
        checkedAt: stamp.toISOString(),
        en,
        de,
        fda,
        links: trendLinksFor(term),
      };
      if (en.unread || de.unread) return result;
      db.prepare(
        `INSERT INTO demand_checks (term, checked_at, data) VALUES ($key, $at, $data)
         ON CONFLICT(term) DO UPDATE SET checked_at = excluded.checked_at, data = excluded.data`,
      ).run({ key, at: result.checkedAt, data: JSON.stringify(result) });
      return result;
    })().finally(() => {
      if (perDb!.get(key) === inFlight) perDb!.delete(key);
    });
    perDb.set(key, inFlight);
  }
  return inFlight;
}

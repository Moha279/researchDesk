// Funnel & landing page reads: one per shop, with newly added funnel pages recorded for Watch.
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../db.ts';
import { httpFetcher, type Fetcher } from '../shopspy/lookup.ts';
import type { ShopsRepo } from '../shopspy/shops-repo.ts';
import { describeFunnelChanges, FUNNEL_KIND_LABEL, type FunnelPage, type FunnelSummary } from '../../shared/funnels.ts';
import { readFunnels, type FunnelRead } from './read-funnels.ts';

type Row = Record<string, unknown>;
const KEPT_LAST = 'The store could not be read this week; showing the last read.';
const FIRST_FAIL = 'The store could not be read right now. Try again later.';

export function getFunnelSummary(db: DatabaseSync, domain: string): FunnelSummary | null {
  const row = db.prepare('SELECT * FROM funnel_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  if (!row) return null;
  return {
    readAt: String(row.read_at),
    sitemapFound: Number(row.sitemap_found) === 1,
    pages: JSON.parse(String(row.pages)) as FunnelPage[],
    standardCount: Number(row.standard_count),
    standardExamples: JSON.parse(String(row.standard_examples)) as string[],
    lastError: (row.last_error as string | null) ?? null,
    lastTryAt: String(row.last_try_at),
  };
}

/** When the funnel pages shown were read (a failed weekly or first read returns null so it retries). */
export function funnelsReadAt(db: DatabaseSync, domain: string): Date | null {
  const row = db.prepare('SELECT read_at FROM funnel_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  return row && row.read_at ? new Date(String(row.read_at)) : null;
}

/**
 * Stores a funnel sitemap read. An unreachable read keeps the last pages and notes the failed try.
 * A successful read records each newly added funnel page as a Watch item.
 */
export function saveFunnels(shops: ShopsRepo, domain: string, read: FunnelRead, now: Date): void {
  const db = shops.db;
  const stamp = now.toISOString();
  const before = getFunnelSummary(db, domain);
  const hadGoodBefore = before !== null && before.readAt !== '';
  transaction(db, () => {
    if (read.unreachable) {
      if (hadGoodBefore) {
        db.prepare('UPDATE funnel_reads SET last_try_at = $stamp, last_error = $error WHERE domain = $domain').run({
          domain,
          stamp,
          error: KEPT_LAST,
        });
        return;
      }
      db.prepare(
        `INSERT INTO funnel_reads (domain, read_at, sitemap_found, pages, standard_count, standard_examples, last_try_at, last_error)
         VALUES ($domain, '', 0, '[]', 0, '[]', $stamp, $error)
         ON CONFLICT(domain) DO UPDATE SET last_try_at = excluded.last_try_at, last_error = excluded.last_error`,
      ).run({ domain, stamp, error: FIRST_FAIL });
      return;
    }

    if (hadGoodBefore) {
      const added = describeFunnelChanges(before.pages, read.pages);
      shops.recordChanges(
        domain,
        added.map((page) => ({
          kind: 'funnel_change' as const,
          productId: page.slug,
          title: page.title,
          url: page.url,
          detail: `${FUNNEL_KIND_LABEL[page.kind]}: ${page.title}`,
        })),
        stamp,
      );
    }

    db.prepare(
      `INSERT INTO funnel_reads (domain, read_at, sitemap_found, pages, standard_count, standard_examples, last_try_at, last_error)
       VALUES ($domain, $stamp, $found, $pages, $stdCount, $stdExamples, $stamp, NULL)
       ON CONFLICT(domain) DO UPDATE SET
         read_at = excluded.read_at,
         sitemap_found = excluded.sitemap_found,
         pages = excluded.pages,
         standard_count = excluded.standard_count,
         standard_examples = excluded.standard_examples,
         last_try_at = excluded.last_try_at,
         last_error = NULL`,
    ).run({
      domain,
      stamp,
      found: read.sitemapFound ? 1 : 0,
      pages: JSON.stringify(read.pages),
      stdCount: read.standardCount,
      stdExamples: JSON.stringify(read.standardExamples),
    });
  });
}

const running = new WeakMap<DatabaseSync, Map<string, Promise<void>>>();

/** Reads and stores a shop's sitemap funnels (the button, and the weekly re-read for tracked shops). */
export async function checkFunnels(
  domain: string,
  deps: { shops: ShopsRepo; fetcher?: Fetcher; pauseMs?: number; now?: () => Date },
): Promise<void> {
  let perDb = running.get(deps.shops.db);
  if (!perDb) running.set(deps.shops.db, (perDb = new Map()));
  let inFlight = perDb.get(domain);
  if (!inFlight) {
    inFlight = (async () => {
      const report = deps.shops.getReport(domain);
      if (!report) return;
      const read = await readFunnels(new URL(report.url).origin, {
        fetcher: deps.fetcher ?? httpFetcher,
        pauseMs: deps.pauseMs,
      });
      saveFunnels(deps.shops, domain, read, (deps.now ?? (() => new Date()))());
    })().finally(() => {
      if (perDb!.get(domain) === inFlight) perDb!.delete(domain);
    });
    perDb.set(domain, inFlight);
  }
  return inFlight;
}

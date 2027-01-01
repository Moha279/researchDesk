// Offer & policies reads: one per shop, with policy changes recorded for Watch (offer & policies spec).
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../db.ts';
import { httpFetcher, type Fetcher } from '../shopspy/lookup.ts';
import type { ShopsRepo } from '../shopspy/shops-repo.ts';
import { carryForward, describePolicyChanges, withoutPages, type PolicyFacts, type PolicySummary } from '../../shared/policies.ts';
import { readPolicies, type PolicyRead } from './read-policies.ts';

type Row = Record<string, unknown>;
const KEPT_LAST = 'The store could not be read this week; showing the last read.';
const KEPT_SOME = "Some pages couldn't be read this time; their facts are from the last read.";

export function getPolicySummary(db: DatabaseSync, domain: string): PolicySummary | null {
  const row = db.prepare('SELECT * FROM policy_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  if (!row) return null;
  return {
    readAt: String(row.read_at),
    facts: JSON.parse(String(row.facts)) as PolicyFacts,
    pages: JSON.parse(String(row.pages)),
    lastError: (row.last_error as string | null) ?? null,
    lastTryAt: String(row.last_try_at),
  };
}

/** When the facts shown were read (a failed weekly or first read returns null so it retries). */
export function policiesReadAt(db: DatabaseSync, domain: string): Date | null {
  const row = db.prepare('SELECT read_at FROM policy_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  return row && row.read_at ? new Date(String(row.read_at)) : null;
}

/**
 * Stores a read. An unreachable read keeps the last facts and only notes the failed try. A good
 * read replaces them and records each fact that changed as a Watch item.
 */
export function savePolicies(shops: ShopsRepo, domain: string, read: PolicyRead, now: Date): void {
  const db = shops.db;
  const stamp = now.toISOString();
  const before = getPolicySummary(db, domain);
  const hadGoodBefore = before !== null && before.readAt !== '';
  transaction(db, () => {
    if (read.unreachable) {
      if (hadGoodBefore) {
        db.prepare('UPDATE policy_reads SET last_try_at = $stamp, last_error = $error WHERE domain = $domain').run({ domain, stamp, error: KEPT_LAST });
        return;
      }
      // Never read successfully before: leave read_at empty so retries run and MCP says "not read".
      db.prepare(
        `INSERT INTO policy_reads (domain, read_at, facts, pages, last_try_at, last_error) VALUES ($domain, '', $facts, $pages, $stamp, $error)
         ON CONFLICT(domain) DO UPDATE SET last_try_at = excluded.last_try_at, last_error = excluded.last_error`,
      ).run({ domain, stamp, facts: JSON.stringify(read.facts), pages: JSON.stringify(read.pages), error: 'The store could not be read right now. Try again later.' });
      return;
    }
    let facts = read.facts;
    let error: string | null = null;
    if (hadGoodBefore) {
      // Pages that failed this time: their old facts are neither compared nor dropped.
      const failed = new Set(read.pages.filter((p) => !p.ok).map((p) => p.url));
      const url = new URL('/', shops.getReport(domain)?.url ?? `https://${domain}/`).href;
      shops.recordChanges(
        domain,
        describePolicyChanges(withoutPages(before.facts, failed), read.facts).map((detail) => ({
          kind: 'policy_change' as const,
          productId: 'policies',
          title: 'Offer & policies',
          url,
          detail,
        })),
        stamp,
      );
      const kept = carryForward(read.facts, before.facts, failed);
      facts = kept.facts;
      if (kept.carried) error = KEPT_SOME;
    }
    db.prepare(
      `INSERT INTO policy_reads (domain, read_at, facts, pages, last_try_at, last_error) VALUES ($domain, $stamp, $facts, $pages, $stamp, $error)
       ON CONFLICT(domain) DO UPDATE SET read_at = excluded.read_at, facts = excluded.facts, pages = excluded.pages,
         last_try_at = excluded.last_try_at, last_error = excluded.last_error`,
    ).run({ domain, stamp, facts: JSON.stringify(facts), pages: JSON.stringify(read.pages), error });
  });
}

const running = new WeakMap<DatabaseSync, Map<string, Promise<void>>>();

/** Reads and stores a shop's policies (the button, and the weekly re-read for tracked shops). */
export async function checkPolicies(domain: string, deps: { shops: ShopsRepo; fetcher?: Fetcher; pauseMs?: number; now?: () => Date }): Promise<void> {
  let perDb = running.get(deps.shops.db);
  if (!perDb) running.set(deps.shops.db, (perDb = new Map()));
  let inFlight = perDb.get(domain);
  if (!inFlight) {
    inFlight = (async () => {
      const report = deps.shops.getReport(domain);
      if (!report) return;
      const read = await readPolicies(new URL(report.url).origin, {
        fetcher: deps.fetcher ?? httpFetcher,
        pauseMs: deps.pauseMs,
        apps: report.tech.map((t) => t.name),
        currency: report.currency,
      });
      savePolicies(deps.shops, domain, read, (deps.now ?? (() => new Date()))());
    })().finally(() => {
      if (perDb!.get(domain) === inFlight) perDb!.delete(domain);
    });
    perDb.set(domain, inFlight);
  }
  return inFlight;
}

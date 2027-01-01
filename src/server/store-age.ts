// How old a store is: the domain's registration date (RDAP) and its first Wayback Machine copy
// (Discover spec: Store age badge). Never reads the store itself.
import type { DatabaseSync } from 'node:sqlite';
import { httpFetcher, sleep, type Fetcher } from './http-fetch.ts';
import type { StoreAge } from '../shared/discover.ts';

export const IANA_RDAP_URL = 'https://data.iana.org/rdap/dns.json';
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_UNKNOWN_MS = 30 * DAY_MS;
const RETRY_AFTER_ERROR_MS = 6 * 60 * 60 * 1000;
const BOOTSTRAP_FRESH_MS = 30 * DAY_MS;

type Row = Record<string, unknown>;

/** tld → RDAP base URL (ending in "/"), from IANA's bootstrap file. */
export function parseRdapBootstrap(json: string): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const data = JSON.parse(json) as { services?: [string[], string[]][] };
    for (const [tlds, urls] of data.services ?? []) {
      const url = urls.find((u) => u.startsWith('https://')) ?? urls[0];
      if (!url) continue;
      for (const tld of tlds) map.set(tld.toLowerCase(), url.endsWith('/') ? url : `${url}/`);
    }
  } catch {
    // An unreadable file gives no servers; ages then come from the Wayback Machine.
  }
  return map;
}

/** The "registration" event of an RDAP domain answer, as YYYY-MM-DD. */
export function parseRegistrationDate(json: string): string | null {
  try {
    const data = JSON.parse(json) as { events?: { eventAction?: string; eventDate?: string }[] };
    const date = data.events?.find((e) => e.eventAction === 'registration')?.eventDate;
    return date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null;
  } catch {
    return null;
  }
}

export function firstArchiveUrl(domain: string): string {
  return `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&limit=1&fl=timestamp`;
}

function parseFirstArchive(json: string): string | null {
  try {
    const rows = JSON.parse(json) as unknown[][];
    const ts = String(rows?.[1]?.[0] ?? '');
    return /^\d{8}/.test(ts) ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}` : null;
  } catch {
    return null;
  }
}

export function getStoreAge(db: DatabaseSync, domain: string): StoreAge | null {
  const row = db.prepare('SELECT registered_at, first_archived_at FROM store_ages WHERE domain = $domain').get({ domain }) as
    | Row
    | undefined;
  if (!row || (!row.registered_at && !row.first_archived_at)) return null;
  return { registeredAt: (row.registered_at as string | null) ?? null, firstArchivedAt: (row.first_archived_at as string | null) ?? null };
}

export function createAgeReader(deps: { db: DatabaseSync; fetcher?: Fetcher; now?: () => Date; pauseMs?: number }) {
  const { db } = deps;
  const fetcher = deps.fetcher ?? httpFetcher;
  const now = deps.now ?? (() => new Date());
  const pause = deps.pauseMs ?? 1000;

  const getState = (key: string) =>
    (db.prepare('SELECT value FROM discover_state WHERE key = $key').get({ key }) as { value: string } | undefined)?.value ?? null;
  const putState = (key: string, value: string) =>
    db
      .prepare('INSERT INTO discover_state (key, value) VALUES ($key, $value) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run({ key, value });

  async function get(url: string): Promise<string | null> {
    try {
      const res = await fetcher(url);
      return res.status === 200 ? res.body : null;
    } catch {
      return null;
    }
  }

  async function servers(): Promise<{ map: Map<string, string>; failed: boolean }> {
    const at = getState('rdap_bootstrap_at');
    const cached = getState('rdap_bootstrap');
    if (cached && at && now().getTime() - Date.parse(at) < BOOTSTRAP_FRESH_MS) {
      return { map: parseRdapBootstrap(cached), failed: false };
    }
    const body = await get(IANA_RDAP_URL);
    if (body) {
      const parsed = parseRdapBootstrap(body);
      if (parsed.size > 0) {
        putState('rdap_bootstrap', body);
        putState('rdap_bootstrap_at', now().toISOString());
        return { map: parsed, failed: false };
      }
    }
    return { map: parseRdapBootstrap(cached ?? ''), failed: true };
  }

  /**
   * One source's answer: a date, 'none' when it answered that it has no date (registry 404, no
   * archive copy), or 'error' when it could not answer right now (offline, 429, 5xx, garbage).
   */
  async function ask(url: string, parse: (body: string) => string | null, noneStatus?: number): Promise<string | 'none' | 'error'> {
    try {
      const res = await fetcher(url);
      if (res.status === noneStatus) return 'none';
      if (res.status !== 200) return 'error';
      JSON.parse(res.body);
      return parse(res.body) ?? 'none';
    } catch {
      return 'error';
    }
  }

  /**
   * Reads and stores a domain's age. A finished read is never repeated; a read where a source
   * failed for now is retried after 6 hours, and one where both said "no date" after 30 days. Never throws.
   */
  async function read(domain: string): Promise<StoreAge | null> {
    const row = db.prepare('SELECT * FROM store_ages WHERE domain = $domain').get({ domain }) as Row | undefined;
    if (row && (row.retry_at === null || now().getTime() < Date.parse(String(row.retry_at)))) return getStoreAge(db, domain);

    let registered: string | 'none' | 'error' = (row?.registered_at as string | null) ?? 'none';
    if (!row?.registered_at) {
      const tld = domain.slice(domain.lastIndexOf('.') + 1).toLowerCase();
      const { map, failed } = await servers();
      const base = map.get(tld); // no server (.de, .nz): the registry has no public date
      if (base) registered = await ask(`${base}domain/${encodeURIComponent(domain)}`, parseRegistrationDate, 404);
      else if (map.size === 0 && failed) registered = 'error';
    }
    const archived = row?.first_archived_at ? String(row.first_archived_at) : await ask(firstArchiveUrl(domain), parseFirstArchive);

    const date = (v: string) => (v === 'none' || v === 'error' ? null : v);
    const failed = registered === 'error' || archived === 'error';
    const nothing = !date(registered) && !date(archived);
    const retryAt = failed ? now().getTime() + RETRY_AFTER_ERROR_MS : nothing ? now().getTime() + RETRY_UNKNOWN_MS : null;
    db.prepare(
      `INSERT INTO store_ages (domain, registered_at, first_archived_at, checked_at, retry_at) VALUES ($domain, $reg, $arch, $at, $retry)
       ON CONFLICT(domain) DO UPDATE SET registered_at = excluded.registered_at,
         first_archived_at = excluded.first_archived_at, checked_at = excluded.checked_at, retry_at = excluded.retry_at`,
    ).run({
      domain,
      reg: date(registered),
      arch: date(archived),
      at: now().toISOString(),
      retry: retryAt === null ? null : new Date(retryAt).toISOString(),
    });
    return getStoreAge(db, domain);
  }

  // One domain at a time with a pause, so the registries and the archive are never rushed.
  const waiting: string[] = [];
  const queued = new Set<string>();
  let worker: Promise<void> | null = null;

  async function work(): Promise<void> {
    let first = true;
    while (waiting.length) {
      if (!first) await sleep(pause);
      first = false;
      const domain = waiting.shift()!;
      await read(domain).catch(() => null);
      queued.delete(domain);
    }
    worker = null;
  }

  /** `first`: read before the rest (an open shop page shouldn't wait behind Discover's background reads). */
  function queue(domains: string[], opts: { first?: boolean } = {}): void {
    for (const d of domains) {
      if (queued.has(d)) {
        const at = waiting.indexOf(d);
        if (!opts.first || at < 0) continue; // at < 0: being read right now
        waiting.splice(at, 1);
      }
      queued.add(d);
      if (opts.first) waiting.unshift(d);
      else waiting.push(d);
    }
    if (!worker && waiting.length) worker = work();
  }

  /** Resolves when the queue is empty (used by tests). */
  const idle = (): Promise<void> => worker ?? Promise.resolve();

  return { read, queue, idle };
}

export type AgeReader = ReturnType<typeof createAgeReader>;

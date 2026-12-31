// Homepage history from the Internet Archive's Wayback Machine (spec §10).
// Read on demand only: one snapshot per month, up to 24, one at a time with a pause.
import type { DatabaseSync } from 'node:sqlite';
import { ResponseTooLargeError, type Fetcher } from './shopspy/lookup.ts';
import type { HistoryResult, Snapshot } from '../shared/shop.ts';
import { stripHtmlBlocks, stripHtmlTags } from './strip-html.ts';

type Row = Record<string, unknown>;
const STOPPED = 'The archive stopped answering; try again later. What loaded is shown.';

export function cdxUrl(domain: string, from: string): string {
  return (
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&from=${from}` +
    '&filter=statuscode:200&filter=mimetype:text/html&collapse=timestamp:6&fl=timestamp,original'
  );
}

export function parseCdx(body: string): { timestamp: string; original: string }[] {
  let rows: unknown;
  try {
    rows = JSON.parse(body);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .slice(1) // header row
    .filter((r): r is [string, string] => Array.isArray(r) && /^\d{14}$/.test(String(r[0])) && typeof r[1] === 'string')
    .map(([timestamp, original]) => ({ timestamp, original }));
}

const OFFER_PATTERNS = [
  /\d{1,2}%\s*off\b/gi,
  /\bbuy\s*\d+\s*get\s*\d+(?:\s*free)?/gi,
  /\bfree gifts?\b/gi,
  /\bfree (?:shipping|delivery)\b/gi,
  /\b\d{2,3}[- ]day (?:money[- ]back )?guarantee\b/gi,
  /\bbogo\b/gi,
  /\bsubscribe (?:&|and) save\b/gi,
];

/** Offer wording on a page, lower-cased, in the order it appears. */
export function findOfferPhrases(text: string): string[] {
  const found: { at: number; phrase: string }[] = [];
  for (const re of OFFER_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const phrase = m[0].toLowerCase().replace(/\s+/g, ' ').replace(/(\d+)[ -]day/, '$1-day');
      found.push({ at: m.index!, phrase });
    }
  }
  found.sort((a, b) => a.at - b.at);
  return [...new Set(found.map((f) => f.phrase))];
}

export function parseSnapshot(html: string): { title: string | null; headline: string | null; phrases: string[] } {
  const decodeWayback = (s: string) => s.replace(/&(amp|nbsp);/g, (_, e: string) => (e === 'amp' ? '&' : ' '));
  const clean = (s: string | undefined) => {
    const t = decodeWayback(stripHtmlTags(stripHtmlBlocks(s ?? '', ['style', 'script', 'svg'])))
      .replace(/\s+/g, ' ')
      .trim();
    return t ? t.slice(0, 120) : null;
  };
  const text = decodeWayback(stripHtmlTags(stripHtmlBlocks(html, ['script', 'style'])));
  return {
    title: clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    headline: clean(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]),
    phrases: findOfferPhrases(text),
  };
}

export function getHistory(db: DatabaseSync, domain: string): Snapshot[] {
  const rows = db
    .prepare('SELECT * FROM wayback_snapshots WHERE domain = $domain ORDER BY timestamp')
    .all({ domain }) as Row[];
  let previous: string[] = [];
  return rows.map((r, i) => {
    const phrases = JSON.parse(String(r.phrases)) as string[];
    const ts = String(r.timestamp);
    const snapshot: Snapshot = {
      timestamp: ts,
      date: `${ts.slice(0, 4)}-${ts.slice(4, 6)}`,
      title: (r.title as string | null) ?? null,
      headline: (r.headline as string | null) ?? null,
      phrases,
      archiveUrl: String(r.archive_url),
      newPhrases: i === 0 ? [] : phrases.filter((p) => !previous.includes(p)),
    };
    previous = phrases;
    return snapshot;
  });
}

export async function loadHistory(
  db: DatabaseSync,
  domain: string,
  opts: { fetcher: Fetcher; pauseMs?: number; now: Date; months?: number },
): Promise<HistoryResult> {
  const months = opts.months ?? 24;
  const fromDate = new Date(Date.UTC(opts.now.getUTCFullYear(), opts.now.getUTCMonth() - months + 1, 1));
  const from = `${fromDate.getUTCFullYear()}${String(fromDate.getUTCMonth() + 1).padStart(2, '0')}`;

  let entries: { timestamp: string; original: string }[] = [];
  let stoppedEarly = false;
  try {
    const res = await opts.fetcher(cdxUrl(domain, from));
    if (res.status === 200) entries = parseCdx(res.body).slice(-months);
    else stoppedEarly = true;
  } catch {
    stoppedEarly = true;
  }

  const stored = new Set(
    (db.prepare('SELECT timestamp FROM wayback_snapshots WHERE domain = $domain').all({ domain }) as Row[]).map((r) =>
      String(r.timestamp),
    ),
  );
  const insert = db.prepare(
    `INSERT OR REPLACE INTO wayback_snapshots (domain, timestamp, title, headline, phrases, archive_url)
     VALUES ($domain, $timestamp, $title, $headline, $phrases, $archiveUrl)`,
  );
  let first = true;
  for (const entry of entries) {
    if (stoppedEarly) break;
    if (stored.has(entry.timestamp)) continue;
    if (!first) await new Promise((resolve) => setTimeout(resolve, opts.pauseMs ?? 1000));
    first = false;
    const archiveUrl = `https://web.archive.org/web/${entry.timestamp}/${entry.original}`;
    try {
      const res = await opts.fetcher(`https://web.archive.org/web/${entry.timestamp}id_/${entry.original}`);
      if (res.status === 429 || res.status >= 500) {
        stoppedEarly = true;
        break;
      }
      if (res.status !== 200) continue;
      const parsed = parseSnapshot(res.body);
      insert.run({
        domain,
        timestamp: entry.timestamp,
        title: parsed.title,
        headline: parsed.headline,
        phrases: JSON.stringify(parsed.phrases),
        archiveUrl,
      });
    } catch (error) {
      if (error instanceof ResponseTooLargeError) continue; // one huge page: skip that month
      stoppedEarly = true;
      break;
    }
  }

  db.prepare(
    `INSERT INTO wayback_loads (domain, loaded_at, status) VALUES ($domain, $at, $status)
     ON CONFLICT(domain) DO UPDATE SET loaded_at = excluded.loaded_at, status = excluded.status`,
  ).run({ domain, at: opts.now.toISOString(), status: stoppedEarly ? 'stopped' : 'ok' });

  const snapshots = getHistory(db, domain);
  return {
    snapshots,
    stoppedEarly,
    message: stoppedEarly ? STOPPED : snapshots.length === 0 ? 'No archived copies found for this site.' : null,
  };
}

// Word lists, their matches in the Tranco list, and Save/Hide (Discover spec: Rules).
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../db.ts';
import { NotFoundError, ValidationError } from '../repo.ts';
import { createMatcher, DEFAULT_LISTS, parseWords, splitDomain } from '../../shared/discover-match.ts';
import {
  MAX_MATCHES,
  PAGE_SIZE,
  sortMidSizeFirst,
  type DiscoverFilter,
  type DiscoverList,
  type DiscoverRow,
  type DiscoverStatus,
} from '../../shared/discover.ts';

type Row = Record<string, unknown>;
export type Site = { domain: string; rank: number };
export type DiscoverRepo = ReturnType<typeof createDiscoverRepo>;

export function createDiscoverRepo(db: DatabaseSync) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM discover_lists').get() as { n: number };
  if (Number(count.n) === 0) {
    const insert = db.prepare('INSERT INTO discover_lists (name, words, skip) VALUES ($name, $words, $skip)');
    for (const l of DEFAULT_LISTS) insert.run({ name: l.name, words: JSON.stringify(l.words), skip: JSON.stringify(l.skip) });
  }

  const listRow = (id: number): Row => {
    const row = db.prepare('SELECT * FROM discover_lists WHERE id = $id').get({ id }) as Row | undefined;
    if (!row) throw new NotFoundError('Word list not found.');
    return row;
  };

  const isNewSql = `m.baseline = 0 AND l.prev_visit_at IS NOT NULL AND m.found_at > l.prev_visit_at`;

  function toList(row: Row): DiscoverList {
    const id = Number(row.id);
    const counts = db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN ${isNewSql} THEN 1 ELSE 0 END), 0) AS fresh
         FROM discover_matches m JOIN discover_lists l ON l.id = m.list_id JOIN discover_sites s ON s.domain = m.domain
         WHERE m.list_id = $id AND s.status IS NOT 'hidden'`,
      )
      .get({ id }) as { total: number; fresh: number };
    return {
      id,
      name: String(row.name),
      words: JSON.parse(String(row.words)),
      skip: JSON.parse(String(row.skip)),
      matchCount: Number(counts.total),
      newCount: Number(counts.fresh),
      capped: Number(row.capped) === 1,
    };
  }

  function lists(): DiscoverList[] {
    return (db.prepare('SELECT * FROM discover_lists ORDER BY id').all() as Row[]).map(toList);
  }

  function cleanName(name: string): string {
    const n = name.trim();
    if (!n) throw new ValidationError('Give the list a name.');
    if (n.length > 60) throw new ValidationError('That name is too long.');
    return n;
  }

  function words(text: string): string[] {
    try {
      return parseWords(text);
    } catch (e) {
      throw new ValidationError(e instanceof Error ? e.message : String(e));
    }
  }

  function createList(name: string, wordText: string, skipText: string): DiscoverList {
    const n = cleanName(name);
    const w = words(wordText);
    if (w.length === 0) throw new ValidationError('Add at least one word.');
    if (db.prepare('SELECT 1 FROM discover_lists WHERE name = $n').get({ n })) {
      throw new ValidationError(`A list called "${n}" already exists.`);
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO discover_lists (name, words, skip) VALUES ($n, $w, $s)')
      .run({ n, w: JSON.stringify(w), s: JSON.stringify(words(skipText)) });
    return toList(listRow(Number(lastInsertRowid)));
  }

  function updateList(id: number, patch: { name?: string; words?: string; skip?: string }): DiscoverList {
    listRow(id);
    const nextName = patch.name === undefined ? undefined : cleanName(patch.name);
    if (nextName !== undefined && db.prepare('SELECT 1 FROM discover_lists WHERE name = $n AND id != $id').get({ n: nextName, id })) {
      throw new ValidationError(`A list called "${nextName}" already exists.`);
    }
    const nextWords = patch.words === undefined ? undefined : words(patch.words);
    if (nextWords !== undefined && nextWords.length === 0) {
      throw new ValidationError('Add at least one word.');
    }
    const nextSkip = patch.skip === undefined ? undefined : words(patch.skip);
    transaction(db, () => {
      if (nextName !== undefined) db.prepare('UPDATE discover_lists SET name = $n WHERE id = $id').run({ n: nextName, id });
      if (nextWords !== undefined) db.prepare('UPDATE discover_lists SET words = $w WHERE id = $id').run({ w: JSON.stringify(nextWords), id });
      if (nextSkip !== undefined) db.prepare('UPDATE discover_lists SET skip = $s WHERE id = $id').run({ s: JSON.stringify(nextSkip), id });
    });
    return toList(listRow(id));
  }

  function deleteList(id: number): void {
    listRow(id);
    db.prepare('DELETE FROM discover_lists WHERE id = $id').run({ id });
  }

  // Site names without their domain ending, computed once per downloaded list (a million splits are slow).
  const nameCache = new WeakMap<Site[], string[]>();
  const namesOf = (sites: Site[]): string[] => {
    let names = nameCache.get(sites);
    if (!names) nameCache.set(sites, (names = sites.map((s) => splitDomain(s.domain).name)));
    return names;
  };

  type Matched = { site: Site; word: string };

  /** The best-ranked sites matching each list, at most MAX_MATCHES per list, in one pass over the sites. */
  function matchesFor(rows: Row[], sites: Site[]): { row: Row; matched: Matched[]; capped: boolean }[] {
    const names = namesOf(sites);
    const lists = rows.map((row) => ({
      row,
      match: createMatcher(JSON.parse(String(row.words)), JSON.parse(String(row.skip))),
      matched: [] as Matched[],
    }));
    for (let i = 0; i < sites.length; i++) {
      for (const l of lists) {
        const word = l.match(names[i]);
        if (word) l.matched.push({ site: sites[i], word });
      }
    }
    return lists.map((l) => {
      l.matched.sort((a, b) => a.site.rank - b.site.rank);
      return { row: l.row, matched: l.matched.slice(0, MAX_MATCHES), capped: l.matched.length > MAX_MATCHES };
    });
  }

  const upsertSite = db.prepare(
    `INSERT INTO discover_sites (domain, rank) VALUES ($domain, $rank)
     ON CONFLICT(domain) DO UPDATE SET rank = excluded.rank`,
  );
  const insertMatch = db.prepare(
    `INSERT INTO discover_matches (list_id, domain, word, found_at, baseline) VALUES ($list, $domain, $word, $at, $baseline)
     ON CONFLICT(list_id, domain) DO UPDATE SET word = excluded.word`,
  );

  /**
   * Stores one list's matches. Matches outside today's top MAX_MATCHES are dropped unless saved or hidden;
   * sites no longer in the Tranco list keep their row (rank NULL).
   */
  function storeMatches(id: number, matched: Matched[], at: string, isBaseline: (domain: string) => boolean, capped: boolean, hadSites: boolean) {
    const top = new Set(matched.map((m) => m.site.domain));
    const existing = db
      .prepare(
        `SELECT m.domain, s.rank, s.status FROM discover_matches m JOIN discover_sites s ON s.domain = m.domain WHERE m.list_id = $id`,
      )
      .all({ id }) as Row[];
    const del = db.prepare('DELETE FROM discover_matches WHERE list_id = $id AND domain = $domain');
    for (const r of existing) {
      if (r.status === null && r.rank !== null && !top.has(String(r.domain))) del.run({ id, domain: String(r.domain) });
    }
    for (const { site, word } of matched) {
      upsertSite.run({ domain: site.domain, rank: site.rank });
      insertMatch.run({ list: id, domain: site.domain, word, at, baseline: isBaseline(site.domain) ? 1 : 0 });
    }
    // Until a real list was scanned, the next scan is still the starting point.
    db.prepare(`UPDATE discover_lists SET capped = $c${hadSites ? ', scanned = 1' : ''} WHERE id = $id`).run({ id, c: capped ? 1 : 0 });
  }

  /** Today's rank for every stored site (saved ones from deleted lists too), from the full list. */
  function refreshRanks(sites: Site[]) {
    const known = new Set((db.prepare('SELECT domain FROM discover_sites').all() as Row[]).map((r) => String(r.domain)));
    db.exec('UPDATE discover_sites SET rank = NULL');
    const setRank = db.prepare('UPDATE discover_sites SET rank = $rank WHERE domain = $domain');
    for (const s of sites) if (known.has(s.domain)) setRank.run({ domain: s.domain, rank: s.rank });
  }

  /**
   * After a new list download. A match is New only if the site was not in the previous Tranco list
   * (`previous`, null when unknown) and the list had been scanned before.
   */
  function applyScan(sites: Site[], now: Date, previous: Site[] | null): void {
    const at = now.toISOString();
    const results = matchesFor(db.prepare('SELECT * FROM discover_lists').all() as Row[], sites);
    // Which fresh matches were already in the previous list: one pass, keeping only the few candidates.
    const candidates = new Set<string>();
    for (const r of results) for (const m of r.matched) candidates.add(m.site.domain);
    const seenBefore = new Set<string>();
    if (previous) for (const s of previous) if (candidates.has(s.domain)) seenBefore.add(s.domain);
    transaction(db, () => {
      refreshRanks(sites);
      for (const { row, matched, capped } of results) {
        const firstScan = Number(row.scanned) === 0;
        storeMatches(Number(row.id), matched, at, (d) => firstScan || seenBefore.has(d), capped, sites.length > 0);
      }
    });
  }

  /** After a word edit: old sites the words no longer match go (unless saved or hidden); new ones are not "New". */
  function rescanList(id: number, sites: Site[], now: Date): void {
    const [{ matched, capped }] = matchesFor([listRow(id)], sites);
    const keep = new Set(matched.map((m) => m.site.domain));
    transaction(db, () => {
      const existing = db
        .prepare(
          `SELECT m.domain FROM discover_matches m JOIN discover_sites s ON s.domain = m.domain
           WHERE m.list_id = $id AND s.status IS NULL`,
        )
        .all({ id }) as Row[];
      const del = db.prepare('DELETE FROM discover_matches WHERE list_id = $id AND domain = $domain');
      for (const r of existing) if (!keep.has(String(r.domain))) del.run({ id, domain: String(r.domain) });
      storeMatches(id, matched, now.toISOString(), () => true, capped, sites.length > 0);
    });
  }

  /** Coming back within this long (e.g. from a shop report) counts as the same visit, so New tags stay. */
  const SAME_VISIT_MS = 60 * 60 * 1000;

  function visit(id: number, now: Date): void {
    const row = listRow(id);
    const last = row.last_visit_at ? Date.parse(String(row.last_visit_at)) : null;
    const sameVisit = last !== null && now.getTime() - last < SAME_VISIT_MS;
    db.prepare(
      `UPDATE discover_lists SET ${sameVisit ? '' : 'prev_visit_at = last_visit_at, '}last_visit_at = $at WHERE id = $id`,
    ).run({ id, at: now.toISOString() });
  }

  function rows(id: number, filter: DiscoverFilter): { rows: DiscoverRow[]; total: number } {
    listRow(id);
    const byStatus = filter.show === 'saved' || filter.show === 'hidden';
    // Saved and Hidden are app-wide; the other views are this list's matches, without hidden sites.
    const raw = db
      .prepare(
        `SELECT s.domain, s.rank, s.status,
                COALESCE(m.word, (SELECT word FROM discover_matches WHERE domain = s.domain LIMIT 1)) AS word,
                COALESCE(m.found_at, (SELECT MIN(found_at) FROM discover_matches WHERE domain = s.domain)) AS found_at,
                CASE WHEN m.domain IS NOT NULL AND ${isNewSql} THEN 1 ELSE 0 END AS is_new,
                EXISTS (SELECT 1 FROM shops WHERE domain = s.domain) AS has_report,
                a.registered_at, a.first_archived_at
         FROM discover_sites s
         LEFT JOIN discover_matches m ON m.domain = s.domain AND m.list_id = $id
         LEFT JOIN discover_lists l ON l.id = $id
         LEFT JOIN store_ages a ON a.domain = s.domain
         WHERE ${byStatus ? 's.status = $status' : "m.domain IS NOT NULL AND s.status IS NOT 'hidden'"}`,
      )
      .all(byStatus ? { id, status: filter.show } : { id }) as Row[];

    let list: DiscoverRow[] = raw.map((r) => ({
      domain: String(r.domain),
      word: String(r.word ?? ''),
      rank: r.rank === null ? null : Number(r.rank),
      market: splitDomain(String(r.domain)).market,
      foundAt: String(r.found_at ?? ''),
      isNew: Number(r.is_new) === 1,
      status: (r.status as DiscoverRow['status']) ?? null,
      hasReport: Number(r.has_report) === 1,
      age:
        r.registered_at || r.first_archived_at
          ? { registeredAt: (r.registered_at as string | null) ?? null, firstArchivedAt: (r.first_archived_at as string | null) ?? null }
          : null,
    }));
    if (filter.show === 'new') list = list.filter((r) => r.isNew);
    if (filter.market) list = list.filter((r) => r.market === filter.market);
    if (filter.maxRank) list = list.filter((r) => r.rank !== null && r.rank <= filter.maxRank!);
    if (filter.order === 'mid') list = sortMidSizeFirst(list);
    else list.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.domain.localeCompare(b.domain));
    return { rows: list.slice(filter.offset, filter.offset + PAGE_SIZE), total: list.length };
  }

  function setStatus(domain: string, status: 'saved' | 'hidden' | null): void {
    const { changes } = db.prepare('UPDATE discover_sites SET status = $status WHERE domain = $domain').run({ domain, status });
    if (changes === 0) throw new NotFoundError('Site not found on the Discover page.');
  }

  const getState = (key: string) =>
    (db.prepare('SELECT value FROM discover_state WHERE key = $key').get({ key }) as { value: string } | undefined)?.value ?? null;
  const putState = (key: string, value: string) =>
    db
      .prepare('INSERT INTO discover_state (key, value) VALUES ($key, $value) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run({ key, value });

  function state(): Omit<DiscoverStatus, 'updating' | 'lastError'> {
    return { downloadedAt: getState('downloaded_at'), listId: getState('list_id'), siteCount: Number(getState('site_count') ?? 0) };
  }

  function setState(downloadedAt: Date, listId: string, siteCount: number): void {
    transaction(db, () => {
      putState('downloaded_at', downloadedAt.toISOString());
      putState('list_id', listId);
      putState('site_count', String(siteCount));
    });
  }

  return {
    db,
    lists,
    createList,
    updateList,
    deleteList,
    applyScan,
    rescanList,
    visit,
    rows,
    setStatus,
    state,
    setState,
    getState,
    putState,
  };
}

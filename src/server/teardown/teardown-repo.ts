// Stored teardowns (migration 12). Each is kept until the user deletes it.
import type { DatabaseSync } from 'node:sqlite';
import { NotFoundError } from '../repo.ts';
import type { Teardown, TeardownResult, TeardownSummary } from '../../shared/teardown.ts';

type Row = Record<string, unknown>;
export type TeardownRepo = ReturnType<typeof createTeardownRepo>;

export function createTeardownRepo(db: DatabaseSync) {
  const shopOf = (domain: string): { domain: string; niche: number | null } | null => {
    const row = db
      .prepare('SELECT domain, niche_id FROM shops WHERE domain IN ($d, $w) ORDER BY domain = $d DESC LIMIT 1')
      .get({ d: domain, w: `www.${domain}` }) as Row | undefined;
    return row ? { domain: String(row.domain), niche: row.niche_id === null ? null : Number(row.niche_id) } : null;
  };

  return {
    save(r: TeardownResult, readAt: Date): number {
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO teardowns (url, page_key, domain, handle, title, read_at, score, result)
           VALUES ($url, $key, $domain, $handle, $title, $at, $score, $result)`,
        )
        .run({
          url: r.url, key: r.pageKey, domain: r.domain, handle: r.handle, title: r.title,
          at: readAt.toISOString(), score: r.score, result: JSON.stringify(r),
        });
      return Number(lastInsertRowid);
    },

    get(id: number): Teardown | null {
      const row = db.prepare('SELECT * FROM teardowns WHERE id = $id').get({ id }) as Row | undefined;
      if (!row) return null;
      const result = JSON.parse(String(row.result)) as TeardownResult;
      const prev = db
        .prepare(
          `SELECT id, read_at, score, result FROM teardowns
           WHERE page_key = $key AND (read_at < $at OR (read_at = $at AND id < $id))
           ORDER BY read_at DESC, id DESC LIMIT 1`,
        )
        .get({ key: String(row.page_key), at: String(row.read_at), id }) as Row | undefined;
      return {
        ...result,
        id,
        readAt: String(row.read_at),
        shop: shopOf(result.domain),
        previous: prev
          ? {
              id: Number(prev.id),
              readAt: String(prev.read_at),
              score: Number(prev.score),
              found: (JSON.parse(String(prev.result)) as TeardownResult).items.filter((i) => i.status === 'found').map((i) => i.id),
              version: (JSON.parse(String(prev.result)) as TeardownResult).version,
            }
          : null,
      };
    },

    /**
     * The newest teardown of a product page: same store (with or without www) and product handle, or the same page key.
     * Survives locale paths (/en-us/products/x) and a redirect to the www host.
     */
    latestFor(domain: string, handle: string | null, key: string): { id: number; readAt: string; result: TeardownResult } | null {
      const d = domain.toLowerCase().replace(/^www\./, '');
      const row = db
        .prepare(
          `SELECT id, read_at, result FROM teardowns
           WHERE ((domain = $d OR domain = $w) AND handle = $h) OR page_key = $key
           ORDER BY read_at DESC, id DESC LIMIT 1`,
        )
        .get({ d, w: `www.${d}`, h: handle ?? '', key }) as Row | undefined;
      return row ? { id: Number(row.id), readAt: String(row.read_at), result: JSON.parse(String(row.result)) as TeardownResult } : null;
    },

    list(limit = 200): TeardownSummary[] {
      return (
        db.prepare('SELECT id, url, domain, title, score, read_at FROM teardowns ORDER BY read_at DESC, id DESC LIMIT $limit').all({ limit }) as Row[]
      ).map((r) => ({
        id: Number(r.id), url: String(r.url), domain: String(r.domain),
        title: r.title === null ? null : String(r.title), score: Number(r.score), readAt: String(r.read_at),
      }));
    },

    remove(id: number): void {
      const { changes } = db.prepare('DELETE FROM teardowns WHERE id = $id').run({ id });
      if (Number(changes) === 0) throw new NotFoundError('Teardown not found.');
    },

    /** Health claim checks follow the store's niche; on for stores without a niche or not looked up. */
    healthFor(domain: string): boolean {
      const shop = shopOf(domain);
      if (shop?.niche == null) return true;
      const row = db.prepare('SELECT health_checks FROM niches WHERE id = $id').get({ id: shop.niche }) as Row | undefined;
      return row ? Number(row.health_checks) === 1 : true;
    },
  };
}

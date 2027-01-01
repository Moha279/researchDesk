// The Watch page: what tracked competitors changed in the last 7 or 30 days (spec §3).
import type { DatabaseSync } from 'node:sqlite';
import type { ChangeKind } from '../shared/shop.ts';
import type { Niche } from '../shared/types.ts';
import type { WatchReport, WatchShop } from '../shared/watch.ts';
import { reviewGrowth } from './reviews.ts';
import { summarize } from '../shared/watch-filter.ts';

type Row = Record<string, unknown>;
const DAY_MS = 24 * 60 * 60 * 1000;

export function buildWatchReport(
  db: DatabaseSync,
  opts: { days: 7 | 30; niche: Niche | null; now: Date },
): WatchReport {
  const since = new Date(opts.now.getTime() - opts.days * DAY_MS).toISOString();
  const shopRows = db
    .prepare(
      `SELECT domain, name, niche_id, currency, last_checked_at, last_error FROM shops
       WHERE tracked = 1 AND ($niche IS NULL OR niche_id = $niche)`,
    )
    .all({ niche: opts.niche }) as Row[];

  const changesFor = db.prepare(
    `SELECT * FROM shop_changes WHERE domain = $domain AND detected_at >= $since
     ORDER BY detected_at DESC, CASE kind WHEN 'new' THEN 0 WHEN 'price' THEN 1 WHEN 'offer_change' THEN 2 ELSE 3 END, title`,
  );
  const ranksFor = db.prepare('SELECT date, rank FROM shop_ranks WHERE domain = $domain ORDER BY date');

  const shops: WatchShop[] = shopRows.map((s) => {
    const domain = String(s.domain);
    const changes = (changesFor.all({ domain, since }) as Row[]).map((c) => ({
      kind: c.kind as ChangeKind,
      productId: String(c.product_id),
      title: String(c.title),
      url: String(c.url),
      oldPrice: c.old_price === null ? null : Number(c.old_price),
      newPrice: c.new_price === null ? null : Number(c.new_price),
      detail: (c.detail as string | null) ?? null,
      detectedAt: String(c.detected_at),
    }));
    return {
      domain,
      name: String(s.name),
      niche: s.niche_id === null || s.niche_id === undefined ? null : Number(s.niche_id),
      currency: (s.currency as string | null) ?? null,
      checkedAt: String(s.last_checked_at),
      lastError: (s.last_error as string | null) ?? null,
      changes,
      rank: rankChange(ranksFor.all({ domain }) as Row[], opts.days, opts.now),
      reviews: reviewGrowth(db, domain, opts.days, opts.now),
    };
  });

  shops.sort((a, b) => b.changes.length - a.changes.length || a.name.localeCompare(b.name));
  return {
    days: opts.days,
    niche: opts.niche,
    generatedAt: opts.now.toISOString(),
    summary: summarize(shops),
    shops,
  };
}

const STALE_RANK_DAYS = 14;

/** Latest rank and how many places it climbed over the period (positive = more visitors). */
function rankChange(rows: Row[], days: number, now: Date): WatchShop['rank'] {
  if (rows.length < 2) return null;
  const first = rows[0];
  const latest = rows[rows.length - 1];
  const firstMs = Date.parse(String(first.date));
  const latestMs = Date.parse(String(latest.date));
  if (!Number.isFinite(firstMs) || !Number.isFinite(latestMs)) return null;
  if (now.getTime() - latestMs > STALE_RANK_DAYS * DAY_MS) return null;
  if (Math.round((latestMs - firstMs) / DAY_MS) < days) return null;
  const target = latestMs - days * DAY_MS;
  const before = rows
    .slice(0, -1)
    .reduce((best, r) =>
      Math.abs(Date.parse(String(r.date)) - target) < Math.abs(Date.parse(String(best.date)) - target) ? r : best,
    );
  const maxGap = Math.max(1, Math.round(days * 0.1));
  if (Math.abs(Date.parse(String(before.date)) - target) > maxGap * DAY_MS) return null;
  return { latest: Number(latest.rank), change: Number(before.rank) - Number(latest.rank) };
}

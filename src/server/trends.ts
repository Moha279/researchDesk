// Trend radar: words that keep appearing in new product names across looked-up shops (spec §6).
import type { DatabaseSync } from 'node:sqlite';
import type { Niche } from '../shared/types.ts';
import type { TrendTerm } from '../shared/shop.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TERMS = 50;
const MAX_EXAMPLES = 4;
type Row = Record<string, unknown>;

// Filler words for every niche. Words one niche's shops all use ("dog", "serum") are kept per
// niche in the niche list instead ("words Trends ignores"). Edit freely.
const STOPWORDS = new Set(
  `the and for with you your our new best all one two three from per off get buy free sale save pack packs bundle
  bundles offer offers set kit size small medium large extra mini plus pro max ultra premium original classic edition
  product products
  natural organic made usa day days month months week weeks bottle bottles bag bags box jar count variety
  red blue green black white pink yellow purple orange grey gray brown gold silver flavor flavour unflavored
  only now limited special trial sample gift`.split(/\s+/),
);

/** Words (3+ letters) and two-word phrases from a product name, without filler words or numbers. */
export function termsOf(title: string, ignore: ReadonlySet<string> = new Set()): string[] {
  const tokens = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const keep = tokens.map((t) => t.length >= 3 && !/\d/.test(t) && !STOPWORDS.has(t) && !ignore.has(t));
  const words = tokens.filter((_, i) => keep[i]);
  const pairs: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) if (keep[i] && keep[i + 1]) pairs.push(`${tokens[i]} ${tokens[i + 1]}`);
  return [...new Set([...words, ...pairs])];
}

/**
 * Trends filters (filters spec §4): `country` counts only shops from there, `minShops` replaces the usual 2,
 * and `hide` drops a word and every phrase containing it. All apply before the list is cut to 50 terms.
 */
export function buildTrends(
  db: DatabaseSync,
  opts: { days: 30 | 90; niche: Niche | null; now: Date; country?: string | null; minShops?: 2 | 3 | 5; hide?: string[] },
): TrendTerm[] {
  const minShops = opts.minShops ?? 2;
  const hidden = new Set((opts.hide ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean));
  // The viewed niche's own common words, or every niche's when all niches are shown.
  const ignoreRows = db
    .prepare('SELECT trend_ignore FROM niches WHERE $niche IS NULL OR id = $niche')
    .all({ niche: opts.niche }) as Row[];
  const ignore = new Set(ignoreRows.flatMap((r) => JSON.parse(String(r.trend_ignore)) as string[]));
  const isHidden = (term: string) => term.split(' ').some((w) => hidden.has(w)) || hidden.has(term);
  const end = opts.now.getTime();
  const start = end - opts.days * DAY_MS;
  const prevStart = start - opts.days * DAY_MS;
  const rows = db
    .prepare(
      `SELECT p.domain, p.title, p.url, p.image_url, p.price, p.created_at, s.currency
       FROM shop_products p JOIN shops s ON s.domain = p.domain
       WHERE p.removed_at IS NULL AND p.created_at IS NOT NULL
         AND p.created_at >= $prevStart AND p.created_at <= $end
         AND ($niche IS NULL OR s.niche_id = $niche)
         AND ($country IS NULL OR s.country = $country)
       ORDER BY p.created_at DESC`,
    )
    .all({ prevStart: new Date(prevStart).toISOString(), end: new Date(end).toISOString(), niche: opts.niche, country: opts.country ?? null }) as Row[];

  const current = new Map<string, { shops: Set<string>; products: number; examples: TrendTerm['examples'] }>();
  const previous = new Map<string, Set<string>>();
  for (const r of rows) {
    const created = Date.parse(String(r.created_at));
    const domain = String(r.domain);
    for (const term of termsOf(String(r.title), ignore)) {
      if (created >= start) {
        const entry = current.get(term) ?? { shops: new Set<string>(), products: 0, examples: [] };
        entry.shops.add(domain);
        entry.products++;
        if (entry.examples.length < MAX_EXAMPLES) {
          entry.examples.push({
            title: String(r.title),
            domain,
            price: r.price === null ? null : Number(r.price),
            currency: (r.currency as string | null) ?? null,
            imageUrl: (r.image_url as string | null) ?? null,
            url: String(r.url),
          });
        }
        current.set(term, entry);
      } else {
        previous.set(term, (previous.get(term) ?? new Set<string>()).add(domain));
      }
    }
  }

  return [...current.entries()]
    .filter(([term, e]) => e.shops.size >= minShops && !isHidden(term))
    .map(([term, e]) => {
      const previousShops = previous.get(term)?.size ?? 0;
      return { term, shops: e.shops.size, products: e.products, previousShops, rising: e.shops.size > previousShops, examples: e.examples };
    })
    .sort((a, b) => b.shops - a.shops || b.products - a.products || a.term.localeCompare(b.term))
    .slice(0, MAX_TERMS);
}

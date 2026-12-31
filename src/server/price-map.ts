// Price map (price map spec): matching products of the looked-up stores, priced per unit.
import type { DatabaseSync } from 'node:sqlite';
import { sizesFor, TAB_LABELS, TAB_UNIT_WORDS, UNIT_TABS, type UnitTab } from '../shared/sizes.ts';
import { matchesKeyword, priceSummary, type PriceMapResult, type PriceRow } from '../shared/price-map.ts';

type Row = Record<string, unknown>;

const round = (n: number, places = 4) => Math.round(n * 10 ** places) / 10 ** places;
const MAX_ROWS = 600;

/** ≈ $ with 4 decimals, so a $0.004 toothpick never becomes $0. */
export function usdOf(amount: number, currency: string | null, eurRates: Record<string, number> | null): number | null {
  if (currency === 'USD') return round(amount);
  if (!currency || !eurRates?.[currency] || !eurRates.USD) return null;
  return round((amount / eurRates[currency]) * eurRates.USD);
}

/** Per 1 piece; per 100 g; per 100 ml; per 1 product. */
const unitSize = (tab: UnitTab) => (tab === 'weight' || tab === 'volume' ? 100 : 1);

/** Price per unit of one size, as the price map shows it (4 decimals). */
export const perUnitOf = (price: number, size: { tab: UnitTab; amount: number }) => round((price / size.amount) * unitSize(size.tab));

export function buildPriceMap(
  db: DatabaseSync,
  opts: { keyword: string; niche: number | null; domains: string[]; inStock: boolean; eurRates: Record<string, number> | null },
): PriceMapResult {
  if (!opts.keyword.trim() || !opts.keyword.split(/\s+/).some((w) => w && !w.startsWith('-'))) {
    return { tabs: [], olderStores: [], ratesAvailable: opts.eurRates !== null, message: 'Type what product to compare.' };
  }

  const shops = (
    db
      .prepare(
        `SELECT s.domain, s.name, s.currency, s.bestsellers_read_at,
           EXISTS (SELECT 1 FROM shop_variants v WHERE v.domain = s.domain) AS has_variants
         FROM shops s WHERE ($niche IS NULL OR s.niche_id = $niche)`,
      )
      .all({ niche: opts.niche }) as Row[]
  ).filter((s) => opts.domains.length === 0 || opts.domains.includes(String(s.domain)));

  const productsOf = db.prepare(
    `SELECT product_id, title, url, product_type, price, available FROM shop_products
     WHERE domain = $domain AND removed_at IS NULL`,
  );
  const variantsOf = db.prepare('SELECT product_id, title, price, available FROM shop_variants WHERE domain = $domain');
  const listsOf = db.prepare('SELECT handle, title, product_id, position FROM shop_bestsellers WHERE domain = $domain AND checked_at = $at');

  const rows: PriceRow[] = [];
  const olderStores: string[] = [];
  let needsRates = false;
  for (const s of shops) {
    const domain = String(s.domain);
    const currency = (s.currency as string | null) ?? null;
    const olderData = Number(s.has_variants) !== 1;
    const variants = new Map<string, Row[]>();
    for (const v of variantsOf.all({ domain }) as Row[]) {
      const id = String(v.product_id);
      variants.set(id, [...(variants.get(id) ?? []), v]);
    }
    const best = largestList(s.bestsellers_read_at ? (listsOf.all({ domain, at: String(s.bestsellers_read_at) }) as Row[]) : []);
    let matched = false;

    for (const p of productsOf.all({ domain }) as Row[]) {
      const id = String(p.product_id);
      const title = String(p.title);
      const vs = variants.get(id) ?? [];
      const text = [title, String(p.product_type ?? ''), ...vs.map((v) => String(v.title))].join(' ');
      if (!matchesKeyword(text, opts.keyword)) continue;
      matched = true;
      // Each priced variant, or the product itself when no variants are stored.
      const candidates = vs.length
        ? vs.map((v) => ({ variant: String(v.title), price: v.price as number | null, available: Number(v.available) === 1 }))
        : [{ variant: null, price: p.price as number | null, available: Number(p.available) === 1 }];
      // Same size twice (flavours, colours) counts once, at its lowest price.
      const kept = new Map<string, PriceRow>();
      for (const c of candidates) {
        if (c.price === null || c.price <= 0) continue;
        if (opts.inStock && !c.available) continue;
        const sizes = sizesFor(title, c.variant, String(p.product_type ?? ''));
        const forRows = sizes.length ? sizes : [{ tab: 'product' as UnitTab, amount: 1, text: '' }];
        for (const size of forRows) {
          const perUnit = perUnitOf(c.price, size);
          const perUnitUsd = usdOf(perUnit, currency, opts.eurRates);
          if (currency !== 'USD') needsRates = true;
          const key = size.tab === 'product' ? `product:${c.price}` : `${size.tab}:${size.amount}`;
          const prev = kept.get(key);
          if (prev && prev.price <= c.price) continue;
          kept.set(key, {
            domain,
            shopName: String(s.name),
            productId: id,
            title,
            url: String(p.url),
            variant: c.variant && !/^default title$/i.test(c.variant) ? c.variant : null,
            sizeText: size.text,
            amount: size.amount,
            tab: size.tab,
            price: c.price,
            currency,
            perUnit,
            perUnitUsd,
            bestSeller: best?.positions[id] ? { position: best.positions[id], list: best.title } : null,
            available: c.available,
            olderData,
          });
        }
      }
      rows.push(...kept.values());
    }
    if (matched && olderData) olderStores.push(domain);
  }

  const byPrice = (a: PriceRow, b: PriceRow) =>
    (a.perUnitUsd ?? Infinity) - (b.perUnitUsd ?? Infinity) || a.perUnit - b.perUnit || a.title.localeCompare(b.title);
  const tabs = UNIT_TABS.map((tab) => {
    const tabRows = rows.filter((r) => r.tab === tab).sort(byPrice);
    // Very broad searches: send the cheapest and priciest rows; the summary still uses all of them.
    const shown = tabRows.length > MAX_ROWS ? [...tabRows.slice(0, MAX_ROWS / 2), ...tabRows.slice(-MAX_ROWS / 2)] : tabRows;
    return { tab, label: TAB_LABELS[tab], unitWord: TAB_UNIT_WORDS[tab], rows: shown, total: tabRows.length, summary: priceSummary(tabRows, TAB_UNIT_WORDS[tab]) };
  })
    .filter((t) => t.rows.length > 0)
    .sort((a, b) => b.total - a.total);

  return {
    tabs,
    olderStores,
    ratesAvailable: !needsRates || opts.eurRates !== null,
    message: tabs.length ? null : 'No products match these words in your looked-up stores.',
  };
}

/** The largest best-seller list in one snapshot, as product id → position. */
function largestList(rows: Row[]): { title: string; positions: Record<string, number> } | null {
  const lists = new Map<string, { title: string; positions: Record<string, number> }>();
  for (const r of rows) {
    const l = lists.get(String(r.handle)) ?? { title: String(r.title), positions: {} };
    l.positions[String(r.product_id)] = Number(r.position);
    lists.set(String(r.handle), l);
  }
  return [...lists.values()].sort((a, b) => Object.keys(b.positions).length - Object.keys(a.positions).length)[0] ?? null;
}

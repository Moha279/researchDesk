// Pack sizes read from product and variant names (price map spec: "How sizes are read").
// Shared with the offers reader so both agree on packs like "Buy 2 Get 1 Free".

export const UNIT_TABS = ['pill', 'chew', 'serving', 'piece', 'pack', 'weight', 'volume', 'product'] as const;
export type UnitTab = (typeof UNIT_TABS)[number];

export const TAB_LABELS: Record<UnitTab, string> = {
  pill: 'Per capsule/tablet',
  chew: 'Per gummy/chew',
  serving: 'Per serving',
  piece: 'Per piece',
  pack: 'Per pack',
  weight: 'Per 100 g',
  volume: 'Per 100 ml',
  product: 'Per product',
};

export const TAB_UNIT_WORDS: Record<UnitTab, string> = {
  pill: 'per capsule',
  chew: 'per gummy',
  serving: 'per serving',
  piece: 'per piece',
  pack: 'per pack',
  weight: 'per 100 g',
  volume: 'per 100 ml',
  product: 'per product',
};

export interface Size {
  tab: UnitTab;
  amount: number; // count, grams or millilitres
  text: string; // the words it was read from
}

// Longer unit words first, so "fl oz" wins over "oz" and "soft chews" over "chews".
const UNITS: { re: string; tab: UnitTab; factor: number }[] = [
  { re: 'fl\\.?\\s?oz', tab: 'volume', factor: 29.57 },
  { re: 'ml', tab: 'volume', factor: 1 },
  { re: 'lit(?:er|re)s?|l', tab: 'volume', factor: 1000 },
  { re: 'kg', tab: 'weight', factor: 1000 },
  { re: 'lbs?|pounds?', tab: 'weight', factor: 453.6 },
  { re: 'oz|ounces?', tab: 'weight', factor: 28.35 },
  { re: 'g(?:rams?)?', tab: 'weight', factor: 1 },
  { re: 'capsules?|caps|softgels?|tablets?|tabs', tab: 'pill', factor: 1 },
  { re: 'soft\\s?chews?|chews?|gumm(?:ies|y)', tab: 'chew', factor: 1 },
  { re: 'servings?|scoops?|sticks?|pods?', tab: 'serving', factor: 1 },
  { re: 'pieces?|pcs|pairs?|items?|count|ct', tab: 'piece', factor: 1 },
];

const NUMBER = '(\\d+(?:[.,]\\d+)?)';
// A number glued to a word ("B12", "D3", "Omega-3", "KSM-66", "2-in-1") is a name, not a size.
const SIZE_RE = new RegExp(
  `(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}]-)(?:(\\d+)\\s*[x×]\\s*)?${NUMBER}\\s*-?\\s*(${UNITS.map((u) => u.re).join('|')})(?![\\p{L}])`,
  'giu',
);

/** Units in a pack: "Buy 2 Get 1 Free" → 3, "3-Pack" → 3, "Pack of 4" → 4, "Low Sugar / 84 Packs" → 84. */
export function packCount(text: string): number | null {
  const buyGet = text.match(/buy\s*(\d+)(?:\s*get\s*(\d+)(?:\s*free)?)?/i);
  if (buyGet) return Number(buyGet[1]) + Number(buyGet[2] ?? 0);
  const packOf = text.match(/pack\s+of\s+(\d+)/i);
  if (packOf) return Number(packOf[1]);
  const pack = text.match(/(\d+)\s*[- ]?\s*(packs?|bottles?|bags?|jars?|boxes|box|tubs?|pouches|pouch|bundles?|months?(?!\s*supply))\b/i);
  return pack ? Number(pack[1]) : null;
}

/** "1,000" and "1.000" are a thousand; "2,5" and "1.5" are decimals. */
const num = (s: string) => (/^\d{1,3}[.,]\d{3}$/.test(s) ? Number(s.replace(/[.,]/, '')) : Number(s.replace(',', '.')));

// "20g protein", "1g sugar": a nutrition amount, not the pack weight.
const NUTRITION_AFTER = /^\s*(?:of\s+)?(?:protein|sugars?|carbs?|net\s+carbs|fat|fib(?:er|re)|caffeine|collagen)\b/i;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Sizes in one name, at most one per tab (the first). A pack word multiplies every size
 * ("2-Pack / 60 Gummies" = 120). With `barePack`, a pack count alone ("3 pack") is a pack count.
 */
export function readSizes(text: string, opts: { barePack?: boolean } = {}): Size[] {
  const found = new Map<UnitTab, Size>();
  for (const m of text.matchAll(SIZE_RE)) {
    const unit = UNITS.find((u) => new RegExp(`^(?:${u.re})$`, 'iu').test(m[3]));
    if (!unit || found.has(unit.tab)) continue;
    if (unit.tab === 'weight' && NUTRITION_AFTER.test(text.slice(m.index! + m[0].length))) continue;
    const times = m[1] ? Number(m[1]) : 1;
    const amount = num(m[2]) * unit.factor * times;
    if (amount > 0) found.set(unit.tab, { tab: unit.tab, amount, text: m[0].trim() });
  }
  const pack = packCount(text);
  if (found.size === 0) {
    if (pack && pack > 0 && (opts.barePack ?? true)) return [{ tab: 'pack', amount: pack, text: text.trim() }];
    return [];
  }
  return [...found.values()].map((s) =>
    pack && pack > 1 && !s.text.match(/\d+\s*[x×]/) && !packMatchesSize(text, s) ? { ...s, amount: round(s.amount * pack), text: `${pack} × ${s.text}` } : { ...s, amount: round(s.amount) },
  );
}

/** "84 Packs" is itself the size, not a multiplier for it. */
function packMatchesSize(text: string, s: Size): boolean {
  return (s.tab === 'pack' || s.tab === 'piece') && /packs?\b/i.test(s.text) && packCount(text) === s.amount && !/\bbuy\b/i.test(text);
}

/**
 * Sizes for one variant of a product: the variant's own size wins per tab; otherwise the title's
 * size, multiplied by a pack in the variant name ("Buy 2 Get 1 Free"). Empty when no size is known.
 */
export function sizesFor(productTitle: string, variantTitle: string | null, productType = ''): Size[] {
  return plainOunces(sizesForNames(productTitle, variantTitle), `${productTitle} ${variantTitle ?? ''} ${productType}`);
}

// Coffee and tea are often sold as beans or leaves by weight, so they only count with a drink word.
const LIQUID = /\b(?:drinks?|shots?|juices?|tonics?|water|oils?|serums?|syrups?|lotions?|shampoos?|conditioners?|sprays?|liquids?|beverages?|elixirs?|kombucha|smoothies?|cold\s?brew|rtd|cans?|bottled|lattes?)\b/i;
const PLAIN_OZ = /\d\s*-?\s*(?:oz|ounces?)\b/i;

/**
 * A plain "oz" can be weight or fluid ounces. For liquids it becomes volume; otherwise it stays
 * weight and says so, because the name alone can't tell.
 */
function plainOunces(sizes: Size[], context: string): Size[] {
  return sizes.flatMap((s) => {
    if (s.tab !== 'weight' || !PLAIN_OZ.test(s.text)) return [s];
    if (LIQUID.test(context) && !sizes.some((o) => o.tab === 'volume')) {
      return [{ tab: 'volume' as const, amount: round((s.amount / 28.35) * 29.57), text: s.text }];
    }
    return [{ ...s, text: `${s.text} (could be fl oz)` }];
  });
}

function sizesForNames(productTitle: string, variantTitle: string | null): Size[] {
  const title = readSizes(productTitle);
  const v = variantTitle && !/^default title$/i.test(variantTitle.trim()) ? variantTitle : null;
  if (!v) return title;
  const own = readSizes(v, { barePack: title.length === 0 });
  const pack = packCount(v);
  const out = new Map<UnitTab, Size>(own.map((s) => [s.tab, s]));
  for (const s of title) {
    if (out.has(s.tab)) continue;
    out.set(s.tab, pack && pack > 1 && own.length === 0 ? { tab: s.tab, amount: round(s.amount * pack), text: `${pack} × ${s.text}` } : s);
  }
  return [...out.values()];
}

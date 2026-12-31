// Gap finder (gap finder spec): a hero map per niche for one-product brands, and where there is room.
// A gap means few competitors among the looked-up stores — never proof of demand.
import { toCsv } from './csv.ts';

export const DEMAND_NOTE = 'Few competitors here among your stores — check demand (search volume, ads) before acting.';
export const thinNote = (n: number) => `Only ${n} main product${n === 1 ? '' : 's'} so far, so this can change.`;

/** Forms a hero product comes in (English and German words). Order matters: the first match wins. */
export const FORMS: { form: string; words: RegExp }[] = [
  { form: 'gummies', words: /\bgumm(?:y|ies)\b|gummib[äa]rchen|fruchtgummi/i },
  { form: 'softgels', words: /\bsoft[- ]?gels?\b|weichkapseln/i },
  { form: 'chews', words: /\b(?:soft )?chews?\b|kau(?:snack|tabletten|chips|-)/i },
  { form: 'capsules', words: /(?<!(?:baseball|trucker|snapback) )\bcaps(?:ules?)?\b|\bvcaps\b|kapseln/i },
  { form: 'tablets', words: /\btab(?:let)?s?\b|tabletten/i },
  { form: 'powder', words: /\bpowder\b|pulver|\bscoops?\b/i },
  { form: 'liquid', words: /\bliquid\b|\bdrops?\b|tropfen|\bshots?\b|tincture|\bsyrup\b|\bsaft\b|\belixir\b/i },
  { form: 'spray', words: /\bspray\b/i },
  { form: 'cream', words: /\bcream\b|\bbalm\b|\blotion\b|creme|\bsalben?\b/i },
  { form: 'serum', words: /\bserum\b|\boil\b|(?<!\p{L})öl(?!\p{L})/iu },
  // After serum/oil, so "tea tree oil" is an oil.
  { form: 'tea', words: /\btea\b(?!\s*(?:tree|towels?)\b)|\btee\b/i },
  { form: 'bar', words: /\bbars?\b|riegel/i },
  { form: 'patch', words: /\bpatch(?:es)?\b|pflaster/i },
  { form: 'device', words: /\bdevice\b|\bgerät\b/i },
];

/**
 * The hero's form. Supplement names rarely say it, so after the title and variants come the pack size
 * read on the page ("60 capsules") and volume sizes (ml, fl oz → liquid); then the product type.
 * A product type that names no form is kept as written but not "listed" (never an open form).
 */
export function formOf(
  title: string,
  variantTitles: string[],
  productType: string,
  hints: { pack?: string | null; volume?: boolean } = {},
): { form: string; listed: boolean } {
  for (const text of [title, variantTitles.join(' '), hints.pack ?? '']) {
    const hit = FORMS.find((f) => f.words.test(text));
    if (hit) return { form: hit.form, listed: true };
  }
  if (hints.volume) return { form: 'liquid', listed: true };
  const byType = FORMS.find((f) => f.words.test(productType));
  if (byType) return { form: byType.form, listed: true };
  const type = productType.trim();
  return { form: type || 'other', listed: false };
}

export const PRICE_BANDS = ['<$20', '$20–35', '$35–50', '$50–75', '$75+'] as const;
export type PriceBand = (typeof PRICE_BANDS)[number];

/** A price on a band's edge goes into the higher band. */
export function priceBand(usd: number): PriceBand {
  return usd < 20 ? '<$20' : usd < 35 ? '$20–35' : usd < 50 ? '$35–50' : usd < 75 ? '$50–75' : '$75+';
}

export interface HeroRow {
  domain: string;
  shopName: string;
  mine: boolean;
  productId: string;
  title: string;
  url: string;
  imageUrl: string | null;
  form: string;
  formListed: boolean;
  price: number | null; // store currency
  currency: string | null;
  priceUsd: number | null;
  perUnit: { usd: number | null; amount: number; currency: string | null; unitWord: string; tab: string } | null;
  offers: { read: boolean; bundle: boolean; subscription: number | null; guarantee: number | null }; // best % and days
  reviews: { count: number; source: string; wholeStore: boolean } | null; // review platforms only
  momentum: number | null;
  available: boolean;
}

export interface GapCards {
  forms: { counts: { form: string; heroes: number }[]; open: string[]; unclear: number }; // unclear: no form found in names, pack or sizes
  bands: {
    counts: { band: string; heroes: number; empty: boolean }[];
    leftOut: number; // heroes without a price in dollars
    byForm: { form: string; counts: { band: string; heroes: number }[] }[];
  };
  offers: {
    read: number;
    notRead: number;
    bundle: number;
    subscription: number;
    guarantee: number;
    commonGuaranteeDays: number | null;
    standout: string[]; // offers under 40% of the heroes use
  };
  proof: { leaders: { shopName: string; count: number }[]; median: number | null; none: number };
  words: { crowded: { term: string; heroes: number }[]; unique: { term: string; shopName: string }[] };
}

/** Unknown product forms could fill an apparent gap, so only show open forms when every form is known. */
export function openFormsForDisplay(forms: GapCards['forms']): string[] {
  return forms.unclear === 0 ? forms.open : [];
}

export interface GapsResult {
  niche: number | null;
  heroes: HeroRow[]; // the other stores' heroes (never My store)
  mine: HeroRow | null;
  mineDomain: string | null; // marked even when it has no hero (no product list yet)
  mineNiche: number | null;
  mineElsewhere: boolean; // My store is in another niche
  cards: GapCards;
  thin: boolean;
  noProducts: number;
  ratesMissing: boolean;
  you: string[];
}

const offerText = (o: HeroRow['offers']) =>
  !o.read
    ? 'offers not read'
    : [o.bundle && 'bundle', o.subscription !== null && `subscribe & save ${o.subscription}%`, o.guarantee !== null && `${o.guarantee}-day guarantee`]
        .filter(Boolean)
        .join(', ') || 'no bundle, subscription or guarantee';

export type HeroSortKey = 'shop' | 'form' | 'price' | 'perUnit' | 'reviews' | 'momentum';

/** Sorted hero rows; missing values always last. Price per unit compares within one unit, so it groups by unit first. */
export function sortHeroes(heroes: HeroRow[], key: HeroSortKey, desc: boolean): HeroRow[] {
  const value = (h: HeroRow): string | number | null => {
    if (key === 'shop') return h.shopName.toLowerCase();
    if (key === 'form') return h.formListed ? h.form : 'unclear';
    if (key === 'price') return h.priceUsd;
    if (key === 'perUnit') return h.perUnit?.usd ?? null;
    if (key === 'reviews') return h.reviews?.count ?? null;
    return h.momentum;
  };
  return [...heroes].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) return va === vb ? a.shopName.localeCompare(b.shopName) : va === null ? 1 : -1;
    if (key === 'perUnit' && a.perUnit!.tab !== b.perUnit!.tab) return a.perUnit!.tab.localeCompare(b.perUnit!.tab);
    const cmp = va < vb ? -1 : va > vb ? 1 : 0;
    return (desc ? -cmp : cmp) || a.shopName.localeCompare(b.shopName);
  });
}

/** The hero map as CSV: My store first, then the others as listed. */
export function gapsCsv(r: GapsResult): string {
  const rows = [...(r.mine ? [r.mine] : []), ...r.heroes];
  return toCsv([
    ['Store', 'My store', 'Hero product', 'Form', 'Price', 'Currency', 'Price ≈ $', 'Band', 'Price per unit ≈ $', 'Unit', 'Bundle', 'Subscription', 'Guarantee days', 'Verified reviews', 'Review source', 'Momentum', 'Link'],
    ...rows.map((h) => [
      h.shopName, h.mine ? 'yes' : '', h.title, h.form, h.price, h.currency, h.priceUsd, h.priceUsd !== null ? priceBand(h.priceUsd) : '',
      h.perUnit?.usd ?? null, h.perUnit?.unitWord ?? '',
      h.offers.read ? (h.offers.bundle ? 'yes' : 'no') : 'not read',
      h.offers.subscription !== null ? `${h.offers.subscription}%` : h.offers.read ? 'no' : '',
      h.offers.guarantee, h.reviews?.count ?? null, h.reviews ? `${h.reviews.source}${h.reviews.wholeStore ? ' (whole store)' : ''}` : '',
      h.momentum, h.url,
    ]),
  ]);
}

/** Ask Claude: the map and the cards, for positioning options. */
export function gapsPrompt(r: GapsResult, nicheLabel: string): string {
  const line = (h: HeroRow) =>
    `- ${h.mine ? '[MY STORE] ' : ''}${h.shopName}: ${h.title} — ${h.form}, ` +
    `${h.priceUsd !== null ? `$${h.priceUsd.toFixed(2)}` : h.price !== null ? `${h.price} ${h.currency ?? ''}` : 'no price'}` +
    `${h.perUnit?.usd != null ? ` ($${h.perUnit.usd.toFixed(2)} ${h.perUnit.unitWord})` : ''}; ${offerText(h.offers)}; ` +
    `${h.reviews ? `${h.reviews.count.toLocaleString('en')} verified reviews on ${h.reviews.source}${h.reviews.wholeStore ? ' (whole store)' : ''}` : 'no verified reviews'}` +
    `${h.momentum !== null ? `; momentum ${h.momentum}/100` : ''}`;
  const c = r.cards;
  return [
    `I'm planning a one-product brand in ${nicheLabel}. Below are the hero products of the competitors I looked up and the gaps between them. ` +
      'Give me 3 positioning options for a new hero product, each with form, price, offer and the proof it would need, ' +
      'and the demand checks to run first. Review counts are verified counts from review platforms only (reviews written on brand pages are not counted). ' +
      `Gaps are among these stores only: ${DEMAND_NOTE}`,
    r.thin ? `(${thinNote(r.heroes.length)})` : '',
    '',
    '## Heroes',
    ...[...(r.mine ? [r.mine] : []), ...r.heroes].map(line),
    '',
    '## Gaps',
    `- Forms: ${c.forms.counts.map((f) => `${f.form} ${f.heroes}`).join(' · ')}${openFormsForDisplay(c.forms).length ? `. Open forms: ${openFormsForDisplay(c.forms).join(', ')}` : ''}`,
    `- Price bands: ${c.bands.counts.map((b) => `${b.band} ${b.heroes}${b.empty ? ' (nobody here)' : ''}`).join(' · ')}`,
    `- Offers (of ${c.offers.read} read): bundle ${c.offers.bundle}, subscription ${c.offers.subscription}, guarantee ${c.offers.guarantee}` +
      `${c.offers.standout.length ? `. Few use: ${c.offers.standout.join(', ')}` : ''}`,
    `- Proof: leaders ${c.proof.leaders.map((l) => `${l.shopName} ${l.count.toLocaleString('en')}`).join(', ') || 'none'}; median ${c.proof.median ?? '—'}; ${c.proof.none} with no verified reviews`,
    `- Crowded words: ${c.words.crowded.map((w) => w.term).join(', ') || 'none'}; unique angles: ${c.words.unique.map((w) => `${w.term} (${w.shopName})`).join(', ') || 'none'}`,
    ...(r.you.length ? ['', '## Where my store stands', ...r.you.map((y) => `- ${y}`)] : []),
  ]
    .filter((l, i, all) => l !== '' || all[i - 1] !== '')
    .join('\n');
}

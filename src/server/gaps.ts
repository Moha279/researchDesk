// Gap finder (gap finder spec): each looked-up store's hero product, and the gaps between them.
// Built from stored data only. My store is shown but never counted in the numbers.
import type { ShopsRepo } from './shopspy/shops-repo.ts';
import { perUnitOf, usdOf } from './price-map.ts';
import { termsOf } from './trends.ts';
import { sizesFor, TAB_UNIT_WORDS, type UnitTab } from '../shared/sizes.ts';
import { FORMS, formOf, PRICE_BANDS, priceBand, type GapCards, type GapsResult, type HeroRow } from '../shared/gaps.ts';
import { SOURCE_LABEL } from '../shared/reviews.ts';
import type { ShopReport } from '../shared/shop.ts';

type Row = Record<string, unknown>;
const TAB_ORDER: UnitTab[] = ['pill', 'chew', 'serving', 'piece', 'weight', 'volume', 'pack'];
const STANDOUT_SHARE = 0.4;
const CROWDED_SHARE = 0.5;
const THIN_BELOW = 5;

export function buildGaps(
  shops: ShopsRepo,
  opts: { niche: number | null; inStock: boolean; eurRates: Record<string, number> | null; now?: Date },
): GapsResult {
  const db = shops.db;
  const variantsOf = db.prepare('SELECT title, price, available FROM shop_variants WHERE domain = $domain AND product_id = $id');
  const rows = db.prepare('SELECT domain, niche_id, is_mine FROM shops ORDER BY domain').all() as Row[];

  let mine: HeroRow | null = null;
  let mineDomain: string | null = null;
  let mineNiche: number | null = null;
  let mineElsewhere = false;
  const heroes: HeroRow[] = [];
  const otherForms = new Set<string>(); // listed forms of the niche's non-hero products
  let noProducts = 0;
  let ratesMissing = false;

  for (const row of rows) {
    const domain = String(row.domain);
    const isMine = Number(row.is_mine) === 1;
    const niche = row.niche_id === null ? null : Number(row.niche_id);
    const inNiche = opts.niche === null || niche === opts.niche;
    if (isMine) {
      mineDomain = domain;
      mineNiche = niche;
    }
    if (!inNiche && !isMine) continue;
    const report = shops.getReport(domain, opts.now);
    if (!report) continue;
    const hero = heroRow(report, isMine, variantsOf, opts.eurRates);
    if (!hero) {
      if (!isMine) noProducts++;
      continue;
    }
    if (hero.currency && hero.currency !== 'USD' && hero.price !== null && hero.price > 0 && hero.priceUsd === null) ratesMissing = true;
    if (isMine) {
      mine = hero;
      mineElsewhere = !inNiche;
      continue;
    }
    if (opts.inStock && !hero.available) continue;
    heroes.push(hero);
    for (const p of report.products) {
      if (p.id === hero.productId) continue;
      const f = formOf(p.title, [], p.productType);
      if (f.listed) otherForms.add(f.form);
    }
  }

  const ignore = new Set(
    (db.prepare('SELECT trend_ignore FROM niches WHERE $niche IS NULL OR id = $niche').all({ niche: opts.niche }) as Row[]).flatMap(
      (r) => JSON.parse(String(r.trend_ignore)) as string[],
    ),
  );
  const cards = gapCards(heroes, otherForms, ignore);
  return {
    niche: opts.niche,
    heroes,
    mine,
    mineDomain,
    mineNiche,
    mineElsewhere,
    cards,
    thin: heroes.length < THIN_BELOW,
    noProducts,
    ratesMissing,
    you: mine ? youLines(mine, heroes, cards) : [],
  };
}

function heroRow(
  report: ShopReport,
  mine: boolean,
  variantsOf: ReturnType<ShopsRepo['db']['prepare']>,
  rates: Record<string, number> | null,
): HeroRow | null {
  const hero = report.scorecard.hero;
  const product = hero ? report.products.find((p) => p.id === hero.id) : undefined;
  if (!hero || !product) return null;
  const currency = report.currency;
  const variants = variantsOf.all({ domain: report.domain, id: product.id }) as Row[];
  const o = report.offers?.products.find((x) => x.productId === product.id);
  const volume = (variants.length ? variants.map((v) => String(v.title)) : [null]).some((v) =>
    sizesFor(product.title, v, product.productType).some((s) => s.tab === 'volume'),
  );
  const form = formOf(product.title, variants.map((v) => String(v.title)), product.productType, { pack: o?.pack?.unit ?? null, volume });

  // Price per unit: the first unit tab with a size (price map order), cheapest variant in it.
  const candidates = variants.length
    ? variants.map((v) => ({ variant: String(v.title), price: v.price as number | null }))
    : [{ variant: null, price: product.price }];
  let perUnit: HeroRow['perUnit'] = null;
  for (const tab of TAB_ORDER) {
    let best: number | null = null;
    for (const c of candidates) {
      if (c.price === null || c.price <= 0) continue;
      for (const size of sizesFor(product.title, c.variant, product.productType)) {
        if (size.tab !== tab) continue;
        const value = perUnitOf(c.price, size);
        if (best === null || value < best) best = value;
      }
    }
    if (best !== null) {
      perUnit = { amount: best, usd: usdOf(best, currency, rates), currency, unitWord: TAB_UNIT_WORDS[tab], tab };
      break;
    }
  }

  const { hero: heroReading, store, trustpilot } = report.reviewPlatforms;
  const whole = store ?? trustpilot;
  return {
    domain: report.domain,
    shopName: report.name,
    mine,
    productId: product.id,
    title: product.title,
    url: product.url,
    imageUrl: product.imageUrl,
    form: form.form,
    formListed: form.listed,
    price: product.price,
    currency,
    // A $0 product (free sample, gift) has no real price for the bands.
    priceUsd: product.price === null || product.price <= 0 ? null : usdOf(product.price, currency, rates),
    perUnit,
    offers: o
      ? {
          read: true,
          bundle: o.tiers.some((t) => (t.quantity ?? 0) >= 2),
          subscription: o.subscriptions.length ? Math.max(...o.subscriptions.map((s) => s.percent)) : null,
          guarantee: o.guarantee?.days ?? null,
        }
      : { read: false, bundle: false, subscription: null, guarantee: null },
    reviews: heroReading
      ? { count: heroReading.count, source: SOURCE_LABEL[heroReading.source], wholeStore: false }
      : whole
        ? { count: whole.count, source: SOURCE_LABEL[whole.source], wholeStore: true }
        : null,
    momentum: report.scorecard.score,
    available: product.available,
  };
}

function gapCards(heroes: HeroRow[], otherForms: Set<string>, ignore: ReadonlySet<string>): GapCards {
  const count = <T>(items: T[]) => {
    const m = new Map<T, number>();
    for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
    return m;
  };

  // Only real forms are counted; a product type like "Supplement" says nothing about the form.
  const formCounts = count(heroes.filter((h) => h.formListed).map((h) => h.form));
  const forms = {
    counts: [...formCounts].map(([form, n]) => ({ form, heroes: n })).sort((a, b) => b.heroes - a.heroes || a.form.localeCompare(b.form)),
    open: FORMS.map((f) => f.form).filter((f) => (formCounts.get(f) ?? 0) <= 1 && otherForms.has(f)),
    unclear: heroes.filter((h) => !h.formListed).length,
  };

  const priced = heroes.filter((h) => h.priceUsd !== null);
  const bandCounts = (hs: HeroRow[]) => count(hs.map((h) => priceBand(h.priceUsd!)));
  const all = bandCounts(priced);
  const used = PRICE_BANDS.map((b, i) => (all.has(b) ? i : -1)).filter((i) => i >= 0);
  const [lo, hi] = [Math.min(...used), Math.max(...used)];
  const bands = {
    counts: PRICE_BANDS.map((band, i) => ({ band, heroes: all.get(band) ?? 0, empty: !all.has(band) && i > lo && i < hi })),
    leftOut: heroes.length - priced.length,
    byForm: forms.counts
      .filter((f) => priced.filter((h) => h.form === f.form).length >= 4)
      .map((f) => {
        const m = bandCounts(priced.filter((h) => h.form === f.form));
        return { form: f.form, counts: PRICE_BANDS.map((band) => ({ band, heroes: m.get(band) ?? 0 })) };
      }),
  };

  const read = heroes.filter((h) => h.offers.read);
  const days = count(read.map((h) => h.offers.guarantee).filter((d): d is number => d !== null));
  const share = (n: number) => (read.length ? n / read.length : 1);
  const offerCounts = {
    bundle: read.filter((h) => h.offers.bundle).length,
    subscription: read.filter((h) => h.offers.subscription !== null).length,
    guarantee: read.filter((h) => h.offers.guarantee !== null).length,
  };
  const offers = {
    read: read.length,
    notRead: heroes.length - read.length,
    ...offerCounts,
    commonGuaranteeDays: [...days].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null,
    standout: read.length
      ? (Object.entries(offerCounts) as [string, number][]).filter(([, n]) => share(n) < STANDOUT_SHARE).map(([name]) => name)
      : [],
  };

  const reviewed = heroes.filter((h) => h.reviews).sort((a, b) => b.reviews!.count - a.reviews!.count);
  const sorted = reviewed.map((h) => h.reviews!.count).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const proof = {
    leaders: reviewed.slice(0, 3).map((h) => ({ shopName: h.shopName, count: h.reviews!.count })),
    median: sorted.length ? (sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)) : null,
    none: heroes.length - reviewed.length,
  };

  // A store's own name in its hero's title is branding, not a positioning angle.
  const brandWords = (h: HeroRow) =>
    new Set([...h.shopName.toLowerCase().split(/[^\p{L}\p{N}]+/u), ...h.domain.split('.')[0].split(/[^\p{L}\p{N}]+/u)].filter((w) => w.length >= 3));
  const termsBy = heroes.map((h) => {
    const brand = brandWords(h);
    return { h, terms: new Set(termsOf(h.title, ignore).filter((t) => !t.split(' ').some((w) => brand.has(w)))) };
  });
  const termCounts = count(termsBy.flatMap((t) => [...t.terms]));
  const words = {
    crowded: heroes.length >= 2
      ? [...termCounts]
          .filter(([, n]) => n >= 2 && n / heroes.length >= CROWDED_SHARE)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 15)
          .map(([term, n]) => ({ term, heroes: n }))
      : [],
    unique: [...termCounts]
      .filter(([, n]) => n === 1)
      .map(([term]) => ({ term, shopName: termsBy.find((t) => t.terms.has(term))!.h.shopName }))
      .slice(0, 15),
  };
  return { forms, bands, offers, proof, words };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Where My store stands against the other heroes. */
function youLines(me: HeroRow, others: HeroRow[], cards: GapCards): string[] {
  const out: string[] = [];
  const sameForm = others.filter((h) => h.formListed && h.form === me.form).length;
  if (!me.formListed) out.push('You: form not clear from the product name (read its offers on the shop page)');
  else if (!others.length) out.push(`You: ${me.form} (no other heroes yet)`);
  else out.push(`You: ${me.form} (${sameForm === 0 ? 'only you' : sameForm >= 3 ? `crowded, ${sameForm} others` : plural(sameForm, 'other')})`);
  if (me.priceUsd !== null) {
    const band = priceBand(me.priceUsd);
    const inBand = cards.bands.counts.find((b) => b.band === band)?.heroes ?? 0;
    out.push(`$${me.priceUsd.toFixed(2).replace(/\.00$/, '')} (the ${band} band has ${plural(inBand, 'other')})`);
  }
  const read = cards.offers.read;
  if (me.offers.read && read) {
    const items: [string, boolean, number][] = [
      ['bundle', me.offers.bundle, cards.offers.bundle],
      ['subscription', me.offers.subscription !== null, cards.offers.subscription],
      ['guarantee', me.offers.guarantee !== null, cards.offers.guarantee],
    ];
    for (const [name, have, n] of items) {
      if (have && n / read < STANDOUT_SHARE) out.push(n ? `You have a ${name}; only ${n} of ${read} others do` : `You have a ${name}; none of the ${read} others do`);
      if (!have && n / read >= CROWDED_SHARE) out.push(`No ${name}; ${n} of ${read} others have one`);
    }
  } else if (!me.offers.read) {
    out.push("Your hero's offers are not read yet");
  }
  const median = cards.proof.median;
  out.push(
    me.reviews
      ? `Your ${me.reviews.count.toLocaleString('en')} verified reviews vs the others' median ${median?.toLocaleString('en') ?? '—'}`
      : `No verified reviews yet; the others' median is ${median?.toLocaleString('en') ?? '—'}`,
  );
  return out;
}

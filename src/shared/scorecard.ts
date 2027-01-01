// Brand scorecard (scorecard spec): a momentum score for one-product brands, built around the hero
// product, from data the app already stores. Missing signals are left out, never scored as 0.
import type { StoreAge } from './discover.ts';
import { money } from './report-text.ts';
import type { ProductOffer, RankPoint, ShopProduct } from './shop.ts';
import { SOURCE_LABEL, type ReviewSource } from './reviews.ts';

export type SignalId = 'traffic' | 'reviews' | 'offers' | 'newItems' | 'newness';

/** Fixed weights, shown on the card. Change them here only. */
export const SIGNALS: { id: SignalId; label: string; weight: number }[] = [
  { id: 'traffic', label: 'Traffic trend', weight: 30 },
  { id: 'reviews', label: 'Review growth', weight: 25 },
  { id: 'offers', label: 'Offer strength', weight: 15 },
  { id: 'newItems', label: 'New sizes, flavours and bundles', weight: 15 },
  { id: 'newness', label: 'Newness', weight: 15 },
];

export const MOMENTUM_LABEL = 'momentum from public signals — not sales';
const MIN_SIGNALS = 2;
const DAY_MS = 86_400_000;
const WINDOW_DAYS = 45;
/** A history whose newest reading is older than this says nothing about momentum now. */
const STALE_DAYS = 14;

export type HeroHow = 'your pick' | 'best seller #1' | 'most reviews' | 'most variants' | 'oldest product';

/** `asOf`: the date of the newest reading behind the score, when it comes from a history. */
export interface Signal { id: SignalId; label: string; weight: number; score: number | null; reason: string; asOf?: string }

export interface Scorecard {
  score: number | null;
  basedOn: number;
  total: number;
  hero: { id: string; title: string; price: number | null; imageUrl: string | null; url: string; how: HeroHow } | null;
  heroNote: string | null;
  signals: Signal[];
  offerChanges90d: number;
}

export interface ScorecardInput {
  now: Date;
  productsAvailable: boolean;
  products: ShopProduct[];
  currency: string | null;
  ranks: RankPoint[];
  /** Review counts per product and day (the last 45 days are enough). */
  reviewCounts: { date: string; productId: string; count: number }[];
  /** null: offers never read. */
  offers: ProductOffer[] | null;
  age: StoreAge | null;
  bestSellerPositions: Record<string, number> | null;
  /** Variants per product id (reports don't carry variants). */
  variantCounts: Record<string, number>;
  heroPick: string | null;
  offerChanges90d: number;
  /** The review platform the counts come from (only platform readings are ever passed in). */
  reviewSource: ReviewSource | null;
  /** Store-wide totals, used when there are no product readings. */
  storeReviewCounts: { date: string; count: number }[];
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** The hero product: your pick, best seller #1, most reviews, most variants, or the oldest paid product. */
export function pickHero(input: ScorecardInput): { product: ShopProduct; how: HeroHow } | null {
  const { products } = input;
  if (!products.length) return null;
  const byId = new Map(products.map((p) => [p.id, p]));
  if (input.heroPick && byId.has(input.heroPick)) return { product: byId.get(input.heroPick)!, how: 'your pick' };
  const top = Object.entries(input.bestSellerPositions ?? {}).find(([id, pos]) => pos === 1 && byId.has(id));
  if (top) return { product: byId.get(top[0])!, how: 'best seller #1' };
  const latest = input.reviewCounts.reduce((d, r) => (r.date > d ? r.date : d), '');
  const reviewed = input.reviewCounts
    .filter((r) => r.date === latest && byId.has(r.productId) && r.count > 0)
    .sort((a, b) => b.count - a.count || a.productId.localeCompare(b.productId))[0];
  if (reviewed) return { product: byId.get(reviewed.productId)!, how: 'most reviews' };
  const varied = products
    .filter((p) => p.available && (input.variantCounts[p.id] ?? 0) >= 2)
    .sort((a, b) => (input.variantCounts[b.id] ?? 0) - (input.variantCounts[a.id] ?? 0))[0];
  if (varied) return { product: varied, how: 'most variants' };
  // Product order isn't stored; one-product brands usually launched with their hero, so take the oldest
  // paid product (free gifts and $0 items are add-ons, not the hero).
  const paid = products.filter((p) => (p.price ?? 1) > 0 && !/^\s*free\b/i.test(p.title));
  const oldest = (paid.length ? paid : products).reduce((a, b) => ((b.createdAt ?? '9') < (a.createdAt ?? '9') ? b : a));
  return { product: oldest, how: 'oldest product' };
}

/** The oldest reading in the last 45 days before the latest one, and the latest. */
function window<T extends { date: string }>(points: T[]): { start: string; end: string } | null {
  if (!points.length) return null;
  const end = points.reduce((d, p) => (p.date > d ? p.date : d), points[0].date);
  const from = new Date(Date.parse(end) - WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);
  const start = points.reduce((d, p) => (p.date >= from && p.date < d ? p.date : d), end);
  return start < end ? { start, end } : null;
}

const tooOld = (input: ScorecardInput, end: string) =>
  input.now.getTime() - Date.parse(end) > STALE_DAYS * DAY_MS
    ? { score: null, reason: `Last reading ${end} is too old to show momentum now — track this store to refresh it.`, asOf: end }
    : null;
const scaledNote = (span: number) => (span < 30 ? ` (from ${span} days of data)` : '');
const pct = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n)}%`;
const k = (rank: number) => (rank >= 1000 ? `${Math.round(rank / 1000)}k` : String(rank));

function traffic(input: ScorecardInput): Omit<Signal, 'id' | 'label' | 'weight'> {
  const missing = { score: null, reason: 'Not in the top 1M sites yet, or not enough rank history.' };
  const w = window(input.ranks);
  if (!w) return missing;
  const old = tooOld(input, w.end);
  if (old) return old;
  const span = days(w.start, w.end);
  if (span < 21) return missing;
  const start = input.ranks.find((r) => r.date === w.start)!.rank;
  const end = input.ranks.find((r) => r.date === w.end)!.rank;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) return missing;
  const change = ((start - end) / start) * 100 * (30 / span);
  return {
    score: Math.round(clamp(50 + change * 2.5)),
    // No percentage here: the page shows the 30-day change in places, and two traffic figures read as a contradiction.
    reason: `Rank ${k(start)} → ${k(end)} over the ${span} days the score looks at`,
    asOf: w.end,
  };
}

function reviews(input: ScorecardInput): Omit<Signal, 'id' | 'label' | 'weight'> {
  // Only review-platform readings come in here; without product readings the store-wide total is used.
  const counts = input.reviewCounts.length
    ? input.reviewCounts
    : input.storeReviewCounts.map((p) => ({ date: p.date, productId: 'store', count: p.count }));
  const via = input.reviewSource ? ` via ${SOURCE_LABEL[input.reviewSource]}` : '';
  const missing = {
    score: null,
    reason: input.reviewSource
      ? 'Track this store daily to count reviews.'
      : 'No review-platform readings yet — reviews written on the page are not counted.',
  };
  const w = window(counts);
  if (!w) return missing;
  const old = tooOld(input, w.end);
  if (old) return old;
  const span = days(w.start, w.end);
  if (span < 14) return { score: null, reason: `Track this store daily to count reviews (${span} day${span === 1 ? '' : 's'} so far, 14 needed).` };
  const at = (date: string) => new Map(counts.filter((r) => r.date === date).map((r) => [r.productId, r.count]));
  const before = at(w.start);
  const after = at(w.end);
  const both = [...before.keys()].filter((id) => after.has(id));
  const start = both.reduce((n, id) => n + before.get(id)!, 0);
  const end = both.reduce((n, id) => n + after.get(id)!, 0);
  if (both.length === 0) return missing;
  // A brand that starts from no reviews and gets some is growing as fast as it can.
  const growth = start > 0 ? ((end - start) / start) * 100 * (30 / span) : end > 0 ? 100 : 0;
  return {
    asOf: w.end,
    score: Math.round(clamp(growth * 10)),
    reason: `${start.toLocaleString('en')} → ${end.toLocaleString('en')} reviews${via}, ${pct(growth)} per 30 days${scaledNote(span)}`,
  };
}

function offers(input: ScorecardInput, heroId: string | null): Omit<Signal, 'id' | 'label' | 'weight'> {
  const o = heroId ? input.offers?.find((x) => x.productId === heroId) : undefined;
  if (!o) return { score: null, reason: 'The offers for the main product are not read yet.' };
  const bundle = o.tiers.find((t) => (t.quantity ?? 0) >= 2);
  const parts = [
    bundle ? `bundles (up to ${o.tiers.reduce((a, t) => ((t.quantity ?? 0) > (a.quantity ?? 0) ? t : a)).label})` : 'no bundles',
    o.subscriptions.length ? `subscribe & save up to ${Math.max(...o.subscriptions.map((s) => s.percent))}%` : 'no subscription',
    o.guarantee ? `${o.guarantee.days}-day guarantee` : 'no guarantee',
  ];
  const score = (bundle ? 40 : 0) + (o.subscriptions.length ? 30 : 0) + (o.guarantee ? 30 : 0);
  return { score, reason: parts.join(' · ') };
}

function newItems(input: ScorecardInput, heroId: string | null): Omit<Signal, 'id' | 'label' | 'weight'> {
  if (!input.productsAvailable) return { score: null, reason: 'This store hides its product list.' };
  const since = input.now.getTime() - 90 * DAY_MS;
  // Around the hero: the hero itself and free gifts aren't new sizes, flavours or bundles.
  const fresh = input.products.filter(
    (p) => p.id !== heroId && !/^\s*free\b/i.test(p.title) && p.createdAt && Date.parse(p.createdAt) >= since,
  );
  const n = fresh.length;
  const score = n === 0 ? 0 : n === 1 ? 50 : n === 2 ? 75 : 100;
  const names = fresh.slice(0, 3).map((p) => p.title).join(', ');
  return { score, reason: n ? `${n} new in 90 days: ${names}${n > 3 ? '…' : ''}` : 'Nothing new in 90 days.' };
}

function newness(input: ScorecardInput): Omit<Signal, 'id' | 'label' | 'weight'> {
  const dates = [input.age?.registeredAt, input.age?.firstArchivedAt].filter((d): d is string => !!d);
  if (!dates.length) return { score: null, reason: 'Store age is read when you open the shop.' };
  const since = dates.sort().at(-1)!;
  const years = (input.now.getTime() - Date.parse(since)) / (365 * DAY_MS);
  const score = years < 1 ? 100 : years < 2 ? 75 : years < 3 ? 50 : years < 5 ? 25 : 10;
  const count = years < 1 ? Math.max(1, Math.round(years * 12)) : Math.floor(years);
  const ago = `about ${count} ${years < 1 ? 'month' : 'year'}${count === 1 ? '' : 's'} ago`;
  const registered = input.age?.registeredAt;
  return {
    score,
    reason:
      since === registered
        ? `Domain registered in ${since.slice(0, 7)}, ${ago}`
        : `First archived page copy from ${since.slice(0, 7)}, ${ago}${registered ? ` (domain registered in ${registered.slice(0, 4)})` : ''}`,
  };
}

export function buildScorecard(input: ScorecardInput): Scorecard {
  const picked = pickHero(input);
  const stale = !!input.heroPick && input.productsAvailable && picked?.how !== 'your pick';
  const heroId = picked?.product.id ?? null;
  const parts: Record<SignalId, Omit<Signal, 'id' | 'label' | 'weight'>> = {
    traffic: traffic(input),
    reviews: reviews(input),
    offers: offers(input, heroId),
    newItems: newItems(input, heroId),
    newness: newness(input),
  };
  const signals = SIGNALS.map((s) => ({ ...s, ...parts[s.id] }));
  const scored = signals.filter((s) => s.score !== null);
  const weight = scored.reduce((n, s) => n + s.weight, 0);
  return {
    score: scored.length >= MIN_SIGNALS ? Math.round(scored.reduce((n, s) => n + s.score! * s.weight, 0) / weight) : null,
    basedOn: scored.length,
    total: SIGNALS.length,
    hero: picked
      ? {
          id: picked.product.id, title: picked.product.title, price: picked.product.price,
          imageUrl: picked.product.imageUrl, url: picked.product.url, how: picked.how,
        }
      : null,
    heroNote: stale ? 'The main product you picked is no longer in the store.' : null,
    signals,
    offerChanges90d: input.offerChanges90d,
  };
}

/** Plain-text lines for Ask Claude and reports. */
export function scorecardLines(s: Scorecard, currency: string | null): string[] {
  const head =
    s.score === null
      ? `- Momentum: not enough data (${s.basedOn} of ${s.total} signals) — ${MOMENTUM_LABEL}`
      : `- Momentum ${s.score} / 100, based on ${s.basedOn} of ${s.total} signals — ${MOMENTUM_LABEL}`;
  return [
    head,
    s.hero && `- Hero product: ${s.hero.title}${s.hero.price !== null ? ` — ${money(s.hero.price, currency)}` : ''} (${s.hero.how})`,
    ...s.signals.map((x) => `  - ${x.label} (weight ${x.weight}): ${x.score === null ? '—' : `${x.score}/100`} — ${x.reason}`),
    s.offerChanges90d ? `  - Offer changes in the last 90 days: ${s.offerChanges90d}` : null,
  ].filter((l): l is string => !!l);
}

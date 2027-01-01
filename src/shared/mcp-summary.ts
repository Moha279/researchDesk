// Compact, honest MCP summaries, on-demand report sections, and 20-item paging.
import { FUNNEL_KIND_LABEL, type FunnelSummary } from './funnels.ts';
import { launchInsight, rankInsight } from './insights.ts';
import {
  formatDelivery,
  formatFreeShipping,
  formatReturnShipping,
  NOT_FOUND,
  POLICY_MARKETS,
  policiesText,
  type FreeShipping,
  type PolicySummary,
  type PolicyValue,
} from './policies.ts';
import { changeLine, money } from './report-text.ts';
import { NO_PLATFORM_NOTE, SHAPE_NOTE, SOURCE_LABEL, type ReviewReading } from './reviews.ts';
import { MOMENTUM_LABEL } from './scorecard.ts';
import { rankChangeText, shopTakeaway } from './shop-overview.ts';
import type { ReviewSeries, ShopReport } from './shop.ts';

export const SHOP_SECTIONS = ['products', 'history', 'changes', 'offers', 'policies', 'funnels', 'reviews'] as const;
export type ShopSection = (typeof SHOP_SECTIONS)[number];

export const MCP_PAGE_SIZE = 20;
export const MAX_SUMMARY_CHARS = 6000;

export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  left: number;
}

/** Normalises an optional paging offset: negative, NaN, Infinity or non-number becomes 0. */
export function normalizeOffset(offset?: unknown): number {
  if (typeof offset !== 'number' || !Number.isFinite(offset) || offset <= 0) return 0;
  return Math.floor(offset);
}

/** Slices one 20-item page without changing item order. Bad offsets count as 0. */
export function pageOf<T>(items: readonly T[], offset?: number): Page<T> {
  const safeOffset = normalizeOffset(offset);
  const slice = items.slice(safeOffset, safeOffset + MCP_PAGE_SIZE);
  const left = Math.max(0, items.length - (safeOffset + slice.length));
  return { items: slice, total: items.length, offset: safeOffset, left };
}

function formatPrice(amount: number, currency: string | null): string {
  const base = money(amount, currency);
  if (!currency) return `${base} (currency unknown)`;
  return base.includes(currency) ? base : `${base} ${currency}`;
}

function formatFreeShippingWithCurrency(v: FreeShipping): string {
  const base = formatFreeShipping(v);
  if (v.kind === 'over' && v.currency && !base.includes(v.currency)) return `${base} ${v.currency}`;
  return base;
}

// An empty rank list also follows a failed rank request, so never state only one of the two.
const NO_RANK = 'no rank: outside the top 1M, or the rank could not be read';

/** Explains missing review growth plainly so an AI never confuses a short or gapped history with 0. */
function growthWithin(series: ReviewSeries, days: 7 | 30): number | string | null {
  const first = series.points[0];
  const last = series.points.at(-1);
  if (!first || !last) return null;
  const covered = Math.round((Date.parse(last.date) - Date.parse(first.date)) / 86_400_000);
  if (covered < days) return `not enough days yet (${covered} of ${days})`;
  const growth = days === 7 ? series.growth7d : series.growth30d;
  return growth ?? `no reading near ${days} days ago`;
}

function formatReviewReading(r: ReviewReading) {
  return {
    platform: SOURCE_LABEL[r.source],
    count: r.count,
    ...(r.rating !== null ? { rating: r.rating } : {}),
    ...(r.fiveShare !== null ? { fiveShare: r.fiveShare } : {}),
    ...(r.lowShare !== null ? { lowShare: r.lowShare } : {}),
    ...(r.asOf ? { asOf: r.asOf } : {}),
  };
}

interface SummaryCaps {
  name: number;
  description: number;
  title: number;
  url: number;
  headline: number;
  note: number;
  reason: number;
  short: number;
  recentChanges: number;
  maxNotes: number;
  maxTech: number;
  maxPolicyItems: number;
  includeOptional: boolean;
  includePolicyDetails: boolean;
}

const CAPS_TIERS: readonly SummaryCaps[] = [
  {
    name: 120,
    description: 220,
    title: 140,
    url: 180,
    headline: 220,
    note: 200,
    reason: 180,
    short: 140,
    recentChanges: 5,
    maxNotes: 5,
    maxTech: 15,
    maxPolicyItems: 3,
    includeOptional: true,
    includePolicyDetails: true,
  },
  {
    name: 100,
    description: 0,
    title: 110,
    url: 120,
    headline: 140,
    note: 140,
    reason: 130,
    short: 100,
    recentChanges: 0,
    maxNotes: 3,
    maxTech: 5,
    maxPolicyItems: 2,
    includeOptional: false,
    includePolicyDetails: true,
  },
  {
    name: 80,
    description: 0,
    title: 80,
    url: 80,
    headline: 100,
    note: 100,
    reason: 90,
    short: 70,
    recentChanges: 0,
    maxNotes: 2,
    maxTech: 0,
    maxPolicyItems: 1,
    includeOptional: false,
    includePolicyDetails: false,
  },
  {
    name: 50,
    description: 0,
    title: 50,
    url: 50,
    headline: 60,
    note: 60,
    reason: 55,
    short: 45,
    recentChanges: 0,
    maxNotes: 1,
    maxTech: 0,
    maxPolicyItems: 1,
    includeOptional: false,
    includePolicyDetails: false,
  },
];

function summarizePolicies(policies: PolicySummary | null, caps: SummaryCaps, clip: (s: string, max: number, label: string) => string) {
  if (!policies || policies.readAt === '') {
    return {
      status: 'not read',
      reason: policies?.lastError ? clip(policies.lastError, caps.note, 'policies.lastError') : 'Offer and policy pages have not been read yet.',
    };
  }
  const f = policies.facts;
  if (!caps.includePolicyDetails) {
    return {
      status: 'read',
      readAt: policies.readAt,
      ...(policies.lastError ? { lastError: clip(policies.lastError, caps.note, 'policies.lastError') } : {}),
      ...(f.disagree.length ? { disagree: f.disagree } : {}),
      omitted: 'Shortened to fit size limit; call get_shop_report with sections: ["policies"].',
    };
  }
  const formatList = <T>(values: PolicyValue<T>[], show: (v: T) => string) => {
    if (values.length === 0) return NOT_FOUND;
    const shown = values.slice(0, caps.maxPolicyItems).map((v) => clip(`${v.market ? `${v.market}: ` : ''}${show(v.value)}`, caps.short, 'policies'));
    if (values.length > caps.maxPolicyItems) shown.push(`+${values.length - caps.maxPolicyItems} more`);
    return shown;
  };
  const shipsTo = POLICY_MARKETS.map(
    (m) => `${m}: ${f.shipsTo[m].status === 'yes' ? 'yes' : f.shipsTo[m].status === 'no' ? 'no' : 'not stated'}`,
  ).join(', ');
  const welcome =
    f.welcome.kind === 'offer'
      ? clip(f.welcome.text, caps.short, 'policies.welcome')
      : f.welcome.kind === 'app'
        ? clip(`pop-up app (${f.welcome.apps.join(', ')}); offer loads in browser`, caps.short, 'policies.welcome')
        : NOT_FOUND;
  return {
    status: 'read',
    readAt: policies.readAt,
    freeShipping: formatList(f.freeShipping, formatFreeShippingWithCurrency),
    delivery: formatList(f.delivery, formatDelivery),
    returnDays: formatList(f.returnDays, (d) => `${d} days`),
    returnShipping: formatList(f.returnShipping, formatReturnShipping),
    guaranteeDays: formatList(f.guaranteeDays, (d) => `${d} days`),
    shipsTo,
    welcome,
    ...(f.disagree.length ? { disagree: f.disagree } : {}),
    ...(policies.lastError ? { lastError: clip(policies.lastError, caps.note, 'policies.lastError') } : {}),
    omitted: 'Source quotes and URLs omitted; call get_shop_report with sections: ["policies"].',
  };
}

function summarizeFunnels(funnels: FunnelSummary | null | undefined, caps: SummaryCaps, clip: (s: string, max: number, label: string) => string) {
  if (!funnels || funnels.readAt === '') {
    return {
      status: 'not read',
      reason: funnels?.lastError ? clip(funnels.lastError, caps.note, 'funnels.lastError') : 'Sitemap funnel pages have not been read yet.',
    };
  }
  if (!funnels.sitemapFound) {
    return {
      status: 'read, sitemap not found',
      readAt: funnels.readAt,
      ...(funnels.lastError ? { lastError: clip(funnels.lastError, caps.note, 'funnels.lastError') } : {}),
    };
  }
  if (funnels.pages.length === 0) {
    return {
      status: 'read, 0 funnel pages found in sitemap',
      readAt: funnels.readAt,
      standardCount: funnels.standardCount,
      ...(funnels.lastError ? { lastError: clip(funnels.lastError, caps.note, 'funnels.lastError') } : {}),
    };
  }
  const byKind: Record<string, number> = {};
  for (const p of funnels.pages) {
    const label = FUNNEL_KIND_LABEL[p.kind];
    byKind[label] = (byKind[label] ?? 0) + 1;
  }
  return {
    status: 'read',
    readAt: funnels.readAt,
    pagesCount: funnels.pages.length,
    byKind,
    ...(funnels.lastError ? { lastError: clip(funnels.lastError, caps.note, 'funnels.lastError') } : {}),
    omitted: 'Funnel URLs omitted; call get_shop_report with sections: ["funnels"].',
  };
}

function summarizeReviews(report: ShopReport, caps: SummaryCaps, clip: (s: string, max: number, label: string) => string) {
  const rp = report.reviewPlatforms;
  const unreadable = rp.found?.unreadable?.length
    ? rp.found.unreadable.slice(0, 5).map((u) => clip(u, 40, 'reviews.unreadable'))
    : [];
  if (rp.found?.unreadable && rp.found.unreadable.length > 5) {
    unreadable.push(`+${rp.found.unreadable.length - 5} more`);
  }
  const hasReading = Boolean(report.reviews || rp.hero || rp.store || rp.trustpilot);
  if (!hasReading) {
    const reason =
      report.reviewsUnavailable ??
      (unreadable.length
        ? `Review platform(s) found (${unreadable.join(', ')}) whose counts cannot be read automatically.`
        : NO_PLATFORM_NOTE);
    return {
      status: 'not read',
      reason: clip(reason, caps.note, 'reviews.reason'),
      ...(unreadable.length ? { unreadablePlatforms: unreadable } : {}),
    };
  }
  const latestSeriesDate = report.reviews?.points.length ? report.reviews.points[report.reviews.points.length - 1]!.date : null;
  const series = report.reviews
    ? {
        platform: clip(report.reviews.source, caps.short, 'reviews.platform'),
        total: report.reviews.total,
        ...(latestSeriesDate ? { asOf: latestSeriesDate } : {}),
        growth7d: growthWithin(report.reviews, 7),
        growth30d: growthWithin(report.reviews, 30),
        setChanged: report.reviews.setChanged,
        pointsCount: report.reviews.points.length,
      }
    : {
        status: 'not read',
        reason: clip(report.reviewsUnavailable ?? 'Track this store daily to record review growth.', caps.short, 'reviews.series'),
      };
  return {
    status: 'read',
    ...(rp.hero ? { hero: formatReviewReading(rp.hero) } : {}),
    ...(rp.store ? { store: formatReviewReading(rp.store) } : {}),
    ...(rp.trustpilot ? { trustpilot: formatReviewReading(rp.trustpilot) } : {}),
    series,
    ...(rp.shapeWarning ? { shapeWarning: true, shapeNote: SHAPE_NOTE } : {}),
    ...(unreadable.length ? { unreadablePlatforms: unreadable } : {}),
    ...(report.reviews?.points.length ? { omitted: 'Review history points omitted; call get_shop_report with sections: ["reviews"].' } : {}),
  };
}

function buildSummaryWithCaps(report: ShopReport, caps: SummaryCaps): Record<string, unknown> {
  const shortened: string[] = [];
  const markShortened = (label: string) => {
    if (!shortened.includes(label)) shortened.push(label);
  };
  const clip = (s: string, max: number, label: string): string => {
    if (max <= 0) return '';
    if (s.length <= max) return s;
    markShortened(label);
    return `${s.slice(0, Math.max(1, max - 1))}…`;
  };

  const currency = report.currency ?? 'unknown';

  const hero = report.scorecard.hero
    ? {
        id: report.scorecard.hero.id,
        title: clip(report.scorecard.hero.title, caps.title, 'hero.title'),
        price: report.scorecard.hero.price,
        currency,
        priceText: report.scorecard.hero.price !== null ? formatPrice(report.scorecard.hero.price, report.currency) : 'price not listed',
        how: report.scorecard.hero.how,
        url: clip(report.scorecard.hero.url, caps.url, 'hero.url'),
        ...(report.scorecard.heroNote ? { note: clip(report.scorecard.heroNote, caps.note, 'hero.note') } : {}),
      }
    : !report.productsAvailable
      ? { status: 'not read', reason: 'Product feed not read (store does not publish its product list).' }
      : { status: 'read, 0 products found' };

  const score = {
    value: report.scorecard.score,
    outOf: 100,
    basedOn: report.scorecard.basedOn,
    totalSignals: report.scorecard.total,
    label: MOMENTUM_LABEL,
    offerChanges90d: report.scorecard.offerChanges90d,
    signals: report.scorecard.signals.map((s) => ({
      id: s.id,
      label: s.label,
      weight: s.weight,
      score: s.score,
      reason: clip(s.reason, caps.reason, `score.${s.id}`),
      ...(s.asOf ? { asOf: s.asOf } : {}),
    })),
  };

  const s = report.stats;
  const products = !report.productsAvailable
    ? { status: 'not read', reason: 'Store does not publish its product feed.' }
    : {
        status: report.products.length === 0 ? 'read, 0 products found' : 'read',
        count: s.productCount,
        truncated: report.productsTruncated,
        newLast30d: s.newLast30d,
        newLast90d: s.newLast90d,
        currency,
        priceRange:
          s.minPrice !== null
            ? {
                min: s.minPrice,
                median: s.medianPrice,
                max: s.maxPrice,
                currency,
                text: `${formatPrice(s.minPrice, report.currency)} – ${formatPrice(s.maxPrice!, report.currency)} (median ${formatPrice(s.medianPrice!, report.currency)})`,
              }
            : 'no priced products found',
        ...(s.onSaleShare !== null ? { onSaleShare: s.onSaleShare } : {}),
        ...(s.inStockShare !== null ? { inStockShare: s.inStockShare } : {}),
        launches: launchInsight(report.launchesByMonth).sentence,
        bestSellers: !report.bestSellersRead
          ? 'not read'
          : report.bestSellers
            ? { title: clip(report.bestSellers.title, caps.short, 'bestSellers'), size: report.bestSellers.size }
            : 'read, no best-seller collection found',
        ...(report.products.length > 0
          ? { omitted: 'Product list omitted; call get_shop_report with sections: ["products"] and offset (20 per page).' }
          : {}),
      };

  const sortedRanks = [...report.ranks].sort((a, b) => a.date.localeCompare(b.date));
  const latestRankPoint = sortedRanks.at(-1) ?? null;
  const rankTrend = rankChangeText(sortedRanks);
  const rankRead = rankInsight(sortedRanks);
  const traffic = !latestRankPoint
    ? { status: NO_RANK, latestRank: null, pointsCount: 0 }
    : {
        latestRank: latestRankPoint.rank,
        latestDate: latestRankPoint.date,
        ...(rankTrend ? { trend: rankTrend } : {}),
        ...(caps.includeOptional && rankRead ? { reading: rankRead.reading } : {}),
        pointsCount: sortedRanks.length,
        ...(sortedRanks.length > 2 ? { omitted: 'Rank history omitted; call get_shop_report with sections: ["history"].' } : {}),
      };

  const offers = !report.offers
    ? { status: 'not read', reason: 'Offers have not been read yet.' }
    : report.offers.unavailableReason && report.offers.products.length === 0
      ? { status: 'not read', readAt: report.offers.readAt, reason: clip(report.offers.unavailableReason, caps.note, 'offers.reason') }
      : {
          status: report.offers.products.length === 0 ? 'read, 0 product offers found' : 'read',
          readAt: report.offers.readAt,
          headline: clip(report.offers.headline, caps.headline, 'offers.headline'),
          productsCount: report.offers.products.length,
          currency,
          ...(report.offers.unavailableReason ? { warning: clip(report.offers.unavailableReason, caps.note, 'offers.warning') } : {}),
          ...(report.offers.products.length > 0
            ? { omitted: 'Per-product offers omitted; call get_shop_report with sections: ["offers"].' }
            : {}),
        };

  const policies = summarizePolicies(report.policies, caps, clip);
  const funnels = summarizeFunnels(report.funnels, caps, clip);
  const reviews = summarizeReviews(report, caps, clip);

  const changes =
    report.changes.length === 0
      ? {
          count: 0,
          status: report.previousCheckAt ? 'read, 0 changes since previous check' : 'first check (no previous check to compare)',
        }
      : {
          count: report.changes.length,
          currency,
          ...(caps.recentChanges > 0
            ? {
                recent: report.changes.slice(0, caps.recentChanges).map((c) => clip(changeLine(c, report.currency), caps.short, 'changes')),
              }
            : {}),
          ...(report.changes.length > caps.recentChanges
            ? {
                omitted: `${report.changes.length - caps.recentChanges} changes omitted; call get_shop_report with sections: ["changes"] and offset.`,
              }
            : {}),
        };

  const warnings: string[] = [];
  if (report.lastError) warnings.push(`Last check error: ${clip(report.lastError, caps.note, 'lastError')}`);
  if (report.productsTruncated) warnings.push('Product list is truncated (store has more products than were read).');
  if (report.reviewPlatforms.shapeWarning) warnings.push(SHAPE_NOTE);
  if (report.policies?.lastError) warnings.push(`Policies error: ${clip(report.policies.lastError, caps.note, 'policies.lastError')}`);
  if (report.funnels?.lastError) warnings.push(`Funnels error: ${clip(report.funnels.lastError, caps.note, 'funnels.lastError')}`);
  if (report.offers?.unavailableReason) warnings.push(`Offers note: ${clip(report.offers.unavailableReason, caps.note, 'offers.unavailableReason')}`);
  if (report.scorecard.heroNote) warnings.push(clip(report.scorecard.heroNote, caps.note, 'heroNote'));

  const notes = report.notes.slice(0, caps.maxNotes).map((n) => clip(n, caps.note, 'notes'));
  if (report.notes.length > caps.maxNotes) {
    markShortened('notes');
    notes.push(`+${report.notes.length - caps.maxNotes} more notes omitted to fit size limit.`);
  }

  const techList = report.tech.slice(0, caps.maxTech).map((t) => `${t.name} (${t.category})`);
  if (report.tech.length > caps.maxTech && caps.maxTech > 0) markShortened('tech');

  const socialsEntries = Object.entries(report.socials).filter(([, v]) => typeof v === 'string' && v.length > 0);
  const age =
    report.age === null
      ? 'not read'
      : !report.age.registeredAt && !report.age.firstArchivedAt
        ? 'read, no registration or archive date found'
        : report.age;

  const summary: Record<string, unknown> = {
    domain: report.domain,
    name: clip(report.name, caps.name, 'name'),
    url: clip(report.url, caps.url, 'url'),
    isShopify: report.isShopify,
    currency: report.currency,
    country: report.country,
    tracked: report.tracked,
    mine: report.mine,
    niche: report.niche,
    checkedAt: report.checkedAt,
    previousCheckAt: report.previousCheckAt,
    age,
    hero,
    score,
    products,
    traffic,
    offers,
    policies,
    funnels,
    reviews,
    changes,
    productsTruncated: report.productsTruncated,
    ...(report.lastError ? { lastError: clip(report.lastError, caps.note, 'lastError') } : {}),
    ...(warnings.length ? { warnings } : {}),
    ...(notes.length ? { notes } : {}),
    details: {
      availableSections: [...SHOP_SECTIONS],
      howToFetch: 'Call get_shop_report with domain, sections (any of availableSections), and optional offset (20 per page).',
    },
  };

  if (caps.includeOptional) {
    if (report.description) summary.description = clip(report.description, caps.description, 'description');
    summary.takeaway = clip(shopTakeaway(report), 260, 'takeaway');
    if (socialsEntries.length) summary.socials = Object.fromEntries(socialsEntries);
  }
  if (caps.maxTech > 0 && techList.length) {
    summary.tech = report.tech.length > caps.maxTech ? [...techList, `+${report.tech.length - caps.maxTech} more`] : techList;
  } else if (report.tech.length > 0 && caps.maxTech === 0) {
    summary.techCount = report.tech.length;
    markShortened('tech');
  }
  if (shortened.length) {
    summary.shortened = `Shortened to fit size limit: ${shortened.join(', ')}.`;
  }
  return summary;
}

/** Builds a compact, honest store summary guaranteed to stay within `maxChars` (default 6,000). */
export function summarizeShop(report: ShopReport, maxChars = MAX_SUMMARY_CHARS): Record<string, unknown> {
  for (const caps of CAPS_TIERS) {
    const candidate = buildSummaryWithCaps(report, caps);
    if (JSON.stringify(candidate).length <= maxChars) return candidate;
  }
  // Store text we do not clip by name (product id, currency, country...) can still be huge: cut every string.
  const tight = buildSummaryWithCaps(report, CAPS_TIERS[CAPS_TIERS.length - 1]!);
  for (const max of [160, 60, 20]) {
    const cut = JSON.parse(
      JSON.stringify(tight, (_key, v: unknown) => (typeof v === 'string' && v.length > max ? `${v.slice(0, max - 1)}…` : v)),
    ) as Record<string, unknown>;
    cut.shortened = 'Shortened to fit the size limit: long texts are cut.';
    if (JSON.stringify(cut).length <= maxChars) return cut;
  }
  return {
    domain: report.domain.slice(0, 100),
    score: { value: report.scorecard.score, outOf: 100 },
    shortened: 'Shortened to fit the size limit: only the score is left. Call get_shop_report with sections for details.',
  };
}

/** Returns requested detail sections of a shop report, paging long lists in chunks of 20. */
export function shopSections(report: ShopReport, sections: readonly ShopSection[], offset?: number): Record<string, unknown> {
  const unique = [...new Set(sections)];
  const currency = report.currency ?? 'unknown';
  const out: Record<string, unknown> = {};

  for (const section of unique) {
    switch (section) {
      case 'products': {
        if (!report.productsAvailable) {
          out.products = { status: 'not read', reason: 'Store does not publish its product feed.' };
          break;
        }
        const page = pageOf(report.products, offset);
        out.products = {
          status: report.products.length === 0 ? 'read, 0 products found' : 'read',
          truncated: report.productsTruncated,
          ...(report.productsTruncated
            ? { warning: 'Product list is truncated (store has more products than were read).' }
            : {}),
          currency,
          ...page,
          items: page.items.map((p) => ({
            id: p.id,
            title: p.title,
            handle: p.handle,
            url: p.url,
            productType: p.productType,
            vendor: p.vendor,
            price: p.price,
            compareAtPrice: p.compareAtPrice,
            currency,
            priceText: p.price !== null ? formatPrice(p.price, report.currency) : 'price not listed',
            available: p.available,
            createdAt: p.createdAt,
            publishedAt: p.publishedAt,
          })),
        };
        break;
      }
      case 'history': {
        const ranksPage = pageOf(report.ranks, offset);
        const trend = rankChangeText(report.ranks);
        out.history = {
          ranks: {
            ...(report.ranks.length === 0 ? { status: NO_RANK } : {}),
            ...(trend ? { trend } : {}),
            ...ranksPage,
          },
          launchesByMonth: report.productsAvailable
            ? {
                months: report.launchesByMonth,
                summary: launchInsight(report.launchesByMonth).sentence,
              }
            : { status: 'not read', reason: 'Store does not publish its product feed.' },
          age: report.age ?? 'not read',
        };
        break;
      }
      case 'changes': {
        const page = pageOf(report.changes, offset);
        out.changes = {
          status: report.previousCheckAt
            ? report.changes.length === 0
              ? 'read, 0 changes since previous check'
              : 'read'
            : 'first check (no previous check to compare)',
          previousCheckAt: report.previousCheckAt,
          currency,
          ...page,
          items: page.items.map((c) => ({
            ...c,
            currency,
            summary: changeLine(c, report.currency),
          })),
        };
        break;
      }
      case 'offers': {
        if (!report.offers) {
          out.offers = { status: 'not read', reason: 'Offers have not been read yet.' };
          break;
        }
        if (report.offers.unavailableReason && report.offers.products.length === 0) {
          out.offers = { status: 'not read', readAt: report.offers.readAt, reason: report.offers.unavailableReason };
          break;
        }
        const page = pageOf(report.offers.products, offset);
        out.offers = {
          status: report.offers.products.length === 0 ? 'read, 0 product offers found' : 'read',
          readAt: report.offers.readAt,
          headline: report.offers.headline,
          currency,
          ...(report.offers.unavailableReason ? { warning: report.offers.unavailableReason } : {}),
          ...page,
          items: page.items.map((o) => ({
            ...o,
            currency,
          })),
        };
        break;
      }
      case 'policies': {
        if (!report.policies || report.policies.readAt === '') {
          out.policies = {
            status: 'not read',
            reason: report.policies?.lastError ?? 'Offer and policy pages have not been read yet.',
          };
          break;
        }
        out.policies = {
          status: 'read',
          readAt: report.policies.readAt,
          lastTryAt: report.policies.lastTryAt,
          ...(report.policies.lastError ? { lastError: report.policies.lastError } : {}),
          facts: report.policies.facts,
          pages: report.policies.pages,
          lines: policiesText(report.policies),
        };
        break;
      }
      case 'funnels': {
        if (!report.funnels || report.funnels.readAt === '') {
          out.funnels = {
            status: 'not read',
            reason: report.funnels?.lastError ?? 'Sitemap funnel pages have not been read yet.',
          };
          break;
        }
        if (!report.funnels.sitemapFound) {
          out.funnels = {
            status: 'read, sitemap not found',
            readAt: report.funnels.readAt,
            lastTryAt: report.funnels.lastTryAt,
            ...(report.funnels.lastError ? { lastError: report.funnels.lastError } : {}),
            ...pageOf([], offset),
          };
          break;
        }
        const page = pageOf(report.funnels.pages, offset);
        out.funnels = {
          status: report.funnels.pages.length === 0 ? 'read, 0 funnel pages found in sitemap' : 'read',
          readAt: report.funnels.readAt,
          lastTryAt: report.funnels.lastTryAt,
          standardCount: report.funnels.standardCount,
          standardExamples: report.funnels.standardExamples,
          ...(report.funnels.lastError ? { lastError: report.funnels.lastError } : {}),
          ...page,
          items: page.items.map((p) => ({
            ...p,
            kindLabel: FUNNEL_KIND_LABEL[p.kind],
          })),
        };
        break;
      }
      case 'reviews': {
        const rp = report.reviewPlatforms;
        const hasReading = Boolean(report.reviews || rp.hero || rp.store || rp.trustpilot);
        if (!hasReading) {
          out.reviews = {
            status: 'not read',
            reason:
              report.reviewsUnavailable ??
              (rp.found?.unreadable?.length
                ? `Review platform(s) found (${rp.found.unreadable.join(', ')}) whose counts cannot be read automatically.`
                : NO_PLATFORM_NOTE),
            ...(rp.found?.unreadable?.length ? { unreadablePlatforms: rp.found.unreadable } : {}),
          };
          break;
        }
        const pointsPage = report.reviews ? pageOf(report.reviews.points, offset) : null;
        out.reviews = {
          status: 'read',
          ...(rp.hero ? { hero: formatReviewReading(rp.hero) } : {}),
          ...(rp.store ? { store: formatReviewReading(rp.store) } : {}),
          ...(rp.trustpilot ? { trustpilot: formatReviewReading(rp.trustpilot) } : {}),
          series: report.reviews
            ? {
                platform: report.reviews.source,
                total: report.reviews.total,
                asOf: report.reviews.points.at(-1)?.date ?? null,
                growth7d: growthWithin(report.reviews, 7),
                growth30d: growthWithin(report.reviews, 30),
                setChanged: report.reviews.setChanged,
                points: pointsPage,
              }
            : {
                status: 'not read',
                reason: report.reviewsUnavailable ?? 'Track this store daily to record review growth.',
              },
          ...(rp.shapeWarning ? { shapeWarning: true, shapeNote: SHAPE_NOTE } : {}),
          ...(rp.found?.unreadable?.length ? { unreadablePlatforms: rp.found.unreadable } : {}),
        };
        break;
      }
    }
  }

  return {
    domain: report.domain,
    name: report.name,
    currency: report.currency,
    checkedAt: report.checkedAt,
    sections: out,
  };
}

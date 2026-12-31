// Free Ingredient & Niche Demand Checker: Wikipedia Pageviews (EN + DE), openFDA CAERS safety
// summary, and 6-market Google/Pinterest Trends links (pure logic, no network here).
export const DEMAND_MARKETS = ['US', 'UK', 'DE', 'CA', 'AU', 'NZ'] as const;
export const GULF_DEMAND_MARKETS = ['SA', 'AE'] as const;
export type DemandMarket = (typeof DEMAND_MARKETS)[number] | (typeof GULF_DEMAND_MARKETS)[number];

const MARKET_GEO: Record<DemandMarket, string> = {
  US: 'US',
  UK: 'GB',
  DE: 'DE',
  CA: 'CA',
  AU: 'AU',
  NZ: 'NZ',
  SA: 'SA',
  AE: 'AE',
};

export interface WikiPoint {
  month: string; // YYYY-MM
  views: number;
}

export interface WikiSeries {
  lang: 'en' | 'de';
  article: string | null;
  articleUrl: string | null;
  points: WikiPoint[];
  total12m: number;
  latestMonth: number;
  changePercent: number | null;
  direction: 'rising' | 'steady' | 'falling' | 'none';
  sentence: string;
  /** Wikipedia refused or could not be reached: nothing is known, which is not "no article". */
  unread?: true;
}

export interface FdaSummary {
  status: 'ok' | 'unavailable';
  totalReports: number | null;
  topReactions: { term: string; count: number }[];
}

export interface DemandResult {
  term: string;
  checkedAt: string;
  en: WikiSeries;
  de: WikiSeries;
  fda: FdaSummary;
  links: { market: DemandMarket; googleTrends: string; pinterestTrends: string }[];
}

export interface DemandSummary {
  term: string;
  checkedAt: string;
  enChangePercent: number | null;
  deChangePercent: number | null;
  fdaReports: number | null;
}

/** Normalizes user input into a Wikipedia article title slug (e.g. "hyaluronic acid" → "Hyaluronic_acid"). */
export function toWikiTitle(term: string): string {
  const clean = term.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return (clean.charAt(0).toUpperCase() + clean.slice(1)).replace(/ /g, '_');
}

/** Extracts the first resolved Wikipedia article title from an `action=opensearch` JSON response. */
export function parseOpenSearch(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as unknown;
    if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) return null;
    const first = parsed[1][0];
    if (typeof first !== 'string' || !first.trim()) return null;
    return first.trim().replace(/\s+/g, '_');
  } catch {
    return null;
  }
}

/** The real article title (redirects followed) from an `action=query&redirects=1` response; null when the page is missing. */
export function parseResolvedTitle(body: string): string | null {
  try {
    const data = JSON.parse(body) as { query?: { pages?: Record<string, { title?: unknown; missing?: unknown }> } };
    const page = Object.values(data.query?.pages ?? {})[0];
    if (!page || page.missing !== undefined || typeof page.title !== 'string' || !page.title.trim()) return null;
    return page.title.trim().replace(/\s+/g, '_');
  } catch {
    return null;
  }
}

/** Parses Wikimedia REST monthly per-article pageviews JSON. */
export function parseWikiPageviews(body: string): { article: string; points: WikiPoint[] } | null {
  try {
    const data = JSON.parse(body) as { items?: { article?: unknown; timestamp?: unknown; views?: unknown }[] };
    if (!Array.isArray(data.items) || data.items.length === 0) return null;
    const points: WikiPoint[] = [];
    for (const item of data.items) {
      if (typeof item.timestamp !== 'string' || typeof item.views !== 'number' || !Number.isFinite(item.views)) continue;
      const m = /^(\d{4})(\d{2})/.exec(item.timestamp);
      if (!m) continue;
      points.push({ month: `${m[1]}-${m[2]}`, views: item.views });
    }
    if (!points.length) return null;
    points.sort((a, b) => a.month.localeCompare(b.month));
    const rawArticle = typeof data.items[0].article === 'string' ? data.items[0].article : '';
    return { article: rawArticle.replace(/_/g, ' ').trim(), points };
  } catch {
    return null;
  }
}

/** Compares the latest 3 months of Wikipedia views against the 3 months before them. */
export function computeDemandTrend(points: WikiPoint[]): {
  changePercent: number | null;
  direction: 'rising' | 'steady' | 'falling' | 'none';
  sentence: string;
} {
  if (points.length === 0) {
    return { changePercent: null, direction: 'none', sentence: 'No Wikipedia pageviews found.' };
  }
  if (points.length < 6) {
    return {
      changePercent: null,
      direction: 'none',
      sentence: `Latest month: ${points[points.length - 1].views.toLocaleString('en')} views (need 6 months to show direction).`,
    };
  }
  const avg = (slice: WikiPoint[]) => slice.reduce((sum, p) => sum + p.views, 0) / slice.length;
  const prev = avg(points.slice(-6, -3));
  const curr = avg(points.slice(-3));
  if (prev <= 0) {
    return {
      changePercent: null,
      direction: 'none',
      sentence: `Last 3 months averaged ${Math.round(curr).toLocaleString('en')} views/month.`,
    };
  }
  const changePercent = Math.round(((curr - prev) / prev) * 100);
  const direction = changePercent >= 10 ? 'rising' : changePercent <= -10 ? 'falling' : 'steady';
  const sign = changePercent > 0 ? '+' : '';
  return {
    changePercent,
    direction,
    sentence: `Last 3 months averaged ${Math.round(curr).toLocaleString('en')}/mo (${sign}${changePercent}% vs. prior 3 months).`,
  };
}

export function buildWikiSeries(lang: 'en' | 'de', article: string | null, points: WikiPoint[]): WikiSeries {
  const total12m = points.reduce((sum, p) => sum + p.views, 0);
  const latestMonth = points.length ? points[points.length - 1].views : 0;
  const trend = computeDemandTrend(points);
  const cleanArticle = article ? article.replace(/_/g, ' ').trim() : null;
  return {
    lang,
    article: cleanArticle,
    articleUrl: cleanArticle ? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(cleanArticle.replace(/ /g, '_'))}` : null,
    points,
    total12m,
    latestMonth,
    changePercent: trend.changePercent,
    direction: trend.direction,
    sentence: !cleanArticle && points.length === 0
      ? `No ${lang === 'en' ? 'English' : 'German'} Wikipedia article matched.`
      : trend.sentence,
  };
}

function titleCaseReaction(raw: string): string {
  return raw
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Parses openFDA `food/event.json` search + reaction-count responses. */
export function parseFdaEvents(
  searchRes: { status: number; body: string } | null,
  countRes: { status: number; body: string } | null,
): FdaSummary {
  if (!searchRes || searchRes.status >= 500 || searchRes.status === 0) {
    return { status: 'unavailable', totalReports: null, topReactions: [] };
  }
  if (searchRes.status === 404) {
    return { status: 'ok', totalReports: 0, topReactions: [] };
  }
  if (searchRes.status !== 200) {
    return { status: 'unavailable', totalReports: null, topReactions: [] };
  }
  let total = 0;
  try {
    const data = JSON.parse(searchRes.body) as { meta?: { results?: { total?: unknown } } };
    const n = Number(data?.meta?.results?.total ?? 0);
    if (!Number.isFinite(n)) return { status: 'unavailable', totalReports: null, topReactions: [] };
    total = n;
  } catch {
    return { status: 'unavailable', totalReports: null, topReactions: [] };
  }

  const topReactions: { term: string; count: number }[] = [];
  if (countRes && countRes.status === 200) {
    try {
      const data = JSON.parse(countRes.body) as { results?: { term?: unknown; count?: unknown }[] };
      for (const r of data.results ?? []) {
        if (typeof r.term === 'string' && typeof r.count === 'number' && Number.isFinite(r.count)) {
          topReactions.push({ term: titleCaseReaction(r.term), count: r.count });
        }
      }
    } catch {
      // Keep total even if reaction breakdown fails to parse.
    }
  }
  return { status: 'ok', totalReports: total, topReactions: topReactions.slice(0, 5) };
}

/** 1-click Google Trends and Pinterest Trends links for the 6 core markets (plus SA and AE when includeGulf is set). */
export function trendLinksFor(
  term: string,
  options?: { includeGulf?: boolean },
): { market: DemandMarket; googleTrends: string; pinterestTrends: string }[] {
  const q = encodeURIComponent(term.trim());
  const markets: readonly DemandMarket[] = options?.includeGulf
    ? [...DEMAND_MARKETS, ...GULF_DEMAND_MARKETS]
    : DEMAND_MARKETS;
  return markets.map((market) => {
    const geo = MARKET_GEO[market];
    return {
      market,
      googleTrends: `https://trends.google.com/trends/explore?date=today%2012-m&geo=${geo}&q=${q}`,
      pinterestTrends: `https://trends.pinterest.com/search/?q=${q}&country=${geo}`,
    };
  });
}

/** Ready-made message for Ask Claude evaluating demand momentum and FDA safety signals. */
export function demandPrompt(result: DemandResult): string {
  const wikiLine = (label: string, s: WikiSeries) =>
    s.article
      ? `- ${label} ("${s.article}"): ${s.total12m.toLocaleString('en')} views in 12 months, latest month ${s.latestMonth.toLocaleString('en')}. ${s.sentence}`
      : `- ${label}: ${s.sentence}`;
  const fdaLine =
    result.fda.status === 'unavailable'
      ? '- openFDA CAERS: unavailable right now.'
      : `- openFDA CAERS: ${result.fda.totalReports?.toLocaleString('en') ?? 0} reports matching "${result.term}"` +
        (result.fda.topReactions.length
          ? ` (top reactions: ${result.fda.topReactions.map((r) => `${r.term} (${r.count})`).join(', ')})`
          : '') +
        '. Note: An adverse-event report in openFDA CAERS does not prove the ingredient caused it.';

  return [
    `Evaluate "${result.term}" as a potential one-product e-commerce brand or angle across US, UK, DE, CA, AU and NZ:`,
    '1) Is reader demand rising, steady, or seasonal? Compare English vs. German demand to spot early US→EU transfer opportunities.',
    '2) What does the FDA adverse-event summary suggest for formulation, dosing warnings, and ad-compliance risk?',
    '3) Suggest 3 concrete positioning angles or product formats to stand out.',
    '',
    `## Demand & Safety Data (${result.checkedAt.slice(0, 10)})`,
    wikiLine('English Wikipedia', result.en),
    wikiLine('German Wikipedia', result.de),
    fdaLine,
  ].join('\n');
}

/** High-signal starter ingredients for 1-click free demand verification. */
export const STARTER_DEMAND_TERMS: readonly string[] = [
  'Magnesium glycinate',
  'Berberine',
  'Ashwagandha',
  'Sea moss',
  'Glucosamine',
];

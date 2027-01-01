// Hidden funnel & landing page discovery from Shopify's public sitemap (/sitemap_pages_1.xml).
import { extractTagBlocks } from './strip-html.ts';

export const FUNNEL_KINDS = ['listicle', 'advertorial', 'offer', 'comparison', 'quiz', 'custom', 'creator'] as const;
export type FunnelKind = (typeof FUNNEL_KINDS)[number];

export const FUNNEL_KIND_LABEL: Record<FunnelKind, string> = {
  listicle: 'Listicle',
  advertorial: 'Advertorial',
  offer: 'Offer page',
  comparison: 'Comparison',
  quiz: 'Quiz',
  custom: 'Landing page',
  creator: 'Creator / wholesale',
};

export interface FunnelPage {
  url: string;
  slug: string;
  title: string;
  kind: FunnelKind;
  lastmod: string | null;
}

export interface FunnelSummary {
  readAt: string;
  pages: FunnelPage[];
  standardCount: number;
  standardExamples: string[];
  sitemapFound: boolean;
  lastError: string | null;
  lastTryAt: string;
}

const XML_ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/gi, (m, k: string) => XML_ENTITY[k.toLowerCase()] ?? m);

/** Extracts same-origin `sitemap_pages_*.xml` child sitemap URLs from a sitemap index. */
export function parseSitemapIndex(xml: string, origin: string): string[] {
  const out: string[] = [];
  for (const block of extractTagBlocks(xml, 'sitemap')) {
    const loc = extractTagBlocks(block, 'loc')[0];
    if (!loc) continue;
    const raw = decodeXml(loc).trim();
    let url: URL;
    try {
      url = new URL(raw, origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    if (!/sitemap_pages/i.test(url.pathname)) continue;
    if (!out.includes(url.href)) out.push(url.href);
  }
  return out;
}

const STANDARD_SLUG = new RegExp(
  [
    '^customer-service$',
    '^support$',
    '^help$',
    '^hilfe$',
    '(?:^|-)(?:contact|kontakt|privacy|datenschutz|terms|tos|agb|impressum|imprint|widerruf|cookies?|ccpa|do-not-sell|accessibility|barrierefreiheit|faq|faqs|about(?:-us)?|ueber-uns|uber-uns|track(?:-order|-your-order)?|order-tracking|login|account|search|sitemap|careers|jobs|help-center|return-policy|refund-policy|shipping-policy|privacy-policy|terms-of-service)(?:$|-)',
    '^(?:shipping|versand|delivery|lieferung|refund|returns?|retoure)(?:-(?:policy|info|information))?$',
  ].join('|'),
  'i',
);

function classifySlug(slug: string): FunnelKind {
  if (/^(?:\d+[-_]|top[-_]?\d+|best[-_])|(?:^|[-_])(?:reasons|things|signs|ways|mistakes|benefits|listicle)(?:$|[-_])/i.test(slug)) {
    return 'listicle';
  }
  if (/(?:^|[-_])(?:why|how|story|review|reviews|doctor|vet|expert|secret|truth|discovered|shocked|advertorial|editorial|study|news|rd|read)(?:$|[-_])/i.test(slug)) {
    return 'advertorial';
  }
  if (/(?:^|[-_])(?:quiz|finder|assessment|test|match|consultation)(?:$|[-_])/i.test(slug)) {
    return 'quiz';
  }
  if (/(?:^|[-_])(?:vs|versus|compare|comparison|alternative|alternatives|better-than)(?:$|[-_])/i.test(slug)) {
    return 'comparison';
  }
  if (/(?:^|[-_])(?:offer|offers|vip|deal|deals|bundle|bundles|save|discount|promo|flash|exclusive|free|trial|sample|starter|kit|lp|landing|welcome|special)(?:$|[-_])/i.test(slug)) {
    return 'offer';
  }
  if (/(?:^|[-_])(?:ambassador|affiliate|creator|creators|influencer|partner|partners|wholesale|stockist|stockists|retailer|collab|b2b)(?:$|[-_])/i.test(slug)) {
    return 'creator';
  }
  return 'custom';
}

function slugToTitle(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function parseLastmod(raw: string | undefined): string | null {
  if (!raw) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return m ? m[1] : null;
}

/** Splits `/pages/*` URLs from sitemap XMLs into standard storefront pages and marketing funnels. */
export function extractFunnelPages(
  xmls: string[],
  origin: string,
): { pages: FunnelPage[]; standardCount: number; standardExamples: string[] } {
  const seenUrls = new Set<string>();
  const pages: FunnelPage[] = [];
  let standardCount = 0;
  const standardExamples: string[] = [];

  for (const xml of xmls) {
    for (const block of extractTagBlocks(xml, 'url')) {
      const loc = extractTagBlocks(block, 'loc')[0];
      if (!loc) continue;
      let url: URL;
      try {
        url = new URL(decodeXml(loc).trim(), origin);
      } catch {
        continue;
      }
      if (url.origin !== origin) continue;
      const pageMatch = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/pages\/([^/?#]+)\/?$/i.exec(url.pathname);
      if (!pageMatch) continue;
      if (seenUrls.has(url.href)) continue;
      seenUrls.add(url.href);

      let slug = pageMatch[1];
      try {
        slug = decodeURIComponent(slug);
      } catch {
        // Keep raw slug if malformed percent-encoding.
      }
      const lowerSlug = slug.toLowerCase();
      if (STANDARD_SLUG.test(lowerSlug)) {
        standardCount++;
        const label = lowerSlug.replace(/[-_]+/g, ' ');
        if (standardExamples.length < 5 && !standardExamples.includes(label)) standardExamples.push(label);
        continue;
      }

      const mod = extractTagBlocks(block, 'lastmod')[0];
      pages.push({
        url: url.href,
        slug: lowerSlug,
        title: slugToTitle(slug) || lowerSlug,
        kind: classifySlug(lowerSlug),
        lastmod: parseLastmod(mod),
      });
    }
  }

  pages.sort((a, b) => {
    if (a.lastmod && b.lastmod && a.lastmod !== b.lastmod) return b.lastmod.localeCompare(a.lastmod);
    if (a.lastmod !== b.lastmod) return a.lastmod ? -1 : 1;
    return a.slug.localeCompare(b.slug);
  });

  return { pages, standardCount, standardExamples };
}

/** Newly discovered funnel pages between two reads, for Watch alerts. */
export function describeFunnelChanges(before: FunnelPage[], after: FunnelPage[]): FunnelPage[] {
  const known = new Set(before.map((p) => p.url));
  return after.filter((p) => !known.has(p.url));
}

/** Plain-text lines for Ask Claude; nothing when never read. */
export function funnelsText(summary: FunnelSummary | null): string[] {
  if (!summary || summary.readAt === '') return [];
  if (!summary.sitemapFound) return [`- Funnel & landing pages (read ${summary.readAt.slice(0, 10)}): sitemap not found`];
  if (summary.pages.length === 0) return [`- Funnel & landing pages (read ${summary.readAt.slice(0, 10)}): none found in sitemap`];
  return [
    `- Funnel & landing pages (read ${summary.readAt.slice(0, 10)}, ${summary.pages.length} found):`,
    ...summary.pages.slice(0, 30).map(
      (p) => `  - ${FUNNEL_KIND_LABEL[p.kind]}: ${p.title} — ${p.url}${p.lastmod ? ` (updated ${p.lastmod})` : ''}`,
    ),
  ];
}

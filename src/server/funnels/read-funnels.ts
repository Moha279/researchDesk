// Reads a store's public sitemap (/sitemap.xml and /sitemap_pages_*.xml) politely:
// at most 5 XML fetches, one at a time with a pause, robots.txt respected.
import { readRobots, type Fetcher } from '../shopspy/lookup.ts';
import { extractFunnelPages, parseSitemapIndex, type FunnelPage } from '../../shared/funnels.ts';

export const MAX_FUNNEL_READS = 5;
const MAX_CHILD_SITEMAPS = 3;

export interface FunnelRead {
  pages: FunnelPage[];
  standardCount: number;
  standardExamples: string[];
  sitemapFound: boolean;
  unreachable: boolean;
}

export async function readFunnels(
  origin: string,
  opts: { fetcher: Fetcher; pauseMs?: number },
): Promise<FunnelRead> {
  const pause = opts.pauseMs ?? 600;
  const empty = (unreachable: boolean): FunnelRead => ({
    pages: [],
    standardCount: 0,
    standardExamples: [],
    sitemapFound: false,
    unreachable,
  });

  const robots = await readRobots(opts.fetcher, origin);
  if (robots.unreachable) return empty(true);

  const visited = new Set<string>();
  let reads = 0;
  let succeeded = 0;

  const fetchXml = async (pathOrUrl: string): Promise<{ status: number; body: string } | null> => {
    const url = new URL(pathOrUrl, origin);
    if (url.origin !== origin || reads >= MAX_FUNNEL_READS || visited.has(url.href) || !robots.allowed(url.pathname)) {
      return null;
    }
    visited.add(url.href);
    if (reads > 0 && pause > 0) await new Promise((r) => setTimeout(r, pause));
    reads++;
    try {
      const res = await opts.fetcher(url.href);
      if (res.status >= 500 || res.status === 0) return null;
      succeeded++;
      return { status: res.status, body: res.body };
    } catch {
      return null;
    }
  };

  const xmls: string[] = [];
  const index = await fetchXml('/sitemap.xml');
  if (index && index.status === 200) {
    const children = parseSitemapIndex(index.body, origin).slice(0, MAX_CHILD_SITEMAPS);
    if (children.length > 0) {
      for (const childUrl of children) {
        const res = await fetchXml(childUrl);
        if (res && res.status === 200) xmls.push(res.body);
      }
    } else if (/<urlset\b/i.test(index.body)) {
      xmls.push(index.body);
    }
  }

  if (xmls.length === 0) {
    const fallback = await fetchXml('/sitemap_pages_1.xml');
    if (fallback && fallback.status === 200) xmls.push(fallback.body);
  }

  if (reads > 0 && succeeded === 0) return empty(true);

  const extracted = extractFunnelPages(xmls, origin);
  return {
    ...extracted,
    sitemapFound: xmls.length > 0,
    unreachable: false,
  };
}

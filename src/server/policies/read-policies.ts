// Reads a store's shipping and returns pages and its homepage, politely (offer & policies spec):
// at most 5 pages, one at a time with a pause, robots.txt respected.
import { readRobots, type Fetcher } from '../shopspy/lookup.ts';
import { extractPolicies, htmlToText, POPUP_APPS, type PolicyFacts, type PolicyPage } from '../../shared/policies.ts';

export const MAX_POLICY_READS = 5;
/** Fewer visible characters than this and a policy page counts as empty. */
const MIN_TEXT = 20;
const FOOTER_LINK = /shipping|delivery|returns?|refund|versand|lieferung|rückgabe|ruckgabe|widerruf|retoure|rücksendung/i;
const RETURNS_LINK = /returns?|refund|rückgabe|ruckgabe|widerruf|retoure|rücksendung/i;

export interface PolicyRead {
  facts: PolicyFacts;
  pages: { kind: PolicyPage['kind']; url: string; ok: boolean }[];
  /** robots.txt or the homepage couldn't be read: keep the last read instead of this one. */
  unreachable: boolean;
}

/** Same-origin links whose text is about shipping or returns, from the homepage HTML. */
function policyLinks(html: string, origin: string): { url: string; kind: PolicyPage['kind'] }[] {
  const out: { url: string; kind: PolicyPage['kind'] }[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = m[2].replace(/<[^>]+>/g, ' ');
    if (!FOOTER_LINK.test(text)) continue;
    let url: URL;
    try {
      url = new URL(m[1], origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    if (!out.some((l) => l.url === url.href)) out.push({ url: url.href, kind: RETURNS_LINK.test(text) ? 'returns' : 'shipping' });
  }
  return out;
}

export async function readPolicies(
  origin: string,
  opts: { fetcher: Fetcher; pauseMs?: number; apps: string[]; /** the store's currency, for a bare "$" */ currency?: string | null },
): Promise<PolicyRead> {
  const pause = opts.pauseMs ?? 1200;
  const apps = opts.apps.filter((a) => POPUP_APPS.includes(a));
  const robots = await readRobots(opts.fetcher, origin);
  const empty = (): PolicyRead => ({ facts: extractPolicies([], apps, opts.currency ?? null), pages: [], unreachable: true });
  if (robots.unreachable) return empty();

  const pages: PolicyRead['pages'] = [];
  const texts: PolicyPage[] = [];
  let reads = 0;
  let homeHtml: string | null = null;

  /** One polite read; returns the HTML, or null when skipped, refused or failed. */
  const read = async (path: string, kind: PolicyPage['kind']): Promise<string | null> => {
    const url = new URL(path, origin);
    if (reads >= MAX_POLICY_READS || !robots.allowed(url.pathname) || pages.some((p) => p.url === url.href)) return null;
    if (reads > 0 && pause > 0) await new Promise((r) => setTimeout(r, pause));
    reads++;
    try {
      const res = await opts.fetcher(url.href);
      // An empty page (a script-only app shell) counts as missing, so the store's own links are tried.
      const text = res.status === 200 ? htmlToText(res.body) : '';
      const ok = text.length >= MIN_TEXT || (kind === 'home' && res.status === 200);
      pages.push({ kind, url: url.href, ok });
      if (!ok) return null;
      texts.push({ url: url.href, text, kind });
      return res.body;
    } catch {
      pages.push({ kind, url: url.href, ok: false });
      return null;
    }
  };

  const shipping = await read('/policies/shipping-policy', 'shipping');
  const refund = await read('/policies/refund-policy', 'returns');
  homeHtml = await read('/', 'home');
  if (homeHtml === null) return empty();

  // Stores without Shopify's policy pages: the homepage's own shipping/returns links (up to 2).
  if (shipping === null || refund === null) {
    const unread = policyLinks(homeHtml, origin).filter((l) => !pages.some((p) => p.url === l.url));
    for (const link of unread.slice(0, 2)) await read(link.url, link.kind);
  }
  // A guarantee often lives only in the terms.
  if (extractPolicies(texts, apps, opts.currency ?? null).guaranteeDays.length === 0) await read('/policies/terms-of-service', 'terms');

  return { facts: extractPolicies(texts, apps, opts.currency ?? null), pages, unreachable: false };
}

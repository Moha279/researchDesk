// Understanding what the user typed in the search box. Used by both the server and the UI.
import type { AdLibraryLinks } from './shop.ts';

/**
 * "https://www.Shop.com/x", "shop.com" -> "shop.com". Returns null for text that is not a domain,
 * which the caller treats as a brand or product name.
 */
export function domainFromQuery(query: string): string | null {
  const text = query.trim().toLowerCase();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z]+:\/\//.test(text) ? text : `https://${text}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '');
  // Needs a dot and a real-looking top-level domain (letters, 2+).
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host)) return null;
  return host;
}

/** Searches in the public ad libraries, opened in the browser. */
export function adLibraryLinks(query: string, domain: string | null): AdLibraryLinks {
  const q = encodeURIComponent(query.trim());
  return {
    meta:
      'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL' +
      `&q=${q}&search_type=keyword_unordered&media_type=all`,
    tiktok: `https://library.tiktok.com/ads?region=all&adv_name=${q}`,
    google: domain ? `https://adstransparency.google.com/?region=anywhere&domain=${encodeURIComponent(domain)}` : null,
  };
}

/** Beginner consumable niche queries that always open ad-library links without fetching external sites. */
export const STARTER_SEARCH_QUERIES: readonly string[] = [
  'magnesium sleep',
  'dog joint chews',
  'gut probiotic',
  'hair growth serum',
];

/** Common consumable formats for Price map per-unit comparison. */
export const PRICE_MAP_STARTER_KEYWORDS: readonly string[] = [
  'chews',
  'capsules',
  'gummies',
  'serum',
  'powder',
];

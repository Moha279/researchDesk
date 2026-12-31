// Landing-page teardown (teardown spec): what one product page does to sell, as a checklist with quotes.

import { insideLines, type InsideRead } from './inside.ts';

export type TeardownGroup = 'Message' | 'Proof' | 'Offer' | 'Urgency' | 'Trust' | 'Media';
export type TeardownItemId =
  | 'headline' | 'benefits' | 'reviews' | 'studies' | 'testimonials' | 'certificates'
  | 'guarantee' | 'bundles' | 'subscription' | 'freebies' | 'urgency' | 'returns' | 'payment' | 'faq' | 'images' | 'video';

/** The checklist in page order. Points add up to 100. */
export const TEARDOWN_ITEMS: { id: TeardownItemId; group: TeardownGroup; label: string; points: number }[] = [
  { id: 'headline', group: 'Message', label: 'Clear headline', points: 8 },
  { id: 'benefits', group: 'Message', label: 'Benefits / promise', points: 14 },
  { id: 'reviews', group: 'Proof', label: 'Verified reviews', points: 14 },
  { id: 'studies', group: 'Proof', label: 'Numbers and studies', points: 5 },
  { id: 'certificates', group: 'Proof', label: 'Certificates / badges', points: 5 },
  { id: 'guarantee', group: 'Offer', label: 'Guarantee', points: 13 },
  { id: 'bundles', group: 'Offer', label: 'Multi-buy / bundles', points: 8 },
  { id: 'subscription', group: 'Offer', label: 'Subscription', points: 5 },
  { id: 'freebies', group: 'Offer', label: 'Free shipping / gift', points: 5 },
  { id: 'returns', group: 'Trust', label: 'Returns / shipping info', points: 8 },
  { id: 'payment', group: 'Trust', label: 'Payment / safety', points: 4 },
  { id: 'faq', group: 'Trust', label: 'FAQ', points: 6 },
  { id: 'images', group: 'Media', label: 'Several images', points: 3 },
  { id: 'video', group: 'Media', label: 'Video', points: 2 },
];

export const SCORE_LABEL = 'how complete the page is, not a sales prediction';
export const STATIC_NOTE = 'Only what the store sends as HTML is read; content added later by apps may be missing.';
export const NOT_PRODUCT_NOTE = "This doesn't look like a product page — items like reviews and bundles may not apply.";

export type ItemStatus = 'found' | 'missing' | 'maybe';
/** `match` is the words to highlight; always a part of `text`. */
export interface Quote { text: string; match: string }
export interface TeardownItem {
  id: TeardownItemId;
  group: TeardownGroup;
  label: string;
  points: number;
  earned: number;
  status: ItemStatus;
  quotes: Quote[];
  note: string | null;
}
export interface RiskyHit { id: string; level: 'red' | 'amber'; why: string; quote: Quote }

export interface TeardownResult {
  url: string;
  finalUrl: string;
  pageKey: string;
  domain: string;
  handle: string | null;
  title: string | null;
  isProductPage: boolean;
  items: TeardownItem[];
  risky: RiskyHit[];
  riskyPenalty: number;
  score: number;
  /** 2: reviews verified on a platform; claims and pressure tactics listed apart. Missing on older teardowns. */
  version?: 2;
  /** Things the page says about itself that can't be checked: its own stars, counts, testimonials. */
  claims?: Quote[];
  /** Stock and "sold" counters, timers, deadlines: often fake, never scored. */
  pressure?: Quote[];
  /** The review platform behind the verified count, e.g. "Okendo". */
  reviewSource?: string | null;
  /** What's inside: the label or specs read from the page (what's inside spec). Missing on older teardowns. */
  inside?: InsideRead;
}

export const OLD_TEARDOWN_NOTE = 'Read before reviews were verified — press Check again for the new checklist.';
export const CLAIMS_TITLE = 'Claims (unverified)';
export const PRESSURE_TITLE = 'Pressure tactics — often fake';

export interface Teardown extends TeardownResult {
  id: number;
  readAt: string;
  /** Set when the page's domain is a looked-up store. */
  shop: { domain: string; niche: number | null } | null;
  previous: { id: number; readAt: string; score: number; found: TeardownItemId[]; version?: 2 } | null;
}

export interface TeardownSummary { id: number; url: string; domain: string; title: string | null; score: number; readAt: string }

/**
 * Which teardowns are "the same page": host without www, path without query or #, lower case,
 * Shopify collection paths folded to /products/<handle>. Language prefixes like /de/ are kept.
 */
export function pageKey(url: string): string {
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  let path = u.pathname.toLowerCase().replace(/\/collections\/[^/]+\/products\//, '/products/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return `${host}${path || '/'}`;
}

/** Items found now but not last time, and the other way round. Null without an earlier teardown. */
export function teardownChanges(t: Teardown): { since: string; added: string[]; dropped: string[]; scoreChange: number } | null {
  // Teardowns on the older checklist were scored differently, so comparing them would mislead.
  if (!t.previous || t.previous.version !== t.version) return null;
  const before = new Set(t.previous.found);
  const now = new Set(t.items.filter((i) => i.status === 'found').map((i) => i.id));
  return {
    since: t.previous.readAt,
    added: t.items.filter((i) => now.has(i.id) && !before.has(i.id)).map((i) => i.label),
    dropped: t.items.filter((i) => before.has(i.id) && !now.has(i.id)).map((i) => i.label),
    scoreChange: t.score - t.previous.score,
  };
}

const NOT_COPIED = new Set<TeardownItemId>(['headline', 'images', 'video']);

/** Found items with the page's own words, ready to borrow ideas from. */
export function whatToCopy(t: TeardownResult): string[] {
  return t.items
    .filter((i) => i.status === 'found' && i.quotes.length && !NOT_COPIED.has(i.id))
    .map((i) => `${i.label}: '${i.quotes[0].text}'`);
}

const ICON: Record<ItemStatus, string> = { found: '✓', missing: '✗', maybe: '?' };
export const dateOf = (iso: string) => iso.slice(0, 10);

export function scoreLine(t: TeardownResult): string {
  return `Score: ${t.score} / 100 — ${SCORE_LABEL}${t.riskyPenalty ? ` (−${t.riskyPenalty} for risky wording)` : ''}`;
}

/** One checklist line per item, with its quotes and note on the lines below. */
export function itemLines(t: TeardownResult): string[] {
  return t.items.map((i) =>
    [
      `${ICON[i.status]} ${i.label} (+${i.earned} / ${i.points})`,
      ...i.quotes.map((q) => `    "${q.text}"`),
      ...(i.note ? [`    ${i.note}`] : []),
    ].join('\n'),
  );
}

export const riskyLine = (h: RiskyHit) => `- [${h.level}] "${h.quote.text}" — ${h.why}`;

export function teardownReportText(t: Teardown): string {
  const out = [
    `Teardown: ${t.title ?? t.url}`,
    t.url,
    `Read ${dateOf(t.readAt)}`,
    scoreLine(t),
    ...(t.isProductPage ? [] : [NOT_PRODUCT_NOTE]),
    ...(t.version === 2 ? [] : [OLD_TEARDOWN_NOTE]),
    STATIC_NOTE,
  ];
  const lines = itemLines(t);
  let group = '';
  t.items.forEach((item, n) => {
    if (item.group !== group) {
      group = item.group;
      out.push('', group);
    }
    out.push(lines[n]);
  });
  if (t.claims?.length) out.push('', CLAIMS_TITLE, ...t.claims.map((q) => `- "${q.text}"`));
  if (t.pressure?.length) out.push('', PRESSURE_TITLE, ...t.pressure.map((q) => `- "${q.text}"`));
  if (t.inside) out.push('', "What's inside", ...insideLines(t.inside));
  if (t.risky.length) out.push('', 'Risky wording', ...t.risky.map(riskyLine));
  const copy = whatToCopy(t);
  if (copy.length) out.push('', 'What to copy', ...copy.map((c) => `- ${c}`));
  const changes = teardownChanges(t);
  if (changes) {
    out.push('', `Changed since ${dateOf(changes.since)}: score ${changes.scoreChange >= 0 ? '+' : ''}${changes.scoreChange}`);
    if (changes.added.length) out.push(`Added: ${changes.added.join(', ')}`);
    if (changes.dropped.length) out.push(`Dropped: ${changes.dropped.join(', ')}`);
  }
  return `${out.join('\n')}\n`;
}

export interface TeardownGroupScore {
  group: TeardownGroup;
  earned: number;
  total: number;
  percent: number;
  foundCount: number;
  itemCount: number;
}

/** Summarizes earned vs total points per teardown group for visual category meters. */
export function teardownGroupScores(items: TeardownItem[]): TeardownGroupScore[] {
  const groups = [...new Set(items.map((i) => i.group))];
  return groups.map((group) => {
    const sub = items.filter((i) => i.group === group);
    const earned = sub.reduce((sum, i) => sum + i.earned, 0);
    const total = sub.reduce((sum, i) => sum + i.points, 0);
    const percent = total > 0 ? Math.round((earned / total) * 100) : 0;
    const foundCount = sub.filter((i) => i.status === 'found').length;
    return { group, earned, total, percent, foundCount, itemCount: sub.length };
  });
}

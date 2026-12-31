// Shapes the Discover page and the server share.
import type { Market } from './discover-match.ts';

export interface DiscoverList {
  id: number;
  name: string;
  words: string[];
  skip: string[];
  matchCount: number;
  newCount: number;
  capped: boolean; // more than MAX_MATCHES sites matched; only the best-ranked are kept
}

export interface StoreAge {
  registeredAt: string | null; // YYYY-MM-DD from the domain registry (RDAP)
  firstArchivedAt: string | null; // YYYY-MM-DD of the first Wayback Machine copy
}

export interface DiscoverRow {
  domain: string;
  word: string;
  rank: number | null; // null = not in today's list
  market: Market;
  foundAt: string;
  isNew: boolean;
  status: 'saved' | 'hidden' | null;
  hasReport: boolean;
  age: StoreAge | null;
}

/** Sites better ranked than this are giants, rarely a small brand worth studying. */
export const GIANT_RANK = 100_000;

/** Mid-size sites from the best rank down, then giants. Sites that left today's list come last. */
export function sortMidSizeFirst(rows: DiscoverRow[]): DiscoverRow[] {
  const group = (r: DiscoverRow) => (r.rank === null ? 2 : r.rank >= GIANT_RANK ? 0 : 1);
  return [...rows].sort((a, b) => group(a) - group(b) || (a.rank ?? 0) - (b.rank ?? 0) || a.domain.localeCompare(b.domain));
}

export interface DiscoverStatus {
  downloadedAt: string | null;
  listId: string | null;
  siteCount: number;
  updating: boolean;
  lastError: string | null;
}

export type DiscoverShow = 'all' | 'new' | 'saved' | 'hidden';

export interface DiscoverFilter {
  show: DiscoverShow;
  market?: Market;
  maxRank?: 100000 | 250000 | 500000;
  order?: 'mid'; // mid-size sites first; default is the most visited first
  offset: number;
}

/** The rows after one site is saved, hidden or reset: the site leaves when this view no longer shows it. */
export function withSiteStatus(rows: DiscoverRow[], domain: string, status: DiscoverRow['status'], show: DiscoverShow): DiscoverRow[] {
  const stays = show === 'saved' || show === 'hidden' ? status === show : status !== 'hidden';
  return stays ? rows.map((r) => (r.domain === domain ? { ...r, status } : r)) : rows.filter((r) => r.domain !== domain);
}

export const MAX_MATCHES = 2000;
export const PAGE_SIZE = 50;

export interface DiscoverWordPreset {
  id: string;
  name: string;
  words: string;
  skip: string;
}

/** Starter consumable niche word lists (>=3 chars each, clean skip lists). */
export const DISCOVER_WORD_PRESETS: DiscoverWordPreset[] = [
  {
    id: 'sleep-magnesium',
    name: 'Sleep & Magnesium',
    words: 'sleep, magnesium, calm, rest, snooze, dream',
    skip: 'mattress, hotel, hostel, resort',
  },
  {
    id: 'gut-probiotics',
    name: 'Gut & Probiotics',
    words: 'probiotic, biome, digest, bloom, bloat, gut',
    skip: 'yogurt, bakery, cafe',
  },
  {
    id: 'pet-mobility',
    name: 'Pet Mobility & Coat',
    words: 'paws, hound, pup, bark, tails, floof',
    skip: 'groomer, boarding, shelter',
  },
  {
    id: 'hair-scalp',
    name: 'Hair & Scalp Serum',
    words: 'scalp, follicular, tress, rosemary, crown, strand',
    skip: 'salon, barber, extensions',
  },
];

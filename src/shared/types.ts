// Types shared by the server and the browser UI.

import type { VoiceKind } from './voice.ts';

export const ITEM_TYPES = ['ad', 'shop', 'product', 'quote'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** A niche id from the user's own niche list (see shared/niches.ts). */
export type Niche = number;

export const AD_PLATFORMS = ['meta', 'tiktok', 'other'] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];

export const AD_FORMATS = ['image', 'video', 'carousel'] as const;
export type AdFormat = (typeof AD_FORMATS)[number];

export const AD_AWARENESS = ['unaware', 'problem', 'solution', 'product', 'most'] as const;
export type AdAwareness = (typeof AD_AWARENESS)[number];

// The six target markets from the spec, ISO alpha-2.
export const MARKETS = ['US', 'GB', 'DE', 'CA', 'AU', 'NZ'] as const;


export interface AdDetails {
  platform?: AdPlatform;
  advertiser?: string;
  adCopy?: string;
  landingUrl?: string;
  cta?: string;
  format?: AdFormat;
  firstSeen?: string; // YYYY-MM-DD
  countries?: string[];
  awareness?: AdAwareness;
  angle?: string;
  persona?: string;
  hookText?: string;
}

export interface ShopDetails {
  domain?: string;
}

export interface ProductDetails {
  shopDomain?: string;
  price?: number;
  currency?: string;
}

/** Where a customer quote was copied from (Customer words page). */
export const QUOTE_SOURCES = ['youtube', 'amazon', 'store', 'reddit', 'email', 'other'] as const;
export type QuoteSource = (typeof QUOTE_SOURCES)[number];
export const QUOTE_SOURCE_LABELS: Record<QuoteSource, string> = {
  youtube: 'YouTube',
  amazon: 'Amazon',
  store: 'Store reviews',
  reddit: 'Reddit',
  email: 'E-mail',
  other: 'Other',
};

export interface QuoteDetails {
  quoteText?: string; // the full cleaned sentence (the title may be cut at 300 characters)
  kinds?: VoiceKind[];
  source?: QuoteSource;
  topic?: string; // product or topic
  quoteKey?: string; // set by the server, used to spot duplicates
}

export type ItemDetails = AdDetails & ShopDetails & ProductDetails & QuoteDetails;

export interface Item {
  id: number;
  type: ItemType;
  title: string;
  url: string | null;
  imageUrl: string | null;
  niche: Niche | null;
  notes: string;
  rating: number | null;
  details: ItemDetails;
  tags: string[];
  folderIds: number[];
  createdAt: string;
  updatedAt: string;
}

export interface ItemInput {
  type: ItemType;
  title?: string;
  url?: string | null;
  imageUrl?: string | null;
  niche?: Niche | null;
  notes?: string;
  rating?: number | null;
  details?: ItemDetails;
  tags?: string[];
  folderIds?: number[];
}

export type ItemPatch = Partial<Omit<ItemInput, 'type'>>;

export interface Folder {
  id: number;
  parentId: number | null;
  name: string;
  archived: boolean;
  createdAt: string;
  itemCount: number; // items directly in this folder
}

export const ITEM_SORTS = ['newest', 'oldest', 'rating', 'title'] as const;
export type ItemSort = (typeof ITEM_SORTS)[number];

export interface ItemFilter {
  folderId?: number; // includes items in sub-folders
  type?: ItemType;
  niche?: Niche | 'none';
  tag?: string;
  q?: string;
  sort?: ItemSort;
  risky?: boolean; // only items whose wording has a health-claim flag
}

export interface TagCount {
  tag: string;
  count: number;
}

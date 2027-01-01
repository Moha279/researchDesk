// Shop lookup types shared by the server and the browser UI.
import type { Niche } from './types.ts';
import type { StoreAge } from './discover.ts';
import type { Scorecard } from './scorecard.ts';
import type { PlatformInfo, ReviewReading } from './reviews.ts';
import type { PolicySummary } from './policies.ts';
import type { FunnelSummary } from './funnels.ts';

export type TechCategory =
  | 'Reviews'
  | 'Email & SMS'
  | 'Subscriptions'
  | 'Bundles & upsells'
  | 'Page builder'
  | 'Affiliate'
  | 'Support'
  | 'Analytics & attribution'
  | 'A/B testing'
  | 'Pop-ups'
  | 'Payments'
  | 'Ad pixel';

export interface TechHit {
  name: string;
  category: TechCategory;
}

export interface Socials {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  youtube?: string;
  pinterest?: string;
}

export interface ShopProduct {
  id: string;
  title: string;
  handle: string;
  url: string;
  imageUrl: string | null;
  productType: string;
  vendor: string;
  price: number | null; // lowest variant price
  compareAtPrice: number | null; // highest compare-at among variants priced at `price`
  available: boolean;
  createdAt: string | null;
  publishedAt: string | null;
  /** Each variant as read from the store (not sent in reports; stored for the price map). */
  variants?: { id: string; title: string; price: number | null; available: boolean }[];
}

export interface RankPoint {
  date: string; // YYYY-MM-DD
  rank: number;
}

export interface MonthCount {
  month: string; // YYYY-MM
  count: number;
}

export type ChangeKind = 'new' | 'removed' | 'price' | 'app_added' | 'app_removed' | 'offer_change' | 'policy_change' | 'funnel_change';

/** Something that changed at a shop between two checks. App changes use the app name as title. */
export interface ProductChange {
  kind: ChangeKind;
  productId: string;
  title: string;
  url: string;
  oldPrice?: number | null;
  newPrice?: number | null;
  detail?: string | null;
}

export interface ShopStats {
  productCount: number;
  newLast30d: number;
  newLast90d: number;
  minPrice: number | null;
  maxPrice: number | null;
  medianPrice: number | null;
  onSaleShare: number | null; // 0..1 of products with compare-at above price
  inStockShare: number | null; // 0..1
}

export interface OfferTier {
  label: string;
  price: number;
  quantity: number | null; // units you get, e.g. "Buy 2 Get 1 Free" = 3
  unitPrice: number | null;
}

/** What a product page offers. Tiers and subscriptions are exact store data; the rest is read from page text. */
export interface ProductOffer {
  productId: string;
  title: string;
  url: string;
  tiers: OfferTier[];
  subscriptions: { label: string; percent: number }[];
  guarantee: { days: number; quote: string } | null;
  freeGift: string | null;
  freeShipping: string | null;
  trial: string | null;
  pack: { count: number; unit: string; quote: string } | null;
  unitPrice: { value: number; unit: string } | null; // one pack's price divided by its pack size
}

export interface OfferSummary {
  readAt: string;
  headline: string;
  products: ProductOffer[];
  unavailableReason: string | null;
}

/** Customer reviews over time for a tracked shop. Growth only counts products present on both days. */
export interface ReviewSeries {
  points: { date: string; value: number }[];
  total: number;
  growth7d: number | null;
  growth30d: number | null;
  setChanged: boolean; // the product set was re-picked after products disappeared
  source: string; // the review platform(s) the counts come from, e.g. "Okendo"
}

export interface ShopReport {
  domain: string;
  url: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  isShopify: boolean;
  myshopifyDomain: string | null;
  theme: string | null;
  currency: string | null; // the store's base currency (product prices are in it)
  country: string | null; // where the store is registered, ISO alpha-2
  socials: Socials;
  tech: TechHit[];
  productsAvailable: boolean; // false for stores that do not publish their product feed
  productsTruncated: boolean; // true when the store has more products than we read
  products: ShopProduct[];
  stats: ShopStats;
  launchesByMonth: MonthCount[]; // last 12 months, oldest first
  ranks: RankPoint[]; // Tranco history, oldest first; empty if not in the top 1M
  changes: ProductChange[]; // vs. the previous check; empty on the first check
  previousCheckAt: string | null;
  checkedAt: string;
  tracked: boolean;
  niche: Niche | null;
  lastError: string | null; // the most recent check failed with this message
  offers: OfferSummary | null; // null until offers are read
  reviews: ReviewSeries | null; // null until a tracked shop's reviews are read
  reviewsUnavailable: string | null; // why reviews can't be read for this store, if known
  policies: PolicySummary | null; // offer & policies card, once read
  funnels?: FunnelSummary | null; // sitemap funnel & landing pages, once read
  age: StoreAge | null; // domain registration / first archive copy, once read
  /** The store's own largest best-seller collection at the last check that read it. */
  bestSellers: { handle: string; title: string; size: number; positions: Record<string, number> } | null;
  bestSellersRead: boolean; // false: never read (not Shopify, robots.txt, or before this feature)
  notes: string[]; // things the user should know (blocked by robots.txt, not Shopify, …)
  /** The user's own store (or the one they plan), marked for the gap finder. */
  mine: boolean;
  /** Momentum score around the hero product (scorecard spec). */
  scorecard: Scorecard;
  /** Review platform found and its latest readings (hero product, store total, Trustpilot). */
  reviewPlatforms: {
    found: PlatformInfo | null;
    hero: ReviewReading | null;
    store: ReviewReading | null;
    trustpilot: ReviewReading | null;
    shapeWarning: boolean;
  };
}

/** A word or two-word phrase showing up in new product names at several shops. */
export interface TrendTerm {
  term: string;
  shops: number;
  products: number;
  previousShops: number; // shops using it in the period before
  rising: boolean;
  examples: { title: string; domain: string; price: number | null; currency: string | null; imageUrl: string | null; url: string }[];
}

/** One archived month of a shop's homepage. */
export interface Snapshot {
  timestamp: string; // archive timestamp, YYYYMMDDhhmmss
  date: string; // YYYY-MM
  title: string | null;
  headline: string | null;
  phrases: string[]; // offer wording found, e.g. "50% off", "free gift"
  archiveUrl: string; // view the archived page
  newPhrases: string[]; // phrases not on the previous month's page
}

export interface HistoryResult {
  snapshots: Snapshot[];
  stoppedEarly: boolean;
  message: string | null;
}

export interface ShopSummary {
  domain: string;
  name: string;
  imageUrl: string | null;
  productCount: number;
  productsAvailable?: boolean;
  latestRank: number | null;
  tracked: boolean;
  checkedAt: string;
}

export interface AdLibraryLinks {
  meta: string;
  tiktok: string;
  google: string | null; // needs a domain
}

export type LookupResult =
  | { kind: 'shop'; report: ShopReport; links: AdLibraryLinks }
  | { kind: 'name'; query: string; links: AdLibraryLinks; matches: ShopSummary[] };

/** True when an image is too wide or too tall to read cleanly inside a square shop avatar. */
export function isWideAvatarLogo(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return true;
  const ratio = width / height;
  return ratio > 1.6 || ratio < 0.625;
}

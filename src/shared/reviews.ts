// Review numbers come only from third-party review platforms (verified reviews spec).
// Reviews, stars and counts written on a brand's own page are claims, never data.

export type ReviewSource = 'okendo' | 'judgeme' | 'trustpilot';

export const SOURCE_LABEL: Record<ReviewSource, string> = { okendo: 'Okendo', judgeme: 'Judge.me', trustpilot: 'Trustpilot' };

/** The review platforms a store's pages load, and the public key each one needs. */
export interface PlatformInfo {
  product: { source: 'okendo' | 'judgeme'; key: string } | null; // Okendo subscriberId / the store's myshopify name
  trustpilot: { unit: string; template: string } | null; // an embedded TrustBox
  unreadable: string[]; // platforms found whose numbers can't be read yet, e.g. ['Yotpo']
  /** When the hero's product page was last read to find the platform (YYYY-MM-DD). */
  probedOn?: string;
  /** Days in a row the product platform gave nothing; after 3 it is forgotten and looked for again. */
  failures?: number;
}

/** One reading from a platform. Shares are 0..1; null when the platform doesn't give them. */
export interface ReviewReading {
  source: ReviewSource;
  count: number;
  rating: number | null;
  fiveShare: number | null;
  lowShare: number | null; // 1–2 stars
  asOf: string | null; // when the platform last updated it (YYYY-MM-DD)
}

export const SHAPE_NOTE = 'Very few low ratings for this many reviews — check them on the platform.';

/** Many reviews with almost no low ratings: worth a look on the platform itself. Information only. */
export function shapeWarning(r: ReviewReading | null): boolean {
  return !!r && r.count >= 200 && r.fiveShare !== null && r.lowShare !== null && r.fiveShare >= 0.97 && r.lowShare < 0.01;
}

export const NO_PLATFORM_NOTE = 'No review platform found — reviews written on the page are not counted.';

/** Formats a review count change cleanly: "+12", "0", or "-5" (never "+-5"). */
export const signedReviews = (n: number): string => `${n > 0 ? '+' : ''}${n.toLocaleString('en')}`;

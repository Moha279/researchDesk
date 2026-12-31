// The user's own niche list (every-niche spec). Ids 1 and 2 are the two original niches.

export interface NicheInfo {
  id: number;
  name: string;
  colour: string;
  tags: string[]; // suggested tags in the item editor
  trendIgnore: string[]; // words every shop in this niche uses; Trends skips them
  healthChecks: boolean; // run the health claim checks for this niche
  position: number;
}

/** New niches take the next colour; a dot click cycles through them. */
export const NICHE_PALETTE = ['#8a5a00', '#2b5c9a', '#2f6f5e', '#8e3a6e', '#b24a1d', '#5b4bb3', '#1d7f8c', '#6b6f6c'];

/** Old fixed niche words, for remembered filters and drafts saved before niches were editable. */
export const LEGACY_NICHE_IDS: Record<string, number> = { health: 1, pets: 2 };

export const NICHE_NAME_MAX = 40;

/** A niche saved in the browser (e.g. the Customer words draft): an old word, a current id, or nothing. */
export function restoreDraftNiche(saved: unknown, list: { id: number }[]): number | null {
  const id = typeof saved === 'string' && saved in LEGACY_NICHE_IDS ? LEGACY_NICHE_IDS[saved] : saved;
  return typeof id === 'number' && list.some((n) => n.id === id) ? id : null;
}

/** A niche filter from a query string: an id, 'none' (no niche), or no filter. */
export function parseNicheParam(raw: string | undefined | null): number | 'none' | undefined {
  if (raw === 'none') return 'none';
  const id = Number(raw);
  return raw && Number.isInteger(id) && id > 0 ? id : undefined;
}

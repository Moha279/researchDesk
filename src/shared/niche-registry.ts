// The user's niche list as loaded in this browser, for labels, colours, tags and claim rules.
// The web app calls setNiches() after loading /api/niches and after every change.
import type { NicheInfo } from './niches.ts';

let current: NicheInfo[] = [];

export const ALL_NICHES_TEXT = 'all my niches';

export function setNiches(list: NicheInfo[]): void {
  current = [...list].sort((a, b) => a.position - b.position || a.id - b.id);
}

export const niches = (): NicheInfo[] => current;

const find = (id: number | null | undefined) => (id == null ? undefined : current.find((n) => n.id === id));

export const nicheName = (id: number | null | undefined): string | null => find(id)?.name ?? null;

export const nicheColour = (id: number | null | undefined): string | null => find(id)?.colour ?? null;

/** Suggested tags for one niche, or for all niches when none is chosen. */
export function nicheTags(id: number | null | undefined): string[] {
  if (id == null) return [...new Set(current.flatMap((n) => n.tags))];
  return find(id)?.tags ?? [];
}

/**
 * A niche choice that still exists: an id that was deleted becomes null ("any" / no niche), but
 * only once the list has loaded (before that it can't be checked, so it is kept).
 */
export function validNiche<T extends number | 'none' | null>(value: T, list: { id: number }[], loaded: boolean): T | null {
  if (typeof value !== 'number' || !loaded) return value;
  return list.some((n) => n.id === value) ? value : null;
}

/** Health claim checks run for niches that want them, and when there is no (known) niche. */
export function nicheHealthChecks(id: number | null | undefined): boolean {
  return find(id)?.healthChecks ?? true;
}

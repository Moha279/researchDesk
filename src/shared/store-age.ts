// The store age badge text (Discover spec: Store age badge).
import type { StoreAge } from './discover.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export interface DiscoverAgeDisplay {
  text: string;
  badge: boolean;
  title: string;
}

export function ageLabel(age: StoreAge, now: Date): { text: string; tone: 'new' | 'neutral'; source: string } | null {
  if (age.registeredAt) {
    const year = age.registeredAt.slice(0, 4);
    if (now.getTime() - Date.parse(age.registeredAt) < YEAR_MS) {
      const month = MONTHS[Number(age.registeredAt.slice(5, 7)) - 1];
      return { text: `New domain · since ${month} ${year}`, tone: 'new', source: 'Domain registry (RDAP)' };
    }
    return { text: `Domain since ${year}`, tone: 'neutral', source: 'Domain registry (RDAP)' };
  }
  if (age.firstArchivedAt) {
    return { text: `Online since ${age.firstArchivedAt.slice(0, 4)} (first archive copy)`, tone: 'neutral', source: 'Wayback Machine' };
  }
  return null;
}

/** Quieter age text for Discover: green badge only for new domains, plain text for older ones. */
export function discoverAgeLabel(age: StoreAge, now: Date): DiscoverAgeDisplay | null {
  const full = ageLabel(age, now);
  if (!full) return null;
  if (full.tone === 'new') {
    return { text: full.text, badge: true, title: `Source: ${full.source}` };
  }
  if (age.registeredAt) {
    return {
      text: `since ${age.registeredAt.slice(0, 4)}`,
      badge: false,
      title: `${full.text} · Source: ${full.source}`,
    };
  }
  if (age.firstArchivedAt) {
    return {
      text: `online since ${age.firstArchivedAt.slice(0, 4)}`,
      badge: false,
      title: `${full.text} · Source: ${full.source}`,
    };
  }
  return null;
}

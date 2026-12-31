// The shops picked for Compare, remembered in this browser only (a convenience, not research data).
const KEY = 'research-desk.compare';
export const COMPARE_MAX = 4;
export const COMPARE_EVENT = 'compare-changed';

export function getCompareList(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((d) => typeof d === 'string').slice(0, COMPARE_MAX) : [];
  } catch {
    return [];
  }
}

function save(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the list just won't be remembered.
  }
  window.dispatchEvent(new Event(COMPARE_EVENT));
}

/** Returns false when the list is already full. */
export function addToCompare(domain: string): boolean {
  const list = getCompareList();
  if (list.includes(domain)) return true;
  if (list.length >= COMPARE_MAX) return false;
  save([...list, domain]);
  return true;
}

export function removeFromCompare(domain: string) {
  save(getCompareList().filter((d) => d !== domain));
}

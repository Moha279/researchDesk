import { useEffect, useState } from 'react';

export const PLAYBOOK_SYNC_EVENT = 'research-desk:playbook-sync';

/**
 * State kept in this browser (filters, sort), under `research-desk:filters:<page>`.
 * `restore` checks a saved value and falls back to defaults for anything unexpected, so an old or
 * damaged value never breaks the page. Private windows or blocked storage just start fresh.
 */
export function useRemembered<T>(page: string, initial: T, restore: (saved: unknown, initial: T) => T): [T, (value: T) => void] {
  const key = `research-desk:filters:${page}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? restore(JSON.parse(raw), initial) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (page === 'playbook') window.dispatchEvent(new Event(PLAYBOOK_SYNC_EVENT));
    } catch {
      // Not kept; the page still works.
    }
  }, [key, page, value]);
  return [value, setValue];
}

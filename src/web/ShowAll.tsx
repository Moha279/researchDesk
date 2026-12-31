import { useState, type ReactNode } from 'react';
import { useI18n } from './i18n.tsx';

/** The first rows of a long list, plus one button for the rest. */
export function useShowAll<T>(rows: T[], limit = 10): { shown: T[]; button: ReactNode } {
  const { bi } = useI18n();
  const [all, setAll] = useState(false);
  return {
    shown: all ? rows : rows.slice(0, limit),
    button: rows.length > limit && (
      <button type="button" className="btn small show-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
        {all ? bi('Show fewer', 'عرض أقل') : bi(`Show all (${rows.length})`, `عرض الكل (${rows.length})`)}
      </button>
    ),
  };
}

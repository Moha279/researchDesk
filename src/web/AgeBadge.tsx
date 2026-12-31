import { localizeAgeLabel } from '../shared/shop-ar.ts';
import type { StoreAge } from '../shared/discover.ts';
import { useI18n } from './i18n.tsx';

/** "New domain · since Mar 2026", "Domain since 2019" or "Online since 2021 (first archive copy)". */
export function AgeBadge({ age }: { age: StoreAge | null }) {
  const { lang } = useI18n();
  const label = localizeAgeLabel(age, new Date(), lang);
  if (!label) return null;
  const title = lang === 'ar' ? `المصدر: ${label.source}` : `Source: ${label.source}`;
  return (
    <span className={`age-badge ${label.tone}`} title={title}>
      {label.text}
    </span>
  );
}

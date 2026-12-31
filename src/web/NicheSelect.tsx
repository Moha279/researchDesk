import type { CSSProperties } from 'react';
import { useI18n } from './i18n.tsx';
import { useNiches } from './niches-context.tsx';
import { nicheColour, nicheName } from '../shared/niche-registry.ts';

const MANAGE = '__manage';

/**
 * A niche dropdown built from the user's niche list. `value` null = the first option (`anyLabel`,
 * e.g. "All niches" in a filter or "—" in a form); 'none' = "No niche" (only when `allowNone`).
 * The last option opens the Niches window.
 */
export function NicheSelect({
  value,
  onChange,
  anyLabel,
  allowNone = false,
  label,
  className,
}: {
  value: number | 'none' | null;
  onChange: (value: number | 'none' | null) => void;
  anyLabel: string;
  allowNone?: boolean;
  label?: string;
  className?: string;
}) {
  const { bi } = useI18n();
  const { list, manage } = useNiches();
  const effectiveLabel = label === undefined || label === 'Niche' ? bi('Niche', 'النيتش') : label;
  const effectiveAnyLabel = anyLabel === 'All niches' ? bi('All niches', 'كل النيتشات') : anyLabel;
  // A saved value whose niche was deleted shows as the first option.
  const shown = value === 'none' || (typeof value === 'number' && list.some((n) => n.id === value)) ? String(value) : '';
  return (
    <select
      className={className}
      aria-label={effectiveLabel}
      title={effectiveLabel}
      value={shown}
      onChange={(e) => {
        const v = e.target.value;
        if (v === MANAGE) return manage();
        onChange(v === '' ? null : v === 'none' ? 'none' : Number(v));
      }}
    >
      <option value="">{effectiveAnyLabel}</option>
      {list.map((n) => (
        <option key={n.id} value={n.id}>
          {n.name}
        </option>
      ))}
      {allowNone && <option value="none">{bi('No niche', 'بدون نيتش')}</option>}
      <option value={MANAGE}>{bi('Manage niches…', 'إدارة النيتشات…')}</option>
    </select>
  );
}

/** The coloured niche label used on cards and lists. */
export function NicheBadge({ id }: { id: number | null }) {
  useNiches(); // re-render when niches are renamed or recoloured
  const name = nicheName(id);
  if (!name) return null;
  const colour = nicheColour(id) ?? '#6b6f6c';
  return (
    <span className="niche" style={{ '--niche-colour': colour } as CSSProperties}>
      {name}
    </span>
  );
}

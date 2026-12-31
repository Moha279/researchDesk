import { useRef, type KeyboardEvent } from 'react';

/** The one tab look: `level={1}` sits under the page title, `level={2}` is the lighter one inside a panel. */
export function PageTabs<K extends string>({
  label,
  tabs,
  value,
  onChange,
  level = 1,
  id,
}: {
  label: string;
  tabs: readonly (readonly [K, string])[];
  value: K;
  onChange: (key: K) => void;
  level?: 1 | 2;
  /** Set it when the content carries `${id}-panel-${key}`, so screen readers can link tab and panel. */
  id?: string;
}) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!tabs.length) return;
    const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    let nextIndex = -1;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + (isRtl ? -1 : 1) + tabs.length) % tabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index + (isRtl ? 1 : -1) + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === -1) return;
    e.preventDefault();
    const nextTab = tabs[nextIndex]!;
    onChange(nextTab[0]);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className={level === 1 ? 'page-tabs' : 'page-tabs sub'} role="tablist" aria-label={label}>
      {tabs.map(([key, text], index) => {
        const selected = value === key;
        return (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            id={id && `${id}-tab-${key}`}
            type="button"
            role="tab"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            aria-controls={id && `${id}-panel-${key}`}
            onKeyDown={(e) => onKeyDown(e, index)}
            onClick={() => onChange(key)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

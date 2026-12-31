import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from './i18n.tsx';

/** A "More" button with the actions that are needed less often. Closes on Escape or a click outside. */
export function MoreMenu({ label, children }: { label?: string; children: ReactNode }) {
  const { bi } = useI18n();
  const buttonLabel = label ?? bi('More', 'المزيد');
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const items = () => [...(panel.current?.querySelectorAll<HTMLElement>('button:not(.help-icon), select, a') ?? [])];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element;
      // A help card opened from this menu is drawn elsewhere on the page, but belongs to it.
      if (!root.current?.contains(t) && !t.closest?.('.help-card')) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    // Up and down change the value inside a select, so they only move between the other items.
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.target instanceof HTMLSelectElement) return;
    e.preventDefault();
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };

  return (
    <div
      ref={root}
      className="menu"
      onKeyDown={onKey}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={trigger} type="button" className="btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {buttonLabel} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={panel} className="menu-list more-list">
          {children}
        </div>
      )}
    </div>
  );
}

import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HELP, type HelpId, type HelpText } from '../shared/help.ts';
import { localizedHelp } from '../shared/help-ar.ts';
import { useI18n } from './i18n.tsx';
import { placeCard } from './help-place.ts';

const OPEN_EVENT = 'help-open';

/** An ⓘ button that opens a short card: what this is, how to read it, a tip (help icons spec). */
export function Help({ id }: { id: HelpId }) {
  const { lang, bi } = useI18n();
  const h: HelpText = localizedHelp(id, lang) ?? HELP[id];
  const key = useId();
  const cardId = `help-${key}`;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== key) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    const onDown = (e: globalThis.MouseEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !card.current?.contains(t)) close();
    };
    window.addEventListener(OPEN_EVENT, onOther);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOther);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, key]);

  // Measure the card once it is drawn (hidden), then place it.
  useLayoutEffect(() => {
    if (!open || !button.current || !card.current) return;
    const r = card.current.getBoundingClientRect();
    setPos(placeCard(button.current.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, r));
  }, [open]);

  // React events bubble through the portal to the icon's parents (a sort button, a link): stop them at the card.
  const stop = (e: MouseEvent) => e.stopPropagation();

  const toggle = (e: MouseEvent) => {
    // The icon can sit inside a sort button or a link: it must not trigger them.
    e.stopPropagation();
    e.preventDefault();
    if (open) {
      setOpen(false);
      return;
    }
    setPos(null);
    setOpen(true);
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: key }));
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="help-icon"
        title={bi('What is this?', 'ما هذا؟')}
        aria-label={bi(`Help: ${h.title}`, `مساعدة: ${h.title}`)}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={toggle}
      >
        i
      </button>
      {open &&
        createPortal(
          <div
            ref={card}
            onClick={stop}
            onMouseDown={stop}
            id={cardId}
            role="dialog"
            aria-label={h.title}
            className="help-card"
            style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
          >
            <strong>{h.title}</strong>
            <p className="help-label">{bi('What it is', 'ما هذا؟')}</p>
            <p>{h.what}</p>
            <p className="help-label">{bi('How to read it', 'كيف تقرأه')}</p>
            <ul>
              {h.read.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {h.tip && (
              <>
                <p className="help-label">{bi('Tip', 'نصيحة')}</p>
                <p>{h.tip}</p>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/** A page title (h1) or section heading (h2) with its help icon. */
export function Heading({
  level,
  help,
  className,
  tabIndex,
  children,
}: {
  level: 1 | 2;
  help: HelpId;
  className?: string;
  tabIndex?: number;
  children: ReactNode;
}) {
  const H = level === 1 ? 'h1' : 'h2';
  return (
    <H className={className} tabIndex={tabIndex}>
      {children}
      <Help id={help} />
    </H>
  );
}

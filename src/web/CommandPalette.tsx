import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { type PaletteCommand, type ShopCommandInput } from '../shared/command-palette.ts';
import { filterLocalizedCommands } from '../shared/command-palette-ar.ts';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onStartTour?: () => void;
}

/** Global Ctrl+K / Cmd+K Quick Jump dialog for Playbook tools, steps, and analyzed shops. */
export function CommandPalette({ open, onClose, onStartTour }: CommandPaletteProps) {
  const { lang, t, bi } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [shops, setShops] = useState<ShopCommandInput[]>([]);
  const modalRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      const prev = openerRef.current;
      openerRef.current = null;
      if (prev && prev.isConnected && !prev.closest('[inert], [aria-hidden="true"]')) {
        prev.focus();
      }
      return;
    }

    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openerRef.current = active && !active.closest('[inert], [aria-hidden="true"]') ? active : null;
    setQuery('');
    setActiveIdx(0);
    window.dispatchEvent(new Event('resize'));

    let alive = true;
    api
      .shops()
      .then((list) => {
        if (!alive) return;
        setShops(
          list.map((s) => ({
            domain: s.domain,
            name: s.name,
            productCount: s.productCount,
            tracked: s.tracked,
          })),
        );
      })
      .catch(() => {
        if (alive) setShops([]);
      });

    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const onWinKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.info-card, .help-card')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onWinKey, true);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onWinKey, true);
    };
  }, [open, onClose]);

  const results = useMemo(() => filterLocalizedCommands(query, shops, lang, 12), [query, shops, lang]);

  useEffect(() => {
    setActiveIdx((idx) => (results.length ? Math.min(idx, results.length - 1) : 0));
  }, [results.length]);

  useEffect(() => {
    if (!open || !results[activeIdx]) return;
    document.getElementById(`palette-opt-${results[activeIdx].id}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx, results]);

  const selectCommand = (cmd: PaletteCommand) => {
    openerRef.current = null;
    onClose();
    if (cmd.action === 'start-tour' && onStartTour) {
      onStartTour();
      return;
    }
    window.location.hash = cmd.href;
  };

  const onModalKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !modalRef.current) return;
    const focusables = Array.from(
      modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!results.length) return;
      e.preventDefault();
      setActiveIdx((idx) => (idx + 1) % results.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (!results.length) return;
      e.preventDefault();
      setActiveIdx((idx) => (idx - 1 + results.length) % results.length);
      return;
    }
    if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      selectCommand(results[activeIdx]);
      return;
    }
    if (e.key === 'Escape') {
      if (document.querySelector('.info-card, .help-card')) return;
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onClose();
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="palette-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="palette-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title')}
        onKeyDown={onModalKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="palette-head">
          <div className="palette-title-row">
            <strong>{t('palette.title')}</strong>
          </div>
          <button type="button" className="btn ghost small" aria-label={t('palette.close')} onClick={onClose}>
            Esc
          </button>
        </div>

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="palette-listbox"
          aria-autocomplete="list"
          className="palette-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIdx(0);
          }}
          onKeyDown={onInputKeyDown}
          placeholder={t('palette.placeholder')}
          aria-label={t('palette.ariaInput')}
          aria-activedescendant={results[activeIdx] ? `palette-opt-${results[activeIdx].id}` : undefined}
        />

        {results.length === 0 ? (
          <p className="palette-empty">
            {t('palette.empty')}
          </p>
        ) : (
          <div id="palette-listbox" className="palette-list" role="listbox" aria-label={bi('Matching tools and shops', 'الأدوات والمتاجر المطابقة')}>
            {results.map((cmd, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={cmd.id}
                  id={`palette-opt-${cmd.id}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={active}
                  className={`palette-item ${active ? 'active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => selectCommand(cmd)}
                >
                  <div className="palette-item-main">
                    <strong>{cmd.title}</strong>
                    <span>{cmd.subtitle}</span>
                  </div>
                  <div className="palette-meta">
                    {cmd.step && <span className="palette-pill step">{t('common.step', { step: cmd.step })}</span>}
                    <span className="palette-pill">{cmd.badge ?? cmd.group}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="palette-foot">
          <span>{t('palette.footerNav')}</span>
          <span>{t('palette.shown', { count: results.length })}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

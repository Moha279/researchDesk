import { useEffect, useRef, useState } from 'react';
import { HELP } from '../shared/help.ts';
import { localizedHelp } from '../shared/help-ar.ts';
import { useFocusTrap } from './focus-trap.ts';
import { useI18n } from './i18n.tsx';

/**
 * Copies text made on click. If the browser refuses, shows the text in a box to copy by hand.
 * `doneLabel` is shown for a moment after copying.
 */
export function CopyButton({
  label,
  doneLabel,
  text,
  className = 'btn',
  disabled,
  title,
}: {
  label: string;
  doneLabel?: string;
  text: () => string;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const { lang, bi } = useI18n();
  const effectiveDoneLabel = doneLabel ?? bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude');
  const askClaudeHelp = localizedHelp('ask-claude', lang) ?? HELP['ask-claude'];
  const isAskClaude =
    label === 'Copy question for Claude' ||
    label === 'نسخ سؤال إلى Claude';
  const buttonTitle = title ?? (isAskClaude ? `${askClaudeHelp.what} ${askClaudeHelp.read[0]}` : undefined);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, fallback !== null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (fallback === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setFallback(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [fallback]);

  const copy = async () => {
    const value = text();
    try {
      await navigator.clipboard.writeText(value);
      if (!mountedRef.current) return;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setCopied(true);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, 2500);
    } catch {
      if (mountedRef.current) setFallback(value);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={copy} disabled={disabled} title={buttonTitle}>
        {copied ? effectiveDoneLabel : label}
      </button>
      {fallback !== null && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setFallback(null)}>
          <div ref={dialogRef} className="dialog copy-dialog" role="dialog" aria-modal="true" aria-label={bi('Copy this text', 'انسخ هذا النص')} tabIndex={-1}>
            <header className="dialog-head">
              <h2 id="copy-dialog-title">{bi('Copy this text', 'انسخ هذا النص')}</h2>
              <button type="button" className="btn ghost" onClick={() => setFallback(null)} aria-label={bi('Close', 'إغلاق')}>
                ✕
              </button>
            </header>
            <div className="dialog-body">
              <p className="muted">{bi('Your browser blocked automatic copying. Select all and copy (Ctrl+A, then Ctrl+C).', 'منع المتصفح النسخ التلقائي. حدّد الكل وانسخه (Ctrl+A ثم Ctrl+C).')}</p>
              <textarea ref={area} readOnly value={fallback} rows={16} onFocus={(e) => e.currentTarget.select()} />
            </div>
            <footer className="dialog-foot">
              <span className="spacer" />
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  area.current?.focus();
                  area.current?.select();
                }}
              >
                {bi('Select all', 'تحديد الكل')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}

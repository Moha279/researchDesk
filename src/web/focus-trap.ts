import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Saves/restores opener focus and traps Tab / Shift+Tab inside an open modal dialog. */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, active: boolean): void {
  const openerRef = useRef<HTMLElement | null>(null);
  const wasActiveRef = useRef(false);

  // Capture opener focus before commit so React's autoFocus inside the modal cannot overwrite it.
  if (active && !wasActiveRef.current) {
    wasActiveRef.current = true;
    const el = typeof document !== 'undefined' ? document.activeElement : null;
    openerRef.current =
      el instanceof HTMLElement && (!containerRef.current || !containerRef.current.contains(el))
        ? el
        : null;
  } else if (!active && wasActiveRef.current) {
    wasActiveRef.current = false;
    openerRef.current = null;
  }

  useEffect(() => {
    if (!active) return;
    const prev = openerRef.current;
    const getFocusable = () => {
      const el = containerRef.current;
      if (!el) return [];
      return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null || node === document.activeElement,
      );
    };
    const raf = requestAnimationFrame(() => {
      const el = containerRef.current;
      if (!el || el.contains(document.activeElement)) return;
      const items = getFocusable();
      (items[0] ?? el).focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = containerRef.current;
      if (!el) return;
      const items = getFocusable();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!current || !el.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
      if (prev && prev.isConnected && !prev.closest('[inert], [aria-hidden="true"]')) {
        prev.focus();
      }
    };
  }, [containerRef, active]);
}

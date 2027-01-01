import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildSpotlightRect,
  clampTourIndex,
  pickTourSelector,
  placeTourCard,
  TOUR_STOPS,
  type Rect,
} from '../shared/guided-tour.ts';
import { useI18n } from './i18n.tsx';
import type { TranslationKey } from '../shared/i18n.ts';

interface GuidedTourProps {
  open: boolean;
  onClose: (completed: boolean) => void;
}

/** Interactive 5-stop spotlight walkthrough highlighting core Research Desk beginner navigation. */
export function GuidedTour({ open, onClose }: GuidedTourProps) {
  const { lang, t, bi } = useI18n();
  const [stepIdx, setStepIdx] = useState(0);
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 900px)').matches,
  );
  const [spotlight, setSpotlight] = useState<Rect | null>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number } | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const navigatedRef = useRef(false);

  const safeIdx = clampTourIndex(stepIdx, TOUR_STOPS.length);
  const stop = TOUR_STOPS[safeIdx]!;
  const isLast = safeIdx === TOUR_STOPS.length - 1;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 900px)');
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const finishStop = useCallback(() => {
    if (stop.ctaHref) {
      navigatedRef.current = true;
      onClose(true);
      window.location.hash = stop.ctaHref;
      return;
    }
    onClose(true);
  }, [stop, onClose]);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      setSpotlight(null);
      setCardPos(null);
      const prev = openerRef.current;
      openerRef.current = null;
      const didNavigate = navigatedRef.current;
      navigatedRef.current = false;
      if (!didNavigate && prev && prev.isConnected && !prev.closest('[inert], [aria-hidden="true"]')) {
        prev.focus();
      }
      return;
    }

    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openerRef.current = active && !active.closest('[inert], [aria-hidden="true"]') ? active : null;
    navigatedRef.current = false;
    setStepIdx(0);
    setSpotlight(null);
    setCardPos(null);
    window.dispatchEvent(new Event('resize'));

    const raf = requestAnimationFrame(() => nextBtnRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (cardRef.current && !cardRef.current.contains(document.activeElement)) {
      nextBtnRef.current?.focus();
    }
  }, [open, safeIdx]);

  useEffect(() => {
    if (!open) return;

    const measure = () => {
      const view = { width: window.innerWidth, height: window.innerHeight };
      const cardRect = cardRef.current?.getBoundingClientRect();
      const cardSize =
        cardRect && cardRect.width > 0 && cardRect.height > 0
          ? { width: cardRect.width, height: cardRect.height }
          : { width: Math.min(360, Math.max(240, view.width - 24)), height: 240 };

      const selector = pickTourSelector(stop, isNarrow);
      const target = document.querySelector<HTMLElement>(selector);
      const targetRect = target?.getBoundingClientRect();
      if (targetRect && targetRect.width > 0 && targetRect.height > 0) {
        const nextSpot = buildSpotlightRect(
          { left: targetRect.left, top: targetRect.top, width: targetRect.width, height: targetRect.height },
          view,
          6,
        );
        setSpotlight(nextSpot);
        setCardPos(placeTourCard(nextSpot, view, cardSize));
      } else {
        setSpotlight(null);
        setCardPos(placeTourCard(null, view, cardSize));
      }
    };

    const selector = pickTourSelector(stop, isNarrow);
    const el = document.querySelector<HTMLElement>(selector);
    el?.scrollIntoView({ behavior: 'auto', block: 'center' });

    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, stop, isNarrow]);

  useEffect(() => {
    if (!open) return;
    const onWinKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose(false);
        return;
      }
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && cardRef.current) {
        const focusables = Array.from(
          cardRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
        );
        if (!focusables.length) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        e.preventDefault();
        if (!active || !focusables.includes(active)) {
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          last.focus();
        } else if (!e.shiftKey && active === last) {
          first.focus();
        } else {
          const idx = focusables.indexOf(active);
          const next = focusables[(idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length]!;
          next.focus();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const forwardKey = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
      const backKey = lang === 'ar' ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === forwardKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isLast) finishStop();
        else setStepIdx((i) => clampTourIndex(i + 1, TOUR_STOPS.length));
        return;
      }
      if (e.key === backKey && safeIdx > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setStepIdx((i) => clampTourIndex(i - 1, TOUR_STOPS.length));
      }
    };
    window.addEventListener('keydown', onWinKey, true);
    return () => window.removeEventListener('keydown', onWinKey, true);
  }, [open, isLast, safeIdx, lang, finishStop, onClose]);

  if (!open) return null;

  return createPortal(
    <>
      <div
        className={`tour-click-shield ${spotlight ? '' : 'dimmed'}`}
        onClick={() => onClose(false)}
        aria-hidden="true"
      />
      {spotlight && (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            left: spotlight.left,
            top: spotlight.top,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      )}
      <div
        ref={cardRef}
        tabIndex={-1}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-label={t('tour.aria')}
        onClick={(e) => e.stopPropagation()}
        style={cardPos ? { left: cardPos.left, top: cardPos.top } : { left: 16, top: 16, visibility: 'hidden' }}
      >
        <div className="tour-head">
          <span className="tour-badge">{t('tour.stopOf', { step: stop.step, total: TOUR_STOPS.length })}</span>
          <button type="button" className="info-close" aria-label={t('tour.close')} onClick={() => onClose(false)}>
            ×
          </button>
        </div>
        <strong className="tour-title">{t(`tour.${stop.step}.title` as TranslationKey)}</strong>
        <p className="tour-body">{t(`tour.${stop.step}.body` as TranslationKey)}</p>
        <p className="tour-tip">{t(`tour.${stop.step}.tip` as TranslationKey)}</p>

        <div className="tour-dots" role="group" aria-label={bi('Tour stops', 'خطوات الجولة')}>
          {TOUR_STOPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`tour-dot ${idx === safeIdx ? 'active' : ''}`}
              aria-label={bi(`Go to tour step ${s.step}`, `الانتقال إلى خطوة الجولة ${s.step}`)}
              aria-current={idx === safeIdx ? 'step' : undefined}
              onClick={() => setStepIdx(idx)}
            />
          ))}
        </div>

        <div className="tour-actions">
          <button type="button" className="btn ghost small" onClick={() => onClose(false)}>
            {t('tour.skip')}
          </button>
          <div className="tour-actions-right">
            {safeIdx > 0 && (
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setStepIdx((i) => clampTourIndex(i - 1, TOUR_STOPS.length))}
              >
                <span className="dir-flip" aria-hidden="true">←</span> {t('tour.back')}
              </button>
            )}
            <button
              ref={nextBtnRef}
              type="button"
              className="btn primary small"
              onClick={() => {
                if (isLast) finishStop();
                else setStepIdx((i) => clampTourIndex(i + 1, TOUR_STOPS.length));
              }}
            >
              {isLast ? t('tour.finish') : <>{t('tour.next')} <span className="dir-flip" aria-hidden="true">→</span></>}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

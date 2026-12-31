import { useEffect, useMemo, useState } from 'react';
import { pickNextMove } from '../shared/command-palette.ts';
import { buildPlaybookStages, DEFAULT_MARKET_ANSWERS, type PlaybookStage } from '../shared/market-card.ts';
import { restorePlaybookState, type PlaybookState } from '../shared/remembered-shapes.ts';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import type { TranslationKey } from '../shared/i18n.ts';
import { PLAYBOOK_SYNC_EVENT } from './remembered.ts';

const DEFAULT_PLAYBOOK: PlaybookState = {
  answers: DEFAULT_MARKET_ANSWERS,
  lockedMarket: null,
  budgetTier: 'lean',
  experience: 'beginner',
  keyword: '',
  checkedStages: [],
};

interface Counts {
  shopsCount: number;
  trackedCount: number;
  hasMyStore: boolean;
  quotesCount: number;
  adsCount: number;
}

let cachedCounts: Counts | null = null;
let cacheEpoch = 0;
let inflightCounts: { epoch: number; promise: Promise<Counts> } | null = null;

function loadWorkspaceCounts(): Promise<Counts> {
  if (cachedCounts) return Promise.resolve(cachedCounts);
  const epoch = cacheEpoch;
  if (!inflightCounts || inflightCounts.epoch !== epoch) {
    const promise = Promise.all([
      api.shops().catch(() => []),
      api.gaps({ niche: null, inStock: false }).catch(() => null),
      api.items({ type: 'quote' }).catch(() => []),
      api.items({ type: 'ad' }).catch(() => []),
    ])
      .then(([shops, gaps, quotes, ads]) => {
        const next: Counts = {
          shopsCount: shops.length,
          trackedCount: shops.filter((s) => s.tracked).length,
          hasMyStore: Boolean(gaps?.mineDomain),
          quotesCount: quotes.length,
          adsCount: ads.length,
        };
        if (epoch === cacheEpoch) cachedCounts = next;
        return next;
      })
      .finally(() => {
        if (inflightCounts?.promise === promise) inflightCounts = null;
      });
    inflightCounts = { epoch, promise };
  }
  return inflightCounts.promise;
}

export function invalidateStepTrailCache() {
  cacheEpoch++;
  cachedCounts = null;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PLAYBOOK_SYNC_EVENT));
}

function readPlaybookFromStorage(): PlaybookState {
  try {
    const raw = localStorage.getItem('research-desk:filters:playbook');
    return raw ? restorePlaybookState(JSON.parse(raw), DEFAULT_PLAYBOOK) : DEFAULT_PLAYBOOK;
  } catch {
    return DEFAULT_PLAYBOOK;
  }
}

const EMPTY_COUNTS: Counts = {
  shopsCount: 0,
  trackedCount: 0,
  hasMyStore: false,
  quotesCount: 0,
  adsCount: 0,
};

/** Shared live Brand Playbook progress hook synced with workspace counts and local storage. */
export function usePlaybookProgress() {
  const [saved, setSaved] = useState<PlaybookState>(readPlaybookFromStorage);
  const [counts, setCounts] = useState<Counts | null>(cachedCounts);

  useEffect(() => {
    let alive = true;
    const sync = () => {
      if (!alive) return;
      setSaved(readPlaybookFromStorage());
      void loadWorkspaceCounts().then((c) => {
        if (alive) setCounts(c);
      });
    };
    sync();
    window.addEventListener(PLAYBOOK_SYNC_EVENT, sync);
    return () => {
      alive = false;
      window.removeEventListener(PLAYBOOK_SYNC_EVENT, sync);
    };
  }, []);

  const stages = useMemo(
    () =>
      buildPlaybookStages({
        lockedMarket: saved.lockedMarket,
        ...(counts ?? EMPTY_COUNTS),
        checkedStages: saved.checkedStages,
      }),
    [counts, saved.lockedMarket, saved.checkedStages],
  );

  const doneSteps = useMemo(
    () => new Set(stages.filter((s) => s.status === 'done').map((s) => s.step)),
    [stages],
  );

  const nextMove = useMemo(() => pickNextMove(stages), [stages]);

  return { saved, counts, stages, doneSteps, nextMove };
}

/** Steps done out of 7 and the first step that is not done yet. Shown only on the Playbook. */
export function StepTrail({ stages, onOpenStep }: { stages: PlaybookStage[]; onOpenStep: (step: number) => void }) {
  const { t } = useI18n();
  const next = pickNextMove(stages);

  return (
    <nav className="step-trail" aria-label={t('trail.aria')}>
      <strong>{t('trail.doneCount', { done: next.doneCount, total: next.totalCount })}</strong>
      <span className="step-trail-bar" aria-hidden="true">
        {stages.map((s, i) => (
          <span key={s.step} className={i < next.doneCount ? 'done' : ''} />
        ))}
      </span>
      {!next.allDone && (
        <span className="step-trail-next">
          {t('trail.next')}{' '}
          <button type="button" className="link-button" onClick={() => onOpenStep(next.step)}>
            {t(`playbook.stage.${next.step}` as TranslationKey)}
          </button>
        </span>
      )}
    </nav>
  );
}

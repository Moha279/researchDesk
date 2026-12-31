import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useI18n } from './i18n.tsx';
import { PageTabs } from './PageTabs.tsx';
import { PlaybookLaunchTab, type CreatorUtmContext } from './PlaybookLaunchTab.tsx';
import { PlaybookRoadmapTab } from './PlaybookRoadmapTab.tsx';
import { PlaybookSourcingTab, type SupplierMessageContext } from './PlaybookSourcingTab.tsx';
import { PlaybookTasksTab, type NewTaskDraft } from './PlaybookTasksTab.tsx';
import { PLAYBOOK_SYNC_EVENT, useRemembered } from './remembered.ts';
import { navigate, type PlaybookTab } from './route.ts';
import { StepTrail } from './StepTrail.tsx';
import { evaluateCreativeMatrix } from '../shared/creative-matrix.ts';
import type { DossierInput } from '../shared/dossier.ts';
import { evaluateLaunchReadiness } from '../shared/launch-brief.ts';
import {
  buildPlaybookStages,
  DEFAULT_MARKET_ANSWERS,
  hasMarketAnswer,
  playbookPrompt,
  recommendEntryPath,
  recommendMarket,
  type LaunchMarketCode,
} from '../shared/market-card.ts';
import { DEFAULT_HERO_CANDIDATE, sameHeroCandidate, type HeroCandidateInput } from '../shared/product-gate.ts';
import {
  restoreDossierState,
  restoreHeroCandidatesState,
  restorePlaybookState,
  restoreSourcingState,
  restoreTaskSquareState,
  type PlaybookState,
  type SourcingState,
} from '../shared/remembered-shapes.ts';
import { DEFAULT_SOURCING_INPUT, evaluateFactoryGate, evaluateSourcingPlan } from '../shared/sourcing.ts';
import { DEFAULT_LAUNCH_TASKS, type LaunchTask } from '../shared/task-square.ts';
import type { Item } from '../shared/types.ts';

function isDefaultHeroEntry(id: string, c: HeroCandidateInput): boolean {
  return id === 'c1' && sameHeroCandidate(c, DEFAULT_HERO_CANDIDATE);
}

function readSavedHeroCandidates(): HeroCandidateInput[] {
  try {
    const raw = localStorage.getItem('research-desk:filters:hero-candidates');
    if (!raw) return [];
    return restoreHeroCandidatesState(JSON.parse(raw), [])
      .filter((e) => !isDefaultHeroEntry(e.id, e.candidate))
      .map((e) => e.candidate);
  } catch {
    return [];
  }
}

function readSavedDossier(): DossierInput | null {
  try {
    const raw = localStorage.getItem('research-desk:filters:dossier');
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return restoreDossierState(parsed);
  } catch {
    return null;
  }
}

const DEFAULT_SOURCING_STATE: SourcingState = {
  input: DEFAULT_SOURCING_INPUT,
  checkedFactoryIds: [],
  checkedLaunchIds: [],
};

const DEFAULTS: PlaybookState = {
  answers: DEFAULT_MARKET_ANSWERS,
  lockedMarket: null,
  budgetTier: 'lean',
  experience: 'beginner',
  keyword: '',
  checkedStages: [],
};

/**
 * Brand Playbook (#/playbook): guided 7-stage launch checklist, 4-Question Market Card Wizard,
 * 40/60 Sourcing Gate, Pre-Launch/Retention, and Eisenhower Weekly Task Square.
 */
export function PlaybookView({ initialTab = 'roadmap' }: { initialTab?: PlaybookTab }) {
  const { lang, t, bi } = useI18n();
  const [tab, setTab] = useState<PlaybookTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const pickTab = (next: PlaybookTab) => {
    setTab(next);
    navigate({ view: 'playbook', tab: next });
  };
  const [state, setState] = useRemembered<PlaybookState>('playbook', DEFAULTS, restorePlaybookState);
  const [sourcing, setSourcing] = useRemembered<SourcingState>('sourcing', DEFAULT_SOURCING_STATE, restoreSourcingState);
  const [tasks, setTasks] = useRemembered<LaunchTask[]>('task-square', DEFAULT_LAUNCH_TASKS, restoreTaskSquareState);
  const [showFactoryGate, setShowFactoryGate] = useState(false);
  const [msgCtx, setMsgCtx] = useState<SupplierMessageContext>({
    brandName: 'My Brand',
    productName: 'Magnesium Sleep Complex',
    targetMoq: 500,
    specs: '60 veg capsules, amber bottle, tamper induction seal',
  });
  const [utmCtx, setUtmCtx] = useState<CreatorUtmContext>({
    storeUrl: 'https://yourbrand.com/products/hero',
    handle: '@creator_handle',
    code: 'WELCOME20',
    discountPercent: 20,
  });
  const [newTask, setNewTask] = useState<NewTaskDraft>({ title: '', important: true, urgent: false });
  const [showEntryPath, setShowEntryPath] = useState(false);
  const [showGates, setShowGates] = useState(false);
  const [openStages, setOpenStages] = useState<Set<number>>(() => new Set([state.lockedMarket ? 2 : 1]));
  const userToggledStagesRef = useRef(false);
  const [countsLoaded, setCountsLoaded] = useState(false);
  const [counts, setCounts] = useState({
    shopsCount: 0,
    trackedCount: 0,
    hasMyStore: false,
    quotesCount: 0,
    adsCount: 0,
  });
  const [adItems, setAdItems] = useState<Item[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.shops().catch(() => []),
      api.gaps({ niche: null, inStock: false }).catch(() => null),
      api.items({ type: 'quote' }).catch(() => []),
      api.items({ type: 'ad' }).catch(() => []),
    ]).then(([shops, gaps, quotes, ads]) => {
      if (!active) return;
      setAdItems(ads);
      setCounts({
        shopsCount: shops.length,
        trackedCount: shops.filter((s) => s.tracked).length,
        hasMyStore: Boolean(gaps?.mineDomain),
        quotesCount: quotes.length,
        adsCount: ads.length,
      });
      setCountsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const rec = useMemo(() => recommendMarket(state.answers), [state.answers]);
  // "None of these" is an answer too, but only until a question is ticked, so it is not saved.
  const [noneFits, setNoneFits] = useState(false);
  const marketAnswered = hasMarketAnswer(state.answers) || noneFits;
  const activeMarket = state.lockedMarket ?? rec.market;
  const entryPath = useMemo(
    () =>
      recommendEntryPath({
        targetMarket: activeMarket,
        budgetTier: state.budgetTier,
        experience: state.experience,
      }),
    [activeMarket, state.budgetTier, state.experience],
  );
  const stages = useMemo(
    () =>
      buildPlaybookStages({
        lockedMarket: state.lockedMarket,
        ...counts,
        checkedStages: state.checkedStages,
      }),
    [state.lockedMarket, state.checkedStages, counts],
  );
  const nextStage = stages.find((s) => s.status === 'next') ?? stages.find((s) => s.status !== 'done') ?? null;
  useEffect(() => {
    if (!countsLoaded || userToggledStagesRef.current) return;
    setOpenStages(new Set(nextStage ? [nextStage.step] : []));
  }, [countsLoaded, nextStage?.step]);
  const sourcingPlan = useMemo(() => evaluateSourcingPlan(sourcing.input), [sourcing.input]);
  const factoryGate = useMemo(() => evaluateFactoryGate(sourcing.checkedFactoryIds), [sourcing.checkedFactoryIds]);
  const creativeSummary = useMemo(() => evaluateCreativeMatrix(adItems, state.keyword), [adItems, state.keyword]);
  const [savedCandidates, setSavedCandidates] = useState<HeroCandidateInput[]>(readSavedHeroCandidates);
  const [savedDossier, setSavedDossier] = useState<DossierInput | null>(readSavedDossier);

  useEffect(() => {
    const syncLocal = () => {
      setSavedCandidates(readSavedHeroCandidates());
      setSavedDossier(readSavedDossier());
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === null ||
        e.key === 'research-desk:filters:hero-candidates' ||
        e.key === 'research-desk:filters:dossier'
      ) {
        syncLocal();
      }
    };
    window.addEventListener(PLAYBOOK_SYNC_EVENT, syncLocal);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PLAYBOOK_SYNC_EVENT, syncLocal);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const readinessInput = useMemo(
    () => ({
      lockedMarket: state.lockedMarket,
      recommendedMarket: marketAnswered ? rec.market : null,
      entryPathHeadline: entryPath.headline,
      stages,
      candidates: savedCandidates,
      dossier: savedDossier,
      creativeSummary,
      sourcingPlan,
      factoryGate,
      checkedLaunchIds: sourcing.checkedLaunchIds,
      tasks,
      counts,
    }),
    [
      state.lockedMarket,
      marketAnswered,
      rec.market,
      entryPath.headline,
      stages,
      savedCandidates,
      savedDossier,
      creativeSummary,
      sourcingPlan,
      factoryGate,
      sourcing.checkedLaunchIds,
      tasks,
      counts,
    ],
  );
  const readiness = useMemo(() => evaluateLaunchReadiness(readinessInput), [readinessInput]);

  const toggleCheck = (bucket: 'checkedFactoryIds' | 'checkedLaunchIds', id: string) => {
    const cur = sourcing[bucket];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setSourcing({ ...sourcing, [bucket]: next });
  };

  /** Shows one step of the list, from any tab. */
  const openStep = (step: number) => {
    userToggledStagesRef.current = true;
    if (tab !== 'roadmap') pickTab('roadmap');
    setOpenStages(new Set([step]));
    window.setTimeout(() => document.getElementById(`step-${step}`)?.scrollIntoView({ block: 'nearest' }), 0);
  };

  const toggleStageOpen = (step: number) => {
    userToggledStagesRef.current = true;
    setOpenStages((prev) => {
      const next = new Set(prev);
      if (next.has(step)) next.delete(step);
      else next.add(step);
      return next;
    });
  };

  const toggleStage = (step: number) => {
    userToggledStagesRef.current = true;
    const has = state.checkedStages.includes(step);
    const next = has ? state.checkedStages.filter((n) => n !== step) : [...state.checkedStages, step];
    setState({ ...state, checkedStages: next });
    if (!has) {
      const nextUnfinished =
        stages.find((s) => s.step > step && s.status !== 'done')?.step ??
        stages.find((s) => s.step !== step && s.status !== 'done')?.step ??
        null;
      setOpenStages((prev) => {
        const updated = new Set(prev);
        updated.delete(step);
        if (nextUnfinished !== null) updated.add(nextUnfinished);
        return updated;
      });
    } else {
      setOpenStages((prev) => new Set(prev).add(step));
    }
  };

  const lockMarket = (market: LaunchMarketCode) => {
    userToggledStagesRef.current = true;
    setState({ ...state, lockedMarket: market });
    const nextAfterMarket = stages.find((s) => s.step > 1 && s.status !== 'done')?.step ?? null;
    setOpenStages(new Set(nextAfterMarket !== null ? [nextAfterMarket] : []));
  };

  const openGate = (gate: (typeof readiness.gates)[number]) => {
    if (gate.id === 'market') openStep(1);
    else if (gate.href === '#/playbook/sourcing') pickTab('sourcing');
    else if (gate.href === '#/playbook/launch') pickTab('launch');
    else window.location.hash = gate.href;
  };

  return (
    <main className="main playbook-page">
      <header className="toolbar">
        <div className="toolbar-row spread playbook-title-row">
          <Heading level={1} help="playbook-page" className="title">
            {t('playbook.title')}
          </Heading>
          <MoreMenu>
            <div className="more-title">
              {bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
            </div>
            <CopyButton
              label={bi('My launch plan', 'خطة إطلاقي')}
              doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
              title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude.' : undefined}
              text={() =>
                playbookPrompt({
                  recommendation: marketAnswered ? rec : null,
                  entryPath,
                  lockedMarket: state.lockedMarket,
                  stages,
                  keyword: state.keyword,
                })
              }
            />
          </MoreMenu>
        </div>
        <PageTabs
          id="playbook"
          label={bi('Playbook sections', 'أقسام دليل الإطلاق')}
          tabs={[
            ['roadmap', t('playbook.tab.roadmap')],
            ['sourcing', t('playbook.tab.sourcing')],
            ['launch', t('playbook.tab.launch')],
            ['tasks', t('playbook.tab.tasks')],
          ]}
          value={tab}
          onChange={pickTab}
        />
      </header>

      <StepTrail stages={stages} onOpenStep={openStep} />

      <div id={`playbook-panel-${tab}`} role="tabpanel" aria-labelledby={`playbook-tab-${tab}`}>
        {tab === 'sourcing' ? (
          <PlaybookSourcingTab
            sourcing={sourcing}
            setSourcing={setSourcing}
            sourcingPlan={sourcingPlan}
            factoryGate={factoryGate}
            onToggleFactoryId={(id) => toggleCheck('checkedFactoryIds', id)}
            showFactoryGate={showFactoryGate}
            onToggleFactoryGate={() => setShowFactoryGate((v) => !v)}
            msgCtx={msgCtx}
            setMsgCtx={setMsgCtx}
          />
        ) : tab === 'launch' ? (
          <PlaybookLaunchTab
            checkedLaunchIds={sourcing.checkedLaunchIds}
            onToggleLaunchId={(id) => toggleCheck('checkedLaunchIds', id)}
            utmCtx={utmCtx}
            setUtmCtx={setUtmCtx}
          />
        ) : tab === 'tasks' ? (
          <PlaybookTasksTab
            tasks={tasks}
            setTasks={setTasks}
            newTask={newTask}
            setNewTask={setNewTask}
          />
        ) : (
          <PlaybookRoadmapTab
            state={state}
            setState={setState}
            rec={rec}
            noneFits={noneFits}
            setNoneFits={setNoneFits}
            marketAnswered={marketAnswered}
            activeMarket={activeMarket}
            entryPath={entryPath}
            stages={stages}
            countsLoaded={countsLoaded}
            openStages={openStages}
            onToggleStageOpen={toggleStageOpen}
            onToggleStage={toggleStage}
            onLockMarket={lockMarket}
            showEntryPath={showEntryPath}
            onToggleEntryPath={() => setShowEntryPath((v) => !v)}
            showGates={showGates}
            onToggleGates={() => setShowGates((v) => !v)}
            readinessInput={readinessInput}
            readiness={readiness}
            onOpenGate={openGate}
          />
        )}
      </div>
    </main>
  );
}

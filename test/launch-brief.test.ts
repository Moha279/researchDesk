import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLaunchAuditPrompt,
  buildLaunchBriefMarkdown,
  evaluateLaunchReadiness,
} from '../src/shared/launch-brief.ts';
import { evaluateCreativeMatrix } from '../src/shared/creative-matrix.ts';
import { DEFAULT_DOSSIER, type DossierInput } from '../src/shared/dossier.ts';
import { buildPlaybookStages } from '../src/shared/market-card.ts';
import { DEFAULT_HERO_CANDIDATE, type HeroCandidateInput } from '../src/shared/product-gate.ts';
import {
  DEFAULT_SOURCING_INPUT,
  evaluateFactoryGate,
  evaluateSourcingPlan,
  FACTORY_GATE_ITEMS,
  PRELAUNCH_TEST_STEPS,
} from '../src/shared/sourcing.ts';
import type { LaunchTask } from '../src/shared/task-square.ts';
import type { AdAwareness, AdFormat, Item } from '../src/shared/types.ts';
import { hrefFor, parseHash } from '../src/web/route.ts';

function makeAd(id: number, format: AdFormat, awareness: AdAwareness): Item {
  return {
    id,
    type: 'ad',
    title: `Ad ${id}`,
    url: null,
    imageUrl: null,
    niche: null,
    notes: '',
    rating: null,
    details: { format, awareness },
    tags: [],
    folderIds: [],
    createdAt: '2026-12-12T00:00:00Z',
    updatedAt: '2026-12-12T00:00:00Z',
  };
}

function makeLaunchBatchAds(): Item[] {
  return [
    makeAd(1, 'video', 'problem'),
    makeAd(2, 'video', 'problem'),
    makeAd(3, 'video', 'problem'),
    makeAd(4, 'video', 'problem'),
    makeAd(5, 'video', 'solution'),
    makeAd(6, 'video', 'unaware'),
    makeAd(7, 'image', 'problem'),
    makeAd(8, 'image', 'problem'),
    makeAd(9, 'image', 'problem'),
    makeAd(10, 'carousel', 'solution'),
    makeAd(11, 'image', 'solution'),
    makeAd(12, 'image', 'unaware'),
  ];
}

function passingDossier(): DossierInput {
  return {
    ...DEFAULT_DOSSIER,
    brandName: 'RestRoot',
    competitorName: 'CalmCo',
    targetAwareness: 2,
    surfaceDesire: 'Sleep 7 hours cleanly',
    deepDesire: 'Wake up focused without morning grogginess',
    usp: 'Synergistic L-theanine + magnesium glycinate evening blend',
    failedSolutionsWhy: 'Single-form melatonin triggers 3am rebound wakeups',
    rootMechanism: 'Dual-pathway GABA + magnesium bisglycinate calm without melatonin',
    positioningStatement:
      'For light sleepers who wake up wired at 3am, RestRoot delivers non-habit mineral calm via dual-pathway magnesium without morning grogginess.',
    avatars: [
      {
        id: 'a1',
        role: 'self-buyer',
        label: 'Stressed Founder',
        who: 'Busy parent 32-48',
        painTrigger: 'Waking at 3am staring at ceiling',
        failedPastSolutions: 'Cheap melatonin gummies',
        objection: 'Will this make me sleepy at work?',
        desiredOutcome: 'Deep rest and clear 7am focus',
      },
      {
        id: 'a2',
        role: 'caregiver-gift',
        label: 'Caring Partner',
        who: 'Spouse buying for restless partner',
        painTrigger: 'Partner tossing and turning nightly',
        failedPastSolutions: 'Herbal tea bags',
        objection: 'Hard to tell real active doses',
        desiredOutcome: 'Quiet nights for both partners',
      },
    ],
  };
}

test('fresh workspace returns stop verdict, valid route hrefs, and low score', () => {
  const counts = { shopsCount: 0, trackedCount: 0, hasMyStore: false, quotesCount: 0, adsCount: 0 };
  const report = evaluateLaunchReadiness({
    lockedMarket: null,
    recommendedMarket: 'US',
    entryPathHeadline: 'Lock 1 country first',
    stages: buildPlaybookStages({ lockedMarket: null, ...counts, checkedStages: [] }),
    candidates: [],
    dossier: null,
    sourcingPlan: evaluateSourcingPlan(DEFAULT_SOURCING_INPUT),
    factoryGate: evaluateFactoryGate([]),
    checkedLaunchIds: [],
    tasks: [],
    counts,
    dateIso: '2026-12-12',
  });

  assert.equal(report.gates[0].summary, 'No country chosen yet. Suggested: United States (US).');
  assert.equal(report.verdict, 'stop');
  assert.ok(report.failCount >= 1);
  assert.ok(report.score < 60);
  assert.equal(report.gates.length, 6);
  for (const g of report.gates) {
    assert.equal(hrefFor(parseHash(g.href)), g.href, `invalid gate href ${g.href}`);
  }
});

test('no country is suggested while no market question is answered', () => {
  const counts = { shopsCount: 0, trackedCount: 0, hasMyStore: false, quotesCount: 0, adsCount: 0 };
  const input = {
    lockedMarket: null,
    recommendedMarket: null,
    entryPathHeadline: 'Path 1',
    stages: buildPlaybookStages({ lockedMarket: null, ...counts, checkedStages: [] }),
    candidates: [],
    dossier: null,
    sourcingPlan: evaluateSourcingPlan(DEFAULT_SOURCING_INPUT),
    factoryGate: evaluateFactoryGate([]),
    checkedLaunchIds: [],
    tasks: [],
    counts,
    dateIso: '2026-12-12',
  };
  const report = evaluateLaunchReadiness(input);
  assert.equal(report.gates[0].summary, 'No country chosen yet.');
  assert.match(buildLaunchBriefMarkdown(input, report), /\*\*Market Choice:\*\* Not chosen yet\r?\n/);
});

test('over-40% capital and red banned dossier claims trigger hard stop fail gates', () => {
  const counts = { shopsCount: 3, trackedCount: 1, hasMyStore: true, quotesCount: 12, adsCount: 6 };
  const overCapPlan = evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 4000 });
  assert.equal(overCapPlan.passes40Rule, false);

  const bannedDossier: DossierInput = {
    ...passingDossier(),
    usp: 'Our FDA approved formula will cure insomnia permanently',
  };

  const report = evaluateLaunchReadiness({
    lockedMarket: 'US',
    recommendedMarket: 'US',
    entryPathHeadline: 'US Core',
    stages: buildPlaybookStages({ lockedMarket: 'US', ...counts, checkedStages: [] }),
    candidates: [DEFAULT_HERO_CANDIDATE],
    dossier: bannedDossier,
    sourcingPlan: overCapPlan,
    factoryGate: evaluateFactoryGate([]),
    checkedLaunchIds: [],
    tasks: [],
    counts,
    dateIso: '2026-12-12',
  });

  assert.equal(report.verdict, 'stop');
  assert.equal(report.gates.find((g) => g.id === 'sourcing')?.status, 'fail');
  assert.equal(report.gates.find((g) => g.id === 'voc-dossier')?.status, 'fail');
});

test('partial progress with no red blockers yields caution verdict', () => {
  const counts = { shopsCount: 3, trackedCount: 1, hasMyStore: true, quotesCount: 0, adsCount: 2 };
  const report = evaluateLaunchReadiness({
    lockedMarket: 'US',
    recommendedMarket: 'US',
    entryPathHeadline: 'US Path',
    stages: buildPlaybookStages({ lockedMarket: 'US', ...counts, checkedStages: [] }),
    candidates: [DEFAULT_HERO_CANDIDATE],
    dossier: null,
    sourcingPlan: evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 12000 }),
    factoryGate: evaluateFactoryGate(FACTORY_GATE_ITEMS.slice(0, 4).map((i) => i.id)),
    checkedLaunchIds: [],
    tasks: [],
    counts,
    dateIso: '2026-12-12',
  });

  assert.equal(report.verdict, 'caution');
  assert.equal(report.failCount, 0);
  assert.ok(report.warnCount > 0);
  assert.ok(report.score >= 50 && report.score <= 90);
});

test('rejected non-claim hero candidate, 6 untyped ads, and $0 capital behave accurately', () => {
  const counts = { shopsCount: 3, trackedCount: 1, hasMyStore: true, quotesCount: 12, adsCount: 6 };
  const zeroCapPlan = evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 0 });
  const deviceHero: HeroCandidateInput = { ...DEFAULT_HERO_CANDIDATE, form: 'device' };
  const untypedSix = Array.from({ length: 6 }, (_, i) => makeAd(i + 1, 'image', 'product'));
  const report = evaluateLaunchReadiness({
    lockedMarket: 'US',
    recommendedMarket: 'US',
    entryPathHeadline: 'US Core',
    stages: buildPlaybookStages({ lockedMarket: 'US', ...counts, checkedStages: [] }),
    candidates: [deviceHero],
    dossier: null,
    creativeSummary: evaluateCreativeMatrix(untypedSix),
    sourcingPlan: zeroCapPlan,
    factoryGate: evaluateFactoryGate([]),
    checkedLaunchIds: [],
    tasks: [],
    counts,
    dateIso: '2026-12-12',
  });

  assert.equal(report.verdict, 'stop');
  assert.equal(report.gates.find((g) => g.id === 'hero')?.status, 'fail');
  assert.equal(report.gates.find((g) => g.id === 'creative')?.status, 'warn');
  const sourcingSummary = report.gates.find((g) => g.id === 'sourcing')?.summary ?? '';
  assert.match(sourcingSummary, /Enter the money you start with/);
  assert.doesNotMatch(sourcingSummary, /0% of capital/);
});

test('all 6 passing gates yield ready verdict and score 100', () => {
  const ads = makeLaunchBatchAds();
  const counts = { shopsCount: 3, trackedCount: 3, hasMyStore: true, quotesCount: 12, adsCount: ads.length };
  const hero: HeroCandidateInput = { ...DEFAULT_HERO_CANDIDATE, name: 'Sleep Blend 60s' };
  const report = evaluateLaunchReadiness({
    lockedMarket: 'AE',
    recommendedMarket: 'AE',
    entryPathHeadline: 'UAE Fast Start',
    stages: buildPlaybookStages({ lockedMarket: 'AE', ...counts, checkedStages: [1, 2, 3, 4, 5, 6, 7] }),
    candidates: [hero],
    dossier: passingDossier(),
    creativeSummary: evaluateCreativeMatrix(ads),
    sourcingPlan: evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 15000 }),
    factoryGate: evaluateFactoryGate(FACTORY_GATE_ITEMS.map((i) => i.id)),
    checkedLaunchIds: PRELAUNCH_TEST_STEPS.map((s) => s.id),
    tasks: [{ id: 't1', title: 'Monitor Meta day 1', important: true, urgent: false, done: false }],
    counts,
    dateIso: '2026-12-12',
  });

  assert.equal(report.verdict, 'ready');
  assert.equal(report.score, 100);
  assert.equal(report.passCount, 6);
  assert.equal(report.warnCount, 0);
  assert.equal(report.failCount, 0);
});

test('buildLaunchBriefMarkdown and buildLaunchAuditPrompt format complete bounded brief', () => {
  const ads = makeLaunchBatchAds();
  const counts = { shopsCount: 3, trackedCount: 2, hasMyStore: true, quotesCount: 12, adsCount: ads.length };
  const tasks: LaunchTask[] = [
    { id: 'd1', title: 'Lock Golden Sample signature', important: true, urgent: true, done: false },
  ];
  const input = {
    lockedMarket: 'AE' as const,
    recommendedMarket: 'AE' as const,
    entryPathHeadline: 'UAE Clean Launch',
    stages: buildPlaybookStages({ lockedMarket: 'AE', ...counts, checkedStages: [] }),
    candidates: [{ ...DEFAULT_HERO_CANDIDATE, name: 'MagSleep Complex' }],
    dossier: passingDossier(),
    creativeSummary: evaluateCreativeMatrix(ads),
    sourcingPlan: evaluateSourcingPlan({ ...DEFAULT_SOURCING_INPUT, totalCapital: 15000 }),
    factoryGate: evaluateFactoryGate(FACTORY_GATE_ITEMS.slice(0, 6).map((i) => i.id)),
    checkedLaunchIds: PRELAUNCH_TEST_STEPS.slice(0, 3).map((s) => s.id),
    tasks,
    counts,
    dateIso: '2026-12-12',
  };
  const report = evaluateLaunchReadiness(input);
  const md = buildLaunchBriefMarkdown(input, report);
  const prompt = buildLaunchAuditPrompt(input, report);

  assert.match(md, /# Brand Launch Readiness Brief — 2026-12-12/);
  assert.match(md, /UAE \(AE\)/);
  assert.match(md, /MagSleep Complex/);
  assert.match(md, /6\/10/);
  assert.match(md, /Lock Golden Sample signature/);
  for (const g of report.gates) {
    assert.ok(md.includes(g.title), `missing gate in md: ${g.title}`);
  }
  assert.ok(prompt.length <= 10_000, `prompt too long: ${prompt.length}`);
  assert.ok(prompt.includes('# Brand Launch Readiness Brief — 2026-12-12'));
});

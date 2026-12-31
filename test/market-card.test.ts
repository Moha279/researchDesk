import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlaybookStages,
  countryAdLibraryLinks,
  DEFAULT_MARKET_ANSWERS,
  hasMarketAnswer,
  MARKET_PROFILES,
  playbookPrompt,
  recommendEntryPath,
  recommendMarket,
  type MarketCardAnswers,
} from '../src/shared/market-card.ts';
import { restorePlaybookState, type PlaybookState } from '../src/shared/remembered-shapes.ts';

test('recommendMarket defaults non-West, non-Gulf residents without UAE entity to Saudi Arabia (SA)', () => {
  const rec = recommendMarket(DEFAULT_MARKET_ANSWERS);
  assert.equal(rec.market, 'SA');
  assert.equal(rec.gateStatus, 'not-requested');
  assert.match(rec.reason, /Saudi Arabia/);
  assert.ok(rec.profile.gateways.includes('mada'));
  assert.ok(rec.profile.gateways.includes('Tabby'));
});

test('recommendMarket picks UAE (AE) when user has a registered UAE company', () => {
  const rec = recommendMarket({ ...DEFAULT_MARKET_ANSWERS, hasUaeEntity: true });
  assert.equal(rec.market, 'AE');
  assert.match(rec.reason, /UAE/);
  assert.ok(!rec.profile.gateways.includes('mada'));
});

test('recommendMarket picks home Western country for West residents with bank, or Gulf if avoiding tax complexity', () => {
  const home = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    livesInWestWithBank: true,
    westCountry: 'CA',
  });
  assert.equal(home.market, 'CA');

  const gulfFallback = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    livesInWestWithBank: true,
    westCountry: 'DE',
    preferSimplerGulfTax: true,
  });
  assert.equal(gulfFallback.market, 'SA');
});

test('recommendMarket picks Gulf country when resident has ownership rights and adds SA expansion note for smaller Gulf states', () => {
  const kw = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    livesInGulfWithOwnership: true,
    gulfCountry: 'KW',
  });
  assert.equal(kw.market, 'KW');
  assert.match(kw.expansionNote ?? '', /Saudi Arabia/);

  const sa = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    livesInGulfWithOwnership: true,
    gulfCountry: 'SA',
  });
  assert.equal(sa.market, 'SA');
});

test('recommendMarket enforces all 4 US/UK entry gates and falls back to Gulf if any single condition fails', () => {
  const blocked = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    wantsUsOrUk: true,
    usUkTarget: 'US',
    usUkGates: {
      strongEnglish: true,
      entityAndProcessor: true,
      highAdBudget: false,
      subscriptionOrUsNeed: true,
    },
  });
  assert.equal(blocked.gateStatus, 'blocked');
  assert.equal(blocked.market, 'SA');
  assert.equal(blocked.missingGates.length, 1);
  assert.match(blocked.missingGates[0], /budget/i);

  const blockedToUae: MarketCardAnswers = {
    ...DEFAULT_MARKET_ANSWERS,
    hasUaeEntity: true,
    wantsUsOrUk: true,
    usUkTarget: 'UK',
    usUkGates: {
      strongEnglish: false,
      entityAndProcessor: true,
      highAdBudget: true,
      subscriptionOrUsNeed: true,
    },
  };
  assert.equal(recommendMarket(blockedToUae).market, 'AE');

  const passed = recommendMarket({
    ...DEFAULT_MARKET_ANSWERS,
    wantsUsOrUk: true,
    usUkTarget: 'US',
    usUkGates: {
      strongEnglish: true,
      entityAndProcessor: true,
      highAdBudget: true,
      subscriptionOrUsNeed: true,
    },
  });
  assert.equal(passed.gateStatus, 'passed');
  assert.equal(passed.market, 'US');
  assert.equal(passed.missingGates.length, 0);
  assert.equal(MARKET_PROFILES.US.importDuty, '12.5%');
});

test('recommendEntryPath picks Market Differentiation unless user is both funded and experienced, and builds country Meta Ad Library links', () => {
  const lean = recommendEntryPath({ targetMarket: 'AU', budgetTier: 'lean', experience: 'experienced' });
  assert.equal(lean.path, 'market-differentiation');
  assert.match(lean.warning, /Andromeda|DMCA/);

  const beginnerFunded = recommendEntryPath({ targetMarket: 'US', budgetTier: 'funded', experience: 'beginner' });
  assert.equal(beginnerFunded.path, 'market-differentiation');

  const outCompete = recommendEntryPath({ targetMarket: 'US', budgetTier: 'funded', experience: 'experienced' });
  assert.equal(outCompete.path, 'out-compete');
  assert.match(outCompete.headline, /Out-compete/i);

  const links = countryAdLibraryLinks('ceylon cinnamon');
  const uk = links.find((l) => l.market === 'UK')!;
  const sa = links.find((l) => l.market === 'SA')!;
  assert.match(uk.metaAdsUrl, /country=GB/);
  assert.match(uk.metaAdsUrl, /q=ceylon%20cinnamon/);
  assert.match(sa.metaAdsUrl, /country=SA/);
});

test('buildPlaybookStages marks done, next, and todo stages from workspace counts and manual checks, and builds Ask Claude prompt', () => {
  const stages = buildPlaybookStages({
    lockedMarket: 'SA',
    shopsCount: 4,
    trackedCount: 0,
    hasMyStore: false,
    quotesCount: 0,
    adsCount: 0,
    checkedStages: [],
  });
  assert.equal(stages.length, 7);
  assert.equal(stages[0].status, 'done'); // Market locked (SA)
  assert.equal(stages[1].status, 'done'); // >= 3 competitor shops looked up
  assert.equal(stages[2].status, 'next'); // First incomplete stage gets 'next'
  assert.equal(stages[3].status, 'todo');

  const rec = recommendMarket(DEFAULT_MARKET_ANSWERS);
  const pathRec = recommendEntryPath({ targetMarket: rec.market, budgetTier: 'lean', experience: 'beginner' });
  const prompt = playbookPrompt({
    recommendation: rec,
    entryPath: pathRec,
    lockedMarket: 'SA',
    stages,
    keyword: 'magnesium glycinate',
  });
  assert.match(prompt, /Saudi Arabia/);
  assert.match(prompt, /Market Differentiation/i);
  assert.match(prompt, /magnesium glycinate/);
});

test('restorePlaybookState validates saved browser state and falls back on malformed values', () => {
  const defaults: PlaybookState = {
    answers: DEFAULT_MARKET_ANSWERS,
    lockedMarket: null,
    budgetTier: 'lean',
    experience: 'beginner',
    keyword: '',
    checkedStages: [],
  };
  assert.deepEqual(restorePlaybookState(null, defaults), defaults);
  assert.deepEqual(restorePlaybookState('bad', defaults), defaults);

  const restored = restorePlaybookState(
    {
      answers: { ...DEFAULT_MARKET_ANSWERS, hasUaeEntity: true, westCountry: 'INVALID' },
      lockedMarket: 'AE',
      budgetTier: 'funded',
      experience: 'experienced',
      keyword: 'berberine',
      checkedStages: [1, 5, 'bad', 99],
    },
    defaults,
  );
  assert.equal(restored.answers.hasUaeEntity, true);
  assert.equal(restored.answers.westCountry, 'US');
  assert.equal(restored.lockedMarket, 'AE');
  assert.equal(restored.budgetTier, 'funded');
  assert.equal(restored.experience, 'experienced');
  assert.equal(restored.keyword, 'berberine');
  assert.deepEqual(restored.checkedStages, [1, 5]);
});

test('each step carries a short hint with its own count, so a closed step still says where it stands', () => {
  const ctx = { shopsCount: 3, trackedCount: 1, hasMyStore: false, quotesCount: 0, adsCount: 2, checkedStages: [] };
  const hints = (over = {}) => buildPlaybookStages({ lockedMarket: null, ...ctx, ...over }).map((s) => s.hint);
  assert.deepEqual(hints(), [
    null,
    { key: 'playbook.hint.shops', value: 3 },
    null,
    { key: 'playbook.hint.quotes', value: 0 },
    null,
    { key: 'playbook.hint.ads', value: 2 },
    { key: 'playbook.hint.tracked', value: 1 },
  ]);
  assert.deepEqual(hints({ lockedMarket: 'SA', hasMyStore: true }).slice(0, 3), [
    { key: 'playbook.hint.country', value: 'Saudi Arabia' },
    { key: 'playbook.hint.shops', value: 3 },
    { key: 'playbook.hint.myStore', value: '' },
  ]);
});

test('a country is suggested only after at least one answer', () => {
  assert.equal(hasMarketAnswer(DEFAULT_MARKET_ANSWERS), false);
  for (const key of ['livesInWestWithBank', 'livesInGulfWithOwnership', 'hasUaeEntity', 'wantsUsOrUk'] as const) {
    assert.equal(hasMarketAnswer({ ...DEFAULT_MARKET_ANSWERS, [key]: true }), true, key);
  }
  // The details under a question are not an answer on their own.
  assert.equal(hasMarketAnswer({ ...DEFAULT_MARKET_ANSWERS, westCountry: 'CA', preferSimplerGulfTax: true }), false);
});

test('a step is done only when its own target is reached', () => {
  const base = { lockedMarket: null, shopsCount: 0, trackedCount: 0, hasMyStore: false, quotesCount: 0, adsCount: 0, checkedStages: [] as number[] };
  const status = (step: number, over = {}) => buildPlaybookStages({ ...base, ...over }).find((s) => s.step === step)!.autoDone;
  assert.equal(status(4, { quotesCount: 14 }), false);
  assert.equal(status(4, { quotesCount: 15 }), true);
  assert.equal(status(6, { adsCount: 9 }), false);
  assert.equal(status(6, { adsCount: 10 }), true);
  // The app cannot see the margin here, so a marked store alone does not finish the step.
  assert.equal(status(3, { hasMyStore: true }), false);
  assert.equal(buildPlaybookStages({ ...base, checkedStages: [3] })[2].status, 'done');
});

test('the Playbook question names no country before one is suggested or chosen', () => {
  const prompt = playbookPrompt({
    recommendation: null,
    entryPath: recommendEntryPath({ targetMarket: 'SA', budgetTier: 'lean', experience: 'beginner' }),
    lockedMarket: null,
    stages: buildPlaybookStages({ lockedMarket: null, shopsCount: 0, trackedCount: 0, hasMyStore: false, quotesCount: 0, adsCount: 0, checkedStages: [] }),
    keyword: '',
  });
  assert.doesNotMatch(prompt, /Saudi Arabia/);
  assert.match(prompt, /Target Selling Market: not chosen yet/);
});

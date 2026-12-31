import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPositioningMap,
  DEFAULT_DOSSIER,
  evaluateDossier,
} from '../src/shared/dossier.ts';
import { restoreDossierState } from '../src/shared/remembered-shapes.ts';
import type { GapsResult, HeroRow } from '../src/shared/gaps.ts';

function hero(overrides: Partial<HeroRow>): HeroRow {
  return {
    domain: 'brand.example',
    shopName: 'Brand',
    mine: false,
    productId: 'p1',
    title: 'Hero Blend',
    url: 'https://brand.example/products/hero',
    imageUrl: null,
    form: 'Gummies',
    formListed: true,
    available: true,
    price: 40,
    currency: 'USD',
    priceUsd: 40,
    perUnit: null,
    offers: { read: true, bundle: true, subscription: 20, guarantee: 60 },
    reviews: { count: 1200, source: 'Okendo', wholeStore: false },
    momentum: 65,
    ...overrides,
  };
}

test('evaluateDossier passes with 2 populated avatars, stage 2-3 awareness, mechanism chain and clean swap test', () => {
  const res = evaluateDossier({
    ...DEFAULT_DOSSIER,
    brandName: 'RestRoot',
    competitorName: 'Old brand',
    targetAwareness: 3,
    surfaceDesire: 'Fall asleep in 20 minutes without grogginess',
    deepDesireCategory: 'well-being',
    deepDesire: 'Wake up sharp and patient for kids before work',
    avatars: [
      {
        id: 'a1',
        role: 'self-buyer',
        label: 'Stressed Dad (35-50)',
        who: 'Working parent waking at 3 AM',
        painTrigger: 'Racing thoughts after screens',
        failedPastSolutions: 'High-dose melatonin caused groggy mornings',
        objection: 'Will this make me sleepy at my desk?',
        desiredOutcome: 'Uninterrupted deep sleep and clear morning energy',
      },
      {
        id: 'a2',
        role: 'caregiver-gift',
        label: 'Partner Buying Relief',
        who: 'Spouse tired of partner tossing and turning',
        painTrigger: 'Light sleeper waking both partners',
        failedPastSolutions: 'Chamomile tea and white noise',
        objection: 'Will he remember to take capsules daily?',
        desiredOutcome: 'Quiet nights for the whole bedroom',
      },
    ],
    usp: 'Melatonin-free dual magnesium + L-theanine absorption complex',
    failedSolutionsWhy: 'Single melatonin spikes receptors and wears off by 3 AM.',
    rootMechanism: 'Calms GABA receptors while restoring cellular magnesium stores through the night.',
    positioningStatement:
      'For busy parents burnt out by 3 AM wakeups, RestRoot calms GABA receptors without melatonin grogginess so you wake sharp every morning.',
  });

  assert.equal(res.verdict, 'pass');
  assert.equal(res.swapTest.passed, true);
  assert.equal(res.avatarCount, 2);
  assert.equal(res.blockedClaims.length, 0);
});

test('evaluateDossier warns on stage 5 awareness, single avatar, and fails banned claims or weak swap test', () => {
  const res = evaluateDossier({
    ...DEFAULT_DOSSIER,
    brandName: 'CureLabs',
    competitorName: 'LeaderX',
    targetAwareness: 5,
    surfaceDesire: 'Weight loss',
    deepDesire: 'Look confident',
    avatars: [DEFAULT_DOSSIER.avatars[0]],
    usp: 'Natural GLP-1 Ozempic cure',
    failedSolutionsWhy: '',
    rootMechanism: '',
    positioningStatement: 'Great product from CureLabs and LeaderX.',
  });

  assert.equal(res.verdict, 'fail');
  assert.equal(res.swapTest.passed, false);
  assert.ok(res.blockedClaims.some((c) => c.rule.level === 'red'));
  assert.ok(res.checks.some((c) => c.id === 'awareness' && c.status === 'warn'));
  assert.ok(res.checks.some((c) => c.id === 'avatars' && c.status === 'fail'));
});

test('buildPositioningMap plots priced heroes into 2x2 quadrants by median priceUsd and trustScore', () => {
  const gaps: GapsResult = {
    niche: 1,
    heroes: [
      hero({ domain: 'a.example', shopName: 'Alpha', priceUsd: 25, reviews: { count: 2500, source: 'Okendo', wholeStore: false }, momentum: 80 }),
      hero({ domain: 'b.example', shopName: 'Beta', priceUsd: 65, reviews: { count: 3000, source: 'Okendo', wholeStore: false }, momentum: 85 }),
      hero({ domain: 'c.example', shopName: 'Gamma', priceUsd: 22, reviews: null, offers: { read: false, bundle: false, subscription: null, guarantee: null }, momentum: null }),
      hero({ domain: 'd.example', shopName: 'Delta', priceUsd: 70, reviews: null, offers: { read: true, bundle: false, subscription: null, guarantee: null }, momentum: 20 }),
      hero({ domain: 'noprice.example', shopName: 'NoPrice', priceUsd: null }),
    ],
    mine: null,
    mineDomain: null,
    mineNiche: null,
    mineElsewhere: false,
    ratesMissing: false,
    noProducts: 0,
    thin: false,
    you: [],
    cards: {
      forms: { counts: [], open: [], unclear: 0 },
      bands: { counts: [], leftOut: 0, byForm: [] },
      offers: { read: 0, notRead: 5, bundle: 0, subscription: 0, guarantee: 0, commonGuaranteeDays: null, standout: [] },
      proof: { leaders: [], median: null, none: 5 },
      words: { crowded: [], unique: [] },
    },
  };

  const map = buildPositioningMap(gaps);
  assert.equal(map.points.length, 4);
  assert.equal(map.points.find((p) => p.domain === 'a.example')?.quadrant, 'high-trust-fair-price');
  assert.equal(map.points.find((p) => p.domain === 'b.example')?.quadrant, 'premium-authority');
  assert.equal(map.points.find((p) => p.domain === 'c.example')?.quadrant, 'budget-commodity');
  assert.equal(map.points.find((p) => p.domain === 'd.example')?.quadrant, 'overpriced-weak');
});

test('restoreDossierState validates awareness and avatars safely', () => {
  assert.deepEqual(restoreDossierState(null, DEFAULT_DOSSIER), DEFAULT_DOSSIER);
  const restored = restoreDossierState(
    { brandName: 'CalmCo', targetAwareness: 2, avatars: [{ id: 'x', label: 'A' }] },
    DEFAULT_DOSSIER,
  );
  assert.equal(restored.brandName, 'CalmCo');
  assert.equal(restored.targetAwareness, 2);
  assert.equal(restored.avatars.length, 1);
  assert.equal(restored.avatars[0].label, 'A');
});

test('dossier preserves 4-Belief Shift Matrix across evaluation and restoreDossierState', () => {
  const restored = restoreDossierState(
    {
      beliefShifts: {
        categorySkepticism: 'Show published 3rd-party lab COA vs unverified gummies',
        pastFailure: 'Oral powder poorly absorbed; use chelated bisglycinate',
        medComparison: 'Supportive daily wellness alongside healthy sleep habits',
        brandDistrust: '60-day empty-bottle guarantee + real clinical citations',
      },
    },
    DEFAULT_DOSSIER,
  );
  assert.match(restored.beliefShifts?.categorySkepticism ?? '', /COA/);
  assert.match(restored.beliefShifts?.medComparison ?? '', /Supportive/);

  const res = evaluateDossier({
    ...DEFAULT_DOSSIER,
    brandName: 'RestRoot',
    beliefShifts: {
      categorySkepticism: 'Reverses diabetes in 7 days',
      pastFailure: 'Oral powder',
      medComparison: 'Routine',
      brandDistrust: 'Guarantee',
    },
  });
  assert.equal(res.checks.find((c) => c.id === 'claims')?.status, 'fail');
  assert.ok(res.blockedClaims.some((c) => c.rule.id === 'reverse-condition'));
});

test('DOSSIER_EXAMPLES, cloneDossier, sameDossier, and formatDossierMarkdown behave cleanly', async () => {
  const { cloneDossier, DOSSIER_EXAMPLES, formatDossierMarkdown, sameDossier } = await import('../src/shared/dossier.ts');
  assert.deepEqual(
    DOSSIER_EXAMPLES.map((e) => e.id),
    ['sleep-complex', 'pet-mobility'],
  );
  for (const ex of DOSSIER_EXAMPLES) {
    assert.ok(ex.label.trim(), ex.id);
    const ev = evaluateDossier(ex.dossier);
    assert.equal(ev.verdict, 'pass', `${ex.id}: ${ev.summary}`);
    assert.equal(ev.swapTest.passed, true, ex.id);
    assert.ok(ev.avatarCount >= 2, ex.id);
    assert.equal(ev.blockedClaims.length, 0, ex.id);
    const bs = ex.dossier.beliefShifts!;
    assert.ok(
      bs.categorySkepticism.trim() && bs.pastFailure.trim() && bs.medComparison.trim() && bs.brandDistrust.trim(),
      `${ex.id} beliefShifts should all be filled`,
    );
  }

  const cloned = cloneDossier(DOSSIER_EXAMPLES[0]!.dossier);
  assert.equal(sameDossier(cloned, DOSSIER_EXAMPLES[0]!.dossier), true);
  cloned.avatars[0]!.label = 'Mutated';
  cloned.beliefShifts!.brandDistrust = 'Changed';
  assert.notEqual(DOSSIER_EXAMPLES[0]!.dossier.avatars[0]!.label, 'Mutated');
  assert.equal(sameDossier(cloned, DOSSIER_EXAMPLES[0]!.dossier), false);

  const withoutShifts = cloneDossier({ ...DEFAULT_DOSSIER, beliefShifts: undefined });
  assert.deepEqual(withoutShifts.beliefShifts, DEFAULT_DOSSIER.beliefShifts);

  const roleChanged = cloneDossier(DOSSIER_EXAMPLES[0]!.dossier);
  roleChanged.avatars[1]!.role = 'custom';
  assert.equal(sameDossier(roleChanged, DOSSIER_EXAMPLES[0]!.dossier), false);

  const fullMd = formatDossierMarkdown({
    ...DOSSIER_EXAMPLES[0]!.dossier,
    positioningStatement: 'For busy tired parents waking early,\nRestRoot delivers gentle overnight calm every single night.',
  });
  assert.match(fullMd, /Brand Strategy Dossier — RestRoot/);
  assert.match(fullMd, /Verdict: PASS/);
  assert.match(fullMd, /Swap Test: PASS/);
  assert.match(fullMd, /\*\*Positioning Statement:\*\* For busy tired parents waking early, RestRoot delivers gentle overnight calm every single night\./);
  assert.match(fullMd, /## Desires & Mechanism/);
  assert.match(fullMd, /## Buyer Avatars/);
  assert.match(fullMd, /## 4-Belief Shift Matrix/);
  assert.match(fullMd, /## Readiness Checks/);

  const blankMd = formatDossierMarkdown(DEFAULT_DOSSIER);
  assert.match(blankMd, /\(Untitled Brand\)/);
  assert.match(blankMd, /Verdict: FAIL/);
  assert.doesNotMatch(blankMd, /\bundefined\b/);
});

const mapOf = (heroes: GapsResult['heroes'], mine: GapsResult['mine'] = null) => buildPositioningMap({ heroes, mine } as unknown as GapsResult);
const noOffers = (read: boolean) => ({ read, bundle: false, subscription: null, guarantee: null });

test('the map headline leads with a possible gap and puts unread stores in unreadNote', () => {
  const weak = { reviews: { count: 100, source: 'Okendo', wholeStore: false }, momentum: null } as const;
  const a = { domain: 'uvola.com', shopName: 'Uvola', priceUsd: 20, ...weak };
  const b = { domain: 'b.example', shopName: 'Beta', priceUsd: 60, ...weak };

  const one = mapOf([hero({ ...a, offers: noOffers(false) }), hero({ ...b, offers: noOffers(false) })]);
  assert.equal(one.openOpportunity, 'Possible gap so far: no store we have fully read shows high trust at a fair price.');
  assert.equal(one.unreadNote, 'We have not read the offers of Uvola yet.');
  assert.deepEqual(one.unreadStores, [{ domain: 'uvola.com', shopName: 'Uvola' }]);

  const two = mapOf([
    hero({ domain: 'uvola.com', shopName: 'Uvola', priceUsd: 20, ...weak, offers: noOffers(false) }),
    hero({ domain: 'verve.com', shopName: 'Verve', priceUsd: 25, ...weak, offers: noOffers(false) }),
    hero({ domain: 'c.example', shopName: 'Gamma', priceUsd: 60, ...weak, offers: noOffers(true) }),
    hero({ domain: 'd.example', shopName: 'Delta', priceUsd: 70, ...weak, offers: noOffers(true) }),
  ]);
  assert.equal(two.openOpportunity, 'Possible gap so far: no store we have fully read shows high trust at a fair price.');
  assert.equal(two.unreadNote, 'We have not read the offers of Uvola and Verve yet.');
  assert.deepEqual(two.unreadStores, [
    { domain: 'uvola.com', shopName: 'Uvola' },
    { domain: 'verve.com', shopName: 'Verve' },
  ]);

  const three = mapOf([
    hero({ domain: 'uvola.com', shopName: 'Uvola', priceUsd: 20, ...weak, offers: noOffers(false) }),
    hero({ domain: 'verve.com', shopName: 'Verve', priceUsd: 22, ...weak, offers: noOffers(false) }),
    hero({ domain: 'calm.com', shopName: 'Calm', priceUsd: 25, ...weak, offers: noOffers(false) }),
    hero({ domain: 'd.example', shopName: 'Delta', priceUsd: 60, ...weak, offers: noOffers(true) }),
    hero({ domain: 'e.example', shopName: 'Echo', priceUsd: 70, ...weak, offers: noOffers(true) }),
    hero({ domain: 'f.example', shopName: 'Fox', priceUsd: 80, ...weak, offers: noOffers(true) }),
  ]);
  assert.equal(three.openOpportunity, 'Possible gap so far: no store we have fully read shows high trust at a fair price.');
  assert.equal(three.unreadNote, 'We have not read the offers of 3 stores yet.');
  assert.deepEqual(three.unreadStores, [
    { domain: 'uvola.com', shopName: 'Uvola' },
    { domain: 'verve.com', shopName: 'Verve' },
    { domain: 'calm.com', shopName: 'Calm' },
  ]);

  const read = mapOf([hero({ ...a, offers: noOffers(true) }), hero({ ...b, offers: noOffers(true) })]);
  assert.match(read.openOpportunity, /^Nobody offers high trust at a fair price yet .*weak proof: 1\.$/);
  assert.equal(read.unreadNote, null);
  assert.deepEqual(read.unreadStores, []);
});

test('the map headline counts competitors only, not your own store', () => {
  const strong = { reviews: { count: 5000, source: 'Okendo', wholeStore: false }, momentum: 90 } as const;
  const rival = hero({ domain: 'b.example', priceUsd: 60, offers: noOffers(true), reviews: null, momentum: null });
  const map = mapOf([rival], hero({ domain: 'me.example', mine: true, priceUsd: 20, ...strong }));
  assert.equal(map.points.length, 2);
  assert.match(map.openOpportunity, /^Nobody offers high trust at a fair price yet/);
});

test('the map says in plain words when no store has a dollar price', () => {
  const map = mapOf([hero({ domain: 'a.example', priceUsd: null })]);
  assert.equal(map.points.length, 0);
  assert.equal(map.openOpportunity, 'No store here has a main product with a price in dollars, so prices cannot be compared yet.');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditNinePdpBlocks,
  DEFAULT_HERO_CANDIDATE,
  evaluateHeroCandidate,
} from '../src/shared/product-gate.ts';
import { restoreHeroCandidatesState } from '../src/shared/remembered-shapes.ts';
import { TEARDOWN_ITEMS, type Teardown } from '../src/shared/teardown.ts';

function fakeTeardown(overrides: Partial<Teardown> = {}): Teardown {
  const baseItems = TEARDOWN_ITEMS.map((spec) => ({
    ...spec,
    earned: 0,
    status: 'missing' as const,
    quotes: [],
    note: null,
  }));
  return {
    id: 1,
    url: 'https://example.com/products/sleep',
    finalUrl: 'https://example.com/products/sleep',
    pageKey: 'example.com/products/sleep',
    domain: 'example.com',
    handle: 'sleep',
    title: 'Deep Sleep Gummies',
    isProductPage: true,
    items: baseItems,
    risky: [],
    riskyPenalty: 0,
    score: 20,
    version: 2,
    claims: [],
    pressure: [],
    reviewSource: null,
    readAt: '2026-12-11T00:00:00Z',
    shop: null,
    previous: null,
    ...overrides,
  };
}

test('evaluateHeroCandidate passes a clean multi-ingredient 30d consumable with Geo-Arbitrage badge', () => {
  const res = evaluateHeroCandidate({
    ...DEFAULT_HERO_CANDIDATE,
    name: 'Magnesium Sleep Complex',
    form: 'capsule',
    cycleDays: 30,
    ingredientCount: 4,
    nonSeasonal: true,
    copyAndClaims: 'Supports calm rest and deep evening relaxation',
    sophisticationLevel: 3,
    metaAdsCount: 145,
    amazonRating: 4.5,
    usSharePercent: 88,
  });
  assert.equal(res.verdict, 'pass');
  assert.equal(res.geoArbitrage, true);
  assert.ok(res.score >= 85);
  assert.equal(res.checks.filter((c) => c.status === 'fail').length, 0);
});

test('evaluateHeroCandidate fails red-flag banned claims immediately', () => {
  const res = evaluateHeroCandidate({
    ...DEFAULT_HERO_CANDIDATE,
    name: 'Metabolic Drop',
    copyAndClaims: 'Natural GLP-1 Ozempic alternative that cures diabetes',
  });
  assert.equal(res.verdict, 'fail');
  const claimCheck = res.checks.find((c) => c.id === 'claims');
  assert.equal(claimCheck?.status, 'fail');
  assert.ok(res.blockedClaims.some((b) => b.rule.level === 'red'));
});

test('evaluateHeroCandidate flags commodity, non-consumable, seasonal, low-demand & L5 sophistication traps', () => {
  const res = evaluateHeroCandidate({
    name: 'Single Gua Sha Tool',
    form: 'device',
    cycleDays: 0,
    ingredientCount: 1,
    nonSeasonal: false,
    copyAndClaims: 'Basic jade roller',
    sophisticationLevel: 5,
    metaAdsCount: 12,
    amazonRating: 3.4,
    usSharePercent: 60,
  });
  assert.equal(res.verdict, 'fail');
  assert.equal(res.geoArbitrage, false);
  const failed = new Set(res.checks.filter((c) => c.status === 'fail').map((c) => c.id));
  assert.ok(failed.has('form'));
  assert.ok(failed.has('cycle'));
  assert.ok(failed.has('blend'));
  assert.ok(failed.has('seasonal'));
  assert.ok(failed.has('sophistication'));
  assert.ok(failed.has('meta-ads'));
  assert.ok(failed.has('amazon-rating'));
});

test('evaluateHeroCandidate gives warn when metrics sit in caution band (L2 or 50-99 ads or amber claims)', () => {
  const res = evaluateHeroCandidate({
    ...DEFAULT_HERO_CANDIDATE,
    name: 'Morning Focus Chew',
    form: 'gummy',
    cycleDays: 60,
    ingredientCount: 2,
    nonSeasonal: true,
    copyAndClaims: 'Clinically proven daily energy blend',
    sophisticationLevel: 2,
    metaAdsCount: 65,
    amazonRating: 4.1,
    usSharePercent: 70,
  });
  assert.equal(res.verdict, 'warn');
  assert.equal(res.checks.find((c) => c.id === 'meta-ads')?.status, 'warn');
  assert.equal(res.checks.find((c) => c.id === 'claims')?.status, 'warn');
});

test('auditNinePdpBlocks scores 9 blocks without mutating TEARDOWN_ITEMS and surfaces 3 weakest links', () => {
  assert.equal(TEARDOWN_ITEMS.length, 14);
  const t = fakeTeardown();
  t.items = t.items.map((item) => {
    if (item.id === 'headline') return { ...item, status: 'found', earned: item.points, quotes: [{ text: 'Deep sleep in 30 days for $1.10 per day', match: 'Deep sleep' }] };
    if (item.id === 'benefits') return { ...item, status: 'found', earned: item.points, quotes: [{ text: 'Week 1 calm, Week 4 deeper rest — Unlike cheap melatonin', match: 'Week 1' }] };
    if (item.id === 'studies' || item.id === 'certificates') return { ...item, status: 'found', earned: item.points, quotes: [{ text: 'Third-party lab COA tested by Dr. Patel', match: 'COA' }] };
    return item;
  });

  const audit = auditNinePdpBlocks(t);
  assert.equal(audit.blocks.length, 9);
  assert.equal(audit.blocks.find((b) => b.id === 'timeline')?.status, 'found');
  assert.equal(audit.blocks.find((b) => b.id === 'comparison')?.status, 'found');
  assert.equal(audit.blocks.find((b) => b.id === 'daily-cost')?.status, 'found');
  assert.equal(audit.blocks.find((b) => b.id === 'lab-authority')?.status, 'found');
  assert.equal(audit.blocks.find((b) => b.id === 'reviews')?.status, 'missing');
  assert.equal(audit.blocks.find((b) => b.id === 'offer')?.status, 'missing');
  assert.ok(audit.threeWeakestToBeat.length === 3);
  assert.ok(audit.threeWeakestToBeat.some((w) => w.id === 'offer'));

  // Partial freebies/returns without bundles/sub or guarantee/faq must stay 'maybe' (not 'found')
  const partialT = fakeTeardown();
  partialT.items = partialT.items.map((item) =>
    item.id === 'freebies' || item.id === 'returns' ? { ...item, status: 'found', earned: item.points } : item,
  );
  const partialAudit = auditNinePdpBlocks(partialT);
  assert.equal(partialAudit.blocks.find((b) => b.id === 'offer')?.status, 'maybe');
  assert.equal(partialAudit.blocks.find((b) => b.id === 'trust-faq')?.status, 'maybe');
});

test('restoreHeroCandidatesState filters bad shapes safely', () => {
  const fallback = [{ id: 'c1', candidate: DEFAULT_HERO_CANDIDATE }];
  assert.deepEqual(restoreHeroCandidatesState(null, fallback), fallback);
  const restored = restoreHeroCandidatesState(
    [{ id: 'x', candidate: { name: 'Calm Powder', form: 'powder', cycleDays: 30, ingredientCount: 3 } }, { bad: true }],
    fallback,
  );
  assert.equal(restored.length, 1);
  assert.equal(restored[0].candidate.name, 'Calm Powder');
  assert.equal(restored[0].candidate.form, 'powder');
});

test('HERO_CANDIDATE_PRESETS, sameHeroCandidate, rankHeroCandidates, and formatHeroScorecardMarkdown work cleanly', async () => {
  const {
    formatHeroScorecardMarkdown,
    HERO_CANDIDATE_PRESETS,
    rankHeroCandidates,
    sameHeroCandidate,
  } = await import('../src/shared/product-gate.ts');
  assert.deepEqual(
    HERO_CANDIDATE_PRESETS.map((p) => p.id),
    ['pass-sleep', 'warn-gummy', 'fail-trap'],
  );

  const expectedVerdicts = ['pass', 'warn', 'fail'] as const;
  HERO_CANDIDATE_PRESETS.forEach((p, idx) => {
    const res = evaluateHeroCandidate(p.candidate);
    assert.equal(res.verdict, expectedVerdicts[idx], `${p.id}: ${res.summary}`);
  });
  const passRes = evaluateHeroCandidate(HERO_CANDIDATE_PRESETS[0]!.candidate);
  assert.equal(passRes.score, 100);
  assert.equal(passRes.geoArbitrage, true);
  const failRes = evaluateHeroCandidate(HERO_CANDIDATE_PRESETS[2]!.candidate);
  assert.ok(failRes.blockedClaims.length >= 2);
  assert.ok(failRes.score <= 35);

  const copy = { ...HERO_CANDIDATE_PRESETS[0]!.candidate };
  assert.equal(sameHeroCandidate(copy, HERO_CANDIDATE_PRESETS[0]!.candidate), true);
  copy.metaAdsCount = 999;
  assert.equal(sameHeroCandidate(copy, HERO_CANDIDATE_PRESETS[0]!.candidate), false);

  const ranked = rankHeroCandidates([
    { id: 'c3', candidate: HERO_CANDIDATE_PRESETS[2]!.candidate },
    { id: 'c2', candidate: HERO_CANDIDATE_PRESETS[1]!.candidate },
    { id: 'c1', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, name: 'Multiline\nSleep Name' } },
  ]);
  assert.deepEqual(
    ranked.map((r) => [r.rank, r.id, r.result.verdict]),
    [
      [1, 'c1', 'pass'],
      [2, 'c2', 'warn'],
      [3, 'c3', 'fail'],
    ],
  );

  assert.equal(formatHeroScorecardMarkdown([]), 'No hero candidates yet.');
  const md = formatHeroScorecardMarkdown([
    { id: 'c3', candidate: HERO_CANDIDATE_PRESETS[2]!.candidate },
    { id: 'c1', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, name: 'Multiline\nSleep Name' } },
  ]);
  assert.match(md, /# Hero Product Validator Scorecard/);
  assert.match(md, /#1 \*\*Multiline Sleep Name\*\* — PASS \(100\/100\)/);
  assert.match(md, /## Top Candidate 8-Check Breakdown/);
  assert.match(md, /Geo-Arbitrage Ready/);

  const failTopMd = formatHeroScorecardMarkdown([{ id: 'c3', candidate: HERO_CANDIDATE_PRESETS[2]!.candidate }]);
  assert.match(failTopMd, /AD BAN RISK/);

  assert.deepEqual(rankHeroCandidates([]), []);
  const tieGeoAds = rankHeroCandidates([
    { id: 't1', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, usSharePercent: 60, metaAdsCount: 250 } },
    { id: 't2', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, usSharePercent: 88, metaAdsCount: 120 } },
    { id: 't3', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, usSharePercent: 88, metaAdsCount: 220 } },
  ]);
  assert.deepEqual(
    tieGeoAds.map((r) => r.id),
    ['t3', 't2', 't1'],
  );

  const blankMd = formatHeroScorecardMarkdown([
    { id: 'b1', candidate: { ...HERO_CANDIDATE_PRESETS[0]!.candidate, name: '   ' } },
  ]);
  assert.match(blankMd, /\(unnamed candidate\)/);
});

test('each number in a check label is the number that passes', () => {
  const status = (id: string, over: object) => {
    const c = evaluateHeroCandidate({ ...DEFAULT_HERO_CANDIDATE, ...over }).checks.find((x) => x.id === id)!;
    return { label: c.label, status: c.status };
  };
  assert.deepEqual(status('blend', { ingredientCount: 3 }), { label: '3 or more active ingredients', status: 'pass' });
  assert.equal(status('blend', { ingredientCount: 2 }).status, 'warn');
  assert.deepEqual(status('amazon-rating', { amazonRating: 4.2 }), { label: 'Review score 4.2★ or more', status: 'pass' });
  assert.equal(status('amazon-rating', { amazonRating: 4.1 }).status, 'warn');
  assert.deepEqual(status('sophistication', { sophisticationLevel: 3 }), { label: 'Market crowd level (3–4)', status: 'pass' });
  assert.equal(status('sophistication', { sophisticationLevel: 2 }).status, 'warn');
});

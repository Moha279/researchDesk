import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWikiSeries,
  computeDemandTrend,
  demandPrompt,
  parseFdaEvents,
  parseOpenSearch,
  parseResolvedTitle,
  parseWikiPageviews,
  toWikiTitle,
  trendLinksFor,
  type WikiPoint,
} from '../src/shared/demand.ts';

test('toWikiTitle and parseOpenSearch resolve Wikipedia article titles', () => {
  assert.equal(toWikiTitle('  hyaluronic acid '), 'Hyaluronic_acid');
  assert.equal(toWikiTitle(''), '');
  assert.equal(
    parseOpenSearch('["ashwagandha",["Withania somnifera"],[""],["https://en.wikipedia.org/wiki/Withania_somnifera"]]'),
    'Withania_somnifera',
  );
  assert.equal(parseOpenSearch('["nothing",[], [], []]'), null);
  assert.equal(parseOpenSearch('not json'), null);
});

test('parseResolvedTitle gives the real article behind a redirect, and null when the page is missing', () => {
  const redirect = JSON.stringify({ query: { redirects: [{ from: 'Milk thistle', to: 'Silybum marianum' }], pages: { 1: { pageid: 1, title: 'Silybum marianum' } } } });
  assert.equal(parseResolvedTitle(redirect), 'Silybum_marianum');
  assert.equal(parseResolvedTitle(JSON.stringify({ query: { pages: { '-1': { title: 'Vaginal probiotic', missing: '' } } } })), null);
  assert.equal(parseResolvedTitle('not json'), null);
  assert.equal(parseResolvedTitle('[]'), null);
});

test('parseWikiPageviews and computeDemandTrend calculate 12-month views and 3-month vs previous 3-month change', () => {
  const payload = JSON.stringify({
    items: [
      { article: 'Berberine', timestamp: '2026050100', views: 10_000 },
      { article: 'Berberine', timestamp: '2026060100', views: 10_000 },
      { article: 'Berberine', timestamp: '2026070100', views: 10_000 },
      { article: 'Berberine', timestamp: '2026080100', views: 13_000 },
      { article: 'Berberine', timestamp: '2026090100', views: 13_000 },
      { article: 'Berberine', timestamp: '2026100100', views: 13_000 },
    ],
  });
  const parsed = parseWikiPageviews(payload);
  assert.equal(parsed?.article, 'Berberine');
  assert.equal(parsed?.points.length, 6);
  assert.deepEqual(parsed?.points[0], { month: '2026-05', views: 10_000 });

  const rising = computeDemandTrend(parsed!.points);
  assert.equal(rising.changePercent, 30);
  assert.equal(rising.direction, 'rising');
  assert.match(rising.sentence, /\+30%/);

  const fallingPts: WikiPoint[] = [
    { month: '2026-05', views: 10_000 },
    { month: '2026-06', views: 10_000 },
    { month: '2026-07', views: 10_000 },
    { month: '2026-08', views: 7_500 },
    { month: '2026-09', views: 7_500 },
    { month: '2026-10', views: 7_500 },
  ];
  assert.equal(computeDemandTrend(fallingPts).direction, 'falling');

  const steadyPts: WikiPoint[] = [
    { month: '2026-05', views: 10_000 },
    { month: '2026-06', views: 10_000 },
    { month: '2026-07', views: 10_000 },
    { month: '2026-08', views: 10_500 },
    { month: '2026-09', views: 10_500 },
    { month: '2026-10', views: 10_500 },
  ];
  assert.equal(computeDemandTrend(steadyPts).direction, 'steady');
});

test('parseFdaEvents parses total reports, top reactions, 404 as 0 reports, and 500 as unavailable', () => {
  const ok = parseFdaEvents(
    { status: 200, body: JSON.stringify({ meta: { results: { total: 412 } } }) },
    { status: 200, body: JSON.stringify({ results: [{ term: 'NAUSEA', count: 84 }, { term: 'VOMITING', count: 40 }] }) },
  );
  assert.deepEqual(ok, {
    status: 'ok',
    totalReports: 412,
    topReactions: [
      { term: 'Nausea', count: 84 },
      { term: 'Vomiting', count: 40 },
    ],
  });

  const none = parseFdaEvents({ status: 404, body: '{"error":{"message":"No matches found!"}}' }, null);
  assert.deepEqual(none, { status: 'ok', totalReports: 0, topReactions: [] });

  assert.deepEqual(parseFdaEvents({ status: 500, body: '' }, null), {
    status: 'unavailable',
    totalReports: null,
    topReactions: [],
  });
  assert.deepEqual(parseFdaEvents(null, null), {
    status: 'unavailable',
    totalReports: null,
    topReactions: [],
  });
});

test('trendLinksFor builds Google Trends and Pinterest Trends links for all 6 markets (mapping UK to GB)', () => {
  const links = trendLinksFor('berberine gummies');
  assert.deepEqual(
    links.map((l) => l.market),
    ['US', 'UK', 'DE', 'CA', 'AU', 'NZ'],
  );
  const uk = links.find((l) => l.market === 'UK')!;
  assert.match(uk.googleTrends, /geo=GB/);
  assert.match(uk.googleTrends, /q=berberine%20gummies/);
  assert.match(uk.pinterestTrends, /country=GB/);
  assert.match(uk.pinterestTrends, /berberine%20gummies/);
});

test('demandPrompt includes English and German views, FDA summary, and disclaimer', () => {
  const en = buildWikiSeries('en', 'Berberine', [
    { month: '2026-05', views: 10_000 },
    { month: '2026-06', views: 10_000 },
    { month: '2026-07', views: 10_000 },
    { month: '2026-08', views: 13_000 },
    { month: '2026-09', views: 13_000 },
    { month: '2026-10', views: 13_000 },
  ]);
  const de = buildWikiSeries('de', 'Berberin', [
    { month: '2026-05', views: 2_000 },
    { month: '2026-06', views: 2_000 },
    { month: '2026-07', views: 2_000 },
    { month: '2026-08', views: 2_200 },
    { month: '2026-09', views: 2_200 },
    { month: '2026-10', views: 2_200 },
  ]);
  const text = demandPrompt({
    term: 'Berberine',
    checkedAt: '2026-11-17T00:00:00.000Z',
    en,
    de,
    fda: { status: 'ok', totalReports: 412, topReactions: [{ term: 'Nausea', count: 84 }] },
    links: trendLinksFor('Berberine'),
  });
  assert.match(text, /Berberine/);
  assert.match(text, /English Wikipedia/);
  assert.match(text, /German Wikipedia/);
  assert.match(text, /openFDA CAERS/);
  assert.match(text, /does not prove the ingredient caused it/i);
});

test('trendLinksFor optionally appends SA and AE Gulf markets when includeGulf is true', () => {
  const withGulf = trendLinksFor('ceylon cinnamon', { includeGulf: true });
  assert.deepEqual(
    withGulf.map((l) => l.market),
    ['US', 'UK', 'DE', 'CA', 'AU', 'NZ', 'SA', 'AE'],
  );
  const sa = withGulf.find((l) => l.market === 'SA')!;
  const ae = withGulf.find((l) => l.market === 'AE')!;
  assert.match(sa.googleTrends, /geo=SA/);
  assert.match(ae.googleTrends, /geo=AE/);
});

test('STARTER_DEMAND_TERMS provide 5 valid ingredient starter chips', async () => {
  const { STARTER_DEMAND_TERMS, toWikiTitle } = await import('../src/shared/demand.ts');
  assert.equal(STARTER_DEMAND_TERMS.length, 5);
  assert.equal(new Set(STARTER_DEMAND_TERMS).size, 5);
  for (const term of STARTER_DEMAND_TERMS) {
    assert.ok(term.trim().length > 0 && term.length <= 100, term);
    assert.ok(toWikiTitle(term).length > 0, term);
    assert.equal(trendLinksFor(term).length, 6, term);
  }
});

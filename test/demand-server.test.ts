import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { checkDemand, listDemandChecks } from '../src/server/demand.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';
import { translateDemandSentenceAr } from '../src/shared/research-ar.ts';
import type { DemandResult, DemandSummary } from '../src/shared/demand.ts';

function monthlyItems(article: string) {
  return JSON.stringify({
    items: [
      { article, timestamp: '2026050100', views: 1000 },
      { article, timestamp: '2026060100', views: 1000 },
      { article, timestamp: '2026070100', views: 1000 },
      { article, timestamp: '2026080100', views: 1200 },
      { article, timestamp: '2026090100', views: 1200 },
      { article, timestamp: '2026100100', views: 1200 },
    ],
  });
}

test('reads English and German Wikipedia pageviews and openFDA CAERS, caches in SQLite, and falls back to opensearch on 404', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  let calls = 0;
  const fetcher: Fetcher = async (url) => {
    calls++;
    if (url.includes('/en.wikipedia/') && url.includes('/Ashwagandha/')) {
      return { status: 404, contentType: 'application/json', body: '', finalUrl: url };
    }
    if (url.startsWith('https://en.wikipedia.org/w/api.php')) {
      return {
        status: 200,
        contentType: 'application/json',
        body: '["Ashwagandha",["Withania somnifera"],[""],["https://en.wikipedia.org/wiki/Withania_somnifera"]]',
        finalUrl: url,
      };
    }
    if (url.includes('/en.wikipedia/') && url.includes('/Withania_somnifera/')) {
      return { status: 200, contentType: 'application/json', body: monthlyItems('Withania_somnifera'), finalUrl: url };
    }
    if (url.startsWith('https://de.wikipedia.org/w/api.php') && url.includes('action=query')) {
      return { status: 200, contentType: 'application/json', body: JSON.stringify({ query: { pages: { 7: { pageid: 7, title: 'Ashwagandha' } } } }), finalUrl: url };
    }
    if (url.includes('/de.wikipedia/') && url.includes('/Ashwagandha/')) {
      return { status: 200, contentType: 'application/json', body: monthlyItems('Ashwagandha'), finalUrl: url };
    }
    if (url.startsWith('https://api.fda.gov/food/event.json') && url.includes('count=reactions.exact')) {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: [{ term: 'NAUSEA', count: 25 }] }),
        finalUrl: url,
      };
    }
    if (url.startsWith('https://api.fda.gov/food/event.json')) {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ meta: { results: { total: 120 } } }),
        finalUrl: url,
      };
    }
    return { status: 404, contentType: 'application/json', body: '', finalUrl: url };
  };

  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops, demandFetcher: fetcher } });
  const res = await app.request('/api/demand', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'Ashwagandha' }),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as DemandResult;
  assert.equal(body.en.article, 'Withania somnifera');
  assert.equal(body.en.changePercent, 20);
  assert.equal(body.de.article, 'Ashwagandha');
  assert.equal(body.fda.totalReports, 120);
  assert.deepEqual(body.fda.topReactions, [{ term: 'Nausea', count: 25 }]);

  const callsBeforeCache = calls;
  const cached = await app.request('/api/demand', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'ashwagandha' }),
  });
  assert.equal(cached.status, 200);
  assert.equal(calls, callsBeforeCache, 'second lookup uses cached row with 0 network calls');

  const listRes = await app.request('/api/demand');
  assert.equal(listRes.status, 200);
  const list = (await listRes.json()) as DemandSummary[];
  assert.equal(list.length, 1);
  assert.equal(list[0].term, 'Ashwagandha');
  assert.equal(list[0].enChangePercent, 20);
  assert.equal(list[0].fdaReports, 120);
});

test('validates empty or overly long query with 400', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops } });
  const empty = await app.request('/api/demand', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '   ' }),
  });
  assert.equal(empty.status, 400);

  const long = await app.request('/api/demand', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'a'.repeat(150) }),
  });
  assert.equal(long.status, 400);
});

test('counts the real article behind a redirect and every day of the last full month', async () => {
  const db = openDatabase(':memory:');
  const pageviewUrls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    const json = (body: string) => ({ status: 200, contentType: 'application/json', body, finalUrl: url });
    if (url.startsWith('https://en.wikipedia.org/w/api.php') && url.includes('action=query')) {
      return json(JSON.stringify({ query: { redirects: [{ from: 'Milk thistle', to: 'Silybum marianum' }], pages: { 1: { pageid: 1, title: 'Silybum marianum' } } } }));
    }
    if (url.includes('/en.wikipedia/')) {
      pageviewUrls.push(url);
      return json(monthlyItems(url.includes('/Silybum_marianum/') ? 'Silybum_marianum' : 'Milk_thistle'));
    }
    return { status: 404, contentType: 'application/json', body: '', finalUrl: url };
  };
  const result = await checkDemand(db, 'milk thistle', { fetcher, now: () => new Date('2027-01-05T10:00:00Z') });
  assert.equal(result.en.article, 'Silybum marianum');
  assert.equal(pageviewUrls.length, 1);
  // Wikimedia counts up to the end date, so the first of the month would count only one day.
  assert.match(pageviewUrls[0], /\/monthly\/2026010100\/2026123100$/);
});

test('a refused Wikipedia read says "not read", never "no article", and is not kept', async () => {
  const db = openDatabase(':memory:');
  let refuse = true;
  const fetcher: Fetcher = async (url) => {
    if (refuse && url.includes('wikipedia')) return { status: 429, contentType: 'text/plain', body: 'too many requests', finalUrl: url };
    return { status: 404, contentType: 'application/json', body: '', finalUrl: url };
  };
  const unread = await checkDemand(db, 'garlic', { fetcher });
  assert.equal(unread.en.sentence, 'Wikipedia could not be read right now. Try again in a few minutes.');
  assert.equal(translateDemandSentenceAr(unread.en), 'تعذرت قراءة Wikipedia الآن. حاول مرة أخرى بعد بضع دقائق.');
  assert.equal(listDemandChecks(db).length, 0);
  refuse = false;
  const missing = await checkDemand(db, 'garlic', { fetcher });
  assert.equal(missing.en.sentence, 'No English Wikipedia article matched.');
  assert.equal(listDemandChecks(db).length, 1);
});

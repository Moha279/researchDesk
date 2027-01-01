import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { lookupShop, LookupError, type Fetcher } from '../src/server/shopspy/lookup.ts';
import { checkShop } from '../src/server/shopspy/check.ts';
import { buildWatchReport } from '../src/server/watch.ts';
import { watchReportText } from '../src/shared/report-text.ts';

function product(id: number, price: string) {
  return { id, title: `Product ${id}`, handle: `p-${id}`, created_at: '2026-09-01T00:00:00Z', variants: [{ price, available: true }] };
}

/** A fake Shopify store whose products and homepage scripts can change between checks. */
function fakeStore(state: { products: object[]; scripts: string }) {
  const fetcher: Fetcher = async (url) => {
    const ok = (body: string) => ({ status: 200, contentType: 'text/plain', body, finalUrl: url });
    const host = new URL(url).hostname;
    if (url.endsWith('/robots.txt')) return ok('User-agent: *\nDisallow: /checkout');
    if (url.includes('tranco-list.eu')) return ok('{"ranks":[]}');
    if (url.endsWith('/meta.json')) return ok('{"currency":"USD","country":"US"}');
    if (url.includes('products.json')) {
      const page = Number(new URL(url).searchParams.get('page'));
      return ok(JSON.stringify({ products: page === 1 ? state.products : [] }));
    }
    return ok(`<html><head><meta property="og:site_name" content="${host}">
<script>Shopify.shop = "x.myshopify.com";</script>${state.scripts}</head></html>`);
  };
  return fetcher;
}

const lookupWith = (fetcher: Fetcher) => (domain: string) => lookupShop(domain, { fetcher, pauseMs: 0 });

async function twoChecks() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const store = { products: [product(1, '20.00'), product(2, '30.00')], scripts: '' };
  const lookup = lookupWith(fakeStore(store));
  await checkShop('calm.example', { shops, lookup, now: () => new Date('2026-10-10T08:00:00Z') });
  await checkShop('other.example', { shops, lookup, now: () => new Date('2026-10-10T08:00:00Z') });
  shops.setTracked('calm.example', true);
  shops.setNiche('calm.example', 2);
  store.products = [product(1, '20.00'), product(2, '25.00'), product(4, '50.00')];
  store.scripts = '<script src="https://static.klaviyo.com/onsite.js"></script>';
  await checkShop('calm.example', { shops, lookup, now: () => new Date('2026-10-15T08:00:00Z') });
  await checkShop('other.example', { shops, lookup, now: () => new Date('2026-10-15T08:00:00Z') });
  return { db, shops };
}

test('the 7-day report lists launches, price moves and new apps for tracked shops only', async () => {
  const { db } = await twoChecks();
  const report = buildWatchReport(db, { days: 7, niche: null, now: new Date('2026-10-16T00:00:00Z') });
  assert.deepEqual(report.shops.map((s) => s.domain), ['calm.example']);
  const kinds = report.shops[0].changes.map((c) => `${c.kind}:${c.title}`).sort();
  assert.deepEqual(kinds, ['app_added:Klaviyo', 'new:Product 4', 'price:Product 2']);
  assert.equal(report.summary.shopsChanged, 1);
  assert.equal(report.summary.newProducts, 1);
  assert.equal(report.summary.priceDrops, 1);
  assert.equal(report.summary.priceRises, 0);
  assert.equal(report.summary.appChanges, 1);
  assert.equal(report.shops[0].niche, 2);
  assert.equal(report.shops[0].currency, 'USD');
});

test('the period and niche filters', async () => {
  const { db } = await twoChecks();
  const later = new Date('2026-10-30T00:00:00Z');
  assert.equal(buildWatchReport(db, { days: 7, niche: null, now: later }).shops[0].changes.length, 0);
  assert.equal(buildWatchReport(db, { days: 30, niche: null, now: later }).shops[0].changes.length, 3);
  assert.equal(buildWatchReport(db, { days: 30, niche: 1, now: later }).shops.length, 0);
  assert.equal(buildWatchReport(db, { days: 30, niche: 2, now: later }).shops.length, 1);
});

test('the report as text', async () => {
  const { db } = await twoChecks();
  const text = watchReportText(buildWatchReport(db, { days: 7, niche: null, now: new Date('2026-10-16T00:00:00Z') }));
  assert.match(text, /calm\.example/);
  assert.match(text, /New: Product 4 \(\$50\.00\)/);
  assert.match(text, /Price: Product 2 \$30\.00 → \$25\.00/);
  assert.match(text, /App added: Klaviyo/);

  const signed = watchReportText(
    watchReport([
      { ...watchShop('a.example', []), reviews: { total: 140, growth: -5 } },
      { ...watchShop('b.example', []), reviews: { total: 140, growth: 0 } },
    ]),
  );
  assert.match(signed, /- Reviews: 140 \(-5\)/);
  assert.doesNotMatch(signed, /\+-5/);
  assert.match(signed, /- Reviews: 140 \(0\)/);
});

test('Check all now keeps going when one shop fails, and remembers the failure', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const good = lookupWith(fakeStore({ products: [product(1, '10.00')], scripts: '' }));
  let failDown = false;
  const lookup = async (domain: string) => {
    if (domain === 'down.example' && failDown) throw new LookupError('Could not reach down.example.');
    return good(domain);
  };
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops, lookup } });
  for (const d of ['down.example', 'up.example']) {
    await app.request('/api/lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: d }) });
    await app.request(`/api/shops/${d}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tracked: true, niche: 1 }) });
  }
  failDown = true;
  const res = await app.request('/api/watch/check-all', { method: 'POST' });
  assert.deepEqual(await res.json(), { checked: 1, failed: ['down.example'] });
  assert.equal(shops.getReport('down.example')!.lastError, 'Could not reach down.example.');
  assert.equal(shops.getReport('up.example')!.lastError, null);
  assert.equal(shops.getReport('up.example')!.niche, 1);

  const watch = (await (await app.request('/api/watch?days=7')).json()) as { shops: { domain: string; lastError: string | null }[] };
  assert.equal(watch.shops.find((s) => s.domain === 'down.example')!.lastError, 'Could not reach down.example.');
});

test('every check reads review-platform counts, and Watch shows review growth', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const lookup = lookupWith(fakeStore({ products: [product(1, '10.00')], scripts: '' }));
  const reviewed: string[] = [];
  const reviews = async (domain: string, products: { id: string }[]) => {
    reviewed.push(`${domain}:${products.length}`);
  };
  // Untracked shops get the hero and store total too (the reader limits what it reads).
  await checkShop('calm.example', { shops, lookup, reviews, waitForExtras: true });
  assert.deepEqual(reviewed, ['calm.example:1']);
  shops.setTracked('calm.example', true);

  const { storeReviewCounts } = await import('../src/server/reviews.ts');
  const rd = (count: number) => ({ source: 'okendo' as const, count, rating: null, fiveShare: null, lowShare: null, asOf: null });
  storeReviewCounts(db, 'calm.example', '2026-09-15', new Map([['1', rd(100)]]));
  storeReviewCounts(db, 'calm.example', '2026-10-15', new Map([['1', rd(140)]]));
  const report = buildWatchReport(db, { days: 30, niche: null, now: new Date('2026-10-16T00:00:00Z') });
  assert.deepEqual(report.shops[0].reviews, { total: 140, growth: 40 });
  const weekly = buildWatchReport(db, { days: 7, niche: null, now: new Date('2026-10-16T00:00:00Z') });
  assert.equal(weekly.shops[0].reviews, null);
});

test('a search check answers right away; slow review and offer reads finish in the background', async () => {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const lookup = lookupWith(fakeStore({ products: [product(1, '10.00')], scripts: '' }));
  await checkShop('calm.example', { shops, lookup, waitForExtras: true });
  shops.setTracked('calm.example', true);
  let finish!: () => void;
  const slow = new Promise<void>((resolve) => (finish = resolve));
  let reviewsDone = false;
  const reviews = async () => {
    await slow;
    reviewsDone = true;
  };
  const report = await checkShop('calm.example', { shops, lookup, reviews, offers: () => slow, offersEveryMs: 0 });
  assert.equal(report.domain, 'calm.example');
  assert.equal(reviewsDone, false); // answered before the slow reads finished
  finish();
  await slow;
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(reviewsDone, true);

  // The daily tracker waits, so it reads one store at a time.
  let waited = false;
  await checkShop('calm.example', {
    shops,
    lookup,
    reviews: async () => {
      await new Promise((r) => setTimeout(r, 5));
      waited = true;
    },
    waitForExtras: true,
  });
  assert.equal(waited, true);
});

// ---------- Watch filters ----------
import { filterWatch } from '../src/shared/watch-filter.ts';
import type { WatchReport, WatchShop } from '../src/shared/watch.ts';

function watchShop(domain: string, changes: WatchShop['changes'], rank: WatchShop['rank'] = null): WatchShop {
  return { domain, name: domain, niche: null, currency: 'USD', checkedAt: '', lastError: null, changes, rank, reviews: null };
}
const change = (kind: WatchShop['changes'][number]['kind'], over: Partial<WatchShop['changes'][number]> = {}) => ({
  kind, productId: '1', title: 't', url: 'u', detectedAt: '2026-10-20', ...over,
});
function watchReport(shops: WatchShop[]): WatchReport {
  return { days: 7, niche: null, generatedAt: '2026-10-21T00:00:00Z', summary: { shopsChanged: 9, newProducts: 9, removed: 9, priceDrops: 9, priceRises: 9, appChanges: 9, offerChanges: 9, policyChanges: 0, funnelChanges: 0 }, shops };
}

test('filterWatch keeps chosen change types and recounts the summary', () => {
  const r = watchReport([
    watchShop('a', [change('new'), change('price', { oldPrice: 30, newPrice: 25 }), change('app_added', { detail: 'Klaviyo' })]),
    watchShop('b', [change('price', { oldPrice: 10, newPrice: 12 })]),
  ]);
  const drops = filterWatch(r, { types: ['drop'], onlyChanged: true, sort: 'changes' });
  assert.deepEqual(drops.shops.map((s) => [s.domain, s.changes.length]), [['a', 1]]);
  assert.equal(drops.summary.priceDrops, 1);
  assert.equal(drops.summary.newProducts, 0);
  assert.equal(drops.summary.shopsChanged, 1);
  const all = filterWatch(r, { types: [], onlyChanged: true, sort: 'changes' });
  assert.equal(all.summary.newProducts, 1);
  assert.equal(all.summary.priceRises, 1);
  assert.equal(all.summary.appChanges, 1);
});

test('only shops with changes', () => {
  const r = watchReport([watchShop('a', [change('new')]), watchShop('quiet', [])]);
  assert.deepEqual(filterWatch(r, { types: ['removed'], onlyChanged: true, sort: 'changes' }).shops, []);
  assert.equal(filterWatch(r, { types: ['removed'], onlyChanged: true, sort: 'changes' }).summary.shopsChanged, 0);
  assert.deepEqual(filterWatch(r, { types: [], onlyChanged: false, sort: 'name' }).shops.map((s) => s.domain), ['a', 'quiet']);
});

test('sort by rank climb puts unranked shops last', () => {
  const r = watchReport([
    watchShop('none', [change('new')]),
    watchShop('small', [change('new')], { latest: 5000, change: 10 }),
    watchShop('big', [change('new')], { latest: 4000, change: 900 }),
  ]);
  assert.deepEqual(filterWatch(r, { types: [], onlyChanged: true, sort: 'rank' }).shops.map((s) => s.domain), ['big', 'small', 'none']);
});

test('policy changes have their own Watch chip and count', () => {
  const r = watchReport([watchShop('a', [change('policy_change', { detail: 'Return window: 30 → 14 days' }), change('new')])]);
  const only = filterWatch(r, { types: ['policies'], onlyChanged: true, sort: 'changes' });
  assert.deepEqual(only.shops[0].changes.map((c) => c.kind), ['policy_change']);
  assert.equal(only.summary.policyChanges, 1);
  assert.equal(only.summary.newProducts, 0);
});

test('funnel changes have their own Watch chip and count', () => {
  const r = watchReport([watchShop('a', [change('funnel_change', { detail: 'Advertorial: Why Vets Recommend Uvola' }), change('new')])]);
  const only = filterWatch(r, { types: ['funnels'], onlyChanged: true, sort: 'changes' });
  assert.deepEqual(only.shops[0].changes.map((c) => c.kind), ['funnel_change']);
  assert.equal(only.summary.funnelChanges, 1);
  assert.equal(only.summary.newProducts, 0);
});

test('rankChange requires fresh reading, full span, and small gap', async () => {
  const { db } = await twoChecks();
  const ins = db.prepare('INSERT INTO shop_ranks (domain, date, rank) VALUES ($d, $date, $rank)');
  ins.run({ d: 'calm.example', date: '2026-10-01', rank: 5000 });
  ins.run({ d: 'calm.example', date: '2026-10-15', rank: 4000 });
  // Full 7d span missing a reading near 2026-10-08 -> rank is null.
  const week = buildWatchReport(db, { days: 7, niche: null, now: new Date('2026-10-16T00:00:00Z') }).shops[0]!.rank;
  assert.equal(week, null);
  // Stale (>14d after 2026-10-15) -> rank is null.
  const stale = buildWatchReport(db, { days: 30, niche: null, now: new Date('2026-11-15T00:00:00Z') }).shops[0]!.rank;
  assert.equal(stale, null);
  // Valid 7d reading added near 2026-10-08 -> positive climb (4500 -> 4000 = +500).
  ins.run({ d: 'calm.example', date: '2026-10-08', rank: 4500 });
  const fresh = buildWatchReport(db, { days: 7, niche: null, now: new Date('2026-10-16T00:00:00Z') }).shops[0]!.rank;
  assert.deepEqual(fresh, { latest: 4000, change: 500 });
});

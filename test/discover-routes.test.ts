import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createDiscoverRepo, type Site } from '../src/server/discover/discover-repo.ts';
import type { TrancoService } from '../src/server/discover/tranco.ts';
import type { DiscoverStatus } from '../src/shared/discover.ts';

function setup() {
  const db = openDatabase(':memory:');
  const discover = createDiscoverRepo(db);
  let sites: Site[] = [{ domain: 'pupford.com', rank: 10 }];
  const updates: boolean[] = [];
  const queued: string[] = [];
  let clock = Date.UTC(2026, 9, 20, 8);
  const tranco: TrancoService = {
    status: (): DiscoverStatus => ({ ...discover.state(), updating: false, lastError: null }),
    update: async ({ userClicked }) => {
      updates.push(userClicked);
      if (userClicked) {
        discover.applyScan(sites, new Date(clock), null);
        discover.setState(new Date(clock), 'TEST', sites.length);
      }
      return tranco.status();
    },
    sites: () => sites,
  };
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    discover: { repo: discover, tranco, ages: { queue: (d: string[]) => queued.push(...d) }, now: () => new Date(clock) },
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return {
    call,
    updates,
    queued,
    setSites: (s: Site[]) => (sites = s),
    advance: (ms: number) => (clock += ms),
    pets: () => discover.lists().find((l) => l.name === 'Pets')!.id,
  };
}

test('update needs a click the first time', async () => {
  const { call, updates, queued } = setup();
  const first = await call('GET', '/api/discover');
  assert.equal(first.status, 200);
  assert.equal(first.body.status.downloadedAt, null);
  assert.deepEqual(first.body.lists.map((l: { name: string }) => l.name), ['Pets', 'Supplements']);
  assert.deepEqual(updates, [false]);

  const clicked = await call('POST', '/api/discover/update');
  assert.equal(clicked.body.listId, 'TEST');
  assert.deepEqual(updates, [false, true]);
  assert.ok(queued.some((d) => d === 'pupford.com'), 'ages of the best rows are read after a scan');
});

test('the first visit shows no New tags and a later one does', async () => {
  const { call, setSites, advance, pets } = setup();
  await call('POST', '/api/discover/update');
  const id = pets();
  const firstVisit = await call('GET', `/api/discover/lists/${id}/rows?show=all&visit=1`);
  assert.deepEqual(firstVisit.body.rows.map((r: { isNew: boolean }) => r.isNew), [false]);

  advance(60_000);
  setSites([{ domain: 'pupford.com', rank: 10 }, { domain: 'happypaws.de', rank: 20 }]);
  await call('POST', '/api/discover/update');
  advance(2 * 60 * 60_000); // a later visit (within an hour would count as the same one)
  const second = await call('GET', `/api/discover/lists/${id}/rows?show=all&visit=1`);
  assert.deepEqual(
    second.body.rows.map((r: { domain: string; isNew: boolean }) => [r.domain, r.isNew]),
    [['pupford.com', false], ['happypaws.de', true]],
  );
  const onlyDe = await call('GET', `/api/discover/lists/${id}/rows?show=all&market=de`);
  assert.equal(onlyDe.body.total, 1);
});

test('bad words give a 400 with the readable message', async () => {
  const { call } = setup();
  const res = await call('POST', '/api/discover/lists', { name: 'X', words: 'ox', skip: '' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /at least 3 letters/);
});

test('lists can be created, edited and deleted; edits rescan', async () => {
  const { call } = setup();
  await call('POST', '/api/discover/update');
  const created = await call('POST', '/api/discover/lists', { name: 'Puppies', words: 'pup', skip: '' });
  assert.equal(created.status, 201);
  assert.equal(created.body.matchCount, 1);
  const edited = await call('PATCH', `/api/discover/lists/${created.body.id}`, { words: 'woof' });
  assert.equal(edited.body.matchCount, 0);
  const badEdit = await call('PATCH', `/api/discover/lists/${created.body.id}`, { name: 'ShouldNotPersist', words: 'ox' });
  assert.equal(badEdit.status, 400);
  const afterBad = (await call('GET', '/api/discover')).body.lists.find((l: { id: number }) => l.id === created.body.id) as { name: string };
  assert.equal(afterBad.name, 'Puppies');
  assert.equal((await call('DELETE', `/api/discover/lists/${created.body.id}`)).status, 204);
  assert.equal((await call('GET', `/api/discover/lists/${created.body.id}/rows`)).status, 404);
});

test('save and hide a site', async () => {
  const { call, pets } = setup();
  await call('POST', '/api/discover/update');
  assert.equal((await call('PUT', '/api/discover/sites/pupford.com/status', { status: 'hidden' })).status, 204);
  assert.equal((await call('GET', `/api/discover/lists/${pets()}/rows?show=all`)).body.total, 0);
  assert.equal((await call('GET', `/api/discover/lists/${pets()}/rows?show=hidden`)).body.total, 1);
  assert.equal((await call('PUT', '/api/discover/sites/pupford.com/status', { status: 'deleted' })).status, 400);
});

test('opening a shop page asks for its age', async () => {
  const { createShopsRepo } = await import('../src/server/shopspy/shops-repo.ts');
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  const viewed: string[] = [];
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: {
      shops,
      lookup: async (domain) => ({
        domain,
        url: `https://${domain}/`,
        home: { name: 'Pup', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
        country: null,
        products: [],
        productsTruncated: false,
        ranks: [],
        notes: [],
      }),
      onShopViewed: (d) => viewed.push(d),
    },
  });
  await app.request('/api/lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'pupford.com' }) });
  await app.request('/api/shops/pupford.com');
  assert.deepEqual(viewed, ['pupford.com', 'pupford.com']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createNichesRepo } from '../src/server/niches.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { NICHE_PALETTE } from '../src/shared/niches.ts';

const stamp = '2026-10-21T10:00:00Z';
const addShop = (db: ReturnType<typeof openDatabase>, domain: string, niche: string | null) =>
  db
    .prepare(
      `INSERT INTO shops (domain, url, name, is_shopify, products_available, first_checked_at, last_checked_at, niche)
       VALUES ($domain, $url, $domain, 1, 1, $s, $s, $niche)`,
    )
    .run({ domain, url: `https://${domain}/`, s: stamp, niche });
const addItem = (db: ReturnType<typeof openDatabase>, title: string, niche: string | null) =>
  db.prepare("INSERT INTO items (type, title, niche, created_at, updated_at) VALUES ('ad', $title, $niche, $s, $s)").run({ title, niche, s: stamp });

test('migration 10 gives every shop and item its niche', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-niches-'));
  const path = join(dir, 'research.db');
  const old = openDatabase(path, { upTo: 9 });
  addShop(old, 'pets.example', 'pets');
  addShop(old, 'none.example', null);
  addItem(old, 'Health ad', 'health');
  old.close();

  const db = openDatabase(path);
  const shop = (d: string) => (db.prepare('SELECT niche_id FROM shops WHERE domain = $d').get({ d }) as { niche_id: number | null }).niche_id;
  assert.equal(shop('pets.example'), 2);
  assert.equal(shop('none.example'), null);
  assert.equal((db.prepare('SELECT niche_id FROM items').get() as { niche_id: number }).niche_id, 1);
  const niches = createNichesRepo(db).list();
  assert.deepEqual(niches.map((n) => n.name), ['Health & Supplements', 'Pet Supplies']);
  assert.ok(niches[0].tags.includes('joint'));
  assert.ok(niches[1].trendIgnore.includes('puppy'));
  assert.ok(niches.every((n) => n.healthChecks));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('add, rename and reorder niches', () => {
  const db = openDatabase(':memory:');
  const repo = createNichesRepo(db);
  addShop(db, 'a.example', null);
  db.prepare('UPDATE shops SET niche_id = 1').run();
  const skin = repo.create({ name: 'Skin care', tags: ['serum', 'spf'], healthChecks: false });
  assert.equal(skin.colour, NICHE_PALETTE[2]);
  assert.equal(skin.position, 3);
  assert.equal(skin.healthChecks, false);
  repo.update(1, { name: 'Supplements' });
  assert.equal(repo.get(1)!.name, 'Supplements');
  assert.equal((db.prepare('SELECT niche_id FROM shops').get() as { niche_id: number }).niche_id, 1);
  repo.reorder([skin.id, 1, 2]);
  assert.deepEqual(repo.list().map((n) => n.id), [skin.id, 1, 2]);
});

test('names must be unique ignoring case', () => {
  const repo = createNichesRepo(openDatabase(':memory:'));
  repo.create({ name: 'Skin care' });
  assert.throws(() => repo.create({ name: 'skin care' }), /already exists/);
  assert.throws(() => repo.create({ name: '  ' }), /1–40 characters/);
  assert.throws(() => repo.create({ name: 'x'.repeat(41) }), /1–40 characters/);
  assert.throws(() => repo.update(1, { name: 'SKIN CARE' }), /already exists/);
});

test('deleting a niche reports usage and clears it', async () => {
  const db = openDatabase(':memory:');
  const app = createApp({ repo: createRepo(db), uploadsDir: '.' });
  addShop(db, 'a.example', null);
  addItem(db, 'One', null);
  addItem(db, 'Two', null);
  db.prepare('UPDATE shops SET niche_id = 2').run();
  db.prepare('UPDATE items SET niche_id = 2').run();
  const usage = await (await app.request('/api/niches/2/usage')).json();
  assert.deepEqual(usage, { shops: 1, items: 2 });
  assert.equal((await app.request('/api/niches/2', { method: 'DELETE' })).status, 204);
  assert.equal((db.prepare('SELECT niche_id FROM shops').get() as { niche_id: number | null }).niche_id, null);
  assert.equal((db.prepare('SELECT COUNT(*) n FROM items WHERE niche_id IS NOT NULL').get() as { n: number }).n, 0);
  assert.equal((await app.request('/api/niches/99/usage')).status, 404);
  const created = await app.request('/api/niches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Home' }) });
  assert.equal(created.status, 201);
  const list = (await (await app.request('/api/niches')).json()) as { name: string }[];
  assert.deepEqual(list.map((n) => n.name), ['Health & Supplements', 'Home']);
});

test('partial invalid niche update leaves existing fields unchanged', async () => {
  const db = openDatabase(':memory:');
  const app = createApp({ repo: createRepo(db), uploadsDir: '.' });
  const before = ((await (await app.request('/api/niches')).json()) as { id: number; colour: string; name: string }[])[0]!;
  const otherColour = NICHE_PALETTE.find((c) => c !== before.colour)!;
  const bad = await app.request(`/api/niches/${before.id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ colour: otherColour, name: '   ' }),
  });
  assert.equal(bad.status, 400);
  const after = ((await (await app.request('/api/niches')).json()) as { id: number; colour: string; name: string }[])[0]!;
  assert.equal(after.colour, before.colour);
  assert.equal(after.name, before.name);
});

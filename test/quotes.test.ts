import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';

test('migration 9 keeps items with their folders and tags', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-quotes-'));
  const path = join(dir, 'research.db');
  const old = openDatabase(path, { upTo: 8 });
  assert.equal((old.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 8);
  const stamp = new Date().toISOString();
  old.prepare("INSERT INTO items (type, title, created_at, updated_at) VALUES ('ad', 'Joint chews ad', $s, $s)").run({ s: stamp });
  old.prepare("INSERT INTO folder_items (folder_id, item_id, added_at) VALUES (1, 1, $s)").run({ s: stamp });
  old.prepare("INSERT INTO item_tags (item_id, tag) VALUES (1, 'joint')").run();
  old.close();

  const db = openDatabase(path);
  const repo = createRepo(db);
  const item = repo.getItem(1)!;
  assert.equal(item.title, 'Joint chews ad');
  assert.deepEqual(item.folderIds, [1]);
  assert.deepEqual(item.tags, ['joint']);
  const quote = repo.createItem({ type: 'quote', details: { quoteText: 'My dog runs again', kinds: ['result'] } });
  assert.equal(quote.type, 'quote');
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('a long quote gets a 300-character title and keeps its full text', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const text = 'word '.repeat(400).trim();
  const q = repo.createItem({ type: 'quote', details: { quoteText: text } });
  assert.equal(q.title.length, 300);
  assert.ok(q.title.endsWith('…'));
  assert.equal(q.details.quoteText, text);
  assert.ok(q.details.quoteKey);
});

test('saveQuotes skips duplicates by link, or by source and product', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const one = [{ text: 'Works great', kinds: ['result' as const] }];
  assert.equal(repo.saveQuotes({ quotes: one, link: 'https://youtu.be/a' }).saved.length, 1);
  assert.deepEqual(repo.saveQuotes({ quotes: one, link: 'https://youtu.be/a' }), { saved: [], already: 1, tooLong: 0 });
  assert.equal(repo.saveQuotes({ quotes: one, link: 'https://youtu.be/b' }).saved.length, 1);
  assert.equal(repo.saveQuotes({ quotes: one, source: 'amazon' }).saved.length, 1);
  assert.equal(repo.saveQuotes({ quotes: [{ text: '  works GREAT!', kinds: [] }], source: 'amazon' }).already, 1);
  assert.equal(repo.saveQuotes({ quotes: one, source: 'amazon', topic: 'dog joint chews' }).saved.length, 1);
  assert.equal(repo.saveQuotes({ quotes: one }).saved.length, 1, 'no link, no source, no product still saves once');
  assert.equal(repo.saveQuotes({ quotes: one }).already, 1);
  const saved = repo.listItems({ type: 'quote' });
  assert.equal(saved.length, 5);
  const withTopic = saved.find((q) => q.details.topic === 'dog joint chews')!;
  assert.deepEqual(withTopic.details.kinds, ['result']);
  assert.equal(withTopic.details.source, 'amazon');
});

test('risky filter skips quotes', () => {
  const repo = createRepo(openDatabase(':memory:'));
  repo.createItem({ type: 'quote', details: { quoteText: 'It cured his itching' } });
  repo.createItem({ type: 'ad', title: 'Cures itching fast' });
  assert.deepEqual(repo.listItems({ risky: true }).map((i) => i.type), ['ad']);
});

test('the quotes API saves, and refuses unknown kinds or sources', async () => {
  const db = openDatabase(':memory:');
  const app = createApp({ repo: createRepo(db), uploadsDir: '.' });
  const post = async (body: unknown) => {
    const res = await app.request('/api/quotes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const ok = await post({ quotes: [{ text: 'Finally he sleeps', kinds: ['result'] }], source: 'youtube', link: 'https://youtu.be/x', niche: 2 });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.saved[0].niche, 2);
  assert.equal(ok.body.saved[0].url, 'https://youtu.be/x');
  assert.equal((await post({ quotes: [{ text: 'Hello there friend', kinds: ['joy'] }] })).status, 400);
  assert.equal((await post({ quotes: [{ text: 'Hello there friend', kinds: [] }], source: 'tiktok' })).status, 400);
  assert.equal((await post({ quotes: [] })).status, 400);
});

test('editing a saved quote keeps its duplicate key', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const [q] = repo.saveQuotes({ quotes: [{ text: 'Works great for my dog', kinds: ['result'] }], source: 'amazon' }).saved;
  repo.updateItem(q.id, { details: { ...q.details, quoteText: 'Works great for my old dog' } });
  assert.equal(repo.saveQuotes({ quotes: [{ text: 'Works great for my dog', kinds: [] }], source: 'amazon' }).already, 1);
});

test('one quote that is too long does not stop the others from saving', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const res = repo.saveQuotes({ quotes: [{ text: 'x'.repeat(6000), kinds: [] }, { text: 'My dog loves these', kinds: ['result'] }] });
  assert.equal(res.saved.length, 1);
  assert.equal(res.tooLong, 1);
});

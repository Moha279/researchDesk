import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';

function setup() {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'research-desk-'));
  const app = createApp({ repo: createRepo(openDatabase(':memory:')), uploadsDir });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { app, call, uploadsDir, cleanup: () => rmSync(uploadsDir, { recursive: true, force: true }) };
}

test('item lifecycle over HTTP', async () => {
  const { call, cleanup } = setup();
  const folders = (await call('GET', '/api/folders')).body;
  assert.equal(folders.length, 2);

  const created = await call('POST', '/api/items', {
    type: 'shop',
    url: 'https://www.calmpaws.example/',
    niche: 2,
    tags: ['calming'],
    folderIds: [folders[1].id],
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'calmpaws.example');

  const listed = await call('GET', `/api/items?folder=${folders[1].id}&type=shop&niche=pets&tag=calming`);
  assert.deepEqual(listed.body.map((i: { id: number }) => i.id), [created.body.id]);

  const patched = await call('PATCH', `/api/items/${created.body.id}`, { rating: 5, notes: 'watch launches' });
  assert.equal(patched.body.rating, 5);

  assert.equal((await call('DELETE', `/api/items/${created.body.id}`)).status, 204);
  assert.equal((await call('GET', `/api/items/${created.body.id}`)).status, 404);
  cleanup();
});

test('bad input gets a readable 400', async () => {
  const { call, app, cleanup } = setup();
  const res = await call('POST', '/api/items', { type: 'ad', title: '' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'Title is required.');

  const broken = await app.request('/api/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{not json',
  });
  assert.equal(broken.status, 400);
  assert.equal((await call('PATCH', '/api/folders/abc', { name: 'x' })).status, 400);
  assert.equal((await call('DELETE', '/api/folders/999')).status, 404);
  cleanup();
});

test('folder create, nest and delete', async () => {
  const { call, cleanup } = setup();
  const parent = (await call('POST', '/api/folders', { name: 'Competitors' })).body;
  const child = await call('POST', '/api/folders', { name: 'Liver', parentId: parent.id });
  assert.equal(child.status, 201);
  assert.equal(child.body.parentId, parent.id);

  const moved = await call('PATCH', `/api/folders/${child.body.id}`, { parentId: null });
  assert.equal(moved.body.parentId, null);
  assert.equal((await call('DELETE', `/api/folders/${parent.id}`)).status, 204);
  cleanup();
});

test('image upload is saved and removed with its last item', async () => {
  const { app, call, uploadsDir, cleanup } = setup();
  const form = new FormData();
  form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'ad.png', { type: 'image/png' }));
  const res = await app.request('/api/uploads', { method: 'POST', body: form });
  assert.equal(res.status, 201);
  const { url } = (await res.json()) as { url: string };
  assert.match(url, /^\/uploads\/[0-9a-f-]+\.png$/);
  const file = join(uploadsDir, url.slice('/uploads/'.length));
  assert.ok(existsSync(file));

  const item = (await call('POST', '/api/items', { type: 'ad', title: 'with image', imageUrl: url })).body;
  await call('DELETE', `/api/items/${item.id}`);
  assert.ok(!existsSync(file));

  const text = new FormData();
  text.append('file', new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  assert.equal((await app.request('/api/uploads', { method: 'POST', body: text })).status, 400);
  cleanup();
});

test('nullable ad fields can be cleared with null', async () => {
  const { call, cleanup } = setup();
  const createdRes = await call('POST', '/api/items', {
    type: 'ad',
    title: 'Test ad',
    details: { platform: 'meta', format: 'video', awareness: 'unaware' },
  });
  assert.equal(createdRes.status, 201);
  const created = createdRes.body;
  assert.equal(created.details.platform, 'meta');
  const clearedRes = await call('PATCH', `/api/items/${created.id}`, {
    details: { platform: null, format: null, awareness: null },
  });
  assert.equal(clearedRes.status, 200);
  const cleared = clearedRes.body;
  assert.equal(cleared.details.platform, undefined);
  assert.equal(cleared.details.format, undefined);
  assert.equal(cleared.details.awareness, undefined);
  cleanup();
});

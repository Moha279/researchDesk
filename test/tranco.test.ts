import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createDiscoverRepo } from '../src/server/discover/discover-repo.ts';
import {
  createTrancoService,
  parseTrancoCsv,
  TRANCO_ID_URL,
  TRANCO_ZIP_URL,
  unzipFirstFile,
  type BinaryFetcher,
} from '../src/server/discover/tranco.ts';

/** A one-file zip, the way Tranco ships its list. */
function zip(name: string, text: string, method: 0 | 8 = 8): Buffer {
  const raw = Buffer.from(text);
  const data = method === 8 ? deflateRawSync(raw) : raw;
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(method, 8);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(raw.length, 22);
  header.writeUInt16LE(name.length, 26);
  return Buffer.concat([header, Buffer.from(name), data]);
}

const CSV = '1,pupford.com\r\n2,calmpaws.co.uk\r\nbad line\r\n3,example.com\r\n';
const HOUR = 60 * 60 * 1000;

function setup(body: () => Buffer = () => zip('top-1m.csv', CSV)) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-tranco-'));
  const repo = createDiscoverRepo(openDatabase(':memory:'));
  const calls: string[] = [];
  let clock = Date.UTC(2026, 9, 20, 8);
  const fetch: BinaryFetcher = async (url) => {
    calls.push(url);
    await new Promise((r) => setTimeout(r, 5));
    if (url === TRANCO_ID_URL) return { status: 200, body: Buffer.from('GQG5K') };
    return { status: 200, body: body() };
  };
  const service = createTrancoService({ repo, dataDir: dir, fetch, now: () => new Date(clock) });
  return {
    dir,
    repo,
    calls,
    service,
    advance: (ms: number) => (clock += ms),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('unzips and parses a Tranco file', () => {
  for (const method of [0, 8] as const) {
    assert.deepEqual(parseTrancoCsv(unzipFirstFile(zip('top-1m.csv', CSV, method))), [
      { domain: 'pupford.com', rank: 1 },
      { domain: 'calmpaws.co.uk', rank: 2 },
      { domain: 'example.com', rank: 3 },
    ]);
  }
  assert.throws(() => unzipFirstFile(Buffer.from('<html>')), /Not a zip file/);

  const truncated = Buffer.alloc(30);
  truncated.writeUInt32LE(0x04034b50, 0);
  truncated.writeUInt16LE(0, 8);
  truncated.writeUInt32LE(500, 18);
  truncated.writeUInt16LE(10, 26);
  assert.throws(() => unzipFirstFile(truncated), /Not a zip file/);

  const bomb = zip('top-1m.csv', '0'.repeat(105 * 1024 * 1024), 8);
  assert.throws(() => unzipFirstFile(bomb));
});

test('downloads only on a click the first time, then at most once a day', async () => {
  const { service, calls, advance, repo, cleanup } = setup();
  await service.update({ userClicked: false });
  assert.equal(calls.length, 0);

  const status = await service.update({ userClicked: true });
  assert.deepEqual(calls.filter((u) => u === TRANCO_ZIP_URL).length, 1);
  assert.equal(status.listId, 'GQG5K');
  assert.equal(status.siteCount, 3);
  assert.equal(status.lastError, null);
  const pets = repo.lists().find((l) => l.name === 'Pets')!.id;
  assert.deepEqual(repo.rows(pets, { show: 'all', offset: 0 }).rows.map((r) => r.domain), ['pupford.com', 'calmpaws.co.uk']);
  assert.deepEqual(service.sites().length, 3);

  advance(23 * HOUR);
  await service.update({ userClicked: true });
  assert.equal(calls.filter((u) => u === TRANCO_ZIP_URL).length, 1);

  advance(2 * HOUR);
  await service.update({ userClicked: false });
  assert.equal(calls.filter((u) => u === TRANCO_ZIP_URL).length, 2);
  cleanup();
});

test("a broken download keeps yesterday's list", async () => {
  let broken = false;
  const { service, advance, repo, dir, cleanup } = setup(() => (broken ? Buffer.from('<html>busy</html>') : zip('top-1m.csv', CSV)));
  await service.update({ userClicked: true });
  const file = readFileSync(join(dir, 'tranco', 'top-1m.csv'), 'utf8');
  const pets = repo.lists().find((l) => l.name === 'Pets')!.id;

  broken = true;
  advance(25 * HOUR);
  const status = await service.update({ userClicked: true });
  assert.match(status.lastError ?? '', /showing the last one/);
  assert.equal(repo.rows(pets, { show: 'all', offset: 0 }).total, 2);
  assert.equal(repo.rows(pets, { show: 'all', offset: 0 }).rows[0].rank, 1);
  assert.equal(readFileSync(join(dir, 'tranco', 'top-1m.csv'), 'utf8'), file);
  cleanup();
});

test('two clicks share one download', async () => {
  const { service, calls, cleanup } = setup();
  await Promise.all([service.update({ userClicked: true }), service.update({ userClicked: true })]);
  assert.equal(calls.filter((u) => u === TRANCO_ZIP_URL).length, 1);
  cleanup();
});

test('the list on disk is read back after a restart', async () => {
  const first = setup();
  await first.service.update({ userClicked: true });
  const again = createTrancoService({ repo: first.repo, dataDir: first.dir, fetch: async () => ({ status: 500, body: Buffer.alloc(0) }) });
  assert.equal(again.sites().length, 3);
  first.cleanup();
});

test('after a failed download the page waits an hour before trying again', async () => {
  let broken = false;
  const { service, calls, advance, cleanup } = setup(() => (broken ? Buffer.from('<html>') : zip('top-1m.csv', CSV)));
  await service.update({ userClicked: true });
  broken = true;
  advance(25 * HOUR);
  await service.update({ userClicked: false });
  const tries = calls.filter((u) => u === TRANCO_ZIP_URL).length;
  advance(10 * 60 * 1000);
  await service.update({ userClicked: false });
  assert.equal(calls.filter((u) => u === TRANCO_ZIP_URL).length, tries);
  advance(HOUR);
  await service.update({ userClicked: false });
  assert.equal(calls.filter((u) => u === TRANCO_ZIP_URL).length, tries + 1);
  cleanup();
});

test('a site already in the previous list is not New after the next download', async () => {
  let csv = '1,pupford.com\r\n2,pawlow.com\r\n';
  const { service, repo, advance, cleanup } = setup(() => zip('top-1m.csv', csv));
  const pets = () => repo.lists().find((l) => l.name === 'Pets')!;
  repo.updateList(pets().id, { words: 'pupford' });
  repo.rescanList(pets().id, [], new Date());
  await service.update({ userClicked: true });
  repo.updateList(pets().id, { words: 'pupford, pawlow, pawfresh' });
  repo.rescanList(pets().id, service.sites(), new Date(Date.UTC(2026, 9, 20, 9)));
  repo.visit(pets().id, new Date(Date.UTC(2026, 9, 20, 10)));
  csv = '1,pupford.com\r\n2,pawlow.com\r\n3,pawfresh.com\r\n';
  advance(25 * HOUR);
  await service.update({ userClicked: false });
  repo.visit(pets().id, new Date(Date.UTC(2026, 9, 21, 12)));
  const rows = repo.rows(pets().id, { show: 'new', offset: 0 }).rows.map((r) => r.domain);
  assert.deepEqual(rows, ['pawfresh.com']);
  cleanup();
});

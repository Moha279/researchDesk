import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../src/server/db.ts';
import { createBackupService, latestBackup, runBackup } from '../src/server/backup.ts';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'desk-backup-'));
  const uploadsDir = join(root, 'uploads');
  mkdirSync(uploadsDir);
  writeFileSync(join(uploadsDir, 'ad.png'), 'png');
  const backupRoot = join(root, 'backups');
  const db = openDatabase(join(root, 'research.db'));
  return { root, uploadsDir, backupRoot, db, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('a backup holds a working copy of the database and the uploads', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  const folder = await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 9, 12) });
  assert.equal(folder, join(backupRoot, '2026-10-19'));
  const copy = new DatabaseSync(join(folder, 'research.db'));
  const names = (copy.prepare('SELECT name FROM folders ORDER BY id').all() as { name: string }[]).map((r) => r.name);
  copy.close();
  assert.deepEqual(names, ['Health & Supplements', 'Pet Supplies']);
  assert.ok(existsSync(join(folder, 'uploads', 'ad.png')));
  assert.ok(existsSync(join(backupRoot, 'HOW-TO-RESTORE.txt')));
  assert.equal(latestBackup(backupRoot)?.date, '2026-10-19');
  db.close();
  cleanup();
});

test('only the 14 newest dated backups are kept; other folders are left alone', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  for (let day = 1; day <= 16; day++) mkdirSync(join(backupRoot, `2026-09-${String(day).padStart(2, '0')}`), { recursive: true });
  mkdirSync(join(backupRoot, 'my notes'));
  await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 9, 0) });
  const dated = readdirSync(backupRoot).filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort();
  assert.equal(dated.length, 14);
  assert.equal(dated[0], '2026-09-04');
  assert.equal(dated[13], '2026-10-19');
  assert.ok(existsSync(join(backupRoot, 'my notes')));
  db.close();
  cleanup();
});

test('backing up twice on one day keeps one folder', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 8, 0) });
  await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 18, 0) });
  assert.deepEqual(readdirSync(backupRoot).filter((n) => n !== 'HOW-TO-RESTORE.txt'), ['2026-10-19']);
  db.close();
  cleanup();
});

test('a backup that fails half-way leaves the earlier backup of the day untouched', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 8, 0) });
  db.close(); // the database copy step now fails
  await assert.rejects(runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 18, 0) }));
  assert.ok(existsSync(join(backupRoot, '2026-10-19', 'research.db')));
  assert.deepEqual(readdirSync(backupRoot).filter((n) => n !== 'HOW-TO-RESTORE.txt'), ['2026-10-19']);
  cleanup();
});

test('an unwritable backup location gives a readable error and is remembered', async () => {
  const { db, uploadsDir, root, cleanup } = setup();
  const notAFolder = join(root, 'file.txt');
  writeFileSync(notAFolder, 'x');
  const service = createBackupService(db, { uploadsDir, backupRoot: notAFolder });
  await assert.rejects(service.backupNow(new Date(2026, 9, 19, 9, 0)), /Backup failed/);
  assert.match(service.status().lastError ?? '', /Backup failed/);
  assert.equal(service.status().lastBackupAt, null);
  db.close();
  cleanup();
});

test('backup API reports status and backs up on request', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  const { createApp } = await import('../src/server/app.ts');
  const { createRepo } = await import('../src/server/repo.ts');
  const app = createApp({ repo: createRepo(db), uploadsDir, backup: createBackupService(db, { uploadsDir, backupRoot }) });
  const before = (await (await app.request('/api/backup')).json()) as { lastBackupAt: string | null };
  assert.equal(before.lastBackupAt, null);
  const res = await app.request('/api/backup', { method: 'POST' });
  assert.equal(res.status, 200);
  const after = (await res.json()) as { lastBackupAt: string | null; folder: string };
  assert.ok(after.lastBackupAt);
  assert.equal(after.folder, backupRoot);
  db.close();
  cleanup();
});

test('a backup that never finishes (blocked folder) fails with a clear message and does not block the next try', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  let calls = 0;
  const service = createBackupService(db, {
    uploadsDir,
    backupRoot,
    timeoutMs: 30,
    runner: () => {
      calls++;
      return new Promise<string>(() => {}); // a write Windows is silently holding back
    },
  });
  await assert.rejects(service.backupNow(new Date(2026, 9, 19, 9, 0)), /Backup failed: .*did not respond/);
  assert.match(service.status().lastError ?? '', /did not respond/);
  await assert.rejects(service.backupNow(new Date(2026, 9, 19, 9, 1)), /did not respond/);
  assert.equal(calls, 2);
  db.close();
  cleanup();
});

test('runBackup restores a stranded previous-* folder when its day is missing and cleans stale leftovers', async () => {
  const { db, uploadsDir, backupRoot, cleanup } = setup();
  mkdirSync(backupRoot, { recursive: true });
  const stranded = join(backupRoot, 'previous-2026-10-18-deadbeef');
  const staleUnfinished = join(backupRoot, 'unfinished-2026-10-17-cafebabe');
  const stalePrevious = join(backupRoot, 'previous-2026-10-16-0123abcd');
  mkdirSync(stranded);
  writeFileSync(join(stranded, 'marker.txt'), 'good');
  mkdirSync(staleUnfinished);
  mkdirSync(stalePrevious);

  await runBackup(db, { uploadsDir, backupRoot, now: new Date(2026, 9, 19, 9, 0) });

  assert.equal(existsSync(join(backupRoot, '2026-10-18', 'marker.txt')), true);
  assert.equal(existsSync(stranded), false);
  assert.equal(existsSync(staleUnfinished), false);
  assert.equal(existsSync(stalePrevious), false);
  assert.equal(existsSync(join(backupRoot, '2026-10-19', 'research.db')), true);
  const leftovers = readdirSync(backupRoot).filter((n) => n.startsWith('unfinished-') || n.startsWith('previous-'));
  assert.deepEqual(leftovers, []);
  db.close();
  cleanup();
});

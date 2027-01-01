// Daily copies of the database and screenshots, outside the project folder (spec §2).
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BackupStatus } from '../shared/backup.ts';

const DATED = /^\d{4}-\d{2}-\d{2}$/;
const PREVIOUS_RE = /^previous-(\d{4}-\d{2}-\d{2})-[0-9a-f]+$/;
const UNFINISHED_RE = /^unfinished-(\d{4}-\d{2}-\d{2})-[0-9a-f]+$/;
const INFO_FILE = 'backup-info.json';
const PARTIAL_PREFIX = 'unfinished-';

const RESTORE_HELP = `How to restore BrandPilot from a backup
=======================================

1. Stop BrandPilot (close its black window, or press Ctrl+C in it).
2. Open the project folder, then its "data" folder.
3. Rename "research.db" to "research-old.db" (keeps it just in case).
   Delete "research.db-wal" and "research.db-shm" if they are there.
4. Open the backup folder for the day you want (named like 2026-10-19).
5. Copy "research.db" from the backup into the "data" folder.
6. Copy the "uploads" folder from the backup into the "data" folder (replace files).
7. Start BrandPilot again.
`;

/** Backs up into `backupRoot/YYYY-MM-DD` (replacing today's), then keeps only the newest `keep`. */
export async function runBackup(
  db: DatabaseSync,
  opts: { uploadsDir: string; backupRoot: string; now: Date; keep?: number },
): Promise<string> {
  const keep = opts.keep ?? 14;
  const day = localDate(opts.now);
  const folder = join(opts.backupRoot, day);
  const suffix = randomUUID().slice(0, 8);
  // Built under a temporary name and swapped atomically, so a failed backup never replaces a good one.
  const partial = join(opts.backupRoot, `${PARTIAL_PREFIX}${day}-${suffix}`);
  const previous = join(opts.backupRoot, `previous-${day}-${suffix}`);
  await mkdir(opts.backupRoot, { recursive: true });
  const existing = await readdir(opts.backupRoot);
  for (const name of existing) {
    const m = PREVIOUS_RE.exec(name);
    if (!m) continue;
    const d = m[1]!;
    const target = join(opts.backupRoot, d);
    if (!existsSync(target)) {
      await rename(join(opts.backupRoot, name), target).catch(() => {});
    }
  }
  const dayMs = 24 * 60 * 60 * 1000;
  for (const name of await readdir(opts.backupRoot)) {
    const m = UNFINISHED_RE.exec(name) ?? PREVIOUS_RE.exec(name);
    if (!m) continue;
    const d = m[1]!;
    const full = join(opts.backupRoot, name);
    const st = await stat(full).catch(() => null);
    if (d < day || (st !== null && opts.now.getTime() - st.mtimeMs > dayMs)) {
      await rm(full, { recursive: true, force: true }).catch(() => {});
    }
  }
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial);
  try {
    // VACUUM INTO writes a consistent copy even while the app is using the database.
    db.exec(`VACUUM INTO '${join(partial, 'research.db').replace(/'/g, "''")}'`);
    if (existsSync(opts.uploadsDir)) await cp(opts.uploadsDir, join(partial, 'uploads'), { recursive: true });
    await writeFile(join(partial, INFO_FILE), JSON.stringify({ at: opts.now.toISOString() }));
  } catch (error) {
    await rm(partial, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  const hadPrevious = existsSync(folder);
  if (hadPrevious) {
    await rename(folder, previous);
  }
  try {
    await rename(partial, folder);
  } catch (error) {
    if (hadPrevious) await rename(previous, folder).catch(() => {});
    await rm(partial, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  if (hadPrevious) {
    await rm(previous, { recursive: true, force: true }).catch(() => {});
  }

  const help = join(opts.backupRoot, 'HOW-TO-RESTORE.txt');
  if (!existsSync(help)) await writeFile(help, RESTORE_HELP);

  const dated = (await readdir(opts.backupRoot)).filter((n) => DATED.test(n)).sort();
  for (const old of dated.slice(0, Math.max(0, dated.length - keep))) {
    await rm(join(opts.backupRoot, old), { recursive: true, force: true });
  }
  return folder;
}

export function latestBackup(backupRoot: string): { date: string; at: string } | null {
  if (!existsSync(backupRoot)) return null;
  let names: string[];
  try {
    names = readdirSync(backupRoot);
  } catch {
    return null;
  }
  const date = names.filter((n) => DATED.test(n)).sort().pop();
  if (!date) return null;
  let at = `${date}T00:00:00.000Z`;
  try {
    at = (JSON.parse(readFileSync(join(backupRoot, date, INFO_FILE), 'utf8')) as { at: string }).at;
  } catch {
    // Older or hand-made folder without info: the date is enough.
  }
  return { date, at };
}

const BACKUP_TIMEOUT_MS = 2 * 60 * 1000;

export function createBackupService(
  db: DatabaseSync,
  opts: {
    uploadsDir: string;
    backupRoot: string;
    timeoutMs?: number;
    runner?: (now: Date) => Promise<string>; // replaced in tests
  },
) {
  const runner = opts.runner ?? ((now: Date) => runBackup(db, { uploadsDir: opts.uploadsDir, backupRoot: opts.backupRoot, now }));
  const timeoutMs = opts.timeoutMs ?? BACKUP_TIMEOUT_MS;
  let lastError: string | null = null;
  let running: Promise<BackupStatus> | null = null;

  const status = (): BackupStatus => ({
    lastBackupAt: latestBackup(opts.backupRoot)?.at ?? null,
    folder: opts.backupRoot,
    lastError,
  });

  const backupNow = (now: Date = new Date()): Promise<BackupStatus> => {
    if (running) return running;
    // Windows security (e.g. Controlled folder access) can hold a write forever instead of refusing it.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`the backup folder did not respond. Windows may be blocking writes to ${opts.backupRoot}.`)),
        timeoutMs,
      );
    });
    running = Promise.race([runner(now), timeout])
      .then(() => {
        lastError = null;
        return status();
      })
      .catch((error: unknown) => {
        lastError = `Backup failed: ${error instanceof Error ? error.message : String(error)}`;
        throw new Error(lastError);
      })
      .finally(() => {
        clearTimeout(timer);
        running = null;
      });
    return running;
  };

  /** Runs a backup unless one already exists for today. */
  const runIfDue = async (now: Date = new Date()) => {
    if (latestBackup(opts.backupRoot)?.date === localDate(now)) return;
    await backupNow(now).catch((error: unknown) => console.warn(error instanceof Error ? error.message : error));
  };

  return { status, backupNow, runIfDue };
}

export type BackupService = ReturnType<typeof createBackupService>;

/** YYYY-MM-DD in the computer's own time zone, so "today" matches the user's calendar. */
function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

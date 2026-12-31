// The Tranco top-1M list for the Discover page: downloaded at most once a day, kept as a CSV in
// the data folder, scanned against the word lists (Discover spec: Where the data comes from).
import { inflateRawSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchPublicResponse, USER_AGENT } from '../shopspy/lookup.ts';
import type { DiscoverRepo, Site } from './discover-repo.ts';
import type { DiscoverStatus } from '../../shared/discover.ts';

export const TRANCO_ZIP_URL = 'https://tranco-list.eu/top-1m.csv.zip';
export const TRANCO_ID_URL = 'https://tranco-list.eu/top-1m-id';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ZIP_BYTES = 30 * 1024 * 1024;
const MAX_UNZIP_BYTES = 100 * 1024 * 1024;
const FAILED = 'Could not update the list; showing the last one.';
/** After a failed download, wait this long before trying again (the page asks on every visit). */
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;

export type BinaryFetcher = (url: string) => Promise<{ status: number; body: Buffer }>;

export const httpBinaryFetcher: BinaryFetcher = async (url) => {
  const { res } = await fetchPublicResponse(url, { 'user-agent': USER_AGENT }, 60_000);
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > MAX_ZIP_BYTES) {
    await res.body?.cancel();
    throw new Error(`Download too large (${length} bytes).`);
  }
  if (!res.body) return { status: res.status, body: Buffer.alloc(0) };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_ZIP_BYTES) {
        await reader.cancel();
        throw new Error(`Download too large (${total} bytes).`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return { status: res.status, body: Buffer.concat(chunks, total) };
};

/** The text of the first file in a zip. Uses the central directory when there is one (sizes may be missing up front). */
export function unzipFirstFile(zip: Buffer): string {
  if (zip.length < 30 || zip.readUInt32LE(0) !== 0x04034b50) throw new Error('Not a zip file');
  let method = zip.readUInt16LE(8);
  let size = zip.readUInt32LE(18);
  let headerAt = 0;
  // End of central directory record: 22 bytes plus an optional comment of up to 64 KB.
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) !== 0x06054b50) continue;
    const cd = zip.readUInt32LE(i + 16);
    if (cd + 46 <= zip.length && zip.readUInt32LE(cd) === 0x02014b50) {
      method = zip.readUInt16LE(cd + 10);
      size = zip.readUInt32LE(cd + 20);
      headerAt = zip.readUInt32LE(cd + 42);
    }
    break;
  }
  if (headerAt + 30 > zip.length || zip.readUInt32LE(headerAt) !== 0x04034b50) throw new Error('Not a zip file');
  const start = headerAt + 30 + zip.readUInt16LE(headerAt + 26) + zip.readUInt16LE(headerAt + 28);
  if (start > zip.length || size > zip.length - start) throw new Error('Not a zip file');
  const data = zip.subarray(start, start + size);
  if (method === 0) {
    if (data.length > MAX_UNZIP_BYTES) throw new Error('Zip entry too large');
    return data.toString('utf8');
  }
  if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_UNZIP_BYTES }).toString('utf8');
  throw new Error('Not a zip file');
}

/** Lines of "rank,domain"; anything else is skipped. */
export function parseTrancoCsv(csv: string): Site[] {
  const sites: Site[] = [];
  for (const line of csv.split(/\r?\n/)) {
    const comma = line.indexOf(',');
    if (comma < 1) continue;
    const rank = Number(line.slice(0, comma));
    const domain = line.slice(comma + 1).trim().toLowerCase();
    if (Number.isInteger(rank) && rank > 0 && domain.includes('.')) sites.push({ domain, rank });
  }
  return sites;
}

export function createTrancoService(deps: { repo: DiscoverRepo; dataDir: string; fetch?: BinaryFetcher; now?: () => Date }) {
  const fetchBinary = deps.fetch ?? httpBinaryFetcher;
  const now = deps.now ?? (() => new Date());
  const folder = join(deps.dataDir, 'tranco');
  const file = join(folder, 'top-1m.csv');
  let running: Promise<DiscoverStatus> | null = null;
  let lastError: string | null = null;
  let cache: Site[] | null = null;
  let failedAt: number | null = null;

  const status = (): DiscoverStatus => ({ ...deps.repo.state(), updating: running !== null, lastError });

  function sites(): Site[] {
    if (!cache) cache = existsSync(file) ? parseTrancoCsv(readFileSync(file, 'utf8')) : [];
    return cache;
  }

  async function download(): Promise<void> {
    const res = await fetchBinary(TRANCO_ZIP_URL);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const csv = unzipFirstFile(res.body);
    const fresh = parseTrancoCsv(csv);
    if (fresh.length === 0) throw new Error('The list was empty.');
    let listId = '';
    try {
      const id = await fetchBinary(TRANCO_ID_URL);
      if (id.status === 200) listId = id.body.toString('utf8').trim().slice(0, 40);
    } catch {
      // The id is only for reference.
    }
    // Written under a temporary name first, so a failure never leaves half a list.
    mkdirSync(folder, { recursive: true });
    const partial = `${file}.partial`;
    writeFileSync(partial, csv);
    try {
      // The list before this one decides which matches are really new to the top million.
      deps.repo.applyScan(fresh, now(), existsSync(file) ? sites() : null);
    } catch (error) {
      rmSync(partial, { force: true });
      throw error;
    }
    renameSync(partial, file);
    cache = fresh;
    deps.repo.setState(now(), listId, fresh.length);
  }

  /** Downloads a new list when the stored one is over a day old. The very first download needs a click. */
  function update(opts: { userClicked: boolean }): Promise<DiscoverStatus> {
    if (running) return running;
    const last = deps.repo.state().downloadedAt;
    if (!last && !opts.userClicked) return Promise.resolve(status());
    if (last && now().getTime() - Date.parse(last) < DAY_MS) return Promise.resolve(status());
    if (!opts.userClicked && failedAt !== null && now().getTime() - failedAt < RETRY_AFTER_FAILURE_MS) return Promise.resolve(status());
    running = download()
      .then(() => {
        lastError = null;
        failedAt = null;
      })
      .catch((error: unknown) => {
        console.warn(`Tranco list update failed: ${error instanceof Error ? error.message : error}`);
        lastError = FAILED;
        failedAt = now().getTime();
      })
      .then(() => {
        running = null;
        return status();
      });
    return running;
  }

  return { status, update, sites };
}

export type TrancoService = ReturnType<typeof createTrancoService>;

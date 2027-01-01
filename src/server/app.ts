import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NotFoundError, ValidationError, type Repo } from './repo.ts';
import { HttpError, jsonBody, UPLOAD_PATH } from './http-helpers.ts';
import { httpFetcher, LookupError, type Fetcher } from './http-fetch.ts';
import { API_PORT, DEV_UI_PORT } from '../shared/config.ts';
import { registerTeardownRoutes } from './teardown/routes.ts';
import type { BackupService } from './backup.ts';
import { registerShopRoutes, type ShopRouteDeps } from './shopspy/routes.ts';
import { registerDiscoverRoutes, type DiscoverRouteDeps } from './discover/routes.ts';
import { createNichesRepo, registerNicheRoutes } from './niches.ts';
import { createMcpCodes, type McpCodesRepo } from './mcp/codes.ts';
import { registerMcpRoutes } from './mcp/routes.ts';
import { ITEM_TYPES, type ItemFilter, type ItemSort, type ItemType } from '../shared/types.ts';
import { parseNicheParam } from '../shared/niches.ts';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: http: data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function defaultAllowedPorts(extra?: number[]): Set<number> {
  const ports = new Set<number>([API_PORT, DEV_UI_PORT]);
  const envPort = Number(process.env.RESEARCH_DESK_PORT);
  if (Number.isInteger(envPort) && envPort >= 1 && envPort <= 65535) ports.add(envPort);
  if (extra) {
    for (const p of extra) {
      if (Number.isInteger(p) && p >= 1 && p <= 65535) ports.add(p);
    }
  }
  return ports;
}

export function isAllowedLocalOrigin(origin: string, allowedPorts?: ReadonlySet<number>): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== '[::1]') {
      return false;
    }
    const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
    const allowed = allowedPorts ?? defaultAllowedPorts();
    return allowed.has(port);
  } catch {
    return false;
  }
}

export function isAllowedLocalHost(host: string): boolean {
  const m = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?$/i.exec(host.trim());
  if (!m) return false;
  if (m[1] === undefined) return true;
  const port = Number(m[1]);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/** Validates actual image magic bytes so spoofed HTML/text files cannot be saved as images. */
function detectImageExt(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return '.jpg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return '.png';
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return '.gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return '.webp';
  }
  return null;
}

export interface AppOptions {
  repo: Repo;
  uploadsDir: string;
  shops?: ShopRouteDeps;
  backup?: BackupService;
  discover?: DiscoverRouteDeps;
  /** Network access for teardowns; tests pass a fake. */
  teardownFetcher?: Fetcher;
  teardownPauseMs?: number;
  /** Optional Bearer token (`BRANDPILOT_MCP_TOKEN`) for POST /mcp auth. */
  mcpToken?: string;
  /** Optional MCP code store; defaults to `createMcpCodes(repo.db)`. */
  mcpCodes?: McpCodesRepo;
  /** Additional local ports accepted in Origin headers (e.g. active RESEARCH_DESK_PORT). */
  allowedPorts?: number[];
  /** Optional override for POST /mcp failed-auth rate limiting (used by tests). */
  authRateLimit?: { maxFailures: number; windowMs: number };
}

/** JSON API under /api and MCP under /mcp. Static files are mounted by main.ts. */
export function createApp({
  repo,
  uploadsDir,
  shops,
  backup,
  discover,
  teardownFetcher,
  teardownPauseMs,
  mcpToken,
  mcpCodes,
  allowedPorts,
  authRateLimit,
}: AppOptions) {
  const app = new Hono();
  const originPorts = defaultAllowedPorts(allowedPorts);

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status as 400 | 401 | 403 | 404 | 413 | 415 | 429 | 500 | 502);
    if (error instanceof ValidationError) return c.json({ error: error.message }, 400);
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof LookupError) return c.json({ error: error.message }, 502);
    if (error instanceof SyntaxError) return c.json({ error: 'Request body is not valid JSON.' }, 400);
    console.error(error);
    return c.json({ error: 'Something went wrong on the server.' }, 500);
  });

  // Block DNS-rebinding Host headers and add baseline security headers to every response (including 403).
  app.use('*', async (c, next) => {
    try {
      const host = c.req.header('host');
      if (host !== undefined && !isAllowedLocalHost(host)) {
        return c.json({ error: 'Forbidden host header.' }, 403);
      }
      await next();
    } finally {
      if (c.res) {
        c.res.headers.set('X-Content-Type-Options', 'nosniff');
        c.res.headers.set('X-Frame-Options', 'DENY');
        c.res.headers.set('Referrer-Policy', 'no-referrer');
        if (!c.res.headers.has('Content-Security-Policy')) {
          c.res.headers.set('Content-Security-Policy', STRICT_CSP);
        }
      }
    }
  });

  // CSRF guard for local /api/* routes: block cross-origin calls and non-JSON simple POSTs.
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin');
    if (origin && !isAllowedLocalOrigin(origin, originPorts)) {
      return c.json({ error: 'Forbidden cross-origin request.' }, 403);
    }
    const method = c.req.method;
    if ((method === 'POST' || method === 'PATCH' || method === 'PUT') && c.req.path !== '/api/uploads') {
      const contentType = c.req.header('content-type');
      if (contentType && !/^application\/json\b/i.test(contentType.trim())) {
        return c.json({ error: 'Content-Type must be application/json.' }, 415);
      }
    }
    await next();
  });

  // ---------- folders ----------

  app.get('/api/folders', (c) => c.json(repo.listFolders()));

  app.post('/api/folders', async (c) => {
    const body = await jsonBody(c);
    return c.json(repo.createFolder({ name: body.name as string, parentId: optionalId(body.parentId) }), 201);
  });

  app.patch('/api/folders/:id', async (c) => {
    const body = await jsonBody(c);
    return c.json(
      repo.updateFolder(pathId(c), {
        name: body.name as string | undefined,
        parentId: 'parentId' in body ? optionalId(body.parentId) : undefined,
        archived: body.archived as boolean | undefined,
      }),
    );
  });

  app.delete('/api/folders/:id', (c) => {
    repo.deleteFolder(pathId(c));
    return c.body(null, 204);
  });

  // ---------- items ----------

  app.get('/api/items', (c) => {
    const q = c.req.query();
    const filter: ItemFilter = {
      folderId: q.folder ? Number(q.folder) : undefined,
      type: ITEM_TYPES.includes(q.type as ItemType) ? (q.type as ItemType) : undefined,
      niche: parseNicheParam(q.niche),
      tag: q.tag || undefined,
      q: q.q || undefined,
      sort: (q.sort as ItemSort) || undefined,
      risky: q.risky === '1' || undefined,
    };
    if (filter.folderId !== undefined && !Number.isInteger(filter.folderId)) {
      throw new ValidationError('Bad folder id.');
    }
    return c.json(repo.listItems(filter));
  });

  app.get('/api/items/:id', (c) => {
    const item = repo.getItem(pathId(c));
    if (!item) throw new NotFoundError('Item not found.');
    return c.json(item);
  });

  app.post('/api/items', async (c) => c.json(repo.createItem((await jsonBody(c)) as never), 201));

  // Sentences saved from the Customer words page.
  app.post('/api/quotes', async (c) => c.json(repo.saveQuotes((await jsonBody(c)) as never), 201));

  app.patch('/api/items/:id', async (c) => {
    const body = await jsonBody(c);
    const before = repo.getItem(pathId(c));
    const item = repo.updateItem(pathId(c), body as never);
    if (before?.imageUrl && before.imageUrl !== item.imageUrl) await removeUnusedUpload(before.imageUrl);
    return c.json(item);
  });

  app.delete('/api/items/:id', async (c) => {
    const removed = repo.deleteItem(pathId(c));
    if (removed.imageUrl) await removeUnusedUpload(removed.imageUrl);
    return c.body(null, 204);
  });

  app.get('/api/tags', (c) => c.json(repo.listTags()));

  // ---------- uploads ----------

  app.post('/api/uploads', async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) throw new ValidationError('Choose an image file to upload.');
    const ext = IMAGE_TYPES[file.type];
    if (!ext) throw new ValidationError('Only JPG, PNG, WebP or GIF images are allowed.');
    if (file.size > MAX_UPLOAD_BYTES) throw new ValidationError('Image is too large (max 15 MB).');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = detectImageExt(bytes);
    if (detected !== ext) throw new ValidationError('File content does not match a valid JPG, PNG, WebP or GIF image.');
    const name = `${randomUUID()}${ext}`;
    await writeFile(join(uploadsDir, name), bytes);
    return c.json({ url: `/uploads/${name}` }, 201);
  });

  registerNicheRoutes(app, createNichesRepo(repo.db));
  if (shops) registerShopRoutes(app, shops);
  if (discover) registerDiscoverRoutes(app, discover);
  registerTeardownRoutes(app, { db: repo.db, fetcher: teardownFetcher ?? httpFetcher, pauseMs: teardownPauseMs });

  if (backup) {
    app.get('/api/backup', (c) => c.json(backup.status()));
    app.post('/api/backup', async (c) => {
      try {
        return c.json(await backup.backupNow());
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : String(error) }, 500);
      }
    });
  }

  registerMcpRoutes(app, { codes: mcpCodes ?? createMcpCodes(repo.db), token: mcpToken, allowedPorts: originPorts, authRateLimit });

  async function removeUnusedUpload(imageUrl: string) {
    if (!UPLOAD_PATH.test(imageUrl) || repo.countImageUses(imageUrl) > 0) return;
    await unlink(join(uploadsDir, imageUrl.slice('/uploads/'.length))).catch(() => {});
  }

  return app;
}

function pathId(c: Context): number {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) throw new ValidationError('Bad id.');
  return id;
}

function optionalId(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id)) throw new ValidationError('Bad folder id.');
  return id;
}

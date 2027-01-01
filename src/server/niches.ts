// The user's niche list: storage and API (every-niche spec).
import type { DatabaseSync } from 'node:sqlite';
import type { Hono } from 'hono';
import { transaction } from './db.ts';
import { jsonBody } from './http-helpers.ts';
import { NotFoundError, ValidationError } from './repo.ts';
import { NICHE_NAME_MAX, NICHE_PALETTE, type NicheInfo } from '../shared/niches.ts';

type Row = Record<string, unknown>;

const toNiche = (r: Row): NicheInfo => ({
  id: Number(r.id),
  name: String(r.name),
  colour: String(r.colour),
  tags: JSON.parse(String(r.tags)),
  trendIgnore: JSON.parse(String(r.trend_ignore)),
  healthChecks: Number(r.health_checks) === 1,
  position: Number(r.position),
});

function cleanName(name: unknown): string {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n || n.length > NICHE_NAME_MAX) throw new ValidationError(`A niche needs a name of 1–${NICHE_NAME_MAX} characters.`);
  return n;
}

function cleanWords(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new ValidationError(`${label} must be a list.`);
  return [...new Set(value.map((v) => String(v).trim().toLowerCase()).filter(Boolean))].slice(0, 100);
}

function cleanColour(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new ValidationError('Colour must look like #2f6f5e.');
  return value;
}

export interface NicheInput {
  name?: string;
  colour?: string;
  tags?: string[];
  trendIgnore?: string[];
  healthChecks?: boolean;
}

export type NichesRepo = ReturnType<typeof createNichesRepo>;

export function createNichesRepo(db: DatabaseSync) {
  const list = (): NicheInfo[] => (db.prepare('SELECT * FROM niches ORDER BY position, id').all() as Row[]).map(toNiche);
  const get = (id: number): NicheInfo | null => {
    const row = db.prepare('SELECT * FROM niches WHERE id = $id').get({ id }) as Row | undefined;
    return row ? toNiche(row) : null;
  };
  const mustGet = (id: number) => {
    const n = get(id);
    if (!n) throw new NotFoundError('Niche not found.');
    return n;
  };
  const nameTaken = (name: string, exceptId: number | null) =>
    !!db.prepare('SELECT 1 FROM niches WHERE lower(name) = lower($name) AND id IS NOT $except').get({ name, except: exceptId });

  function create(input: NicheInput): NicheInfo {
    const name = cleanName(input.name);
    if (nameTaken(name, null)) throw new ValidationError(`A niche called "${name}" already exists.`);
    const count = Number((db.prepare('SELECT COUNT(*) AS n FROM niches').get() as Row).n);
    const position = Number((db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM niches').get() as Row).p);
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO niches (name, colour, tags, trend_ignore, health_checks, position)
         VALUES ($name, $colour, $tags, $ignore, $health, $position)`,
      )
      .run({
        name,
        colour: input.colour === undefined ? NICHE_PALETTE[count % NICHE_PALETTE.length] : cleanColour(input.colour),
        tags: JSON.stringify(input.tags === undefined ? [] : cleanWords(input.tags, 'Tags')),
        ignore: JSON.stringify(input.trendIgnore === undefined ? [] : cleanWords(input.trendIgnore, 'Words Trends ignores')),
        health: input.healthChecks === false ? 0 : 1,
        position,
      });
    return mustGet(Number(lastInsertRowid));
  }

  function update(id: number, patch: NicheInput): NicheInfo {
    mustGet(id);
    const nextName = patch.name === undefined ? undefined : cleanName(patch.name);
    if (nextName !== undefined && nameTaken(nextName, id)) {
      throw new ValidationError(`A niche called "${nextName}" already exists.`);
    }
    const nextColour = patch.colour === undefined ? undefined : cleanColour(patch.colour);
    const nextTags = patch.tags === undefined ? undefined : JSON.stringify(cleanWords(patch.tags, 'Tags'));
    const nextIgnore =
      patch.trendIgnore === undefined ? undefined : JSON.stringify(cleanWords(patch.trendIgnore, 'Words Trends ignores'));
    if (patch.healthChecks !== undefined && typeof patch.healthChecks !== 'boolean') {
      throw new ValidationError('healthChecks must be true or false.');
    }
    const nextHealth = patch.healthChecks === undefined ? undefined : patch.healthChecks ? 1 : 0;
    transaction(db, () => {
      if (nextName !== undefined) db.prepare('UPDATE niches SET name = $name WHERE id = $id').run({ id, name: nextName });
      if (nextColour !== undefined) db.prepare('UPDATE niches SET colour = $c WHERE id = $id').run({ id, c: nextColour });
      if (nextTags !== undefined) db.prepare('UPDATE niches SET tags = $t WHERE id = $id').run({ id, t: nextTags });
      if (nextIgnore !== undefined) db.prepare('UPDATE niches SET trend_ignore = $t WHERE id = $id').run({ id, t: nextIgnore });
      if (nextHealth !== undefined) db.prepare('UPDATE niches SET health_checks = $h WHERE id = $id').run({ id, h: nextHealth });
    });
    return mustGet(id);
  }

  function reorder(ids: number[]): NicheInfo[] {
    const current = list().map((n) => n.id);
    if (!Array.isArray(ids) || ids.length !== current.length || current.some((id) => !ids.includes(id))) {
      throw new ValidationError('Send every niche id once, in the new order.');
    }
    transaction(db, () => ids.forEach((id, i) => db.prepare('UPDATE niches SET position = $p WHERE id = $id').run({ id, p: i + 1 })));
    return list();
  }

  function usage(id: number): { shops: number; items: number } {
    mustGet(id);
    const count = (table: string) => Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE niche_id = $id`).get({ id }) as Row).n);
    return { shops: count('shops'), items: count('items') };
  }

  /** Shops and items in this niche become "no niche". */
  function remove(id: number): void {
    mustGet(id);
    transaction(db, () => {
      db.prepare('UPDATE shops SET niche_id = NULL WHERE niche_id = $id').run({ id });
      db.prepare('UPDATE items SET niche_id = NULL WHERE niche_id = $id').run({ id });
      db.prepare('DELETE FROM niches WHERE id = $id').run({ id });
    });
  }

  /** For validation elsewhere: does this niche exist? */
  const exists = (id: number) => get(id) !== null;

  return { list, get, create, update, reorder, usage, remove, exists };
}

export function registerNicheRoutes(app: Hono, niches: NichesRepo) {
  const nicheId = (raw: string) => {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) throw new ValidationError('Bad niche id.');
    return id;
  };
  app.get('/api/niches', (c) => c.json(niches.list()));
  app.post('/api/niches', async (c) => c.json(niches.create((await jsonBody(c)) as NicheInput), 201));
  app.put('/api/niches/order', async (c) => c.json(niches.reorder(((await jsonBody(c)) as { ids: number[] }).ids)));
  app.patch('/api/niches/:id', async (c) => c.json(niches.update(nicheId(c.req.param('id')), (await jsonBody(c)) as NicheInput)));
  app.get('/api/niches/:id/usage', (c) => c.json(niches.usage(nicheId(c.req.param('id')))));
  app.delete('/api/niches/:id', (c) => {
    niches.remove(nicheId(c.req.param('id')));
    return c.body(null, 204);
  });
}

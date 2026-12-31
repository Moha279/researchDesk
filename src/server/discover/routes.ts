import type { Hono } from 'hono';
import { ValidationError } from '../repo.ts';
import type { DiscoverRepo } from './discover-repo.ts';
import type { TrancoService } from './tranco.ts';
import type { AgeReader } from '../store-age.ts';
import type { Market } from '../../shared/discover-match.ts';
import type { DiscoverFilter, DiscoverShow, DiscoverStatus } from '../../shared/discover.ts';

export interface DiscoverRouteDeps {
  repo: DiscoverRepo;
  tranco: TrancoService;
  ages?: Pick<AgeReader, 'queue'>;
  now?: () => Date;
}

const SHOWS: DiscoverShow[] = ['all', 'new', 'saved', 'hidden'];
const MARKETS: Market[] = ['com', 'uk', 'de', 'ca', 'au', 'nz', 'other'];
const RANKS = [100000, 250000, 500000] as const;
/** Ages are read for this many rows of each list after a scan, in the order the page opens with. */
const AGES_PER_LIST = 30;

export function registerDiscoverRoutes(app: Hono, { repo, tranco, ages, now = () => new Date() }: DiscoverRouteDeps) {
  const listId = (raw: string) => {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) throw new ValidationError('Bad list id.');
    return id;
  };

  const queueAges = () => {
    if (!ages) return;
    for (const list of repo.lists()) {
      const rows = repo.rows(list.id, { show: 'all', order: 'mid', offset: 0 }).rows;
      ages.queue(rows.filter((r) => !r.age && r.rank !== null).slice(0, AGES_PER_LIST).map((r) => r.domain));
    }
  };

  // After any update, read ages for the first rows the page shows (the reader skips ones it knows).
  const update = async (userClicked: boolean): Promise<DiscoverStatus> => {
    const before = repo.state().downloadedAt;
    const status = await tranco.update({ userClicked });
    if (status.downloadedAt !== before) queueAges();
    return status;
  };

  const text = (v: unknown, field: string): string | undefined => {
    if (v === undefined) return undefined;
    if (typeof v !== 'string') throw new ValidationError(`${field} must be text.`);
    return v;
  };

  app.get('/api/discover', (c) => {
    // A list over a day old refreshes in the background; the page shows the stored results meanwhile.
    void update(false).catch(() => {});
    return c.json({ status: tranco.status(), lists: repo.lists() });
  });

  app.post('/api/discover/update', async (c) => c.json(await update(true)));

  app.post('/api/discover/lists', async (c) => {
    const body = (await c.req.json()) as Record<string, unknown>;
    const list = repo.createList(text(body.name, 'name') ?? '', text(body.words, 'words') ?? '', text(body.skip, 'skip') ?? '');
    repo.rescanList(list.id, tranco.sites(), now());
    queueAges();
    return c.json(repo.lists().find((l) => l.id === list.id), 201);
  });

  app.patch('/api/discover/lists/:id', async (c) => {
    const id = listId(c.req.param('id'));
    const body = (await c.req.json()) as Record<string, unknown>;
    const patch = { name: text(body.name, 'name'), words: text(body.words, 'words'), skip: text(body.skip, 'skip') };
    repo.updateList(id, patch);
    if (patch.words !== undefined || patch.skip !== undefined) {
      repo.rescanList(id, tranco.sites(), now());
      queueAges();
    }
    return c.json(repo.lists().find((l) => l.id === id));
  });

  app.delete('/api/discover/lists/:id', (c) => {
    repo.deleteList(listId(c.req.param('id')));
    return c.body(null, 204);
  });

  app.get('/api/discover/lists/:id/rows', (c) => {
    const id = listId(c.req.param('id'));
    const q = (k: string) => c.req.query(k);
    const show = SHOWS.includes(q('show') as DiscoverShow) ? (q('show') as DiscoverShow) : 'all';
    const market = MARKETS.includes(q('market') as Market) ? (q('market') as Market) : undefined;
    const rank = Number(q('maxRank'));
    const maxRank = RANKS.find((r) => r === rank);
    const offset = Math.max(0, Math.floor(Number(q('offset')) || 0));
    const order = q('order') === 'mid' ? 'mid' : undefined;
    const filter: DiscoverFilter = { show, market, maxRank, order, offset };
    // Stamping the visit moves the old one to prev_visit_at, which is what this answer's New tags use.
    if (q('visit') === '1') repo.visit(id, now());
    return c.json(repo.rows(id, filter));
  });

  app.put('/api/discover/sites/:domain/status', async (c) => {
    const body = (await c.req.json()) as { status?: unknown };
    const status = body.status ?? null;
    if (status !== null && status !== 'saved' && status !== 'hidden') throw new ValidationError('Unknown status.');
    repo.setStatus(c.req.param('domain'), status);
    return c.body(null, 204);
  });
}

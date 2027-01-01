import type { Hono } from 'hono';
import type { DatabaseSync } from 'node:sqlite';
import { NotFoundError, ValidationError } from '../repo.ts';
import { jsonBody } from '../http-helpers.ts';
import type { Fetcher } from '../shopspy/lookup.ts';
import { normaliseLink, readTeardown } from './read-page.ts';
import { createTeardownRepo } from './teardown-repo.ts';
import { pageKey } from '../../shared/teardown.ts';

export function registerTeardownRoutes(app: Hono, deps: { db: DatabaseSync; fetcher: Fetcher; pauseMs?: number }) {
  const repo = createTeardownRepo(deps.db);
  // Two clicks on the same page share one read.
  const running = new Map<string, Promise<number>>();

  const idParam = (raw: string): number => {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) throw new ValidationError('Bad id.');
    return id;
  };

  app.post('/api/teardowns', async (c) => {
    const body = await jsonBody(c);
    const link = typeof body?.url === 'string' ? body.url : '';
    const key = pageKey(normaliseLink(link).href);
    let job = running.get(key);
    if (!job) {
      job = readTeardown(link, { fetcher: deps.fetcher, health: repo.healthFor, pauseMs: deps.pauseMs })
        .then((result) => repo.save(result, new Date()))
        .finally(() => running.delete(key));
      running.set(key, job);
    }
    const saved = repo.get(await job);
    if (!saved) throw new NotFoundError('Teardown not found.');
    return c.json(saved, 201);
  });

  app.get('/api/teardowns', (c) => c.json(repo.list()));

  app.get('/api/teardowns/:id', (c) => {
    const t = repo.get(idParam(c.req.param('id')));
    if (!t) throw new NotFoundError('Teardown not found.');
    return c.json(t);
  });

  app.delete('/api/teardowns/:id', (c) => {
    repo.remove(idParam(c.req.param('id')));
    return c.body(null, 204);
  });
}

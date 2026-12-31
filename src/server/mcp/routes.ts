import type { Hono } from 'hono';
import { fileURLToPath } from 'node:url';
import { isAllowedLocalOrigin } from '../app.ts';
import { ValidationError } from '../repo.ts';
import { MCP_AUTH_REQUIRED_ERROR } from '../../shared/mcp.ts';
import type { McpCodesRepo } from './codes.ts';
import { createMcpHandler, extractBearerToken, verifyBearerToken } from './server.ts';

/** The app's own folder: the page needs it to write the ready Claude Desktop text. */
const PROJECT_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Mounts MCP code management routes (`/api/mcp-codes`), JSON 404 for `/.well-known/*`,
 * and the Streamable HTTP MCP endpoint (`POST /mcp`).
 * Every `POST /mcp` request requires a valid named code or `BRANDPILOT_MCP_TOKEN`.
 */
export function registerMcpRoutes(app: Hono, opts: { codes: McpCodesRepo; token?: string }) {
  const { codes } = opts;
  const token = opts.token?.trim() || undefined;

  app.get('/api/mcp-codes', (c) => c.json(codes.list()));

  app.post('/api/mcp-codes', async (c) => {
    const body = await c.req.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new ValidationError('Request body must be a JSON object.');
    }
    const obj = body as Record<string, unknown>;
    return c.json({ ...codes.create(obj.label, obj.canSave), projectRoot: PROJECT_ROOT }, 201);
  });

  app.delete('/api/mcp-codes/:id', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id < 1) throw new ValidationError('Bad id.');
    codes.remove(id);
    return c.body(null, 204);
  });

  // AI clients probe OAuth discovery URLs after a 401; return JSON 404 instead of the SPA HTML.
  app.all('/.well-known/*', (c) => c.json({ error: 'Not found.' }, 404));

  app.get('/mcp', (c) => {
    c.header('Allow', 'POST');
    return c.json({ error: 'Use POST /mcp with a JSON-RPC 2.0 body.' }, 405);
  });

  app.post('/mcp', async (c) => {
    const origin = c.req.header('origin');
    if (origin && !isAllowedLocalOrigin(origin)) {
      return c.json({ error: 'Forbidden cross-origin MCP request.' }, 403);
    }

    const authHeader = c.req.header('authorization');
    let auth: { canSave: boolean } | null = null;
    if (token && verifyBearerToken(authHeader, token)) {
      auth = { canSave: true };
    } else {
      const bearer = extractBearerToken(authHeader);
      if (bearer) auth = codes.verify(bearer);
    }
    if (!auth) {
      c.header('WWW-Authenticate', 'Bearer');
      return c.json({ error: MCP_AUTH_REQUIRED_ERROR }, 401);
    }

    const contentType = c.req.header('content-type') ?? '';
    if (!/^application\/json\b/i.test(contentType.trim())) {
      return c.json({ error: 'Content-Type must be application/json.' }, 415);
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(
        { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON.' } },
        400,
      );
    }

    const handler = createMcpHandler({
      request: (path, init) => app.request(path, init),
      canSave: auth.canSave,
    });
    const response = await handler(body);
    if (response === null) return c.body(null, 202);
    return c.json(response, 200);
  });
}

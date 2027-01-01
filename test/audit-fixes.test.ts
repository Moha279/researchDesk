import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createMcpCodes } from '../src/server/mcp/codes.ts';
import { UPLOAD_PATH } from '../src/server/http-helpers.ts';
import { sanitizeErrorPaths } from '../src/server/mcp/server.ts';
import {
  isPrivateIp,
  isPublicWebPage,
  readBoundedBody,
  ResponseTooLargeError,
  USER_AGENT,
} from '../src/server/shopspy/lookup.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Fix 1: SSRF guards block private IPs, non-public URLs, and oversized chunked streams', async () => {
  for (const ip of [
    '127.0.0.1',
    '10.0.0.5',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '0:0:0:0:0:0:0:1',
    'fc00::1',
    'fe80::1',
    'fec0::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '0:0:0:0:0:ffff:127.0.0.1',
    '64:ff9b::127.0.0.1',
  ]) {
    assert.equal(isPrivateIp(ip), true, `${ip} must be private`);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946']) {
    assert.equal(isPrivateIp(ip), false, `${ip} must be public`);
  }
  assert.equal(isPublicWebPage(new URL('https://example.com/products/a')), true);
  assert.equal(isPublicWebPage(new URL('http://127.0.0.1:5317/')), false);
  assert.equal(isPublicWebPage(new URL('http://169.254.169.254/latest/meta-data/')), false);
  assert.equal(isPublicWebPage(new URL('http://localhost/admin')), false);

  const bigStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(60));
      controller.enqueue(new Uint8Array(60));
      controller.close();
    },
  });
  const bigRes = new Response(bigStream, { status: 200 });
  await assert.rejects(() => readBoundedBody(bigRes, 100), ResponseTooLargeError);

  const smallRes = new Response('hello world', { status: 200 });
  assert.equal(await readBoundedBody(smallRes, 100), 'hello world');
});

test('Fix 2: openDatabase sets PRAGMA busy_timeout to 5000ms', () => {
  const db = openDatabase(':memory:');
  try {
    const row = db.prepare('PRAGMA busy_timeout').get() as { timeout?: number; busy_timeout?: number };
    assert.equal(row.timeout ?? row.busy_timeout, 5000);
  } finally {
    db.close();
  }
});

test('Fix 3 & 4: /api/* blocks cross-origin and text/plain CSRF, and /api/uploads checks image magic bytes', async () => {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'bp-audit-'));
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const app = createApp({ repo, uploadsDir });
  try {
    const evilOrigin = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ type: 'ad', title: 'csrf' }),
    });
    assert.equal(evilOrigin.status, 403);

    const textPlain = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ type: 'ad', title: 'csrf' }),
    });
    assert.equal(textPlain.status, 415);

    const localOk = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5317', host: '127.0.0.1:5317' },
      body: JSON.stringify({ type: 'ad', title: 'legit' }),
    });
    assert.equal(localOk.status, 201);
    assert.equal(localOk.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(localOk.headers.get('x-frame-options'), 'DENY');
    assert.equal(localOk.headers.get('referrer-policy'), 'no-referrer');
    const csp = localOk.headers.get('content-security-policy') ?? '';
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /script-src 'self'/);

    const wrongPortOrigin = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:9999', host: '127.0.0.1:5317' },
      body: JSON.stringify({ type: 'ad', title: 'csrf' }),
    });
    assert.equal(wrongPortOrigin.status, 403);

    const noTypeMcpCode = await app.request('/api/mcp-codes', {
      method: 'POST',
      body: JSON.stringify({ label: 'bad' }),
    });
    assert.equal(noTypeMcpCode.status, 415);

    const nullBody = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'null',
    });
    assert.equal(nullBody.status, 400);

    const hugeBody = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'ad', title: 'x'.repeat(1_100_000) }),
    });
    assert.equal(hugeBody.status, 413);

    assert.equal(UPLOAD_PATH.test('/uploads/abc-123.png'), true);
    assert.equal(UPLOAD_PATH.test('/uploads/..'), false);
    assert.equal(UPLOAD_PATH.test('/uploads/../secret.png'), false);
    assert.equal(UPLOAD_PATH.test('/uploads/.hidden.png'), false);
    assert.equal(UPLOAD_PATH.test('/uploads/evil.svg'), false);

    const localhostOk = await app.request('/api/items', {
      method: 'GET',
      headers: { host: 'localhost:5318' },
    });
    assert.equal(localhostOk.status, 200);

    for (const [method, url] of [['GET', '/api/items'], ['GET', '/api/backup'], ['POST', '/mcp']] as const) {
      const badHost = await app.request(url, { method, headers: { host: 'evil.example:5317' } });
      assert.equal(badHost.status, 403, `${method} ${url} must reject foreign Host`);
      assert.equal(badHost.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(badHost.headers.get('x-frame-options'), 'DENY');
      assert.match(badHost.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    }

    const encodedLineCsrf = await app.request('/api/items%0a', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ type: 'ad', title: 'csrf' }),
    });
    assert.equal(encodedLineCsrf.status, 403);

    const spoofed = new FormData();
    spoofed.append('file', new File(['<html><script>alert(1)</script></html>'], 'evil.png', { type: 'image/png' }));
    const spoofRes = await app.request('/api/uploads', { method: 'POST', body: spoofed });
    assert.equal(spoofRes.status, 400);

    const realJpg = new FormData();
    realJpg.append('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], 'ok.jpg', { type: 'image/jpeg' }));
    const jpgRes = await app.request('/api/uploads', { method: 'POST', body: realJpg });
    assert.equal(jpgRes.status, 201);
  } finally {
    db.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  }
});

test('Fix 6: MCP teardown_product attaches nineBlockAudit and rejects unknown action', async () => {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'bp-audit-td-'));
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const fakeFetcher = async (url: string) => {
    if (url.endsWith('/robots.txt')) return { status: 404, contentType: 'text/plain', body: '', finalUrl: url };
    return {
      status: 200,
      contentType: 'text/html',
      body: '<html><head><title>Sleep Caps</title></head><body><h1>Deep Sleep Formula</h1><p>30-day money back guarantee. Subscribe and save 20%. 60 capsules.</p></body></html>',
      finalUrl: url,
    };
  };
  const codes = createMcpCodes(db);
  const { token } = codes.create('Audit test AI', true);
  const app = createApp({ repo, uploadsDir, teardownFetcher: fakeFetcher, teardownPauseMs: 0, mcpCodes: codes });
  const callTool = async (id: number, name: string, args: Record<string, unknown>) => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
    });
    const parsed = (await res.json()) as { result: { content: { text: string }[]; isError?: boolean } };
    return { isError: Boolean(parsed.result.isError), data: JSON.parse(parsed.result.content[0]!.text) as Record<string, unknown> };
  };
  try {
    const badAction = await callTool(1, 'teardown_product', { action: 'delete', id: 1 });
    assert.equal(badAction.isError, true);

    const runRes = await callTool(2, 'teardown_product', { action: 'run', url: 'https://calmstore.example/products/sleep' });
    assert.equal(runRes.isError, false);
    assert.ok(runRes.data.nineBlockAudit && typeof runRes.data.nineBlockAudit === 'object');
    const savedId = (runRes.data.teardown as { id: number }).id;

    const getRes = await callTool(3, 'teardown_product', { action: 'get', id: savedId });
    assert.equal(getRes.isError, false);
    assert.ok(getRes.data.nineBlockAudit && typeof getRes.data.nineBlockAudit === 'object');
  } finally {
    db.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  }
});

test('Fix 5, 7, 9: shared runtime, Vite /mcp proxy, BrandPilot User-Agent, and dead CSS removed', () => {
  const mainTs = read('../src/server/main.ts');
  const stdioTs = read('../src/server/mcp/stdio.ts');
  assert.match(mainTs, /createWorkspaceRuntime/);
  assert.match(stdioTs, /createWorkspaceRuntime/);

  const viteCfg = read('../vite.config.ts');
  assert.match(viteCfg, /['"]\/mcp['"]/);

  assert.match(USER_AGENT, /BrandPilot\//);
  assert.doesNotMatch(USER_AGENT, /ResearchDesk/);

  const css = read('../src/web/styles.css');
  assert.doesNotMatch(css, /\.brand-sub\b/);
  assert.doesNotMatch(css, /\.playbook-next-row\b/);
  assert.doesNotMatch(css, /\.playbook-next-meta\b/);
});

test('MCP auth rate limit returns 429 with Retry-After and sanitizeErrorPaths scrubs paths', async () => {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'bp-audit-rl-'));
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const codes = createMcpCodes(db);
  const { token: validToken } = codes.create('Valid AI', false);
  const app = createApp({
    repo,
    uploadsDir,
    mcpCodes: codes,
    authRateLimit: { maxFailures: 2, windowMs: 60_000 },
  });
  try {
    const callPing = (tok: string) =>
      app.request('/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      });
    assert.equal((await callPing('wrong')).status, 401);
    assert.equal((await callPing('wrong')).status, 401);
    const limited = await callPing('wrong');
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    // Valid token must still succeed even while bad callers are throttled.
    assert.equal((await callPing(validToken)).status, 200);
    assert.equal((await callPing('wrong')).status, 429);
  } finally {
    db.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  }

  const scrubbedWin = sanitizeErrorPaths('Failed reading C:\\Users\\alice\\Research Desk backups\\2026-12-14');
  assert.doesNotMatch(scrubbedWin, /alice|Research Desk backups/i);
  const scrubbedWinSlash = sanitizeErrorPaths('Failed reading C:/Users/alice/data/research.db');
  assert.doesNotMatch(scrubbedWinSlash, /alice|research\.db/i);
  const scrubbedUnc = sanitizeErrorPaths('Open \\\\fileserver\\private\\db failed');
  assert.doesNotMatch(scrubbedUnc, /fileserver|private/i);
  const scrubbedMnt = sanitizeErrorPaths('EACCES /mnt/c/Users/alice/data/research.db');
  assert.doesNotMatch(scrubbedMnt, /\/mnt\/c|alice/i);
  assert.equal(sanitizeErrorPaths('Website must start with http:// or https://.'), 'Website must start with http:// or https://.');
  assert.equal(
    sanitizeErrorPaths('Missing URL (e.g. "https://shop.example/home/sleep")'),
    'Missing URL (e.g. "https://shop.example/home/sleep")',
  );

  const mainTs = read('../src/server/main.ts');
  assert.match(mainTs, /closeAllConnections/);
  assert.match(mainTs, /if\s*\(closing\)\s*\{[\s\S]*?process\.exit\(1\)/);
});

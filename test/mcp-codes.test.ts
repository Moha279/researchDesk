import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo, NotFoundError, ValidationError } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { createDiscoverRepo } from '../src/server/discover/discover-repo.ts';
import { createTrancoService } from '../src/server/discover/tranco.ts';
import { createAgeReader } from '../src/server/store-age.ts';
import { createMcpCodes } from '../src/server/mcp/codes.ts';
import { createAuthorizedMcpHandler, processJsonRpcLine } from '../src/server/mcp/server.ts';
import {
  buildAgentPrompt,
  buildClaudeCodeCommand,
  buildMcpHttpConfig,
  buildMcpStdioConfig,
  isSavingCall,
  MCP_PROTOCOL_VERSION,
  toolsFor,
} from '../src/shared/mcp.ts';
import { filterCommands } from '../src/shared/command-palette.ts';
import { HELP } from '../src/shared/help.ts';
import { HELP_AR } from '../src/shared/help-ar.ts';
import { AR, EN } from '../src/shared/i18n.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function makeEnv(opts?: { mcpToken?: string }) {
  const dir = mkdtempSync(join(tmpdir(), 'brandpilot-mcp-codes-'));
  const uploadsDir = join(dir, 'uploads');
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const shops = createShopsRepo(db);
  const discoverRepo = createDiscoverRepo(db);
  const tranco = createTrancoService({ repo: discoverRepo, dataDir: dir });
  const ages = createAgeReader({ db });
  const codes = createMcpCodes(db);
  const fakeBackup = {
    status: () => ({ folder: 'C:\\Backups', lastBackupAt: '2026-12-16T10:00:00.000Z', lastError: null }),
    backupNow: async () => ({ folder: 'C:\\Backups', lastBackupAt: '2026-12-16T12:00:00.000Z', lastError: null }),
    runIfDue: async () => {},
  };

  const app = createApp({
    repo,
    uploadsDir,
    shops: { shops },
    discover: { repo: discoverRepo, tranco, ages },
    backup: fakeBackup,
    mcpToken: opts?.mcpToken,
  });

  const rpc = async (body: unknown, headers?: Record<string, string>) => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return {
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      json: text ? (JSON.parse(text) as Record<string, unknown>) : null,
    };
  };

  return {
    app,
    db,
    repo,
    shops,
    codes,
    rpc,
    cleanup: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('migration 19 keeps existing v18 data and adds mcp_codes table', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-mcp-mig-'));
  const dbPath = join(dir, 'research.db');
  try {
    const old = openDatabase(dbPath, { upTo: 18 });
    old.prepare("INSERT INTO demand_checks (term, checked_at, data) VALUES ('magnesium', '2026-12-15T00:00:00.000Z', '{}')").run();
    old.close();

    const db = openDatabase(dbPath);
    try {
      const { user_version: ver } = db.prepare('PRAGMA user_version').get() as { user_version: number };
      assert.equal(ver, 19);
      const demand = db.prepare("SELECT term FROM demand_checks WHERE term = 'magnesium'").get() as { term: string } | undefined;
      assert.equal(demand?.term, 'magnesium');

      const codes = createMcpCodes(db);
      const created = codes.create('Claude Code', false);
      assert.equal(codes.list().length, 1);
      assert.equal(codes.list()[0]!.id, created.code.id);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createMcpCodes creates bp_ tokens, stores only hash, validates label and canSave, verifies and removes', () => {
  const db = openDatabase(':memory:');
  try {
    const codes = createMcpCodes(db);

    const first = codes.create('  Claude Code on this PC  ', false);
    assert.match(first.token, /^bp_[A-Za-z0-9_-]{43}$/);
    assert.equal(first.code.label, 'Claude Code on this PC');
    assert.equal(first.code.canSave, false);
    assert.equal(first.code.lastUsedAt, null);

    // Neither list() nor the raw SQLite row ever contains the plain token
    const listed = codes.list();
    assert.equal(listed.length, 1);
    assert.ok(!JSON.stringify(listed).includes(first.token));
    assert.equal('token_hash' in (listed[0] as unknown as Record<string, unknown>), false);
    assert.equal('token' in (listed[0] as unknown as Record<string, unknown>), false);

    const rawRow = db.prepare('SELECT * FROM mcp_codes WHERE id = ?').get(first.code.id) as Record<string, unknown>;
    assert.ok(!JSON.stringify(rawRow).includes(first.token));
    assert.equal(typeof rawRow.token_hash, 'string');
    assert.notEqual(rawRow.token_hash, first.token);

    // Any canSave other than boolean true is Research (false)
    for (const nonBool of ['yes', 'true', 1, null, undefined, {}]) {
      const c = codes.create(`Test ${String(nonBool)}`, nonBool);
      assert.equal(c.code.canSave, false, `canSave=${String(nonBool)} must be false`);
    }
    const saveCode = codes.create('Full access', true);
    assert.equal(saveCode.code.canSave, true);

    // Validation errors for bad labels
    assert.throws(() => codes.create('', false), ValidationError);
    assert.throws(() => codes.create('   ', false), ValidationError);
    assert.throws(() => codes.create('a'.repeat(81), false), ValidationError);
    assert.throws(() => codes.create(123, false), ValidationError);
    assert.doesNotThrow(() => codes.create('a'.repeat(80), false));

    // Verify updates last_used_at
    assert.deepEqual(codes.verify(first.token), { canSave: false });
    assert.deepEqual(codes.verify(saveCode.token), { canSave: true });
    assert.equal(codes.verify('bp_wrong'), null);
    assert.equal(codes.verify(''), null);

    const afterVerify = codes.list().find((c) => c.id === first.code.id)!;
    assert.ok(afterVerify.lastUsedAt !== null);

    // Remove deletes and throws NotFoundError on unknown id
    codes.remove(first.code.id);
    assert.equal(codes.verify(first.token), null);
    assert.throws(() => codes.remove(first.code.id), NotFoundError);
  } finally {
    db.close();
  }
});

test('/api/mcp-codes CRUD, validation, newest-first order, and cross-origin CSRF protection', async () => {
  const { app, cleanup } = makeEnv();
  try {
    const emptyRes = await app.request('/api/mcp-codes');
    assert.equal(emptyRes.status, 200);
    assert.deepEqual(await emptyRes.json(), []);

    const badEmpty = await app.request('/api/mcp-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: '   ', canSave: false }),
    });
    assert.equal(badEmpty.status, 400);

    const badLong = await app.request('/api/mcp-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'x'.repeat(81), canSave: false }),
    });
    assert.equal(badLong.status, 400);

    const c1Res = await app.request('/api/mcp-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'First', canSave: 'yes' }),
    });
    assert.equal(c1Res.status, 201);
    const c1 = (await c1Res.json()) as { code: { id: number; label: string; canSave: boolean }; token: string };
    assert.equal(c1.code.canSave, false);
    // The page builds the Claude Desktop text from this, so nobody edits a path by hand.
    assert.ok(existsSync(join((c1 as unknown as { projectRoot: string }).projectRoot, 'src', 'server', 'mcp', 'stdio.ts')));
    assert.match(c1.token, /^bp_[A-Za-z0-9_-]{43}$/);

    const c2Res = await app.request('/api/mcp-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'Second', canSave: true }),
    });
    assert.equal(c2Res.status, 201);
    const c2 = (await c2Res.json()) as { code: { id: number; label: string; canSave: boolean }; token: string };
    assert.equal(c2.code.canSave, true);

    const listRes = await app.request('/api/mcp-codes');
    assert.equal(listRes.status, 200);
    const listText = await listRes.text();
    assert.ok(!listText.includes(c1.token));
    assert.ok(!listText.includes(c2.token));
    assert.ok(!listText.includes('token_hash'));
    const list = JSON.parse(listText) as { id: number; label: string }[];
    assert.deepEqual(list.map((c) => c.label), ['Second', 'First']);

    // Foreign origin blocked on POST and DELETE
    const evilPost = await app.request('/api/mcp-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ label: 'Evil', canSave: true }),
    });
    assert.equal(evilPost.status, 403);

    const evilDel = await app.request(`/api/mcp-codes/${c1.code.id}`, {
      method: 'DELETE',
      headers: { origin: 'https://evil.example' },
    });
    assert.equal(evilDel.status, 403);

    // Delete returns 204, then 404
    const del1 = await app.request(`/api/mcp-codes/${c1.code.id}`, { method: 'DELETE' });
    assert.equal(del1.status, 204);
    const del2 = await app.request(`/api/mcp-codes/${c1.code.id}`, { method: 'DELETE' });
    assert.equal(del2.status, 404);
  } finally {
    cleanup();
  }
});

test('POST /mcp enforces Origin (403), code (401), Content-Type (415), updates lastUsedAt, and protects resources', async () => {
  const { app, rpc, codes, cleanup } = makeEnv();
  try {
    // Missing header -> 401 mentioning Settings
    const noAuth = await rpc({ jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(noAuth.status, 401);
    assert.match(String(noAuth.json?.error), /Settings/);

    // Resource read without code -> 401
    const resNoAuth = await rpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'resources/read',
      params: { uri: 'brandpilot://workspace/summary' },
    });
    assert.equal(resNoAuth.status, 401);

    // Wrong code -> 401
    const wrong = await rpc({ jsonrpc: '2.0', id: 3, method: 'ping' }, { authorization: 'Bearer bp_not_a_real_code' });
    assert.equal(wrong.status, 401);
    assert.match(String(wrong.json?.error), /Settings/);

    // Code check runs before Content-Type check: no code + text/plain -> 401
    const noAuthPlain = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
    });
    assert.equal(noAuthPlain.status, 401);

    // Create valid code -> 200 and lastUsedAt set
    const { code, token } = codes.create('My AI', false);
    assert.equal(code.lastUsedAt, null);

    const okRes = await rpc({ jsonrpc: '2.0', id: 5, method: 'ping' }, { authorization: `Bearer ${token}` });
    assert.equal(okRes.status, 200);
    assert.deepEqual(okRes.json?.result, {});

    const updated = codes.list().find((c) => c.id === code.id)!;
    assert.ok(updated.lastUsedAt !== null);

    // Resource read with valid code -> 200
    const resOk = await rpc(
      { jsonrpc: '2.0', id: 6, method: 'resources/read', params: { uri: 'brandpilot://workspace/summary' } },
      { authorization: `Bearer ${token}` },
    );
    assert.equal(resOk.status, 200);

    // Foreign Origin with valid code -> 403
    const foreign = await rpc(
      { jsonrpc: '2.0', id: 7, method: 'ping' },
      { authorization: `Bearer ${token}`, origin: 'https://evil.example' },
    );
    assert.equal(foreign.status, 403);

    // Valid code + wrong Content-Type -> 415
    const badCt = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }),
    });
    assert.equal(badCt.status, 415);

    // Deleted code -> 401 immediately
    codes.remove(code.id);
    const deletedRes = await rpc({ jsonrpc: '2.0', id: 9, method: 'ping' }, { authorization: `Bearer ${token}` });
    assert.equal(deletedRes.status, 401);
    assert.match(String(deletedRes.json?.error), /Settings/);
  } finally {
    cleanup();
  }
});

test('mcpToken option works with empty mcp_codes table and has save permission', async () => {
  const { rpc, repo, cleanup } = makeEnv({ mcpToken: 'env_static_secret_token' });
  try {
    const auth = { authorization: 'Bearer env_static_secret_token' };
    const list = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, auth);
    assert.equal(list.status, 200);
    assert.equal((list.json?.result as { tools: unknown[] }).tools.length, 16);

    const saved = await rpc(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'save_item', arguments: { mode: 'item', type: 'ad', title: 'Static Token Ad' } },
      },
      auth,
    );
    assert.equal(saved.status, 200);
    const result = saved.json?.result as { isError?: boolean };
    assert.equal(Boolean(result.isError), false);
    assert.equal(repo.listItems({}).length, 1);
  } finally {
    cleanup();
  }
});

test('Research code hides and refuses every saving action, unknown/missing/bad-type action; Save code allows saving', async () => {
  const { rpc, codes, repo, db, cleanup } = makeEnv();
  try {
    const research = codes.create('Research only', false);
    const full = codes.create('Research and save', true);
    const rAuth = { authorization: `Bearer ${research.token}` };
    const sAuth = { authorization: `Bearer ${full.token}` };

    // toolsFor and tools/list filtering
    const rList = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, rAuth);
    assert.equal(rList.status, 200);
    const rTools = (rList.json?.result as { tools: { name: string; inputSchema: { properties: Record<string, { enum?: string[] }> } }[] }).tools;
    assert.equal(rTools.some((t) => t.name === 'set_shop_options'), false);
    assert.equal(rTools.some((t) => t.name === 'save_item'), false);
    const wsTool = rTools.find((t) => t.name === 'manage_workspace')!;
    assert.deepEqual(wsTool.inputSchema.properties.action.enum, ['backup_status']);
    const discTool = rTools.find((t) => t.name === 'discover_stores')!;
    assert.deepEqual(discTool.inputSchema.properties.action.enum, ['overview', 'rows']);

    // Full tools list is not mutated
    assert.equal(toolsFor(true).length, 16);

    // Pure isSavingCall checks including unknown/missing/wrongly typed actions
    assert.equal(isSavingCall('set_shop_options', { domain: 'a.com' }), true);
    assert.equal(isSavingCall('save_item', {}), true);
    assert.equal(isSavingCall('manage_workspace', { action: 'backup_status' }), false);
    assert.equal(isSavingCall('manage_workspace', {}), true);
    assert.equal(isSavingCall('manage_workspace', { action: 'unknown_op' }), true);
    assert.equal(isSavingCall('manage_workspace', { action: 123 }), true);
    assert.equal(isSavingCall('discover_stores', {}), false);
    assert.equal(isSavingCall('discover_stores', { action: 'overview' }), false);
    assert.equal(isSavingCall('discover_stores', { action: 'rows', listId: 1 }), false);
    assert.equal(isSavingCall('discover_stores', { action: 'create_list' }), true);
    assert.equal(isSavingCall('discover_stores', { action: 'set_status' }), true);
    assert.equal(isSavingCall('discover_stores', { action: 'unknown_op' }), true);
    assert.equal(isSavingCall('discover_stores', { action: ['overview'] }), true);

    // Record DB counts before trying every saving call with Research code
    const beforeFolders = repo.listFolders().length;
    const beforeItems = repo.listItems({}).length;
    const beforeNiches = (db.prepare('SELECT COUNT(*) AS n FROM niches').get() as { n: number }).n;
    const beforeLists = (db.prepare('SELECT COUNT(*) AS n FROM discover_lists').get() as { n: number }).n;

    const savingCalls: [string, Record<string, unknown>][] = [
      ['set_shop_options', { domain: 'example.com', tracked: true }],
      ['save_item', { mode: 'item', type: 'ad', title: 'Blocked Ad' }],
      ['save_item', { mode: 'quotes', quotes: [{ text: 'Great product' }] }],
      ['manage_workspace', { action: 'create_folder', name: 'Blocked Folder' }],
      ['manage_workspace', { action: 'rename_folder', id: 1, name: 'Renamed' }],
      ['manage_workspace', { action: 'create_niche', name: 'Blocked Niche' }],
      ['manage_workspace', { action: 'backup_now' }],
      ['manage_workspace', { action: 'drop_all' }],
      ['manage_workspace', {}],
      ['manage_workspace', { action: 99 }],
      ['discover_stores', { action: 'create_list', name: 'Blocked List', words: 'sleep' }],
      ['discover_stores', { action: 'set_status', domain: 'example.com', status: 'saved' }],
      ['discover_stores', { action: 'delete_all' }],
      ['discover_stores', { action: ['overview'] }],
      ['teardown_product', { action: 'delete', id: 1 }],
      ['teardown_product', { action: 42 }],
    ];

    let reqId = 10;
    for (const [name, args] of savingCalls) {
      const res = await rpc(
        { jsonrpc: '2.0', id: reqId++, method: 'tools/call', params: { name, arguments: args } },
        rAuth,
      );
      assert.equal(res.status, 200, `${name} ${JSON.stringify(args)}`);
      const result = res.json?.result as { isError?: boolean; content: { text: string }[] };
      assert.equal(result.isError, true, `${name} ${JSON.stringify(args)} must be refused`);
      assert.match(result.content[0]!.text, /research only/i, `${name} ${JSON.stringify(args)}`);
    }

    // Database unchanged
    assert.equal(repo.listFolders().length, beforeFolders);
    assert.equal(repo.listItems({}).length, beforeItems);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM niches').get() as { n: number }).n, beforeNiches);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM discover_lists').get() as { n: number }).n, beforeLists);

    // Research code can still call allowed research actions
    const wsRead = await rpc(
      { jsonrpc: '2.0', id: reqId++, method: 'tools/call', params: { name: 'manage_workspace', arguments: { action: 'backup_status' } } },
      rAuth,
    );
    assert.equal((wsRead.json?.result as { isError?: boolean }).isError ?? false, false);

    const discRead = await rpc(
      { jsonrpc: '2.0', id: reqId++, method: 'tools/call', params: { name: 'discover_stores', arguments: { action: 'overview' } } },
      rAuth,
    );
    assert.equal((discRead.json?.result as { isError?: boolean }).isError ?? false, false);

    // "Research and save" code CAN save
    const saved = await rpc(
      {
        jsonrpc: '2.0',
        id: reqId++,
        method: 'tools/call',
        params: { name: 'save_item', arguments: { mode: 'item', type: 'ad', title: 'Allowed Ad' } },
      },
      sAuth,
    );
    assert.equal(saved.status, 200);
    assert.equal(Boolean((saved.json?.result as { isError?: boolean }).isError), false);
    assert.equal(repo.listItems({}).length, beforeItems + 1);
  } finally {
    cleanup();
  }
});

test('tool arguments cannot traverse API paths to reach /api/mcp-codes', async () => {
  const { rpc, codes, cleanup } = makeEnv();
  try {
    const secretLabel = 'TopSecretCodeLabel999';
    const { token } = codes.create(secretLabel, true);
    const auth = { authorization: `Bearer ${token}` };

    const attacks = ['../mcp-codes', '..%2Fmcp-codes', 'mcp-codes?x=', '..', '.'];
    let id = 1;
    for (const domain of attacks) {
      const reportRes = await rpc(
        { jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name: 'get_shop_report', arguments: { domain } } },
        auth,
      );
      assert.equal(reportRes.status, 200);
      const r1 = reportRes.json?.result as { isError?: boolean; content: { text: string }[] };
      assert.equal(r1.isError, true, `get_shop_report(${domain}) must error`);
      assert.doesNotMatch(r1.content[0]!.text, new RegExp(secretLabel));

      const optRes = await rpc(
        { jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name: 'set_shop_options', arguments: { domain, tracked: true } } },
        auth,
      );
      const r2 = optRes.json?.result as { isError?: boolean; content: { text: string }[] };
      assert.equal(r2.isError, true, `set_shop_options(${domain}) must error`);
      assert.doesNotMatch(r2.content[0]!.text, new RegExp(secretLabel));

      const discRes = await rpc(
        {
          jsonrpc: '2.0',
          id: id++,
          method: 'tools/call',
          params: { name: 'discover_stores', arguments: { action: 'set_status', domain, status: 'saved' } },
        },
        auth,
      );
      const r3 = discRes.json?.result as { isError?: boolean; content: { text: string }[] };
      assert.equal(r3.isError, true, `discover_stores set_status(${domain}) must error`);
      assert.doesNotMatch(r3.content[0]!.text, new RegExp(secretLabel));
    }
    assert.equal(codes.list().length, 1);
  } finally {
    cleanup();
  }
});

test('GET /.well-known/* returns 404 JSON instead of HTML', async () => {
  const { app, cleanup } = makeEnv();
  try {
    const res1 = await app.request('/.well-known/oauth-protected-resource');
    assert.equal(res1.status, 404);
    assert.match(res1.headers.get('content-type') ?? '', /application\/json/i);
    const body1 = (await res1.json()) as { error?: string };
    assert.ok(typeof body1.error === 'string');

    const res2 = await app.request('/.well-known/oauth-authorization-server');
    assert.equal(res2.status, 404);
    assert.match(res2.headers.get('content-type') ?? '', /application\/json/i);
  } finally {
    cleanup();
  }
});

test('stdio authorized handler verifies code on every message and stops at once when disconnected', async () => {
  const { app, codes, cleanup } = makeEnv();
  try {
    // Missing code -> every request gets JSON-RPC error mentioning Settings; notifications emit nothing
    const noCodeHandler = createAuthorizedMcpHandler({
      request: (path, init) => app.request(path, init),
      authorize: () => null,
    });

    const noCodeInit = await processJsonRpcLine(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: MCP_PROTOCOL_VERSION } }),
      noCodeHandler,
    );
    assert.ok(noCodeInit);
    assert.match((JSON.parse(noCodeInit).error as { message: string }).message, /Settings/);

    const noCodeRes = await processJsonRpcLine(
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'brandpilot://workspace/summary' } }),
      noCodeHandler,
    );
    assert.ok(noCodeRes);
    assert.match((JSON.parse(noCodeRes).error as { message: string }).message, /Settings/);

    const noCodeNotif = await processJsonRpcLine(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      noCodeHandler,
    );
    assert.equal(noCodeNotif, null);

    // Valid Research code -> works until disconnected, then immediately fails
    const { code, token } = codes.create('Desktop AI', false);
    const stdioHandler = createAuthorizedMcpHandler({
      request: (path, init) => app.request(path, init),
      authorize: () => codes.verify(token),
    });

    const pingOk = await processJsonRpcLine(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }), stdioHandler);
    assert.ok(pingOk);
    assert.deepEqual(JSON.parse(pingOk).result, {});

    const saveRefused = await processJsonRpcLine(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'save_item', arguments: { mode: 'item', type: 'ad', title: 'No' } },
      }),
      stdioHandler,
    );
    assert.ok(saveRefused);
    assert.equal(JSON.parse(saveRefused).result.isError, true);

    codes.remove(code.id);
    const afterDisconnect = await processJsonRpcLine(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'ping' }), stdioHandler);
    assert.ok(afterDisconnect);
    assert.match((JSON.parse(afterDisconnect).error as { message: string }).message, /Settings/);
  } finally {
    cleanup();
  }
});

test('MCP command and config builders include the code cleanly', () => {
  assert.equal(
    buildClaudeCodeCommand('http://127.0.0.1:5317', 'bp_x'),
    'claude mcp add --scope user --transport http brandpilot http://127.0.0.1:5317/mcp --header "Authorization: Bearer bp_x"',
  );
  assert.equal(
    buildClaudeCodeCommand('http://127.0.0.1:5317/', 'bp_x'),
    'claude mcp add --scope user --transport http brandpilot http://127.0.0.1:5317/mcp --header "Authorization: Bearer bp_x"',
  );

  const httpCfg = JSON.parse(buildMcpHttpConfig('http://127.0.0.1:5317/', 'bp_secret')) as {
    mcpServers: { brandpilot: { url: string; headers: { Authorization: string } } };
  };
  assert.equal(httpCfg.mcpServers.brandpilot.url, 'http://127.0.0.1:5317/mcp');
  assert.equal(httpCfg.mcpServers.brandpilot.headers.Authorization, 'Bearer bp_secret');

  const stdioCfg = JSON.parse(buildMcpStdioConfig('bp_secret', 'C:\\BrandPilot')) as {
    mcpServers: { brandpilot: { command: string; args: string[]; env: { BRANDPILOT_MCP_CODE: string } } };
  };
  assert.equal(stdioCfg.mcpServers.brandpilot.command, 'node');
  assert.match(stdioCfg.mcpServers.brandpilot.args[0]!, /stdio\.ts$/);
  assert.equal(stdioCfg.mcpServers.brandpilot.env.BRANDPILOT_MCP_CODE, 'bp_secret');
});

test('the any agent prompt holds the exact address and code in both languages', () => {
  for (const lang of ['en', 'ar'] as const) {
    const lines = buildAgentPrompt('http://127.0.0.1:5327/', 'bp_a-b_C9', lang).split('\n');
    const text = lines.join('\n');
    assert.ok(lines.some((l) => l.endsWith(': http://127.0.0.1:5327/mcp')), `${lang}: address`);
    assert.ok(lines.some((l) => l.endsWith(': Authorization: Bearer bp_a-b_C9')), `${lang}: header`);
    assert.match(text, /"brandpilot"/);
    assert.match(text, /list_shops/);
    assert.doesNotMatch(text, /[\u200b-\u200f\u061c\u202a-\u202e\u2060\u2066-\u2069\ufeff\u00a0\r]/, `${lang}: hidden characters`);
  }
  const en = buildAgentPrompt('http://127.0.0.1:5317', 'bp_x', 'en');
  assert.match(en, /already there, replace it/);
  assert.match(en, /never repeat it in your answers/);
  assert.match(en, /tell me and stop/);
  const ar = buildAgentPrompt('http://127.0.0.1:5317', 'bp_x', 'ar');
  assert.match(ar, /موجودًا من قبل فاستبدله/);
  assert.match(ar, /ولا تكرره في إجاباتك/);
  assert.match(ar, /فأخبرني وتوقف/);
  assert.doesNotMatch(ar, /^BrandPilot/m);
});

test('Connect AI UI, GuideView link, command palette and help text are wired', () => {
  const settings = read('../src/web/SettingsView.tsx');
  const connectAi = read('../src/web/ConnectAi.tsx');
  const guide = read('../src/web/GuideView.tsx');

  assert.match(settings, /id="settings-ai"/);
  assert.match(settings, /ConnectAi/);

  assert.match(connectAi, /dir="ltr"/);
  assert.doesNotMatch(connectAi, /localStorage|sessionStorage/);
  assert.doesNotMatch(connectAi, /window\.confirm|\bconfirm\(/);

  assert.match(guide, /#\/settings\/ai/);
  assert.doesNotMatch(guide, /buildMcpHttpConfig/);
  assert.doesNotMatch(guide, /showMcp/);

  assert.ok(filterCommands('connect ai').some((c) => c.href === '#/settings/ai'));
  assert.ok(filterCommands('mcp').some((c) => c.href === '#/settings/ai'));

  assert.ok('connect-ai' in HELP);
  assert.equal(HELP['connect-ai'].page, 'Settings');
  const helpText = [HELP['connect-ai'].what, ...HELP['connect-ai'].read, HELP['connect-ai'].tip ?? ''].join(' ');
  assert.match(helpText, /Research and save/i);
  assert.match(helpText, /Disconnect/i);
  assert.match(helpText, /other programs on this PC/i);
});

test('Connect AI has an any agent tab, on the shared tabs, with help in both languages', () => {
  const connectAi = read('../src/web/ConnectAi.tsx');
  assert.match(connectAi, /<PageTabs/);
  assert.match(connectAi, /id="ai-panel-agent"/);
  for (const key of ['claude', 'other', 'agent']) {
    assert.match(connectAi, new RegExp(`<div key="${key}" id="ai-panel-${key}"`), 'its own key, so "Copied" does not carry over to another tab');
  }
  assert.match(connectAi, /buildAgentPrompt\(origin, created\.token, lang\)/);
  assert.equal(EN['ai.tab.anyAgent'], 'Any agent');
  assert.equal(AR['ai.tab.anyAgent'], 'أي وكيل ذكي');
  assert.equal(EN['ai.copyPrompt'], 'Copy prompt');
  assert.doesNotMatch(EN['ai.defaultName'] + AR['ai.defaultName'], /Claude/, 'the code can go to any agent');
  assert.match(read('../src/web/styles.css'), /\[dir='rtl'\] \.ai-prompt \{\s*font-family: inherit;/, 'Arabic is hard to read in the code font');
  assert.equal(AR['ai.copyPrompt'], 'نسخ الرسالة');
  assert.match(EN['ai.promptNote'], /secret code.*chat website cannot connect/);
  assert.match(HELP['connect-ai'].read.join(' '), /chat website cannot.*company behind the agent/);
  assert.match(HELP_AR['connect-ai'].read.join(' '), /مواقع الدردشة.*الشركة/);
});

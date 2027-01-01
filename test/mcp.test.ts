import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import {
  buildMcpHttpConfig,
  buildMcpStdioConfig,
  MCP_PROTOCOL_VERSION,
  MCP_RESOURCES,
  MCP_TOOLS,
} from '../src/shared/mcp.ts';
import { createMcpCodes } from '../src/server/mcp/codes.ts';
import { createMcpHandler, processJsonRpcLine } from '../src/server/mcp/server.ts';

function makeEnv(opts?: { mcpToken?: string }) {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'brandpilot-mcp-'));
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const shops = createShopsRepo(db);
  const codes = createMcpCodes(db);
  const defaultCode = opts?.mcpToken ? null : codes.create('Test AI', true);
  const fakeLookup = async (domain: string): Promise<FetchedShop> => ({
    domain,
    url: `https://${domain}`,
    home: {
      name: domain.split('.')[0]!.toUpperCase(),
      description: 'Demo store',
      imageUrl: null,
      isShopify: true,
      myshopifyDomain: null,
      theme: null,
      currency: 'USD',
      tech: [{ name: 'Judge.me', category: 'Reviews' }],
      socials: {},
    },
    country: 'US',
    productsTruncated: false,
    ranks: [{ date: '2026-12-10', rank: 42000 }],
    notes: [],
    products: [
      {
        id: 'p1',
        title: 'Magnesium Sleep Capsules 60ct',
        handle: 'magnesium-sleep',
        url: `https://${domain}/products/magnesium-sleep`,
        price: 39,
        compareAtPrice: 49,
        available: true,
        createdAt: '2026-11-01T00:00:00Z',
        publishedAt: '2026-11-01T00:00:00Z',
        imageUrl: null,
        productType: 'Supplement',
        vendor: 'CalmBrand',
        variants: [{ id: 'v1', title: '1 Bottle', price: 39, available: true }],
      },
    ],
  });

  const app = createApp({
    repo,
    uploadsDir,
    shops: { shops, lookup: fakeLookup },
    mcpToken: opts?.mcpToken,
    mcpCodes: codes,
  });

  const rpc = async (body: unknown, headers?: Record<string, string>) => {
    const reqHeaders: Record<string, string> = { 'content-type': 'application/json' };
    if (defaultCode && !(headers && 'authorization' in headers)) {
      reqHeaders.authorization = `Bearer ${defaultCode.token}`;
    }
    if (headers) Object.assign(reqHeaders, headers);
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: text ? (JSON.parse(text) as Record<string, unknown>) : null };
  };

  return {
    app,
    rpc,
    token: defaultCode?.token,
    cleanup: () => {
      db.close();
      rmSync(uploadsDir, { recursive: true, force: true });
    },
  };
}

test('MCP catalog defines 16 tools with valid schemas, 1 resource, and dynamic host configs', () => {
  assert.equal(MCP_TOOLS.length, 16);
  const names = new Set(MCP_TOOLS.map((t) => t.name));
  assert.equal(names.size, 16);
  for (const tool of MCP_TOOLS) {
    assert.ok(tool.description.trim().length > 10, `${tool.name}: description`);
    assert.equal(tool.inputSchema.type, 'object', `${tool.name}: object schema`);
  }
  assert.equal(MCP_RESOURCES.length, 1);
  assert.equal(MCP_RESOURCES[0]!.uri, 'brandpilot://workspace/summary');

  const httpCfg = JSON.parse(buildMcpHttpConfig('https://app.brandpilot.io', 'bp_demo')) as {
    mcpServers: { brandpilot: { url: string; headers: { Authorization: string } } };
  };
  assert.equal(httpCfg.mcpServers.brandpilot.url, 'https://app.brandpilot.io/mcp');
  assert.equal(httpCfg.mcpServers.brandpilot.headers.Authorization, 'Bearer bp_demo');
  const stdioCfg = JSON.parse(buildMcpStdioConfig('bp_demo', 'C:\\BrandPilot')) as {
    mcpServers: { brandpilot: { command: string; args: string[]; env: { BRANDPILOT_MCP_CODE: string } } };
  };
  assert.equal(stdioCfg.mcpServers.brandpilot.command, 'node');
  assert.match(stdioCfg.mcpServers.brandpilot.args[0]!, /stdio\.ts$/);
  assert.equal(stdioCfg.mcpServers.brandpilot.env.BRANDPILOT_MCP_CODE, 'bp_demo');
});

test('POST /mcp handles initialize, ping, notifications, tools/list, and unknown methods', async () => {
  const { app, rpc, cleanup } = makeEnv();
  try {
    const getRes = await app.request('/mcp', { method: 'GET' });
    assert.equal(getRes.status, 405);

    const init = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: MCP_PROTOCOL_VERSION, clientInfo: { name: 'test', version: '1.0' } },
    });
    assert.equal(init.status, 200);
    const result = init.json?.result as { protocolVersion: string; serverInfo: { name: string } };
    assert.equal(result.protocolVersion, MCP_PROTOCOL_VERSION);
    assert.equal(result.serverInfo.name, 'brandpilot');

    const notif = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(notif.status, 202);

    const ping = await rpc({ jsonrpc: '2.0', id: 2, method: 'ping' });
    assert.equal(ping.status, 200);
    assert.deepEqual(ping.json?.result, {});

    const list = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    assert.equal(list.status, 200);
    assert.equal(((list.json?.result as { tools: unknown[] }).tools).length, 16);

    const bad = await rpc({ jsonrpc: '2.0', id: 4, method: 'unknown/method' });
    assert.equal(bad.status, 200);
    assert.equal((bad.json?.error as { code: number }).code, -32601);
  } finally {
    cleanup();
  }
});

test('POST /mcp enforces optional Bearer token for SaaS deployment', async () => {
  const { rpc, cleanup } = makeEnv({ mcpToken: 'bp_secret_test_token_123' });
  try {
    const unauth = await rpc({ jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(unauth.status, 401);

    const wrong = await rpc({ jsonrpc: '2.0', id: 2, method: 'ping' }, { authorization: 'Bearer wrong' });
    assert.equal(wrong.status, 401);

    const ok = await rpc(
      { jsonrpc: '2.0', id: 3, method: 'ping' },
      { authorization: 'Bearer bp_secret_test_token_123' },
    );
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json?.result, {});
  } finally {
    cleanup();
  }
});

test('MCP tools control workspace, lookup shops, save items, read resource, and run launch calculators', async () => {
  const { rpc, cleanup } = makeEnv();
  try {
    const callTool = async (id: number, name: string, args: Record<string, unknown> = {}) => {
      const res = await rpc({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
      assert.equal(res.status, 200);
      const r = res.json?.result as { content: { type: string; text: string }[]; isError?: boolean };
      return { isError: Boolean(r.isError), data: JSON.parse(r.content[0]!.text) as Record<string, unknown> };
    };

    const folderRes = await callTool(10, 'manage_workspace', { action: 'create_folder', name: 'Sleep Angles' });
    assert.equal(folderRes.isError, false);
    const folderId = (folderRes.data as { id: number }).id;
    assert.ok(folderId > 0);

    const saved = await callTool(11, 'save_item', {
      mode: 'item',
      type: 'ad',
      title: 'Sleep Hook #1',
      folderId,
      hookText: 'Waking up at 3am every night?',
      bodyText: 'Real magnesium routine without grogginess.',
    });
    assert.equal(saved.isError, false);

    const listed = await callTool(12, 'list_saved_items', { folderId });
    assert.equal(listed.isError, false);
    assert.equal((listed.data.items as unknown[]).length, 1);

    const looked = await callTool(13, 'lookup_shop', { query: 'calmbrand.com' });
    assert.equal(looked.isError, false);
    assert.equal(looked.data.kind, 'shop');

    const tracked = await callTool(14, 'set_shop_options', { domain: 'calmbrand.com', tracked: true });
    assert.equal(tracked.isError, false);
    assert.equal(tracked.data.tracked, true);

    const shopsList = await callTool(15, 'list_shops');
    assert.equal(shopsList.isError, false);
    assert.equal((shopsList.data.shops as unknown[]).length, 1);

    const math = await callTool(16, 'evaluate_launch_math', {
      calculator: 'script_pacer',
      input: { scriptText: 'Waking up tired every morning hurts your focus.', mode: 'vsl' },
    });
    assert.equal(math.isError, false);
    assert.ok(typeof math.data.totalWords === 'number');

    const resRead = await rpc({
      jsonrpc: '2.0',
      id: 17,
      method: 'resources/read',
      params: { uri: 'brandpilot://workspace/summary' },
    });
    assert.equal(resRead.status, 200);
    const contents = (resRead.json?.result as { contents: { uri: string; text: string }[] }).contents;
    const summary = JSON.parse(contents[0]!.text) as { shopsCount: number; foldersCount: number; savedItemsCount: number };
    assert.equal(summary.shopsCount, 1);
    assert.ok(summary.foldersCount >= 1);
    assert.equal(summary.savedItemsCount, 1);
  } finally {
    cleanup();
  }
});

test('stdio line processor handles valid requests, notifications, and parse errors cleanly', async () => {
  const { app, cleanup } = makeEnv();
  try {
    const handler = createMcpHandler({ request: (path, init) => app.request(path, init), canSave: true });
    const badJson = await processJsonRpcLine('{not-json', handler);
    assert.ok(badJson);
    assert.equal((JSON.parse(badJson).error as { code: number }).code, -32700);

    const notif = await processJsonRpcLine(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), handler);
    assert.equal(notif, null);

    const ping = await processJsonRpcLine(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }), handler);
    assert.ok(ping);
    assert.deepEqual(JSON.parse(ping).result, {});
  } finally {
    cleanup();
  }
});

test('GuideView links to Settings -> Connect AI instead of showing raw MCP config', () => {
  const guide = readFileSync(new URL('../src/web/GuideView.tsx', import.meta.url), 'utf8');
  assert.match(guide, /#\/settings\/ai/);
  assert.doesNotMatch(guide, /buildMcpHttpConfig/);
});

test('POST /mcp blocks cross-origin CSRF and non-JSON simple POSTs on localhost', async () => {
  const { app, token, cleanup } = makeEnv();
  try {
    const crossOrigin = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(crossOrigin.status, 403);

    const textPlain = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
    });
    assert.equal(textPlain.status, 415);

    const localOrigin = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://127.0.0.1:5317',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }),
    });
    assert.equal(localOrigin.status, 200);
  } finally {
    cleanup();
  }
});

test('MCP fixes: create_niche tags, offer_margins flat costs, auto voice-tagged quotes, and backup path scrubbing', async () => {
  const uploadsDir = mkdtempSync(join(tmpdir(), 'brandpilot-mcp-extra-'));
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const fakeBackup = {
    status: () => ({
      folder: 'C:\\Users\\secretuser\\Research Desk backups',
      lastBackupAt: null,
      lastError: 'Backup timed out writing to C:\\Users\\secretuser\\Research Desk backups',
    }),
    backupNow: async () => {
      throw new Error('EACCES: permission denied, open C:\\Users\\secretuser\\Research Desk backups\\2026-12-14');
    },
    runIfDue: async () => {},
  };
  const codes = createMcpCodes(db);
  const { token } = codes.create('Extra test AI', true);
  const app = createApp({ repo, uploadsDir, backup: fakeBackup, mcpCodes: codes });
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
    const niche = await callTool(1, 'manage_workspace', {
      action: 'create_niche',
      name: 'Sleep Support',
      words: 'magnesium, melatonin',
    });
    assert.equal(niche.isError, false);
    assert.deepEqual(niche.data.tags, ['magnesium', 'melatonin']);

    const quotes = await callTool(2, 'save_item', {
      mode: 'quotes',
      source: 'amazon',
      topic: 'Magnesium',
      quotes: [{ text: 'I tried everything for my insomnia and nothing worked until this.' }],
    });
    assert.equal(quotes.isError, false);
    const saved = quotes.data.saved as { details: { kinds?: string[] } }[];
    assert.equal(saved.length, 1);
    assert.ok((saved[0]!.details.kinds?.length ?? 0) > 0, 'quotes should auto-tag voice kinds');

    const flatMargins = await callTool(3, 'evaluate_launch_math', {
      calculator: 'offer_margins',
      input: { singlePrice: 49, unitCost: 20, shippingCost: 8 },
    });
    assert.equal(flatMargins.isError, false);
    const row1 = (flatMargins.data.rows as { cogs: number }[])[0]!;
    assert.equal(row1.cogs, 20, 'flat unitCost must override default');

    const bStatus = await callTool(4, 'manage_workspace', { action: 'backup_status' });
    assert.equal(bStatus.isError, false);
    assert.doesNotMatch(String(bStatus.data.lastError), /secretuser/i);

    const bNow = await callTool(5, 'manage_workspace', { action: 'backup_now' });
    assert.equal(bNow.isError, true);
    assert.doesNotMatch(String(bNow.data.error), /secretuser/i);

    const noFreeShip = await callTool(6, 'evaluate_launch_math', {
      calculator: 'offer_margins',
      input: { singlePrice: 39, unitCost: 8, shippingCost: 5, freeShippingOver: 0 },
    });
    assert.equal(noFreeShip.isError, false);
    const rows = noFreeShip.data.rows as { revenue: number }[];
    assert.ok(rows.every((r) => r.revenue > 0 && Number.isFinite(r.revenue)));
    assert.ok(rows[2]!.revenue > 68, 'freeShippingOver: 0 disables free shipping threshold');

    const badNum = await callTool(7, 'evaluate_launch_math', {
      calculator: 'offer_margins',
      input: { singlePrice: 'NaN', unitCost: 8, shippingCost: 5 },
    });
    assert.equal(badNum.isError, false);
    assert.ok(Number.isFinite((badNum.data.rows as { revenue: number }[])[0]!.revenue));

    const brokenHandler = createMcpHandler({
      request: async () => new Response(JSON.stringify({ error: 'db locked' }), { status: 500, headers: { 'content-type': 'application/json' } }),
      canSave: false,
    });
    const badRes = await brokenHandler({ jsonrpc: '2.0', id: 8, method: 'resources/read', params: { uri: 'brandpilot://workspace/summary' } });
    assert.ok(badRes && 'error' in badRes && badRes.error, 'readResource must surface error instead of returning 0');

    const { createShopsRepo } = await import('../src/server/shopspy/shops-repo.ts');
    const shops = createShopsRepo(db);
    shops.saveCheck(
      {
        domain: 'hidden.example',
        url: 'https://hidden.example/',
        home: { name: 'Hidden', description: null, imageUrl: null, isShopify: false, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
        country: null,
        products: null,
        productsTruncated: false,
        ranks: [],
        notes: [],
      },
      new Date('2026-12-01T00:00:00Z'),
    );
    const listApp = createApp({ repo, uploadsDir, shops: { shops }, mcpCodes: codes });
    const listRes = await listApp.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'list_shops', arguments: {} } }),
    });
    const listJson = JSON.parse(((await listRes.json()) as { result: { content: { text: string }[] } }).result.content[0]!.text) as { shops: { domain: string; productCount: unknown }[] };
    assert.equal(listJson.shops.find((s) => s.domain === 'hidden.example')!.productCount, 'not read');

    const optRes = await listApp.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'set_shop_options', arguments: { domain: 'hidden.example', tracked: true } } }),
    });
    const optJson = JSON.parse(((await optRes.json()) as { result: { content: { text: string }[] } }).result.content[0]!.text) as { tracked: boolean; summary?: unknown };
    assert.equal(optJson.tracked, true);
    assert.ok(optJson.summary && typeof optJson.summary === 'object');
    assert.ok(JSON.stringify(optJson).length < 6000);
  } finally {
    db.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  }
});

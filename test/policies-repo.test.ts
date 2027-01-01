import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { checkShop } from '../src/server/shopspy/check.ts';
import { checkPolicies, policiesReadAt, savePolicies } from '../src/server/policies/policies-repo.ts';
import { extractPolicies } from '../src/shared/policies.ts';
import type { PolicyRead } from '../src/server/policies/read-policies.ts';

function fetched(domain: string): FetchedShop {
  return {
    domain,
    url: `https://${domain}/`,
    home: { name: 'Calm Paws', description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
    country: 'US',
    products: [],
    productsTruncated: false,
    ranks: [],
    notes: [],
  };
}

const SHIP = 'https://calmpaws.example/policies/shipping-policy';
const RET = 'https://calmpaws.example/policies/refund-policy';

function read(texts: { ship?: string; ret?: string }, opts: { shipOk?: boolean; unreachable?: boolean } = {}): PolicyRead {
  const pages = [
    ...(texts.ship !== undefined ? [{ url: SHIP, text: texts.ship, kind: 'shipping' as const }] : []),
    ...(texts.ret !== undefined ? [{ url: RET, text: texts.ret, kind: 'returns' as const }] : []),
  ];
  return {
    facts: extractPolicies(pages, []),
    pages: [
      { kind: 'shipping', url: SHIP, ok: opts.shipOk ?? texts.ship !== undefined },
      { kind: 'returns', url: RET, ok: texts.ret !== undefined },
      { kind: 'home', url: 'https://calmpaws.example/', ok: true },
    ],
    unreachable: opts.unreachable ?? false,
  };
}

function setup() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('calmpaws.example'), new Date('2026-10-01T00:00:00Z'));
  const changes = () =>
    db.prepare("SELECT detail FROM shop_changes WHERE kind = 'policy_change' ORDER BY id").all().map((r) => String((r as { detail: string }).detail));
  return { db, shops, changes };
}

test('migration 16 keeps every shop change and allows policy changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-policies-'));
  const path = join(dir, 'research.db');
  const old = openDatabase(path, { upTo: 15 });
  const stamp = '2026-10-01T00:00:00.000Z';
  old
    .prepare(`INSERT INTO shops (domain, url, name, is_shopify, products_available, first_checked_at, last_checked_at) VALUES ('a.example', 'https://a.example/', 'A', 1, 1, $s, $s)`)
    .run({ s: stamp });
  old
    .prepare(`INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url, detail) VALUES ('a.example', $s, 'offer_change', '1', 'Chews', 'u', 'bundle added')`)
    .run({ s: stamp });
  old.close();
  const db = openDatabase(path);
  const rows = db.prepare('SELECT kind, detail FROM shop_changes').all() as { kind: string; detail: string }[];
  assert.deepEqual(rows.map((r) => [r.kind, r.detail]), [['offer_change', 'bundle added']]);
  db.prepare(`INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url, detail) VALUES ('a.example', $s, 'policy_change', 'policies', 'Offer & policies', 'u', 'x')`).run({ s: stamp });
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('a read is stored and shown on the report', () => {
  const { shops } = setup();
  savePolicies(shops, 'calmpaws.example', read({ ret: 'You have 30 days to return your item.' }), new Date('2026-10-02T00:00:00Z'));
  const p = shops.getReport('calmpaws.example')!.policies!;
  assert.equal(p.facts.returnDays[0].value, 30);
  assert.equal(p.readAt, '2026-10-02T00:00:00.000Z');
  assert.equal(p.lastError, null);
  assert.equal(policiesReadAt(shops.db, 'calmpaws.example')?.toISOString(), '2026-10-02T00:00:00.000Z');
});

test('a later read records what changed', () => {
  const { shops, changes } = setup();
  savePolicies(shops, 'calmpaws.example', read({ ship: 'Free shipping on orders over $50.', ret: 'You have 30 days to return your item.' }), new Date('2026-10-02'));
  savePolicies(shops, 'calmpaws.example', read({ ship: 'Free shipping on orders over $50.', ret: 'You have 30 days to return your item.' }), new Date('2026-10-09'));
  assert.deepEqual(changes(), []);
  savePolicies(shops, 'calmpaws.example', read({ ship: 'Free shipping on orders over $75.', ret: 'You have 14 days to return your item.' }), new Date('2026-10-16'));
  assert.deepEqual(changes(), ['Free shipping: over $50 → over $75', 'Return window: 30 → 14 days']);
});

test('an unreachable read keeps the last facts and records no change', () => {
  const { shops, changes } = setup();
  savePolicies(shops, 'calmpaws.example', read({ ret: 'You have 30 days to return your item.' }), new Date('2026-10-02'));
  savePolicies(shops, 'calmpaws.example', read({}, { unreachable: true }), new Date('2026-10-09'));
  const p = shops.getReport('calmpaws.example')!.policies!;
  assert.equal(p.facts.returnDays[0].value, 30);
  assert.equal(p.readAt, new Date('2026-10-02').toISOString());
  assert.match(p.lastError ?? '', /showing the last read/);
  assert.deepEqual(changes(), []);
});

test('a page that failed this time creates no change for its facts', () => {
  const { shops, changes } = setup();
  savePolicies(shops, 'calmpaws.example', read({ ship: 'Free shipping on orders over $50.' }), new Date('2026-10-02'));
  savePolicies(shops, 'calmpaws.example', read({ ret: 'You have 30 days to return your item.' }, { shipOk: false }), new Date('2026-10-09'));
  assert.deepEqual(changes(), []);
});

test('tracked shops are re-read weekly, untracked never', async () => {
  const { shops } = setup();
  const calls: string[] = [];
  let now = new Date('2026-10-10T00:00:00Z');
  const deps = {
    shops,
    lookup: async (d: string) => fetched(d),
    now: () => now,
    offersEveryMs: 7 * 86_400_000,
    policies: async (d: string) => {
      calls.push(d);
      savePolicies(shops, d, read({ ret: 'You have 30 days to return your item.' }), now);
    },
    waitForExtras: true,
  };
  await checkShop('calmpaws.example', deps);
  assert.equal(calls.length, 0, 'untracked');
  shops.setTracked('calmpaws.example', true);
  await checkShop('calmpaws.example', deps);
  assert.equal(calls.length, 1);
  now = new Date('2026-10-13T00:00:00Z');
  await checkShop('calmpaws.example', deps);
  assert.equal(calls.length, 1);
  now = new Date('2026-10-18T00:00:00Z');
  await checkShop('calmpaws.example', deps);
  assert.equal(calls.length, 2);
});

test('policies endpoint', async () => {
  const { db, shops } = setup();
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: { shops, policies: async (d) => savePolicies(shops, d, read({ ret: 'You have 30 days to return your item.' }), new Date()) },
  });
  assert.equal((await app.request('/api/shops/nope.example/policies', { method: 'POST' })).status, 404);
  const res = await app.request('/api/shops/calmpaws.example/policies', { method: 'POST' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { report: { policies: { facts: { returnDays: { value: number }[] } } } };
  assert.equal(body.report.policies.facts.returnDays[0].value, 30);
});

test('peers are shops in My store niche with a read', async () => {
  const { db, shops } = setup();
  for (const d of ['mine.example', 'other.example', 'far.example']) shops.saveCheck(fetched(d), new Date('2026-10-01'));
  db.prepare("INSERT INTO niches (name, colour, position) VALUES ('Dog joints', '#888', 99)").run();
  const niche = Number((db.prepare("SELECT id FROM niches WHERE name = 'Dog joints'").get() as { id: number }).id);
  db.prepare("UPDATE shops SET niche_id = $n WHERE domain IN ('mine.example', 'other.example', 'calmpaws.example')").run({ n: niche });
  db.prepare("UPDATE shops SET is_mine = 1 WHERE domain = 'mine.example'").run();
  const save = (d: string, text: string) => savePolicies(shops, d, read({ ship: text }), new Date('2026-10-02'));
  save('mine.example', 'Free shipping on orders over $60.');
  save('other.example', 'Free shipping on orders over $40.');
  save('far.example', 'Free shipping on orders over $10.');
  save('calmpaws.example', 'Free shipping on orders over $50.');
  const app = createApp({ repo: createRepo(db), uploadsDir: '.', shops: { shops } });
  const body = (await (await app.request('/api/shops/other.example/policy-peers')).json()) as { myStore: string; lines: unknown[] };
  assert.equal(body.myStore, 'mine.example');
  assert.deepEqual(body.lines, [{ fact: 'freeShipping', mine: 'over $60', thisShop: 'over $40', middle: 'over ≈ $45', stores: 2 }]);
  const none = (await (await app.request('/api/shops/far.example/policy-peers')).json()) as { lines: unknown[] };
  assert.equal(none.lines.length, 1, 'the line shows on any shop page; far is not counted as a competitor');
});

test('a page that failed keeps its facts and makes no false change', () => {
  const { shops, changes } = setup();
  const HOME = 'https://calmpaws.example/';
  const withHome = (shipText: string | null, homeText: string): PolicyRead => {
    const pages = [...(shipText ? [{ url: SHIP, text: shipText, kind: 'shipping' as const }] : []), { url: HOME, text: homeText, kind: 'home' as const }];
    return {
      facts: extractPolicies(pages, []),
      pages: [
        { kind: 'shipping', url: SHIP, ok: shipText !== null },
        { kind: 'home', url: HOME, ok: true },
      ],
      unreachable: false,
    };
  };
  savePolicies(shops, 'calmpaws.example', withHome('Orders arrive in 5-7 business days. You have 30 days to return your item.', 'Free shipping on orders over $50, ships in 1-2 business days delivery.'), new Date('2026-10-02'));
  savePolicies(shops, 'calmpaws.example', withHome(null, 'Free shipping on orders over $50, ships in 1-2 business days delivery.'), new Date('2026-10-09'));
  assert.deepEqual(changes(), []);
  const p = shops.getReport('calmpaws.example')!.policies!;
  assert.deepEqual(p.facts.returnDays.map((v) => v.value), [30], 'returns kept from the last read');
  assert.ok(p.facts.delivery.some((v) => v.value.minDays === 5));
  assert.match(p.lastError ?? '', /couldn.t be read/);
});

test('checkPolicies shares one in-flight read when called twice at once', async () => {
  const { shops } = setup();
  let homeFetches = 0;
  const fetcher = async (url: string) => {
    const path = new URL(url).pathname;
    if (path === '/') {
      homeFetches++;
      await new Promise((r) => setTimeout(r, 20));
      return { status: 200, contentType: 'text/html', body: '<html><body><main><p>Welcome to our store.</p></main></body></html>', finalUrl: url };
    }
    return { status: 404, contentType: 'text/html', body: 'Not found', finalUrl: url };
  };
  await Promise.all([
    checkPolicies('calmpaws.example', { shops, fetcher, pauseMs: 0 }),
    checkPolicies('calmpaws.example', { shops, fetcher, pauseMs: 0 }),
  ]);
  assert.equal(homeFetches, 1);
});

test('failed first policy read leaves readAt empty and causes no false Watch alerts on next good read', () => {
  const { shops, changes } = setup();
  savePolicies(shops, 'calmpaws.example', read({}, { unreachable: true }), new Date('2026-10-02T00:00:00Z'));
  const failed = shops.getReport('calmpaws.example')!.policies!;
  assert.equal(failed.readAt, '');
  assert.equal(policiesReadAt(shops.db, 'calmpaws.example'), null);
  assert.deepEqual(changes(), []);

  savePolicies(shops, 'calmpaws.example', read({ ship: 'Free shipping on orders over $50.' }), new Date('2026-10-09T00:00:00Z'));
  assert.equal(policiesReadAt(shops.db, 'calmpaws.example')?.toISOString(), '2026-10-09T00:00:00.000Z');
  assert.deepEqual(changes(), []);
});

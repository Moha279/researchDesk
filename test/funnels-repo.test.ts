import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { checkFunnels, funnelsReadAt, saveFunnels } from '../src/server/funnels/funnels-repo.ts';
import type { FunnelRead } from '../src/server/funnels/read-funnels.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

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

function setup() {
  const db = openDatabase(':memory:');
  const shops = createShopsRepo(db);
  shops.saveCheck(fetched('calmpaws.example'), new Date('2026-10-01T00:00:00Z'));
  const changes = () =>
    db.prepare("SELECT detail FROM shop_changes WHERE kind = 'funnel_change' ORDER BY id").all().map((r) => String((r as { detail: string }).detail));
  return { db, shops, changes };
}

const sampleRead = (slugs: string[], opts: { unreachable?: boolean } = {}): FunnelRead => ({
  sitemapFound: !opts.unreachable,
  unreachable: opts.unreachable ?? false,
  standardCount: 2,
  standardExamples: ['contact', 'privacy policy'],
  pages: slugs.map((slug) => ({
    url: `https://calmpaws.example/pages/${slug}`,
    slug,
    title: slug,
    kind: slug.includes('5-') ? 'listicle' : 'offer',
    lastmod: '2026-10-15',
  })),
});

test('migration 17 keeps existing shop_changes rows and allows funnel_change', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-funnels-'));
  const path = join(dir, 'research.db');
  const old = openDatabase(path, { upTo: 16 });
  const stamp = '2026-10-01T00:00:00.000Z';
  old
    .prepare(`INSERT INTO shops (domain, url, name, is_shopify, products_available, first_checked_at, last_checked_at) VALUES ('a.example', 'https://a.example/', 'A', 1, 1, $s, $s)`)
    .run({ s: stamp });
  old
    .prepare(`INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url, detail) VALUES ('a.example', $s, 'policy_change', 'policies', 'Offer & policies', 'u', 'Free shipping: over $50 → over $75')`)
    .run({ s: stamp });
  old.close();

  const db = openDatabase(path);
  const rows = db.prepare('SELECT kind, detail FROM shop_changes').all() as { kind: string; detail: string }[];
  assert.deepEqual(rows.map((r) => [r.kind, r.detail]), [['policy_change', 'Free shipping: over $50 → over $75']]);
  db.prepare(`INSERT INTO shop_changes (domain, detected_at, kind, product_id, title, url, detail) VALUES ('a.example', $s, 'funnel_change', 'vip-offer', 'VIP Offer', 'u', 'Offer page: VIP Offer')`).run({ s: stamp });
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('stores funnel read on ShopReport and records new funnel pages on later reads', () => {
  const { shops, changes } = setup();
  saveFunnels(shops, 'calmpaws.example', sampleRead(['vip-offer']), new Date('2026-10-02T00:00:00Z'));
  const first = shops.getReport('calmpaws.example')!.funnels!;
  assert.equal(first.pages.length, 1);
  assert.equal(funnelsReadAt(shops.db, 'calmpaws.example')?.toISOString(), '2026-10-02T00:00:00.000Z');
  assert.deepEqual(changes(), []);

  saveFunnels(shops, 'calmpaws.example', sampleRead(['vip-offer', '5-reasons']), new Date('2026-10-09T00:00:00Z'));
  assert.deepEqual(changes(), ['Listicle: 5-reasons']);
});

test('unreachable read keeps previous funnel pages and sets lastError', () => {
  const { shops, changes } = setup();
  saveFunnels(shops, 'calmpaws.example', sampleRead(['vip-offer']), new Date('2026-10-02T00:00:00Z'));
  saveFunnels(shops, 'calmpaws.example', sampleRead([], { unreachable: true }), new Date('2026-10-09T00:00:00Z'));
  const f = shops.getReport('calmpaws.example')!.funnels!;
  assert.equal(f.pages.length, 1);
  assert.match(f.lastError ?? '', /showing the last read/);
  assert.deepEqual(changes(), []);
});

test('checkFunnels shares one in-flight read when called twice at once', async () => {
  const { shops } = setup();
  let sitemapFetches = 0;
  const fetcher: Fetcher = async (url) => {
    const path = new URL(url).pathname;
    if (path === '/sitemap.xml') {
      sitemapFetches++;
      await new Promise((r) => setTimeout(r, 20));
      return { status: 200, contentType: 'application/xml', body: '<urlset><url><loc>https://calmpaws.example/pages/vip-offer</loc></url></urlset>', finalUrl: url };
    }
    return { status: 404, contentType: 'text/plain', body: '', finalUrl: url };
  };
  await Promise.all([
    checkFunnels('calmpaws.example', { shops, fetcher, pauseMs: 0 }),
    checkFunnels('calmpaws.example', { shops, fetcher, pauseMs: 0 }),
  ]);
  assert.equal(sitemapFetches, 1);
});

test('POST /api/shops/:domain/funnels returns updated report', async () => {
  const { db, shops } = setup();
  const app = createApp({
    repo: createRepo(db),
    uploadsDir: '.',
    shops: { shops, funnels: async (d) => saveFunnels(shops, d, sampleRead(['vip-offer']), new Date('2026-10-02T00:00:00Z')) },
  });
  assert.equal((await app.request('/api/shops/nope.example/funnels', { method: 'POST' })).status, 404);
  const res = await app.request('/api/shops/calmpaws.example/funnels', { method: 'POST' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { report: { funnels: { pages: { slug: string }[] } } };
  assert.equal(body.report.funnels.pages[0].slug, 'vip-offer');
});

test('failed first funnel read leaves readAt empty and causes no false Watch alerts on next good read', () => {
  const { shops, changes } = setup();
  saveFunnels(shops, 'calmpaws.example', sampleRead([], { unreachable: true }), new Date('2026-10-02T00:00:00Z'));
  const failed = shops.getReport('calmpaws.example')!.funnels!;
  assert.equal(failed.readAt, '');
  assert.equal(funnelsReadAt(shops.db, 'calmpaws.example'), null);
  assert.deepEqual(changes(), []);

  saveFunnels(shops, 'calmpaws.example', sampleRead(['vip-offer']), new Date('2026-10-09T00:00:00Z'));
  assert.equal(funnelsReadAt(shops.db, 'calmpaws.example')?.toISOString(), '2026-10-09T00:00:00.000Z');
  assert.deepEqual(changes(), []);
});

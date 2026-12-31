import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFunnels } from '../src/server/funnels/read-funnels.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

const ORIGIN = 'https://shop.example';

function store(pages: Record<string, string | Error>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    const path = new URL(url).pathname + new URL(url).search;
    if (!path.startsWith('/robots.txt')) calls.push(path);
    const val = pages[path] ?? pages[new URL(url).pathname];
    if (val instanceof Error) throw val;
    return {
      status: val === undefined ? 404 : 200,
      contentType: 'application/xml',
      body: val ?? 'Not found',
      finalUrl: url,
    };
  };
  return { fetcher, calls };
}

test('reads /sitemap.xml then /sitemap_pages_1.xml and extracts funnel pages', async () => {
  const { fetcher, calls } = store({
    '/sitemap.xml': `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://shop.example/sitemap_products_1.xml</loc></sitemap><sitemap><loc>https://shop.example/sitemap_pages_1.xml?from=1&amp;to=50</loc></sitemap></sitemapindex>`,
    '/sitemap_pages_1.xml?from=1&to=50': `<?xml version="1.0"?><urlset><url><loc>https://shop.example/pages/contact</loc></url><url><loc>https://shop.example/pages/5-reasons-joint-chews</loc><lastmod>2026-10-20T00:00:00Z</lastmod></url></urlset>`,
  });
  const r = await readFunnels(ORIGIN, { fetcher, pauseMs: 0 });
  assert.deepEqual(calls, ['/sitemap.xml', '/sitemap_pages_1.xml?from=1&to=50']);
  assert.equal(r.unreachable, false);
  assert.equal(r.sitemapFound, true);
  assert.equal(r.standardCount, 1);
  assert.equal(r.pages.length, 1);
  assert.equal(r.pages[0].kind, 'listicle');
});

test('falls back to /sitemap_pages_1.xml when /sitemap.xml is missing', async () => {
  const { fetcher, calls } = store({
    '/sitemap_pages_1.xml': `<?xml version="1.0"?><urlset><url><loc>https://shop.example/pages/vip-offer</loc></url></urlset>`,
  });
  const r = await readFunnels(ORIGIN, { fetcher, pauseMs: 0 });
  assert.deepEqual(calls, ['/sitemap.xml', '/sitemap_pages_1.xml']);
  assert.equal(r.sitemapFound, true);
  assert.equal(r.pages[0].kind, 'offer');
});

test('respects robots.txt and marks unreachable when robots fails', async () => {
  const blocked = store({
    '/robots.txt': 'User-agent: *\nDisallow: /sitemap',
    '/sitemap.xml': '<urlset></urlset>',
  });
  const b = await readFunnels(ORIGIN, { fetcher: blocked.fetcher, pauseMs: 0 });
  assert.deepEqual(blocked.calls, []);
  assert.equal(b.unreachable, false);
  assert.equal(b.sitemapFound, false);

  const down = store({ '/robots.txt': new Error('network down') });
  const d = await readFunnels(ORIGIN, { fetcher: down.fetcher, pauseMs: 0 });
  assert.equal(d.unreachable, true);
});

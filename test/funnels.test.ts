import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  describeFunnelChanges,
  extractFunnelPages,
  funnelsText,
  parseSitemapIndex,
  type FunnelPage,
} from '../src/shared/funnels.ts';

const ORIGIN = 'https://shop.example';

test('parseSitemapIndex extracts same-origin sitemap_pages URLs', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <sitemap><loc>https://shop.example/sitemap_products_1.xml?from=1&amp;to=100</loc></sitemap>
    <sitemap><loc>https://shop.example/sitemap_pages_1.xml?from=1&amp;to=200</loc></sitemap>
    <sitemap><loc>https://other.example/sitemap_pages_1.xml</loc></sitemap>
  </sitemapindex>`;
  assert.deepEqual(parseSitemapIndex(xml, ORIGIN), [
    'https://shop.example/sitemap_pages_1.xml?from=1&to=200',
  ]);
});

test('extractFunnelPages separates standard pages and classifies funnel pages', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://shop.example/pages/contact</loc><lastmod>2026-10-01T12:00:00Z</lastmod></url>
    <url><loc>https://shop.example/pages/privacy-policy</loc></url>
    <url><loc>https://shop.example/pages/shipping-policy</loc></url>
    <url><loc>https://shop.example/pages/5-reasons-dogs-need-joint-chews</loc><lastmod>2026-10-15T10:00:00Z</lastmod></url>
    <url><loc>https://shop.example/pages/why-vets-recommend-uvola</loc><lastmod>2026-10-20T08:30:00Z</lastmod></url>
    <url><loc>https://shop.example/pages/vip-bundle-offer</loc><lastmod>2026-10-18T09:00:00Z</lastmod></url>
    <url><loc>https://shop.example/pages/uvola-vs-others</loc></url>
    <url><loc>https://shop.example/pages/sleep-quiz</loc></url>
    <url><loc>https://shop.example/pages/ambassador-program</loc></url>
    <url><loc>https://shop.example/pages/clinical-science</loc></url>
  </urlset>`;

  const res = extractFunnelPages([xml], ORIGIN);
  assert.equal(res.standardCount, 3);
  assert.ok(res.standardExamples.includes('contact'));
  assert.ok(res.standardExamples.includes('privacy policy'));
  assert.ok(res.standardExamples.includes('shipping policy'));

  const bySlug = Object.fromEntries(res.pages.map((p) => [p.slug, p]));
  assert.equal(bySlug['5-reasons-dogs-need-joint-chews'].kind, 'listicle');
  assert.equal(bySlug['why-vets-recommend-uvola'].kind, 'advertorial');
  assert.equal(bySlug['vip-bundle-offer'].kind, 'offer');
  assert.equal(bySlug['uvola-vs-others'].kind, 'comparison');
  assert.equal(bySlug['sleep-quiz'].kind, 'quiz');
  assert.equal(bySlug['ambassador-program'].kind, 'creator');
  assert.equal(bySlug['clinical-science'].kind, 'custom');

  // Sorted newest lastmod first, then undated
  assert.deepEqual(
    res.pages.slice(0, 3).map((p) => [p.slug, p.lastmod]),
    [
      ['why-vets-recommend-uvola', '2026-10-20'],
      ['vip-bundle-offer', '2026-10-18'],
      ['5-reasons-dogs-need-joint-chews', '2026-10-15'],
    ],
  );
});

test('describeFunnelChanges reports newly added funnel pages', () => {
  const page1: FunnelPage = {
    url: 'https://shop.example/pages/vip-offer',
    slug: 'vip-offer',
    title: 'Vip Offer',
    kind: 'offer',
    lastmod: '2026-10-01',
  };
  const page2: FunnelPage = {
    url: 'https://shop.example/pages/5-reasons',
    slug: '5-reasons',
    title: '5 Reasons',
    kind: 'listicle',
    lastmod: '2026-10-20',
  };
  assert.deepEqual(describeFunnelChanges([page1], [page1, page2]), [page2]);
  assert.deepEqual(describeFunnelChanges([page1, page2], [page1, page2]), []);
});

test('funnelsText formats discovered funnel pages for Ask Claude', () => {
  assert.deepEqual(funnelsText(null), []);
  const text = funnelsText({
    readAt: '2026-10-21T00:00:00.000Z',
    sitemapFound: true,
    standardCount: 4,
    standardExamples: ['contact', 'privacy policy'],
    lastError: null,
    lastTryAt: '2026-10-21T00:00:00.000Z',
    pages: [
      {
        url: 'https://shop.example/pages/why-vets-recommend-uvola',
        slug: 'why-vets-recommend-uvola',
        title: 'Why Vets Recommend Uvola',
        kind: 'advertorial',
        lastmod: '2026-10-20',
      },
    ],
  }).join('\n');
  assert.match(text, /Funnel & landing pages/);
  assert.match(text, /Advertorial: Why Vets Recommend Uvola/);
  assert.match(text, /https:\/\/shop\.example\/pages\/why-vets-recommend-uvola/);
  assert.match(text, /updated 2026-10-20/);
  assert.deepEqual(
    funnelsText({ readAt: '', sitemapFound: false, standardCount: 0, standardExamples: [], lastError: 'offline', lastTryAt: '2026-10-21T00:00:00.000Z', pages: [] }),
    [],
  );
});

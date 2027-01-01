import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  detectPlatforms, parseReviewAnswer, productReviewUrl, readReviews, shapeWarning, storeReviewUrl,
} from '../src/server/review-platforms.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const OKENDO = 'window.okeReviewsWidgetOnInit = {"subscriberId":"dd2481cc-501c-4fcf-965b-37696229c8b9"};';
const JUDGEME = '<script src="https://cdn.judge.me/widget_preloader.js"></script><script>Shopify.shop = "rdx0xv-qe.myshopify.com";</script>';

test('detects the product review platform', () => {
  assert.deepEqual(detectPlatforms(OKENDO).product, { source: 'okendo', key: 'dd2481cc-501c-4fcf-965b-37696229c8b9' });
  assert.deepEqual(detectPlatforms(JUDGEME).product, { source: 'judgeme', key: 'rdx0xv-qe.myshopify.com' });
  assert.equal(detectPlatforms(OKENDO + JUDGEME).product?.source, 'okendo');
  assert.equal(detectPlatforms('<p>We love reviews</p>').product, null);
  assert.equal(detectPlatforms('<script>Shopify.shop = "a.myshopify.com";</script>').product, null, 'myshopify alone is not Judge.me');
});

test('detects an embedded TrustBox and unreadable platforms', () => {
  const tb = '<div class="trustpilot-widget" data-locale="en-US" data-template-id="5419b6a8b0d04a076446a9ad" data-businessunit-id="5f1e8c">';
  assert.deepEqual(detectPlatforms(tb).trustpilot, { unit: '5f1e8c', template: '5419b6a8b0d04a076446a9ad' });
  assert.deepEqual(detectPlatforms('<script src="https://staticw2.yotpo.com/abc/widget.js"></script>').unreadable, ['Yotpo']);
  assert.deepEqual(detectPlatforms('<p>Unlike yotpo or loox, we…</p>').unreadable, []);
  assert.deepEqual(detectPlatforms(OKENDO + '<script src="https://loox.io/widget/x/loox.js"></script>').unreadable, ['Loox']);
});

test('builds the public widget URLs', () => {
  assert.equal(
    productReviewUrl({ source: 'okendo', key: 'dd24' }, '9561634472177'),
    'https://api.okendo.io/v1/stores/dd24/products/shopify-9561634472177/review_aggregate',
  );
  assert.equal(
    productReviewUrl({ source: 'judgeme', key: 'rdx0xv-qe.myshopify.com' }, '9278104699106'),
    'https://judge.me/reviews/reviews_for_widget?url=rdx0xv-qe.myshopify.com&shop_domain=rdx0xv-qe.myshopify.com&platform=shopify&page=1&per_page=1&product_id=9278104699106',
  );
  assert.deepEqual(storeReviewUrl({ product: { source: 'okendo', key: 'dd24' }, trustpilot: null, unreadable: [] }), {
    url: 'https://api.okendo.io/v1/stores/dd24/review_aggregate', source: 'okendo',
  });
  assert.deepEqual(storeReviewUrl({ product: { source: 'judgeme', key: 'x.myshopify.com' }, trustpilot: { unit: 'abc', template: 't1' }, unreadable: [] }), {
    url: 'https://widget.trustpilot.com/trustbox-data/t1?businessUnitId=abc&locale=en-US', source: 'trustpilot',
  });
  assert.equal(storeReviewUrl({ product: { source: 'judgeme', key: 'x.myshopify.com' }, trustpilot: null, unreadable: [] }), null);
});

test('parses platform answers', () => {
  const ok = parseReviewAnswer('okendo', fixture('okendo-product.json'))!;
  assert.equal(ok.count, 13195);
  assert.ok(Math.abs(ok.rating! - 4.83) < 0.01, String(ok.rating));
  assert.ok(Math.abs(ok.fiveShare! - 0.892) < 0.001, String(ok.fiveShare));
  assert.ok(Math.abs(ok.lowShare! - 0.0165) < 0.001, String(ok.lowShare));
  assert.equal(ok.asOf, '2026-10-21');
  const jm = parseReviewAnswer('judgeme', fixture('judgeme-product.json'))!;
  assert.deepEqual([jm.count, jm.rating], [12, 4.5]);
  const tp = parseReviewAnswer('trustpilot', fixture('trustbox.json'))!;
  assert.deepEqual([tp.count, tp.rating], [2381, 4.4]);
  assert.ok(Math.abs(tp.lowShare! - 141 / 2381) < 0.0001);
  for (const bad of ['<html></html>', '{"message":"Forbidden"}', '{"number_of_reviews":"lots"}', '']) {
    assert.equal(parseReviewAnswer('okendo', bad), null, bad);
    assert.equal(parseReviewAnswer('judgeme', bad), null, bad);
  }
});

test('reads follow the platform host robots.txt', async () => {
  const seen: string[] = [];
  const fetcher: Fetcher = async (url) => {
    seen.push(url);
    const body = url.endsWith('/robots.txt') ? 'User-agent: *\nDisallow: /' : fixture('okendo-product.json');
    return { status: 200, contentType: 'application/json', body, finalUrl: url };
  };
  assert.equal(await readReviews('https://api.okendo.io/v1/stores/a/review_aggregate', 'okendo', fetcher), null);
  assert.deepEqual(seen, ['https://api.okendo.io/robots.txt']);
  const ok: Fetcher = async (url) => ({
    status: url.endsWith('/robots.txt') ? 403 : 200, contentType: 'application/json',
    body: url.endsWith('/robots.txt') ? '{"message":"Forbidden"}' : fixture('okendo-product.json'), finalUrl: url,
  });
  const robots = new Map();
  assert.equal((await readReviews('https://api.okendo.io/v1/x', 'okendo', ok, robots))?.count, 13195);
  assert.equal(robots.size, 1, 'robots cached per origin');
  const failing: Fetcher = async (url) => ({ status: url.endsWith('robots.txt') ? 404 : 500, contentType: '', body: '', finalUrl: url });
  assert.equal(await readReviews('https://api.okendo.io/v1/x', 'okendo', failing), null);
});

test('rating shape note', () => {
  const r = (count: number, five: number, low: number) => ({ source: 'okendo' as const, count, rating: 4.9, fiveShare: five, lowShare: low, asOf: null });
  assert.equal(shapeWarning(r(200, 0.98, 0.005)), true);
  assert.equal(shapeWarning(r(199, 0.98, 0.005)), false);
  assert.equal(shapeWarning(r(500, 0.96, 0.005)), false);
  assert.equal(shapeWarning(r(500, 0.98, 0.01)), false);
  assert.equal(shapeWarning(null), false);
});

test('Judge.me needs its widget or script, and the shop name from Shopify.shop', () => {
  assert.equal(detectPlatforms('<p>We moved from judge.me last year</p><a href="https://x.myshopify.com">x</a>').product, null);
  assert.deepEqual(
    detectPlatforms('<a href="https://other.myshopify.com/a">a</a><div class="jdgm-widget jdgm-preview-badge"></div><script>Shopify.shop = "real.myshopify.com";</script>').product,
    { source: 'judgeme', key: 'real.myshopify.com' },
  );
});

test('an Okendo key needs Okendo nearby', () => {
  const id = 'dd2481cc-501c-4fcf-965b-37696229c8b9';
  assert.equal(detectPlatforms(`<script>smsApp = {"subscriberId":"${id}"}</script>`).product, null);
  assert.equal(detectPlatforms(`<script>window.okeReviewsWidgetOnInit = {"subscriberId":"${id}"}</script>`).product?.source, 'okendo');
});

test('reads to one platform host take turns, and robots.txt is read once', async () => {
  const starts: number[] = [];
  let robotsReads = 0;
  const fetcher: Fetcher = async (url) => {
    if (url.endsWith('/robots.txt')) robotsReads++;
    else starts.push(Date.now());
    return { status: url.endsWith('/robots.txt') ? 404 : 200, contentType: 'application/json', body: fixture('okendo-product.json'), finalUrl: url };
  };
  const shared = new Map();
  await Promise.all([
    readReviews('https://lane.example/a', 'okendo', fetcher, shared, { gapMs: 60 }),
    readReviews('https://lane.example/b', 'okendo', fetcher, shared, { gapMs: 60 }),
  ]);
  assert.equal(robotsReads, 1);
  assert.ok(starts[1] - starts[0] >= 55, `${starts[1] - starts[0]} ms apart`);
});

test('unreachable robots.txt is not cached and missing star breakdown returns null shares', async () => {
  let robotsCalls = 0;
  let online = false;
  const fetcher: Fetcher = async (url) => {
    if (url.endsWith('/robots.txt')) {
      robotsCalls++;
      if (!online) throw new Error('offline');
      return { status: 404, contentType: 'text/plain', body: '', finalUrl: url };
    }
    return { status: 200, contentType: 'application/json', body: fixture('okendo-product.json'), finalUrl: url };
  };
  const cache = new Map();
  assert.equal(await readReviews('https://retry.example/a', 'okendo', fetcher, cache, { gapMs: 0 }), null);
  assert.equal(cache.size, 0);
  online = true;
  assert.equal((await readReviews('https://retry.example/a', 'okendo', fetcher, cache, { gapMs: 0 }))?.count, 13195);
  assert.equal(robotsCalls, 2);

  const okNoBreakdown = parseReviewAnswer('okendo', JSON.stringify({ reviewAggregate: { ratingAndReviewCount: 50, ratingAndReviewValuesTotal: 225 } }))!;
  assert.equal(okNoBreakdown.fiveShare, null);
  assert.equal(okNoBreakdown.lowShare, null);
  const tpNoBreakdown = parseReviewAnswer('trustpilot', JSON.stringify({ businessEntity: { numberOfReviews: { total: 40 }, stars: 4.2 } }))!;
  assert.equal(tpNoBreakdown.fiveShare, null);
  assert.equal(tpNoBreakdown.lowShare, null);
});

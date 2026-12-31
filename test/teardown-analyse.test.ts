import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analysePage, pageContent, pageText } from '../src/server/teardown/analyse.ts';
import { pageKey, TEARDOWN_ITEMS, type TeardownItemId, type TeardownResult } from '../src/shared/teardown.ts';
import type { ProductJs } from '../src/server/offers/parse-offers.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const URL_ = 'https://shop.example/products/joint-chews';
const analyse = (html: string, js: ProductJs | null = null, health = true, url = URL_) =>
  analysePage(html, { url, finalUrl: url, productJs: js, health });
const run = (name: string, js: ProductJs | null = null, health = true) => analyse(fixture(name), js, health);
const item = (r: TeardownResult, id: TeardownItemId) => r.items.find((i) => i.id === id)!;

test('points add up to 100', () => {
  assert.equal(TEARDOWN_ITEMS.reduce((n, i) => n + i.points, 0), 100);
});

test('every item found on the English page; its own stars are a claim, not proof', () => {
  const r = run('teardown-en.html');
  for (const i of r.items) assert.equal(i.status, i.id === 'reviews' ? 'missing' : 'found', i.id);
  assert.ok(item(r, 'reviews').note?.includes('No review platform found'));
  assert.ok(r.claims!.some((q) => q.text.includes('1,234')), JSON.stringify(r.claims));
  assert.ok(r.claims!.some((q) => q.text.includes('lab runs up the stairs')), 'testimonial is a claim');
  assert.ok(r.pressure!.some((q) => q.text.includes('Only 7 left')), JSON.stringify(r.pressure));
  assert.equal(r.version, 2);
  assert.equal(r.title, 'Joint Chews for Dogs');
  assert.equal(r.isProductPage, true);
  assert.equal(r.handle, 'joint-chews');
});

test('every item found on the German page except video, images and verified reviews', () => {
  const r = run('teardown-de.html');
  for (const i of r.items) {
    assert.equal(i.status, ['video', 'images', 'reviews'].includes(i.id) ? 'missing' : 'found', i.id);
  }
  assert.ok(r.pressure!.some((q) => q.text.includes('Nur noch 3')));
  assert.ok(item(r, 'guarantee').quotes[0].text.includes('Geld-zurück'));
});

test('header, nav and footer do not count', () => {
  const r = run('teardown-bare.html');
  for (const id of ['returns', 'payment', 'faq', 'benefits', 'freebies'] as const) {
    assert.equal(item(r, id).status, 'missing', id);
  }
  assert.ok(item(r, 'freebies').note?.includes('Site-wide banner'));
  assert.ok(item(r, 'freebies').note?.includes('Free shipping'));
  assert.ok(r.pressure!.some((q) => q.text.startsWith('Site-wide banner') && q.text.includes('Sale ends tonight')), JSON.stringify(r.pressure));
  assert.equal(r.score, 8);
});

test('reviews app without a count is "maybe"', () => {
  const r = run('teardown-reviews-app.html');
  const reviews = item(r, 'reviews');
  assert.equal(reviews.status, 'maybe');
  assert.equal(reviews.earned, 0);
  assert.ok(reviews.note?.includes('not read here'), reviews.note ?? '');
  assert.equal(item(r, 'faq').status, 'maybe');
});

test('JSON-LD reviews in the page are a claim, not proof', () => {
  const r = analyse(
    '<script type="application/ld+json">{"@type":"Product","aggregateRating":{"ratingValue":"4.6","reviewCount":"87"}}</script><h1>X Product</h1>',
  );
  assert.equal(item(r, 'reviews').status, 'missing');
  assert.ok(r.claims![0].text.includes('4.6') && r.claims![0].text.includes('87'), r.claims![0].text);
});

test('reviewCount 0 is not proof', () => {
  const r = analyse(
    '<script type="application/ld+json">{"@type":"Product","aggregateRating":{"ratingValue":"0","reviewCount":"0"}}</script><h1>X Product</h1>',
  );
  assert.equal(item(r, 'reviews').status, 'missing');
});

const js = (titles: string[]): ProductJs => ({
  id: '42',
  variants: titles.map((title, i) => ({ title, price: 30 + i * 24, available: true })),
  subscriptions: [{ label: 'Subscribe & save 20%', percent: 20 }],
});

test('product data tiers and subscriptions', () => {
  const r = run('teardown-bare.html', js(['1 Bag', '2 Bags', '3 Bags']));
  assert.equal(item(r, 'bundles').status, 'found');
  assert.equal(item(r, 'subscription').status, 'found');
  assert.ok(item(r, 'bundles').quotes.some((q) => q.text.includes('2 Bags')));
});

test('one priced size is not a bundle', () => {
  const r = run('teardown-bare.html', { id: '42', variants: [{ title: '1 Bag', price: 30, available: true }], subscriptions: [] });
  assert.equal(item(r, 'bundles').status, 'missing');
  assert.equal(item(r, 'subscription').status, 'missing');
});

test('claims penalty and cap', () => {
  const r = run('teardown-en.html');
  const ids = r.risky.map((h) => h.id);
  assert.ok(ids.includes('cure') && ids.includes('number-one'), ids.join());
  assert.equal(r.riskyPenalty, 7);
  const noHealth = run('teardown-en.html', null, false);
  assert.ok(!noHealth.risky.some((h) => h.id === 'cure'));
  assert.equal(noHealth.riskyPenalty, 2);
  const many = analyse('<h1>Pills</h1><p>It cures colds.</p><p>No side effects.</p><p>FDA approved.</p>');
  assert.equal(many.riskyPenalty, 10);
  for (const h of r.risky) assert.ok(h.quote.text.includes(h.quote.match));
  const disclaimer = analyse('<h1>Pills</h1><p>This product is not intended to diagnose, treat, cure, or prevent any disease.</p>');
  assert.equal(disclaimer.riskyPenalty, 0);
});

test('score is earned points minus penalty', () => {
  assert.equal(run('teardown-en.html').score, 100 - 14 - 7);
});

const reading = (count: number, source: 'okendo' | 'trustpilot' = 'okendo') => ({ source, count, rating: 4.8, fiveShare: null, lowShare: null, asOf: null });
const withVerified = (verified: Parameters<typeof analysePage>[1]['verified']) =>
  analysePage(fixture('teardown-en.html'), { url: URL_, finalUrl: URL_, productJs: null, health: true, verified });

test('verified reviews from the platform earn the points', () => {
  const r = withVerified({ product: reading(1234), status: 'read', store: null, unreadable: [] });
  assert.equal(item(r, 'reviews').earned, 14);
  assert.ok(item(r, 'reviews').quotes[0].text.includes('1,234 reviews, rated 4.8 on Okendo'));
  assert.equal(r.reviewSource, 'Okendo');
  assert.equal(r.score, 100 - 7);
});

test('a platform answer of 0, store-only Trustpilot, and unreadable platforms', () => {
  const zero = item(withVerified({ product: reading(0), status: 'read', store: null, unreadable: [] }), 'reviews');
  assert.deepEqual([zero.status, zero.earned, zero.note], ['missing', 0, '0 reviews on Okendo.']);
  const store = item(withVerified({ product: null, status: 'none', store: reading(2381, 'trustpilot'), unreadable: [] }), 'reviews');
  assert.deepEqual([store.status, store.earned], ['found', 7]);
  assert.ok(store.note?.includes('Store reviews'));
  const maybe = item(withVerified({ product: null, status: 'unreadable', store: null, unreadable: ['Yotpo'] }), 'reviews');
  assert.deepEqual([maybe.status, maybe.earned], ['maybe', 0]);
  assert.ok(maybe.note?.includes('Yotpo'));
});

test('sold and viewing counters and countdowns are pressure tactics', () => {
  const r = analyse('<h1>X Chews</h1><p>2,300+ sold this month</p><p>17 people are viewing this</p><div class="countdown-timer"></div>');
  const texts = r.pressure!.map((q) => q.text).join(' | ');
  assert.ok(texts.includes('2,300+ sold') && texts.includes('17 people are viewing') && texts.includes('Countdown timer'), texts);
});

test('quotes are short and at most 3', () => {
  for (const name of ['teardown-en.html', 'teardown-de.html', 'teardown-bare.html', 'teardown-reviews-app.html']) {
    for (const i of run(name).items) {
      assert.ok(i.quotes.length <= 3, `${name} ${i.id}`);
      for (const q of i.quotes) {
        assert.ok(q.text.length <= 160, `${name} ${i.id} ${q.text}`);
        assert.ok(q.text.includes(q.match), `${name} ${i.id} ${q.text} / ${q.match}`);
      }
    }
  }
});

test('long lines are cut around the match', () => {
  const long = `${'word '.repeat(60)}with a 60-day money-back guarantee ${'more '.repeat(60)}`;
  const q = item(analyse(`<h1>X</h1><p>${long}</p>`), 'guarantee').quotes[0];
  assert.ok(q.text.length <= 160 && q.text.includes(q.match) && q.match.includes('money-back'), q.text);
});

test('not a product page', () => {
  const r = analyse('<h1>Our story</h1><p>We started…</p>', null, true, 'https://shop.example/pages/about');
  assert.equal(r.isProductPage, false);
  assert.equal(r.handle, null);
});

test('entities decoded', () => {
  assert.equal(pageText('Geld-zur&uuml;ck &amp; mehr &#8217;s'), 'Geld-zurück & mehr ’s');
  assert.equal(pageText('<p>a</p><p>b&#x41;</p>'), 'a\nbA');
});

test('nested footer divs removed', () => {
  const html = pageContent(
    '<main>A</main><div id="shopify-section-x__footer" class="shopify-section"><div><div>B</div></div>C</div>D',
  ).html;
  assert.ok(html.includes('A') && html.includes('D'));
  assert.ok(!html.includes('B') && !html.includes('C'));
});

test('product parts named "header" are kept', () => {
  const html = pageContent('<div class="product__header"><h1>Kept</h1></div>').html;
  assert.ok(html.includes('Kept'));
});

test('big page stays fast', () => {
  const big = `<script>${'x'.repeat(3_000_000)}</script>${fixture('teardown-en.html')}`;
  const start = Date.now();
  analyse(big);
  assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
});

test('pageKey', () => {
  assert.equal(pageKey('https://www.Shop.example/collections/all/products/Joint-Chews?variant=1#x'), 'shop.example/products/joint-chews');
  assert.equal(pageKey('https://shop.example/de/products/a/'), 'shop.example/de/products/a');
  assert.equal(pageKey('http://shop.example/'), 'shop.example/');
});

test('headline falls back to a product title heading when there is no h1', () => {
  const r = analyse('<h2 class="cart__empty-text">Your cart is empty</h2><h2 class="product-offer__info-title title-product_title_HRVf6V" >\n  Magnesium Complex\n</h2>');
  assert.equal(item(r, 'headline').status, 'found');
  assert.equal(item(r, 'headline').quotes[0].text, 'Magnesium Complex');
});

test('"returns" only counts as returns info about sending things back', () => {
  assert.equal(item(analyse('<h1>X</h1><p>Weeks 3–6: Energy Returns*</p>'), 'returns').status, 'missing');
  assert.equal(item(analyse('<h1>X</h1><p>Easy returns within 30 days.</p>'), 'returns').status, 'found');
  assert.equal(item(analyse('<h1>X</h1><p>Not happy? Return it for a full refund.</p>'), 'returns').status, 'found');
});

test('benefit wording is quoted before plain list lines', () => {
  const r = analyse('<h1>X</h1><ul><li>Liver Reset Protocol FREE $19.99</li><li>Anti-Bloating Blueprint FREE $19.99</li></ul><p>Helps your gut feel lighter.</p><p>Supports steady energy all day.</p>');
  assert.equal(item(r, 'benefits').status, 'found');
  assert.ok(item(r, 'benefits').quotes[0].text.startsWith('Helps'), item(r, 'benefits').quotes[0].text);
});

test("the page's own product data wins over a cross-sold product", () => {
  const ld = (o: object) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  const r = analyse(
    ld({ '@type': 'ProductGroup', name: 'Joint Chews', url: '/products/joint-chews', aggregateRating: { ratingValue: '4.8', ratingCount: '13195' } }) +
      ld({ '@type': 'Product', name: 'Other Thing', url: 'https://shop.example/products/other', aggregateRating: { ratingValue: '4.2', reviewCount: 17 } }) +
      '<h1>Other Thing</h1>',
  );
  assert.equal(r.title, 'Joint Chews');
  const q = r.claims![0].text;
  assert.ok(q.includes('13195') && q.includes('4.8') && !q.includes('17 '), q);
});

test('unclosed tags stay fast', () => {
  for (const big of ['<li>item '.repeat(40_000), '<a href=x '.repeat(40_000), '<blockquote>x '.repeat(40_000)]) {
    const start = Date.now();
    analyse(`<h1>X</h1>${big}`);
    assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
  }
});

test('an unclosed site-wide part removes only its opening tag', () => {
  const html = pageContent('<div id="cart-drawer"><p>Kept text</p>').html;
  assert.ok(html.includes('Kept text'));
});

test('a header inside the main content is kept', () => {
  const r = analyse('<header>Site</header><main><header class="product__header"><h1>Joint Chews</h1></header></main>');
  assert.equal(item(r, 'headline').status, 'found');
});

test('product data in a footer section is still read (as a claim)', () => {
  const r = analyse(
    '<h1>X</h1><footer><script type="application/ld+json">{"@type":"Product","name":"X","aggregateRating":{"ratingValue":"4.5","reviewCount":"40"}}</script></footer>',
  );
  assert.ok(r.claims!.some((q) => q.text.includes('40 reviews')), JSON.stringify(r.claims));
});

test('plain "tested" counts as proof', () => {
  assert.equal(item(analyse('<h1>X</h1><p>Every batch is tested for heavy metals.</p>'), 'studies').status, 'found');
});

test('"verkauft" alone is not a pressure tactic', () => {
  assert.equal(analyse('<h1>X</h1><p>Wird nicht im Handel verkauft.</p>').pressure!.length, 0);
  assert.equal(analyse('<h1>X</h1><p>Über 5.000 verkauft</p>').pressure!.length, 1);
});

test('a script tag with HTML inside an attribute is never shown as page text', () => {
  const tag = `<script src="https://js.example.com/main.js" data-error="<h2>Not available in your country.</h2>" data-key="B83Y2g1FaeG1wsfSP5Dc584ybyyQv"></script>`;
  assert.equal(pageText(`${tag}<p>Real text</p>`), 'Real text');
  assert.equal(pageText(`<script data-x=it's>var a = 1;</script><p>Real text</p>`), 'Real text');
});

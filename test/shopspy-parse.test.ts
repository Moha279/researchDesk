import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adLibraryLinks,
  computeStats,
  domainFromQuery,
  launchesByMonth,
  parseHomepage,
  parseProductsPage,
  robotsAllows,
} from '../src/server/shopspy/parse.ts';
import { PRICE_MAP_STARTER_KEYWORDS, STARTER_SEARCH_QUERIES } from '../src/shared/query.ts';

test('domainFromQuery accepts links and bare domains, rejects names', () => {
  assert.equal(domainFromQuery('https://www.Calm-Paws.com/collections/all?x=1'), 'calm-paws.com');
  assert.equal(domainFromQuery('calmpaws.co.uk'), 'calmpaws.co.uk');
  assert.equal(domainFromQuery('  shop.example.com  '), 'shop.example.com');
  assert.equal(domainFromQuery('Calm Paws'), null);
  assert.equal(domainFromQuery('calmpaws'), null);
  assert.equal(domainFromQuery('dog joint chews'), null);
  assert.equal(domainFromQuery(''), null);
});

test('ad library links are encoded and Google needs a domain', () => {
  const byName = adLibraryLinks('Calm & Co', null);
  assert.match(byName.meta, /q=Calm%20%26%20Co/);
  assert.match(byName.tiktok, /adv_name=Calm%20%26%20Co/);
  assert.equal(byName.google, null);
  assert.match(adLibraryLinks('calmpaws.com', 'calmpaws.com').google!, /domain=calmpaws\.com/);
});

const HOMEPAGE = `<!doctype html><html><head>
<title>Calm Paws | Calming chews for anxious dogs</title>
<meta property="og:site_name" content="Calm Paws &amp; Co">
<meta property="og:description" content="Vet-formulated calming chews.">
<meta property="og:image" content="//calmpaws.example/cdn/og.jpg">
<script>
Shopify.shop = "calm-paws.myshopify.com";
Shopify.currency = {"active":"GBP","rate":"1.0"};
Shopify.theme = {"name":"Calm\\/main","id":1,"schema_name":"Dawn","schema_version":"15.0.0","role":"main"};
</script>
<script src="https://cdn.shopify.com/s/files/app.js"></script>
<script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
<script src="https://static.rechargecdn.com/assets/js/widget.min.js"></script>
<script>!function(f){f.fbq=1}(window);fbq('init', '123');</script>
</head><body>
<a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a>
<a href="https://www.facebook.com/calmpaws">fb</a>
<a href="https://instagram.com/calmpaws.co/">ig</a>
<a href="https://www.tiktok.com/@calmpaws">tt</a>
</body></html>`;

test('parseHomepage reads name, Shopify facts, socials and tech', () => {
  const info = parseHomepage(HOMEPAGE);
  assert.equal(info.name, 'Calm Paws & Co');
  assert.equal(info.description, 'Vet-formulated calming chews.');
  assert.equal(info.imageUrl, 'https://calmpaws.example/cdn/og.jpg');
  assert.equal(info.isShopify, true);
  assert.equal(info.myshopifyDomain, 'calm-paws.myshopify.com');
  assert.equal(info.theme, 'Dawn');
  assert.equal(info.currency, 'GBP');
  assert.deepEqual(info.socials, {
    facebook: 'https://www.facebook.com/calmpaws',
    instagram: 'https://www.instagram.com/calmpaws.co',
    tiktok: 'https://www.tiktok.com/@calmpaws',
  });
  assert.deepEqual(
    info.tech.map((t) => t.name),
    ['Klaviyo', 'Recharge', 'Meta pixel'],
  );
});

test('parseHomepage on a non-Shopify page', () => {
  const info = parseHomepage('<html><head><title>Big Pet Store – Home</title></head></html>');
  assert.equal(info.name, 'Big Pet Store');
  assert.equal(info.isShopify, false);
  assert.equal(info.theme, null);
});

const PRODUCTS = JSON.stringify({
  products: [
    {
      id: 1,
      title: 'Calming Chews',
      handle: 'calming-chews',
      vendor: 'Calm Paws',
      product_type: 'Supplement',
      created_at: '2026-09-20T10:00:00-05:00',
      published_at: '2026-09-21T10:00:00-05:00',
      images: [{ src: 'https://cdn.shopify.com/a.jpg' }],
      variants: [
        { price: '39.99', compare_at_price: '49.99', available: true },
        { price: '69.99', compare_at_price: null, available: false },
      ],
    },
    {
      id: 2,
      title: 'Joint Powder',
      handle: 'joint-powder',
      created_at: '2025-01-05T10:00:00Z',
      variants: [{ price: '25.00', available: false }],
    },
    { id: 3, title: '', variants: [] },
  ],
});

test('parseProductsPage maps prices, availability and links', () => {
  const products = parseProductsPage(PRODUCTS, 'https://calmpaws.example/')!;
  assert.equal(products.length, 2);
  const [chews, powder] = products;
  assert.equal(chews.url, 'https://calmpaws.example/products/calming-chews');
  assert.equal(chews.price, 39.99);
  assert.equal(chews.compareAtPrice, 49.99);
  assert.equal(chews.available, true);
  assert.equal(chews.createdAt, '2026-09-20T15:00:00.000Z');
  assert.equal(chews.imageUrl, 'https://cdn.shopify.com/a.jpg');
  assert.equal(powder.available, false);
  assert.equal(powder.compareAtPrice, null);
  assert.equal(powder.imageUrl, null);
});

test('parseProductsPage rejects pages that are not a product feed', () => {
  assert.equal(parseProductsPage('<html>404</html>', 'https://x.example/'), null);
  assert.equal(parseProductsPage('{"error":"nope"}', 'https://x.example/'), null);
});

test('stats and launch months', () => {
  const products = parseProductsPage(PRODUCTS, 'https://calmpaws.example/')!;
  const now = new Date('2026-10-19T00:00:00Z');
  const stats = computeStats(products, now);
  assert.equal(stats.productCount, 2);
  assert.equal(stats.newLast30d, 1);
  assert.equal(stats.newLast90d, 1);
  assert.equal(stats.minPrice, 25);
  assert.equal(stats.maxPrice, 39.99);
  assert.equal(stats.medianPrice, 32.5);
  assert.equal(stats.onSaleShare, 0.5);
  assert.equal(stats.inStockShare, 0.5);

  const months = launchesByMonth(products, now);
  assert.equal(months.length, 12);
  assert.equal(months[0].month, '2025-11');
  assert.equal(months[11].month, '2026-10');
  assert.equal(months.find((m) => m.month === '2026-09')!.count, 1);
  assert.equal(months.reduce((sum, m) => sum + m.count, 0), 1); // the 2025-01 product is older than 12 months
});

test('robots.txt rules for the * group', () => {
  const allows = robotsAllows(`
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /collections/*sort_by*
Disallow: /checkout
Allow: /checkout/thanks
Disallow: /private$
`);
  assert.equal(allows('/products.json?limit=250&page=1'), true);
  assert.equal(allows('/collections/all?sort_by=best-selling'), false);
  assert.equal(allows('/checkout/123'), false);
  assert.equal(allows('/checkout/thanks'), true);
  assert.equal(allows('/private'), false);
  assert.equal(allows('/private/ok'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /')('/products.json'), false);
  assert.equal(robotsAllows(null)('/anything'), true);

  const anchored = robotsAllows('User-agent: *\nDisallow: /a*b$');
  assert.equal(anchored('/axxxb'), false);
  assert.equal(anchored('/axxxb/c'), true);

  const start = Date.now();
  const evil = robotsAllows('User-agent: *\nDisallow: /*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b');
  assert.equal(evil('/' + 'a'.repeat(50)), true);
  assert.ok(Date.now() - start < 100, 'robotsAllows must run in linear time');
});

test('STARTER_SEARCH_QUERIES and PRICE_MAP_STARTER_KEYWORDS stay non-domain and valid', () => {
  assert.equal(STARTER_SEARCH_QUERIES.length, 4);
  assert.equal(new Set(STARTER_SEARCH_QUERIES).size, 4);
  for (const q of STARTER_SEARCH_QUERIES) {
    assert.ok(q.trim().length > 0, q);
    assert.equal(domainFromQuery(q), null, `${q} must not resolve as a domain`);
    const links = adLibraryLinks(q, null);
    assert.match(links.meta, new RegExp(encodeURIComponent(q)));
    assert.match(links.tiktok, new RegExp(encodeURIComponent(q)));
  }

  assert.equal(PRICE_MAP_STARTER_KEYWORDS.length, 5);
  assert.equal(new Set(PRICE_MAP_STARTER_KEYWORDS).size, 5);
  for (const kw of PRICE_MAP_STARTER_KEYWORDS) {
    assert.ok(kw.trim().length > 0 && kw.length <= 40, kw);
  }
});

test('robotsAllows prefers the BrandPilot group over the wildcard * group', () => {
  const allowsBrandPilot = robotsAllows(`
User-agent: *
Disallow: /

User-agent: BrandPilot
Allow: /products.json
Disallow: /checkout
`);
  assert.equal(allowsBrandPilot('/products.json'), true);
  assert.equal(allowsBrandPilot('/checkout'), false);

  const disallowsBrandPilot = robotsAllows(`
User-agent: *
Allow: /

User-agent: BrandPilot/1.0
Disallow: /products.json
`);
  assert.equal(disallowsBrandPilot('/products.json'), false);
});

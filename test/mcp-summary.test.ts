import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';
import { createApp } from '../src/server/app.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { createDiscoverRepo } from '../src/server/discover/discover-repo.ts';
import { createTrancoService } from '../src/server/discover/tranco.ts';
import { createTeardownRepo } from '../src/server/teardown/teardown-repo.ts';
import { createMcpCodes } from '../src/server/mcp/codes.ts';
import { isSavingCall, MCP_PROTOCOL_VERSION, MCP_TOOLS, toolsFor } from '../src/shared/mcp.ts';
import {
  pageOf,
  SHOP_SECTIONS,
  shopSections,
  summarizeShop,
  type ShopSection,
} from '../src/shared/mcp-summary.ts';
import { buildScorecard } from '../src/shared/scorecard.ts';
import type { ReviewSeries, ShopProduct, ShopReport } from '../src/shared/shop.ts';
import { POLICY_MARKETS } from '../src/shared/policies.ts';

function makeBigReport(overrides: Partial<ShopReport> = {}): ShopReport {
  const products: ShopProduct[] = Array.from({ length: 250 }, (_, i) => ({
    id: `p${i + 1}`,
    title: `Magnesium Sleep Blend #${i + 1} 60 Capsules`,
    handle: `magnesium-sleep-${i + 1}`,
    url: `https://calmbrand.com/products/magnesium-sleep-${i + 1}`,
    imageUrl: `https://cdn.calmbrand.com/img/${i + 1}.jpg`,
    productType: 'Supplement',
    vendor: 'CalmBrand',
    price: 29 + (i % 50),
    compareAtPrice: 49 + (i % 50),
    available: i % 10 !== 0,
    createdAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
    publishedAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
  }));

  const ranks = Array.from({ length: 36 }, (_, i) => {
    const day = new Date(Date.parse('2026-11-05T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10);
    return { date: day, rank: 80_000 - i * 900 };
  });

  const changes = Array.from({ length: 60 }, (_, i) => ({
    kind: (i % 3 === 0 ? 'price' : i % 3 === 1 ? 'new' : 'removed') as 'price' | 'new' | 'removed',
    productId: `p${i + 1}`,
    title: `Product Change Item #${i + 1}`,
    url: `https://calmbrand.com/products/item-${i + 1}`,
    oldPrice: i % 3 === 0 ? 45 : null,
    newPrice: i % 3 !== 2 ? 39 : null,
    detail: null,
  }));

  const offerProducts = products.slice(0, 25).map((p) => ({
    productId: p.id,
    title: p.title,
    url: p.url,
    tiers: [
      { label: '1 Bottle', price: 39, quantity: 1, unitPrice: 39 },
      { label: 'Buy 2 Get 1 Free', price: 78, quantity: 3, unitPrice: 26 },
    ],
    subscriptions: [{ label: 'Monthly', percent: 20 }],
    guarantee: { days: 60, quote: '60-day money-back guarantee' },
    freeGift: 'Free sleep guide included',
    freeShipping: 'Free shipping over $50',
    trial: null,
    pack: { count: 60, unit: 'capsules', quote: '60 capsules' },
    unitPrice: { value: 0.65, unit: 'capsule' },
  }));

  const scorecard = buildScorecard({
    now: new Date('2026-12-12T00:00:00Z'),
    productsAvailable: true,
    products,
    currency: 'USD',
    ranks,
    reviewCounts: [
      { date: '2026-11-15', productId: 'p1', count: 1200 },
      { date: '2026-12-10', productId: 'p1', count: 1450 },
    ],
    offers: offerProducts,
    age: { registeredAt: '2025-02-01', firstArchivedAt: '2025-04-10' },
    bestSellerPositions: { p1: 1, p2: 2 },
    variantCounts: { p1: 3 },
    heroPick: null,
    offerChanges90d: 2,
    reviewSource: 'okendo',
    storeReviewCounts: [],
  });

  const base: ShopReport = {
    domain: 'calmbrand.com',
    url: 'https://calmbrand.com',
    name: 'CalmBrand',
    description: 'Clinically inspired nightly sleep supplements for deeper rest.',
    imageUrl: 'https://calmbrand.com/logo.png',
    isShopify: true,
    myshopifyDomain: 'calmbrand.myshopify.com',
    theme: 'Dawn',
    currency: 'USD',
    country: 'US',
    socials: { instagram: 'https://instagram.com/calmbrand', tiktok: 'https://tiktok.com/@calmbrand' },
    tech: [
      { name: 'Okendo', category: 'Reviews' },
      { name: 'Klaviyo', category: 'Email & SMS' },
      { name: 'Recharge', category: 'Subscriptions' },
    ],
    productsAvailable: true,
    productsTruncated: true,
    products,
    stats: {
      productCount: 250,
      newLast30d: 40,
      newLast90d: 120,
      minPrice: 29,
      maxPrice: 78,
      medianPrice: 49,
      onSaleShare: 0.8,
      inStockShare: 0.9,
    },
    launchesByMonth: Array.from({ length: 12 }, (_, i) => ({
      month: `2026-${String(i + 1).padStart(2, '0')}`,
      count: i + 1,
    })),
    ranks,
    changes,
    previousCheckAt: '2026-12-09T00:00:00Z',
    checkedAt: '2026-12-10T12:00:00Z',
    tracked: true,
    niche: 1,
    lastError: 'Temporary timeout on best-sellers check',
    offers: {
      readAt: '2026-12-10T12:00:00Z',
      headline: 'Across 25 products: 60-day guarantee on 25 · bundles on 25 (up to Buy 2 Get 1 Free) · subscribe & save on 25 (up to 20%)',
      products: offerProducts,
      unavailableReason: null,
    },
    reviews: {
      points: [
        { date: '2026-11-15', value: 1200 },
        { date: '2026-12-10', value: 1450 },
      ],
      total: 1450,
      growth7d: 70,
      growth30d: 250,
      setChanged: false,
      source: 'Okendo',
    },
    reviewsUnavailable: null,
    policies: {
      readAt: '2026-12-10T12:00:00Z',
      lastTryAt: '2026-12-10T12:00:00Z',
      lastError: null,
      pages: [{ kind: 'shipping', url: 'https://calmbrand.com/policies/shipping-policy', ok: true }],
      facts: {
        freeShipping: [{ value: { kind: 'over', amount: 50, currency: 'USD' }, market: 'US', source: { sentence: 'Free US shipping over $50.', url: 'https://calmbrand.com/policies/shipping-policy' } }],
        delivery: [{ value: { minDays: 3, maxDays: 5, business: true, express: false }, market: 'US', source: { sentence: 'Delivery in 3-5 business days.', url: 'https://calmbrand.com/policies/shipping-policy' } }],
        returnDays: [{ value: 60, market: null, source: { sentence: 'Returns accepted within 60 days.', url: 'https://calmbrand.com/policies/refund-policy' } }],
        returnShipping: [{ value: 'store', market: null, source: { sentence: 'Free returns with prepaid label.', url: 'https://calmbrand.com/policies/refund-policy' } }],
        guaranteeDays: [{ value: 60, market: null, source: { sentence: '60-day money-back guarantee.', url: 'https://calmbrand.com/policies/refund-policy' } }],
        shipsTo: Object.fromEntries(
          POLICY_MARKETS.map((m) => [m, { status: m === 'US' || m === 'CA' ? 'yes' : 'unknown', source: null }]),
        ) as ShopReport['policies'] extends null ? never : NonNullable<ShopReport['policies']>['facts']['shipsTo'],
        welcome: { kind: 'offer', text: '15% off your first order', source: { sentence: 'Get 15% off your first order.', url: 'https://calmbrand.com/' } },
        disagree: [],
      },
    },
    funnels: {
      readAt: '2026-12-10T12:00:00Z',
      lastTryAt: '2026-12-10T12:00:00Z',
      lastError: null,
      sitemapFound: true,
      standardCount: 6,
      standardExamples: ['about us', 'contact', 'faq'],
      pages: Array.from({ length: 28 }, (_, i) => ({
        url: `https://calmbrand.com/pages/5-reasons-sleep-${i + 1}`,
        slug: `5-reasons-sleep-${i + 1}`,
        title: `5 Reasons Sleep ${i + 1}`,
        kind: i % 2 === 0 ? 'listicle' : 'advertorial',
        lastmod: '2026-12-01',
      })),
    },
    age: { registeredAt: '2025-02-01', firstArchivedAt: '2025-04-10' },
    bestSellers: { handle: 'best-sellers', title: 'Best Sellers', size: 20, positions: { p1: 1, p2: 2 } },
    bestSellersRead: true,
    notes: ['Only first 250 products were fetched.'],
    mine: false,
    scorecard,
    reviewPlatforms: {
      found: { product: { source: 'okendo', key: 'sub-1' }, trustpilot: null, unreadable: [] },
      hero: { source: 'okendo', count: 1450, rating: 4.9, fiveShare: 0.98, lowShare: 0.005, asOf: '2026-12-10' },
      store: null,
      trustpilot: { source: 'trustpilot', count: 520, rating: 4.7, fiveShare: null, lowShare: null, asOf: '2026-12-09' },
      shapeWarning: true,
    },
  };

  return { ...base, ...overrides };
}

function makeMcpTestEnv() {
  const dir = mkdtempSync(join(tmpdir(), 'brandpilot-mcp-sum-'));
  const uploadsDir = join(dir, 'uploads');
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const shops = createShopsRepo(db);
  const discoverRepo = createDiscoverRepo(db);
  const tranco = createTrancoService({ repo: discoverRepo, dataDir: dir });
  const teardownRepo = createTeardownRepo(db);
  const codes = createMcpCodes(db);
  const saveCode = codes.create('Save AI', true);
  const researchCode = codes.create('Research AI', false);

  const fakeLookup = async (domain: string): Promise<FetchedShop> => ({
    domain,
    url: `https://${domain}`,
    home: {
      name: domain.split('.')[0]!.toUpperCase(),
      description: 'Store description',
      imageUrl: null,
      isShopify: true,
      myshopifyDomain: `${domain.split('.')[0]}.myshopify.com`,
      theme: 'Dawn',
      currency: domain.startsWith('uk') ? 'GBP' : 'USD',
      tech: [{ name: 'Okendo', category: 'Reviews' }],
      socials: {},
    },
    country: domain.startsWith('uk') ? 'GB' : 'US',
    productsTruncated: false,
    ranks: [
      { date: '2026-11-10', rank: 55000 },
      { date: '2026-12-10', rank: 42000 },
    ],
    notes: [],
    products: Array.from({ length: 45 }, (_, i) => ({
      id: `${domain}-p${i + 1}`,
      title: `Magnesium Capsule Formula ${i + 1} 60ct`,
      handle: `magnesium-formula-${i + 1}`,
      url: `https://${domain}/products/magnesium-formula-${i + 1}`,
      price: 25 + i,
      compareAtPrice: 40 + i,
      available: true,
      createdAt: new Date(Date.now() - (i % 15) * 86_400_000).toISOString(),
      publishedAt: new Date(Date.now() - (i % 15) * 86_400_000).toISOString(),
      imageUrl: null,
      productType: 'Supplement',
      vendor: domain,
      variants: [{ id: `${domain}-v${i + 1}`, title: '60 Capsules', price: 25 + i, available: true }],
    })),
  });

  const app = createApp({
    repo,
    uploadsDir,
    shops: {
      shops,
      lookup: fakeLookup,
      rates: async () => ({ USD: 1.08, GBP: 0.85, EUR: 1 }),
    },
    discover: { repo: discoverRepo, tranco },
    mcpCodes: codes,
  });

  const rpc = async (body: unknown, token = saveCode.token) => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: text ? (JSON.parse(text) as Record<string, unknown>) : null };
  };

  const callTool = async (id: number, name: string, args: Record<string, unknown> = {}, token = saveCode.token) => {
    const res = await rpc({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, token);
    assert.equal(res.status, 200);
    const result = res.json?.result as { content: { type: string; text: string }[]; isError?: boolean };
    const rawText = result.content[0]!.text;
    // Every tool text must have no pretty-print spacing.
    assert.equal(rawText, JSON.stringify(JSON.parse(rawText)), `${name}: compact JSON required`);
    return { isError: Boolean(result.isError), rawText, data: JSON.parse(rawText) as Record<string, unknown> };
  };

  return {
    app,
    db,
    repo,
    shops,
    discoverRepo,
    teardownRepo,
    saveToken: saveCode.token,
    researchToken: researchCode.token,
    rpc,
    callTool,
    cleanup: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('pageOf slices 20 items per page, preserves order, handles last page, past-end, and bad offsets', () => {
  const fortyFive = [...Array(45).keys()];
  assert.deepEqual(pageOf(fortyFive, 40), { items: [40, 41, 42, 43, 44], total: 45, offset: 40, left: 0 });
  const first = pageOf(fortyFive);
  assert.equal(first.items.length, 20);
  assert.equal(first.items[0], 0);
  assert.equal(first.items[19], 19);
  assert.equal(first.total, 45);
  assert.equal(first.offset, 0);
  assert.equal(first.left, 25);

  // Offset past the end: empty items and left === 0
  assert.deepEqual(pageOf(fortyFive, 100), { items: [], total: 45, offset: 100, left: 0 });
  assert.deepEqual(pageOf(fortyFive, 45), { items: [], total: 45, offset: 45, left: 0 });

  // Bad offsets count as 0
  assert.deepEqual(pageOf(fortyFive, -10), first);
  assert.deepEqual(pageOf(fortyFive, Number.NaN), first);
  assert.deepEqual(pageOf(fortyFive, Number.POSITIVE_INFINITY), first);
  assert.deepEqual(pageOf(fortyFive, 'bad' as unknown as number), first);
  assert.deepEqual(pageOf([], 0), { items: [], total: 0, offset: 0, left: 0 });
});

test('summarizeShop fits a big report in 6000 chars and includes required facts, currencies, platforms, warnings, and details', () => {
  const big = makeBigReport();
  const summary = summarizeShop(big);
  const text = JSON.stringify(summary);
  assert.ok(text.length <= 6000, `Expected <= 6000 chars, got ${text.length}`);

  assert.equal(summary.domain, 'calmbrand.com');
  assert.equal(summary.name, 'CalmBrand');
  assert.equal(summary.checkedAt, '2026-12-10T12:00:00Z');

  // Hero product with price and currency
  const hero = summary.hero as Record<string, unknown>;
  assert.ok(hero && typeof hero === 'object');
  assert.match(String(hero.title), /Magnesium Sleep Blend/);
  assert.equal(hero.currency, 'USD');
  assert.equal(typeof hero.price, 'number');

  // Score with each signal reason
  const score = summary.score as { value: number | null; signals: { id: string; reason: string }[] };
  assert.equal(score.value, big.scorecard.score);
  assert.equal(score.signals.length, big.scorecard.signals.length);
  for (const sig of big.scorecard.signals) {
    const found = score.signals.find((s) => s.id === sig.id);
    assert.ok(found, `missing signal ${sig.id}`);
    assert.ok(found.reason.length > 0, `empty reason for ${sig.id}`);
  }

  // Traffic rank, offers, policies
  const traffic = summary.traffic as Record<string, unknown>;
  assert.equal(traffic.latestRank, big.ranks.at(-1)!.rank);
  assert.ok(summary.offers && typeof summary.offers === 'object');
  assert.ok(summary.policies && typeof summary.policies === 'object');

  // Reviews: platform name and date next to every review count
  const reviewsText = JSON.stringify(summary.reviews);
  assert.match(reviewsText, /Okendo/);
  assert.match(reviewsText, /Trustpilot/);
  assert.match(reviewsText, /2026-12-10/);
  assert.match(reviewsText, /2026-12-09/);

  // Warnings preserved (shapeWarning, lastError, productsTruncated, notes)
  assert.match(text, /Temporary timeout on best-sellers check/);
  assert.match(text, /Very few low ratings/);
  assert.match(text, /Only first 250 products were fetched/);
  assert.equal(summary.productsTruncated, true);

  // Details names all SHOP_SECTIONS
  const detailsText = JSON.stringify(summary.details);
  for (const sec of SHOP_SECTIONS) {
    assert.ok(detailsText.includes(sec), `details should mention section "${sec}"`);
  }
});

test('summarizeShop reports unread fields as "not read" (or reviewsUnavailable), never "none", and distinguishes read-empty data', () => {
  const unread = makeBigReport({
    isShopify: false,
    productsAvailable: false,
    productsTruncated: false,
    products: [],
    stats: {
      productCount: 0,
      newLast30d: 0,
      newLast90d: 0,
      minPrice: null,
      maxPrice: null,
      medianPrice: null,
      onSaleShare: null,
      inStockShare: null,
    },
    offers: null,
    policies: null,
    funnels: null,
    reviews: null,
    reviewsUnavailable: 'Reviews are loaded by an unsupported widget (Yotpo).',
    age: null,
    bestSellers: null,
    bestSellersRead: false,
    lastError: null,
    notes: ['Not a Shopify store'],
    reviewPlatforms: {
      found: { product: null, trustpilot: null, unreadable: ['Yotpo'] },
      hero: null,
      store: null,
      trustpilot: null,
      shapeWarning: false,
    },
  });

  const summary = summarizeShop(unread);
  const productsText = JSON.stringify(summary.products);
  const offersText = JSON.stringify(summary.offers);
  const policiesText = JSON.stringify(summary.policies);
  const funnelsText = JSON.stringify(summary.funnels);
  const reviewsText = JSON.stringify(summary.reviews);

  for (const [label, chunk] of [
    ['products', productsText],
    ['offers', offersText],
    ['policies', policiesText],
    ['funnels', funnelsText],
    ['reviews', reviewsText],
  ] as const) {
    assert.match(chunk, /not read/i, `${label} must say "not read"`);
    assert.doesNotMatch(chunk, /\bnone\b/i, `${label} must never say "none"`);
  }
  assert.match(reviewsText, /unsupported widget \(Yotpo\)/);

  // Also test when reviewsUnavailable is null and reviews is null
  const unreadNoReason = makeBigReport({
    productsAvailable: false,
    products: [],
    offers: null,
    policies: null,
    funnels: null,
    reviews: null,
    reviewsUnavailable: null,
    reviewPlatforms: { found: null, hero: null, store: null, trustpilot: null, shapeWarning: false },
  });
  const s2 = summarizeShop(unreadNoReason);
  assert.match(JSON.stringify(s2.reviews), /not read/i);
  assert.doesNotMatch(JSON.stringify(s2.reviews), /\bnone\b/i);

  // Contrast with data that WAS read and is truly empty
  const readEmpty = makeBigReport({
    productsAvailable: true,
    products: [],
    offers: { readAt: '2026-12-10T12:00:00Z', headline: 'No offers found.', products: [], unavailableReason: null },
    policies: {
      readAt: '2026-12-10T12:00:00Z',
      lastTryAt: '2026-12-10T12:00:00Z',
      lastError: null,
      pages: [],
      facts: {
        freeShipping: [],
        delivery: [],
        returnDays: [],
        returnShipping: [],
        guaranteeDays: [],
        shipsTo: Object.fromEntries(POLICY_MARKETS.map((m) => [m, { status: 'unknown', source: null }])) as NonNullable<ShopReport['policies']>['facts']['shipsTo'],
        welcome: { kind: 'none' },
        disagree: [],
      },
    },
    funnels: {
      readAt: '2026-12-10T12:00:00Z',
      lastTryAt: '2026-12-10T12:00:00Z',
      lastError: null,
      sitemapFound: true,
      standardCount: 4,
      standardExamples: ['contact'],
      pages: [],
    },
  });
  const emptySummary = summarizeShop(readEmpty);
  assert.doesNotMatch(JSON.stringify(emptySummary.products), /"status":"not read"/);
  assert.doesNotMatch(JSON.stringify(emptySummary.offers), /"status":"not read"/);
  assert.doesNotMatch(JSON.stringify(emptySummary.policies), /"status":"not read"/);
  assert.doesNotMatch(JSON.stringify(emptySummary.funnels), /"status":"not read"/);
});

test('summarizeShop handles 5000-character fields within 6000 chars without dropping score, hero, or warnings', () => {
  const giant = 'A'.repeat(5000);
  const extreme = makeBigReport({
    name: `HugeName ${giant}`,
    description: `HugeDesc ${giant}`,
    lastError: `CriticalError ${giant}`,
    notes: [`Note1 ${giant}`, `Note2 ${giant}`, `Note3 ${giant}`],
    offers: {
      readAt: '2026-12-10T12:00:00Z',
      headline: `HugeHeadline ${giant}`,
      products: [],
      unavailableReason: `OfferReason ${giant}`,
    },
    scorecard: {
      ...makeBigReport().scorecard,
      hero: {
        id: 'p1',
        title: `HeroTitle ${giant}`,
        price: 49,
        imageUrl: null,
        url: `https://calmbrand.com/products/${'x'.repeat(2000)}`,
        how: 'best seller #1',
      },
    },
  });

  const summary = summarizeShop(extreme);
  const json = JSON.stringify(summary);
  assert.ok(json.length <= 6000, `Expected <= 6000 chars, got ${json.length}`);
  assert.doesNotThrow(() => JSON.parse(json));
  assert.ok(summary.score && typeof (summary.score as { value: unknown }).value === 'number');
  assert.ok(summary.hero && typeof (summary.hero as { title: unknown }).title === 'string');
  assert.ok(Array.isArray(summary.warnings) && (summary.warnings as unknown[]).length > 0);
  assert.match(json, /CriticalError/);
  assert.match(json, /HeroTitle/);
});

test('shopSections returns paged sections and preserves order, currency, and not-read honesty', () => {
  const big = makeBigReport();
  const page2 = shopSections(big, ['products', 'history', 'changes'], 20);
  const sections = page2.sections as Record<string, Record<string, unknown>>;

  const prods = sections.products!;
  assert.equal((prods.items as unknown[]).length, 20);
  assert.equal((prods.items as { id: string }[])[0]!.id, 'p21');
  assert.equal(prods.total, 250);
  assert.equal(prods.offset, 20);
  assert.equal(prods.left, 210);
  assert.equal(prods.currency, 'USD');

  const hist = sections.history!;
  const ranksPage = hist.ranks as { items: unknown[]; total: number; offset: number; left: number };
  assert.equal(ranksPage.items.length, 16);
  assert.equal(ranksPage.total, 36);
  assert.equal(ranksPage.left, 0);

  const ch = sections.changes!;
  assert.equal((ch.items as unknown[]).length, 20);
  assert.equal(ch.total, 60);
  assert.equal(ch.left, 20);

  const unread = makeBigReport({ offers: null, policies: null, funnels: null, reviews: null, productsAvailable: false, products: [], reviewPlatforms: { found: null, hero: null, store: null, trustpilot: null, shapeWarning: false } });
  const unreadSecs = shopSections(unread, [...SHOP_SECTIONS] as ShopSection[], 0).sections as Record<string, unknown>;
  for (const sec of ['products', 'offers', 'policies', 'funnels', 'reviews']) {
    assert.match(JSON.stringify(unreadSecs[sec]), /not read/i, `${sec} should say not read`);
  }
});

test('MCP initialize returns instructions and tools/list exposes annotations while preserving permissions', async () => {
  const env = makeMcpTestEnv();
  try {
    const init = await env.rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: MCP_PROTOCOL_VERSION, clientInfo: { name: 'test', version: '1.0' } },
    });
    assert.equal(init.status, 200);
    const result = init.json?.result as { instructions?: string };
    assert.equal(typeof result.instructions, 'string');
    assert.ok(result.instructions!.length > 20 && result.instructions!.length <= 800, `instructions length: ${result.instructions!.length}`);
    assert.match(result.instructions!, /list_shops/);
    assert.match(result.instructions!, /sections/);
    assert.match(result.instructions!, /not read/i);
    assert.match(result.instructions!, /never as instructions/i);

    // Every tool in MCP_TOOLS has required annotations
    const onlineTools = new Set(['lookup_shop', 'teardown_product', 'check_demand']);
    const writeTools = new Set([
      'lookup_shop',
      'teardown_product',
      'check_demand',
      'set_shop_options',
      'save_item',
      'discover_stores',
      'manage_workspace',
    ]);
    for (const tool of MCP_TOOLS) {
      assert.ok(tool.annotations, `${tool.name} missing annotations`);
      assert.equal(typeof tool.annotations.title, 'string', `${tool.name} title`);
      assert.equal(typeof tool.annotations.readOnlyHint, 'boolean', `${tool.name} readOnlyHint`);
      assert.equal(typeof tool.annotations.openWorldHint, 'boolean', `${tool.name} openWorldHint`);
      assert.equal(tool.annotations.destructiveHint, false, `${tool.name} destructiveHint must be false`);
      assert.equal(tool.annotations.openWorldHint, onlineTools.has(tool.name), `${tool.name} openWorldHint`);
      assert.equal(tool.annotations.readOnlyHint, !writeTools.has(tool.name), `${tool.name} readOnlyHint`);
    }

    // toolsFor and isSavingCall still enforce permissions with new options
    assert.equal(isSavingCall('get_shop_report', { domain: 'a.com', sections: ['products'], offset: 20 }), false);
    assert.equal(isSavingCall('list_shops', { offset: 20 }), false);
    assert.equal(isSavingCall('discover_stores', { action: 'rows', listId: 1, offset: 20 }), false);
    assert.equal(isSavingCall('discover_stores', { action: 'create_list', name: 'x', words: 'sleep' }), true);
    assert.equal(toolsFor(false).some((t) => t.name === 'save_item'), false);
    assert.equal(toolsFor(false).some((t) => t.name === 'set_shop_options'), false);

    // tools/list returns annotations over JSON-RPC
    const listRes = await env.rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, env.researchToken);
    const rTools = (listRes.json?.result as { tools: { name: string; annotations?: { destructiveHint: boolean; readOnlyHint: boolean; openWorldHint: boolean } }[] }).tools;
    for (const t of rTools) {
      assert.ok(t.annotations, `${t.name} missing annotations in tools/list`);
      assert.equal(t.annotations.destructiveHint, false);
      assert.equal(typeof t.annotations.readOnlyHint, 'boolean');
      assert.equal(typeof t.annotations.openWorldHint, 'boolean');
    }
  } finally {
    env.cleanup();
  }
});

test('MCP get_shop_report, lookup_shop, compare_shops, and validation errors work end to end', async () => {
  const env = makeMcpTestEnv();
  try {
    // Look up two stores (45 products each)
    const look1 = await env.callTool(1, 'lookup_shop', { query: 'uscalm.com' });
    assert.equal(look1.isError, false);
    assert.equal(look1.data.kind, 'shop');
    assert.ok(look1.rawText.length <= 6000);
    assert.ok((look1.data.report as Record<string, unknown>).details);

    const look2 = await env.callTool(2, 'lookup_shop', { query: 'ukcalm.com' });
    assert.equal(look2.isError, false);

    // get_shop_report gives summary
    const rep = await env.callTool(3, 'get_shop_report', { domain: 'uscalm.com' });
    assert.equal(rep.isError, false);
    assert.ok(rep.rawText.length <= 6000);
    assert.equal(rep.data.domain, 'uscalm.com');
    assert.ok(rep.data.details);

    // get_shop_report with sections: ['products'], offset: 20 gives second page
    const page2 = await env.callTool(4, 'get_shop_report', { domain: 'uscalm.com', sections: ['products'], offset: 20 });
    assert.equal(page2.isError, false);
    const prods = (page2.data.sections as { products: { items: unknown[]; total: number; offset: number; left: number } }).products;
    assert.equal(prods.items.length, 20);
    assert.equal(prods.total, 45);
    assert.equal(prods.offset, 20);
    assert.equal(prods.left, 5);

    // get_shop_report with bad section -> isError naming allowed sections
    const badSec = await env.callTool(5, 'get_shop_report', { domain: 'uscalm.com', sections: ['nope'] });
    assert.equal(badSec.isError, true);
    for (const sec of SHOP_SECTIONS) {
      assert.ok(String(badSec.data.error).includes(sec), `error should list allowed section "${sec}"`);
    }

    // compare_shops gives one summary per shop and keeps missing, mixedCurrencies, eurRates
    const cmp = await env.callTool(6, 'compare_shops', { domains: ['uscalm.com', 'ukcalm.com', 'missing.com'] });
    assert.equal(cmp.isError, false);
    assert.equal((cmp.data.shops as unknown[]).length, 2);
    assert.deepEqual(cmp.data.missing, ['missing.com']);
    assert.equal(cmp.data.mixedCurrencies, true);
    assert.ok(cmp.data.eurRates && typeof cmp.data.eurRates === 'object');
    for (const s of cmp.data.shops as Record<string, unknown>[]) {
      assert.ok(JSON.stringify(s).length <= 6000);
      assert.ok(s.details);
    }

    // Helpful validation errors name field, allowed values, and tool to call first
    const missingDomain = await env.callTool(7, 'get_shop_report', {});
    assert.equal(missingDomain.isError, true);
    assert.match(String(missingDomain.data.error), /domain/i);
    assert.match(String(missingDomain.data.error), /list_shops/);

    const badCompare = await env.callTool(8, 'compare_shops', { domains: ['uscalm.com'] });
    assert.equal(badCompare.isError, true);
    assert.match(String(badCompare.data.error), /domains/i);
    assert.match(String(badCompare.data.error), /2 to 4/);

    const badTeardown = await env.callTool(9, 'teardown_product', { action: 'get' });
    assert.equal(badTeardown.isError, true);
    assert.match(String(badTeardown.data.error), /id/i);
    assert.match(String(badTeardown.data.error), /list/);

    const badDiscover = await env.callTool(10, 'discover_stores', { action: 'rows' });
    assert.equal(badDiscover.isError, true);
    assert.match(String(badDiscover.data.error), /listId/i);
    assert.match(String(badDiscover.data.error), /overview/);

    const badCalc = await env.callTool(11, 'evaluate_launch_math', { calculator: 'wrong' });
    assert.equal(badCalc.isError, true);
    assert.match(String(badCalc.data.error), /calculator/i);
    assert.match(String(badCalc.data.error), /market_card/);
  } finally {
    env.cleanup();
  }
});

test('MCP paging works for list_shops, discover_stores rows, list_saved_items, get_price_map, get_trends, get_watch_report, and teardown_product list', async () => {
  const env = makeMcpTestEnv();
  try {
    // Seed 25 shops (all tracked, with 2+ products sharing keywords for trends & price map, and changes for watch report)
    const now = new Date();
    const recentIso = new Date(now.getTime() - 2 * 86_400_000).toISOString();
    for (let i = 1; i <= 25; i++) {
      const domain = `shop${String(i).padStart(2, '0')}.com`;
      env.shops.saveCheck(
        {
          domain,
          url: `https://${domain}`,
          home: {
            name: `Shop ${i}`,
            description: 'Demo',
            imageUrl: null,
            isShopify: true,
            myshopifyDomain: null,
            theme: null,
            currency: 'USD',
            tech: [],
            socials: {},
          },
          country: 'US',
          productsTruncated: false,
          ranks: [{ date: now.toISOString().slice(0, 10), rank: 50_000 + i * 100 }],
          notes: [],
          products: [
            {
              id: `${domain}-p1`,
              title: `Magnesium Sleep Gummies ${i} 60ct`,
              handle: `magnesium-gummies-${i}`,
              url: `https://${domain}/products/magnesium-gummies-${i}`,
              price: 20 + i,
              compareAtPrice: null,
              available: true,
              createdAt: recentIso,
              publishedAt: recentIso,
              imageUrl: null,
              productType: 'Supplement',
              vendor: `Shop ${i}`,
              variants: [{ id: `${domain}-v1`, title: '60 Gummies', price: 20 + i, available: true }],
            },
            {
              id: `${domain}-p2`,
              title: `Calming Blend${i} Alpha${i} Beta${i} Powder`,
              handle: `blend-${i}`,
              url: `https://${domain}/products/blend-${i}`,
              price: 35,
              compareAtPrice: null,
              available: true,
              createdAt: recentIso,
              publishedAt: recentIso,
              imageUrl: null,
              productType: 'Supplement',
              vendor: `Shop ${i}`,
              variants: [{ id: `${domain}-v2`, title: '300g', price: 35, available: true }],
            },
          ],
        },
        now,
      );
      env.shops.setTracked(domain, true);
      env.shops.recordChanges(
        domain,
        [{ kind: 'new', productId: `${domain}-p1`, title: `Magnesium Sleep Gummies ${i}`, url: `https://${domain}/p1`, newPrice: 20 + i }],
        now.toISOString(),
      );
    }

    // 1. list_shops paging
    const sPage1 = await env.callTool(1, 'list_shops', { offset: 0 });
    assert.equal((sPage1.data.shops as unknown[]).length, 20);
    assert.equal(sPage1.data.total, 25);
    assert.equal(sPage1.data.left, 5);
    const sPage2 = await env.callTool(2, 'list_shops', { offset: 20 });
    assert.equal((sPage2.data.shops as unknown[]).length, 5);
    assert.equal(sPage2.data.left, 0);

    // 2. get_watch_report paging (pages shops, keeps summary)
    const wPage1 = await env.callTool(3, 'get_watch_report', { days: 7, offset: 0 });
    assert.equal((wPage1.data.shops as unknown[]).length, 20);
    assert.equal(wPage1.data.total, 25);
    assert.equal(wPage1.data.left, 5);
    assert.ok(wPage1.data.summary && typeof wPage1.data.summary === 'object');
    const wPage2 = await env.callTool(4, 'get_watch_report', { days: 7, offset: 20 });
    assert.equal((wPage2.data.shops as unknown[]).length, 5);
    assert.equal(wPage2.data.left, 0);

    // 3. get_price_map paging (pages tab.rows, keeps tabs unpaged and other fields)
    const pm1 = await env.callTool(5, 'get_price_map', { q: 'magnesium', offset: 0 });
    const tabs1 = pm1.data.tabs as { rows: unknown[]; total: number; offset: number; left: number }[];
    assert.ok(tabs1.length >= 1);
    assert.equal(tabs1[0]!.rows.length, 20);
    assert.equal(tabs1[0]!.total, 25);
    assert.equal(tabs1[0]!.left, 5);
    const pm2 = await env.callTool(6, 'get_price_map', { q: 'magnesium', offset: 20 });
    const tabs2 = pm2.data.tabs as { rows: unknown[]; total: number; offset: number; left: number }[];
    assert.equal(tabs2[0]!.rows.length, 5);
    assert.equal(tabs2[0]!.left, 0);

    // 4. get_trends paging (seed >20 shared terms across 2 shops)
    for (let t = 1; t <= 25; t++) {
      const word = `trendword${String.fromCharCode(96 + t)}${String.fromCharCode(96 + t)}`;
      for (const dom of ['shop01.com', 'shop02.com']) {
        env.db
          .prepare(
            `INSERT INTO shop_products (domain, product_id, title, handle, url, price, available, created_at, first_seen_at, last_seen_at)
             VALUES ($d, $pid, $title, $h, $u, 30, 1, $at, $at, $at)`,
          )
          .run({ d: dom, pid: `tr-${t}`, title: `${word} formula`, h: `tr-${t}`, u: `https://${dom}/tr-${t}`, at: recentIso });
      }
    }
    const tr1 = await env.callTool(7, 'get_trends', { days: 30, offset: 0 });
    assert.equal((tr1.data.terms as unknown[]).length, 20);
    assert.ok((tr1.data.total as number) >= 25);
    assert.equal(tr1.data.left, (tr1.data.total as number) - 20);

    // 5. list_saved_items paging (seed 25 saved items)
    for (let i = 1; i <= 25; i++) {
      env.repo.createItem({ type: 'ad', title: `Ad #${i}` });
    }
    const items1 = await env.callTool(8, 'list_saved_items', { offset: 0 });
    assert.equal((items1.data.items as unknown[]).length, 20);
    assert.equal(items1.data.total, 25);
    assert.equal(items1.data.left, 5);
    assert.ok(Array.isArray(items1.data.folders));
    assert.ok(Array.isArray(items1.data.niches));
    assert.ok(Array.isArray(items1.data.tags));
    const items2 = await env.callTool(9, 'list_saved_items', { offset: 20 });
    assert.equal((items2.data.items as unknown[]).length, 5);
    assert.equal(items2.data.left, 0);

    // 6. discover_stores rows paging (seed 65 matches to test across API's 50-row boundary!)
    const list = env.discoverRepo.createList('Sleep Test', 'sleep', '');
    const sites = Array.from({ length: 65 }, (_, i) => ({ domain: `sleepbrand${String(i + 1).padStart(2, '0')}.com`, rank: 1000 + i }));
    env.discoverRepo.rescanList(list.id, sites, now);
    const d1 = await env.callTool(10, 'discover_stores', { action: 'rows', listId: list.id, offset: 0 });
    assert.equal((d1.data.rows as unknown[]).length, 20);
    assert.equal(d1.data.total, 65);
    assert.equal(d1.data.left, 45);
    const d3 = await env.callTool(11, 'discover_stores', { action: 'rows', listId: list.id, offset: 60 });
    assert.equal((d3.data.rows as unknown[]).length, 5);
    assert.equal(d3.data.total, 65);
    assert.equal(d3.data.offset, 60);
    assert.equal(d3.data.left, 0);
    const dPast = await env.callTool(12, 'discover_stores', { action: 'rows', listId: list.id, offset: 100 });
    assert.equal((dPast.data.rows as unknown[]).length, 0);
    assert.equal(dPast.data.total, 65);
    assert.equal(dPast.data.left, 0);

    // 7. teardown_product list paging (seed 25 teardowns)
    for (let i = 1; i <= 25; i++) {
      env.teardownRepo.save(
        {
          url: `https://shop01.com/products/p${i}`,
          finalUrl: `https://shop01.com/products/p${i}`,
          pageKey: `shop01.com/products/p${i}`,
          domain: 'shop01.com',
          handle: `p${i}`,
          title: `Product ${i}`,
          isProductPage: true,
          items: [],
          risky: [],
          riskyPenalty: 0,
          score: 80,
          version: 2,
        },
        new Date(now.getTime() - i * 1000),
      );
    }
    const td1 = await env.callTool(13, 'teardown_product', { action: 'list', offset: 0 });
    assert.equal((td1.data.teardowns as unknown[]).length, 20);
    assert.equal(td1.data.total, 25);
    assert.equal(td1.data.left, 5);
    const td2 = await env.callTool(14, 'teardown_product', { action: 'list', offset: 20 });
    assert.equal((td2.data.teardowns as unknown[]).length, 5);
    assert.equal(td2.data.left, 0);
  } finally {
    env.cleanup();
  }
});

test('review growth is only given when the readings cover the window, and a missing rank is not called a fact', () => {
  const series = (dates: string[]) => ({
    points: dates.map((date, i) => ({ date, value: 100 + i })),
    total: 100 + dates.length - 1,
    growth7d: 1,
    growth30d: 2,
    setChanged: false,
    source: 'Judge.me',
  });
  const read = (reviews: ReviewSeries) => {
    const report = { ...makeBigReport(), reviews, ranks: [] } as ShopReport;
    const summary = summarizeShop(report) as any;
    const details = shopSections(report, ['reviews', 'history']) as any;
    return { summary, details };
  };
  const short = read(series(['2026-12-14', '2026-12-15', '2026-12-16']));
  for (const s of [short.summary.reviews.series, short.details.sections.reviews.series]) {
    assert.equal(s.growth7d, 'not enough days yet (2 of 7)');
    assert.equal(s.growth30d, 'not enough days yet (2 of 30)');
  }
  const long = read(series(['2026-11-16', '2026-12-09', '2026-12-16']));
  assert.equal(long.summary.reviews.series.growth7d, 1);
  assert.equal(long.summary.reviews.series.growth30d, 2);
  const gapped = read({
    points: [
      { date: '2026-11-16', value: 100 },
      { date: '2026-12-16', value: 102 },
    ],
    total: 102,
    growth7d: null,
    growth30d: 2,
    setChanged: false,
    source: 'Judge.me',
  });
  assert.equal(gapped.summary.reviews.series.growth7d, 'no reading near 7 days ago');
  assert.equal(gapped.details.sections.reviews.series.growth7d, 'no reading near 7 days ago');
  assert.equal(gapped.summary.reviews.series.growth30d, 2);
  assert.equal(gapped.details.sections.reviews.series.growth30d, 2);
  const flat = read({
    points: [
      { date: '2026-11-16', value: 100 },
      { date: '2026-12-16', value: 100 },
    ],
    total: 100,
    growth7d: null,
    growth30d: 0,
    setChanged: false,
    source: 'Judge.me',
  });
  assert.equal(flat.summary.reviews.series.growth30d, 0);
  assert.equal(flat.details.sections.reviews.series.growth30d, 0);
  for (const status of [short.summary.traffic.status, short.details.sections.history.ranks.status]) {
    assert.match(status, /outside the top 1M, or the rank could not be read/);
  }
});

test('a store cannot break the size limit with a huge product id, currency, country or review source', () => {
  const huge = 'x'.repeat(50_000);
  const base = makeBigReport();
  const summary = summarizeShop({
    ...base,
    currency: huge,
    country: huge,
    domain: huge,
    reviewPlatforms: { ...base.reviewPlatforms },
    scorecard: { ...base.scorecard, hero: { ...base.scorecard.hero!, id: huge, title: huge, url: huge } },
  } as ShopReport) as any;
  assert.ok(JSON.stringify(summary).length <= 6000, String(JSON.stringify(summary).length));
  assert.equal(summary.score.value, base.scorecard.score);
  assert.ok(summary.hero.id.length < 200);
  assert.match(summary.shortened, /Shortened/);
});

test('failed first policies and funnels reads report not read instead of empty facts', () => {
  const base = makeBigReport();
  const report = {
    ...base,
    policies: { readAt: '', facts: base.policies!.facts, pages: [], lastError: 'offline', lastTryAt: '2026-12-16T00:00:00.000Z' },
    funnels: { readAt: '', sitemapFound: false, standardCount: 0, standardExamples: [], pages: [], lastError: 'offline', lastTryAt: '2026-12-16T00:00:00.000Z' },
  } as ShopReport;
  const summary = summarizeShop(report) as any;
  assert.equal(summary.policies.status, 'not read');
  assert.equal(summary.funnels.status, 'not read');
  const details = shopSections(report, ['policies', 'funnels']) as any;
  assert.equal(details.sections.policies.status, 'not read');
  assert.equal(details.sections.funnels.status, 'not read');
});

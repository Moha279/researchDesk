import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePrompt, itemsPrompt, MAX_EXPORT_CHARS, shopPrompt, voicePrompt, watchPrompt } from '../src/shared/claude-export.ts';
import type { Item } from '../src/shared/types.ts';
import type { ShopReport } from '../src/shared/shop.ts';
import type { WatchReport } from '../src/shared/watch.ts';
import { setNiches } from '../src/shared/niche-registry.ts';

// The two starter niches, as the app loads them from /api/niches.
setNiches([
  { id: 1, name: 'Health & Supplements', colour: '#8a5a00', tags: [], trendIgnore: [], healthChecks: true, position: 1 },
  { id: 2, name: 'Pet Supplies', colour: '#2b5c9a', tags: [], trendIgnore: [], healthChecks: true, position: 2 },
]);

function report(overrides: Partial<ShopReport> = {}): ShopReport {
  return {
    domain: 'calmpaws.example',
    url: 'https://calmpaws.example/',
    name: 'Calm Paws',
    description: 'Calming chews for anxious dogs',
    imageUrl: null,
    isShopify: true,
    myshopifyDomain: null,
    theme: 'Dawn',
    currency: 'USD',
    country: 'US',
    socials: {},
    tech: [{ name: 'Recharge', category: 'Subscriptions' }],
    productsAvailable: true,
    productsTruncated: false,
    products: [
      {
        id: '1',
        title: 'Calming Chews',
        handle: 'calming-chews',
        url: 'https://calmpaws.example/products/calming-chews',
        imageUrl: null,
        productType: 'Supplement',
        vendor: '',
        price: 39.99,
        compareAtPrice: 49.99,
        available: true,
        createdAt: '2026-09-20T00:00:00.000Z',
        publishedAt: null,
      },
    ],
    stats: { productCount: 1, newLast30d: 1, newLast90d: 1, minPrice: 39.99, maxPrice: 39.99, medianPrice: 39.99, onSaleShare: 1, inStockShare: 1 },
    launchesByMonth: [],
    ranks: [],
    changes: [],
    previousCheckAt: null,
    checkedAt: '2026-10-19T00:00:00.000Z',
    tracked: true,
    niche: 2,
    lastError: null,
    offers: { readAt: '2026-10-19T00:00:00.000Z', headline: 'Across 1 product: 60-day guarantee on 1', products: [], unavailableReason: null },
    reviews: null,
    reviewsUnavailable: null, policies: null,
    age: null,
    bestSellers: null,
    bestSellersRead: false,
    notes: [], scorecard: { score: null, basedOn: 0, total: 5, hero: null, heroNote: null, signals: [], offerChanges90d: 0 }, mine: false, reviewPlatforms: { found: null, hero: null, store: null, trustpilot: null, shapeWarning: false },
    ...overrides,
  };
}

function ad(i: number, copy = 'Is your dog anxious during storms? Our vet team made a chew.'): Item {
  return {
    id: i,
    type: 'ad',
    title: `Storm anxiety hook ${i}`,
    url: `https://www.facebook.com/ads/library/?id=${i}`,
    imageUrl: '/uploads/a.png',
    niche: 2,
    notes: 'Strong problem-agitate opening',
    rating: 4,
    details: { platform: 'meta', advertiser: 'Calm Paws', cta: 'Shop now', landingUrl: 'https://calmpaws.example/lp', adCopy: copy },
    tags: ['calming'],
    folderIds: [],
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

test('shop prompt: instruction plus the report data', () => {
  const text = shopPrompt(report());
  assert.match(text, /Analyse this competitor/);
  assert.match(text, /Pet Supplies/);
  assert.match(text, /Calm Paws \(calmpaws\.example\)/);
  assert.match(text, /Across 1 product: 60-day guarantee on 1/);
  assert.match(text, /Calming Chews — \$39\.99 \(was \$49\.99\) — added 2026-09-20/);
  assert.match(text, /Subscriptions: Recharge/);
});

test('saved ads prompt includes copy, CTA, landing page and notes', () => {
  const text = itemsPrompt([ad(1)], 'Folder "Storm ads"');
  assert.match(text, /hook, angle, offer, why it works/);
  assert.match(text, /Folder "Storm ads"/);
  assert.match(text, /Ad copy: Is your dog anxious/);
  assert.match(text, /Call to action: Shop now/);
  assert.match(text, /Landing page: https:\/\/calmpaws\.example\/lp/);
  assert.match(text, /My notes: Strong problem-agitate opening/);
  assert.doesNotMatch(text, /\/uploads\//); // local screenshots are not reachable for Claude
});

test('long exports are cut to the limit and say how much was left out', () => {
  const items = Array.from({ length: 500 }, (_, i) => ad(i + 1, 'x'.repeat(400)));
  const text = itemsPrompt(items, 'All saved');
  assert.ok(text.length <= MAX_EXPORT_CHARS);
  const kept = (text.match(/^### /gm) ?? []).length;
  assert.match(text, new RegExp(`${500 - kept} items left out to keep this under 30,000 characters`));
});

test('compare and watch prompts', () => {
  const compare = comparePrompt([report(), report({ name: 'Other', domain: 'other.example' })]);
  assert.match(compare, /Compare these competitors/);
  assert.match(compare, /## Other \(other\.example\)/);
  const watch: WatchReport = {
    days: 7,
    niche: null,
    generatedAt: '2026-10-19T00:00:00.000Z',
    summary: { shopsChanged: 0, newProducts: 0, removed: 0, priceDrops: 0, priceRises: 0, appChanges: 0, offerChanges: 0, policyChanges: 0, funnelChanges: 0 },
    shops: [],
  };
  assert.match(watchPrompt(watch), /What stands out/);
  assert.match(watchPrompt(watch), /No changes at your tracked shops/);
});

test('voicePrompt groups by kind, lists two-kind lines once', () => {
  const text = voicePrompt({
    topic: 'dog joint chews',
    source: 'amazon',
    niche: 2,
    sentences: [
      { text: 'I just want him to walk without pain', kinds: ['desire', 'pain'], matches: [] },
      { text: 'He was limping, now he runs again', kinds: ['pain', 'result'], matches: [] },
      { text: 'Way too expensive for the size', kinds: ['objection'], matches: [] },
    ],
  });
  assert.match(text, /## Desires/);
  assert.match(text, /## Pains/);
  assert.match(text, /## Objections/);
  assert.equal(text.split('He was limping, now he runs again').length, 2, 'listed once');
  assert.match(text, /He was limping, now he runs again \(also: Result\)/);
  assert.match(text, /I just want him to walk without pain \(also: Pain\)/);
  assert.match(text, /Product or topic: dog joint chews/);
  assert.match(text, /Source: Amazon/);
  assert.match(text, /Don't make medical claims \(cure, treat, prevent\)/);
});

test('voicePrompt leaves out unmarked lines', () => {
  const text = voicePrompt({ sentences: [{ text: 'We bought it on Tuesday', kinds: [], matches: [] }, { text: 'Finally she sleeps', kinds: ['result'], matches: [] }] });
  assert.ok(!text.includes('We bought it on Tuesday'));
  assert.match(text, /## Results/);
});

test('voicePrompt fits the limit by trimming the largest group', () => {
  const pains = Array.from({ length: 2000 }, (_, i) => ({ text: `Pain line number ${i} about itchy skin..`, kinds: ['pain' as const], matches: [] }));
  const desires = [1, 2, 3].map((i) => ({ text: `Desire line ${i}`, kinds: ['desire' as const], matches: [] }));
  const text = voicePrompt({ sentences: [...pains, ...desires] });
  assert.ok(text.length <= MAX_EXPORT_CHARS, String(text.length));
  for (const d of desires) assert.ok(text.includes(d.text));
  assert.match(text, /lines left out to fit the limit/);
});

test('itemsPrompt uses the customer-words format when all items are quotes', () => {
  const quote = (id: number, text: string, kinds: ('pain' | 'result')[]): Item => ({
    id, type: 'quote', title: text, url: null, imageUrl: null, niche: null, notes: '', rating: null,
    details: { quoteText: text, kinds }, tags: [], folderIds: [], createdAt: '', updatedAt: '',
  });
  const text = itemsPrompt([quote(1, 'She keeps scratching', ['pain']), quote(2, 'Finally no more itching', ['result'])], 'Quotes');
  assert.match(text, /## Pains/);
  assert.match(text, /## Results/);
  assert.match(text, /- From: Quotes/);
  assert.ok(!text.includes('Product or topic'));
  const mixed = itemsPrompt([quote(1, 'She keeps scratching', ['pain'])].concat([{ ...quote(3, 'x', []), type: 'ad', title: 'An ad' }]), 'All');
  assert.match(mixed, /### Quote: She keeps scratching/);
  assert.match(mixed, /- Kind: Pain/);
});

test('pricePrompt carries the keyword, unit, summary and rows', async () => {
  const { pricePrompt } = await import('../src/shared/claude-export.ts');
  const row = (n: number) => ({
    domain: `s${n}.example`, shopName: `S${n}`, productId: String(n), title: `Liver ${n}`, url: 'https://x', variant: null, sizeText: '60 capsules',
    amount: 60, tab: 'pill' as const, price: 30, currency: 'USD', perUnit: n / 10, perUnitUsd: n / 10, bestSeller: n === 1 ? { position: 2, list: 'Best Sellers' } : null,
    available: true, olderData: false,
  });
  const text = pricePrompt({
    keyword: 'liver',
    tab: { tab: 'pill', label: 'Per capsule/tablet', unitWord: 'per capsule', rows: [row(1), row(2), row(3)], total: 3, summary: 'Cheapest $0.10, most expensive $0.30 per capsule; median $0.20.' },
  });
  assert.match(text, /liver/);
  assert.match(text, /per capsule/);
  assert.match(text, /Cheapest \$0\.10/);
  assert.match(text, /#2 in Best Sellers/);
});

test('shop prompt includes the momentum lines', () => {
  const r = report({
    scorecard: {
      score: 64, basedOn: 3, total: 5, heroNote: null, offerChanges90d: 0,
      hero: { id: '1', title: 'Hero Chews', price: 30, imageUrl: null, url: '', how: 'best seller #1' },
      signals: [{ id: 'traffic', label: 'Traffic trend', weight: 30, score: 82, reason: 'Rank 459k → 401k' }],
    },
  });
  const text = shopPrompt(r);
  assert.ok(text.includes('Momentum 64 / 100'), text);
  assert.ok(text.includes('Hero product: Hero Chews'));
  assert.ok(comparePrompt([r, r]).includes('Momentum 64 / 100'));
});

test('shop prompt asks what the momentum says', () => {
  assert.ok(shopPrompt(report()).includes('what its momentum says about the brand and what to watch'));
});

test('shop prompt says where review numbers come from', () => {
  const withReviews = shopPrompt(
    report({
      reviews: { points: [{ date: '2026-10-22', value: 13195 }], total: 13195, growth7d: null, growth30d: 120, setChanged: false, source: 'Okendo' },
      reviewPlatforms: {
        found: null, store: null, trustpilot: null, shapeWarning: true,
        hero: { source: 'okendo', count: 13195, rating: 4.83, fiveShare: 0.98, lowShare: 0.005, asOf: '2026-10-21' },
      },
    }),
  );
  assert.ok(withReviews.includes('Reviews (via Okendo): 13,195'), withReviews);
  assert.ok(withReviews.includes('Very few low ratings'), withReviews);
  const without30d = shopPrompt(
    report({
      reviews: { points: [{ date: '2026-10-22', value: 13195 }], total: 13195, growth7d: null, growth30d: null, setChanged: false, source: 'Okendo' },
    }),
  );
  assert.ok(without30d.includes('- Reviews (via Okendo): 13,195 total\n'), without30d);
  assert.ok(!without30d.includes('13,195 total, +'), without30d);
  const negative = shopPrompt(
    report({
      reviews: { points: [{ date: '2026-09-22', value: 13200 }, { date: '2026-10-22', value: 13195 }], total: 13195, growth7d: null, growth30d: -5, setChanged: false, source: 'Okendo' },
    }),
  );
  assert.ok(negative.includes('- Reviews (via Okendo): 13,195 total, -5 in 30 days\n'), negative);
  assert.ok(!negative.includes('+-5'), negative);
  assert.ok(shopPrompt(report()).includes('reviews written on the page are not counted'));
});

test('shop and compare prompts include the offer & policies read', async () => {
  const { extractPolicies } = await import('../src/shared/policies.ts');
  const facts = extractPolicies([{ url: 'https://calmpaws.example/policies/refund-policy', text: 'You have 30 days to return your item.', kind: 'returns' }], []);
  const r = report({ policies: { readAt: '2026-10-02T00:00:00.000Z', facts, pages: [], lastError: null, lastTryAt: '' } });
  assert.match(shopPrompt(r), /Offer & policies/);
  assert.match(shopPrompt(r), /Return window: 30 days/);
  assert.match(comparePrompt([r, r]), /Return window: 30 days/);
  assert.doesNotMatch(shopPrompt(report()), /Offer & policies/);
});

test('shop prompt includes discovered funnel pages', () => {
  const r = report({
    funnels: {
      readAt: '2026-10-02T00:00:00.000Z',
      sitemapFound: true,
      standardCount: 2,
      standardExamples: ['contact'],
      lastError: null,
      lastTryAt: '2026-10-02T00:00:00.000Z',
      pages: [
        {
          url: 'https://calmpaws.example/pages/5-reasons',
          slug: '5-reasons',
          title: '5 Reasons',
          kind: 'listicle',
          lastmod: '2026-10-01',
        },
      ],
    },
  });
  assert.match(shopPrompt(r), /Funnel & landing pages/);
  assert.match(shopPrompt(r), /Listicle: 5 Reasons/);
});

test('playbook prompt suite builds 9-step, 2x2 positioning, 5-hook creative & google ads prompts under cap', async () => {
  const {
    creativeBatchPrompt,
    googleAdsBuildPrompt,
    intenseMarketResearchPrompt,
    positioning2x2Prompt,
  } = await import('../src/shared/claude-export.ts');
  const { DEFAULT_DOSSIER } = await import('../src/shared/dossier.ts');

  const r = report();
  const research = intenseMarketResearchPrompt(r);
  assert.ok(research.length <= MAX_EXPORT_CHARS);
  assert.match(research, /9-step|Surface.*Deep/i);
  assert.match(research, /calmpaws\.example/);

  const posPrompt = positioning2x2Prompt('Pet Supplies', {
    niche: 2,
    heroes: [
      {
        domain: 'calmpaws.example',
        shopName: 'Calm Paws',
        mine: false,
        productId: 'p1',
        title: 'Calming Chews',
        url: 'https://calmpaws.example/products/calming-chews',
        imageUrl: null,
        form: 'Chews',
        formListed: true,
        available: true,
        price: 39.99,
        currency: 'USD',
        priceUsd: 39.99,
        perUnit: null,
        offers: { read: true, bundle: true, subscription: 20, guarantee: 60 },
        reviews: { count: 800, source: 'Okendo', wholeStore: false },
        momentum: 60,
      },
    ],
    mine: null,
    mineDomain: null,
    mineNiche: null,
    mineElsewhere: false,
    ratesMissing: false,
    noProducts: 0,
    thin: false,
    you: [],
    cards: {
      forms: { counts: [], open: [], unclear: 0 },
      bands: { counts: [], leftOut: 0, byForm: [] },
      offers: { read: 1, notRead: 0, bundle: 1, subscription: 1, guarantee: 1, commonGuaranteeDays: 60, standout: [] },
      proof: { leaders: [], median: 800, none: 0 },
      words: { crowded: [], unique: [] },
    },
  });
  assert.ok(posPrompt.length <= MAX_EXPORT_CHARS);
  assert.match(posPrompt, /2×2|2x2/);
  assert.match(posPrompt, /Calm Paws/);

  const creative = creativeBatchPrompt(
    { ...DEFAULT_DOSSIER, brandName: 'RestRoot', rootMechanism: 'Dual magnesium GABA calm' },
    [{ text: 'I wake up every night at 3am with racing thoughts', kinds: ['pain'] }],
  );
  assert.ok(creative.length <= MAX_EXPORT_CHARS);
  assert.match(creative, /5 hooks|5 non-salesy hooks/i);
  assert.match(creative, /AIDA/);
  assert.match(creative, /3am/i);

  const google = googleAdsBuildPrompt(r);
  assert.ok(google.length <= MAX_EXPORT_CHARS);
  assert.match(google, /150/);
  assert.match(google, /70\/20\/10/);
  assert.match(google, /Merchant Center/i);
});

test('creativeBatchPrompt includes beliefShifts and googleSearchAuditPrompt audits search terms under cap', async () => {
  const { creativeBatchPrompt, googleSearchAuditPrompt } = await import('../src/shared/claude-export.ts');
  const { DEFAULT_DOSSIER } = await import('../src/shared/dossier.ts');

  const creative = creativeBatchPrompt(
    {
      ...DEFAULT_DOSSIER,
      brandName: 'RestRoot',
      beliefShifts: {
        categorySkepticism: 'Lab COA numbers prove potency',
        pastFailure: 'Cheap oxide fails to absorb',
        medComparison: 'Daily companion routine, not a drug replacement',
        brandDistrust: '60-day refund promise',
      },
    },
    [],
  );
  assert.match(creative, /Cheap oxide fails to absorb/);

  const searchAudit = googleSearchAuditPrompt({
    brandName: 'RestRoot',
    headTerm: 'magnesium glycinate',
    breakEvenRoas: 1.8,
    currentRoas: 1.4,
    searchTermsText: 'free magnesium sample\nmagnesium wholesale supplier\nbest magnesium sleep capsules',
  });
  assert.ok(searchAudit.length <= MAX_EXPORT_CHARS);
  assert.match(searchAudit, /negative/i);
  assert.match(searchAudit, /magnesium wholesale supplier/);
});

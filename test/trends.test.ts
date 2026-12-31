import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo } from '../src/server/shopspy/shops-repo.ts';
import { buildTrends, termsOf } from '../src/server/trends.ts';
import type { ShopProduct } from '../src/shared/shop.ts';

const NOW = new Date('2026-10-20T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function product(domain: string, n: number, title: string, createdAt: string): ShopProduct {
  return {
    id: `${domain}-${n}`,
    title,
    handle: `p-${n}`,
    url: `https://${domain}/products/p-${n}`,
    imageUrl: null,
    productType: '',
    vendor: '',
    price: 30,
    compareAtPrice: null,
    available: true,
    createdAt,
    publishedAt: createdAt,
  };
}

function setup(shops: Record<string, { niche: number; products: [string, number][] }>) {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  for (const [domain, s] of Object.entries(shops)) {
    repo.saveCheck(
      {
        domain,
        url: `https://${domain}/`,
        home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
        country: 'US',
        products: s.products.map(([title, age], i) => product(domain, i, title, daysAgo(age))),
        productsTruncated: false,
        ranks: [],
        notes: [],
      },
      NOW,
    );
    repo.setNiche(domain, s.niche);
  }
  return db;
}

test('words and two-word phrases from a product name, without filler words', () => {
  assert.deepEqual(termsOf('Daily Peptide Chews'), ['daily', 'peptide', 'chews', 'daily peptide', 'peptide chews']);
  // "dog" and "supplement" are now a niche's own words to ignore (every-niche spec).
  const terms = termsOf('Dog Supplement 60 Chews (120g) - Calming', new Set(['dog', 'supplement']));
  for (const ignored of ['dog', 'supplement', '60', '120g']) assert.ok(!terms.includes(ignored), ignored);
  assert.ok(terms.includes('calming'));
  assert.deepEqual(termsOf('The Best For You'), []);
});

test('a term shared by new products at several shops is a trend; rising when new this period', () => {
  const db = setup({
    'a.example': { niche: 2, products: [['Peptide Powder', 5], ['Calming Chews', 200]] },
    'b.example': { niche: 2, products: [['Daily Peptide Chews', 10]] },
    'c.example': { niche: 2, products: [['Peptide Boost', 20]] },
  });
  const trends = buildTrends(db, { days: 30, niche: null, now: NOW });
  const peptide = trends.find((t) => t.term === 'peptide')!;
  assert.equal(peptide.shops, 3);
  assert.equal(peptide.products, 3);
  assert.equal(peptide.previousShops, 0);
  assert.equal(peptide.rising, true);
  assert.equal(peptide.examples.length, 3);
  assert.equal(trends[0].term, 'peptide');
  assert.ok(!trends.some((t) => t.term === 'boost')); // only one shop
  assert.ok(!trends.some((t) => t.term === 'calming')); // created long ago
});

test('older products count in the 90-day view, not after; niche filter', () => {
  const db = setup({
    'a.example': { niche: 1, products: [['Colostrum Powder', 60]] },
    'b.example': { niche: 1, products: [['Colostrum Gummies', 80]] },
    'c.example': { niche: 2, products: [['Colostrum Chews', 100]] },
  });
  assert.ok(!buildTrends(db, { days: 30, niche: null, now: NOW }).some((t) => t.term === 'colostrum'));
  const ninety = buildTrends(db, { days: 90, niche: null, now: NOW }).find((t) => t.term === 'colostrum')!;
  assert.equal(ninety.shops, 2);
  assert.equal(buildTrends(db, { days: 90, niche: 2, now: NOW }).length, 0);
  assert.equal(buildTrends(db, { days: 90, niche: 1, now: NOW })[0].term, 'colostrum');
});

test('not rising when as many shops used the term in the period before', () => {
  const db = setup({
    'a.example': { niche: 2, products: [['Probiotic Chews', 10], ['Probiotic Powder', 40]] },
    'b.example': { niche: 2, products: [['Probiotic Bites', 12], ['Probiotic Drops', 45]] },
  });
  const probiotic = buildTrends(db, { days: 30, niche: null, now: NOW }).find((t) => t.term === 'probiotic')!;
  assert.equal(probiotic.previousShops, 2);
  assert.equal(probiotic.rising, false);
});

// ---------- Trends filters ----------
function setupCountries(shops: Record<string, { country: string; titles: string[] }>) {
  const db = openDatabase(':memory:');
  const repo = createShopsRepo(db);
  for (const [domain, s] of Object.entries(shops)) {
    repo.saveCheck(
      {
        domain,
        url: `https://${domain}/`,
        home: { name: domain, description: null, imageUrl: null, isShopify: true, myshopifyDomain: null, theme: null, currency: 'USD', socials: {}, tech: [] },
        country: s.country,
        products: s.titles.map((title, i) => product(domain, i, title, daysAgo(3))),
        productsTruncated: false,
        ranks: [],
        notes: [],
      },
      NOW,
    );
  }
  return db;
}

test('trends by country', () => {
  const db = setupCountries({
    'uk1.example': { country: 'GB', titles: ['Peptide Chews'] },
    'uk2.example': { country: 'GB', titles: ['Peptide Powder'] },
    'us1.example': { country: 'US', titles: ['Ashwagandha Gummies'] },
    'us2.example': { country: 'US', titles: ['Ashwagandha Drops'] },
  });
  const gb = buildTrends(db, { days: 30, niche: null, now: NOW, country: 'GB' }).map((t) => t.term);
  assert.ok(gb.includes('peptide'));
  assert.ok(!gb.includes('ashwagandha'));
});

test('at least 3 shops', () => {
  const db = setupCountries({
    'a.example': { country: 'US', titles: ['Peptide Chews', 'Collagen Shots'] },
    'b.example': { country: 'US', titles: ['Peptide Powder', 'Collagen Bars'] },
    'c.example': { country: 'US', titles: ['Peptide Boost'] },
  });
  const terms = buildTrends(db, { days: 30, niche: null, now: NOW, minShops: 3 }).map((t) => t.term);
  assert.deepEqual(terms, ['peptide']);
});

test('hidden words also hide phrases and free places for others', () => {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const words = Array.from({ length: 51 }, (_, i) => `zz${letters[Math.floor(i / 26)]}${letters[i % 26]}`);
  const db = setupCountries({
    'a.example': { country: 'US', titles: [...words, 'Collagen Peptides'] },
    'b.example': { country: 'US', titles: [...words, 'Collagen Peptides'] },
  });
  const before = buildTrends(db, { days: 30, niche: null, now: NOW }).map((t) => t.term);
  assert.equal(before.length, 50);
  const after = buildTrends(db, { days: 30, niche: null, now: NOW, hide: ['  Collagen '] }).map((t) => t.term);
  assert.ok(!after.includes('collagen'));
  assert.ok(!after.includes('collagen peptides'));
  assert.ok(after.includes('peptides'));
  assert.equal(after.length, 50);
  assert.ok(after.length === 50 && after.some((t) => !before.includes(t)), 'a lower-ranked word fills a freed place');
});

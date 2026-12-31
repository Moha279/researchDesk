import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createShopsRepo, type FetchedShop } from '../src/server/shopspy/shops-repo.ts';
import { checkShop } from '../src/server/shopspy/check.ts';

function fetched(domain: string): FetchedShop {
  return {
    domain,
    url: `https://${domain}/`,
    home: {
      name: 'Calm Paws',
      description: null,
      imageUrl: null,
      isShopify: true,
      myshopifyDomain: null,
      theme: 'Dawn',
      currency: 'USD',
      socials: {},
      tech: [],
    },
    country: 'US',
    products: [],
    productsTruncated: false,
    ranks: [],
    notes: [],
  };
}

test('a search and the daily tracker checking the same shop share one store read', async () => {
  const shops = createShopsRepo(openDatabase(':memory:'));
  shops.saveCheck(fetched('calmpaws.example'), new Date());
  shops.setTracked('calmpaws.example', true);

  let lookups = 0;
  let reviewsDone = false;
  let finishReviews!: () => void;
  const lookup = async (d: string) => {
    lookups++;
    await new Promise((r) => setTimeout(r, 10));
    return fetched(d);
  };
  const reviews = () =>
    new Promise<void>((r) => {
      finishReviews = () => {
        reviewsDone = true;
        r();
      };
    });

  const search = checkShop('calmpaws.example', { shops, lookup, reviews });
  const tracker = checkShop('calmpaws.example', { shops, lookup, reviews, waitForExtras: true });

  await search;
  assert.equal(lookups, 1);
  setTimeout(() => finishReviews(), 10);
  await tracker;
  // The tracker still waits for the shared review read, so it keeps reading one store at a time.
  assert.equal(reviewsDone, true);

  await checkShop('calmpaws.example', { shops, lookup });
  assert.equal(lookups, 2, 'a later check reads the store again');
});

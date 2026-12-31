import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findClaims, itemClaimText } from '../src/shared/claims.ts';
import { openDatabase } from '../src/server/db.ts';
import { createRepo } from '../src/server/repo.ts';

const ids = (text: string) => findClaims(text).map((c) => `${c.rule.level}:${c.rule.id}`);

test('red flags for disease and medical claims', () => {
  assert.deepEqual(ids('Cures joint pain fast'), ['red:cure']);
  assert.deepEqual(ids('Treats arthritis in older dogs'), ['red:treat']);
  assert.deepEqual(ids('Helps prevent cancer'), ['red:prevent-disease']);
  assert.deepEqual(ids('FDA approved formula'), ['red:fda-approved']);
  assert.deepEqual(ids('Zero side effects!'), ['red:no-side-effects']);
  assert.deepEqual(ids('Lose 20 lbs in a month'), ['red:weight-loss-number']);
});

test('amber flags for claims that need proof', () => {
  assert.deepEqual(ids('Clinically proven, vet recommended'), ['amber:clinically-proven', 'amber:vet-recommended']);
  assert.deepEqual(ids('75.9% reduction in pain'), ['amber:percent-claim']);
  assert.deepEqual(ids("America's #1 dog chew"), ['amber:number-one']);
  assert.deepEqual(ids('Guaranteed results or your money back'), ['amber:guaranteed-results']);
});

test('ordinary words do not trigger flags', () => {
  assert.deepEqual(ids('Secure checkout, procured from the US, a real treat for your dog'), []);
  assert.deepEqual(ids('Free shipping on orders over $50'), []);
  assert.deepEqual(ids(''), []);
});

test('each rule is reported once with the matched words', () => {
  const hits = findClaims('Cures itching. It cures shedding too.');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].match, 'Cures');
  assert.ok(hits[0].rule.why.length > 10);
});

test('saved items can be filtered to those with risky claims', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const risky = repo.createItem({ type: 'ad', title: 'Joint ad', details: { adCopy: 'Clinically proven to cure stiffness' } });
  repo.createItem({ type: 'ad', title: 'Calm ad', details: { adCopy: 'Our dogs love it' } });
  repo.createItem({ type: 'product', title: 'FDA approved gummies' });
  assert.deepEqual(
    repo.listItems({ risky: true }).map((i) => i.title).sort(),
    ['FDA approved gummies', 'Joint ad'],
  );
  assert.match(itemClaimText(risky), /Clinically proven/);
});

// ---------- every niche ----------
test('general flags fire in any niche', () => {
  for (const text of [
    'Guaranteed results in a week',
    'The #1 cooling pillow',
    "The world's best knife set",
    'Best in the world for curly hair',
    'Only today: 40% off',
    'Last chance, ends tonight',
    'Selling out fast!',
    'See the before and after photos',
    'Clear your skin in just 7 days',
    'Totally risk-free',
    '100% safe for everyone',
    'Start your free trial, then a monthly subscription',
  ]) {
    assert.ok(findClaims(text, { health: false }).length > 0, text);
  }
  assert.equal(findClaims('A free trial size is included', { health: false }).length, 0, 'free trial alone is fine');
});

test('health flags only when the niche wants them', () => {
  assert.ok(findClaims('Cures itching overnight').length > 0);
  assert.ok(findClaims('Cures itching overnight', { health: true }).length > 0);
  assert.equal(findClaims('Cures itching overnight', { health: false }).length, 0);
  assert.equal(findClaims('Cures itching overnight', { health: false }).every((h) => h.rule.set === 'general'), true);
});

test('risky filter follows the niche', async () => {
  const { openDatabase } = await import('../src/server/db.ts');
  const { createRepo } = await import('../src/server/repo.ts');
  const { createNichesRepo } = await import('../src/server/niches.ts');
  const db = openDatabase(':memory:');
  const repo = createRepo(db);
  const skin = createNichesRepo(db).create({ name: 'Skin care', healthChecks: false });
  const none = repo.createItem({ type: 'ad', title: 'Cures itching' });
  repo.createItem({ type: 'ad', title: 'Cures itching', niche: skin.id });
  const pets = repo.createItem({ type: 'ad', title: 'Cures itching', niche: 2 });
  const guaranteed = repo.createItem({ type: 'ad', title: 'Guaranteed results', niche: skin.id });
  assert.deepEqual(repo.listItems({ risky: true }).map((i) => i.id).sort(), [none.id, pets.id, guaranteed.id].sort());
});

test('ordinary product text does not trip the general flags', () => {
  for (const text of [
    'Take one capsule before and after your workout',
    'Wash hands before and after use',
    'Clear glass jar, ships in just 2 days',
    'Brush size #1',
    'Model #1.5 nozzle',
    `Free trial size included. ${'Lots of other words about the product. '.repeat(20)} Subscribe and save 10%`,
  ]) {
    assert.equal(findClaims(text, { health: false }).length, 0, text);
  }
  assert.ok(findClaims('See the before and after photos', { health: false }).length > 0);
  assert.ok(findClaims('Clears acne in just 7 days', { health: false }).length > 0);
  assert.ok(findClaims('The #1 cooling pillow', { health: false }).length > 0);
});

test('playbook banned and restricted triggers fire accurately', () => {
  assert.deepEqual(ids('Natural GLP-1 Ozempic alternative'), ['red:glp1-rx']);
  assert.deepEqual(ids('Balance your hormones naturally'), ['red:hormone-claim']);
  assert.deepEqual(ids('Melts stubborn belly fat fast'), ['amber:belly-fat']);
  assert.deepEqual(ids('Detox your liver in 7 days'), ['amber:detox-organ']);
  assert.deepEqual(ids('Reverses hair loss from the root'), ['red:reverse-condition']);
  // General niche still catches belly fat, skips health-only hormone/GLP-1
  assert.equal(findClaims('Targets stubborn belly fat', { health: false }).length, 1);
  assert.equal(findClaims('Supports daily liver wellness', { health: true }).length, 0);
});

test('the standard FDA disclaimer is not a claim, a real cure claim next to it still is', () => {
  const disclaimer = 'This product is not intended to diagnose, treat, cure, or prevent any disease.';
  assert.deepEqual(ids(disclaimer), []);
  assert.deepEqual(ids('These products are not intended to diagnose, treat or cure any disease.'), []);
  assert.deepEqual(ids(`Cures joint problems. ${disclaimer}`), ['red:cure']);
  assert.deepEqual(ids(`${disclaimer} It will cure your dog.`), ['red:cure']);
});

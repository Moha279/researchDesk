import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createDiscoverRepo } from '../src/server/discover/discover-repo.ts';
import { sortMidSizeFirst, type DiscoverRow } from '../src/shared/discover.ts';

const day = (n: number, hour = 0) => new Date(Date.UTC(2026, 9, n, hour));

function setup() {
  const db = openDatabase(':memory:');
  const repo = createDiscoverRepo(db);
  const pets = repo.lists().find((l) => l.name === 'Pets')!.id;
  return { db, repo, pets };
}

test('mid-size order: mid-size sites by rank, giants after them, sites gone from the list last', () => {
  const row = (domain: string, rank: number | null): DiscoverRow => ({
    domain, rank, word: '', market: 'com', foundAt: '', isNew: false, status: null, hasReport: false, age: null,
  });
  const rows = [row('gone.com', null), row('giant.com', 10), row('tiny.com', 900000), row('mid.com', 100000), row('big.com', 99999)];
  assert.deepEqual(sortMidSizeFirst(rows).map((r) => r.domain), ['mid.com', 'tiny.com', 'giant.com', 'big.com', 'gone.com']);
});

test('the mid-size order covers the whole list, not only the first page', () => {
  const { repo, pets } = setup();
  repo.applyScan(Array.from({ length: 60 }, (_, i) => ({ domain: `pupshop${i + 1}.com`, rank: i < 59 ? i + 1 : 200000 })), day(1), null);
  const { rows, total } = repo.rows(pets, { show: 'all', order: 'mid', offset: 0 });
  assert.equal(total, 60);
  assert.equal(rows[0].domain, 'pupshop60.com');
});

test('ready-made lists are seeded once', () => {
  const { db, repo } = setup();
  assert.deepEqual(repo.lists().map((l) => l.name), ['Pets', 'Supplements']);
  assert.equal(createDiscoverRepo(db).lists().length, 2);
});

test('first scan is a starting point; later scans mark New after the previous visit', () => {
  const { repo, pets } = setup();
  repo.applyScan([{ domain: 'pupford.com', rank: 5000 }, { domain: 'example.com', rank: 10 }], day(1), null);
  assert.equal(repo.rows(pets, { show: 'new', offset: 0 }).total, 0);
  assert.deepEqual(repo.rows(pets, { show: 'all', offset: 0 }).rows.map((r) => r.domain), ['pupford.com']);

  repo.visit(pets, day(1, 1));
  repo.visit(pets, day(2));
  repo.applyScan(
    [
      { domain: 'pupford.com', rank: 4000 },
      { domain: 'happypups.co.uk', rank: 9000 },
    ],
    day(2, 1),
    null,
  );
  repo.visit(pets, day(3));
  const rows = repo.rows(pets, { show: 'all', offset: 0 }).rows;
  const happy = rows.find((r) => r.domain === 'happypups.co.uk')!;
  assert.equal(happy.isNew, true);
  assert.equal(happy.market, 'uk');
  assert.equal(happy.word, 'pup');
  assert.equal(rows.find((r) => r.domain === 'pupford.com')!.isNew, false);
  assert.equal(rows.find((r) => r.domain === 'pupford.com')!.rank, 4000);
  assert.equal(repo.rows(pets, { show: 'new', offset: 0 }).total, 1);
  assert.equal(repo.lists().find((l) => l.id === pets)!.newCount, 1);
});

test('removing a word keeps saved and hidden sites', () => {
  const { repo, pets } = setup();
  const sites = [
    { domain: 'pupford.com', rank: 1 },
    { domain: 'catnip.com', rank: 2 },
    { domain: 'pawsome.com', rank: 3 },
  ];
  repo.applyScan(sites, day(1), null);
  repo.setStatus('pupford.com', 'saved');
  repo.updateList(pets, { words: 'paw' });
  repo.rescanList(pets, sites, day(2));
  assert.deepEqual(repo.rows(pets, { show: 'saved', offset: 0 }).rows.map((r) => r.domain), ['pupford.com']);
  assert.deepEqual(repo.rows(pets, { show: 'all', offset: 0 }).rows.map((r) => r.domain), ['pupford.com', 'pawsome.com']);

  repo.setStatus('pawsome.com', 'hidden');
  assert.deepEqual(repo.rows(pets, { show: 'all', offset: 0 }).rows.map((r) => r.domain), ['pupford.com']);
  assert.deepEqual(repo.rows(pets, { show: 'hidden', offset: 0 }).rows.map((r) => r.domain), ['pawsome.com']);
});

test('matches added by a word edit are not New', () => {
  const { repo, pets } = setup();
  const sites = [{ domain: 'pupford.com', rank: 1 }, { domain: 'woofbox.com', rank: 2 }];
  repo.applyScan(sites, day(1), null);
  repo.visit(pets, day(1, 1));
  repo.updateList(pets, { words: 'pup, woof' });
  repo.rescanList(pets, sites, day(2));
  repo.visit(pets, day(3));
  const woof = repo.rows(pets, { show: 'all', offset: 0 }).rows.find((r) => r.domain === 'woofbox.com')!;
  assert.equal(woof.isNew, false);
});

test('a site that leaves the top million keeps its row with no rank', () => {
  const { repo, pets } = setup();
  repo.applyScan([{ domain: 'pupford.com', rank: 1 }, { domain: 'pawsome.com', rank: 2 }], day(1), null);
  repo.applyScan([{ domain: 'pawsome.com', rank: 2 }], day(2), null);
  const rows = repo.rows(pets, { show: 'all', offset: 0 }).rows;
  assert.deepEqual(rows.map((r) => [r.domain, r.rank]), [['pawsome.com', 2], ['pupford.com', null]]);
});

test('filters by market and rank, and pages by 50', () => {
  const { repo, pets } = setup();
  const sites = Array.from({ length: 60 }, (_, i) => ({ domain: `paw${i}.${i % 2 ? 'de' : 'com'}`, rank: 1000 * (i + 1) }));
  sites.push({ domain: 'pawfar.com', rank: 400000 });
  repo.applyScan(sites, day(1), null);
  assert.equal(repo.rows(pets, { show: 'all', offset: 0 }).rows.length, 50);
  assert.equal(repo.rows(pets, { show: 'all', offset: 50 }).rows.length, 11);
  assert.equal(repo.rows(pets, { show: 'all', market: 'de', offset: 0 }).total, 30);
  assert.equal(repo.rows(pets, { show: 'all', maxRank: 250000, offset: 0 }).total, 60);
});

test('short words are refused and lists can be created and deleted', () => {
  const { repo, pets } = setup();
  assert.throws(() => repo.updateList(pets, { words: 'ox' }), /at least 3 letters/);
  const skin = repo.createList('Skin care', 'serum, glow', '');
  assert.deepEqual(skin.words, ['serum', 'glow']);
  assert.throws(() => repo.createList('Skin care', 'serum', ''), /already/);
  repo.deleteList(skin.id);
  assert.equal(repo.lists().length, 2);
});

test('the cap holds, ranks follow the full list, and a rank shuffle is not New', () => {
  const { repo, pets } = setup();
  const many = Array.from({ length: 3000 }, (_, i) => ({ domain: `paw${i}.com`, rank: i + 1 }));
  repo.applyScan(many, day(1), null);
  repo.visit(pets, day(1, 1));
  repo.visit(pets, day(2));
  const reversed = many.map((s, i) => ({ domain: s.domain, rank: 3000 - i }));
  repo.applyScan(reversed, day(2, 1), many);
  repo.visit(pets, day(3, 5));
  const list = repo.lists().find((l) => l.id === pets)!;
  assert.equal(list.matchCount, 2000);
  assert.equal(list.newCount, 0);
  const all = repo.rows(pets, { show: 'all', offset: 0 });
  assert.equal(all.total, 2000);
  assert.ok(all.rows.every((r) => r.rank !== null));
});

test('a site new to the Tranco list is New; one that was there before is not', () => {
  const { repo, pets } = setup();
  const before = [{ domain: 'pupford.com', rank: 1 }, { domain: 'example.com', rank: 2 }, { domain: 'pawlow.com', rank: 900000 }];
  repo.applyScan([{ domain: 'pupford.com', rank: 1 }], day(1), null);
  repo.visit(pets, day(1, 1));
  repo.visit(pets, day(2));
  repo.applyScan([{ domain: 'pupford.com', rank: 1 }, { domain: 'pawlow.com', rank: 5 }, { domain: 'pawfresh.com', rank: 6 }], day(2, 1), before);
  repo.visit(pets, day(3, 5));
  const rows = repo.rows(pets, { show: 'all', offset: 0 }).rows;
  assert.equal(rows.find((r) => r.domain === 'pawlow.com')!.isNew, false);
  assert.equal(rows.find((r) => r.domain === 'pawfresh.com')!.isNew, true);
});

test('a saved site keeps its rank after its list is deleted', () => {
  const { repo } = setup();
  const skin = repo.createList('Skin', 'serum', '');
  repo.rescanList(skin.id, [{ domain: 'bestserum.com', rank: 7 }], day(1));
  repo.setStatus('bestserum.com', 'saved');
  repo.deleteList(skin.id);
  const pets = repo.lists()[0].id;
  repo.applyScan([{ domain: 'bestserum.com', rank: 9 }], day(2), null);
  assert.deepEqual(repo.rows(pets, { show: 'saved', offset: 0 }).rows.map((r) => r.rank), [9]);
});

test('editing a list before the first download keeps the first scan a starting point', () => {
  const { repo, pets } = setup();
  repo.visit(pets, day(1));
  repo.updateList(pets, { words: 'paw' });
  repo.rescanList(pets, [], day(1, 1));
  repo.visit(pets, day(1, 2));
  repo.applyScan([{ domain: 'pawsome.com', rank: 1 }], day(2), null);
  repo.visit(pets, day(3));
  assert.equal(repo.lists().find((l) => l.id === pets)!.newCount, 0);
});

test('coming back within an hour keeps the New tags', () => {
  const { repo, pets } = setup();
  repo.applyScan([{ domain: 'pupford.com', rank: 1 }], day(1), null);
  repo.visit(pets, day(1, 1));
  repo.applyScan([{ domain: 'pupford.com', rank: 1 }, { domain: 'pawfresh.com', rank: 2 }], day(2), [{ domain: 'pupford.com', rank: 1 }]);
  repo.visit(pets, day(3));
  assert.equal(repo.lists().find((l) => l.id === pets)!.newCount, 1);
  repo.visit(pets, new Date(day(3).getTime() + 20 * 60 * 1000)); // back from a report 20 minutes later
  assert.equal(repo.lists().find((l) => l.id === pets)!.newCount, 1);
  repo.visit(pets, day(4)); // next day: the earlier finds are no longer new
  assert.equal(repo.lists().find((l) => l.id === pets)!.newCount, 0);
});

test('scanning a million domains with both ready-made lists takes under 2 seconds', () => {
  const { repo } = setup();
  const sites = Array.from({ length: 1_000_000 }, (_, i) => ({ domain: `site${i}-example${i % 97}.com`, rank: i + 1 }));
  const t = performance.now();
  repo.applyScan(sites, day(1), null);
  assert.ok(performance.now() - t < 2000, `took ${Math.round(performance.now() - t)} ms`);
});

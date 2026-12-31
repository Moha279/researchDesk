import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatcher, DEFAULT_LISTS, matchWord, parseWords, splitDomain } from '../src/shared/discover-match.ts';
import { withSiteStatus, type DiscoverRow } from '../src/shared/discover.ts';

test('splitDomain knows the six markets', () => {
  assert.deepEqual(splitDomain('calmpaws.co.uk'), { name: 'calmpaws', ending: 'co.uk', market: 'uk' });
  assert.deepEqual(splitDomain('vet.com.au'), { name: 'vet', ending: 'com.au', market: 'au' });
  assert.deepEqual(splitDomain('hund-glueck.de'), { name: 'hund-glueck', ending: 'de', market: 'de' });
  assert.equal(splitDomain('pupford.com').market, 'com');
  assert.equal(splitDomain('happy.co.nz').market, 'nz');
  assert.equal(splitDomain('dogs.ca').market, 'ca');
  assert.equal(splitDomain('xn--hnde-jua.ch').market, 'other');
  assert.equal(splitDomain('shop.example.io').name, 'shop.example');
  assert.equal(splitDomain('localhost').name, 'localhost');
});

test('3-letter words match only at edges, 4+ anywhere, skip words win', () => {
  const w = ['pup', 'cat', 'collagen'];
  const s = ['catalog'];
  assert.equal(matchWord('pupford', w, s), 'pup');
  assert.equal(matchWord('happypups', w, s), 'pup');
  assert.equal(matchWord('my-pup-shop', w, s), 'pup');
  assert.equal(matchWord('superpuppies', w, s), null);
  assert.equal(matchWord('education', w, s), null);
  assert.equal(matchWord('catalogsoft', w, s), null);
  assert.equal(matchWord('purecollagenco', w, s), 'collagen');
});

test('parseWords cleans input and rejects short words', () => {
  assert.deepEqual(parseWords(' Paw, pup ,paw,, '), ['paw', 'pup']);
  assert.throws(() => parseWords('paw, ox'), /at least 3 letters: "ox"/);
});

test('ready-made lists are Pets and Supplements', () => {
  assert.deepEqual(DEFAULT_LISTS.map((l) => l.name), ['Pets', 'Supplements']);
  assert.ok(DEFAULT_LISTS[0].words.includes('paw'));
  assert.ok(!DEFAULT_LISTS[1].skip.includes('vital'));
});

test('the fast matcher gives the same answers as matchWord', () => {
  const w = ['pup', 'cat', 'collagen', 'pet'];
  const s = ['catalog', 'petro'];
  const m = createMatcher(w, s);
  for (const name of ['pupford', 'happypups', 'my-pup-shop', 'superpuppies', 'education', 'catalogsoft', 'purecollagenco', 'petrol', 'carpets', 'x-cats-y', 'c.at']) {
    assert.equal(m(name), matchWord(name, w, s), name);
  }
});

test('DISCOVER_WORD_PRESETS parse cleanly with >=4 words each and disjoint skip words', async () => {
  const { DISCOVER_WORD_PRESETS } = await import('../src/shared/discover.ts');
  assert.deepEqual(
    DISCOVER_WORD_PRESETS.map((p) => p.id),
    ['sleep-magnesium', 'gut-probiotics', 'pet-mobility', 'hair-scalp'],
  );
  for (const p of DISCOVER_WORD_PRESETS) {
    assert.ok(p.name.trim(), p.id);
    const words = parseWords(p.words);
    const skip = parseWords(p.skip);
    assert.ok(words.length >= 4, `${p.id} should have >=4 words`);
    assert.ok(skip.length >= 1, `${p.id} should have >=1 skip word`);
    for (const sw of skip) {
      assert.equal(words.includes(sw), false, `${p.id} overlaps skip word "${sw}"`);
    }
  }
});

test('saving or hiding a site changes only its own row, so the list keeps its length', () => {
  const rows = ['a.com', 'b.com', 'c.com'].map((domain) => ({ domain, status: null })) as DiscoverRow[];
  const names = (r: DiscoverRow[]) => r.map((x) => `${x.domain}:${x.status}`);
  assert.deepEqual(names(withSiteStatus(rows, 'b.com', 'saved', 'all')), ['a.com:null', 'b.com:saved', 'c.com:null']);
  assert.deepEqual(names(withSiteStatus(rows, 'b.com', 'hidden', 'all')), ['a.com:null', 'c.com:null']);
  assert.deepEqual(names(withSiteStatus(rows, 'b.com', 'hidden', 'new')), ['a.com:null', 'c.com:null']);
  const saved = rows.map((r) => ({ ...r, status: 'saved' as const }));
  assert.deepEqual(names(withSiteStatus(saved, 'a.com', null, 'saved')), ['b.com:saved', 'c.com:saved']);
});

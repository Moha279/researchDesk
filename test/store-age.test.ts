import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createAgeReader, getStoreAge, IANA_RDAP_URL, parseRegistrationDate } from '../src/server/store-age.ts';
import { ageLabel, discoverAgeLabel } from '../src/shared/store-age.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

const BOOTSTRAP = JSON.stringify({
  services: [
    [['com', 'net'], ['https://rdap.example/com/v1/']],
    [['uk'], ['https://rdap.example/uk/']],
  ],
});

function fakeWeb(pages: Record<string, { status: number; body: string }>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    if (url === IANA_RDAP_URL) return { status: 200, contentType: 'application/json', body: BOOTSTRAP, finalUrl: url };
    for (const [prefix, page] of Object.entries(pages)) {
      if (url.startsWith(prefix)) return { ...page, contentType: 'application/json', finalUrl: url };
    }
    // The archive answers [] when it has no copy; registries answer 404 for unknown domains.
    if (url.startsWith('https://web.archive.org/cdx')) return { status: 200, contentType: 'application/json', body: '[]', finalUrl: url };
    return { status: 404, contentType: 'text/html', body: 'Not found', finalUrl: url };
  };
  return { fetcher, calls };
}

const NOW = new Date('2026-10-20T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

test('reads the registration date from RDAP', async () => {
  const db = openDatabase(':memory:');
  const { fetcher } = fakeWeb({
    'https://rdap.example/com/v1/domain/pupford.com': {
      status: 200,
      body: '{"events":[{"eventAction":"last changed","eventDate":"2025-01-01T00:00:00Z"},{"eventAction":"registration","eventDate":"2019-04-02T10:00:00Z"}]}',
    },
    'https://web.archive.org/cdx': { status: 200, body: '[["timestamp"],["20190601000000"]]' },
  });
  const reader = createAgeReader({ db, fetcher, now: () => NOW, pauseMs: 0 });
  assert.deepEqual(await reader.read('pupford.com'), { registeredAt: '2019-04-02', firstArchivedAt: '2019-06-01' });
  assert.deepEqual(getStoreAge(db, 'pupford.com'), { registeredAt: '2019-04-02', firstArchivedAt: '2019-06-01' });
});

test('falls back to the first archive copy when RDAP has no server or fails', async () => {
  const db = openDatabase(':memory:');
  const { fetcher } = fakeWeb({
    'https://rdap.example/com/v1/domain/busy.com': { status: 429, body: 'slow down' },
    'https://web.archive.org/cdx': { status: 200, body: '[["timestamp"],["20210601000000"]]' },
  });
  const reader = createAgeReader({ db, fetcher, now: () => NOW, pauseMs: 0 });
  assert.deepEqual(await reader.read('hund.de'), { registeredAt: null, firstArchivedAt: '2021-06-01' });
  assert.deepEqual(await reader.read('busy.com'), { registeredAt: null, firstArchivedAt: '2021-06-01' });
});

test('a thrown fetch or HTML answer never breaks the reader', async () => {
  const db = openDatabase(':memory:');
  const fetcher: Fetcher = async (url) => {
    if (url.includes('archive')) throw new Error('offline');
    return { status: 200, contentType: 'text/html', body: '<html>', finalUrl: url };
  };
  const reader = createAgeReader({ db, fetcher, now: () => NOW, pauseMs: 0 });
  assert.equal(await reader.read('pupford.com'), null);
});

test('known ages are not re-read; unknown ones wait 30 days', async () => {
  const db = openDatabase(':memory:');
  let now = NOW.getTime();
  const { fetcher, calls } = fakeWeb({
    'https://rdap.example/com/v1/domain/known.com': { status: 200, body: '{"events":[{"eventAction":"registration","eventDate":"2020-01-01T00:00:00Z"}]}' },
  });
  const reader = createAgeReader({ db, fetcher, now: () => new Date(now), pauseMs: 0 });
  await reader.read('known.com');
  await reader.read('unknown.com');
  const before = calls.length;
  now += 10 * DAY;
  await reader.read('known.com');
  await reader.read('unknown.com');
  assert.equal(calls.length, before);
  now += 21 * DAY;
  await reader.read('known.com');
  await reader.read('unknown.com');
  assert.ok(calls.length > before);
  assert.ok(!calls.slice(before).some((u) => new URL(u).pathname.endsWith('/known.com')));
});

test('queue reads each domain once, in the background', async () => {
  const db = openDatabase(':memory:');
  const { fetcher, calls } = fakeWeb({});
  const reader = createAgeReader({ db, fetcher, now: () => NOW, pauseMs: 0 });
  reader.queue(['a.com', 'b.com', 'a.com']);
  await reader.idle();
  assert.equal(calls.filter((u) => u.includes('/domain/a.com')).length, 1);
  assert.equal(calls.filter((u) => u.includes('/domain/b.com')).length, 1);
});

test('parseRegistrationDate', () => {
  assert.equal(parseRegistrationDate('{"events":[{"eventAction":"registration","eventDate":"2019-04-02T10:00:00Z"}]}'), '2019-04-02');
  assert.equal(parseRegistrationDate('not json'), null);
  assert.equal(parseRegistrationDate('{"events":[]}'), null);
});

test('ageLabel', () => {
  assert.deepEqual(ageLabel({ registeredAt: '2026-03-10', firstArchivedAt: null }, NOW), {
    text: 'New domain · since Mar 2026',
    tone: 'new',
    source: 'Domain registry (RDAP)',
  });
  assert.equal(ageLabel({ registeredAt: '2019-04-02', firstArchivedAt: '2019-06-01' }, NOW)!.text, 'Domain since 2019');
  assert.deepEqual(ageLabel({ registeredAt: null, firstArchivedAt: '2021-06-01' }, NOW), {
    text: 'Online since 2021 (first archive copy)',
    tone: 'neutral',
    source: 'Wayback Machine',
  });
  assert.equal(ageLabel({ registeredAt: null, firstArchivedAt: null }, NOW), null);
});

test('discoverAgeLabel keeps a badge only for new domains and keeps archive proof distinct', () => {
  assert.deepEqual(discoverAgeLabel({ registeredAt: '2026-03-10', firstArchivedAt: null }, NOW), {
    text: 'New domain · since Mar 2026',
    badge: true,
    title: 'Source: Domain registry (RDAP)',
  });
  assert.deepEqual(discoverAgeLabel({ registeredAt: '2007-04-02', firstArchivedAt: '2008-06-01' }, NOW), {
    text: 'since 2007',
    badge: false,
    title: 'Domain since 2007 · Source: Domain registry (RDAP)',
  });
  assert.deepEqual(discoverAgeLabel({ registeredAt: null, firstArchivedAt: '2007-06-01' }, NOW), {
    text: 'online since 2007',
    badge: false,
    title: 'Online since 2007 (first archive copy) · Source: Wayback Machine',
  });
  assert.equal(discoverAgeLabel({ registeredAt: null, firstArchivedAt: null }, NOW), null);
});

test('a shop page jumps the queue', async () => {
  const db = openDatabase(':memory:');
  const order: string[] = [];
  const fetcher: Fetcher = async (url) => {
    const m = url.match(/url=([^&]+)/);
    if (m) order.push(decodeURIComponent(m[1]));
    return { status: 404, contentType: 'text/plain', body: '', finalUrl: url };
  };
  const reader = createAgeReader({ db, fetcher, now: () => NOW, pauseMs: 5 });
  reader.queue(['a.com', 'b.com', 'c.com']);
  reader.queue(['shop.com'], { first: true });
  await reader.idle();
  assert.ok(order.indexOf('shop.com') < order.indexOf('c.com'), order.join(','));
});

test('a temporary failure is retried after hours, not 30 days, and fills in the missing date', async () => {
  const db = openDatabase(':memory:');
  let now = NOW.getTime();
  let down = true;
  const fetcher: Fetcher = async (url) => {
    if (url === IANA_RDAP_URL) return { status: 200, contentType: 'application/json', body: BOOTSTRAP, finalUrl: url };
    if (url.startsWith('https://web.archive.org/cdx')) return { status: 200, contentType: 'application/json', body: '[["timestamp"],["20210601000000"]]', finalUrl: url };
    if (down) return { status: 429, contentType: 'text/plain', body: 'slow down', finalUrl: url };
    return { status: 200, contentType: 'application/json', body: '{"events":[{"eventAction":"registration","eventDate":"2020-02-02T00:00:00Z"}]}', finalUrl: url };
  };
  const reader = createAgeReader({ db, fetcher, now: () => new Date(now), pauseMs: 0 });
  assert.deepEqual(await reader.read('busy.com'), { registeredAt: null, firstArchivedAt: '2021-06-01' });
  down = false;
  now += 2 * 60 * 60 * 1000;
  assert.deepEqual(await reader.read('busy.com'), { registeredAt: null, firstArchivedAt: '2021-06-01' }, 'not yet');
  now += 5 * 60 * 60 * 1000;
  assert.deepEqual(await reader.read('busy.com'), { registeredAt: '2020-02-02', firstArchivedAt: '2021-06-01' });
});

test('both sources offline: tried again the same day', async () => {
  const db = openDatabase(':memory:');
  let now = NOW.getTime();
  let calls = 0;
  const fetcher: Fetcher = async () => {
    calls++;
    throw new Error('offline');
  };
  const reader = createAgeReader({ db, fetcher, now: () => new Date(now), pauseMs: 0 });
  await reader.read('pupford.com');
  const first = calls;
  now += 7 * 60 * 60 * 1000;
  await reader.read('pupford.com');
  assert.ok(calls > first);
});

test('offline RDAP bootstrap schedules same-day retry instead of 30-day wait', async () => {
  const db = openDatabase(':memory:');
  let now = NOW.getTime();
  let rdapCalls = 0;
  const fetcher: Fetcher = async (url) => {
    if (url === IANA_RDAP_URL) {
      rdapCalls++;
      throw new Error('offline');
    }
    return { status: 200, contentType: 'application/json', body: '[["timestamp"],["20210601000000"]]', finalUrl: url };
  };
  const reader = createAgeReader({ db, fetcher, now: () => new Date(now), pauseMs: 0 });
  assert.deepEqual(await reader.read('pupford.com'), { registeredAt: null, firstArchivedAt: '2021-06-01' });
  const afterFirst = rdapCalls;
  now += 7 * 60 * 60 * 1000;
  await reader.read('pupford.com');
  assert.ok(rdapCalls > afterFirst, 'should retry RDAP after ~6h when bootstrap failed');
});

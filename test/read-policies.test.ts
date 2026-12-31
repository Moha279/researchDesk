import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPolicies } from '../src/server/policies/read-policies.ts';
import type { Fetcher } from '../src/server/shopspy/lookup.ts';

const ORIGIN = 'https://shop.example';

/** A fake store: path → HTML. Anything else is a 404. robots.txt is allowed unless given. */
function store(pages: Record<string, string>) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    const path = new URL(url).pathname;
    if (path !== '/robots.txt') calls.push(path);
    const body = pages[path];
    return { status: body === undefined ? 404 : 200, contentType: 'text/html', body: body ?? 'Not found', finalUrl: url };
  };
  return { fetcher, calls };
}

const page = (text: string) => `<html><body><main><p>${text}</p></main></body></html>`;

test('reads the two policy pages and the homepage', async () => {
  const { fetcher, calls } = store({
    '/policies/shipping-policy': page('Free shipping on orders over $50. Orders arrive in 3-5 business days.'),
    '/policies/refund-policy': page('You have 30 days to return your item. 60-day money-back guarantee.'),
    '/': page('Welcome to our shop.'),
  });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.deepEqual(calls, ['/policies/shipping-policy', '/policies/refund-policy', '/']);
  assert.equal(r.facts.returnDays[0].value, 30);
  assert.equal(r.facts.guaranteeDays[0].value, 60);
  assert.deepEqual(r.facts.freeShipping[0].value, { kind: 'over', amount: 50, currency: 'USD' });
  assert.equal(r.unreachable, false);
});

test('falls back to footer links when policy pages are missing', async () => {
  const { fetcher, calls } = store({
    '/': '<html><body><main>Hallo</main><footer><a href="/pages/versand">Versand & Lieferung</a><a href="/pages/about">Über uns</a></footer></body></html>',
    '/pages/versand': page('Versandkostenfrei ab 39 € innerhalb Deutschlands.'),
  });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.ok(calls.includes('/pages/versand'));
  assert.ok(!calls.includes('/pages/about'));
  assert.equal(r.facts.freeShipping[0].market, 'DE');
});

test('never more than 5 reads, robots respected', async () => {
  const links = Array.from({ length: 8 }, (_, i) => `<a href="/pages/shipping-${i}">Shipping ${i}</a>`).join('');
  const { fetcher, calls } = store({ '/': `<html><body><footer>${links}</footer></body></html>` });
  await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.ok(calls.length <= 5, calls.join(', '));

  const blocked = store({ '/robots.txt': 'User-agent: *\nDisallow: /policies/', '/': page('Hi there everyone.') });
  await readPolicies(ORIGIN, { fetcher: blocked.fetcher, pauseMs: 0, apps: [] });
  assert.ok(!blocked.calls.some((c) => c.startsWith('/policies/')));
});

test('nothing found ends with an empty read, not an error', async () => {
  const { fetcher } = store({ '/': page('Shop our best sellers today.') });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.equal(r.unreachable, false);
  assert.deepEqual(r.facts.freeShipping, []);
  assert.deepEqual(r.facts.returnDays, []);
  assert.ok(r.pages.some((p) => p.kind === 'home' && p.ok));
  assert.ok(r.pages.some((p) => p.kind === 'shipping' && !p.ok));
});

test('a homepage that fails makes the read unreachable', async () => {
  const { fetcher } = store({ '/policies/shipping-policy': page('Free shipping over $50.') });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.equal(r.unreachable, true);
});

test('pop-up app line', async () => {
  const { fetcher } = store({ '/': page('Shop our best sellers today.') });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: ['Klaviyo', 'Judge.me'] });
  assert.deepEqual(r.facts.welcome, { kind: 'app', apps: ['Klaviyo'] });
});

test('an empty policy page counts as missing, so the store links are tried', async () => {
  const { fetcher, calls } = store({
    '/policies/shipping-policy': '<html><body><div id="app"></div></body></html>',
    '/': '<html><body><main>Hello there</main><footer><a href="/shipping">Shipping</a></footer></body></html>',
    '/shipping': page('Free shipping on orders over $40.'),
  });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.ok(calls.includes('/shipping'));
  assert.ok(r.pages.some((p) => p.url.endsWith('/policies/shipping-policy') && !p.ok));
  assert.equal(r.facts.freeShipping[0].value.kind, 'over');
});

test('footer fallback skips policy URLs already tried before taking 2 links', async () => {
  const { fetcher, calls } = store({
    '/policies/shipping-policy': page('Free shipping on orders over $50.'),
    '/': '<html><body><main>Hello there</main><footer><a href="/policies/shipping-policy">Shipping</a><a href="/policies/refund-policy">Refund policy</a><a href="/pages/returns">Returns &amp; refunds</a></footer></body></html>',
    '/pages/returns': page('You have 30 days to return your item.'),
  });
  const r = await readPolicies(ORIGIN, { fetcher, pauseMs: 0, apps: [] });
  assert.ok(calls.includes('/pages/returns'));
  assert.equal(r.facts.returnDays[0].value, 30);
});

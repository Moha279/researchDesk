import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hrefFor, parseHash } from '../src/web/route.ts';

test('the Discover page has its own address', () => {
  assert.deepEqual(parseHash('#/discover'), { view: 'discover' });
  assert.equal(hrefFor({ view: 'discover' }), '#/discover');
  assert.deepEqual(parseHash('#/shop/pupford.com'), { view: 'shop', domain: 'pupford.com' });
});

test('the Customer words page has its own address', () => {
  assert.deepEqual(parseHash('#/words'), { view: 'words' });
  assert.equal(hrefFor({ view: 'words' }), '#/words');
});

test('the My shops page has its own address', () => {
  assert.deepEqual(parseHash('#/shops'), { view: 'shops' });
  assert.equal(hrefFor({ view: 'shops' }), '#/shops');
});

test('the Price map page has its own address', () => {
  assert.deepEqual(parseHash('#/prices'), { view: 'prices' });
  assert.equal(hrefFor({ view: 'prices' }), '#/prices');
});

test('Product tools and teardown routes', () => {
  assert.deepEqual(parseHash('#/tools'), { view: 'tools' });
  assert.deepEqual(parseHash('#/teardown/12'), { view: 'teardown', id: 12 });
  assert.deepEqual(parseHash('#/teardown/x'), { view: 'tools' });
  assert.equal(hrefFor({ view: 'tools' }), '#/tools');
  assert.equal(hrefFor({ view: 'teardown', id: 12 }), '#/teardown/12');
});

test('the Gaps page has its own address', () => {
  assert.deepEqual(parseHash('#/gaps'), { view: 'gaps' });
  assert.equal(hrefFor({ view: 'gaps' }), '#/gaps');
});

test("the What's inside page has its own address", () => {
  assert.deepEqual(parseHash('#/inside'), { view: 'inside' });
  assert.equal(hrefFor({ view: 'inside' }), '#/inside');
});

test('the How it works page has its own address', () => {
  assert.deepEqual(parseHash('#/guide'), { view: 'guide' });
  assert.equal(hrefFor({ view: 'guide' }), '#/guide');
});

test('the Brand Playbook page has its own address', () => {
  assert.deepEqual(parseHash('#/playbook'), { view: 'playbook' });
  assert.equal(hrefFor({ view: 'playbook' }), '#/playbook');
});

test('tools and playbook sub-tabs deep-link cleanly and ignore unknown tabs', () => {
  assert.deepEqual(parseHash('#/tools/margins'), { view: 'tools', tab: 'margins' });
  assert.deepEqual(parseHash('#/tools/validator'), { view: 'tools', tab: 'validator' });
  assert.deepEqual(parseHash('#/tools/pacer'), { view: 'tools', tab: 'pacer' });
  assert.deepEqual(parseHash('#/tools/ads-doctor'), { view: 'tools', tab: 'ads-doctor' });
  assert.deepEqual(parseHash('#/tools/bogus'), { view: 'tools' });
  assert.equal(hrefFor({ view: 'tools', tab: 'margins' }), '#/tools/margins');
  assert.equal(hrefFor({ view: 'tools', tab: 'validator' }), '#/tools/validator');

  assert.deepEqual(parseHash('#/playbook/sourcing'), { view: 'playbook', tab: 'sourcing' });
  assert.deepEqual(parseHash('#/playbook/launch'), { view: 'playbook', tab: 'launch' });
  assert.deepEqual(parseHash('#/playbook/tasks'), { view: 'playbook', tab: 'tasks' });
  assert.deepEqual(parseHash('#/playbook/unknown'), { view: 'playbook' });
  assert.equal(hrefFor({ view: 'playbook', tab: 'tasks' }), '#/playbook/tasks');
});

test('malformed percent-encoding and non-positive folder ids are handled safely', () => {
  assert.doesNotThrow(() => parseHash('#/shop/%E0%A4%A'));
  assert.deepEqual(parseHash('#/saved/0'), { view: 'saved', folderId: null });
  assert.deepEqual(parseHash('#/saved/-5'), { view: 'saved', folderId: null });
});

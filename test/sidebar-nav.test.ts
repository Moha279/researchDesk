import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMoreToolView, MORE_TOOL_VIEWS, shouldOpenMoreTools } from '../src/shared/sidebar-nav.ts';

test('isMoreToolView keeps Trends, Price map and What\'s inside apart from the daily items', () => {
  assert.deepEqual([...MORE_TOOL_VIEWS], ['trends', 'prices', 'inside']);
  for (const v of MORE_TOOL_VIEWS) assert.equal(isMoreToolView(v), true);
  for (const v of ['playbook', 'search', 'discover', 'shops', 'tools', 'words', 'gaps', 'watch', 'saved', 'guide']) {
    assert.equal(isMoreToolView(v), false);
  }
});

test('shouldOpenMoreTools remembers open state and auto-opens for views inside the group', () => {
  assert.equal(shouldOpenMoreTools(false, 'search'), false);
  assert.equal(shouldOpenMoreTools(true, 'search'), true);
  assert.equal(shouldOpenMoreTools(false, 'gaps'), false);
  assert.equal(shouldOpenMoreTools(false, 'trends'), true);
  assert.equal(shouldOpenMoreTools(false, 'inside'), true);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtmlBlocks, stripHtmlComments, stripHtmlTags } from '../src/server/strip-html.ts';

test('stripHtmlBlocks removes script, style, and svg blocks case-insensitively', () => {
  const html = 'A<SCRIPT type="text/javascript">alert(1)</SCRIPT >B<style>.x{}</style>C<svg><path d="1"/></svg>D';
  assert.equal(stripHtmlBlocks(html, ['script', 'style', 'svg']).replace(/\s+/g, ' ').trim(), 'A B C D');
});

test('stripHtmlBlocks respects quoted > and unquoted apostrophes in tag attributes', () => {
  const html = 'Hi <script data-x="<b>test</b>" data-y=it\'s>const a = 1;</script>Bye';
  assert.equal(stripHtmlBlocks(html, ['script']).replace(/\s+/g, ' ').trim(), 'Hi Bye');
});

test('stripHtmlBlocks ignores tag prefix collisions and handles unclosed blocks', () => {
  assert.equal(stripHtmlBlocks('<scripting>keep</scripting>', ['script']), '<scripting>keep</scripting>');
  assert.equal(stripHtmlBlocks('Before<script>unclosed', ['script']).trim(), 'Before');
  assert.equal(stripHtmlBlocks('A<svg viewBox="0 0 1 1"/>B', ['svg']).replace(/\s+/g, ' ').trim(), 'A B');
});

test('stripHtmlComments removes closed and unclosed comments', () => {
  assert.equal(stripHtmlComments('A<!-- secret -->B').replace(/\s+/g, ' '), 'A B');
  assert.equal(stripHtmlComments('A<!-- unclosed').trim(), 'A');
});

test('stripHtmlTags strips tags and keeps stray <', () => {
  assert.equal(stripHtmlTags('<b>Hi</b> 2 < 5').replace(/\s+/g, ' ').trim(), 'Hi 2 < 5');
});

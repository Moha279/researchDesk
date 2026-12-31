import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUP_HELP, HELP, HELP_PAGES, wordCount, type HelpText } from '../src/shared/help.ts';
import { placeCard } from '../src/web/help-place.ts';

const entries = Object.entries(HELP) as [string, HelpText][];
const all = (h: HelpText) => [h.title, h.what, ...h.read, h.tip ?? ''].join(' ');

test('every help text has a title, a what and 1–3 read points', () => {
  for (const [id, h] of entries) {
    assert.ok(h.title.trim(), `${id}: title`);
    assert.ok(h.what.trim(), `${id}: what`);
    assert.ok(h.read.length >= 1 && h.read.length <= 3, `${id}: read points`);
    for (const r of h.read) assert.ok(r.trim(), `${id}: empty read point`);
  }
});

test('help texts keep to the word limits', () => {
  for (const [id, h] of entries) {
    assert.ok(wordCount(h.what) <= 40, `${id}: what has ${wordCount(h.what)} words`);
    for (const r of h.read) assert.ok(wordCount(r) <= 30, `${id}: read point has ${wordCount(r)} words: ${r}`);
    if (h.tip) assert.ok(wordCount(h.tip) <= 30, `${id}: tip has ${wordCount(h.tip)} words`);
  }
});

test('every page in HELP is a known page', () => {
  for (const [id, h] of entries) assert.ok(HELP_PAGES.includes(h.page), `${id}: ${h.page}`);
  for (const id of Object.values(GROUP_HELP)) assert.ok(id in HELP, id);
});

test('content rules', () => {
  assert.match(all(HELP['reviews']), /Judge\.me/);
  assert.match(all(HELP['reviews']), /Trustpilot/);
  assert.match(all(HELP['claims']), /score nothing/);
  assert.match(all(HELP['pressure']), /fake/);
  assert.match(all(HELP['ask-claude']), /nothing is sent/i);
  assert.match(all(HELP['traffic-rank']), /lower/i);
});

const view = { width: 1200, height: 800 };
const card = { width: 320, height: 200 };

test('the card sits under the icon', () => {
  assert.deepEqual(placeCard({ left: 100, top: 50, right: 116, bottom: 66 }, view, card), { left: 100, top: 72 });
});

test('the card moves left near the right edge', () => {
  assert.equal(placeCard({ left: 1150, top: 50, right: 1166, bottom: 66 }, view, card).left, 872);
});

test('the card opens upwards near the bottom', () => {
  assert.equal(placeCard({ left: 100, top: 700, right: 116, bottom: 716 }, view, card).top, 494);
});

test('the card never leaves the left or top edge', () => {
  assert.equal(placeCard({ left: 100, top: 50, right: 116, bottom: 66 }, { width: 300, height: 800 }, card).left, 8);
  assert.equal(placeCard({ left: 10, top: 20, right: 26, bottom: 36 }, { width: 1200, height: 150 }, card).top, 8);
});

// ---------- every heading has help; every help text is used ----------

import { readdirSync, readFileSync } from 'node:fs';

const webDir = new URL('../src/web/', import.meta.url);
const sources = readdirSync(webDir)
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => ({ file: f, text: readFileSync(new URL(f, webDir), 'utf8') }));

// Dialog titles and names (not sections to explain) keep a plain heading.
const PLAIN_HEADINGS: [string, string][] = [
  ['CopyButton.tsx', '<h2 id="copy-dialog-title">'],
  ['ItemEditor.tsx', '<h2 id="editor-title">'],
  ['NichesDialog.tsx', '<h2 id="niches-title">'],
  ['WatchView.tsx', '<h2>{shop.name}</h2>'],
  ['GapsView.tsx', '<h2 className="you-title">'],
];

test('every page title and section heading has help', () => {
  const raw: string[] = [];
  for (const { file, text } of sources) {
    if (file === 'Help.tsx') continue;
    text.split(/\r?\n/).forEach((line, n) => {
      if (!/<h[12][\s>]/.test(line)) return;
      if (PLAIN_HEADINGS.some(([f, s]) => f === file && line.includes(s))) return;
      raw.push(`${file}:${n + 1}`);
    });
  }
  assert.deepEqual(raw, [], 'use <Heading level help> for these headings');
});

test('every help text is used', () => {
  const used = new Set<string>(Object.values(GROUP_HELP));
  const all = sources.map((s) => s.text).join('\n');
  for (const id of Object.keys(HELP)) if (all.includes(`'${id}'`) || all.includes(`"${id}"`)) used.add(id);
  assert.deepEqual(Object.keys(HELP).filter((id) => !used.has(id)), []);
});

import { GUIDE_STEPS } from '../src/shared/help.ts';
import { hrefFor, parseHash } from '../src/web/route.ts';

test('the guide has 7 steps and every link goes to a real page', () => {
  assert.equal(GUIDE_STEPS.length, 7);
  for (const step of GUIDE_STEPS) {
    assert.ok(step.links.length > 0, step.title);
    for (const l of step.links) assert.equal(hrefFor(parseHash(l.href)), l.href, l.href);
  }
});

// ---------- final review: texts must match how the numbers are made ----------

test('texts say how each number is really made', () => {
  assert.match(all(HELP['inside-table']), /subscription price/i, 'cost per serving falls back to the subscription price');
  assert.match(all(HELP['inside-table']), /2 or more read/i, '"only one" needs 2 read heroes');
  assert.match(all(HELP['niche']), /All niches/, '"All niches" mixes every store');
  assert.doesNotMatch(all(HELP['niche']), /left out of those pages/);
  assert.match(all(HELP['stat-tiles']), /share/i, 'On sale is a share, not a count');
  assert.match(all(HELP['word-lists']), /3-letter/i, '3-letter words match only at the start or end');
  assert.match(all(HELP['discover-show']), /rank N or better/i);
  assert.match(all(HELP['group-urgency']), /older teardowns/i, 'no urgency items on new teardowns');
});

test('a click inside a help card does not reach the parent (React events bubble through portals)', () => {
  const src = readFileSync(new URL('Help.tsx', webDir), 'utf8');
  const card = src.slice(src.indexOf('ref={card}'), src.indexOf('className="help-card"') + 200);
  assert.match(card, /onClick=\{stop\}/);
  assert.match(card, /onMouseDown=\{stop\}/);
});

test('BRAND_MASTERY_RULES and glossary search filters validate routes and multi-word queries', async () => {
  const { BRAND_MASTERY_RULES, filterBrandRules, filterHelpEntries } = await import('../src/shared/help.ts');
  assert.equal(BRAND_MASTERY_RULES.length, 7);
  const ids = new Set(BRAND_MASTERY_RULES.map((r) => r.id));
  assert.equal(ids.size, 7);
  for (const r of BRAND_MASTERY_RULES) {
    assert.ok(r.step.trim() && r.title.trim() && r.rule.trim() && r.actionLabel.trim(), r.id);
    assert.equal(hrefFor(parseHash(r.href)), r.href, `${r.id}: ${r.href}`);
  }

  assert.equal(filterBrandRules(BRAND_MASTERY_RULES, '   ').length, 7);
  const marginMatches = filterBrandRules(BRAND_MASTERY_RULES, 'MARGIN');
  assert.equal(marginMatches.length, 1);
  assert.equal(marginMatches[0]!.id, 'margin-65');
  assert.match(marginMatches[0]!.rule, /50% floor/);
  assert.deepEqual(
    filterBrandRules(BRAND_MASTERY_RULES, '40/60 capital').map((r) => r.id),
    ['capital-ads'],
  );
  assert.deepEqual(filterBrandRules(BRAND_MASTERY_RULES, 'zzzznotfound'), []);

  const allHelp = Object.values(HELP) as HelpText[];
  assert.equal(filterHelpEntries(allHelp, '', 'ALL').length, allHelp.length);

  const playbookOnly = filterHelpEntries(allHelp, '  ', 'Playbook');
  assert.ok(playbookOnly.length > 0 && playbookOnly.every((h) => h.page === 'Playbook'));

  const everywhereOnly = filterHelpEntries(allHelp, '', 'all');
  assert.ok(everywhereOnly.length > 0 && everywhereOnly.every((h) => h.page === 'all'));

  const reviewPlatformHits = filterHelpEntries(allHelp, 'review platform', 'ALL');
  assert.ok(reviewPlatformHits.length > 0);
  assert.ok(
    reviewPlatformHits.every((h) => {
      const hay = [h.title, h.what, ...h.read, h.tip ?? '', h.page === 'all' ? 'everywhere' : h.page]
        .join(' ')
        .toLowerCase();
      return hay.includes('review') && hay.includes('platform');
    }),
  );

  const everywhereBackup = filterHelpEntries(allHelp, 'everywhere backup', 'ALL');
  assert.ok(everywhereBackup.some((h) => h.title === 'Backup'));

  const intersected = filterHelpEntries(allHelp, '12-asset', 'Saved');
  assert.ok(intersected.every((h) => h.page === 'Saved'));
  assert.ok(intersected.length >= 1);
  assert.deepEqual(filterHelpEntries(allHelp, '40/60', 'Watch'), []);
});

test('help names buttons and actions that exist', () => {
  const texts = Object.entries(HELP).map(([id, h]) => [id, all(h as HelpText)] as const);
  for (const [id, text] of texts) assert.doesNotMatch(text, /tears? down|tears the/i, id);
  assert.match(all(HELP['strategy-dossier']), /Ask Claude: 5 Hooks \+ AIDA/);
  assert.doesNotMatch(all(HELP['gaps-page']), /chip/);
  assert.match(all(HELP['hero-validator']), /3 or more active ingredients/);
});

test('the advice from the old tips is still in the help', () => {
  assert.match(all(HELP['prices-page']), /no profit left/);
  assert.match(all(HELP['watch-page']), /14 days/);
});

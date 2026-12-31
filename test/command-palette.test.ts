import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMANDS,
  filterCommands,
  pickNextMove,
  type ShopCommandInput,
} from '../src/shared/command-palette.ts';
import { buildPlaybookStages } from '../src/shared/market-card.ts';
import { hrefFor, parseHash } from '../src/web/route.ts';

test('every COMMANDS entry has unique id, metadata, and valid round-trip hash route', () => {
  assert.ok(COMMANDS.length >= 18);
  const seen = new Set<string>();
  for (const c of COMMANDS) {
    assert.ok(c.id.trim(), 'id');
    assert.ok(!seen.has(c.id), `duplicate id: ${c.id}`);
    seen.add(c.id);
    assert.ok(c.title.trim(), `${c.id}: title`);
    assert.ok(c.subtitle.trim(), `${c.id}: subtitle`);
    assert.ok(c.keywords.trim(), `${c.id}: keywords`);
    assert.equal(hrefFor(parseHash(c.href)), c.href, `${c.id}: invalid route ${c.href}`);
  }
});

test('filterCommands handles empty query, limit cap, and shop results', () => {
  const shops: ShopCommandInput[] = [
    { domain: 'sleeplab.com', name: 'Sleep Lab', productCount: 4, tracked: true },
    { domain: 'calmchews.co', name: 'Calm Chews', productCount: 2, tracked: false },
  ];
  const empty = filterCommands('', shops);
  assert.equal(empty.length, 12);
  assert.ok(empty.some((c) => c.href === '#/shop/sleeplab.com'));

  const limited = filterCommands('', shops, 5);
  assert.equal(limited.length, 5);
});

test('filterCommands matches keywords, step numbers, multi-word queries, and shops', () => {
  const shops: ShopCommandInput[] = [
    { domain: 'sleeplab.com', name: 'Sleep Lab', productCount: 4, tracked: true },
  ];

  const meta = filterCommands('meta', shops);
  assert.equal(meta[0]?.id, 'tools-ads-doctor');
  assert.equal(meta[0]?.href, '#/tools/ads-doctor');

  const factory = filterCommands('factory', shops);
  assert.ok(factory.some((c) => c.id === 'playbook-sourcing' && c.href === '#/playbook/sourcing'));

  const cap = filterCommands('40/60', shops);
  assert.ok(cap.some((c) => c.id === 'playbook-sourcing' && c.href === '#/playbook/sourcing'));

  const step4 = filterCommands('step 4', shops);
  assert.ok(step4.some((c) => c.id === 'words' && c.href === '#/words'));

  const kling = filterCommands('kling', shops);
  assert.ok(kling.some((c) => c.id === 'tools-pacer' && c.href === '#/tools/pacer'));

  const sleep = filterCommands('sleep', shops);
  assert.ok(
    sleep.some((c) => c.href === '#/shop/sleeplab.com' && c.group === 'Shops' && c.badge === 'Tracked'),
  );

  const googleTitle = filterCommands('google title', shops);
  assert.ok(googleTitle.some((c) => c.id === 'tools-ads-doctor'));

  const tour = filterCommands('tour', shops);
  assert.ok(tour.some((c) => c.id === 'tour-start' && c.action === 'start-tour' && c.href === '#/search'));

  const brief = filterCommands('export', shops);
  assert.ok(brief.some((c) => c.id === 'launch-brief' && c.href === '#/playbook'));
  assert.ok(filterCommands('ready to launch', shops).some((c) => c.id === 'launch-brief'), 'the card is called "Ready to launch?" on screen');

  const mrr = filterCommands('mrr', shops);
  assert.ok(mrr.some((c) => c.id === 'tools-margins' && c.href === '#/tools/margins'));

  assert.deepEqual(filterCommands('zzz_no_match_999', shops), []);
});

test('filterCommands finds all 5 product tools by both new task names and old names', () => {
  const pairs: [string, string, string][] = [
    ['tools-teardown', 'Check a page', 'Page Teardown'],
    ['tools-validator', 'Check a product', 'Hero Product Validator'],
    ['tools-margins', 'Plan prices', 'Offer & MRR Lab'],
    ['tools-pacer', 'Time a script', 'Script Pacer'],
    ['tools-ads-doctor', 'Check ads', 'Meta & Google Ads Doctor'],
  ];
  for (const [id, newName, oldName] of pairs) {
    assert.equal(filterCommands(newName, [])[0]?.id, id, `new name: ${newName}`);
    assert.ok(filterCommands(oldName, []).some((c) => c.id === id), `old name: ${oldName}`);
  }
});

test('pickNextMove tracks 7-step progression from fresh workspace to all-done', () => {
  const fresh = pickNextMove(
    buildPlaybookStages({
      lockedMarket: null,
      shopsCount: 0,
      trackedCount: 0,
      hasMyStore: false,
      quotesCount: 0,
      adsCount: 0,
      checkedStages: [],
    }),
  );
  assert.equal(fresh.doneCount, 0);
  assert.equal(fresh.totalCount, 7);
  assert.equal(fresh.percent, 0);
  assert.equal(fresh.allDone, false);
  assert.equal(fresh.step, 1);
  assert.equal(fresh.primaryHref, '#/playbook');

  const step2 = pickNextMove(
    buildPlaybookStages({
      lockedMarket: 'US',
      shopsCount: 0,
      trackedCount: 0,
      hasMyStore: false,
      quotesCount: 0,
      adsCount: 0,
      checkedStages: [],
    }),
  );
  assert.equal(step2.doneCount, 1);
  assert.equal(step2.percent, 14);
  assert.equal(step2.allDone, false);
  assert.equal(step2.step, 2);
  assert.equal(step2.primaryHref, '#/discover');

  const done = pickNextMove(
    buildPlaybookStages({
      lockedMarket: 'US',
      shopsCount: 3,
      trackedCount: 3,
      hasMyStore: true,
      quotesCount: 15,
      adsCount: 10,
      checkedStages: [1, 2, 3, 4, 5, 6, 7],
    }),
  );
  assert.equal(done.doneCount, 7);
  assert.equal(done.totalCount, 7);
  assert.equal(done.percent, 100);
  assert.equal(done.allDone, true);
  assert.equal(done.primaryHref, '#/playbook/launch');
});

test('pickNextMove names the first step that is not done, even when later steps are done', () => {
  const base = { lockedMarket: null, shopsCount: 0, trackedCount: 0, hasMyStore: false, quotesCount: 0, adsCount: 0, checkedStages: [] as number[] };
  const stepFor = (patch: Partial<Parameters<typeof buildPlaybookStages>[0]>) => pickNextMove(buildPlaybookStages({ ...base, ...patch })).step;
  assert.equal(stepFor({ shopsCount: 3 }), 1); // step 2 done, step 1 still open
  assert.equal(stepFor({ lockedMarket: 'US', checkedStages: [2, 4] }), 3);
  assert.equal(stepFor({ checkedStages: [1, 2, 3, 4, 5, 6] }), 7);
});

test('parseHash supports tool route aliases #/tools/scripts and #/tools/ads', () => {
  assert.deepEqual(parseHash('#/tools/scripts'), { view: 'tools', tab: 'pacer' });
  assert.deepEqual(parseHash('#/tools/ads'), { view: 'tools', tab: 'ads-doctor' });
  assert.deepEqual(parseHash('#/tools/pacer'), { view: 'tools', tab: 'pacer' });
  assert.deepEqual(parseHash('#/tools/ads-doctor'), { view: 'tools', tab: 'ads-doctor' });
  assert.deepEqual(parseHash('#/tools/toString'), { view: 'tools' });
  assert.deepEqual(parseHash('#/tools/constructor'), { view: 'tools' });
});

test('COMMANDS use plain titles, keep legacy search aliases, and drop removed badge copy', () => {
  const byId = new Map(COMMANDS.map((c) => [c.id, c]));
  assert.equal(byId.get('gaps')?.title, 'Gaps');
  assert.equal(byId.get('playbook-sourcing')?.title, 'Sourcing & first order');
  assert.equal(byId.get('playbook-launch')?.title, 'Launch checks');
  assert.equal(byId.get('playbook-tasks')?.title, 'Weekly tasks');

  const pairs: [string, string, string][] = [
    ['gaps', 'Gaps', 'Market Gaps'],
    ['playbook-sourcing', 'Sourcing & first order', '40/60 Sourcing'],
    ['playbook-launch', 'Launch checks', 'Pre-Launch'],
    ['playbook-tasks', 'Weekly tasks', 'Eisenhower'],
  ];
  for (const [id, plainTitle, oldAlias] of pairs) {
    assert.ok(filterCommands(plainTitle, []).some((c) => c.id === id), `plain title: ${plainTitle}`);
    assert.ok(filterCommands(oldAlias, []).some((c) => c.id === id), `legacy alias: ${oldAlias}`);
  }

  for (const cmd of COMMANDS) {
    assert.doesNotMatch(`${cmd.title} ${cmd.subtitle}`, /!\s*coach badges/i, cmd.id);
  }
});

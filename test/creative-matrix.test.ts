import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db.ts';
import { createRepo, ValidationError } from '../src/server/repo.ts';
import {
  buildCreativeSlots,
  evaluateCreativeMatrix,
  formatCreativeMatrixMarkdown,
  inspectHookLine,
  isColdAwareness,
  LAUNCH_BATCH_BLUEPRINT,
  missingCreativeSlotsPrompt,
  slotPrefillTemplate,
} from '../src/shared/creative-matrix.ts';
import type { Item } from '../src/shared/types.ts';

function adItem(id: number, details: Item['details']): Item {
  return {
    id,
    type: 'ad',
    title: `Ad ${id}`,
    url: null,
    imageUrl: null,
    niche: 1,
    notes: '',
    rating: null,
    tags: [],
    folderIds: [],
    details,
    createdAt: '2026-12-11T00:00:00Z',
    updatedAt: '2026-12-11T00:00:00Z',
  };
}

test('repo round-trips awareness, angle, persona, hookText and rejects invalid awareness', () => {
  const repo = createRepo(openDatabase(':memory:'));
  const saved = repo.createItem({
    type: 'ad',
    title: '3 AM Wakeup Story',
    details: {
      platform: 'meta',
      format: 'video',
      awareness: 'problem',
      angle: '3am-insomnia',
      persona: 'Busy Dad',
      hookText: 'Why do so many stressed parents wake up at 3 AM?',
    },
  });
  assert.equal(saved.details.awareness, 'problem');
  assert.equal(saved.details.angle, '3am-insomnia');
  assert.equal(saved.details.persona, 'Busy Dad');
  assert.equal(saved.details.hookText, 'Why do so many stressed parents wake up at 3 AM?');

  assert.throws(
    () =>
      repo.createItem({
        type: 'ad',
        title: 'Bad Awareness',
        details: { awareness: 'super-aware' as never },
      }),
    ValidationError,
  );
});

test('inspectHookLine flags product naming in cold line-1 hooks', () => {
  const warn = inspectHookLine('Try Magnesium Gummies for deep rest tonight', 'magnesium');
  assert.equal(warn.leaksProduct, true);
  const clean = inspectHookLine('Still wide awake staring at the ceiling at 3 AM?', 'magnesium');
  assert.equal(clean.leaksProduct, false);
});

test('evaluateCreativeMatrix tracks 12-asset (6V + 6S) and 60/30/10 targets', () => {
  const items: Item[] = [
    ...Array.from({ length: 4 }, (_, i) => adItem(i + 1, { format: 'video', awareness: 'problem', hookText: 'Waking up tired again?' })),
    ...Array.from({ length: 3 }, (_, i) => adItem(i + 5, { format: 'image', awareness: 'problem', hookText: 'Tired mornings hurt focus' })),
    adItem(8, { format: 'video', awareness: 'solution', hookText: 'A gentler calming mineral path' }),
    adItem(9, { format: 'image', awareness: 'solution', hookText: 'Why melatonin failed you' }),
    adItem(10, { format: 'video', awareness: 'solution', hookText: 'Calm receptors before bed' }),
    adItem(11, { format: 'image', awareness: 'solution', hookText: 'Stop crashing by noon' }),
    adItem(12, { format: 'image', awareness: 'unaware', hookText: 'The silent habit stealing deep rest' }),
  ];

  const m = evaluateCreativeMatrix(items, 'magnesium');
  assert.equal(m.totalAds, 12);
  assert.equal(m.videos, 6);
  assert.equal(m.statics, 6);
  assert.equal(m.readyForLaunch, true);
  assert.equal(m.awarenessCounts.problem, 7);
  assert.equal(m.awarenessCounts.solution, 4);
  assert.equal(m.awarenessCounts.unaware, 1);
  assert.equal(m.problemPercent, 58);
});

test('buildCreativeSlots assigns empty, partial with hookLeak & carousel, ignoring non-ads and preventing duplicates', () => {
  const empty = buildCreativeSlots([]);
  assert.equal(empty.length, 12);
  assert.equal(empty.filter((s) => s.formatGroup === 'video').length, 6);
  assert.equal(empty.filter((s) => s.formatGroup === 'static').length, 6);
  assert.equal(empty.filter((s) => s.formatGroup === 'video' && s.awareness === 'problem').length, 4);
  assert.equal(empty.filter((s) => s.formatGroup === 'video' && s.awareness === 'solution').length, 2);
  assert.equal(empty.filter((s) => s.formatGroup === 'static' && s.awareness === 'problem').length, 3);
  assert.equal(empty.filter((s) => s.formatGroup === 'static' && s.awareness === 'solution').length, 2);
  assert.equal(empty.filter((s) => s.formatGroup === 'static' && s.awareness === 'unaware').length, 1);
  assert.ok(empty.every((s) => s.item === null && s.hookLeak === false));

  const quoteItem: Item = { ...adItem(99, { quoteText: 'sleep deep' }), type: 'quote' };
  const partial: Item[] = [
    adItem(1, { format: 'video', awareness: 'problem', hookText: 'Our gummies fix sleep fast' }),
    adItem(2, { format: 'carousel', awareness: 'solution', hookText: 'Why single magnesium falls short' }),
    quoteItem,
  ];
  const slots = buildCreativeSlots(partial, 'gummies');
  const v1 = slots.find((s) => s.id === 'v-prob-1')!;
  const sSol1 = slots.find((s) => s.id === 's-sol-1')!;
  assert.equal(v1.item?.id, 1);
  assert.equal(v1.hookLeak, true);
  assert.equal(sSol1.item?.id, 2);
  assert.equal(sSol1.hookLeak, false);
  const filled = slots.filter((s) => s.item !== null);
  assert.equal(filled.length, 2);
  assert.equal(new Set(filled.map((s) => s.item!.id)).size, 2);

  // Order independence: shuffled input produces identical slot assignments by ID.
  const reversedSlots = buildCreativeSlots([...partial].reverse(), 'gummies');
  assert.deepEqual(
    reversedSlots.map((s) => s.item?.id ?? null),
    slots.map((s) => s.item?.id ?? null),
  );
});

test('buildCreativeSlots fills all 12 slots uniquely with full 12-asset launch batch', () => {
  const fullBatch: Item[] = [
    ...Array.from({ length: 4 }, (_, i) => adItem(i + 1, { format: 'video', awareness: 'problem', hookText: 'Waking up exhausted again?' })),
    ...Array.from({ length: 2 }, (_, i) => adItem(i + 5, { format: 'video', awareness: 'solution', hookText: 'Calm receptors before bed' })),
    ...Array.from({ length: 3 }, (_, i) => adItem(i + 7, { format: 'image', awareness: 'problem', hookText: 'Tired mornings ruin focus' })),
    ...Array.from({ length: 2 }, (_, i) => adItem(i + 10, { format: 'carousel', awareness: 'solution', hookText: 'Why melatonin rebounds' })),
    adItem(12, { format: 'image', awareness: 'unaware', hookText: 'The hidden 3 AM cortisol spike' }),
  ];

  const slots = buildCreativeSlots(fullBatch, 'magnesium');
  assert.equal(slots.length, 12);
  assert.ok(slots.every((s) => s.item !== null && s.hookLeak === false));
  assert.equal(new Set(slots.map((s) => s.item!.id)).size, 12);
});

test('missingCreativeSlotsPrompt formats missing counts cleanly and switches to QA review at 12/12', () => {
  const partial: Item[] = [
    adItem(1, { format: 'video', awareness: 'problem', hookText: 'Staring at the ceiling?' }),
  ];
  partial[0]!.title = 'Ceiling Stare Hook';
  const partialSlots = buildCreativeSlots(partial);
  const partialPrompt = missingCreativeSlotsPrompt(partialSlots, 'Sleep Swipe');
  assert.match(partialPrompt, /3 Problem Aware Video/);
  assert.match(partialPrompt, /1 Unaware Static/);
  assert.match(partialPrompt, /Ceiling Stare Hook/);
  assert.match(partialPrompt, /Line 1/i);
  assert.ok(partialPrompt.length <= 6_000, `prompt length ${partialPrompt.length}`);

  const fullBatch: Item[] = [
    ...Array.from({ length: 4 }, (_, i) => adItem(i + 1, { format: 'video', awareness: 'problem', hookText: 'Waking up exhausted again?' })),
    ...Array.from({ length: 2 }, (_, i) => adItem(i + 5, { format: 'video', awareness: 'solution', hookText: 'Calm receptors before bed' })),
    ...Array.from({ length: 3 }, (_, i) => adItem(i + 7, { format: 'image', awareness: 'problem', hookText: 'Tired mornings ruin focus' })),
    ...Array.from({ length: 2 }, (_, i) => adItem(i + 10, { format: 'carousel', awareness: 'solution', hookText: 'Why melatonin rebounds' })),
    adItem(12, { format: 'image', awareness: 'unaware', hookText: 'The hidden 3 AM cortisol spike' }),
  ];
  const fullSlots = buildCreativeSlots(fullBatch);
  const qaPrompt = missingCreativeSlotsPrompt(fullSlots, 'Sleep Swipe');
  assert.match(qaPrompt, /12\/12/);
  assert.ok(qaPrompt.length <= 6_000, `qa prompt length ${qaPrompt.length}`);
});

test('slotPrefillTemplate generates clean non-leaking starters and formatCreativeMatrixMarkdown exports safe 12-row table', () => {
  for (const bp of LAUNCH_BATCH_BLUEPRINT) {
    const tpl = slotPrefillTemplate(bp);
    assert.ok(tpl.title.trim().length > 0, bp.id);
    assert.ok(tpl.angle.trim().length > 0, bp.id);
    assert.ok(tpl.hookText.trim().length > 0, bp.id);
    for (const kw of ['magnesium', 'chews', 'serum', 'gummies']) {
      assert.equal(inspectHookLine(tpl.hookText, kw).leaksProduct, false, `${bp.id} leaked ${kw}`);
    }
  }

  const leakAd = adItem(1, {
    format: 'video',
    awareness: 'problem',
    hookText: 'Try our magnesium gummies | Line 1\nSecond line',
  });
  leakAd.title = 'Pipe | Title\nBreak';
  const fallbackAd = adItem(2, {
    format: 'image',
    awareness: 'solution',
    hookText: '   ',
    adCopy: 'First adCopy line\nIgnore body paragraph',
  });
  fallbackAd.title = '   ';
  const overflowVideos = Array.from({ length: 7 }, (_, i) =>
    adItem(i + 10, { format: 'video', awareness: 'problem', hookText: 'Tired at 3 AM?' }),
  );
  const allAds = [leakAd, fallbackAd, ...overflowVideos];
  const slots = buildCreativeSlots(allAds, 'magnesium');
  const matrix = evaluateCreativeMatrix(allAds, 'magnesium');
  const md = formatCreativeMatrixMarkdown(slots, matrix, 'All | saved\nBatch');

  assert.match(md, /^# 12-Asset Creative Matrix \(All \| saved Batch\)/);
  assert.match(md, /Filled: 5\/12 \(4\/6 Videos · 1\/6 Statics/);
  assert.match(md, /1 Line-1 cold hook leak\(s\) flagged/);
  assert.match(md, /\| Problem Video #1 \| Video \| Problem Aware \| \[x\] \[Line-1 leak\] \| Pipe \\\| Title Break \| Try our magnesium gummies \\\| Line 1 \|/);
  assert.match(md, /\| Solution Static #1 \| Static \| Solution Aware \| \[x\] \| Ad #2 \| First adCopy line \|/);
  assert.match(md, /\| Unaware Static #1 \| Static \| Unaware \| \[ \] \| — \| — \|/);
});

test('isColdAwareness treats cold/unset awareness as requiring hook check and skips warm/retarget stages', () => {
  assert.equal(isColdAwareness('unaware'), true);
  assert.equal(isColdAwareness('problem'), true);
  assert.equal(isColdAwareness('solution'), true);
  assert.equal(isColdAwareness(undefined), true);
  assert.equal(isColdAwareness('product'), false);
  assert.equal(isColdAwareness('most'), false);
});

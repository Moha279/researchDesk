import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEARDOWN_ITEMS, teardownChanges, teardownReportText, whatToCopy, type ItemStatus, type Teardown, type TeardownItemId } from '../src/shared/teardown.ts';
import { teardownPrompt } from '../src/shared/claude-export.ts';

function teardown(found: Partial<Record<TeardownItemId, ItemStatus>>, over: Partial<Teardown> = {}): Teardown {
  const items = TEARDOWN_ITEMS.map((d) => {
    const status = found[d.id] ?? 'missing';
    return {
      ...d, status, earned: status === 'found' ? d.points : 0,
      quotes: status === 'found' ? [{ text: d.id === 'guarantee' ? '60-day money-back guarantee' : `${d.label} words`, match: d.id === 'guarantee' ? 'money-back' : 'words' }] : [],
      note: status === 'maybe' ? 'May be loaded later by a reviews app — check it in your browser.' : null,
    };
  });
  return {
    id: 2, readAt: '2026-10-22T10:00:00.000Z', url: 'https://shop.example/products/a', finalUrl: 'https://shop.example/products/a',
    pageKey: 'shop.example/products/a', domain: 'shop.example', handle: 'a', title: 'Joint Chews', isProductPage: true,
    items, risky: [], riskyPenalty: 0, score: items.reduce((n, i) => n + i.earned, 0), shop: null, previous: null, ...over,
  };
}

test('changes since the previous teardown', () => {
  const t = teardown({ headline: 'found', reviews: 'found' }, {
    previous: { id: 1, readAt: '2026-10-01T10:00:00.000Z', score: 10, found: ['headline', 'guarantee'] },
  });
  assert.deepEqual(teardownChanges(t), { since: '2026-10-01T10:00:00.000Z', added: ['Verified reviews'], dropped: ['Guarantee'], scoreChange: 12 });
});

test('no previous teardown, no changes', () => {
  assert.equal(teardownChanges(teardown({ headline: 'found' })), null);
});

test('what to copy skips headline and media', () => {
  assert.deepEqual(whatToCopy(teardown({ headline: 'found', guarantee: 'found', images: 'found', video: 'found' })), [
    "Guarantee: '60-day money-back guarantee'",
  ]);
});

test('report text', () => {
  const t = teardown(
    { guarantee: 'found', reviews: 'maybe' },
    {
      risky: [{ id: 'cure', level: 'red', why: 'Medical claim.', quote: { text: 'It cures arthritis', match: 'cures' } }],
      riskyPenalty: 7, score: 3,
      previous: { id: 1, readAt: '2026-10-01T10:00:00.000Z', score: 0, found: [] },
    },
  );
  const text = teardownReportText(t);
  for (const part of ['how complete the page is, not a sales prediction', '−7 for risky wording', '✓ Guarantee', '✗ Video', '? Verified reviews', 'Changed since', 'It cures arthritis', 'What to copy']) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(!teardownReportText(teardown({ guarantee: 'found' })).includes('Changed since'));
  assert.ok(teardownReportText(teardown({}, { isProductPage: false })).includes("doesn't look like a product page"));
});

test('report lists claims and pressure tactics, and old teardowns say so', () => {
  const t = teardown({ guarantee: 'found' }, {
    version: 2,
    claims: [{ text: '4.9 stars from 2,000 reviews', match: '4.9 stars' }],
    pressure: [{ text: 'Only 3 left in stock', match: 'Only 3 left' }],
  });
  const text = teardownReportText(t);
  for (const part of ['Claims (unverified)', '4.9 stars from 2,000 reviews', 'Pressure tactics — often fake', 'Only 3 left in stock']) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(!text.includes('Read before reviews were verified'));
  assert.ok(teardownReportText(teardown({ guarantee: 'found' })).includes('Read before reviews were verified'));
  const prompt = teardownPrompt(t);
  assert.ok(prompt.includes('honest alternatives') && prompt.includes('Only 3 left in stock') && prompt.includes('4.9 stars'), prompt);
});

test('Ask Claude prompt', () => {
  const t = teardown({ guarantee: 'found' });
  const prompt = teardownPrompt(t);
  assert.ok(prompt.includes('5 concrete changes'));
  assert.ok(prompt.includes(`${t.score} / 100`));
  const long = 'x'.repeat(160);
  const big = teardown({}, { items: t.items.map((i) => ({ ...i, quotes: [1, 2, 3].map(() => ({ text: long, match: 'x' })) })) });
  assert.ok(teardownPrompt(big).length <= 30_000);
});

test('no "changed since" across the old and new checklists', () => {
  const t = teardown({ headline: 'found' }, { version: 2, previous: { id: 1, readAt: '2026-10-01T10:00:00.000Z', score: 50, found: ['headline'] } });
  assert.equal(teardownChanges(t), null);
  const same = teardown({ headline: 'found' }, { version: 2, previous: { id: 1, readAt: '2026-10-01T10:00:00.000Z', score: 50, found: ['headline'], version: 2 } });
  assert.notEqual(teardownChanges(same), null);
});

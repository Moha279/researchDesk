import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTaskQuadrant,
  clearCompletedTasks,
  DEFAULT_LAUNCH_TASKS,
  groupTasksByQuadrant,
} from '../src/shared/task-square.ts';
import { restoreTaskSquareState } from '../src/shared/remembered-shapes.ts';

test('classifyTaskQuadrant maps important/urgent matrix accurately', () => {
  assert.equal(classifyTaskQuadrant(true, true), 'do-now');
  assert.equal(classifyTaskQuadrant(true, false), 'schedule');
  assert.equal(classifyTaskQuadrant(false, true), 'delegate');
  assert.equal(classifyTaskQuadrant(false, false), 'drop');
});

test('groupTasksByQuadrant counts open vs done per quadrant and clears completed tasks', () => {
  assert.ok(DEFAULT_LAUNCH_TASKS.length >= 6);
  const sample = [
    { id: '1', title: 'Test mobile Apple Pay checkout', important: true, urgent: true, done: false },
    { id: '2', title: 'Schedule Q2 supplier audit', important: true, urgent: false, done: true },
    { id: '3', title: 'Slice UGC captions', important: false, urgent: true, done: false },
    { id: '4', title: 'Tweak footer shades', important: false, urgent: false, done: false },
  ];
  const grouped = groupTasksByQuadrant(sample);
  assert.equal(grouped['do-now'].openCount, 1);
  assert.equal(grouped.schedule.openCount, 0);
  assert.equal(grouped.schedule.doneCount, 1);
  assert.equal(grouped.delegate.tasks.length, 1);
  assert.equal(grouped.drop.tasks.length, 1);

  const reset = clearCompletedTasks(sample);
  assert.equal(reset.length, 3);
  assert.ok(!reset.some((t) => t.id === '2'));
});

test('restoreTaskSquareState sanitizes malformed entries safely', () => {
  const restored = restoreTaskSquareState(
    [{ id: 't1', title: 'Check Stripe', important: true, urgent: true, done: false }, { bad: true }],
    DEFAULT_LAUNCH_TASKS,
  );
  assert.equal(restored.length, 1);
  assert.equal(restored[0].title, 'Check Stripe');
  assert.deepEqual(restoreTaskSquareState(null, DEFAULT_LAUNCH_TASKS), DEFAULT_LAUNCH_TASKS);
  assert.deepEqual(restoreTaskSquareState([], DEFAULT_LAUNCH_TASKS), []);
});

test('formatWeeklyTasksMarkdown groups Eisenhower quadrants with counts and checkboxes', async () => {
  const { formatWeeklyTasksMarkdown } = await import('../src/shared/task-square.ts');
  const md = formatWeeklyTasksMarkdown([
    { id: '1', title: 'Test mobile checkout', important: true, urgent: true, done: false },
    { id: '2', title: 'Review Watch report', important: true, urgent: false, done: true },
  ]);
  assert.match(md, /# Weekly Task Square/);
  assert.match(md, /Open: 1 \| Done: 1 \| Total: 2/);
  assert.match(md, /Do today/);
  assert.match(md, /- \[ \] Test mobile checkout/);
  assert.match(md, /- \[x\] Review Watch report/);
  assert.match(md, /- \(none\)/);

  const emptyMd = formatWeeklyTasksMarkdown([]);
  assert.match(emptyMd, /Open: 0 \| Done: 0 \| Total: 0/);

  const multilineMd = formatWeeklyTasksMarkdown([
    { id: 'w1', title: '  \n  ', important: true, urgent: true, done: false },
    { id: 'w2', title: 'Line one\nLine two', important: true, urgent: false, done: false },
  ]);
  assert.match(multilineMd, /- \[ \] \(untitled\)/);
  assert.match(multilineMd, /- \[ \] Line one Line two/);
});

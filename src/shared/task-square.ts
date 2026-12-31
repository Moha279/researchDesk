// Eisenhower / Covey Weekly Task Square (Important x Urgent).

export type TaskQuadrant = 'do-now' | 'schedule' | 'delegate' | 'drop';

export interface LaunchTask {
  id: string;
  title: string;
  important: boolean;
  urgent: boolean;
  done: boolean;
}

export const QUADRANT_META: Record<
  TaskQuadrant,
  { title: string; badge: string; actionNote: string; tone: 'good' | 'info' | 'warn' | 'bad' }
> = {
  'do-now': {
    title: 'Do today',
    badge: 'Important + Urgent',
    actionNote: 'Important and urgent. Finish these before you start ads or pay a supplier.',
    tone: 'bad',
  },
  schedule: {
    title: 'Plan a time',
    badge: 'Important · Not Urgent',
    actionNote: 'Important, not urgent. Reserve hours this week for research and planning.',
    tone: 'good',
  },
  delegate: {
    title: 'Give to someone else',
    badge: 'Urgent · Not Important',
    actionNote: 'Urgent, not important. Give small page changes or video cuts to a freelancer or a tool.',
    tone: 'warn',
  },
  drop: {
    title: 'Leave out',
    badge: 'Not Important · Not Urgent',
    actionNote: 'Not important, not urgent. Logo changes and small tweaks can wait until after the launch.',
    tone: 'info',
  },
};

export const DEFAULT_LAUNCH_TASKS: LaunchTask[] = [
  { id: 't1', title: 'Choose one country before picking products', important: true, urgent: true, done: false },
  { id: 't2', title: 'Place a $1 test order on your phone and cancel a subscription', important: true, urgent: true, done: false },
  { id: 't3', title: 'Study 5 US competitors and save 20 customer quotes', important: true, urgent: false, done: false },
  { id: 't4', title: 'Friday, 30 minutes: read Watch and move open tasks', important: true, urgent: false, done: false },
  { id: 't5', title: 'Ask a freelancer to cut clips and add captions for your 12 ads', important: false, urgent: true, done: false },
  { id: 't6', title: 'Leave the logo and fonts alone until 10 orders', important: false, urgent: false, done: false },
];

export function classifyTaskQuadrant(important: boolean, urgent: boolean): TaskQuadrant {
  if (important && urgent) return 'do-now';
  if (important && !urgent) return 'schedule';
  if (!important && urgent) return 'delegate';
  return 'drop';
}

export interface QuadrantGroup {
  quadrant: TaskQuadrant;
  tasks: LaunchTask[];
  openCount: number;
  doneCount: number;
}

export function groupTasksByQuadrant(tasks: LaunchTask[]): Record<TaskQuadrant, QuadrantGroup> {
  const buckets: Record<TaskQuadrant, LaunchTask[]> = {
    'do-now': [],
    schedule: [],
    delegate: [],
    drop: [],
  };
  for (const t of tasks) {
    buckets[classifyTaskQuadrant(t.important, t.urgent)].push(t);
  }
  const make = (q: TaskQuadrant): QuadrantGroup => {
    const list = buckets[q];
    const doneCount = list.filter((x) => x.done).length;
    return { quadrant: q, tasks: list, openCount: list.length - doneCount, doneCount };
  };
  return {
    'do-now': make('do-now'),
    schedule: make('schedule'),
    delegate: make('delegate'),
    drop: make('drop'),
  };
}

export function clearCompletedTasks(tasks: LaunchTask[]): LaunchTask[] {
  return tasks.filter((t) => !t.done);
}

/** Export an Eisenhower Weekly Task Square Markdown checklist. */
export function formatWeeklyTasksMarkdown(tasks: LaunchTask[]): string {
  const grouped = groupTasksByQuadrant(tasks);
  const doneTotal = tasks.filter((t) => t.done).length;
  const openTotal = tasks.length - doneTotal;
  const lines = [
    '# Weekly Task Square (Eisenhower Priority)',
    `Open: ${openTotal} | Done: ${doneTotal} | Total: ${tasks.length}`,
  ];
  for (const q of ['do-now', 'schedule', 'delegate', 'drop'] as const) {
    const meta = QUADRANT_META[q];
    const group = grouped[q];
    lines.push('', `## ${meta.title} (${meta.badge})`);
    if (group.tasks.length === 0) {
      lines.push('- (none)');
    } else {
      for (const t of group.tasks) {
        lines.push(`- [${t.done ? 'x' : ' '}] ${t.title.replace(/\s+/g, ' ').trim() || '(untitled)'}`);
      }
    }
  }
  return lines.join('\n');
}

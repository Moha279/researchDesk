import { useMemo } from 'react';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import { localizeTaskTitle, QUADRANT_META_AR } from '../shared/playbook-ar.ts';
import {
  clearCompletedTasks,
  formatWeeklyTasksMarkdown,
  groupTasksByQuadrant,
  QUADRANT_META,
  type LaunchTask,
  type TaskQuadrant,
} from '../shared/task-square.ts';

export interface NewTaskDraft {
  title: string;
  important: boolean;
  urgent: boolean;
}

export interface PlaybookTasksTabProps {
  tasks: LaunchTask[];
  setTasks: (next: LaunchTask[]) => void;
  newTask: NewTaskDraft;
  setNewTask: (next: NewTaskDraft) => void;
}

/** Playbook tasks tab: Eisenhower weekly task square with quick add, flags, and markdown copy. */
export function PlaybookTasksTab({ tasks, setTasks, newTask, setNewTask }: PlaybookTasksTabProps) {
  const { lang, bi } = useI18n();
  const taskGroups = useMemo(() => groupTasksByQuadrant(tasks), [tasks]);

  const addTask = () => {
    const title = newTask.title.trim().slice(0, 160);
    if (!title || tasks.length >= 40) return;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `t-${crypto.randomUUID().slice(0, 8)}`
        : `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTasks([...tasks, { id, title, important: newTask.important, urgent: newTask.urgent, done: false }]);
    setNewTask({ ...newTask, title: '' });
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="task-square">{bi('Weekly tasks', 'مهام الأسبوع')}</Heading>
        <div className="toolbar-row">
          <CopyButton
            label={bi('Copy week plan', 'نسخ خطة الأسبوع')}
            doneLabel={bi('Copied', 'تم النسخ')}
            className="btn small"
            text={() => formatWeeklyTasksMarkdown(tasks)}
          />
          <button
            type="button"
            className="btn ghost small"
            disabled={!tasks.some((t) => t.done)}
            onClick={() => setTasks(clearCompletedTasks(tasks))}
          >
            {lang === 'ar'
              ? `حذف المكتملة (${tasks.filter((t) => t.done).length})`
              : `Clear done (${tasks.filter((t) => t.done).length})`}
          </button>
        </div>
      </div>

      <div className="toolbar-row task-add-bar">
        <input
          className="search"
          type="text"
          maxLength={160}
          value={newTask.title}
          placeholder={bi(
            'Add a task, for example: test the checkout on my phone',
            'أضف مهمة، مثل: اختبار الدفع على الجوال',
          )}
          onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && addTask()}
        />
        <label className="check small">
          <input type="checkbox" checked={newTask.important} onChange={(e) => setNewTask({ ...newTask, important: e.target.checked })} />
          {bi('Important', 'مهم')}
        </label>
        <label className="check small">
          <input type="checkbox" checked={newTask.urgent} onChange={(e) => setNewTask({ ...newTask, urgent: e.target.checked })} />
          {bi('Urgent', 'عاجل')}
        </label>
        <button
          type="button"
          className="btn primary"
          onClick={addTask}
          disabled={!newTask.title.trim() || tasks.length >= 40}
          title={
            tasks.length >= 40
              ? bi(
                  'Maximum 40 tasks reached — clear completed tasks first',
                  'وصلت للحد الأقصى (40 مهمة) — احذف المهام المكتملة أولًا',
                )
              : undefined
          }
        >
          {bi('Add task', 'إضافة مهمة')}
        </button>
      </div>

      <div className="dossier-grid">
        {(['do-now', 'schedule', 'delegate', 'drop'] as TaskQuadrant[]).map((q) => {
          const meta = QUADRANT_META[q];
          const metaAr = lang === 'ar' ? QUADRANT_META_AR[q] : null;
          const group = taskGroups[q];
          return (
            <div key={q} className="market-q-card">
              <div className="market-q-head">
                <strong>{metaAr?.title ?? meta.title}</strong>
                <span className={`guard-pill ${meta.tone}`}>
                  {lang === 'ar' ? `${group.openCount} مفتوحة` : `${group.openCount} open`}
                </span>
              </div>
              <p className="muted small">{metaAr?.actionNote ?? meta.actionNote}</p>
              {group.tasks.length === 0 ? (
                <p className="muted small">{bi('Nothing here.', 'لا توجد مهام هنا.')}</p>
              ) : (
                group.tasks.map((t) => {
                  const displayTitle = localizeTaskTitle(t, lang);
                  return (
                    <div key={t.id} className="task-row">
                      <label className={`check small${t.done ? ' task-label-done' : ''}`}>
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={(e) =>
                            setTasks(tasks.map((row) => (row.id === t.id ? { ...row, done: e.target.checked } : row)))
                          }
                        />
                        {displayTitle}
                      </label>
                      <button
                        type="button"
                        className={`chip-toggle ${t.important ? 'on' : ''}`}
                        aria-pressed={t.important}
                        aria-label={bi(`Toggle important for: ${t.title}`, `تبديل أهمية المهمة: ${displayTitle}`)}
                        title={bi('Toggle Important', 'تبديل مهم')}
                        onClick={() =>
                          setTasks(tasks.map((row) => (row.id === t.id ? { ...row, important: !row.important } : row)))
                        }
                      >
                        {bi('Important', 'مهم')}
                      </button>
                      <button
                        type="button"
                        className={`chip-toggle ${t.urgent ? 'on' : ''}`}
                        aria-pressed={t.urgent}
                        aria-label={bi(`Toggle urgent for: ${t.title}`, `تبديل استعجال المهمة: ${displayTitle}`)}
                        title={bi('Toggle Urgent', 'تبديل عاجل')}
                        onClick={() =>
                          setTasks(tasks.map((row) => (row.id === t.id ? { ...row, urgent: !row.urgent } : row)))
                        }
                      >
                        {bi('Urgent', 'عاجل')}
                      </button>
                      <button
                        type="button"
                        className="btn ghost small task-remove-btn"
                        aria-label={bi(`Remove task: ${t.title}`, `حذف المهمة: ${displayTitle}`)}
                        onClick={() => setTasks(tasks.filter((row) => row.id !== t.id))}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

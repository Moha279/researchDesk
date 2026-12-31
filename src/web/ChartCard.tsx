import { Heading } from './Help.tsx';
import type { HelpId } from '../shared/help.ts';
import type { ReactNode } from 'react';
import type { Insight } from '../shared/insights.ts';

/** A chart with one line that reads it, and a short data source note. */
export function ChartCard({
  title,
  help,
  source,
  insight,
  children,
}: {
  title: string;
  help: HelpId;
  source: string;
  insight: Insight | null;
  children: ReactNode;
}) {
  return (
    <section className="panel chart-card">
      <Heading level={2} help={help}>{title}</Heading>
      {children}
      {insight && <p className="chart-reading">{insight.reading}</p>}
      <p className="muted small source">{source}</p>
    </section>
  );
}

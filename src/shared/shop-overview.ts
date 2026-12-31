// The short answer on top of a shop page, the order of its change list, and "Scan this store".
import { launchInsight, rankInsight } from './insights.ts';
import type { ChangeKind, ProductChange, RankPoint, ShopReport } from './shop.ts';

type TakeawayInput = Pick<
  ShopReport,
  'scorecard' | 'ranks' | 'productsAvailable' | 'launchesByMonth' | 'offers' | 'policies' | 'funnels' | 'mine'
>;

const list = (parts: string[]) => parts.join(' and ');

/** "Traffic falling · down 49,866 places in 30 days": the same figure the traffic chart shows. */
export function rankChangeText(ranks: RankPoint[]): string | null {
  const insight = rankInsight(ranks);
  if (!insight) return null;
  const { label, value } = insight.stats[1];
  const change = value === '0' ? 'no change' : `${value.replace('▲', 'up').replace('▼', 'down')} places`;
  return `${insight.headline} · ${change} in ${label.replace('-day change', ' days')}`;
}

/**
 * One or two sentences from the score and the two charts below it. A missing signal is never mentioned.
 * Launches follow the launch chart (faster or slower than before), not the score's plain count of new items,
 * so the sentence and the chart never disagree.
 */
export function shopTakeaway(r: TakeawayInput): string {
  const score = (id: string) => r.scorecard.signals.find((s) => s.id === id)?.score ?? null;
  const traffic = rankInsight(r.ranks)?.tone;
  const reviews = score('reviews');
  const launches = r.productsAvailable ? launchInsight(r.launchesByMonth) : null;

  const good: string[] = [];
  const bad: string[] = [];
  if (traffic === 'good') good.push('traffic is growing');
  if (traffic === 'bad') bad.push('traffic is falling');
  if (reviews !== null && reviews > 0) good.push('reviews are growing');
  // The score is rounded, so 0 can still hide a few reviews on a big store.
  if (reviews === 0) bad.push('few or no new reviews came in');
  if (launches?.headline === 'No launches') bad.push('no new products came out in the last 12 months');
  else if (launches?.tone === 'good') good.push('new products come out faster than before');
  // Many new items still help the score, so they count as a good sign even when the pace drops.
  else if (launches?.tone === 'bad') {
    if ((score('newItems') ?? 0) >= 75) good.push('new products still come out, slower than before');
    else bad.push('new products come out slower than before');
  }

  const total = r.scorecard.score;
  const start =
    total === null
      ? 'There is not enough data yet to say how this store is doing'
      : total >= 70
        ? 'The signs are good'
        : total >= 40
          ? 'The signs are mixed'
          : 'The signs are weak';
  const reasons = total !== null && total >= 70 ? [list(good), list(bad)] : [list(bad), list(good)];
  const why = reasons.filter(Boolean).join(', but ');
  const unread = [!r.offers && r.productsAvailable && 'offers', !r.policies && 'shipping rules', !r.funnels && 'landing pages'].filter(Boolean);
  const next = r.mine
    ? ''
    : unread.length
      ? ` Next: press Scan this store to add their ${unread.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
      : ' Next: look at their offers and profit.';
  return `${start}${why ? `: ${why}` : ''}.${next}`;
}

const CHANGE_ORDER: ChangeKind[] = ['new', 'price', 'offer_change', 'policy_change', 'funnel_change', 'app_added', 'app_removed', 'removed'];

/** New products and price changes first, removed products last; the same order inside each kind. */
export const sortChanges = (changes: ProductChange[]): ProductChange[] =>
  [...changes].sort((a, b) => CHANGE_ORDER.indexOf(a.kind) - CHANGE_ORDER.indexOf(b.kind));

/** Runs the reads one after another. A failed read is reported at the end and never stops the next one. */
export async function readAll(
  steps: { name: string; run: () => Promise<unknown> }[],
  onStart: (name: string, index: number) => void,
  isCurrent: () => boolean,
): Promise<{ name: string; message: string }[]> {
  const failures: { name: string; message: string }[] = [];
  for (const [i, step] of steps.entries()) {
    if (!isCurrent()) break;
    onStart(step.name, i);
    try {
      await step.run();
    } catch (e) {
      failures.push({ name: step.name, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return failures;
}

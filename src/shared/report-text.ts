// The Watch report as plain text, for notes, messages or pasting into Claude.
import { nicheName } from './niche-registry.ts';
import { signedReviews } from './reviews.ts';
import type { ProductChange } from './shop.ts';
import type { WatchReport, WatchShop } from './watch.ts';

export function money(amount: number | null | undefined, currency: string | null): string {
  if (amount === null || amount === undefined) return '—';
  if (!currency) return amount.toFixed(2);
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** One plain line per change, e.g. "Price: Joint Chews $30.00 → $25.00". */
export function changeLine(c: ProductChange, currency: string | null): string {
  switch (c.kind) {
    case 'new':
      return `New: ${c.title} (${money(c.newPrice, currency)})`;
    case 'removed':
      return `Removed: ${c.title}`;
    case 'price':
      return `Price: ${c.title} ${money(c.oldPrice, currency)} → ${money(c.newPrice, currency)}`;
    case 'app_added':
      return `App added: ${c.title}`;
    case 'app_removed':
      return `App removed: ${c.title}`;
    case 'offer_change':
      return `Offer changed: ${c.title}${c.detail ? ` (${c.detail})` : ''}`;
    case 'policy_change':
      return `Policy changed: ${c.detail ?? c.title}`;
    case 'funnel_change':
      return `Funnel page: ${c.detail ?? c.title}`;
  }
}

export function summaryLine(r: WatchReport): string {
  const s = r.summary;
  if (s.shopsChanged === 0) return 'No changes at your tracked shops.';
  const parts = [
    s.newProducts && `${s.newProducts} new product${s.newProducts === 1 ? '' : 's'}`,
    s.priceDrops && `${s.priceDrops} price drop${s.priceDrops === 1 ? '' : 's'}`,
    s.priceRises && `${s.priceRises} price rise${s.priceRises === 1 ? '' : 's'}`,
    s.removed && `${s.removed} removed`,
    s.appChanges && `${s.appChanges} app change${s.appChanges === 1 ? '' : 's'}`,
    s.offerChanges && `${s.offerChanges} offer change${s.offerChanges === 1 ? '' : 's'}`,
    s.policyChanges && `${s.policyChanges} policy change${s.policyChanges === 1 ? '' : 's'}`,
    s.funnelChanges && `${s.funnelChanges} new funnel page${s.funnelChanges === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return `${s.shopsChanged} shop${s.shopsChanged === 1 ? '' : 's'} changed: ${parts.join(', ')}.`;
}

function shopBlock(s: WatchShop): string[] {
  const lines = [`## ${s.name} (${s.domain})${nicheName(s.niche) ? ` — ${nicheName(s.niche)}` : ''}`];
  if (s.lastError) lines.push(`- Last check failed: ${s.lastError}`);
  if (s.rank) {
    const dir = s.rank.change > 0 ? `climbed ${s.rank.change.toLocaleString('en')}` : s.rank.change < 0 ? `dropped ${(-s.rank.change).toLocaleString('en')}` : 'no change';
    lines.push(`- Traffic rank #${s.rank.latest.toLocaleString('en')} (${dir})`);
  }
  if (s.reviews) lines.push(`- Reviews: ${s.reviews.total.toLocaleString('en')} (${signedReviews(s.reviews.growth)})`);
  if (s.changes.length === 0) lines.push('- Nothing changed');
  for (const c of s.changes) lines.push(`- ${changeLine(c, s.currency)}`);
  return lines;
}

export function watchReportText(r: WatchReport): string {
  const date = r.generatedAt.slice(0, 10);
  const title = `# Competitor report — last ${r.days} days (to ${date})${nicheName(r.niche) ? ` — ${nicheName(r.niche)}` : ''}`;
  return [title, '', summaryLine(r), '', ...r.shops.flatMap((s) => [...shopBlock(s), ''])].join('\n').trim() + '\n';
}

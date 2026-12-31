// Storing offers and spotting changes in exact store data between reads.
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../db.ts';
import { exactOfferKey, offerHeadline } from './parse-offers.ts';
import { money } from '../../shared/report-text.ts';
import type { ShopsRepo } from '../shopspy/shops-repo.ts';
import type { OfferReadResult } from './read-offers.ts';
import type { OfferSummary, ProductChange, ProductOffer } from '../../shared/shop.ts';

type Row = Record<string, unknown>;

export function saveOffers(shops: ShopsRepo, domain: string, result: OfferReadResult, now: Date): void {
  const db = shops.db;
  const stamp = now.toISOString();
  const currency = (db.prepare('SELECT currency FROM shops WHERE domain = $domain').get({ domain }) as Row | undefined)
    ?.currency as string | null;
  const previous = new Map<string, ProductOffer>();
  for (const row of db.prepare('SELECT data FROM product_offers WHERE domain = $domain').all({ domain }) as Row[]) {
    const offer = JSON.parse(String(row.data)) as ProductOffer;
    previous.set(offer.productId, offer);
  }

  transaction(db, () => {
    const changes: ProductChange[] = [];
    // A failed read keeps the last good offers.
    if (result.offers.length > 0) {
      db.prepare('DELETE FROM product_offers WHERE domain = $domain').run({ domain });
      const insert = db.prepare(
        'INSERT INTO product_offers (domain, product_id, read_at, data) VALUES ($domain, $id, $stamp, $data)',
      );
      for (const offer of result.offers) {
        insert.run({ domain, id: offer.productId, stamp, data: JSON.stringify(offer) });
        const before = previous.get(offer.productId);
        if (before && exactOfferKey(before) !== exactOfferKey(offer)) {
          changes.push({
            kind: 'offer_change',
            productId: offer.productId,
            title: offer.title,
            url: offer.url,
            detail: describeChange(before, offer, currency),
          });
        }
      }
    }
    shops.recordChanges(domain, changes, stamp);
    // A failed read keeps the date of the last good read: the offers shown are that old, and the
    // weekly re-read tries again on the next check instead of waiting a week.
    const failedOverGoodData = result.offers.length === 0 && previous.size > 0;
    db.prepare(
      `INSERT INTO offer_reads (domain, read_at, unavailable_reason) VALUES ($domain, $stamp, $reason)
       ON CONFLICT(domain) DO UPDATE SET
         read_at = CASE WHEN $keepDate THEN read_at ELSE excluded.read_at END,
         unavailable_reason = excluded.unavailable_reason`,
    ).run({ domain, stamp, reason: result.unavailableReason, keepDate: failedOverGoodData ? 1 : 0 });
  });
}

export function getOfferSummary(db: DatabaseSync, domain: string): OfferSummary | null {
  const read = db.prepare('SELECT * FROM offer_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  if (!read) return null;
  const products = (db
    .prepare('SELECT data FROM product_offers WHERE domain = $domain ORDER BY rowid')
    .all({ domain }) as Row[]).map((r) => JSON.parse(String(r.data)) as ProductOffer);
  return {
    readAt: String(read.read_at),
    headline: offerHeadline(products),
    products,
    unavailableReason: (read.unavailable_reason as string | null) ?? null,
  };
}

export function offersReadAt(db: DatabaseSync, domain: string): Date | null {
  const read = db.prepare('SELECT read_at FROM offer_reads WHERE domain = $domain').get({ domain }) as Row | undefined;
  return read ? new Date(String(read.read_at)) : null;
}

/** "Buy 2 Get 1 Free $60.00 → $55.00; Subscribe & save Every 4 Weeks 25% → 20%". */
function describeChange(before: ProductOffer, after: ProductOffer, currency: string | null): string {
  const parts: string[] = [];
  const oldTiers = new Map(before.tiers.map((t) => [t.label, t]));
  const newTiers = new Map(after.tiers.map((t) => [t.label, t]));
  for (const [label, t] of newTiers) {
    const old = oldTiers.get(label);
    if (!old) parts.push(`new bundle ${label} ${money(t.price, currency)}`);
    else if (old.price !== t.price) parts.push(`${label} ${money(old.price, currency)} → ${money(t.price, currency)}`);
  }
  for (const label of oldTiers.keys()) if (!newTiers.has(label)) parts.push(`bundle removed: ${label}`);
  const oldSubs = new Map(before.subscriptions.map((s) => [s.label, s.percent]));
  const newSubs = new Map(after.subscriptions.map((s) => [s.label, s.percent]));
  for (const [label, pct] of newSubs) {
    const old = oldSubs.get(label);
    if (old === undefined) parts.push(`new subscription ${label} ${pct}% off`);
    else if (old !== pct) parts.push(`subscribe & save ${label} ${old}% → ${pct}%`);
  }
  for (const label of oldSubs.keys()) if (!newSubs.has(label)) parts.push(`subscription removed: ${label}`);
  return parts.join('; ');
}

import type { ProductChange } from './shop.ts';
import type { Niche } from './types.ts';

export interface WatchShop {
  domain: string;
  name: string;
  niche: Niche | null;
  currency: string | null;
  checkedAt: string;
  lastError: string | null;
  changes: (ProductChange & { detectedAt: string })[];
  rank: { latest: number; change: number } | null; // change > 0 = climbed (more visitors)
  reviews: { total: number; growth: number } | null; // filled once review tracking exists
}

export interface WatchReport {
  days: 7 | 30;
  niche: Niche | null;
  generatedAt: string;
  summary: {
    shopsChanged: number;
    newProducts: number;
    removed: number;
    priceDrops: number;
    priceRises: number;
    appChanges: number;
    offerChanges: number;
    policyChanges: number;
    funnelChanges: number;
  };
  shops: WatchShop[];
}

import type { ShopReport } from './shop.ts';

export interface CompareResult {
  shops: ShopReport[];
  missing: string[];
  mixedCurrencies: boolean;
  eurRates: Record<string, number> | null;
}

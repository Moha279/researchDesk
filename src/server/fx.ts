// Free daily exchange rates from the European Central Bank, for the "≈ $" line on Compare.
import { httpFetcher, type Fetcher } from './shopspy/lookup.ts';

export const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const CACHE_MS = 12 * 60 * 60 * 1000;
/** After a failed read, wait this long before asking ECB again. */
const RETRY_AFTER_FAILURE_MS = 30 * 60 * 1000;

/** Rates per 1 EUR, e.g. { EUR: 1, USD: 1.08, GBP: 0.86 }. Null if the body isn't the ECB file. */
export function parseEcbRates(xml: string): Record<string, number> | null {
  const rates: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  return Object.keys(rates).length > 1 ? rates : null;
}

export { toUsd } from '../shared/currency.ts';

export function createRateCache(fetcher: Fetcher = httpFetcher) {
  let cached: { at: number; rates: Record<string, number> } | null = null;
  let failedAt: number | null = null;
  return {
    async get(now: Date = new Date()): Promise<Record<string, number> | null> {
      if (cached && now.getTime() - cached.at < CACHE_MS) return cached.rates;
      if (failedAt !== null && now.getTime() - failedAt < RETRY_AFTER_FAILURE_MS) return cached?.rates ?? null;
      let rates: Record<string, number> | null = null;
      try {
        const res = await fetcher(ECB_URL);
        rates = res.status === 200 ? parseEcbRates(res.body) : null;
      } catch {
        // Treated like a bad response below.
      }
      if (rates) {
        cached = { at: now.getTime(), rates };
        failedAt = null;
      } else {
        failedAt = now.getTime();
      }
      return rates ?? cached?.rates ?? null;
    },
  };
}

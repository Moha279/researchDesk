/** Converts with ECB rates (per 1 EUR). Null when either currency is unknown. */
export function toUsd(amount: number, currency: string, eurRates: Record<string, number>): number | null {
  const from = eurRates[currency];
  const usd = eurRates.USD;
  if (!from || !usd) return null;
  return Math.round((amount / from) * usd * 100) / 100;
}

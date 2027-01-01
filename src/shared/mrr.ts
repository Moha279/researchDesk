// 24-Month MRR compounding model & Front-End CR vs Back-End Retention LTV simulator
// (pure logic, no network).

export interface MrrInput {
  month1NewRevenue: number;
  aov: number;
  monthlyGrowthPercent: number;
  subAdoptionPercent: number;
  monthlyChurnPercent: number;
  renewalMarginPercent: number;
  adSpendPercent: number;
  adOffFromMonth: number | null;
}

export const DEFAULT_MRR_INPUT: MrrInput = {
  month1NewRevenue: 25_000,
  aov: 50,
  monthlyGrowthPercent: 20,
  subAdoptionPercent: 70,
  monthlyChurnPercent: 10,
  renewalMarginPercent: 80,
  adSpendPercent: 35,
  adOffFromMonth: 13,
};

export interface MrrScenarioPreset {
  id: string;
  label: string;
  input: MrrInput;
}

export const MRR_SCENARIO_PRESETS: readonly MrrScenarioPreset[] = [
  {
    id: 'lean-launch',
    label: 'Small start ($5k)',
    input: {
      month1NewRevenue: 5_000,
      aov: 42,
      monthlyGrowthPercent: 15,
      subAdoptionPercent: 50,
      monthlyChurnPercent: 12,
      renewalMarginPercent: 75,
      adSpendPercent: 35,
      adOffFromMonth: 13,
    },
  },
  {
    id: 'benchmark',
    label: 'Target ($25k)',
    input: { ...DEFAULT_MRR_INPUT },
  },
  {
    id: 'high-churn',
    label: 'Many leave (25%)',
    input: {
      month1NewRevenue: 15_000,
      aov: 45,
      monthlyGrowthPercent: 15,
      subAdoptionPercent: 40,
      monthlyChurnPercent: 25,
      renewalMarginPercent: 70,
      adSpendPercent: 35,
      adOffFromMonth: 13,
    },
  },
  {
    id: 'scale-on',
    label: 'Ads stay on in year 2',
    input: {
      month1NewRevenue: 25_000,
      aov: 55,
      monthlyGrowthPercent: 15,
      subAdoptionPercent: 70,
      monthlyChurnPercent: 8,
      renewalMarginPercent: 80,
      adSpendPercent: 35,
      adOffFromMonth: null,
    },
  },
];

export function sameMrrInput(a: MrrInput, b: MrrInput): boolean {
  return (
    a.month1NewRevenue === b.month1NewRevenue &&
    a.aov === b.aov &&
    a.monthlyGrowthPercent === b.monthlyGrowthPercent &&
    a.subAdoptionPercent === b.subAdoptionPercent &&
    a.monthlyChurnPercent === b.monthlyChurnPercent &&
    a.renewalMarginPercent === b.renewalMarginPercent &&
    a.adSpendPercent === b.adSpendPercent &&
    a.adOffFromMonth === b.adOffFromMonth
  );
}

export interface MrrMonthRow {
  month: number;
  newSales: number;
  recurringRevenue: number;
  totalRevenue: number;
  activeSubscribers: number;
  adSpend: number;
  renewalProfit: number;
}

export interface MrrSimulation {
  months: MrrMonthRow[];
  year1RenewalProfit: number;
  year2RenewalProfit: number;
  total24MoRenewalProfit: number;
  threeMonthLtv: number;
  endActiveSubscribers: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Projects 24 months of new sales + compounding subscription rebills net of monthly churn. */
export function simulateMrr24Months(input: MrrInput): MrrSimulation {
  const safe = (n: number, min: number, max = Infinity) =>
    Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
  const m1Rev = safe(input.month1NewRevenue, 0);
  const aov = safe(input.aov, 1);
  const growth = safe(input.monthlyGrowthPercent, 0) / 100;
  const adoption = safe(input.subAdoptionPercent / 100, 0, 1);
  const churn = safe(input.monthlyChurnPercent / 100, 0, 1);
  const renewalMargin = safe(input.renewalMarginPercent / 100, 0, 1);
  const adRatio = safe(input.adSpendPercent / 100, 0, 1);

  const months: MrrMonthRow[] = [];
  let activeSubs = 0;
  let currentNew = m1Rev;

  for (let m = 1; m <= 24; m++) {
    const adsOff = input.adOffFromMonth !== null && m >= input.adOffFromMonth;
    const newSales = adsOff ? 0 : m === 1 ? m1Rev : Math.round(currentNew * (1 + growth));
    if (!adsOff) currentNew = newSales;

    const retainedSubs = m === 1 ? 0 : Math.round(activeSubs * (m === 2 ? 1 : 1 - churn));
    const recurringRevenue = Math.round(retainedSubs * aov);
    const totalRevenue = newSales + recurringRevenue;
    const adSpend = adsOff ? 0 : Math.round(newSales * adRatio);
    const renewalProfit = Math.round(recurringRevenue * renewalMargin);

    const newSubs = Math.round((newSales / aov) * adoption);
    activeSubs = retainedSubs + newSubs;

    months.push({
      month: m,
      newSales,
      recurringRevenue,
      totalRevenue,
      activeSubscribers: activeSubs,
      adSpend,
      renewalProfit,
    });
  }

  const year1RenewalProfit = months.slice(0, 12).reduce((s, r) => s + r.renewalProfit, 0);
  const year2RenewalProfit = months.slice(12).reduce((s, r) => s + r.renewalProfit, 0);

  // Expected 3-month LTV across blended buyers: Order 1 + M2 & M3 retained renewals.
  const retention2 = 1 - churn;
  const retention3 = (1 - churn) * (1 - churn);
  const threeMonthLtv = r2(aov * (1 + adoption * (retention2 + retention3)));

  return {
    months,
    year1RenewalProfit,
    year2RenewalProfit,
    total24MoRenewalProfit: year1RenewalProfit + year2RenewalProfit,
    threeMonthLtv,
    endActiveSubscribers: months[23]?.activeSubscribers ?? 0,
  };
}

export interface RetentionOfferComparison {
  discountBuyers: number;
  discountTotalRevenue: number;
  balancedBuyers: number;
  balancedTotalRevenue: number;
  revenueMultiplier: number;
  reading: string;
}

/** Compares aggressive front-end discount vs balanced retention subscription over the same visitor volume. */
export function compareRetentionOffers(input: {
  visitors: number;
  monthlyPrice: number;
  discountCrPercent: number;
  discountRetentionMonths: number;
  balancedCrPercent: number;
  balancedRetentionMonths: number;
}): RetentionOfferComparison {
  const visitors = Math.max(1, input.visitors);
  const price = Math.max(1, input.monthlyPrice);
  const discountBuyers = Math.round(visitors * (Math.max(0, input.discountCrPercent) / 100));
  const balancedBuyers = Math.round(visitors * (Math.max(0, input.balancedCrPercent) / 100));
  const discountTotalRevenue = r2(discountBuyers * Math.max(1, input.discountRetentionMonths) * price);
  const balancedTotalRevenue = r2(balancedBuyers * Math.max(1, input.balancedRetentionMonths) * price);
  const revenueMultiplier = discountTotalRevenue > 0 ? r2(balancedTotalRevenue / discountTotalRevenue) : 0;

  return {
    discountBuyers,
    discountTotalRevenue,
    balancedBuyers,
    balancedTotalRevenue,
    revenueMultiplier,
    reading:
      balancedTotalRevenue >= discountTotalRevenue
        ? `Balanced retention makes $${balancedTotalRevenue.toLocaleString('en')} vs $${discountTotalRevenue.toLocaleString('en')} (${revenueMultiplier.toFixed(1)}x) from the exact same ${visitors.toLocaleString('en')} visitors.`
        : `At these inputs, front-end discount volume ($${discountTotalRevenue.toLocaleString('en')}) leads balanced retention ($${balancedTotalRevenue.toLocaleString('en')}).`,
  };
}

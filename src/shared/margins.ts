// Offer unit economics: profit, margin %, break-even CPA and break-even ROAS (pure logic).
import { money } from './report-text.ts';
import type { MrrSimulation } from './mrr.ts';
import type { PolicySummary } from './policies.ts';
import type { ProductOffer, ShopProduct } from './shop.ts';

export interface CustomOfferInput {
  productName: string;
  singlePrice: number;
  subDiscountPercent: number;
  twoPackDiscountPercent: number;
  threePackDiscountPercent: number;
  freeShippingOver: number;
}

export interface OfferPreset {
  id: string;
  label: string;
  offer: CustomOfferInput;
  costs: {
    unitCost: string;
    shippingCost: string;
    extraUnitShipping: string;
    shippingCharged: string;
    feePercent: string;
    feeFixed: string;
    daysPerUnit: string;
  };
}

export const OFFER_PRESETS: readonly OfferPreset[] = [
  {
    id: 'lean-capsule',
    label: 'Sleep capsules ($39)',
    offer: {
      productName: 'Sleep capsules',
      singlePrice: 39,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 12,
      threePackDiscountPercent: 20,
      freeShippingOver: 50,
    },
    costs: {
      unitCost: '8',
      shippingCost: '5',
      extraUnitShipping: '1.50',
      shippingCharged: '4.99',
      feePercent: '2.9',
      feeFixed: '0.30',
      daysPerUnit: '30',
    },
  },
  {
    id: 'premium-gummy',
    label: 'Calm gummies ($49)',
    offer: {
      productName: 'Calm gummies',
      singlePrice: 49,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 12,
      threePackDiscountPercent: 20,
      freeShippingOver: 60,
    },
    costs: {
      unitCost: '9.50',
      shippingCost: '5',
      extraUnitShipping: '1.50',
      shippingCharged: '4.99',
      feePercent: '2.9',
      feeFixed: '0.30',
      daysPerUnit: '30',
    },
  },
  {
    id: 'pet-chews',
    label: 'Pet calming chews ($36)',
    offer: {
      productName: 'Pet calming chews',
      singlePrice: 36,
      subDiscountPercent: 20,
      twoPackDiscountPercent: 12,
      threePackDiscountPercent: 20,
      freeShippingOver: 50,
    },
    costs: {
      unitCost: '7',
      shippingCost: '4.50',
      extraUnitShipping: '1.50',
      shippingCharged: '3.99',
      feePercent: '2.9',
      feeFixed: '0.30',
      daysPerUnit: '30',
    },
  },
];

export interface MarginOption {
  label: string;
  quantity: number;
  price: number;
  kind: 'one-time' | 'subscription' | 'bundle';
}

export interface MarginCostInput {
  unitCost: number;
  shippingCost: number;
  /** Non-linear China/3PL parcel step-up per additional bottle/unit beyond the 1st. */
  extraUnitShipping?: number;
  shippingCharged: number;
  feePercent: number;
  feeFixed: number;
  freeShippingOver: number | null;
}

export interface MarginRow extends MarginOption {
  shippingPaid: number;
  revenue: number;
  cogs: number;
  paymentFee: number;
  totalCost: number;
  profit: number;
  marginPercent: number;
  breakEvenCpa: number;
  breakEvenRoas: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Extracts the store's free-shipping threshold in its currency (0 = free on all orders). */
export function freeShippingThresholdOf(policies: PolicySummary | null, storeCurrency: string | null): number | null {
  if (!policies) return null;
  for (const v of policies.facts.freeShipping) {
    if (v.value.kind === 'all') return 0;
    if (v.value.kind === 'over' && (v.value.currency === storeCurrency || !v.value.currency || !storeCurrency)) {
      return v.value.amount;
    }
  }
  return null;
}

/** Builds buy options (1 unit, best subscribe & save, bundles) from a product and its Offers read. */
export function buildMarginOptions(product: Pick<ShopProduct, 'price'> | null, offer: ProductOffer | null): MarginOption[] {
  const tiers = offer?.tiers ?? [];
  const singleTier = tiers.find((t) => t.quantity === 1);
  const singlePrice = singleTier?.price ?? product?.price ?? null;
  const options: MarginOption[] = [];

  if (singlePrice !== null && singlePrice > 0) {
    options.push({
      label: singleTier?.label ?? '1 unit',
      quantity: 1,
      price: singlePrice,
      kind: 'one-time',
    });

    const maxSub = offer?.subscriptions.length ? Math.max(...offer.subscriptions.map((s) => s.percent)) : 0;
    if (maxSub > 0 && maxSub < 100) {
      options.push({
        label: `Subscribe & save (-${maxSub}%)`,
        quantity: 1,
        price: round2(singlePrice * (1 - maxSub / 100)),
        kind: 'subscription',
      });
    }
  }

  const bundles = tiers
    .filter((t) => t.quantity !== null && t.quantity >= 2)
    .sort((a, b) => (a.quantity ?? 0) - (b.quantity ?? 0));
  for (const b of bundles) {
    options.push({
      label: b.label,
      quantity: b.quantity!,
      price: b.price,
      kind: 'bundle',
    });
  }

  return options;
}

/** Calculates per-order unit economics and break-even ad limits for each option. */
export function calculateMargins(options: MarginOption[], costs: MarginCostInput): MarginRow[] {
  const safe = (n: number | undefined, fallback = 0) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : fallback);
  const unitCost = safe(costs.unitCost);
  const shippingCost = safe(costs.shippingCost);
  const extraUnitShipping = safe(costs.extraUnitShipping);
  const shippingCharged = safe(costs.shippingCharged);
  const feePercent = safe(costs.feePercent);
  const feeFixed = safe(costs.feeFixed);
  const freeShippingOver =
    costs.freeShippingOver !== null && Number.isFinite(costs.freeShippingOver) ? costs.freeShippingOver : null;

  return options.map((o) => {
    const shippingPaid = freeShippingOver !== null && o.price >= freeShippingOver ? 0 : shippingCharged;
    const revenue = round2(o.price + shippingPaid);
    const cogs = round2(unitCost * o.quantity);
    const parcelShipping = round2(shippingCost + Math.max(0, o.quantity - 1) * extraUnitShipping);
    const paymentFee = round2(revenue * (feePercent / 100) + feeFixed);
    const totalCost = round2(cogs + parcelShipping + paymentFee);
    const profit = round2(revenue - totalCost);
    const marginPercent = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;
    const breakEvenCpa = profit;
    const breakEvenRoas = profit > 0 ? round2(o.price / profit) : null;

    return {
      ...o,
      shippingPaid,
      revenue,
      cogs,
      paymentFee,
      totalCost,
      profit,
      marginPercent,
      breakEvenCpa,
      breakEvenRoas,
    };
  });
}

/** One-line plain-English reading comparing break-even CPA across options. */
export function marginInsight(rows: MarginRow[], currency: string | null): string | null {
  if (!rows.length) return null;
  if (rows.every((r) => r.profit <= 0)) {
    return 'Every option loses money before ad spend at these costs. Raise the price, or lower the product and shipping costs.';
  }
  const best = rows.reduce((a, b) => (b.breakEvenCpa > a.breakEvenCpa ? b : a));
  const single = rows.find((r) => r.kind === 'one-time') ?? rows[0];
  const returnText =
    best.breakEvenRoas !== null ? `${money(best.breakEvenRoas, currency)} in sales per ${money(1, currency)} on ads` : '—';
  if (best.label !== single.label && best.breakEvenCpa > single.breakEvenCpa) {
    const diff = round2(best.breakEvenCpa - single.breakEvenCpa);
    return `${best.label} leaves ${money(best.breakEvenCpa, currency)} per sale for ads and profit (${returnText}). That is ${money(diff, currency)} more than ${single.label}.`;
  }
  return `${best.label} leaves ${money(best.breakEvenCpa, currency)} per sale for ads and profit (${returnText}).`;
}

export interface OfferRecommendation {
  /** Index of the recommended option in `rows`, or null when no option keeps money at `targetCpa`. */
  bestIndex: number | null;
  /** Visual tone for the banner: 'good' when profitable, 'warn' if profitable below 50% margin, 'bad' when all lose money. */
  tone: 'good' | 'warn' | 'bad';
  /** Opening answer phrase. */
  lead: string;
  /** Plain-English explanation following `lead`. */
  body: string;
  /** Combined plain-English recommendation (`${lead} ${body}`). */
  text: string;
}

const COUNT_WORDS: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

function shortOfferName(label: string): string {
  return label.replace(/\s*\(-\d+%\)$/, '').trim() || label;
}

/**
 * Plain-English recommendation picking the option with the highest net profit after ads (`targetCpa`).
 * An option over the 50% discount limit is never recommended, only named.
 * Uses existing `simulateAdCpa` and `evaluateMarginGuardrails` formulas and limits unchanged.
 */
export function recommendOffer(
  rows: MarginRow[],
  targetCpa: number,
  singleUnitPrice: number | null,
  currency: string | null = 'USD',
  daysPerUnit = 30,
): OfferRecommendation | null {
  if (!rows.length) return null;
  const cpa = Number.isFinite(targetCpa) ? Math.max(0, targetCpa) : 0;
  const fmt = (n: number) => (currency === 'USD' ? `$${Math.abs(n).toFixed(2)}` : money(Math.abs(n), currency));

  if (rows.every((r) => r.profit <= 0)) {
    const lead = 'Every option loses money at these costs.';
    const body = 'Raise the price, or lower your product or shipping costs.';
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  let bestIndex = 0;
  let bestSim = simulateAdCpa(rows[0]!, cpa);
  for (let i = 1; i < rows.length; i++) {
    const sim = simulateAdCpa(rows[i]!, cpa);
    if (sim.netProfit > bestSim.netProfit) {
      bestIndex = i;
      bestSim = sim;
    }
  }

  const bestRow = rows[bestIndex]!;
  const name = shortOfferName(bestRow.label);

  if (bestSim.netProfit < 0) {
    const lead = `Every option loses money at ${fmt(cpa)} in ads per sale.`;
    const body = 'Lower your ad cost, raise the price, or lower your product or shipping costs.';
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  if (bestSim.netProfit === 0) {
    const lead = `No option keeps money at ${fmt(cpa)} in ads per sale.`;
    const body = `${name} only breaks even — lower your ad cost, raise the price, or lower your costs.`;
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  const guard = evaluateMarginGuardrails(bestRow, singleUnitPrice, daysPerUnit);
  if (guard.discountOverCap) {
    const overCap = `but its ${guard.discountPercent}% discount is over the 50% limit.`;
    const allowed = rows.filter((r) => !evaluateMarginGuardrails(r, singleUnitPrice, daysPerUnit).discountOverCap);
    const next = recommendOffer(allowed, cpa, singleUnitPrice, currency, daysPerUnit);
    const the = /^\d+-pack$/i.test(name) ? `The ${name}` : name;
    if (next === null || next.bestIndex === null) {
      const lead = 'No option to recommend.';
      const body = `${the} keeps money, ${overCap} Raise its price.`;
      return { bestIndex: null, tone: 'warn', lead, body, text: `${lead} ${body}` };
    }
    const body = `${next.body} ${the} keeps more, ${overCap}`;
    return { ...next, bestIndex: rows.indexOf(allowed[next.bestIndex]!), body, text: `${next.lead} ${body}` };
  }

  const lead = /^\d+-pack$/i.test(name) ? `Sell the ${name}:` : `Sell ${name}:`;
  const countClause = rows.length > 1 ? `, the most of these ${COUNT_WORDS[rows.length] ?? rows.length}` : '';
  const kept = `you keep ${fmt(bestSim.netProfit)} per sale after ads${countClause}.`;

  if (guard.marginBand === 'warn') {
    const body = `${kept} Its share is ${bestRow.marginPercent}%, under the 65% target.`;
    return { bestIndex, tone: 'good', lead, body, text: `${lead} ${body}` };
  }

  if (guard.marginBand === 'fail') {
    const body = `${kept} Its share is ${bestRow.marginPercent}%, under the 50% minimum — raise the price, trim the discount, or lower costs before running ads.`;
    return { bestIndex, tone: 'warn', lead, body, text: `${lead} ${body}` };
  }

  return { bestIndex, tone: 'good', lead, body: kept, text: `${lead} ${kept}` };
}

export interface AdCpaSimulation {
  netProfit: number;
  roasAtTarget: number | null;
  cogsShare: number;
  feeShipShare: number;
  profitShare: number;
  profitable: boolean;
}

/** Simulates net profit after a target ad CPA and computes 0..100 stacked bar shares of revenue. */
export function simulateAdCpa(row: MarginRow, targetCpa: number): AdCpaSimulation {
  const cpa = Math.max(0, targetCpa);
  const netProfit = round2(row.breakEvenCpa - cpa);
  const roasAtTarget = cpa > 0 ? round2(row.price / cpa) : null;
  const rev = Math.max(0.01, row.revenue);
  const cogsShare = Math.min(100, Math.max(0, Math.round((row.cogs / rev) * 100)));
  const feeShipCost = Math.max(0, row.totalCost - row.cogs);
  const feeShipShare = Math.min(100 - cogsShare, Math.max(0, Math.round((feeShipCost / rev) * 100)));
  const profitShare = Math.max(0, 100 - cogsShare - feeShipShare);
  return {
    netProfit,
    roasAtTarget,
    cogsShare,
    feeShipShare,
    profitShare,
    profitable: netProfit >= 0,
  };
}

export interface MarginGuardrails {
  dailyCost: number | null;
  discountPercent: number;
  marginBand: 'fail' | 'warn' | 'target';
  discountOverCap: boolean;
  zeroSingleShippingWarn: boolean;
  verdict: string;
}

/**
 * Playbook unit-economics guardrails:
 * <50% gross margin = FAIL; 65–75% = Target; >50% combined discount = FAIL;
 * 1-unit $0 shipping = warning ($2.99–$4.99 recommended).
 */
export function evaluateMarginGuardrails(
  row: MarginRow,
  singleUnitPrice: number | null,
  daysPerUnit = 30,
): MarginGuardrails {
  const totalDays = Math.max(1, daysPerUnit) * Math.max(1, row.quantity);
  const dailyCost = row.price > 0 ? round2(row.price / totalDays) : null;
  const fullPrice = singleUnitPrice && singleUnitPrice > 0 ? singleUnitPrice * Math.max(1, row.quantity) : 0;
  const discountPercent =
    fullPrice > 0 && row.price < fullPrice ? Math.round(((fullPrice - row.price) / fullPrice) * 100) : 0;

  const marginBand: MarginGuardrails['marginBand'] =
    row.marginPercent < 50 ? 'fail' : row.marginPercent >= 65 ? 'target' : 'warn';
  const discountOverCap = discountPercent > 50;
  const zeroSingleShippingWarn = row.quantity === 1 && row.kind === 'one-time' && row.shippingPaid === 0;

  const verdict =
    marginBand === 'fail'
      ? row.kind === 'bundle'
        ? `Margin is ${row.marginPercent}% — below 50% minimum. Raise the pack price, trim the pack discount, or lower unit cost before running ads.`
        : `Margin is ${row.marginPercent}% — below 50% minimum. Raise the price, add multi-packs, or lower unit cost before running ads.`
      : discountOverCap
        ? `Discount (${discountPercent}%) is over the 50% limit. Never stack a big discount with extra coupons.`
        : marginBand === 'target'
          ? `Healthy ${row.marginPercent}% left before ads (65–75% target) with strong room for ads.`
          : row.kind === 'bundle'
            ? `Margin is ${row.marginPercent}% (above the 50% minimum, below the 65% target — trim the pack discount or lower unit cost to widen ad room).`
            : `Margin is ${row.marginPercent}% (above the 50% minimum, below the 65% target — multi-packs or a small shipping fee lift ad room).`;

  return {
    dailyCost,
    discountPercent,
    marginBand,
    discountOverCap,
    zeroSingleShippingWarn,
    verdict,
  };
}

/** One shared plain-English advice line for all offer cards, avoiding repeated card text and never advising packs to add packs. */
export function summarizeOfferAdvice(
  rows: MarginRow[],
  singleUnitPrice: number | null,
  daysPerUnit = 30,
): string | null {
  if (!rows.length) return null;
  const evaluated = rows.map((row) => ({ row, guard: evaluateMarginGuardrails(row, singleUnitPrice, daysPerUnit) }));
  const parts: string[] = [];

  const failRows = evaluated.filter((e) => e.guard.marginBand === 'fail');
  const warnRows = evaluated.filter((e) => e.guard.marginBand === 'warn');
  const overCapRows = evaluated.filter((e) => e.guard.discountOverCap);
  const zeroShipSingle = evaluated.some((e) => e.guard.zeroSingleShippingWarn);

  if (failRows.length > 0) {
    const names = failRows.map((e) => e.row.label).join(', ');
    parts.push(`${names} ${failRows.length === 1 ? 'is' : 'are'} under the 50% minimum — raise the price, trim the discount, or lower unit cost before running ads.`);
  }
  if (overCapRows.length > 0) {
    const names = overCapRows.map((e) => e.row.label).join(', ');
    parts.push(`${names} ${overCapRows.length === 1 ? 'goes' : 'go'} over the 50% discount cap.`);
  }
  if (warnRows.length > 0) {
    const hasWarnBundle = warnRows.some((e) => e.row.kind === 'bundle');
    const allWarnBundles = warnRows.every((e) => e.row.kind === 'bundle');
    const names = warnRows.map((e) => e.row.label).join(', ');
    const fix = allWarnBundles
      ? 'trim pack discounts or lower unit cost to reach the 65% target.'
      : hasWarnBundle
        ? 'raise the price, trim discounts, or lower unit cost to reach the 65% target.'
        : 'multi-packs or a small shipping fee on 1 unit can lift you toward the 65% target.';
    parts.push(`${names} ${warnRows.length === 1 ? 'sits' : 'sit'} in the 50–64% Fair band — ${fix}`);
  }
  if (zeroShipSingle) {
    parts.push('Charging $2.99–$4.99 shipping on 1 unit makes free shipping on packs more attractive.');
  }
  if (parts.length === 0) {
    return 'Every option reaches the 65% target before ads.';
  }
  return parts.join(' ');
}

function clampDiscount(n: number): number {
  return Number.isFinite(n) ? Math.min(95, Math.max(0, Math.round(n))) : 0;
}

/** Builds standalone 1-unit, Subscribe & Save, 2-Pack, and 3-Pack pricing options before a store exists. */
export function buildCustomOfferOptions(input: CustomOfferInput): MarginOption[] {
  if (!Number.isFinite(input.singlePrice) || input.singlePrice <= 0) return [];
  const base = round2(input.singlePrice);
  if (base <= 0) return [];
  const subPct = clampDiscount(input.subDiscountPercent);
  const twoPct = clampDiscount(input.twoPackDiscountPercent);
  const threePct = clampDiscount(input.threePackDiscountPercent);

  const options: MarginOption[] = [
    { label: '1 unit', quantity: 1, price: base, kind: 'one-time' },
  ];

  if (subPct > 0) {
    options.push({
      label: `Subscribe & save (-${subPct}%)`,
      quantity: 1,
      price: round2(base * (1 - subPct / 100)),
      kind: 'subscription',
    });
  }

  options.push({
    label: twoPct > 0 ? `2-Pack (-${twoPct}%)` : '2-Pack',
    quantity: 2,
    price: round2(base * 2 * (1 - twoPct / 100)),
    kind: 'bundle',
  });

  options.push({
    label: threePct > 0 ? `3-Pack (-${threePct}%)` : '3-Pack',
    quantity: 3,
    price: round2(base * 3 * (1 - threePct / 100)),
    kind: 'bundle',
  });

  return options;
}

const signedUsd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

/** Builds an Ask Claude offer-architecture audit prompt from standalone tier margins and 24-month MRR. */
export function offerLabPrompt(input: {
  offer: CustomOfferInput;
  rows: MarginRow[];
  daysPerUnit: number;
  targetCpa: number;
  mrr: MrrSimulation;
}): string {
  const name = input.offer.productName.trim() || 'Hero Consumable';
  const singlePrice = input.offer.singlePrice > 0 ? input.offer.singlePrice : null;
  const days = Math.max(1, Number.isFinite(input.daysPerUnit) ? input.daysPerUnit : 30);
  const shipThreshold =
    input.offer.freeShippingOver > 0 ? `$${input.offer.freeShippingOver.toFixed(2)}` : 'Off (buyer pays shipping on all tiers)';

  const tierLines = input.rows.map((r) => {
    const g = evaluateMarginGuardrails(r, singlePrice, days);
    const sim = simulateAdCpa(r, input.targetCpa);
    const daily = g.dailyCost !== null ? `$${g.dailyCost.toFixed(2)}/day` : '—';
    const roas = r.breakEvenRoas !== null ? `${r.breakEvenRoas.toFixed(2)}x BE ROAS` : 'n/a';
    return `- ${r.label}: $${r.price.toFixed(2)} (${daily}) · Margin ${r.marginPercent}% [${g.marginBand.toUpperCase()}] · Break-even CPA ${signedUsd(r.breakEvenCpa)} (${roas}) · Net @ $${input.targetCpa} CPA: ${signedUsd(sim.netProfit)}`;
  });

  const full = [
    `Audit my standalone Offer Ladder & MRR plan for: ${name}`,
    `Supply length: ${days} days/unit · Free shipping threshold: ${shipThreshold}`,
    '',
    'Offer Tiers:',
    ...(tierLines.length ? tierLines : ['- No priced tiers configured yet.']),
    '',
    `24-Month MRR Projection: 3-Month LTV $${input.mrr.threeMonthLtv.toLocaleString('en')} · Year-1 Renewal Profit $${input.mrr.year1RenewalProfit.toLocaleString('en')} · Year-2 Renewal Profit $${input.mrr.year2RenewalProfit.toLocaleString('en')} · End Active Subs ${input.mrr.endActiveSubscribers.toLocaleString('en')}`,
    '',
    'Questions:',
    '1. Is my 1-unit vs Subscribe & Save vs 2/3-pack price ladder strong enough to push buyers toward 2-pack or subscription?',
    '2. Which tier carries the safest Meta CPA buffer, and should my unit price or shipping threshold change?',
    '3. Keep recommendations practical for a beginner single-hero consumable brand.',
  ].join('\n');

  if (full.length <= 6_000) return full;
  return `${full.slice(0, 5_980)}\n...[trimmed]`;
}

function numStrEq(a: string | undefined, b: string): boolean {
  const ta = (a ?? '').trim();
  const tb = b.trim();
  if (ta === tb) return true;
  if (!ta || !tb) return false;
  const na = Number(ta);
  const nb = Number(tb);
  return Number.isFinite(na) && Number.isFinite(nb) && na === nb;
}

/** Compares live Offer Lab inputs and cost strings against a preset (handles formatted numbers like '8' vs '8.00'). */
export function sameOfferPreset(
  offer: CustomOfferInput,
  costs: {
    unitCost: string;
    shippingCost: string;
    extraUnitShipping?: string;
    shippingCharged: string;
    feePercent: string;
    feeFixed: string;
    daysPerUnit?: string;
  },
  preset: OfferPreset,
): boolean {
  const po = preset.offer;
  const pc = preset.costs;
  return (
    offer.productName === po.productName &&
    offer.singlePrice === po.singlePrice &&
    offer.subDiscountPercent === po.subDiscountPercent &&
    offer.twoPackDiscountPercent === po.twoPackDiscountPercent &&
    offer.threePackDiscountPercent === po.threePackDiscountPercent &&
    offer.freeShippingOver === po.freeShippingOver &&
    numStrEq(costs.unitCost, pc.unitCost) &&
    numStrEq(costs.shippingCost, pc.shippingCost) &&
    numStrEq(costs.extraUnitShipping, pc.extraUnitShipping) &&
    numStrEq(costs.shippingCharged, pc.shippingCharged) &&
    numStrEq(costs.feePercent, pc.feePercent) &&
    numStrEq(costs.feeFixed, pc.feeFixed) &&
    numStrEq(costs.daysPerUnit, pc.daysPerUnit)
  );
}

function mdCell(s: string): string {
  return s.trim().replace(/\r?\n+/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

/** Formats standalone Offer Ladder unit economics + 24-month MRR summary as a portable Markdown plan. */
export function formatOfferPlanMarkdown(input: {
  offer: CustomOfferInput;
  rows: MarginRow[];
  daysPerUnit: number;
  targetCpa: number;
  mrr: MrrSimulation;
  adOffInYear2: boolean;
  retentionReading?: string;
  currency?: string | null;
  freeShippingNote?: string;
}): string {
  const cleanName = input.offer.productName.trim().replace(/\r?\n+/g, ' ') || 'Hero Consumable';
  const days = Math.max(1, Number.isFinite(input.daysPerUnit) ? input.daysPerUnit : 30);
  const cpa = Number.isFinite(input.targetCpa) ? Math.max(0, input.targetCpa) : 0;
  const singlePrice = input.offer.singlePrice > 0 ? input.offer.singlePrice : null;
  const fmt = (n: number) => (input.currency === undefined || input.currency === 'USD' ? signedUsd(n) : money(n, input.currency));
  const customShip = input.freeShippingNote?.trim().replace(/\r?\n+/g, ' ');
  const shipThreshold =
    customShip ||
    (input.offer.freeShippingOver > 0
      ? fmt(input.offer.freeShippingOver)
      : 'Off (buyer pays shipping on all tiers)');

  const lines = [
    `# Offer & MRR Plan — ${cleanName}`,
    `- Supply length: ${days} days/unit · Free shipping threshold: ${shipThreshold} · Target CPA: ${fmt(cpa)}`,
    '',
  ];

  if (input.rows.length === 0) {
    lines.push('- No priced tiers configured yet.');
  } else {
    lines.push(
      `| Tier | Price | Shipping | Daily Cost | Margin | Break-Even CPA | BE ROAS | Net @ ${fmt(cpa)} CPA | Flags |`,
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const r of input.rows) {
      const g = evaluateMarginGuardrails(r, singlePrice, days);
      const sim = simulateAdCpa(r, cpa);
      const shippingText = r.shippingPaid === 0 ? 'Free' : fmt(r.shippingPaid);
      const daily = g.dailyCost !== null ? `${fmt(g.dailyCost)}/day` : '—';
      const roas = r.breakEvenRoas !== null ? `${r.breakEvenRoas.toFixed(2)}x` : '—';
      const flags = [
        g.marginBand === 'fail' ? 'FAIL (<50%)' : g.marginBand === 'warn' ? 'Thin (<65%)' : 'Target',
        ...(g.discountOverCap ? [`-${g.discountPercent}% (>50% discount)`] : []),
        ...(g.zeroSingleShippingWarn ? ['$0 1-unit ship'] : []),
      ].join(', ');
      lines.push(
        `| ${mdCell(r.label)} | ${fmt(r.price)} | ${shippingText} | ${daily} | ${r.marginPercent}% | ${fmt(r.breakEvenCpa)} | ${roas} | ${fmt(sim.netProfit)} | ${mdCell(flags)} |`,
      );
    }
  }

  const isNonUsd = input.currency !== undefined && input.currency !== 'USD';
  lines.push(
    '',
    `## 24-Month MRR Summary${isNonUsd ? ' (USD)' : ''}`,
    `- 3-Month LTV ceiling: $${input.mrr.threeMonthLtv.toLocaleString('en')}`,
    `- Year-1 Renewal Profit: $${input.mrr.year1RenewalProfit.toLocaleString('en')}`,
    `- Year-2 Renewal Profit: $${input.mrr.year2RenewalProfit.toLocaleString('en')}`,
    `- Active Subscribers (M24): ${input.mrr.endActiveSubscribers.toLocaleString('en')}`,
    `- Year-2 Ads Stress Test: ${input.adOffInYear2 ? 'OFF (Months 13–24)' : 'ON (continuous growth)'}`,
  );
  if (input.retentionReading?.trim()) {
    lines.push(`- CR vs LTV: ${input.retentionReading.trim().replace(/\r?\n+/g, ' ')}`);
  }

  return lines.join('\n');
}

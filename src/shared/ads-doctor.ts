// Playbook Paid Ads Diagnostics: Meta ABO/CBO Doctor & Google Standard Shopping Audit.

export interface MetaAdSetInput {
  spend: number;
  breakEvenCpp: number;
  purchases: number;
  addToCarts: number;
  linkCtrPercent: number;
  linkCpc: number;
  hookRatePercent: number;
  frequency: number;
  daysRunning: number;
}

export type MetaDoctorAction =
  | 'kill-24h'
  | 'kill-48h'
  | 'fix-landing-page'
  | 'rotate-creative'
  | 'scale-plus-20'
  | 'rollback-minus-10'
  | 'hold';

export interface MetaDoctorVerdict {
  action: MetaDoctorAction;
  tone: 'good' | 'warn' | 'bad';
  title: string;
  reason: string;
  nextStep: string;
}

export function diagnoseMetaAdSet(raw: MetaAdSetInput): MetaDoctorVerdict {
  const num = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);
  const m: MetaAdSetInput = {
    spend: num(raw.spend),
    breakEvenCpp: num(raw.breakEvenCpp),
    purchases: Math.floor(num(raw.purchases)),
    addToCarts: Math.floor(num(raw.addToCarts)),
    linkCtrPercent: num(raw.linkCtrPercent),
    linkCpc: num(raw.linkCpc),
    hookRatePercent: num(raw.hookRatePercent),
    frequency: num(raw.frequency),
    daysRunning: num(raw.daysRunning),
  };
  if (m.spend <= 0) {
    return {
      action: 'hold',
      tone: 'good',
      title: 'Enter Live Ad Spend (> $0)',
      reason: 'Spend is $0 — enter live 24h, 48h, or 7-day Meta ad results to check what to do next.',
      nextStep: 'Fill in money spent, max ad cost per sale, sales, link click rate, cost per link click, 3-second watch rate, and times shown.',
    };
  }
  if (m.breakEvenCpp <= 0) {
    return {
      action: 'hold',
      tone: 'good',
      title: 'Enter max ad cost per sale (> $0)',
      reason: 'Max ad cost per sale is $0 — set it from Plan prices before stopping or raising budget.',
      nextStep: 'Check Plan prices or a shop report to find the most you can pay for ads per sale.',
    };
  }
  const cpp = m.purchases > 0 ? m.spend / m.purchases : Infinity;

  if (m.purchases >= 1 && cpp > m.breakEvenCpp && m.daysRunning >= 2) {
    return {
      action: 'rollback-minus-10',
      tone: 'warn',
      title: `Trim budget -10% ($${cpp.toFixed(2)} per sale > max $${m.breakEvenCpp.toFixed(2)})`,
      reason: 'Ad cost per sale rose above the most you can afford.',
      nextStep: 'Trim budget by -10% every 48h instead of turning off an ad set that still gets sales.',
    };
  }

  if (m.purchases >= 3 && cpp <= m.breakEvenCpp * 0.85 && m.daysRunning >= 2) {
    return {
      action: 'scale-plus-20',
      tone: 'good',
      title: `Raise budget +20% ($${cpp.toFixed(2)} per sale)`,
      reason: '3+ sales well below your max ad cost per sale.',
      nextStep: 'Raise budget by at most +20% every 48 hours and watch total store ad return.',
    };
  }

  if (m.purchases === 0 && m.spend >= m.breakEvenCpp && m.linkCtrPercent >= 1.5 && m.linkCpc <= 2.0) {
    return {
      action: 'fix-landing-page',
      tone: 'warn',
      title: 'Ad works — fix your product page or offer',
      reason: `Link click rate ${m.linkCtrPercent.toFixed(2)}% (>=1.5%) and $${m.linkCpc.toFixed(2)} per click show strong interest with 0 sales — inspect Microsoft Clarity heatmaps and checkout friction.`,
      nextStep: 'Check your top headline, pack prices vs competitors, and mobile load speed in Clarity.',
    };
  }

  if (m.purchases === 0 && m.daysRunning <= 1.5 && m.spend >= m.breakEvenCpp && (m.linkCpc > 2.0 || m.linkCtrPercent < 0.8)) {
    return {
      action: 'kill-24h',
      tone: 'bad',
      title: 'Stop at 24h (expensive or weak clicks)',
      reason: `Spent >=1x your max ad cost per sale ($${m.spend.toFixed(0)}) with 0 sales, $${m.linkCpc.toFixed(2)} per click and ${m.linkCtrPercent.toFixed(2)}% click rate.`,
      nextStep: 'Turn off this ad set at 24h and test a new opening line.',
    };
  }

  if (m.purchases === 0 && m.daysRunning >= 2 && m.spend >= 1.5 * m.breakEvenCpp) {
    return {
      action: 'kill-48h',
      tone: 'bad',
      title: 'Stop at 48h (1.5x max ad cost, 0 sales)',
      reason: `Spent $${m.spend.toFixed(0)} (>=1.5x max ad cost per sale) across ${m.daysRunning} days with 0 sales${m.addToCarts === 0 ? ' and 0 adds to cart' : ''}.`,
      nextStep: 'Turn off and move the budget to your strongest opening-hook ads.',
    };
  }

  if (m.frequency >= 2.8 || (m.hookRatePercent > 0 && m.hookRatePercent < 25)) {
    return {
      action: 'rotate-creative',
      tone: 'warn',
      title: 'Ad getting tired / weak first 3s (<25%)',
      reason: `Shown ${m.frequency.toFixed(1)} times per person or ${m.hookRatePercent.toFixed(0)}% 3-second watch rate shows audience fatigue.`,
      nextStep: 'Film 3 new first-3-second openings on top of your winning video body.',
    };
  }

  return {
    action: 'hold',
    tone: 'good',
    title: 'Hold steady (respect 7-day learning window)',
    reason: 'Numbers are still inside normal learning range; avoid editing before 48h–7d data settles.',
    nextStep: 'Check link click rate (>=1.5%), 3-second watch rate (>=25%), and adds to cart daily without resetting learning.',
  };
}

export const GOOGLE_MERCHANT_RED_LINES: { id: string; label: string }[] = [
  { id: 'address', label: '1. Real business address & phone in footer + Google Merchant Center (no fake PO box)' },
  { id: 'policies', label: '2. Matching Shipping, Refund & Privacy pages linked clearly in footer' },
  { id: 'price-match', label: '3. Feed price, currency & stock match product page 1:1 (including tax and shipping)' },
  { id: 'no-claims', label: '4. No banned cure, disease, GLP-1 or hormone-reset wording in title or product page' },
  { id: 'clean-gtin', label: '5. Accurate barcode (GTIN/MPN) or Brand + Identifier Exists = FALSE for custom goods' },
  { id: 'checkout', label: '6. Working HTTPS checkout accepting card payments before review' },
  { id: 'images', label: '7. Clean main product photo (no "50% OFF" badges on white background)' },
  { id: 'contact', label: '8. Domain email matching store domain (support@brand.com, not Gmail)' },
  { id: 'no-dropship', label: '9. Realistic stated delivery times (never hide long shipping delays)' },
  { id: 'one-account', label: '10. Single clean Google Merchant Center account with verified domain before spend' },
];

export interface GoogleShoppingInput {
  title: string;
  brandName: string;
  headTerm: string;
  monthlyBudget: number;
  breakEvenRoas: number;
  currentRoas: number;
  currentCpo: number;
  breakEvenCpo: number;
  redLinesChecked: string[];
}

export interface GoogleShoppingAudit {
  titleLength: number;
  titleLengthOk: boolean;
  first70: string;
  frontLoadedOk: boolean;
  redLinesPassed: number;
  redLinesMissing: string[];
  budgetSplit: { shopping: number; brandSearch: number; reserve: number };
  roasAction: 'pause-2x-cpo' | 'scale-plus-20' | 'hold-plus-10' | 'tighten-negatives';
  roasNote: string;
}

export function auditGoogleShopping(raw: GoogleShoppingInput): GoogleShoppingAudit {
  const num = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);
  const g: GoogleShoppingInput = {
    ...raw,
    monthlyBudget: num(raw.monthlyBudget),
    breakEvenRoas: num(raw.breakEvenRoas),
    currentRoas: num(raw.currentRoas),
    currentCpo: num(raw.currentCpo),
    breakEvenCpo: num(raw.breakEvenCpo),
  };
  const cleanTitle = g.title.trim();
  const titleLength = cleanTitle.length;
  const titleLengthOk = titleLength > 0 && titleLength <= 150;
  const first70 = cleanTitle.slice(0, 70);
  const head = g.headTerm.trim().toLowerCase();
  const brand = g.brandName.trim().toLowerCase();
  const frontLoadedOk =
    Boolean(first70) &&
    (head ? first70.toLowerCase().includes(head) : true) &&
    (brand ? first70.toLowerCase().includes(brand) : true);

  const checkedSet = new Set(g.redLinesChecked);
  const redLinesMissing = GOOGLE_MERCHANT_RED_LINES.filter((r) => !checkedSet.has(r.id)).map((r) => r.label);
  const redLinesPassed = GOOGLE_MERCHANT_RED_LINES.length - redLinesMissing.length;

  const budget = Math.max(0, g.monthlyBudget);
  const budgetSplit = {
    shopping: Math.round(budget * 0.7),
    brandSearch: Math.round(budget * 0.2),
    reserve: Math.round(budget * 0.1),
  };

  let roasAction: GoogleShoppingAudit['roasAction'] = 'tighten-negatives';
  let roasNote = 'Below break-even return: block irrelevant search terms and tighten product titles.';
  if (g.breakEvenCpo > 0 && g.currentCpo >= 2 * g.breakEvenCpo) {
    roasAction = 'pause-2x-cpo';
    roasNote = `Pause product or ad group: cost per order ($${g.currentCpo.toFixed(2)}) hit >=2x your max ($${g.breakEvenCpo.toFixed(2)}).`;
  } else if (g.breakEvenRoas > 0 && g.currentRoas >= g.breakEvenRoas * 1.2) {
    roasAction = 'scale-plus-20';
    roasNote = `Raise budget +20%: $${g.currentRoas.toFixed(2)} sales per ad dollar beats break-even ($${g.breakEvenRoas.toFixed(2)}) by >=20%.`;
  } else if (g.breakEvenRoas > 0 && g.currentRoas >= g.breakEvenRoas) {
    roasAction = 'hold-plus-10';
    roasNote = `Hold or raise +10%: $${g.currentRoas.toFixed(2)} sales per ad dollar is above break-even; block bad search terms weekly.`;
  }

  return {
    titleLength,
    titleLengthOk,
    first70,
    frontLoadedOk,
    redLinesPassed,
    redLinesMissing,
    budgetSplit,
    roasAction,
    roasNote,
  };
}

export interface CreativeBottleneckVerdict {
  focus: 'rewrite-body' | 'new-hooks' | 'landing-page' | 'full-reset' | 'healthy';
  tone: 'good' | 'warn' | 'bad';
  label: string;
  detail: string;
}

export function diagnoseCreativeBottleneck(input: {
  hookRatePercent: number;
  linkCtrPercent: number;
  purchases: number;
  spend: number;
  breakEvenCpp: number;
}): CreativeBottleneckVerdict {
  if (input.spend <= 0) {
    return {
      focus: 'healthy',
      tone: 'good',
      label: 'Awaiting spend data (> $0)',
      detail: 'Enter money spent, 3-second watch rate and link click rate to check opening vs video body.',
    };
  }
  if (input.hookRatePercent > 0 && input.hookRatePercent < 25 && input.linkCtrPercent < 1.0) {
    return {
      focus: 'full-reset',
      tone: 'bad',
      label: 'Weak opening & clicks · test a new angle',
      detail: 'Both 3-second watch rate (<25%) and link click rate (<1%) are low — try a fresh buyer problem or desire.',
    };
  }
  if (input.hookRatePercent >= 25 && input.linkCtrPercent > 0 && input.linkCtrPercent < 1.0) {
    return {
      focus: 'rewrite-body',
      tone: 'warn',
      label: 'Keep opening · rewrite video body',
      detail: `Strong ${input.hookRatePercent.toFixed(0)}% 3-second watch rate stops scrolling, but ${input.linkCtrPercent.toFixed(2)}% click rate drops off — keep line 1 and rewrite the middle and call to action.`,
    };
  }
  if (input.hookRatePercent > 0 && input.hookRatePercent < 25 && (input.linkCtrPercent >= 1.0 || input.purchases >= 1)) {
    return {
      focus: 'new-hooks',
      tone: 'warn',
      label: 'Body sells · film 3 new openings',
      detail: 'Buyers click or buy once past the opening, so keep the video body and test 3 sharper first-3-second openings.',
    };
  }
  if (
    input.hookRatePercent >= 25 &&
    input.linkCtrPercent >= 1.5 &&
    input.purchases === 0 &&
    input.breakEvenCpp > 0 &&
    input.spend >= input.breakEvenCpp
  ) {
    return {
      focus: 'landing-page',
      tone: 'warn',
      label: 'Ad looks strong · check product page in Clarity',
      detail: 'Both 3-second watch rate (>=25%) and link click rate (>=1.5%) pass with 0 sales — check your product page clarity and offer packs.',
    };
  }
  return {
    focus: 'healthy',
    tone: 'good',
    label: 'Opening & clicks on track',
    detail: 'Watch 3-second watch rate (>=25%), link click rate (>=1.5%), and 75%/95% video viewers together.',
  };
}

export const META_CUSTOM_COLUMNS: { order: number; column: string; note: string }[] = [
  { order: 1, column: 'Delivery', note: 'Active / Learning / Rejected status' },
  { order: 2, column: 'Budget', note: 'Daily ABO or CBO budget cap' },
  { order: 3, column: 'Amount Spent + Reach', note: 'Verify spend vs Break-Even CPP threshold' },
  { order: 4, column: 'Purchases, Cost per Purchase & Purchase ROAS', note: 'Primary truth metrics vs Break-Even CPP' },
  { order: 5, column: 'Adds to Cart & Cost per ATC', note: 'Early day-1 buying intent signal' },
  { order: 6, column: 'Checkouts Initiated & Cost per IC', note: 'Spots shipping/checkout surprise drop-offs' },
  { order: 7, column: 'Link Clicks, Link CPC, Link CTR & Landing Page Views', note: 'Use Link Clicks strictly (NEVER Clicks All)' },
  { order: 8, column: 'Impressions & Frequency', note: 'Watch Frequency <= 2.5 to spot ad fatigue early' },
  { order: 9, column: 'CPM (Cost per 1,000 Impressions)', note: 'Gauges auction cost & country density' },
  { order: 10, column: 'Hook Rate (3-Second Plays ÷ Impressions) + 75%/95% Plays', note: 'Custom formula isolating opening-hook power & warm video pools' },
];

export interface MetaScenarioPreset {
  id: string;
  label: string;
  input: MetaAdSetInput;
}

export const META_DIAGNOSTIC_PRESETS: MetaScenarioPreset[] = [
  {
    id: 'lp-bottleneck',
    label: 'Clicks, no sales',
    input: {
      spend: 35,
      breakEvenCpp: 30,
      purchases: 0,
      addToCarts: 2,
      linkCtrPercent: 1.8,
      linkCpc: 1.05,
      hookRatePercent: 32,
      frequency: 1.2,
      daysRunning: 1,
    },
  },
  {
    id: 'kill-24h',
    label: '24h stop early',
    input: {
      spend: 36,
      breakEvenCpp: 30,
      purchases: 0,
      addToCarts: 0,
      linkCtrPercent: 0.65,
      linkCpc: 2.4,
      hookRatePercent: 27,
      frequency: 1.1,
      daysRunning: 1,
    },
  },
  {
    id: 'scale-winner',
    label: '48h winner (+20%)',
    input: {
      spend: 90,
      breakEvenCpp: 35,
      purchases: 4,
      addToCarts: 11,
      linkCtrPercent: 2.2,
      linkCpc: 0.85,
      hookRatePercent: 38,
      frequency: 1.4,
      daysRunning: 3,
    },
  },
  {
    id: 'fatigue-rotate',
    label: 'Ad getting tired',
    input: {
      spend: 65,
      breakEvenCpp: 35,
      purchases: 2,
      addToCarts: 5,
      linkCtrPercent: 1.4,
      linkCpc: 1.25,
      hookRatePercent: 19,
      frequency: 3.1,
      daysRunning: 5,
    },
  },
];

export const DEFAULT_META_ADSET_INPUT: MetaAdSetInput = { ...META_DIAGNOSTIC_PRESETS[0]!.input };

export const DEFAULT_GOOGLE_SHOPPING_INPUT: GoogleShoppingInput = {
  title: 'RestRoot Magnesium Sleep Complex Capsules 60ct - Nighttime Calm Support',
  brandName: 'RestRoot',
  headTerm: 'Magnesium',
  monthlyBudget: 1500,
  breakEvenRoas: 2.0,
  currentRoas: 2.3,
  currentCpo: 28,
  breakEvenCpo: 35,
  redLinesChecked: ['address', 'policies', 'price-match', 'no-claims', 'checkout', 'contact'],
};

export const DEFAULT_SEARCH_TERMS =
  'magnesium glycinate sleep\nfree magnesium sample\nmagnesium wholesale bulk';

export function metaColumnsSetupText(): string {
  return [
    'Meta Ads Manager Custom Columns:',
    ...META_CUSTOM_COLUMNS.map((c) => `${c.order}. ${c.column} — ${c.note}`),
  ].join('\n');
}

export function metaActionPlanText(input: MetaAdSetInput): string {
  const verdict = diagnoseMetaAdSet(input);
  const cpp = input.purchases > 0 ? `$${(input.spend / input.purchases).toFixed(2)}` : 'none';
  const lines = [
    '# Meta Ad Set Action Plan',
    `Metrics (${input.daysRunning}d): Spend $${input.spend.toFixed(2)} | BE CPP $${input.breakEvenCpp.toFixed(2)} | Purchases ${input.purchases} (CPP ${cpp}) | ATC ${input.addToCarts}`,
    `Traffic: Hook Rate ${input.hookRatePercent.toFixed(1)}% | Link CTR ${input.linkCtrPercent.toFixed(2)}% | Link CPC $${input.linkCpc.toFixed(2)} | Freq ${input.frequency.toFixed(1)}`,
    `Verdict: ${verdict.title}`,
    `Reason: ${verdict.reason}`,
    `Next Step: ${verdict.nextStep}`,
  ];
  if (input.spend > 0) {
    const bottleneck = diagnoseCreativeBottleneck(input);
    lines.push(`Creative Check: ${bottleneck.label} — ${bottleneck.detail}`);
  }
  return lines.join('\n');
}

export function googleActionPlanText(input: GoogleShoppingInput): string {
  const audit = auditGoogleShopping(input);
  const redLineStatus =
    audit.redLinesMissing.length === 0
      ? 'All 10/10 Merchant Red Lines passed.'
      : `Missing Red Lines (${audit.redLinesMissing.length}): ${audit.redLinesMissing.join('; ')}`;
  return [
    '# Google Shopping Audit Summary',
    `Title (${audit.titleLength}/150 chars · ${audit.titleLengthOk ? 'OK' : 'TOO LONG'}): ${input.title.trim() || '(empty)'}`,
    `Front-Loaded First 70: ${audit.frontLoadedOk ? 'PASS' : 'Check Brand + Head Term'}${audit.first70 ? ` (${audit.first70})` : ''}`,
    `Monthly Split ($${Math.max(0, input.monthlyBudget)}): $${audit.budgetSplit.shopping} Shopping / $${audit.budgetSplit.brandSearch} Brand / $${audit.budgetSplit.reserve} Test`,
    `Decision: ${audit.roasNote}`,
    redLineStatus,
  ].join('\n');
}

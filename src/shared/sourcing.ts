// Playbook $0 Sourcing, 40/60 Capital Gate, Factory Verification & Pre-Launch Retention (Phase 6).

export interface SupplierQuote {
  supplier: string;
  moq: number;
  unitPrice: number;
  freightPerUnit: number;
}

export interface SourcingPlanInput {
  totalCapital: number;
  quotes: SupplierQuote[];
  pickedIndex: number;
  dailyUnitsSold: number;
  currentStockUnits: number;
  productionDays: number;
  qcDays: number;
  shippingDays: number;
  customsDays: number;
  orderMonth: number; // 1..12
}

export const DEFAULT_SOURCING_INPUT: SourcingPlanInput = {
  totalCapital: 10_000,
  quotes: [
    { supplier: 'Direct Factory A', moq: 500, unitPrice: 5.0, freightPerUnit: 1.5 },
    { supplier: 'GMP Lab B', moq: 1000, unitPrice: 4.8, freightPerUnit: 1.4 },
    { supplier: 'Backup C', moq: 3000, unitPrice: 4.3, freightPerUnit: 1.2 },
  ],
  pickedIndex: 0,
  dailyUnitsSold: 10,
  currentStockUnits: 500,
  productionDays: 20,
  qcDays: 4,
  shippingDays: 12,
  customsDays: 4,
  orderMonth: 6,
};

export interface SourcingScenarioPreset {
  id: string;
  label: string;
  input: SourcingPlanInput;
}

export const SOURCING_PRESETS: SourcingScenarioPreset[] = [
  {
    id: 'lean-5k',
    label: '$5,000 · 300 units',
    input: {
      totalCapital: 5_000,
      quotes: [
        { supplier: 'Pilot Factory A', moq: 300, unitPrice: 4.8, freightPerUnit: 1.4 },
        { supplier: 'Standard GMP B', moq: 500, unitPrice: 4.6, freightPerUnit: 1.3 },
        { supplier: 'Lowball Trader C', moq: 1000, unitPrice: 3.1, freightPerUnit: 1.2 },
      ],
      pickedIndex: 0,
      dailyUnitsSold: 6,
      currentStockUnits: 300,
      productionDays: 18,
      qcDays: 3,
      shippingDays: 10,
      customsDays: 4,
      orderMonth: 6,
    },
  },
  {
    id: 'standard-10k',
    label: '$10,000 · 500 units',
    input: {
      ...DEFAULT_SOURCING_INPUT,
      quotes: DEFAULT_SOURCING_INPUT.quotes.map((q) => ({ ...q })),
    },
  },
  {
    id: 'funded-25k',
    label: '$25,000 · 1,500 units',
    input: {
      totalCapital: 25_000,
      quotes: [
        { supplier: 'GMP Partner A', moq: 1500, unitPrice: 4.2, freightPerUnit: 1.2 },
        { supplier: 'Tier-1 Lab B', moq: 2500, unitPrice: 4.0, freightPerUnit: 1.1 },
        { supplier: 'Discount Broker C', moq: 5000, unitPrice: 2.5, freightPerUnit: 1.0 },
      ],
      pickedIndex: 0,
      dailyUnitsSold: 25,
      currentStockUnits: 1500,
      productionDays: 22,
      qcDays: 4,
      shippingDays: 14,
      customsDays: 4,
      orderMonth: 9,
    },
  },
];

/** Deep copy helper so loading a Sourcing preset never mutates module constants. */
export function cloneSourcingInput(input: SourcingPlanInput): SourcingPlanInput {
  return {
    ...input,
    quotes: input.quotes.map((q) => ({ ...q })),
  };
}

/** Structural comparison of two Sourcing plans (used to highlight matching capital scenarios). */
export function sameSourcingInput(a: SourcingPlanInput, b: SourcingPlanInput): boolean {
  return (
    a.totalCapital === b.totalCapital &&
    a.pickedIndex === b.pickedIndex &&
    a.dailyUnitsSold === b.dailyUnitsSold &&
    a.currentStockUnits === b.currentStockUnits &&
    a.productionDays === b.productionDays &&
    a.qcDays === b.qcDays &&
    a.shippingDays === b.shippingDays &&
    a.customsDays === b.customsDays &&
    a.orderMonth === b.orderMonth &&
    a.quotes.length === b.quotes.length &&
    a.quotes.every(
      (q, i) =>
        q.supplier === b.quotes[i]?.supplier &&
        q.moq === b.quotes[i]?.moq &&
        q.unitPrice === b.quotes[i]?.unitPrice &&
        q.freightPerUnit === b.quotes[i]?.freightPerUnit,
    )
  );
}

/** Append a default supplier quote up to the 6-quote cap. */
export function addSourcingQuote(input: SourcingPlanInput): SourcingPlanInput {
  if (input.quotes.length >= 6) return input;
  return {
    ...input,
    quotes: [
      ...input.quotes,
      { supplier: `Supplier ${input.quotes.length + 1}`, moq: 500, unitPrice: 5.0, freightPerUnit: 1.5 },
    ],
  };
}

/** Remove a supplier quote while keeping >= 1 row and shifting pickedIndex accurately. */
export function removeSourcingQuote(input: SourcingPlanInput, index: number): SourcingPlanInput {
  if (input.quotes.length <= 1 || index < 0 || index >= input.quotes.length) return input;
  const nextQuotes = input.quotes.filter((_, i) => i !== index);
  const rawCur = Number.isFinite(input.pickedIndex) ? Math.floor(input.pickedIndex) : 0;
  const cur = Math.min(Math.max(0, rawCur), input.quotes.length - 1);
  const nextPicked = cur === index ? Math.min(index, nextQuotes.length - 1) : cur > index ? cur - 1 : cur;
  return {
    ...input,
    quotes: nextQuotes,
    pickedIndex: nextPicked,
  };
}

/** Export a complete Sourcing, 40/60 capital & Factory Gate Markdown summary. */
export function formatSourcingPlanMarkdown(input: SourcingPlanInput, checkedFactoryIds: string[]): string {
  const plan = evaluateSourcingPlan(input);
  const gate = evaluateFactoryGate(checkedFactoryIds);
  const quotes = input.quotes.length ? input.quotes : DEFAULT_SOURCING_INPUT.quotes;
  const rawIdx = Number.isFinite(input.pickedIndex) ? Math.floor(input.pickedIndex) : 0;
  const activeIdx = Math.min(Math.max(0, rawIdx), quotes.length - 1);
  const cheapSet = new Set(plan.suspiciouslyCheapIndices);
  const supplierLabel = (raw: string, idx: number) => raw.replace(/\s+/g, ' ').trim() || `Supplier ${idx + 1}`;
  const pickedName = supplierLabel(plan.pickedQuote.supplier, activeIdx);

  const quoteLines = quotes.map((q, idx) => {
    const moq = safeNum(q.moq, 0);
    const unit = safeNum(q.unitPrice, 0);
    const freight = safeNum(q.freightPerUnit, 0);
    const totalPo = Math.round(moq * (unit + freight));
    const tags = [
      idx === activeIdx ? 'Picked' : null,
      cheapSet.has(idx) ? 'AUDIT >=30% cheaper' : null,
    ].filter(Boolean);
    const tagStr = tags.length > 0 ? ` [${tags.join(' · ')}]` : '';
    return `- ${supplierLabel(q.supplier, idx)}: MOQ ${moq.toLocaleString('en')}u @ $${unit.toFixed(2)} EXW + $${freight.toFixed(2)} freight = $${totalPo.toLocaleString('en')}${tagStr}`;
  });

  const capitalVal = safeNum(input.totalCapital, 0);
  const dailyVal = safeNum(input.dailyUnitsSold, 0);
  const stockVal = safeNum(input.currentStockUnits, 0);
  const runwayLine =
    dailyVal > 0
      ? `- **Stock Runway:** ${plan.daysOfStockLeft} days (${stockVal.toLocaleString('en')}u @ ${dailyVal}/day)`
      : `- **Stock Runway:** N/A (0/day — ${stockVal.toLocaleString('en')}u in stock)`;
  const triggerLine =
    dailyVal > 0
      ? `- **Reorder Trigger:** In ${plan.reorderInDays} days`
      : '- **Reorder Trigger:** N/A (enter expected daily sales > 0)';

  const lines = [
    '# Sourcing & 40/60 Capital Plan',
    '',
    '## Capital Split',
    `- **Total Capital:** $${capitalVal.toLocaleString('en')}`,
    `- **First PO Outlay (${pickedName}):** $${plan.inventoryOutlay.toLocaleString('en')} (${plan.inventorySharePercent}%)`,
    `- **Reserved for Ads & Ops:** $${plan.reservedForAdsOps.toLocaleString('en')}`,
    `- **40/60 Gate:** ${capitalVal <= 0 ? 'MISSING CAPITAL' : plan.passes40Rule ? 'PASS' : 'OVER 40% CAP'} — ${plan.summary}`,
    '',
    '## Reorder & Lead Time',
    `- **Total Lead Time:** ${plan.totalLeadDays} days (incl. 3d buffer)`,
    runwayLine,
    triggerLine,
  ];
  if (plan.holidayWarning) lines.push(`- **Holiday Warning:** ${plan.holidayWarning}`);
  lines.push(
    '',
    '## Supplier Quotes',
    ...quoteLines,
    '',
    '## 10-Point Factory Gate',
    `- **Status:** ${gate.score}/${gate.total} Verified · ${gate.canPayDeposit ? 'Safe for 30% Deposit' : 'DEPOSIT LOCKED'}`,
    ...(gate.missingCritical.length > 0
      ? [`- **Missing Checks (${gate.missingCritical.length}):** ${gate.missingCritical.join('; ')}`]
      : ['- All 10 factory verification checks complete.']),
  );
  return lines.join('\n');
}

export interface SourcingPlanResult {
  pickedQuote: SupplierQuote;
  inventoryOutlay: number;
  inventorySharePercent: number;
  passes40Rule: boolean;
  reservedForAdsOps: number;
  medianUnitPrice: number;
  suspiciouslyCheapSuppliers: string[];
  suspiciouslyCheapIndices: number[];
  totalLeadDays: number;
  daysOfStockLeft: number;
  reorderInDays: number;
  holidayWarning: string | null;
  summary: string;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const safeNum = (n: number, min = 0) => (Number.isFinite(n) ? Math.max(min, n) : min);

export function evaluateSourcingPlan(input: SourcingPlanInput): SourcingPlanResult {
  const quotes = input.quotes.length ? input.quotes : DEFAULT_SOURCING_INPUT.quotes;
  const rawIdx = Number.isFinite(input.pickedIndex) ? Math.floor(input.pickedIndex) : 0;
  const idx = Math.min(Math.max(0, rawIdx), quotes.length - 1);
  const rawPicked = quotes[idx];
  const pickedQuote: SupplierQuote = {
    supplier: rawPicked.supplier,
    moq: safeNum(rawPicked.moq, 0),
    unitPrice: safeNum(rawPicked.unitPrice, 0),
    freightPerUnit: safeNum(rawPicked.freightPerUnit, 0),
  };

  const landedUnit = pickedQuote.unitPrice + pickedQuote.freightPerUnit;
  const inventoryOutlay = Math.round(pickedQuote.moq * landedUnit);
  const capital = safeNum(input.totalCapital, 0);
  const inventorySharePercent = capital > 0 ? Math.round((inventoryOutlay / capital) * 100) : 0;
  const passes40Rule = capital > 0 && inventoryOutlay <= capital * 0.4;
  const reservedForAdsOps = capital > 0 ? Math.round(capital - inventoryOutlay) : 0;

  const unitPrices = quotes.map((q) => safeNum(q.unitPrice, 0)).filter((p) => p > 0);
  const medianUnitPrice = medianOf(unitPrices);
  const suspiciouslyCheapIndices =
    quotes.length >= 2 && medianUnitPrice > 0
      ? quotes.flatMap((q, i) => {
          const price = safeNum(q.unitPrice, 0);
          return price > 0 && price <= medianUnitPrice * 0.7 ? [i] : [];
        })
      : [];
  const suspiciouslyCheapSuppliers = suspiciouslyCheapIndices.map((i) => quotes[i].supplier);

  // Production + 3-day factory delay buffer + QC + freight + customs
  const totalLeadDays =
    safeNum(input.productionDays) + 3 + safeNum(input.qcDays) + safeNum(input.shippingDays) + safeNum(input.customsDays);
  const daily = safeNum(input.dailyUnitsSold, 0.1);
  const daysOfStockLeft = Math.floor(safeNum(input.currentStockUnits, 0) / daily);
  const reorderInDays = daysOfStockLeft - totalLeadDays;

  let holidayWarning: string | null = null;
  if (input.orderMonth === 1 || input.orderMonth === 2) {
    holidayWarning = 'CNY / Lunar New Year window: factories pause 2–4 weeks; add +21 days buffer & book capacity early.';
  } else if (input.orderMonth === 9 || input.orderMonth === 10) {
    holidayWarning = 'October 1 Golden Week window: China logistics stall ~10 days; lock PO & deposit ahead of late September.';
  }

  const summary =
    capital <= 0
      ? 'Enter your total launch capital (> $0) to check the 40/60 inventory rule.'
      : passes40Rule
        ? `Good: ${inventorySharePercent}% goes into stock and $${reservedForAdsOps.toLocaleString('en')} stays for ads.`
        : `Too much: ${inventorySharePercent}% goes into stock and only $${reservedForAdsOps.toLocaleString('en')} stays for ads. Order 300–500 units, or start with more money.`;

  return {
    pickedQuote,
    inventoryOutlay,
    inventorySharePercent,
    passes40Rule,
    reservedForAdsOps,
    medianUnitPrice,
    suspiciouslyCheapSuppliers,
    suspiciouslyCheapIndices,
    totalLeadDays,
    daysOfStockLeft,
    reorderInDays,
    holidayWarning,
    summary,
  };
}

export const FACTORY_GATE_ITEMS: { id: string; label: string }[] = [
  { id: 'license-bank', label: '1. The company name on the business license is the same as on the bank account' },
  { id: 'mfg-scope', label: '2. The license says "Manufacturing" or "Production", not only trading' },
  { id: 'live-video', label: '3. You saw the production line in a live video call, with today’s date shown' },
  { id: 'certs-valid', label: '4. The quality certificates are real and still valid (GMP, ISO 22000, FDA facility)' },
  { id: 'batch-coa', label: '5. An outside lab tested the batch for heavy metals, germs and exact amounts (COA)' },
  { id: 'golden-sample', label: '6. Two identical samples arrived: one you tested and kept, one signed by the factory' },
  { id: 'payment-30-70', label: '7. You pay 30% first and 70% after an independent quality check, with payment protection' },
  { id: 'full-formula', label: '8. The formula sheet shows the exact amount of every ingredient, nothing hidden' },
  { id: 'label-check', label: '9. The label follows the rules of your country (FDA, SFDA, UK or EU)' },
  { id: 'defect-clause', label: '10. The order contract promises a free remake or refund for failed checks or over 2% damaged seals' },
];

export interface FactoryGateResult {
  score: number;
  total: number;
  canPayDeposit: boolean;
  missingCritical: string[];
}

export function evaluateFactoryGate(checkedIds: string[]): FactoryGateResult {
  const checked = new Set(checkedIds);
  const missingCritical = FACTORY_GATE_ITEMS.filter((i) => !checked.has(i.id)).map((i) => i.label);
  const score = FACTORY_GATE_ITEMS.length - missingCritical.length;
  return {
    score,
    total: FACTORY_GATE_ITEMS.length,
    canPayDeposit: score === FACTORY_GATE_ITEMS.length,
    missingCritical,
  };
}

export type SupplierMessageKind = 'rfq' | 'verification' | 'sample' | 'negotiation';

export function buildSupplierMessage(
  kind: SupplierMessageKind,
  ctx: { brandName: string; productName: string; targetMoq: number; specs: string },
): string {
  const brand = ctx.brandName.trim() || 'Our Brand';
  const prod = ctx.productName.trim() || 'Custom Supplement Formula';
  const specs = ctx.specs.trim() || '60 veg capsules per bottle, tamper-evident induction seal';
  if (kind === 'rfq') {
    return (
      `Subject: OEM/ODM Inquiry — ${prod} (${brand})\n\n` +
      `Hello, we are sourcing a long-term manufacturing partner for ${brand} (${prod}).\n` +
      `Target specs: ${specs}.\n` +
      `Could you share EXW & DDP air/sea pricing tiers for ${ctx.targetMoq} / 1,000 / 3,000 units, standard lead time, and available custom bottle/pouch finishes?`
    );
  }
  if (kind === 'verification') {
    return (
      `Before we wire a sample fee for ${brand}, please send all 6 factory checks:\n` +
      `1. Copy of your Business License showing matching bank beneficiary company name.\n` +
      `2. License Business Scope explicitly listing "Manufacturing / Production" (not Trading).\n` +
      `3. Valid non-expired GMP / ISO 22000 / FDA-facility registration certificates.\n` +
      `4. A 20-second unedited smartphone video of your cleanroom filling line holding today's date and "${brand}".\n` +
      `5. Sample 3rd-party Batch COA + full mg active ingredient disclosure (no hidden prop blend).\n` +
      `6. Confirmation of 30% deposit / 70% balance after independent pre-shipment QC via Trade Assurance.`
    );
  }
  if (kind === 'sample') {
    return (
      `Great — for ${brand}'s Golden Sample of ${prod} (${specs}), please confirm:\n` +
      `- Full mg breakdown per serving on batch sheet + dated COA.\n` +
      `- Two sealed production-grade samples sent via DHL/FedEx: we will keep #1 as our reference Golden Sample and sign #2 with your QC manager.\n` +
      `- Include a 15-second video of taste/dissolution and inner induction seal check before shipping.`
    );
  }
  return (
    `We are excited to build a multi-year partnership between ${brand} and your team as our reorder volume scales from ${ctx.targetMoq} to 3,000+ units/month.\n` +
    `To start this pilot run cleanly: let's lock ${ctx.targetMoq} units on Trade Assurance / escrow under 30% deposit + 70% balance released only after pre-shipment QC passes against our Golden Sample.\n` +
    `Can you also apply our sample fee toward this first PO and confirm the remake clause for damaged seals?`
  );
}

export const PRELAUNCH_TEST_STEPS: { id: string; label: string }[] = [
  { id: 'mobile-speed', label: '1. Open your product page and cart on mobile data, not Wi-Fi' },
  { id: 'real-checkout', label: '2. Place a real $1 order, once with Apple Pay and once with a card' },
  { id: 'sub-toggle', label: '3. Subscribe, then skip and cancel the subscription yourself' },
  { id: 'pixel-fire', label: '4. Check that Meta and Google each count the order once, with the right amount' },
  { id: 'receipt-email', label: '5. Check that the order and tracking emails arrive, and not in spam' },
  { id: 'legal-links', label: '6. Open every footer link: shipping, refunds, terms and contact' },
];

export const LEAN_FIVE_APPS: { name: string; role: string; costRule: string }[] = [
  { name: 'Loop Subscriptions', role: 'subscriptions that buyers can skip or cancel', costRule: 'Free up to 50 subscribers' },
  { name: 'Judge.me', role: 'reviews from real buyers, with photos', costRule: '$0–$15/mo' },
  { name: 'Kaching Bundles', role: 'a lower price when people buy 2 or 3', costRule: 'check the current price' },
  { name: 'Commslayer', role: 'one inbox for customer questions', costRule: 'Low starter tier' },
  { name: 'Parcel Panel', role: 'a page where buyers follow their parcel', costRule: 'Free/low volume plan' },
];

export const POST_PURCHASE_EMAILS: { id: string; day: string; purpose: string }[] = [
  { id: 'e-d0', day: 'Day 0 (Instant)', purpose: 'Say thank you and explain what to expect in week 1 and week 4.' },
  { id: 'e-d3', day: 'Day 3–5 (Before Arrival)', purpose: 'Give 3 short tips for the best result.' },
  { id: 'e-d10', day: 'Day 7–10 (First Check-in)', purpose: 'Ask if it arrived well and offer help, before a problem becomes a payment dispute (chargeback).' },
  { id: 'e-d14', day: 'Day 14 (Mid-Cycle)', purpose: 'Remind them to keep using it, and say what is normal in week 2. Link your questions page.' },
  { id: 'e-d30', day: 'Day 30 (Review + Loyalty)', purpose: 'Ask for a Judge.me review. Add a refill reward once you have 50 loyal customers.' },
];

export function buildCreatorUtmLink(ctx: {
  storeUrl: string;
  handle: string;
  code: string;
  discountPercent: number;
}): { url: string; validUrl: boolean; commissionOk: boolean; note: string } {
  const FALLBACK_URL = 'https://yourbrand.com/products/hero';
  let parsed: URL;
  const rawUrl = ctx.storeUrl.trim();
  let validUrl = rawUrl.length > 0;
  if (!validUrl) {
    parsed = new URL(FALLBACK_URL);
  } else {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        validUrl = false;
        parsed = new URL(FALLBACK_URL);
      } else {
        parsed = u;
      }
    } catch {
      validUrl = false;
      parsed = new URL(FALLBACK_URL);
    }
  }

  const cleanHandle = ctx.handle.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'creator';
  const cleanCode = ctx.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  parsed.searchParams.set('utm_source', 'creator');
  parsed.searchParams.set('utm_medium', 'affiliate');
  parsed.searchParams.set('utm_campaign', cleanHandle);
  if (cleanCode) parsed.searchParams.set('discount', cleanCode);

  const pct = ctx.discountPercent;
  const commissionOk = pct >= 15 && pct <= 20;
  const note = !validUrl
    ? 'Enter an https:// product URL (using placeholder domain for now).'
    : commissionOk
      ? `${pct}% hits the 15–20% creator win-win sweet spot.`
      : pct < 15
        ? `${pct}% may under-motivate creators; target 15–20% net affiliate + code.`
        : `${pct}% is steep — keep creator commissions around 15–20% so CAC stays healthy.`;

  return {
    url: parsed.toString(),
    validUrl,
    commissionOk,
    note,
  };
}

/** Exports the Step 7 Pre-Launch & Retention checklist, Lean 5-App Stack, and optional Creator UTM link as Markdown. */
export function formatPrelaunchChecklistMarkdown(
  checkedLaunchIds: readonly string[],
  utm?: { url: string; note: string; code: string; discountPercent: number },
): string {
  const checked = new Set(checkedLaunchIds);
  const cleanLine = (s: string) => s.replace(/\s+/g, ' ').trim();
  const testDone = PRELAUNCH_TEST_STEPS.filter((s) => checked.has(s.id)).length;
  const emailDone = POST_PURCHASE_EMAILS.filter((e) => checked.has(e.id)).length;
  const totalSteps = PRELAUNCH_TEST_STEPS.length + POST_PURCHASE_EMAILS.length;
  const totalDone = testDone + emailDone;

  const lines = [
    `# Pre-Launch & Retention Checklist (${totalDone}/${totalSteps} done)`,
    '',
    `## 6-Step Mobile Test Order (${testDone}/${PRELAUNCH_TEST_STEPS.length})`,
    ...PRELAUNCH_TEST_STEPS.map((s) => `- [${checked.has(s.id) ? 'x' : ' '}] ${s.label}`),
    '',
    `## 5-Email Post-Purchase Retention (${emailDone}/${POST_PURCHASE_EMAILS.length})`,
    ...POST_PURCHASE_EMAILS.map((e) => `- [${checked.has(e.id) ? 'x' : ' '}] **${e.day}:** ${e.purpose}`),
    '',
    '## Lean 5-App Shopify Stack',
    ...LEAN_FIVE_APPS.map((app) => `- **${app.name}** — ${app.role} (${app.costRule})`),
  ];

  if (utm) {
    const pct = safeNum(utm.discountPercent, 0);
    lines.push(
      '',
      '## Creator Affiliate UTM Link',
      `- URL: ${cleanLine(utm.url) || '(none)'}`,
      `- Code: ${cleanLine(utm.code) || '(none)'} · Commission: ${pct}%`,
      `- Note: ${cleanLine(utm.note) || '(none)'}`,
    );
  }

  return lines.join('\n');
}

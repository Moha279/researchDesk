// Playbook Strategy Dossier, Dual-Avatar Builder & 2x2 Positioning Map (Phase 4).

import { findClaims, type ClaimHit } from './claims.ts';
import type { GapsResult, HeroRow } from './gaps.ts';

export type DeepDesireCategory = 'body' | 'appearance' | 'performance' | 'well-being';
export type AvatarRole = 'self-buyer' | 'caregiver-gift' | 'custom';
export type AwarenessStage = 1 | 2 | 3 | 4 | 5;

export interface AvatarCard {
  id: string;
  role: AvatarRole;
  label: string;
  who: string;
  painTrigger: string;
  failedPastSolutions: string;
  objection: string;
  desiredOutcome: string;
}

export interface BeliefShifts {
  categorySkepticism: string;
  pastFailure: string;
  medComparison: string;
  brandDistrust: string;
}

export const DEFAULT_BELIEF_SHIFTS: BeliefShifts = {
  categorySkepticism: '',
  pastFailure: '',
  medComparison: '',
  brandDistrust: '',
};

export interface DossierInput {
  brandName: string;
  competitorName: string;
  targetAwareness: AwarenessStage;
  surfaceDesire: string;
  deepDesireCategory: DeepDesireCategory;
  deepDesire: string;
  avatars: AvatarCard[];
  beliefShifts?: BeliefShifts;
  usp: string;
  failedSolutionsWhy: string;
  rootMechanism: string;
  positioningStatement: string;
}

export const AWARENESS_STAGE_META: Record<AwarenessStage, { name: string; launchFit: string }> = {
  1: { name: '1. Unaware', launchFit: 'Use ~10% of cold ads (curiosity stories, zero product name in line 1).' },
  2: { name: '2. Problem Aware', launchFit: '60% cold-launch core: buyer feels pain daily but has not picked a type.' },
  3: { name: '3. Solution Aware', launchFit: '30% cold-launch core: buyer wants a better root mechanism.' },
  4: { name: '4. Product Aware', launchFit: 'Retargeting / comparison traffic only (already knows similar products).' },
  5: { name: '5. Most Aware', launchFit: 'Warm email/cart-recovery offer only — too narrow for cold ad scale.' },
};

export const DEEP_DESIRE_CATEGORIES: { id: DeepDesireCategory; label: string; hint: string }[] = [
  { id: 'body', label: 'Body', hint: 'Comfort, lighter movement, physical ease' },
  { id: 'appearance', label: 'Appearance', hint: 'Clear skin, posture, looking rested & youthful' },
  { id: 'performance', label: 'Performance', hint: 'Sharp focus, stamina, finishing work strong' },
  { id: 'well-being', label: 'Well-being', hint: 'Calm mood, family patience, deep nightly recovery' },
];

export const DEFAULT_DOSSIER: DossierInput = {
  brandName: '',
  competitorName: '',
  targetAwareness: 2,
  surfaceDesire: '',
  deepDesireCategory: 'well-being',
  deepDesire: '',
  avatars: [
    {
      id: 'a1',
      role: 'self-buyer',
      label: 'Primary Self-Buyer',
      who: '',
      painTrigger: '',
      failedPastSolutions: '',
      objection: '',
      desiredOutcome: '',
    },
    {
      id: 'a2',
      role: 'caregiver-gift',
      label: 'Spouse / Caregiver / Second Angle',
      who: '',
      painTrigger: '',
      failedPastSolutions: '',
      objection: '',
      desiredOutcome: '',
    },
  ],
  beliefShifts: DEFAULT_BELIEF_SHIFTS,
  usp: '',
  failedSolutionsWhy: '',
  rootMechanism: '',
  positioningStatement: '',
};

export interface DossierCheck {
  id: 'avatars' | 'awareness' | 'desires' | 'mechanism' | 'swap-test' | 'claims';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface DossierResult {
  verdict: 'pass' | 'warn' | 'fail';
  avatarCount: number;
  swapTest: { passed: boolean; reason: string };
  blockedClaims: ClaimHit[];
  checks: DossierCheck[];
  summary: string;
}

function isAvatarFilled(a: AvatarCard): boolean {
  return Boolean(a.label.trim() && (a.who.trim() || a.painTrigger.trim() || a.desiredOutcome.trim()));
}

function runSwapTest(input: DossierInput): { passed: boolean; reason: string } {
  const statement = input.positioningStatement.trim();
  if (!statement) {
    return { passed: false, reason: 'Write a positioning statement: For [narrow audience] who [pain], [brand] gives [root mechanism] so [outcome].' };
  }
  const words = statement.split(/\s+/).filter(Boolean);
  if (words.length < 12) {
    return { passed: false, reason: 'Too short (<12 words) — add specific audience + mechanism so a rival cannot swap names in.' };
  }
  const comp = input.competitorName.trim();
  if (comp && statement.toLowerCase().includes(comp.toLowerCase())) {
    return { passed: false, reason: `Avoid naming "${comp}" inside your own positioning promise.` };
  }
  if (!input.rootMechanism.trim()) {
    return { passed: false, reason: 'Define your Root Mechanism first; without it, any competitor could paste their logo on this line.' };
  }
  return {
    passed: true,
    reason: 'Specific audience + root mechanism passes the Brand-Name Swap Test.',
  };
}

export function evaluateDossier(input: DossierInput): DossierResult {
  const filledAvatars = input.avatars.filter(isAvatarFilled);
  const avatarCount = filledAvatars.length;
  const swapTest = runSwapTest(input);
  const copyText = [
    input.usp,
    input.failedSolutionsWhy,
    input.rootMechanism,
    input.positioningStatement,
    ...Object.values(input.beliefShifts ?? {}),
  ].join('\n');
  const blockedClaims = findClaims(copyText, { health: true });
  const redClaims = blockedClaims.filter((c) => c.rule.level === 'red');
  const amberClaims = blockedClaims.filter((c) => c.rule.level === 'amber');

  const awarenessStatus: 'pass' | 'warn' = input.targetAwareness === 2 || input.targetAwareness === 3 ? 'pass' : 'warn';
  const desiresOk = Boolean(input.surfaceDesire.trim() && input.deepDesire.trim());
  const mechOk = Boolean(input.usp.trim() && input.failedSolutionsWhy.trim() && input.rootMechanism.trim());

  const checks: DossierCheck[] = [
    {
      id: 'avatars',
      label: 'Dual-Avatar Cards (>=2)',
      status: avatarCount >= 2 ? 'pass' : 'fail',
      detail:
        avatarCount >= 2
          ? `${avatarCount} distinct buyer personas filled (ready for multi-angle ad creative).`
          : `Only ${avatarCount}/2 avatars filled — add both Self-Buyer and Partner/2nd Buyer angles.`,
    },
    {
      id: 'awareness',
      label: 'Cold Awareness Stage (2–3)',
      status: awarenessStatus,
      detail: AWARENESS_STAGE_META[input.targetAwareness].launchFit,
    },
    {
      id: 'desires',
      label: 'Surface vs. Deep Emotional Desire',
      status: desiresOk ? 'pass' : input.surfaceDesire.trim() || input.deepDesire.trim() ? 'warn' : 'fail',
      detail: desiresOk
        ? `Anchored in ${input.deepDesireCategory} emotion, not just surface features.`
        : 'Fill both the surface want and the deeper emotional relief underneath it.',
    },
    {
      id: 'mechanism',
      label: 'USP -> Failed Solutions -> Root Mechanism',
      status: mechOk ? 'pass' : input.rootMechanism.trim() ? 'warn' : 'fail',
      detail: mechOk
        ? 'Full belief-shift chain ready to educate Stage 2-3 buyers.'
        : 'Explain why old solutions failed before introducing your unique root mechanism.',
    },
    {
      id: 'swap-test',
      label: 'Brand-Name Swap Test',
      status: swapTest.passed ? 'pass' : 'fail',
      detail: swapTest.reason,
    },
    {
      id: 'claims',
      label: 'Ad-Policy Claim Scan',
      status: redClaims.length > 0 ? 'fail' : amberClaims.length > 0 ? 'warn' : 'pass',
      detail:
        redClaims.length > 0
          ? `Red ban wording found: ${redClaims.map((c) => c.match).join(', ')}.`
          : amberClaims.length > 0
            ? `Needs proof wording: ${amberClaims.map((c) => c.match).join(', ')}.`
            : 'Mechanism and positioning wording look policy-safe.',
    },
  ];

  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  const verdict: 'pass' | 'warn' | 'fail' = fails > 0 ? 'fail' : warns > 0 ? 'warn' : 'pass';
  const summary =
    verdict === 'pass'
      ? 'Strategy Dossier complete: 2+ avatars, clear mechanism chain, clean swap test & cold awareness fit.'
      : verdict === 'warn'
        ? 'Dossier usable, with cautions: tighten awareness stage or soft-proof wording before launching cold ads.'
        : 'Dossier incomplete or risky: fix failed checks before writing scripts or landing copy.';

  return { verdict, avatarCount, swapTest, blockedClaims, checks, summary };
}

export type PositioningQuadrant =
  | 'high-trust-fair-price'
  | 'premium-authority'
  | 'budget-commodity'
  | 'overpriced-weak';

export interface PositioningPoint {
  domain: string;
  shopName: string;
  title: string;
  mine: boolean;
  priceUsd: number;
  trustScore: number;
  reviewsCount: number;
  quadrant: PositioningQuadrant;
}

export interface UnreadOfferStore {
  domain: string;
  shopName: string;
}

export interface PositioningMap {
  points: PositioningPoint[];
  medianPriceUsd: number;
  trustCutoff: number;
  openOpportunity: string;
  unreadNote: string | null;
  unreadStores: UnreadOfferStore[];
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function trustScoreOf(h: HeroRow): number {
  const reviewCount = h.reviews?.count ?? 0;
  // Log scale from 0 -> 0 up to 5000+ -> 55 pts
  const reviewPts = reviewCount > 0 ? Math.min(55, Math.round(Math.log10(reviewCount + 1) * 15)) : 0;
  const offerPts =
    (h.offers.bundle ? 10 : 0) +
    (h.offers.subscription !== null ? 10 : 0) +
    (h.offers.guarantee !== null ? 10 : 0);
  const momentumPts = h.momentum !== null ? Math.round((Math.min(100, Math.max(0, h.momentum)) / 100) * 15) : 0;
  return Math.min(100, reviewPts + offerPts + momentumPts);
}

export interface DossierExample {
  id: string;
  label: string;
  dossier: DossierInput;
}

/** Pre-filled passing Strategy Dossiers modeled cleanly on Playbook positioning & dual avatars. */
export const DOSSIER_EXAMPLES: DossierExample[] = [
  {
    id: 'sleep-complex',
    label: 'RestRoot · Sleep Complex',
    dossier: {
      brandName: 'RestRoot',
      competitorName: 'Generic Melatonin Gummies',
      targetAwareness: 2,
      surfaceDesire: 'Drift off quickly and stay asleep without morning heaviness',
      deepDesireCategory: 'well-being',
      deepDesire: 'Wake up patient, sharp, and present for family mornings instead of foggy',
      avatars: [
        {
          id: 'a1',
          role: 'self-buyer',
          label: 'Overworked Parent (34-52)',
          who: 'Working parent whose mind races at 2–3 AM after late screen hours',
          painTrigger: 'Waking mid-night and dragging through morning routines',
          failedPastSolutions: 'High-dose melatonin spikes and chalky teas that fade at 3 AM',
          objection: 'Will capsules leave me groggy before morning commute?',
          desiredOutcome: 'Steady overnight calm and clear morning energy',
        },
        {
          id: 'a2',
          role: 'caregiver-gift',
          label: 'Spouse Buying Quiet Nights',
          who: 'Partner disturbed by constant tossing and nightstand water checks',
          painTrigger: 'Both partners losing rest every workweek',
          failedPastSolutions: 'White noise apps and essential oil sprays',
          objection: 'Will a partner stick with taking two capsules nightly?',
          desiredOutcome: 'Peaceful dark hours and happier weekday mornings together',
        },
      ],
      beliefShifts: {
        categorySkepticism: 'Batch third-party COA lookup shows exact elementally dosed chelated magnesium.',
        pastFailure: 'Cheap magnesium oxide poorly absorbs; chelated glycinate + taurate absorb gently.',
        medComparison: 'Evening mineral & amino routine alongside regular clinician guidance.',
        brandDistrust: 'Open certificate of analysis plus sixty-day empty-bottle money-back promise.',
      },
      usp: 'Melatonin-free dual chelated magnesium paired with calm-focus amino botanicals',
      failedSolutionsWhy: 'Fast-release melatonin spikes receptors early and drops before dawn.',
      rootMechanism: 'Sustained chelated mineral absorption quiets restless neural firing across every evening cycle.',
      positioningStatement:
        'For overtired parents burnt out by three-AM wakeups, RestRoot delivers sustained chelated magnesium calm without melatonin fog so mornings start crisp.',
    },
  },
  {
    id: 'pet-mobility',
    label: 'StridePaws · Senior Dog Chews',
    dossier: {
      brandName: 'StridePaws',
      competitorName: 'Bulk Joint Tablets',
      targetAwareness: 3,
      surfaceDesire: 'Help aging dogs climb porch steps comfortably on daily walks',
      deepDesireCategory: 'well-being',
      deepDesire: 'Preserve playful extra years together without watching a best friend slow down early',
      avatars: [
        {
          id: 'a1',
          role: 'self-buyer',
          label: 'Devoted Dog Owner (35-60)',
          who: 'Owner of a medium or large dog aged 7+ stiffening after naps',
          painTrigger: 'Hearing claws hesitate on hardwood stairs every morning',
          failedPastSolutions: 'Hard chalky pills spit out even inside peanut butter',
          objection: 'My picky retriever spits out supplements and refuses fishy chews',
          desiredOutcome: 'Smooth playful strides down the driveway every afternoon',
        },
        {
          id: 'a2',
          role: 'caregiver-gift',
          label: 'Active Family Household',
          who: 'Family wanting weekend trail loops with their longtime family dog',
          painTrigger: 'Having to cut short Saturday park walks early',
          failedPastSolutions: 'Low-dose powder toppers left sitting at the bottom of the bowl',
          objection: 'Is a daily chew clean enough for sensitive stomachs?',
          desiredOutcome: 'Happy tail wags from backyard fetch without tummy upset',
        },
      ],
      beliefShifts: {
        categorySkepticism: 'Published purity lot tests verify full active glucosamine, MSM, and green-lipped mussel mg.',
        pastFailure: 'High-heat extruded treats degrade active collagen; cold-pressed soft bites lock potency.',
        medComparison: 'Daily cartilage cushion support paired with routine annual vet wellness visits.',
        brandDistrust: 'Cold-pressed duck-broth aroma taste guarantee or full sixty-day refund.',
      },
      usp: 'Cold-pressed soft duck-broth bites packing therapeutic glucosamine + green-lipped mussel',
      failedSolutionsWhy: 'High-heat baked treats cook off delicate joint nutrients and taste bitter.',
      rootMechanism: 'Low-temperature cold pressing keeps glycosaminoglycans intact while lubricating aging cartilage fluid.',
      positioningStatement:
        'For devoted senior-dog owners tired of spit-out tablets, StridePaws cold-presses intact green-lipped mussel and collagen into irresistible morning bites.',
    },
  },
];

/** Deep copy helper so loading a Dossier example never mutates module constants. */
export function cloneDossier(input: DossierInput): DossierInput {
  return {
    ...input,
    avatars: input.avatars.map((a) => ({ ...a })),
    beliefShifts: { ...(input.beliefShifts ?? DEFAULT_BELIEF_SHIFTS) },
  };
}

/** Structural comparison of two dossiers (used to guard unsaved edits before loading presets/clearing). */
export function sameDossier(a: DossierInput, b: DossierInput): boolean {
  const sa = a.beliefShifts ?? DEFAULT_BELIEF_SHIFTS;
  const sb = b.beliefShifts ?? DEFAULT_BELIEF_SHIFTS;
  return (
    a.brandName === b.brandName &&
    a.competitorName === b.competitorName &&
    a.targetAwareness === b.targetAwareness &&
    a.surfaceDesire === b.surfaceDesire &&
    a.deepDesireCategory === b.deepDesireCategory &&
    a.deepDesire === b.deepDesire &&
    a.usp === b.usp &&
    a.failedSolutionsWhy === b.failedSolutionsWhy &&
    a.rootMechanism === b.rootMechanism &&
    a.positioningStatement === b.positioningStatement &&
    sa.categorySkepticism === sb.categorySkepticism &&
    sa.pastFailure === sb.pastFailure &&
    sa.medComparison === sb.medComparison &&
    sa.brandDistrust === sb.brandDistrust &&
    a.avatars.length === b.avatars.length &&
    a.avatars.every(
      (av, i) =>
        av.role === b.avatars[i]?.role &&
        av.label === b.avatars[i]?.label &&
        av.who === b.avatars[i]?.who &&
        av.painTrigger === b.avatars[i]?.painTrigger &&
        av.failedPastSolutions === b.avatars[i]?.failedPastSolutions &&
        av.objection === b.avatars[i]?.objection &&
        av.desiredOutcome === b.avatars[i]?.desiredOutcome,
    )
  );
}

/** Export a clean Markdown brief for Strategy Dossier + 4-Belief Shifts + Swap Test scorecard. */
export function formatDossierMarkdown(input: DossierInput): string {
  const ev = evaluateDossier(input);
  const shifts = input.beliefShifts ?? DEFAULT_BELIEF_SHIFTS;
  const val = (s: string) => s.replace(/\s+/g, ' ').trim() || '(not set)';

  const avatarLines = input.avatars.flatMap((a, idx) => [
    `### ${idx + 1}. ${val(a.label)} (${a.role})`,
    `- **Who:** ${val(a.who)}`,
    `- **Daily Pain Trigger:** ${val(a.painTrigger)}`,
    `- **Failed Past Solutions:** ${val(a.failedPastSolutions)}`,
    `- **Top Objection:** ${val(a.objection)}`,
    `- **Desired Outcome:** ${val(a.desiredOutcome)}`,
  ]);

  const checkLines = ev.checks.map(
    (ch) => `- [${ch.status.toUpperCase()}] **${ch.label}:** ${ch.detail}`,
  );

  return [
    `# Brand Strategy Dossier — ${input.brandName.trim() || '(Untitled Brand)'}`,
    `Verdict: ${ev.verdict.toUpperCase()} | Swap Test: ${ev.swapTest.passed ? 'PASS' : 'FAIL'} | Target Awareness: ${AWARENESS_STAGE_META[input.targetAwareness].name}`,
    `Main Competitor (Swap Test): ${val(input.competitorName)}`,
    '',
    '## Desires & Mechanism',
    `- **Surface Desire:** ${val(input.surfaceDesire)}`,
    `- **Deep Emotional Desire (${input.deepDesireCategory}):** ${val(input.deepDesire)}`,
    `- **1. USP:** ${val(input.usp)}`,
    `- **2. Why Past Solutions Failed:** ${val(input.failedSolutionsWhy)}`,
    `- **3. Logical Root Mechanism:** ${val(input.rootMechanism)}`,
    `- **Positioning Statement:** ${val(input.positioningStatement)}`,
    '',
    '## Buyer Avatars',
    ...avatarLines,
    '',
    '## 4-Belief Shift Matrix',
    `- **1. Category Skepticism:** ${val(shifts.categorySkepticism)}`,
    `- **2. Failed Past Attempts:** ${val(shifts.pastFailure)}`,
    `- **3. Medication / Clinician Companion:** ${val(shifts.medComparison)}`,
    `- **4. Brand Distrust:** ${val(shifts.brandDistrust)}`,
    '',
    '## Readiness Checks',
    ...checkLines,
  ].join('\n');
}

export function buildPositioningMap(gaps: GapsResult): PositioningMap {
  const allHeroes = [...(gaps.mine ? [gaps.mine] : []), ...gaps.heroes];
  const seen = new Set<string>();
  const priced = allHeroes.filter((h) => {
    if (h.priceUsd === null || seen.has(h.domain)) return false;
    seen.add(h.domain);
    return true;
  });

  if (priced.length === 0) {
    return {
      points: [],
      medianPriceUsd: 0,
      trustCutoff: 50,
      openOpportunity: 'No store here has a main product with a price in dollars, so prices cannot be compared yet.',
      unreadNote: null,
      unreadStores: [],
    };
  }

  const medianPriceUsd = median(priced.map((h) => h.priceUsd!));
  const trustCutoff = 50;

  const points: PositioningPoint[] = priced.map((h) => {
    const priceUsd = h.priceUsd!;
    const trustScore = trustScoreOf(h);
    const highTrust = trustScore >= trustCutoff;
    const fairPrice = priceUsd <= medianPriceUsd;
    const quadrant: PositioningQuadrant =
      highTrust && fairPrice
        ? 'high-trust-fair-price'
        : highTrust
          ? 'premium-authority'
          : fairPrice
            ? 'budget-commodity'
            : 'overpriced-weak';

    return {
      domain: h.domain,
      shopName: h.shopName,
      title: h.title,
      mine: h.mine,
      priceUsd,
      trustScore,
      reviewsCount: h.reviews?.count ?? 0,
      quadrant,
    };
  });

  // The headline is about competitors. An unread offer adds no trust points, so a low score there proves nothing yet.
  const rivals = points.filter((p) => !p.mine);
  const offersRead = new Set(priced.filter((h) => h.offers.read).map((h) => h.domain));
  const sweetCount = rivals.filter((p) => p.quadrant === 'high-trust-fair-price').length;
  const weakExpensiveCount = rivals.filter((p) => p.quadrant === 'overpriced-weak' && offersRead.has(p.domain)).length;
  const unclear = rivals.filter((p) => p.quadrant === 'budget-commodity' && !offersRead.has(p.domain));
  const unreadStores: UnreadOfferStore[] =
    rivals.length > 0 && sweetCount === 0
      ? unclear.map((p) => ({ domain: p.domain, shopName: p.shopName }))
      : [];
  const unreadNote =
    unreadStores.length === 1
      ? `We have not read the offers of ${unreadStores[0]!.shopName} yet.`
      : unreadStores.length === 2
      ? `We have not read the offers of ${unreadStores[0]!.shopName} and ${unreadStores[1]!.shopName} yet.`
      : unreadStores.length >= 3
      ? `We have not read the offers of ${unreadStores.length} stores yet.`
      : null;
  const openOpportunity =
    rivals.length === 0
      ? 'Only your own store has a price in dollars here. Look up competitors to compare.'
      : unreadStores.length > 0
      ? 'Possible gap so far: no store we have fully read shows high trust at a fair price.'
      : sweetCount === 0
      ? `Nobody offers high trust at a fair price yet ($${medianPriceUsd.toFixed(0)} or less, with verified reviews and strong offers). Stores that charge more with weak proof: ${weakExpensiveCount}.`
      : `Stores that already offer high trust at a fair price: ${sweetCount}. Explain better why your product works, or beat the stores that charge more with weak proof (${weakExpensiveCount}).`;

  return { points, medianPriceUsd, trustCutoff, openOpportunity, unreadNote, unreadStores };
}

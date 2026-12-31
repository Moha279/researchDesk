// Playbook Hero Product Validator + 9-Block PDP Audit (Phase 3).
// Pure logic only; keeps TEARDOWN_ITEMS untouched at 14.

import { findClaims, type ClaimHit } from './claims.ts';
import type { Teardown, TeardownItemId } from './teardown.ts';

export type ProductForm = 'capsule' | 'softgel' | 'gummy' | 'powder' | 'liquid' | 'chew' | 'topical' | 'device';
export type GateStatus = 'pass' | 'warn' | 'fail';

export const PRODUCT_FORMS: { id: ProductForm; label: string; consumable: boolean }[] = [
  { id: 'capsule', label: 'Capsule / Tablet', consumable: true },
  { id: 'softgel', label: 'Softgel', consumable: true },
  { id: 'gummy', label: 'Gummy', consumable: true },
  { id: 'powder', label: 'Powder / Drink Mix', consumable: true },
  { id: 'liquid', label: 'Liquid / Drops', consumable: true },
  { id: 'chew', label: 'Chew (Human / Pet)', consumable: true },
  { id: 'topical', label: 'Topical Cream / Serum', consumable: true },
  { id: 'device', label: 'Device / Tool (1-time buy)', consumable: false },
];

export interface HeroCandidateInput {
  name: string;
  form: ProductForm;
  cycleDays: number;
  ingredientCount: number;
  nonSeasonal: boolean;
  copyAndClaims: string;
  sophisticationLevel: 1 | 2 | 3 | 4 | 5;
  metaAdsCount: number;
  amazonRating: number;
  usSharePercent: number;
}

export const DEFAULT_HERO_CANDIDATE: HeroCandidateInput = {
  name: 'New product idea',
  form: 'capsule',
  cycleDays: 30,
  ingredientCount: 4,
  nonSeasonal: true,
  copyAndClaims: 'Daily vitality support blend',
  sophisticationLevel: 3,
  metaAdsCount: 120,
  amazonRating: 4.4,
  usSharePercent: 85,
};

export interface HeroGateCheck {
  id: 'form' | 'cycle' | 'blend' | 'seasonal' | 'claims' | 'sophistication' | 'meta-ads' | 'amazon-rating';
  label: string;
  status: GateStatus;
  detail: string;
}

export interface HeroCandidateResult {
  verdict: GateStatus;
  score: number;
  geoArbitrage: boolean;
  summary: string;
  blockedClaims: ClaimHit[];
  checks: HeroGateCheck[];
}

export function evaluateHeroCandidate(input: HeroCandidateInput): HeroCandidateResult {
  const formMeta = PRODUCT_FORMS.find((f) => f.id === input.form) ?? PRODUCT_FORMS[0];
  const blockedClaims = findClaims(input.copyAndClaims, { health: true });
  const redClaims = blockedClaims.filter((c) => c.rule.level === 'red');
  const amberClaims = blockedClaims.filter((c) => c.rule.level === 'amber');

  const checks: HeroGateCheck[] = [
    {
      id: 'form',
      label: 'Used up and bought again',
      status: formMeta.consumable ? 'pass' : 'fail',
      detail: formMeta.consumable
        ? `${formMeta.label} gets used up and bought again.`
        : 'Tools sell once and rarely bring repeat orders.',
    },
    {
      id: 'cycle',
      label: '30 / 60 / 90-day refill',
      status: [30, 60, 90].includes(input.cycleDays)
        ? 'pass'
        : input.cycleDays >= 14 && input.cycleDays <= 120
          ? 'warn'
          : 'fail',
      detail:
        input.cycleDays > 0
          ? `${input.cycleDays}-day refill matches steady repeat orders.`
          : 'No refill cycle — hard to build repeat orders.',
    },
    {
      id: 'blend',
      label: '3 or more active ingredients',
      status: input.ingredientCount >= 3 ? 'pass' : input.ingredientCount === 2 ? 'warn' : 'fail',
      detail:
        input.ingredientCount >= 2
          ? `${input.ingredientCount} active ingredients make copycat price wars harder.`
          : 'Single-ingredient item: easy to undercut on Amazon.',
    },
    {
      id: 'seasonal',
      label: 'Year-round demand',
      status: input.nonSeasonal ? 'pass' : 'fail',
      detail: input.nonSeasonal ? 'All-year demand keeps ad costs steady.' : 'Seasonal spikes break repeat orders.',
    },
    {
      id: 'claims',
      label: 'Safe ad wording',
      status: redClaims.length > 0 ? 'fail' : amberClaims.length > 0 ? 'warn' : 'pass',
      detail:
        redClaims.length > 0
          ? `Red ban risk: ${redClaims.map((c) => c.match).join(', ')}.`
          : amberClaims.length > 0
            ? `Needs proof or softer phrasing: ${amberClaims.map((c) => c.match).join(', ')}.`
            : 'No banned medical, hormone, or GLP-1 triggers found.',
    },
    {
      id: 'sophistication',
      label: 'Market crowd level (3–4)',
      status:
        input.sophisticationLevel >= 3 && input.sophisticationLevel <= 4
          ? 'pass'
          : input.sophisticationLevel === 2
            ? 'warn'
            : 'fail',
      detail:
        input.sophisticationLevel >= 2 && input.sophisticationLevel <= 4
          ? `Level ${input.sophisticationLevel}: room to stand out with how it works and your offer.`
          : input.sophisticationLevel === 1
            ? 'Level 1 markets need heavy explaining first.'
            : 'Level 5 crowded market — skeptical buyers and high ad cost per sale.',
    },
    {
      id: 'meta-ads',
      label: '100 or more active Meta ads',
      status: input.metaAdsCount >= 100 ? 'pass' : input.metaAdsCount >= 50 ? 'warn' : 'fail',
      detail:
        input.metaAdsCount >= 100
          ? `${input.metaAdsCount} active ads confirm buyers spend money here.`
          : input.metaAdsCount >= 50
            ? `${input.metaAdsCount} active ads — moderate proof; check 1st-page Amazon demand.`
            : `Only ${input.metaAdsCount} active ads — weak proven paid demand (<50).`,
    },
    {
      id: 'amazon-rating',
      label: 'Review score 4.2★ or more',
      status: input.amazonRating >= 4.2 ? 'pass' : input.amazonRating >= 4.0 ? 'warn' : 'fail',
      detail:
        input.amazonRating >= 4.0
          ? `${input.amazonRating.toFixed(1)}★ shows people like the outcome; read 3★ reviews for gaps.`
          : `${input.amazonRating.toFixed(1)}★ (<4.0★) signals real product or quality complaints.`,
    },
  ];

  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  const rawPoints = checks.reduce((sum, c) => sum + (c.status === 'pass' ? 12.5 : c.status === 'warn' ? 6.5 : 0), 0);
  const score = Math.round(redClaims.length > 0 ? Math.min(rawPoints, 35) : rawPoints);
  const verdict: GateStatus = fails > 0 ? 'fail' : warns > 0 ? 'warn' : 'pass';
  const geoArbitrage = input.usSharePercent >= 85;

  const summary =
    verdict === 'pass'
      ? `Strong product idea (${score}/100)${geoArbitrage ? ' · US >=85%: room to launch in UK/CA/AU/NZ with less competition.' : '.'}`
      : verdict === 'warn'
        ? `Check closer (${score}/100): tighten ${checks.filter((c) => c.status === 'warn').map((c) => c.label).join(', ')} before sourcing.`
        : `Fix or skip (${score}/100): fails ${checks.filter((c) => c.status === 'fail').map((c) => c.label).join(', ')}.`;

  return { verdict, score, geoArbitrage, summary, blockedClaims, checks };
}

export interface HeroCandidatePreset {
  id: string;
  label: string;
  candidate: HeroCandidateInput;
}

/** 3 benchmark products illustrating Pass, Caution, and Banned Trap decisions. */
export const HERO_CANDIDATE_PRESETS: HeroCandidatePreset[] = [
  {
    id: 'pass-sleep',
    label: 'Good · Sleep Mineral Complex',
    candidate: {
      name: 'Sleep Mineral Complex',
      form: 'capsule',
      cycleDays: 30,
      ingredientCount: 4,
      nonSeasonal: true,
      copyAndClaims: 'Gentle evening magnesium and calming botanicals for nightly rest.',
      sophisticationLevel: 3,
      metaAdsCount: 185,
      amazonRating: 4.5,
      usSharePercent: 88,
    },
  },
  {
    id: 'warn-gummy',
    label: 'Check · 2-Ingredient Gummy',
    candidate: {
      name: '2-Ingredient Energy Gummy',
      form: 'gummy',
      cycleDays: 45,
      ingredientCount: 2,
      nonSeasonal: true,
      copyAndClaims: 'Daily vitality gummy with B12 and ashwagandha.',
      sophisticationLevel: 2,
      metaAdsCount: 75,
      amazonRating: 4.1,
      usSharePercent: 60,
    },
  },
  {
    id: 'fail-trap',
    label: 'Fix · GLP-1 Gadget Trap',
    candidate: {
      name: 'GLP-1 Slimming Device',
      form: 'device',
      cycleDays: 0,
      ingredientCount: 1,
      nonSeasonal: false,
      copyAndClaims: 'Natural Ozempic GLP-1 cure that reverses aging.',
      sophisticationLevel: 5,
      metaAdsCount: 22,
      amazonRating: 3.6,
      usSharePercent: 40,
    },
  },
];

export function sameHeroCandidate(a: HeroCandidateInput, b: HeroCandidateInput): boolean {
  return (
    a.name === b.name &&
    a.form === b.form &&
    a.cycleDays === b.cycleDays &&
    a.ingredientCount === b.ingredientCount &&
    a.nonSeasonal === b.nonSeasonal &&
    a.copyAndClaims === b.copyAndClaims &&
    a.sophisticationLevel === b.sophisticationLevel &&
    a.metaAdsCount === b.metaAdsCount &&
    a.amazonRating === b.amazonRating &&
    a.usSharePercent === b.usSharePercent
  );
}

export interface RankedHeroCandidate {
  id: string;
  candidate: HeroCandidateInput;
  result: HeroCandidateResult;
  rank: number;
}

const VERDICT_RANK: Record<GateStatus, number> = { pass: 2, warn: 1, fail: 0 };

/** Rank hero candidates deterministically: PASS > WARN > FAIL, higher score, Geo-Arbitrage, then Meta ads count. */
export function rankHeroCandidates(
  entries: { id: string; candidate: HeroCandidateInput }[],
): RankedHeroCandidate[] {
  const scored = entries.map((e, origIdx) => ({
    id: e.id,
    candidate: e.candidate,
    result: evaluateHeroCandidate(e.candidate),
    origIdx,
  }));
  scored.sort((a, b) => {
    const vd = VERDICT_RANK[b.result.verdict] - VERDICT_RANK[a.result.verdict];
    if (vd !== 0) return vd;
    if (b.result.score !== a.result.score) return b.result.score - a.result.score;
    const ga = Number(b.result.geoArbitrage) - Number(a.result.geoArbitrage);
    if (ga !== 0) return ga;
    if (b.candidate.metaAdsCount !== a.candidate.metaAdsCount) return b.candidate.metaAdsCount - a.candidate.metaAdsCount;
    return a.origIdx - b.origIdx;
  });
  return scored.map((item, idx) => ({
    id: item.id,
    candidate: item.candidate,
    result: item.result,
    rank: idx + 1,
  }));
}

/** Export a clean Markdown comparison scorecard for all saved Hero Product Validator candidates. */
export function formatHeroScorecardMarkdown(entries: { id: string; candidate: HeroCandidateInput }[]): string {
  if (entries.length === 0) return 'No hero candidates yet.';
  const ranked = rankHeroCandidates(entries);
  const clean = (s: string, fallback = '') => s.replace(/\s+/g, ' ').trim() || fallback;

  const rankingLines = ranked.map((r) => {
    const geo = r.result.geoArbitrage ? ' · Geo-Arbitrage Ready' : '';
    return `- #${r.rank} **${clean(r.candidate.name, '(unnamed candidate)')}** — ${r.result.verdict.toUpperCase()} (${r.result.score}/100) · ${r.candidate.form}, ${r.candidate.cycleDays}d cycle, ${r.candidate.ingredientCount} ingredients, ${r.candidate.metaAdsCount} Meta ads${geo}`;
  });

  const top = ranked[0]!;
  const checkLines = top.result.checks.map(
    (ch) => `- [${ch.status.toUpperCase()}] **${ch.label}:** ${clean(ch.detail)}`,
  );
  const claimLines =
    top.result.blockedClaims.length > 0
      ? [
          '',
          '### Blocked / Risky Claims on #1 Candidate',
          ...top.result.blockedClaims.map(
            (c) => `- [${c.rule.level === 'red' ? 'AD BAN RISK' : 'NEEDS PROOF'}] "${clean(c.match)}" — ${clean(c.rule.why)}`,
          ),
        ]
      : [];

  return [
    `# Hero Product Validator Scorecard (${ranked.length} candidate${ranked.length === 1 ? '' : 's'})`,
    '',
    '## Ranked Candidates',
    ...rankingLines,
    '',
    `## Top Candidate 8-Check Breakdown (#1: ${clean(top.candidate.name, '(unnamed candidate)')})`,
    ...checkLines,
    ...claimLines,
  ].join('\n');
}

export type PdpBlockId =
  | 'promise'
  | 'benefits'
  | 'timeline'
  | 'comparison'
  | 'daily-cost'
  | 'lab-authority'
  | 'reviews'
  | 'offer'
  | 'trust-faq';

export interface PdpBlockAudit {
  id: PdpBlockId;
  order: number;
  label: string;
  status: 'found' | 'maybe' | 'missing';
  tip: string;
}

export interface NinePdpAudit {
  blocks: PdpBlockAudit[];
  passedCount: number;
  threeWeakestToBeat: { id: PdpBlockId; label: string; angle: string }[];
}

function collectCorpus(t: Teardown): string {
  const parts: string[] = [];
  if (t.title) parts.push(t.title);
  for (const item of t.items) {
    for (const q of item.quotes) parts.push(q.text);
  }
  for (const c of t.claims ?? []) parts.push(c.text);
  for (const s of t.inside?.specs ?? []) parts.push(`${s.key} ${s.value}`);
  return parts.join('\n');
}

function itemStatus(t: Teardown, ids: TeardownItemId[]): 'found' | 'maybe' | 'missing' {
  const relevant = t.items.filter((i) => ids.includes(i.id));
  if (relevant.some((i) => i.status === 'found')) return 'found';
  if (relevant.some((i) => i.status === 'maybe')) return 'maybe';
  return 'missing';
}

export function auditNinePdpBlocks(t: Teardown): NinePdpAudit {
  const corpus = collectCorpus(t);

  const hasTimeline = /\b(?:week\s*[1-9]|day\s*(?:1|7|14|30|60|90)|month\s*[1-3]|within\s+\d+\s+(?:days?|weeks?))\b/i.test(corpus);
  const hasComparison = /\b(?:us\s+vs\.?\s+them|vs\.?\s+(?:other|leading|ordinary|cheap)|unlike\s+(?:most|other|cheap|ordinary|leading|brands?|pills?|powders?|capsules?|gummies)|comparison)\b/i.test(corpus);
  const hasDailyCost = /(?:\$\s?\d+(?:\.\d+)?\s*(?:\/|\bper\s+|a\s+)day\b|\bper\s+serving\b|\bcents?\s+a\s+day\b)/i.test(corpus);
  const hasLabAuthority = /\b(?:coa|certificate of analysis|third[- ]party|3rd[- ]party|iso\s*17025|lab[- ]tested|dr\.?\s+[a-z]{2,}|doctor|phd|formulated)\b/i.test(corpus);

  const blocks: PdpBlockAudit[] = [
    {
      id: 'promise',
      order: 1,
      label: '1. Above-the-Fold Hero Promise',
      status: itemStatus(t, ['headline']),
      tip: 'Clear outcome + who it is for + key mechanism above the fold.',
    },
    {
      id: 'benefits',
      order: 2,
      label: '2. Sensory & Emotional Benefits',
      status: itemStatus(t, ['benefits']),
      tip: 'Translate ingredients into felt results, not dry label specs.',
    },
    {
      id: 'timeline',
      order: 3,
      label: '3. Results Timeline (Week 1 -> Day 30+)',
      status: hasTimeline ? 'found' : 'missing',
      tip: 'Show realistic checkpoints (Week 1, Week 4, Day 90) so buyers stay subscribed.',
    },
    {
      id: 'comparison',
      order: 4,
      label: '4. Us vs. Them & Root Mechanism',
      status: hasComparison ? 'found' : 'missing',
      tip: 'Contrast your mechanism against what they tried before and failed with.',
    },
    {
      id: 'daily-cost',
      order: 5,
      label: '5. Daily Cost Anchor ($X/day)',
      status: hasDailyCost ? 'found' : 'missing',
      tip: 'Reframe $40-$80 bottle price as ~$1.13/day (less than coffee).',
    },
    {
      id: 'lab-authority',
      order: 6,
      label: '6. Lab / COA / Expert Authority',
      status: hasLabAuthority ? 'found' : itemStatus(t, ['studies', 'certificates']),
      tip: 'Show batch COA, GMP badge, and transparent active doses — never hidden prop blends.',
    },
    {
      id: 'reviews',
      order: 7,
      label: '7. Verified Review Widget',
      status: itemStatus(t, ['reviews']),
      tip: 'Real verified reviews sorted by outcomes & personas, not unverified stars.',
    },
    {
      id: 'offer',
      order: 8,
      label: '8. Offer Architecture (Bundles + Sub)',
      status:
        t.items.some((i) => i.id === 'bundles' && i.status === 'found') &&
        t.items.some((i) => i.id === 'subscription' && i.status === 'found')
          ? 'found'
          : itemStatus(t, ['bundles', 'subscription', 'freebies']) === 'missing'
            ? 'missing'
            : 'maybe',
      tip: 'Anchor 1u/2u/3u tiers with 65-75% margin and default Subscribe & Save.',
    },
    {
      id: 'trust-faq',
      order: 9,
      label: '9. Guarantee, Returns & Objection FAQ',
      status:
        t.items.some((i) => i.id === 'guarantee' && i.status === 'found') &&
        t.items.some((i) => i.id === 'faq' && i.status === 'found')
          ? 'found'
          : itemStatus(t, ['guarantee', 'returns', 'faq']) === 'missing'
            ? 'missing'
            : 'maybe',
      tip: '30-60d clear guarantee + FAQ handling taste, meds, shipping, cancel anytime.',
    },
  ];

  // Prioritize highest-leverage gaps first when missing/maybe
  const priority: { id: PdpBlockId; angle: string }[] = [
    { id: 'offer', angle: 'Beat weak tiers with a clear 1/2/3-pack Subscribe & Save default + free gift.' },
    { id: 'comparison', angle: 'Add a simple Us vs. Them table showing why past solutions failed.' },
    { id: 'timeline', angle: 'Add a Week 1 / Week 4 / Day 90 timeline to boost first-order belief & retention.' },
    { id: 'lab-authority', angle: 'Publish batch COA, clinical rationale, and transparent doses.' },
    { id: 'daily-cost', angle: 'Show daily cost anchor ($X/day vs coffee) next to the price.' },
    { id: 'reviews', angle: 'Connect verified Judge.me/Okendo reviews tagged by customer persona.' },
    { id: 'trust-faq', angle: 'Add a friction-free guarantee + cancel-anytime & safety FAQ.' },
    { id: 'benefits', angle: 'Rewrite dry specs into emotional benefits mapped to top customer desires.' },
    { id: 'promise', angle: 'Sharpen the hero headline with specific audience + mechanism + timeline.' },
  ];

  const byId = new Map(blocks.map((b) => [b.id, b]));
  const weak: { id: PdpBlockId; label: string; angle: string }[] = [];
  for (const p of priority) {
    const b = byId.get(p.id);
    if (b && b.status !== 'found') {
      weak.push({ id: b.id, label: b.label, angle: p.angle });
      if (weak.length === 3) break;
    }
  }
  while (weak.length < 3) {
    const next = priority.find((p) => !weak.some((w) => w.id === p.id));
    if (!next) break;
    const b = byId.get(next.id)!;
    weak.push({ id: b.id, label: b.label, angle: next.angle });
  }

  return {
    blocks,
    passedCount: blocks.filter((b) => b.status === 'found').length,
    threeWeakestToBeat: weak,
  };
}

// Pure Launch Readiness Scorecard & Markdown Export (Playbook capstone gatekeeper).

import { evaluateDossier, type DossierInput, type DossierResult } from './dossier.ts';
import type { CreativeMatrixSummary } from './creative-matrix.ts';
import { MARKET_PROFILES, type LaunchMarketCode, type PlaybookStage } from './market-card.ts';
import { evaluateHeroCandidate, type HeroCandidateInput, type HeroCandidateResult } from './product-gate.ts';
import {
  PRELAUNCH_TEST_STEPS,
  type FactoryGateResult,
  type SourcingPlanResult,
} from './sourcing.ts';
import type { LaunchTask } from './task-square.ts';

export type ReadinessStatus = 'pass' | 'warn' | 'fail';
export type ReadinessVerdict = 'ready' | 'caution' | 'stop';

export interface ReadinessGate {
  id: 'market' | 'hero' | 'voc-dossier' | 'creative' | 'sourcing' | 'launch-ops';
  title: string;
  status: ReadinessStatus;
  href: string;
  actionLabel: string;
  summary: string;
  rule: string;
}

export interface LaunchBriefCounts {
  shopsCount: number;
  trackedCount: number;
  hasMyStore: boolean;
  quotesCount: number;
  adsCount: number;
}

export interface LaunchBriefInput {
  lockedMarket: LaunchMarketCode | null;
  /** null: no question of step 1 is answered, so there is nothing to suggest. */
  recommendedMarket: LaunchMarketCode | null;
  entryPathHeadline: string;
  stages: PlaybookStage[];
  candidates: HeroCandidateInput[];
  dossier: DossierInput | null;
  creativeSummary?: CreativeMatrixSummary;
  sourcingPlan: SourcingPlanResult;
  factoryGate: FactoryGateResult;
  checkedLaunchIds: string[];
  tasks: LaunchTask[];
  counts: LaunchBriefCounts;
  dateIso?: string;
}

export interface LaunchReadinessReport {
  dateIso: string;
  verdict: ReadinessVerdict;
  score: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  summary: string;
  topHeroName: string | null;
  gates: ReadinessGate[];
}

function verdictRank(verdict: HeroCandidateResult['verdict']): number {
  return verdict === 'pass' ? 2 : verdict === 'warn' ? 1 : 0;
}

function pickTopHero(candidates: HeroCandidateInput[]): { input: HeroCandidateInput; result: HeroCandidateResult } | null {
  if (!candidates.length) return null;
  const evaluated = candidates.map((input) => ({ input, result: evaluateHeroCandidate(input) }));
  evaluated.sort((a, b) => verdictRank(b.result.verdict) - verdictRank(a.result.verdict) || b.result.score - a.result.score);
  return evaluated[0] ?? null;
}

const cleanCell = (text: string) => text.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

/** Computes a 6-gate Playbook launch readiness scorecard from live local workspace data. */
export function evaluateLaunchReadiness(input: LaunchBriefInput): LaunchReadinessReport {
  const dateIso = input.dateIso?.trim() || new Date().toISOString().slice(0, 10);

  // 1. Market Lock (Step 1)
  const lockedProfile = input.lockedMarket ? MARKET_PROFILES[input.lockedMarket] : null;
  const marketGate: ReadinessGate = {
    id: 'market',
    title: 'Country · step 1',
    status: lockedProfile ? 'pass' : 'fail',
    href: '#/playbook',
    actionLabel: lockedProfile ? 'See your country' : 'Choose your country',
    summary: lockedProfile
      ? `${lockedProfile.name} (${lockedProfile.code}). People pay with ${lockedProfile.gateways.join(', ')}.`
      : `No country chosen yet.${input.recommendedMarket ? ` Suggested: ${MARKET_PROFILES[input.recommendedMarket].name} (${input.recommendedMarket}).` : ''}`,
    rule: 'Choose one country where people pay by card, before you pick products or suppliers.',
  };

  // 2. Hero Product Validator (Step 2)
  const topHero = pickTopHero(input.candidates);
  const topHasRedClaims = Boolean(topHero?.result.blockedClaims.some((c) => c.rule.level === 'red'));
  const heroPass = Boolean(topHero && topHero.result.verdict === 'pass' && input.counts.shopsCount >= 3);
  const heroFail = (input.candidates.length === 0 && input.counts.shopsCount === 0) || topHero?.result.verdict === 'fail';
  const heroStatus: ReadinessStatus = heroPass ? 'pass' : heroFail ? 'fail' : 'warn';
  const heroGate: ReadinessGate = {
    id: 'hero',
    title: 'Main product · step 2',
    status: heroStatus,
    href: '#/tools/validator',
    actionLabel: 'Check a product idea',
    summary: topHero
      ? topHasRedClaims
        ? `"${topHero.input.name}" uses health claims that ads do not allow. Change the wording first.`
        : topHero.result.verdict === 'fail'
          ? topHero.result.summary
          : `Your best idea, "${topHero.input.name}", scored ${topHero.result.score}/100. You studied ${input.counts.shopsCount} of 3 stores.`
      : input.counts.shopsCount > 0
        ? `${input.counts.shopsCount} competitor store${input.counts.shopsCount === 1 ? '' : 's'} studied. Now score your product idea.`
        : 'Add at least 1 product idea and study 3 or more competitor stores.',
    rule: 'One product idea that passes the check, bought again every 30–90 days, and 3 or more studied competitors.',
  };

  // 3. VoC Quotes & Strategy Dossier (Step 4)
  const dossierResult: DossierResult | null = input.dossier ? evaluateDossier(input.dossier) : null;
  const dossierHasRedClaims = Boolean(dossierResult?.blockedClaims.some((c) => c.rule.level === 'red'));
  const vocStatus: ReadinessStatus = dossierHasRedClaims
    ? 'fail'
    : input.counts.quotesCount >= 10 && dossierResult?.verdict === 'pass'
      ? 'pass'
      : 'warn';
  const vocGate: ReadinessGate = {
    id: 'voc-dossier',
    title: 'Customer words · step 4',
    status: vocStatus,
    href: '#/words',
    actionLabel: 'Add customer words',
    summary: dossierHasRedClaims
      ? 'Your strategy notes contain a health claim that ads do not allow. Change it before you write ads.'
      : dossierResult
        ? `${input.counts.quotesCount}/10 customer quotes saved. ${dossierResult.avatarCount}/2 typical customers described${dossierResult.verdict === 'pass' ? '' : ', strategy notes not finished'}.`
        : `${input.counts.quotesCount}/10 customer quotes saved. Then describe 2 typical customers and what makes your product work.`,
    rule: '10 or more exact quotes, 2 or more typical customers (avatars), a message only your brand can say (swap test), and no banned claims.',
  };

  // 4. 12-Ad Swipe Batch (Step 6)
  const creativePass = input.creativeSummary ? input.creativeSummary.readyForLaunch : input.counts.adsCount >= 12;
  const creativeGate: ReadinessGate = {
    id: 'creative',
    title: 'First 12 ads · step 6',
    status: creativePass ? 'pass' : 'warn',
    href: '#/saved',
    actionLabel: 'Open saved ads',
    summary: input.creativeSummary
      ? input.creativeSummary.summary
      : `${input.counts.adsCount}/12 ads saved. You need 6 videos and 6 images.`,
    rule: '6 videos and 6 images: 60% for people who know the problem, 30% for people who know a solution, 10% for people who know neither.',
  };

  // 5. 40/60 Sourcing Capital & Factory Gate (Step 7)
  const missingCapital =
    !input.sourcingPlan.passes40Rule &&
    input.sourcingPlan.inventorySharePercent === 0 &&
    input.sourcingPlan.reservedForAdsOps === 0;
  const sourcingStatus: ReadinessStatus = !input.sourcingPlan.passes40Rule
    ? 'fail'
    : input.factoryGate.canPayDeposit
      ? 'pass'
      : 'warn';
  const sourcingGate: ReadinessGate = {
    id: 'sourcing',
    title: 'Budget and factory · step 7',
    status: sourcingStatus,
    href: '#/playbook/sourcing',
    actionLabel: 'Budget and suppliers',
    summary: missingCapital
      ? `Enter the money you start with. Factory check: ${input.factoryGate.score}/${input.factoryGate.total}.`
      : !input.sourcingPlan.passes40Rule
        ? `Your first order takes ${input.sourcingPlan.inventorySharePercent}% of your money. The limit is 40%. Factory check: ${input.factoryGate.score}/${input.factoryGate.total}.`
        : `Budget is fine: ${input.sourcingPlan.inventorySharePercent}% in stock, $${input.sourcingPlan.reservedForAdsOps.toLocaleString('en')} for ads. Factory check: ${input.factoryGate.score}/${input.factoryGate.total}.`,
    rule: 'Keep the first order at 40% of your money or less, and pass all 10 factory checks before you pay a deposit.',
  };

  // 6. Pre-Launch Test Order & Weekly Do Now Tasks (Step 7)
  const launchSet = new Set(input.checkedLaunchIds);
  const mobileTestsDone = PRELAUNCH_TEST_STEPS.filter((s) => launchSet.has(s.id)).length;
  const openDoNow = input.tasks.filter((t) => !t.done && t.important && t.urgent);
  const launchOpsPass = mobileTestsDone >= PRELAUNCH_TEST_STEPS.length && openDoNow.length === 0;
  const launchOpsGate: ReadinessGate = {
    id: 'launch-ops',
    title: 'Test order and tasks · step 7',
    status: launchOpsPass ? 'pass' : 'warn',
    href: '#/playbook/launch',
    actionLabel: 'Open launch checks',
    summary: `${mobileTestsDone}/${PRELAUNCH_TEST_STEPS.length} test order checks done. ${openDoNow.length} urgent and important task${openDoNow.length === 1 ? '' : 's'} open.`,
    rule: 'Pass all 6 test order checks and finish the "Do today" tasks before you pay for ads.',
  };

  const gates = [marketGate, heroGate, vocGate, creativeGate, sourcingGate, launchOpsGate];
  const passCount = gates.filter((g) => g.status === 'pass').length;
  const warnCount = gates.filter((g) => g.status === 'warn').length;
  const failCount = gates.filter((g) => g.status === 'fail').length;
  const totalPoints = gates.reduce((sum, g) => sum + (g.status === 'pass' ? 100 : g.status === 'warn' ? 55 : 0), 0);
  const score = Math.round(totalPoints / gates.length);
  const verdict: ReadinessVerdict = failCount > 0 ? 'stop' : warnCount === 0 ? 'ready' : 'caution';

  const summary =
    verdict === 'ready'
      ? 'All 6 launch gates are green. Run your final test order check and launch with 60/30/10 creatives.'
      : verdict === 'stop'
        ? `Stop (${score}/100): fix ${failCount} red blocker${failCount === 1 ? '' : 's'} first before buying stock or spending ad budget.`
        : `Caution (${score}/100): 0 red blockers, ${warnCount} amber gate${warnCount === 1 ? '' : 's'} left to finish before scale.`;

  return {
    dateIso,
    verdict,
    score,
    passCount,
    warnCount,
    failCount,
    summary,
    topHeroName: topHero?.input.name ?? null,
    gates,
  };
}

/** Generates a portable local Markdown Brand Launch Brief snapshot from current Research Desk data. */
export function buildLaunchBriefMarkdown(input: LaunchBriefInput, report: LaunchReadinessReport): string {
  const activeCode = input.lockedMarket ?? input.recommendedMarket;
  const market = activeCode && MARKET_PROFILES[activeCode];
  const marketLine = market
    ? `${market.name} (${market.code}) ${input.lockedMarket ? '[LOCKED]' : '[RECOMMENDED — NOT LOCKED]'} · Gateways: ${market.gateways.join(', ')}`
    : 'Not chosen yet';
  const openDoNow = input.tasks.filter((t) => !t.done && t.important && t.urgent);
  const doneStages = input.stages.filter((s) => s.status === 'done').length;

  const lines: string[] = [
    `# Brand Launch Readiness Brief — ${report.dateIso}`,
    '',
    `- **Verdict:** ${report.verdict.toUpperCase()} (${report.score}/100) · ${report.passCount} Pass / ${report.warnCount} Warn / ${report.failCount} Fail`,
    `- **Summary:** ${report.summary}`,
    `- **Playbook Progress:** ${doneStages}/${input.stages.length} stages complete`,
    `- **Market Choice:** ${marketLine}`,
    `- **Entry Path:** ${cleanCell(input.entryPathHeadline)}`,
    `- **Top Hero Product:** ${report.topHeroName ? cleanCell(report.topHeroName) : 'None scored yet'} (${input.counts.shopsCount} competitor stores saved)`,
    `- **Sourcing & Capital:** ${cleanCell(input.sourcingPlan.pickedQuote.supplier)} (${input.sourcingPlan.pickedQuote.moq}u @ $${input.sourcingPlan.pickedQuote.unitPrice.toFixed(2)} + $${input.sourcingPlan.pickedQuote.freightPerUnit.toFixed(2)} freight) · ${input.sourcingPlan.inventorySharePercent}% inventory / $${input.sourcingPlan.reservedForAdsOps.toLocaleString('en')} ad runway · Factory ${input.factoryGate.score}/${input.factoryGate.total}`,
    '',
    '## 6 Launch Gates',
    '',
    '| Gate | Status | Finding | Benchmark Rule |',
    '|---|---|---|---|',
    ...report.gates.map(
      (g) => `| ${cleanCell(g.title)} | ${g.status.toUpperCase()} | ${cleanCell(g.summary)} | ${cleanCell(g.rule)} |`,
    ),
    '',
    '## 7-Stage Playbook Snapshot',
    '',
    ...input.stages.map((s) => `- **Step ${s.step} (${s.status.toUpperCase()}):** ${s.title} — ${s.progressText}`),
    '',
    '## Open Urgent + Important (Do Now) Tasks',
    '',
    ...(openDoNow.length
      ? openDoNow.map((t) => `- [ ] ${cleanCell(t.title)}`)
      : ['- No open Do Now tasks remaining.']),
  ];

  return lines.join('\r\n');
}

/** Builds a bounded Ask Claude prompt wrapping the Launch Readiness Brief for pre-launch audit feedback. */
export function buildLaunchAuditPrompt(input: LaunchBriefInput, report: LaunchReadinessReport): string {
  const brief = buildLaunchBriefMarkdown(input, report);
  const header = [
    'Review this beginner e-commerce Brand Launch Readiness Brief against BrandPilot safety rules.',
    '1. Identify the highest-risk blocker or weak proof point to fix before spending ad budget or paying a factory deposit.',
    '2. Give me 3 concrete next actions in priority order for the next 72 hours.',
    '3. Keep advice practical for a single hero consumable subscription brand.',
    '',
  ].join('\r\n');

  const full = `${header}${brief}`;
  if (full.length <= 10_000) return full;
  return `${full.slice(0, 9_960)}\r\n...[trimmed]`;
}

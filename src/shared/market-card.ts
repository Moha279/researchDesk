// Playbook Phase 1 pure logic: 4-Question Market Card Wizard, Geo-Arbitrage vs Out-Compete
// Entry Path Advisor, country Meta Ad Library links, and 7-stage Beginner Brand Playbook.
import type { TranslationKey } from './i18n.ts';

export const WEST_MARKETS = ['US', 'UK', 'DE', 'CA', 'AU', 'NZ'] as const;
export type WestMarketCode = (typeof WEST_MARKETS)[number];

export const GULF_MARKETS = ['SA', 'AE', 'KW', 'QA', 'BH', 'OM'] as const;
export type GulfMarketCode = (typeof GULF_MARKETS)[number];

export const LAUNCH_MARKETS = [...WEST_MARKETS, ...GULF_MARKETS] as const;
export type LaunchMarketCode = (typeof LAUNCH_MARKETS)[number];

export const AD_CHECK_MARKETS = ['US', 'UK', 'CA', 'AU', 'NZ', 'DE', 'SA', 'AE'] as const;
export type AdCheckMarketCode = (typeof AD_CHECK_MARKETS)[number];

const META_COUNTRY_ISO: Record<AdCheckMarketCode, string> = {
  US: 'US',
  UK: 'GB',
  CA: 'CA',
  AU: 'AU',
  NZ: 'NZ',
  DE: 'DE',
  SA: 'SA',
  AE: 'AE',
};

export interface MarketProfile {
  code: LaunchMarketCode;
  name: string;
  region: 'west' | 'gulf';
  shopifyStoresRef: string;
  avgCpmRef: string;
  importDuty: string;
  gateways: string[];
  modelNote: string;
}

export const MARKET_PROFILES: Record<LaunchMarketCode, MarketProfile> = {
  SA: {
    code: 'SA',
    name: 'Saudi Arabia',
    region: 'gulf',
    shopifyStoresRef: '~4,500 Shopify stores',
    avgCpmRef: '~$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay', 'mada', 'Tabby', 'Tamara'],
    modelNote: '85% online prepaid (7–8% COD). Emphasize prepaid bundles and high-AOV offers.',
  },
  AE: {
    code: 'AE',
    name: 'UAE',
    region: 'gulf',
    shopifyStoresRef: '~28,000 Shopify stores',
    avgCpmRef: '~$10 CPM',
    importDuty: '~5%',
    gateways: ['Shopify Payments / Card', 'Apple Pay', 'Tabby', 'Tamara'],
    modelNote: 'Shopify Payments live; high per-capita spend with prepaid cards and Tabby/Tamara.',
  },
  KW: {
    code: 'KW',
    name: 'Kuwait',
    region: 'gulf',
    shopifyStoresRef: 'Light local Shopify competition',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay', 'KNET'],
    modelNote: 'Strong card/KNET prepaid culture; expand into Saudi Arabia after local validation.',
  },
  QA: {
    code: 'QA',
    name: 'Qatar',
    region: 'gulf',
    shopifyStoresRef: 'Light local Shopify competition',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'High AOV prepaid buyers; add Saudi Arabia second once offer converts.',
  },
  BH: {
    code: 'BH',
    name: 'Bahrain',
    region: 'gulf',
    shopifyStoresRef: 'Light local Shopify competition',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'Start locally on prepaid cards, then expand to Saudi Arabia.',
  },
  OM: {
    code: 'OM',
    name: 'Oman',
    region: 'gulf',
    shopifyStoresRef: 'Light local Shopify competition',
    avgCpmRef: '~$9–$11 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'Validate prepaid offer locally first, then scale into Saudi Arabia.',
  },
  US: {
    code: 'US',
    name: 'United States',
    region: 'west',
    shopifyStoresRef: '>1,300,000 Shopify stores',
    avgCpmRef: '~$16 CPM',
    importDuty: '12.5%',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: '55–65x larger than SA+AE with mature monthly MRR subscriptions, but highest competition.',
  },
  UK: {
    code: 'UK',
    name: 'United Kingdom',
    region: 'west',
    shopifyStoresRef: '>250,000 Shopify stores',
    avgCpmRef: '~$13 CPM',
    importDuty: 'UK tariff + VAT',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'Card-native subscription market with ~3x fewer ads than US on most hero niches.',
  },
  CA: {
    code: 'CA',
    name: 'Canada',
    region: 'west',
    shopifyStoresRef: 'Moderate Western competition',
    avgCpmRef: '~$13 CPM',
    importDuty: 'CA tariff + GST/HST',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'Prime parallel market for proven US hero funnels with mature card auto-billing.',
  },
  AU: {
    code: 'AU',
    name: 'Australia',
    region: 'west',
    shopifyStoresRef: 'Moderate Western competition',
    avgCpmRef: '~$13 CPM',
    importDuty: 'AU GST rules (check TGA customs)',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'High-converting card-native market; always verify supplement ingredient import rules first.',
  },
  NZ: {
    code: 'NZ',
    name: 'New Zealand',
    region: 'west',
    shopifyStoresRef: 'Low Western competition',
    avgCpmRef: '~$11–$12 CPM',
    importDuty: 'NZ GST rules',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'Smallest auction pressure among English card-native markets; pair with AU/UK/CA test.',
  },
  DE: {
    code: 'DE',
    name: 'Germany',
    region: 'west',
    shopifyStoresRef: 'Moderate EU competition',
    avgCpmRef: '~$12–$14 CPM',
    importDuty: '€3/item EU parcel duty + VAT',
    gateways: ['Shopify Payments', 'Klarna', 'Apple Pay', 'PayPal'],
    modelNote: 'Largest EU market; localize copy natively and factor €3/item parcel duty into COGS.',
  },
};

export interface UsUkGates {
  strongEnglish: boolean;
  entityAndProcessor: boolean;
  highAdBudget: boolean;
  subscriptionOrUsNeed: boolean;
}

export interface MarketCardAnswers {
  livesInWestWithBank: boolean;
  westCountry: WestMarketCode;
  preferSimplerGulfTax: boolean;
  livesInGulfWithOwnership: boolean;
  gulfCountry: GulfMarketCode;
  hasUaeEntity: boolean;
  wantsUsOrUk: boolean;
  usUkTarget: 'US' | 'UK';
  usUkGates: UsUkGates;
}

export const DEFAULT_MARKET_ANSWERS: MarketCardAnswers = {
  livesInWestWithBank: false,
  westCountry: 'US',
  preferSimplerGulfTax: false,
  livesInGulfWithOwnership: false,
  gulfCountry: 'SA',
  hasUaeEntity: false,
  wantsUsOrUk: false,
  usUkTarget: 'US',
  usUkGates: {
    strongEnglish: false,
    entityAndProcessor: false,
    highAdBudget: false,
    subscriptionOrUsNeed: false,
  },
};

/** True when one of the 4 questions is ticked; before that a suggestion would only be a guess. */
export const hasMarketAnswer = (a: MarketCardAnswers): boolean =>
  a.livesInWestWithBank || a.livesInGulfWithOwnership || a.hasUaeEntity || a.wantsUsOrUk;

export interface MarketCardRecommendation {
  market: LaunchMarketCode;
  profile: MarketProfile;
  gateStatus: 'not-requested' | 'passed' | 'blocked';
  missingGates: string[];
  reason: string;
  expansionNote: string | null;
}

const GATE_LABELS: [keyof UsUkGates, string][] = [
  ['strongEnglish', 'Strong English for ad copy and customer support'],
  ['entityAndProcessor', 'Active US/UK legal entity and payment processor'],
  ['highAdBudget', 'Larger budget for higher US/UK ad costs and fees'],
  ['subscriptionOrUsNeed', 'Recurring subscription (MRR) model or US-specific product need'],
];

function defaultGulfMarket(answers: MarketCardAnswers): LaunchMarketCode {
  if (answers.hasUaeEntity) return 'AE';
  if (answers.livesInGulfWithOwnership) return answers.gulfCountry;
  return 'SA';
}

/** 4-Question Market Card decision tree. */
export function recommendMarket(answers: MarketCardAnswers): MarketCardRecommendation {
  if (answers.wantsUsOrUk) {
    const missingGates = GATE_LABELS.filter(([k]) => !answers.usUkGates[k]).map(([, label]) => label);
    if (missingGates.length === 0) {
      const profile = MARKET_PROFILES[answers.usUkTarget];
      return {
        market: answers.usUkTarget,
        profile,
        gateStatus: 'passed',
        missingGates: [],
        reason: `You meet all 4 conditions for ${profile.name}. Sell only there at first, and build around a subscription.`,
        expansionNote: 'Prove one product in this country before you add another one.',
      };
    }
    const fallback = defaultGulfMarket(answers);
    const profile = MARKET_PROFILES[fallback];
    return {
      market: fallback,
      profile,
      gateStatus: 'blocked',
      missingGates,
      reason: `The ${answers.usUkTarget} needs all 4 conditions and ${missingGates.length} ${missingGates.length === 1 ? 'is' : 'are'} missing. Start in ${profile.name}, where there is less competition and ads cost less.`,
      expansionNote: 'Look for proven products in the US, then sell in this one country first.',
    };
  }

  if (answers.livesInWestWithBank) {
    if (answers.preferSimplerGulfTax) {
      const gulf = answers.hasUaeEntity ? 'AE' : 'SA';
      const profile = MARKET_PROFILES[gulf];
      return {
        market: gulf,
        profile,
        gateStatus: 'not-requested',
        missingGates: [],
        reason: `${profile.name} lets you skip Western tax setup at the start, and people there pay online.`,
        expansionNote: 'Stay in one country until your offer sells steadily.',
      };
    }
    const profile = MARKET_PROFILES[answers.westCountry];
    return {
      market: answers.westCountry,
      profile,
      gateStatus: 'not-requested',
      missingGates: [],
      reason: `You live and bank in ${profile.name}, so start at home. People there pay by card, which makes subscriptions easy.`,
      expansionNote: 'Stay in one country first. Add the UK, Canada, Australia or New Zealand only after proven sales.',
    };
  }

  if (answers.livesInGulfWithOwnership) {
    const profile = MARKET_PROFILES[answers.gulfCountry];
    const smallerGulf = answers.gulfCountry !== 'SA' && answers.gulfCountry !== 'AE';
    return {
      market: answers.gulfCountry,
      profile,
      gateStatus: 'not-requested',
      missingGates: [],
      reason: `You live in ${profile.name} and can own a business there, so start there.`,
      expansionNote: smallerGulf
        ? `Start in ${profile.name}, then add Saudi Arabia once your product sells.`
        : 'Get this country right before you add a second one.',
    };
  }

  const fallback: LaunchMarketCode = answers.hasUaeEntity ? 'AE' : 'SA';
  const profile = MARKET_PROFILES[fallback];
  return {
    market: fallback,
    profile,
    gateStatus: 'not-requested',
    missingGates: [],
    reason: answers.hasUaeEntity
      ? 'Your company is in the UAE, so start there. Shopify Payments, Apple Pay and Tabby/Tamara all work, without cash on delivery.'
      : 'Saudi Arabia is a good first country: about 36 million people, 85% of online orders are prepaid, and about 4,500 Shopify stores (the US has over 1.3 million).',
    expansionNote: 'Look for proven products in the US, check that people here want them too, and sell in this one country only.',
  };
}

export interface EntryPathInput {
  targetMarket: LaunchMarketCode;
  budgetTier: 'lean' | 'funded';
  experience: 'beginner' | 'experienced';
}

export interface EntryPathRecommendation {
  path: 'market-differentiation' | 'out-compete';
  headline: string;
  summary: string;
  steps: string[];
  warning: string;
}

/** Section 05.1–05.3: Market Differentiation (Path 1) vs Out-Compete in Same Market (Path 2). */
export function recommendEntryPath(input: EntryPathInput): EntryPathRecommendation {
  if (input.budgetTier === 'funded' && input.experience === 'experienced') {
    return {
      path: 'out-compete',
      headline: 'Path 2: Compete directly with better marketing (out-compete)',
      summary: `You have the budget and the experience to compete directly in ${MARKET_PROFILES[input.targetMarket].name}.`,
      steps: [
        'Study 3–5 competitors, at least 1 of them with a different kind of solution: who they sell to, which problems they name and how they present themselves.',
        'Make ads for people who do not know the problem yet, without naming the product in the first line. Send them to an article, a list page or a 5–10 minute video first.',
        'Do better on 3 parts of the product page: the bundles, a comparison table, and proof from lab tests or doctors.',
      ],
      warning: 'Never copy ads or page text. Meta shows copied videos less (Andromeda), and Shopify can take your page down (DMCA).',
    };
  }

  const targetName = MARKET_PROFILES[input.targetMarket].name;
  return {
    path: 'market-differentiation',
    headline: 'Path 1: Bring a proven US idea to your country (market differentiation)',
    summary: `Best for beginners and small budgets. Take a product that already sells in the US and bring it to ${targetName}, where 3–10 times fewer ads compete. A 10–14 day test in the UK, Canada, Australia or New Zealand also works.`,
    steps: [
      'Find a product people use up that is growing in the US: 100+ active Meta ads, 85% or more US visitors, and a subscription.',
      `Compare the number of ads in the US and in ${targetName}. Aim for less than 30–35% of the US number, with people already searching for it.`,
      'Build a product page with the same 9 parts, with your own brand, text and pictures.',
    ],
    warning: 'Write your own scripts and make your own pictures. Meta shows copied videos less (Andromeda), and Shopify can take your page down (DMCA).',
  };
}

/** Builds 1-click pre-searched Meta Ad Library URLs by country so students can compare ad density ($0, no scraping). */
export function countryAdLibraryLinks(keyword: string): { market: AdCheckMarketCode; name: string; metaAdsUrl: string }[] {
  const q = encodeURIComponent(keyword.trim() || 'supplement');
  return AD_CHECK_MARKETS.map((market) => {
    const iso = META_COUNTRY_ISO[market];
    return {
      market,
      name: MARKET_PROFILES[market].name,
      metaAdsUrl:
        `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${iso}` +
        `&q=${q}&search_type=keyword_unordered&media_type=all`,
    };
  });
}

export interface PlaybookContext {
  lockedMarket: LaunchMarketCode | null;
  shopsCount: number;
  trackedCount: number;
  hasMyStore: boolean;
  quotesCount: number;
  adsCount: number;
  checkedStages: number[];
}

type StageHintKey = Extract<TranslationKey, `playbook.hint.${string}`>;

export interface PlaybookStage {
  step: number;
  courseSection: string;
  title: string;
  rule: string;
  progressText: string;
  /** The same progress in a few translated words, shown while the step is closed. */
  hint: { key: StageHintKey; value: string | number } | null;
  status: 'done' | 'next' | 'todo';
  autoDone: boolean;
  links: { label: string; href: string }[];
}

/** Computes live status across the 7 Playbook launch stages from workspace data + manual checkboxes. */
export function buildPlaybookStages(ctx: PlaybookContext): PlaybookStage[] {
  const checked = new Set(ctx.checkedStages);
  const marketName = ctx.lockedMarket ? `${MARKET_PROFILES[ctx.lockedMarket].name} (${ctx.lockedMarket})` : null;

  const raw: Omit<PlaybookStage, 'status'>[] = [
    {
      step: 1,
      courseSection: 'Sec 01 · Mindset & Market Card',
      title: 'Pick one country where people pay by card',
      rule: 'Choose one country before you pick a product. Avoid countries where most people pay cash on delivery.',
      progressText: marketName
        ? `Your country: ${marketName}.`
        : 'Tick what is true for you. Then you see the country that fits, with its costs and payment methods.',
      hint: ctx.lockedMarket ? { key: 'playbook.hint.country', value: MARKET_PROFILES[ctx.lockedMarket].name } : null,
      autoDone: ctx.lockedMarket !== null,
      links: [{ label: 'Choose your country', href: '#/playbook' }],
    },
    {
      step: 2,
      courseSection: 'Sec 03 · Product Research',
      title: 'Study 3 to 5 competitors',
      rule: 'Look up 3–5 active stores that sell something people use up and buy again every 30, 60 or 90 days. No prescription or hormone products, and none that need before/after photos.',
      progressText: `${ctx.shopsCount} store${ctx.shopsCount === 1 ? '' : 's'} looked up. Aim for 3–5 close competitors and 1 that solves the same problem another way.`,
      hint: { key: 'playbook.hint.shops', value: ctx.shopsCount },
      autoDone: ctx.shopsCount >= 3,
      links: [
        { label: 'Find competitors', href: '#/discover' },
        { label: 'Look up a store', href: '#/search' },
        { label: 'Check a product', href: '#/tools/validator' },
        { label: 'Trends', href: '#/trends' },
      ],
    },
    {
      step: 3,
      courseSection: 'Sec 01.2 & 08 · Offer & Unit Economics',
      title: 'Check that you keep at least half of the price',
      rule: 'Read the offers and policies of one strong competitor. Then check that your gross margin is at least 50% (aim for 65–75%) and your discount is 50% or less.',
      progressText: ctx.hasMyStore
        ? 'Your own store is marked, so you can compare offers and margins side by side. Tick this step yourself when you keep at least 50%.'
        : 'Enter your price and costs to see what you keep. Tick this step yourself when you keep at least 50%.',
      hint: ctx.hasMyStore ? { key: 'playbook.hint.myStore', value: '' } : null,
      autoDone: false,
      links: [
        { label: 'Plan prices', href: '#/tools/margins' },
        { label: 'My shops', href: '#/shops' },
        { label: 'Price map', href: '#/prices' },
      ],
    },
    {
      step: 4,
      courseSection: 'Sec 04 · Desires, Avatars & Mechanism',
      title: 'Collect what real customers say',
      rule: 'Save exact quotes from Amazon, Reddit or reviews. Do this before you describe 2 or more typical customers and what makes your product work.',
      progressText: `${ctx.quotesCount} customer quote${ctx.quotesCount === 1 ? '' : 's'} saved. Aim for 15 or more.`,
      hint: { key: 'playbook.hint.quotes', value: ctx.quotesCount },
      autoDone: ctx.quotesCount >= 15,
      links: [{ label: 'Add customer words', href: '#/words' }],
    },
    {
      step: 5,
      courseSection: 'Sec 05, 07 & 09 · 9-Block PDP & Gaps',
      title: 'Find what competitors leave open',
      rule: 'Check competitor product pages, landing pages and ingredient labels. Improve on their 3 weakest parts, and never copy their text.',
      progressText: 'Compare prices, ingredients and product pages. Tick this step yourself when you know your gap.',
      hint: null,
      autoDone: false,
      links: [
        { label: 'Find gaps', href: '#/gaps' },
        { label: 'Check a page', href: '#/tools' },
        { label: "What's inside", href: '#/inside' },
      ],
    },
    {
      step: 6,
      courseSection: 'Sec 11–14 · Creative Factory & Paid Ads',
      title: 'Plan your first 12 ads',
      rule: 'Plan 6 videos and 6 images: 60% for people who know the problem, 30% for people who know a solution, 10% for people who know neither.',
      progressText: `${ctx.adsCount} example ad${ctx.adsCount === 1 ? '' : 's'} saved. Aim for 10 or more.`,
      hint: { key: 'playbook.hint.ads', value: ctx.adsCount },
      autoDone: ctx.adsCount >= 10,
      links: [
        { label: 'Open saved ads', href: '#/saved' },
        { label: 'Time a script', href: '#/tools/pacer' },
      ],
    },
    {
      step: 7,
      courseSection: 'Sec 13–15 · Watch, Scale & Retain',
      title: 'Watch competitors and prepare the launch',
      rule: 'Track 3–5 close competitors. Each week, check their prices, offers, landing pages and reviews, and how long your own subscribers stay.',
      progressText: `${ctx.trackedCount} competitor${ctx.trackedCount === 1 ? '' : 's'} tracked daily. Aim for 3–5.`,
      hint: { key: 'playbook.hint.tracked', value: ctx.trackedCount },
      autoDone: ctx.trackedCount >= 3,
      links: [
        { label: 'See competitor changes', href: '#/watch' },
        { label: 'Budget and suppliers', href: '#/playbook/sourcing' },
        { label: 'Check ads', href: '#/tools/ads-doctor' },
      ],
    },
  ];

  let nextAssigned = false;
  return raw.map((s) => {
    const isDone = s.autoDone || checked.has(s.step);
    let status: PlaybookStage['status'] = 'todo';
    if (isDone) {
      status = 'done';
    } else if (!nextAssigned) {
      status = 'next';
      nextAssigned = true;
    }
    return { ...s, status };
  });
}

/** Ready-made Ask Claude prompt summarizing the beginner's locked market, entry path, and next Playbook actions. */
export function playbookPrompt(input: {
  /** null until a country is suggested. */
  recommendation: MarketCardRecommendation | null;
  entryPath: EntryPathRecommendation;
  lockedMarket: LaunchMarketCode | null;
  stages: PlaybookStage[];
  keyword: string;
}): string {
  const chosen = input.lockedMarket ? MARKET_PROFILES[input.lockedMarket] : (input.recommendation?.profile ?? null);
  const doneCount = input.stages.filter((s) => s.status === 'done').length;
  const nextStage = input.stages.find((s) => s.status === 'next');
  const topic = input.keyword.trim() || '(not picked yet — suggest 3 multi-ingredient consumable ideas)';

  return [
    'Act as an e-commerce brand strategist coaching a beginner student following a hero-product subscription (MRR) methodology.',
    'Review my launch setup below and give me:',
    `1) ${chosen ? `A quick sanity check on launching in ${chosen.name} (${chosen.code})` : 'Which country I should launch in first, and the questions you need answered to decide'} — customs/compliance watchouts, payment stack, and realistic AOV/shipping structure.`,
    '2) 3 concrete hero-product validation steps I should execute today using US competitor data without copy-pasting.',
    '3) My single highest-priority next action based on my current stage.',
    '',
    '## My Brand Playbook Setup',
    ...(chosen
      ? [
          `- Target Selling Market: ${chosen.name} (${chosen.code}) — ${chosen.shopifyStoresRef}, ${chosen.avgCpmRef}, import duty ${chosen.importDuty}`,
          `- Required Prepaid Gateways: ${chosen.gateways.join(', ')}`,
        ]
      : ['- Target Selling Market: not chosen yet']),
    ...(input.recommendation ? [`- Market Card Verdict: ${input.recommendation.reason}`] : []),
    `- Entry Strategy: ${input.entryPath.headline}${chosen ? ` — ${input.entryPath.summary}` : ''}`,
    `- Niche / Product Idea to Research in US Ads: ${topic}`,
    `- Progress: ${doneCount} of ${input.stages.length} stages complete${nextStage ? ` (Up next: Stage ${nextStage.step} — ${nextStage.title})` : ''}`,
  ].join('\n');
}

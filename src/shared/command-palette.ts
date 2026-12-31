import type { PlaybookStage } from './market-card.ts';

export type CommandGroup = 'Playbook' | 'Research' | 'Product & Margin' | 'Creative & Ads' | 'Shops' | 'Settings' | 'Help';

export interface PaletteCommand {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  group: CommandGroup;
  step?: number;
  keywords: string;
  badge?: string;
  action?: 'start-tour';
}

export interface ShopCommandInput {
  domain: string;
  name: string;
  productCount?: number;
  tracked?: boolean;
}

export interface NextMove {
  doneCount: number;
  totalCount: number;
  percent: number;
  allDone: boolean;
  step: number;
  title: string;
  courseSection: string;
  progressText: string;
  rule: string;
  primaryHref: string;
  primaryLabel: string;
}

export const COMMANDS: readonly PaletteCommand[] = [
  {
    id: 'playbook-roadmap',
    title: 'Brand Playbook',
    subtitle: '7-step launch path and country picker',
    href: '#/playbook',
    group: 'Playbook',
    step: 1,
    keywords: 'playbook market card wizard country sa ae us uk ca au nz cod prepaid gate start beginner',
  },
  {
    id: 'search',
    title: 'Search',
    subtitle: 'Look up any store domain or search ad libraries',
    href: '#/search',
    group: 'Research',
    step: 1,
    keywords: 'search lookup domain store home command center ad library',
  },
  {
    id: 'tools-validator',
    title: 'Check a product',
    subtitle: 'Score product ideas on repeat buying, ingredients, ads and ad-rule safety',
    href: '#/tools/validator',
    group: 'Product & Margin',
    step: 2,
    keywords: 'check a product hero product validator consumable blend policy glp1 scorecard shortlist geo-arbitrage',
  },
  {
    id: 'tools-margins',
    title: 'Plan prices',
    subtitle: 'Plan 1-unit, subscribe and pack prices, ad budget room and 24-month subscriptions',
    href: '#/tools/margins',
    group: 'Product & Margin',
    step: 3,
    keywords: 'plan prices offer & mrr lab offer margin mrr ltv cpa roas bundle pricing profit calculator 24 month subscription',
    badge: 'Lab',
  },
  {
    id: 'discover',
    title: 'Discover',
    subtitle: 'Find stores in the 1M ranked list by niche words and country',
    href: '#/discover',
    group: 'Research',
    step: 2,
    keywords: 'discover new brands tranco 1m domains finder niche words competitor sites',
  },
  {
    id: 'trends',
    title: 'Trends & demand',
    subtitle: 'Rising product words, Wikipedia demand and openFDA checks',
    href: '#/trends',
    group: 'Research',
    step: 2,
    keywords: 'trends demand fda wikipedia openfda seasonality google pinterest growing',
  },
  {
    id: 'shops',
    title: 'My shops',
    subtitle: 'Open looked-up stores to inspect margins, offers and policies',
    href: '#/shops',
    group: 'Product & Margin',
    step: 3,
    keywords: 'my shops library margin mrr ltv 24 month subscription rebill offer policies',
  },
  {
    id: 'prices',
    title: 'Price map',
    subtitle: 'Compare price per bottle, unit or serving across competitors',
    href: '#/prices',
    group: 'Product & Margin',
    step: 3,
    keywords: 'price map per unit serving bottle daily cost anchor compare pricing',
  },
  {
    id: 'words',
    title: 'Customer words',
    subtitle: 'Collect desires, pains, objections, customer profiles and message',
    href: '#/words',
    group: 'Creative & Ads',
    step: 4,
    keywords: 'customer words voc quotes avatar card mechanism belief shift positioning 9-step dossier',
  },
  {
    id: 'gaps',
    title: 'Gaps',
    subtitle: 'Find open price bands, offer gaps and price vs trust openings',
    href: '#/gaps',
    group: 'Product & Margin',
    step: 5,
    keywords: 'market gaps 2x2 positioning quality price trust quadrant competitor',
  },
  {
    id: 'tools-teardown',
    title: 'Check a page',
    subtitle: 'Inspect competitor product pages for missing proof, offers and risky words',
    href: '#/tools/teardown',
    group: 'Product & Margin',
    step: 5,
    keywords: 'check a page page teardown 9-block pdp audit timeline comparison table coa claims banned words',
  },
  {
    id: 'inside',
    title: "What's inside",
    subtitle: 'Compare hero active ingredients, blends and serving costs',
    href: '#/inside',
    group: 'Product & Margin',
    step: 5,
    keywords: 'inside supplement facts label ingredients active blend multi-ingredient',
  },
  {
    id: 'saved',
    title: 'All saved',
    subtitle: 'Swipe file of ads, shops, products, quotes and 12-ad matrix',
    href: '#/saved',
    group: 'Creative & Ads',
    step: 6,
    keywords: 'saved swipe file 12 ad matrix 60 30 10 unaware problem solution hook folders tags',
  },
  {
    id: 'tools-pacer',
    title: 'Time a script',
    subtitle: 'Time scripts at 2.5 words/sec, flag long cuts, digits and risky claims',
    href: '#/tools/pacer',
    group: 'Creative & Ads',
    step: 6,
    keywords: 'time a script script pacer vsl kling elevenlabs 2.5 words per second pacing scenes clips',
  },
  {
    id: 'tools-ads-doctor',
    title: 'Check ads',
    subtitle: 'Check Meta 24h/48h stop or raise rules and 150-char Google Shopping titles',
    href: '#/tools/ads-doctor',
    group: 'Creative & Ads',
    step: 7,
    keywords: 'check ads meta & google ads doctor facebook google shopping 150 char title cpc ctr cpp cpo roas kill scale 70 20 10',
  },
  {
    id: 'watch',
    title: 'Watch',
    subtitle: 'Recent changes in prices, offers, policies, funnels, rank and reviews',
    href: '#/watch',
    group: 'Research',
    step: 7,
    keywords: 'watch daily monitor tracked changes funnel price velocity rank',
  },
  {
    id: 'playbook-sourcing',
    title: 'Sourcing & first order',
    subtitle: 'Keep order 1 within 40% of your budget, run 10 factory checks and copy supplier messages',
    href: '#/playbook/sourcing',
    group: 'Playbook',
    step: 7,
    keywords: '40/60 sourcing factory gate capital moq verification 10/10 rfq template golden sample cny october',
  },
  {
    id: 'playbook-launch',
    title: 'Launch checks',
    subtitle: 'Phone test order, 5 post-purchase emails, 5 starter apps and creator links',
    href: '#/playbook/launch',
    group: 'Playbook',
    step: 7,
    keywords: 'pre-launch launch test order retention 5 emails loop loyalty 50 customer creator utm discount link',
  },
  {
    id: 'playbook-tasks',
    title: 'Weekly tasks',
    subtitle: 'Sort weekly launch tasks by important and urgent',
    href: '#/playbook/tasks',
    group: 'Playbook',
    keywords: 'weekly task square eisenhower urgent important todo planner schedule',
  },
  {
    id: 'compare',
    title: 'Compare shops',
    subtitle: 'Compare 2–4 stores side by side across price, reviews, offers and policies',
    href: '#/compare',
    group: 'Research',
    keywords: 'compare side by side stores currency fx benchmarks',
  },
  {
    id: 'guide',
    title: 'How it works',
    subtitle: 'Launch steps and plain-English guide to every score',
    href: '#/guide',
    group: 'Help',
    keywords: 'guide help tutorial dictionary walkthrough explain scores',
  },
  {
    id: 'tour-start',
    title: 'Guided tour',
    subtitle: '30-second walkthrough of Search, Quick jump and Brand Playbook',
    href: '#/search',
    group: 'Help',
    keywords: 'tour walkthrough onboarding tutorial beginner start interactive guide',
    badge: 'Tour',
    action: 'start-tour',
  },
  {
    id: 'launch-brief',
    title: 'Launch readiness brief',
    subtitle: '6-gate launch check, Markdown download and Claude review prompt',
    href: '#/playbook',
    group: 'Playbook',
    step: 7,
    keywords: 'ready to launch brief readiness scorecard export markdown download md audit go no-go gates',
    badge: 'Brief',
  },
  {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Language, screen mode, Connect AI, backup and niches',
    href: '#/settings',
    group: 'Settings',
    keywords: 'settings preferences options niches',
  },
  {
    id: 'settings-language',
    title: 'Language',
    subtitle: 'Switch between English and Arabic',
    href: '#/settings/general',
    group: 'Settings',
    keywords: 'language english arabic rtl i18n locale',
  },
  {
    id: 'settings-screen',
    title: 'Screen mode',
    subtitle: 'Follow Windows, or choose Light or Dark',
    href: '#/settings/general',
    group: 'Settings',
    keywords: 'screen mode dark light theme appearance colour color windows',
  },
  {
    id: 'settings-ai',
    title: 'Connect AI',
    subtitle: 'Create or disconnect MCP codes for Claude Code and other AI apps',
    href: '#/settings/ai',
    group: 'Settings',
    keywords: 'connect ai mcp claude code desktop cursor token code permission',
  },
  {
    id: 'settings-about',
    title: 'About BrandPilot',
    subtitle: 'What this tool is and what it does',
    href: '#/settings/about',
    group: 'Settings',
    keywords: 'about what is brandpilot info help privacy',
  },
  {
    id: 'settings-backup',
    title: 'Backup',
    subtitle: 'Check your last backup, folder path, or back up now',
    href: '#/settings/data',
    group: 'Settings',
    keywords: 'backup data database folder save copy',
  },
];

function shopToCommand(shop: ShopCommandInput): PaletteCommand {
  const countText = typeof shop.productCount === 'number' && shop.productCount > 0 ? `${shop.productCount} products` : 'store report';
  return {
    id: `shop:${shop.domain}`,
    title: shop.name || shop.domain,
    subtitle: `${shop.domain} · ${countText}`,
    href: `#/shop/${encodeURIComponent(shop.domain)}`,
    group: 'Shops',
    keywords: `${shop.domain} ${shop.name} ${shop.tracked ? 'tracked' : 'shop report'}`,
    badge: shop.tracked ? 'Tracked' : 'Shop',
  };
}

function scoreCommand(cmd: PaletteCommand, tokens: string[], normalizedQuery: string): number {
  const title = cmd.title.toLowerCase();
  const subtitle = cmd.subtitle.toLowerCase();
  const keywords = cmd.keywords.toLowerCase();
  const group = cmd.group.toLowerCase();
  const stepText = cmd.step ? `step ${cmd.step} step${cmd.step}` : '';
  const all = `${title} ${keywords} ${subtitle} ${group} ${stepText}`;

  for (const tok of tokens) {
    if (!all.includes(tok)) return -1;
  }

  let score = 0;
  if (title.startsWith(normalizedQuery)) score += 120;
  else if (title.includes(normalizedQuery)) score += 70;

  if (cmd.step && (normalizedQuery === `step ${cmd.step}` || normalizedQuery === `step${cmd.step}`)) {
    score += 110;
  }

  for (const tok of tokens) {
    if (title.startsWith(tok)) score += 90;
    else if (title.includes(tok)) score += 50;
    if (keywords.startsWith(tok)) score += 35;
    else if (keywords.includes(tok)) score += 25;
    if (subtitle.includes(tok)) score += 12;
  }

  if (cmd.badge === 'Tracked') score += 8;
  return score;
}

/** Filters built-in Playbook tools and workspace shops for the Ctrl+K Quick Jump palette. */
export function filterCommands(
  query: string,
  shops: ShopCommandInput[] = [],
  limit = 12,
): PaletteCommand[] {
  const cap = Math.max(1, limit);
  const shopCommands = [...shops]
    .sort((a, b) => Number(Boolean(b.tracked)) - Number(Boolean(a.tracked)))
    .map(shopToCommand);

  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    const reservedShops = Math.min(shopCommands.length, 3);
    const toolLimit = Math.max(0, cap - reservedShops);
    return [...COMMANDS.slice(0, toolLimit), ...shopCommands.slice(0, reservedShops)].slice(0, cap);
  }

  const tokens = normalized.split(' ').filter(Boolean);
  const scored: { cmd: PaletteCommand; score: number; order: number }[] = [];
  const pool = [...COMMANDS, ...shopCommands];

  pool.forEach((cmd, idx) => {
    const s = scoreCommand(cmd, tokens, normalized);
    if (s >= 0) scored.push({ cmd, score: s, order: idx });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, cap).map((entry) => entry.cmd);
}

/** Selects the highest-priority unfinished Playbook stage and primary action for the user. */
export function pickNextMove(stages: PlaybookStage[]): NextMove {
  const totalCount = stages.length || 7;
  const doneCount = stages.filter((s) => s.status === 'done').length;
  const percent = stages.length ? Math.round((doneCount / totalCount) * 100) : 0;
  const target = stages.find((s) => s.status === 'next') ?? stages.find((s) => s.status !== 'done');

  if (!stages.length) {
    return {
      doneCount: 0,
      totalCount,
      percent: 0,
      allDone: false,
      step: 1,
      title: 'Pick one country where people pay by card',
      courseSection: 'Sec 01 · Mindset & Market Card',
      progressText: 'Tick what is true for you. Then you see the country that fits, with its costs and payment methods.',
      rule: 'Choose one country before you pick a product. Avoid countries where most people pay cash on delivery.',
      primaryHref: '#/playbook',
      primaryLabel: 'Choose your country',
    };
  }

  if (!target) {
    return {
      doneCount,
      totalCount,
      percent: 100,
      allDone: true,
      step: totalCount,
      title: 'All 7 launch steps complete',
      courseSection: 'Launch & Scale Ready',
      progressText: 'Country, competitors, margin, customer words, gaps, ads and tracking are all checked.',
      rule: 'Place a last test order on your phone before you spend more on ads.',
      primaryHref: '#/playbook/launch',
      primaryLabel: 'Open launch checks',
    };
  }

  const primaryHref = target.links[0]?.href ?? '#/playbook';
  const primaryLabel = target.links[0]?.label ?? 'Open Brand Playbook';

  return {
    doneCount,
    totalCount,
    percent,
    allDone: false,
    step: target.step,
    title: target.title,
    courseSection: target.courseSection,
    progressText: target.progressText,
    rule: target.rule,
    primaryHref,
    primaryLabel,
  };
}

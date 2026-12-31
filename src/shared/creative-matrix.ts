// Playbook 12-Asset Creative Matrix (6 Videos + 6 Statics, 60% Problem / 30% Solution / 10% Unaware).

import { AD_AWARENESS, type AdAwareness, type Item } from './types.ts';

export const AWARENESS_LABELS: Record<AdAwareness, string> = {
  unaware: 'Unaware (10%)',
  problem: 'Problem Aware (60%)',
  solution: 'Solution Aware (30%)',
  product: 'Product Aware (Retarget)',
  most: 'Most Aware (Warm/Offer)',
};

export interface HookInspection {
  leaksProduct: boolean;
  note: string;
}

export function inspectHookLine(hookText: string, productKeyword = ''): HookInspection {
  const firstLine = hookText.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!firstLine) return { leaksProduct: false, note: 'Add your opening line-1 hook.' };

  const kw = productKeyword.trim().toLowerCase();
  const hitsKw = kw.length >= 3 && firstLine.toLowerCase().includes(kw);
  const genericProductLeak = /\b(?:our|my|this)\s+(?:capsule|gummies|gummy|powder|supplement|formula|brand|product|drops?)\b/i.test(firstLine);

  if (hitsKw || genericProductLeak) {
    return {
      leaksProduct: true,
      note: 'Line 1 names the product/ingredient — this targets Stages 4-5 instead of cold Stages 1-3.',
    };
  }
  return {
    leaksProduct: false,
    note: 'Clean cold hook (leads with pain or curiosity before revealing the product).',
  };
}

export interface CreativeMatrixSummary {
  totalAds: number;
  videos: number;
  statics: number;
  untypedFormat: number;
  awarenessCounts: Record<AdAwareness, number> & { unset: number };
  problemPercent: number;
  solutionPercent: number;
  unawarePercent: number;
  hookLeakIds: number[];
  readyForLaunch: boolean;
  summary: string;
}

export function isColdAwareness(aw?: AdAwareness): boolean {
  return !aw || aw === 'unaware' || aw === 'problem' || aw === 'solution';
}

export function evaluateCreativeMatrix(items: Item[], productKeyword = ''): CreativeMatrixSummary {
  const ads = items.filter((i) => i.type === 'ad');
  const videos = ads.filter((a) => a.details.format === 'video').length;
  const statics = ads.filter((a) => a.details.format === 'image' || a.details.format === 'carousel').length;
  const untypedFormat = ads.length - videos - statics;

  const awarenessCounts: Record<AdAwareness, number> & { unset: number } = {
    unaware: 0,
    problem: 0,
    solution: 0,
    product: 0,
    most: 0,
    unset: 0,
  };
  const hookLeakIds: number[] = [];

  for (const ad of ads) {
    const aw = ad.details.awareness;
    if (aw && AD_AWARENESS.includes(aw)) awarenessCounts[aw]++;
    else awarenessCounts.unset++;

    const line = ad.details.hookText || ad.details.adCopy || '';
    if (line && isColdAwareness(aw)) {
      if (inspectHookLine(line, productKeyword).leaksProduct) hookLeakIds.push(ad.id);
    }
  }

  const coldTotal = awarenessCounts.problem + awarenessCounts.solution + awarenessCounts.unaware;
  const denom = Math.max(1, coldTotal);
  const problemPercent = coldTotal ? Math.round((awarenessCounts.problem / denom) * 100) : 0;
  const solutionPercent = coldTotal ? Math.round((awarenessCounts.solution / denom) * 100) : 0;
  const unawarePercent = coldTotal ? Math.round((awarenessCounts.unaware / denom) * 100) : 0;

  const readyForLaunch =
    ads.length >= 12 &&
    videos >= 6 &&
    statics >= 6 &&
    awarenessCounts.problem >= 5 &&
    awarenessCounts.solution >= 2;

  const summary = readyForLaunch
    ? `Ready: ${videos} videos and ${statics} images (${problemPercent}% know the problem, ${solutionPercent}% a solution, ${unawarePercent}% neither).`
    : `${ads.length}/12 ads saved: ${videos}/6 videos and ${statics}/6 images.${videos >= 6 && statics >= 6 ? ' The mix is not right yet: aim for 60% who know the problem and 30% who know a solution.' : ''}`;

  return {
    totalAds: ads.length,
    videos,
    statics,
    untypedFormat,
    awarenessCounts,
    problemPercent,
    solutionPercent,
    unawarePercent,
    hookLeakIds,
    readyForLaunch,
    summary,
  };
}

export type CreativeFormatGroup = 'video' | 'static';
export type ColdAwareness = 'problem' | 'solution' | 'unaware';

export interface CreativeSlotBlueprint {
  id: string;
  label: string;
  formatGroup: CreativeFormatGroup;
  prefillFormat: 'video' | 'image';
  awareness: ColdAwareness;
}

export interface CreativeSlot extends CreativeSlotBlueprint {
  item: Item | null;
  hookLeak: boolean;
}

export const LAUNCH_BATCH_BLUEPRINT: readonly CreativeSlotBlueprint[] = [
  { id: 'v-prob-1', label: 'Problem Video #1', formatGroup: 'video', prefillFormat: 'video', awareness: 'problem' },
  { id: 'v-prob-2', label: 'Problem Video #2', formatGroup: 'video', prefillFormat: 'video', awareness: 'problem' },
  { id: 'v-prob-3', label: 'Problem Video #3', formatGroup: 'video', prefillFormat: 'video', awareness: 'problem' },
  { id: 'v-prob-4', label: 'Problem Video #4', formatGroup: 'video', prefillFormat: 'video', awareness: 'problem' },
  { id: 'v-sol-1', label: 'Solution Video #1', formatGroup: 'video', prefillFormat: 'video', awareness: 'solution' },
  { id: 'v-sol-2', label: 'Solution Video #2', formatGroup: 'video', prefillFormat: 'video', awareness: 'solution' },
  { id: 's-prob-1', label: 'Problem Static #1', formatGroup: 'static', prefillFormat: 'image', awareness: 'problem' },
  { id: 's-prob-2', label: 'Problem Static #2', formatGroup: 'static', prefillFormat: 'image', awareness: 'problem' },
  { id: 's-prob-3', label: 'Problem Static #3', formatGroup: 'static', prefillFormat: 'image', awareness: 'problem' },
  { id: 's-sol-1', label: 'Solution Static #1', formatGroup: 'static', prefillFormat: 'image', awareness: 'solution' },
  { id: 's-sol-2', label: 'Solution Static #2', formatGroup: 'static', prefillFormat: 'image', awareness: 'solution' },
  { id: 's-unaware-1', label: 'Unaware Static #1', formatGroup: 'static', prefillFormat: 'image', awareness: 'unaware' },
];

function matchesFormatGroup(format: Item['details']['format'], group: CreativeFormatGroup): boolean {
  if (group === 'video') return format === 'video';
  return format === 'image' || format === 'carousel';
}

/** Maps saved ad items onto the 12-slot Playbook cold launch matrix (6 Videos + 6 Statics). */
export function buildCreativeSlots(items: Item[], productKeyword = ''): CreativeSlot[] {
  const ads = items.filter((i) => i.type === 'ad').sort((a, b) => a.id - b.id);
  const used = new Set<number>();

  return LAUNCH_BATCH_BLUEPRINT.map((bp) => {
    const match = ads.find(
      (ad) =>
        !used.has(ad.id) &&
        matchesFormatGroup(ad.details.format, bp.formatGroup) &&
        ad.details.awareness === bp.awareness,
    );
    if (!match) {
      return { ...bp, item: null, hookLeak: false };
    }
    used.add(match.id);
    const line = match.details.hookText || match.details.adCopy || '';
    const hookLeak = line ? inspectHookLine(line, productKeyword).leaksProduct : false;
    return { ...bp, item: match, hookLeak };
  });
}

const AWARENESS_NAME: Record<ColdAwareness, string> = {
  problem: 'Problem Aware',
  solution: 'Solution Aware',
  unaware: 'Unaware',
};

function itemTitle(item: Item): string {
  return item.title.trim() || `Ad #${item.id}`;
}

function firstHookLine(item: Item): string {
  const raw = (item.details.hookText ?? '').trim() || (item.details.adCopy ?? '').trim();
  return (raw.split(/\r?\n/)[0] ?? '').trim();
}

/** Builds a bounded Ask Claude prompt to generate only the missing launch matrix slots (or QA a full 12/12 batch). */
export function missingCreativeSlotsPrompt(slots: CreativeSlot[], contextLabel = ''): string {
  const filled = slots.filter((s) => s.item !== null);
  const missing = slots.filter((s) => s.item === null);
  const scope = contextLabel.trim() ? ` (${contextLabel.trim()})` : '';
  const leakCount = filled.filter((s) => s.hookLeak).length;

  const existingLines = filled.length
    ? filled.map((s) => {
        const title = itemTitle(s.item!);
        const hook = firstHookLine(s.item!);
        return `- [${s.label}] ${title}${hook ? ` — Hook: "${hook.slice(0, 90)}"` : ''}${s.hookLeak ? ' [Line-1 product leak]' : ''}`;
      })
    : ['- None saved in this 12-slot launch batch yet.'];

  if (missing.length === 0) {
    const qa = [
      `Run a pre-launch 12-Ad Matrix QA audit${scope}: all 12/12 slots are filled (6 Videos + 6 Statics, 60/30/10 cold split).`,
      `Line-1 cold hook leaks flagged locally: ${leakCount}.`,
      '',
      'Filled 12-Slot Batch:',
      ...existingLines,
      '',
      'Questions:',
      '1. Check angle diversity: do any two ads repeat the same avatar/pain trigger so Meta Andromeda might cluster them?',
      '2. Verify cold Line 1 discipline: rewrite any Line 1 hook that names a product, ingredient, or "our formula" too early.',
      '3. Recommend which 3–4 strongest concepts to fund first in our ABO launch test.',
    ].join('\n');
    return qa.length <= 6_000 ? qa : `${qa.slice(0, 5_980)}\n...[trimmed]`;
  }

  const counts = new Map<string, number>();
  for (const s of missing) {
    const noun = s.formatGroup === 'video' ? 'Video' : 'Static';
    const key = `${AWARENESS_NAME[s.awareness]} ${noun}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const missingSummary = Array.from(counts.entries()).map(([label, n]) => `- ${n} ${label}${n > 1 ? 's' : ''}`);

  const full = [
    `Fill the ${missing.length} missing slot${missing.length === 1 ? '' : 's'} of my 12-Ad Launch Batch${scope} (${filled.length}/12 ready so far).`,
    '',
    'Missing Slots Needed (6 Videos + 6 Statics · 60% Problem / 30% Solution / 10% Unaware):',
    ...missingSummary,
    '',
    'Already Saved in Batch (do NOT repeat these angles/hooks):',
    ...existingLines,
    '',
    'Rules:',
    '1. Never name the product, ingredient, or "our formula" in Line 1 of cold Problem/Unaware hooks — lead with daily pain or curiosity.',
    '2. Keep claims Meta/Google compliant (no cure, reverse, disease, or weight-loss before/after promises).',
    '3. For each missing slot, give: Angle, Avatar, non-salesy Line-1 Hook, concise body direction, and visual concept.',
  ].join('\n');

  return full.length <= 6_000 ? full : `${full.slice(0, 5_980)}\n...[trimmed]`;
}

export interface SlotPrefillTemplate {
  title: string;
  angle: string;
  hookText: string;
}

/** Returns beginner-safe cold hook starter fields for an empty Creative Matrix slot (no product name leak in Line 1). */
export function slotPrefillTemplate(slot: CreativeSlotBlueprint): SlotPrefillTemplate {
  if (slot.awareness === 'problem') {
    return slot.formatGroup === 'video'
      ? {
          title: slot.label,
          angle: 'Daily frustration & failed quick fixes',
          hookText: 'Still waking up exhausted even after 8 hours in bed?',
        }
      : {
          title: slot.label,
          angle: 'Visible pain callout vs ignored root cause',
          hookText: 'Why afternoon crashes keep getting worse after 30',
        };
  }
  if (slot.awareness === 'solution') {
    return slot.formatGroup === 'video'
      ? {
          title: slot.label,
          angle: 'Why single-ingredient fixes fall short',
          hookText: 'Most people try one generic fix and wonder why nothing changes',
        }
      : {
          title: slot.label,
          angle: 'Old way vs Root Mechanism comparison',
          hookText: '3 reasons the usual morning routine stops working',
        };
  }
  return {
    title: slot.label,
    angle: 'Curiosity / counter-intuitive daily habit',
    hookText: 'The quiet evening habit draining your energy without you noticing',
  };
}

function mdCell(s: string): string {
  return s.trim().replace(/\r?\n+/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

/** Formats the 12-Asset Creative Matrix board as a portable Markdown table. */
export function formatCreativeMatrixMarkdown(
  slots: CreativeSlot[],
  matrix: CreativeMatrixSummary,
  contextLabel = '',
): string {
  const cleanHeading = contextLabel.trim().replace(/\r?\n+/g, ' ');
  const scope = cleanHeading ? ` (${cleanHeading})` : '';
  const filled = slots.filter((s) => s.item !== null);
  const slotVideos = filled.filter((s) => s.formatGroup === 'video').length;
  const slotStatics = filled.filter((s) => s.formatGroup === 'static').length;
  const slotLeaks = filled.filter((s) => s.hookLeak).length;
  const lines = [
    `# 12-Asset Creative Matrix${scope}`,
    `- Filled: ${filled.length}/12 (${slotVideos}/6 Videos · ${slotStatics}/6 Statics · ${matrix.problemPercent}% Problem / ${matrix.solutionPercent}% Solution / ${matrix.unawarePercent}% Unaware)`,
  ];
  if (slotLeaks > 0) {
    lines.push(`- Warning: ${slotLeaks} Line-1 cold hook leak(s) flagged`);
  }
  lines.push(
    '',
    '| Slot | Format | Awareness | Status | Ad Title | Line-1 Hook |',
    '| --- | --- | --- | --- | --- | --- |',
  );
  for (const s of slots) {
    const fmt = s.formatGroup === 'video' ? 'Video' : 'Static';
    const awareness = AWARENESS_NAME[s.awareness];
    const status = s.item ? `[x]${s.hookLeak ? ' [Line-1 leak]' : ''}` : '[ ]';
    const title = s.item ? mdCell(itemTitle(s.item)) : '—';
    const rawHook = s.item ? firstHookLine(s.item) : '';
    const hook = rawHook ? mdCell(rawHook) : '—';
    lines.push(`| ${mdCell(s.label)} | ${fmt} | ${awareness} | ${status} | ${title} | ${hook} |`);
  }
  return lines.join('\n');
}

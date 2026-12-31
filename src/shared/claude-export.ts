// Ready-made messages to paste into Claude for a free breakdown (spec §8).
import { policiesText } from './policies.ts';
import { funnelsText } from './funnels.ts';
export { demandPrompt } from './demand.ts';
import { launchInsight, rankInsight } from './insights.ts';
import { money, watchReportText } from './report-text.ts';
import { QUOTE_SOURCE_LABELS, type Item, type Niche, type QuoteSource } from './types.ts';
import { ALL_NICHES_TEXT, nicheName } from './niche-registry.ts';
import type { PriceRow, PriceTab } from './price-map.ts';
import { VOICE_KINDS, VOICE_LABELS, type VoiceKind } from './voice.ts';
import type { ShopReport } from './shop.ts';
import type { WatchReport } from './watch.ts';
import { CLAIMS_TITLE, itemLines, NOT_PRODUCT_NOTE, PRESSURE_TITLE, riskyLine, scoreLine, type Teardown } from './teardown.ts';
import { scorecardLines } from './scorecard.ts';
import { insideLines } from './inside.ts';
import { signedReviews } from './reviews.ts';
import { SHAPE_NOTE } from './reviews.ts';
import type { GapsResult } from './gaps.ts';
import { AWARENESS_STAGE_META, type DossierInput } from './dossier.ts';

export const MAX_EXPORT_CHARS = 30_000;

const nicheText = (niche: Niche | null) => nicheName(niche) ?? ALL_NICHES_TEXT;

/** Instruction + header, then as many blocks as fit; says how many were left out. */
function assemble(parts: { instruction: string; header: string; blocks: string[]; unit: string }): string {
  const head = `${parts.instruction}\n\n${parts.header}`.trimEnd() + '\n';
  const room = MAX_EXPORT_CHARS - head.length - 120; // space for the "left out" line
  let body = '';
  let kept = 0;
  for (const block of parts.blocks) {
    if (body.length + block.length + 1 > room) break;
    body += `\n${block}`;
    kept++;
  }
  const left = parts.blocks.length - kept;
  const tail = left > 0 ? `\n\n(${left} ${parts.unit} left out to keep this under 30,000 characters.)\n` : '\n';
  return (head + body).trimEnd() + tail;
}

function shopFacts(r: ShopReport): string[] {
  const s = r.stats;
  const lines = [
    `## ${r.name} (${r.domain})`,
    `- Website: ${r.url}`,
    r.country && `- Based in: ${r.country}`,
    r.description && `- Says about itself: ${r.description}`,
    r.productsAvailable
      ? `- Products: ${s.productCount}${r.productsTruncated ? '+' : ''} · new in 30 days: ${s.newLast30d} · new in 90 days: ${s.newLast90d}`
      : '- Products: not published by this store',
    s.minPrice !== null &&
      `- Prices: ${money(s.minPrice, r.currency)} – ${money(s.maxPrice, r.currency)}, median ${money(s.medianPrice, r.currency)}, ${Math.round((s.onSaleShare ?? 0) * 100)}% on sale`,
    r.productsAvailable && `- Launches: ${launchInsight(r.launchesByMonth).sentence}`,
    `- Traffic: ${rankInsight(r.ranks)?.sentence ?? 'not in the Tranco top 1 million sites'}`,
    ...scorecardLines(r.scorecard, r.currency),
    r.reviews
      ? `- Reviews (via ${r.reviews.source}): ${r.reviews.total.toLocaleString('en')} total${r.reviews.growth30d !== null ? `, ${signedReviews(r.reviews.growth30d)} in 30 days` : ''}`
      : `- Reviews: ${r.reviewsUnavailable ?? 'no review-platform readings yet — reviews written on the page are not counted'}`,
    r.reviewPlatforms.shapeWarning && `- ${SHAPE_NOTE}`,
    r.reviewPlatforms.trustpilot && `- Trustpilot: ${r.reviewPlatforms.trustpilot.count.toLocaleString('en')} reviews for the whole store${r.reviewPlatforms.trustpilot.rating !== null ? `, TrustScore ${r.reviewPlatforms.trustpilot.rating}` : ''}`,
    r.offers && `- Offers: ${r.offers.headline}`,
    ...policiesText(r.policies),
    ...funnelsText(r.funnels ?? null),
  ];
  const byCategory = new Map<string, string[]>();
  for (const t of r.tech) byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t.name]);
  for (const [category, names] of byCategory) lines.push(`- ${category}: ${names.join(', ')}`);
  return lines.filter((l): l is string => Boolean(l));
}

export function shopPrompt(r: ShopReport): string {
  const products = r.products.map((p) => {
    const price = p.price === null ? '' : ` — ${money(p.price, r.currency)}`;
    const was = p.compareAtPrice !== null ? ` (was ${money(p.compareAtPrice, r.currency)})` : '';
    const added = p.createdAt ? ` — added ${p.createdAt.slice(0, 10)}` : '';
    return `- ${p.title}${price}${was}${added}`;
  });
  const offers = (r.offers?.products ?? []).map((o) => {
    const bits = [
      o.tiers.length && `bundles: ${o.tiers.map((t) => `${t.label} ${money(t.price, r.currency)}`).join(', ')}`,
      o.subscriptions.length && `subscribe & save: ${o.subscriptions.map((s) => `${s.percent}% ${s.label}`).join(', ')}`,
      o.guarantee && `${o.guarantee.days}-day guarantee`,
    ].filter(Boolean);
    return bits.length ? `- Offer on ${o.title}: ${bits.join('; ')}` : '';
  });
  return assemble({
    instruction:
      `Analyse this competitor in ${nicheText(r.niche)}: positioning, offer strategy, product strategy, ` +
      'what its momentum says about the brand and what to watch, and what I should copy or avoid. Be specific and practical.',
    header: shopFacts(r).join('\n') + '\n\n### Products (newest first)',
    blocks: [...offers.filter(Boolean), ...products],
    unit: 'products',
  });
}

export function comparePrompt(rs: ShopReport[]): string {
  return assemble({
    instruction:
      'Compare these competitors: who is growing, how their offers and prices differ, ' +
      'and where there is a gap I could use with my own brand.',
    header: '',
    blocks: rs.map((r) => shopFacts(r).join('\n') + '\n'),
    unit: 'shops',
  });
}

export function watchPrompt(w: WatchReport): string {
  return assemble({
    instruction:
      'Here is what my tracked competitors changed. What stands out, what might they be testing, ' +
      'and what should I do next?',
    header: watchReportText(w),
    blocks: [],
    unit: 'shops',
  });
}

const VOICE_HEADINGS: Record<VoiceKind, string> = { desire: 'Desires', pain: 'Pains', objection: 'Objections', result: 'Results' };

export const VOICE_REQUEST =
  'From these real customer words: 1) describe 2–3 customer avatars (who they are, situation, what they tried before), ' +
  '2) list the top desires and pains in their own words, 3) list objections and how an offer could answer each, ' +
  "4) write 10 ad hooks that use their language. Don't make medical claims (cure, treat, prevent); keep claims to what customers report.";

/**
 * Customer words grouped by kind. Each sentence appears once, under its first kind, with its other
 * kinds noted. Unmarked sentences are left out. Too long: the largest group loses lines from its end.
 */
export function voicePrompt(input: {
  sentences: { text: string; kinds: readonly VoiceKind[]; matches?: string[] }[];
  topic?: string;
  source?: QuoteSource;
  niche?: Niche | null;
  /** Where saved quotes come from (a folder or filter), for the Saved page. */
  scope?: string;
}): string {
  const groups = new Map<VoiceKind, string[]>(VOICE_KINDS.map((k) => [k, []]));
  for (const s of input.sentences) {
    const kinds = VOICE_KINDS.filter((k) => s.kinds.includes(k));
    if (kinds.length === 0) continue;
    const also = kinds.slice(1).map((k) => VOICE_LABELS[k]);
    groups.get(kinds[0])!.push(`- ${s.text}${also.length ? ` (also: ${also.join(', ')})` : ''}`);
  }
  const facts = [
    input.scope && `- From: ${input.scope}`,
    input.topic && `- Product or topic: ${input.topic}`,
    input.source && `- Source: ${QUOTE_SOURCE_LABELS[input.source]}`,
    nicheName(input.niche) && `- Niche: ${nicheName(input.niche)}`,
  ].filter(Boolean);
  const head = [VOICE_REQUEST, '', 'Customer words I collected:', ...facts].join('\n');
  const render = () =>
    VOICE_KINDS.filter((k) => groups.get(k)!.length)
      .map((k) => `## ${VOICE_HEADINGS[k]}\n${groups.get(k)!.join('\n')}`)
      .join('\n\n');
  const room = MAX_EXPORT_CHARS - head.length - 120; // space for the "left out" line
  let size = render().length;
  let left = 0;
  while (size > room) {
    const largest = [...groups.values()].reduce((a, b) => (b.length > a.length ? b : a));
    if (!largest.length) break;
    size -= largest.pop()!.length + 1;
    left++;
  }
  const tail = left ? `\n\n(${left} lines left out to fit the limit.)` : '';
  return `${head}\n\n${render()}${tail}\n`;
}

/** Price map: the cheapest, middle and priciest 10 rows of one unit tab, for a pricing read. */
export function pricePrompt(input: { keyword: string; tab: PriceTab }): string {
  const { rows, unitWord } = input.tab;
  const mid = Math.max(0, Math.floor(rows.length / 2) - 5);
  const picked = [...new Set([...rows.slice(0, 10), ...rows.slice(mid, mid + 10), ...rows.slice(-10)])];
  const line = (r: PriceRow) =>
    `- ${r.title}${r.variant ? ` (${r.variant})` : ''} — ${r.shopName} (${r.domain})` +
    `${r.sizeText ? ` · ${r.sizeText}` : ''} · ${money(r.price, r.currency)} · ${money(r.perUnit, r.currency)} ${unitWord}` +
    `${r.perUnitUsd !== null && r.currency !== 'USD' ? ` (≈ $${r.perUnitUsd < 0.01 ? r.perUnitUsd.toFixed(4) : r.perUnitUsd.toFixed(2)})` : ''}` +
    `${r.bestSeller ? ` · #${r.bestSeller.position} in ${r.bestSeller.list}` : ''}`;
  return assemble({
    instruction:
      `Read these prices for "${input.keyword}" ${unitWord}: where the cheap, middle and premium ends are, which stores own ` +
      'which position, where there is room for a new offer, and a price I could launch at with a reason. ' +
      'Best-seller places come from each store\'s own "best sellers" collection.',
    header: `Price map: "${input.keyword}" — ${input.tab.label} (${rows.length} products)\n${input.tab.summary}`,
    blocks: picked.map(line),
    unit: 'products',
  });
}

/** A page teardown, for ideas on improving the user's own page. */
export function teardownPrompt(t: Teardown): string {
  return assemble({
    instruction:
      "Read this teardown of a competitor's product page: what this page does well, what's missing, and 5 concrete " +
      'changes for my own page selling a similar product. Items marked ? were not seen. Reviews count only from a review ' +
      'platform; the claims below are what the page says about itself and can\'t be checked. For the pressure tactics ' +
      '(often fake), suggest honest alternatives that still help people decide.',
    header: `${t.title ?? t.url} — ${t.domain}\n${t.url}\n${scoreLine(t)}${t.isProductPage ? '' : `\n${NOT_PRODUCT_NOTE}`}`,
    blocks: [
      ...itemLines(t),
      ...(t.claims?.length ? [`${CLAIMS_TITLE}:`, ...t.claims.map((q) => `- "${q.text}"`)] : []),
      ...(t.pressure?.length ? [`${PRESSURE_TITLE}:`, ...t.pressure.map((q) => `- "${q.text}"`)] : []),
      ...(t.risky.length ? ['Risky wording:', ...t.risky.map(riskyLine)] : []),
      ...(t.inside ? ["What's inside (amounts as written on the page):", ...insideLines(t.inside)] : []),
    ],
    unit: 'lines',
  });
}

export function itemsPrompt(items: Item[], scope: string): string {
  if (items.length && items.every((it) => it.type === 'quote')) {
    return voicePrompt({
      sentences: items.map((it) => ({ text: it.details.quoteText ?? it.title, kinds: it.details.kinds ?? [] })),
      scope,
    });
  }
  const label = { ad: 'Ad', shop: 'Shop', product: 'Product', quote: 'Quote' } as const;
  const blocks = items.map((it) => {
    const d = it.details;
    const lines = [
      `### ${label[it.type]}: ${it.title}`,
      d.kinds?.length && `- Kind: ${d.kinds.map((k) => VOICE_LABELS[k]).join(', ')}`,
      d.source && `- Source: ${QUOTE_SOURCE_LABELS[d.source]}`,
      d.topic && `- Product or topic: ${d.topic}`,
      it.url && `- Link: ${it.url}`,
      nicheName(it.niche) && `- Niche: ${nicheName(it.niche)}`,
      d.platform && `- Platform: ${d.platform}${d.format ? ` (${d.format})` : ''}`,
      d.advertiser && `- Advertiser: ${d.advertiser}`,
      d.countries?.length && `- Countries: ${d.countries.join(', ')}`,
      d.firstSeen && `- First seen: ${d.firstSeen}`,
      d.adCopy && `- Ad copy: ${d.adCopy}`,
      d.cta && `- Call to action: ${d.cta}`,
      d.landingUrl && `- Landing page: ${d.landingUrl}`,
      d.domain && `- Shop: ${d.domain}`,
      d.price !== undefined && `- Price: ${money(d.price, d.currency ?? null)}`,
      d.shopDomain && `- Sold by: ${d.shopDomain}`,
      it.imageUrl?.startsWith('http') && `- Image: ${it.imageUrl}`,
      it.rating && `- My rating: ${it.rating}/5`,
      it.tags.length && `- Tags: ${it.tags.join(', ')}`,
      it.notes && `- My notes: ${it.notes}`,
    ];
    return lines.filter(Boolean).join('\n') + '\n';
  });
  return assemble({
    instruction:
      'For each ad: hook, angle, offer, why it works, and one idea I could test for my own brand. ' +
      'For shops and products: what makes them worth studying.',
    header: `Saved items from: ${scope}`,
    blocks,
    unit: 'items',
  });
}

export function intenseMarketResearchPrompt(r: ShopReport): string {
  const hero = r.scorecard.hero?.title ?? r.products[0]?.title ?? r.name;
  return assemble({
    instruction:
      'Run this 9-Step Market Research Dossier for a beginner launching a subscription brand competing in this niche. Keep every output structured and practical:\n' +
      '1. Surface Desire vs Deep Emotional Desire (Body / Appearance / Performance / Well-being).\n' +
      '2. Direct competitors (exact form) & indirect competitors (cheaper substitutes).\n' +
      '3. 2+ Buyer Avatars (Self-Buyer + Caregiver/Spouse: triggers, failed past solutions, objections).\n' +
      '4. 4-Theme Voice-of-Customer extraction (pain, failed attempts, hesitations, hoped outcomes).\n' +
      '5. Diagnose Awareness Stage (1-5) and Market Sophistication (1-5) and explain why Stages 2-3 cold fit.\n' +
      '6. Unique Mechanism chain (USP -> why past solutions failed -> logical Root Mechanism).\n' +
      '7. Draft a Positioning Statement that passes the Brand-Name Swap Test.\n' +
      '8. List 3 ad-policy compliance red lines (never promise medical cures, GLP-1, or hormone resets).\n' +
      '9. Give me a 5-point Manual Verification Checklist I must check in live competitor reviews before sourcing.',
    header: `Reference competitor: ${r.name} (${r.domain}) — Hero: ${hero}`,
    blocks: shopFacts(r),
    unit: 'facts',
  });
}

export function positioning2x2Prompt(nicheLabel: string, result: GapsResult): string {
  const rows = [...(result.mine ? [result.mine] : []), ...result.heroes].slice(0, 25);
  const blocks = rows.map((h) =>
    [
      `- ${h.shopName} (${h.domain}): ${h.title}`,
      h.priceUsd !== null ? `$${h.priceUsd.toFixed(2)} USD` : h.price !== null ? `${h.price} ${h.currency ?? ''}` : 'no price',
      h.reviews ? `${h.reviews.count} verified reviews (${h.reviews.source})` : '0 verified reviews',
      `bundle=${h.offers.bundle ? 'yes' : 'no'}`,
      `sub=${h.offers.subscription !== null ? `${h.offers.subscription}%` : 'no'}`,
      h.offers.guarantee ? `${h.offers.guarantee}d guarantee` : 'no guarantee',
    ].join(' | '),
  );
  return assemble({
    instruction:
      'Build a 2x2 Price and trust map (X = Price USD, Y = Verified Trust & Offer Strength) for these competitors. ' +
      'Identify where competitors cluster, which quadrant is "High Trust + Fair Price", and give me 3 specific mechanism & offer moves to occupy an uncrowded winning spot.',
    header: `Price and trust map (2x2) — Niche: ${nicheLabel} (${rows.length} hero stores)`,
    blocks,
    unit: 'stores',
  });
}

export function creativeBatchPrompt(
  dossier: DossierInput,
  quotes: { text: string; kinds?: string[] }[],
): string {
  const avatarBlocks = dossier.avatars
    .filter((a) => a.label.trim() || a.who.trim())
    .map(
      (a) =>
        `Avatar (${a.role}): ${a.label} | Who: ${a.who} | Pain: ${a.painTrigger} | Failed: ${a.failedPastSolutions} | Objection: ${a.objection}`,
    );
  const bs = dossier.beliefShifts;
  const beliefLines = bs
    ? [
        bs.categorySkepticism.trim() && `Belief 1 (Category skepticism): ${bs.categorySkepticism.trim()}`,
        bs.pastFailure.trim() && `Belief 2 (Past failed attempt): ${bs.pastFailure.trim()}`,
        bs.medComparison.trim() && `Belief 3 (Alongside meds/routine): ${bs.medComparison.trim()}`,
        bs.brandDistrust.trim() && `Belief 4 (Brand proof / guarantee): ${bs.brandDistrust.trim()}`,
      ].filter((x): x is string => Boolean(x))
    : [];
  const quoteLines = quotes.slice(0, 40).map((q) => `- "${q.text}"${q.kinds?.length ? ` [${q.kinds.join(', ')}]` : ''}`);
  return assemble({
    instruction:
      'Write a cold-traffic Creative Batch following these launch guidelines:\n' +
      '- Give me 5 non-salesy hooks targeting cold buyers (NEVER name the product or brand in Line 1).\n' +
      '- Draft 3 distinct formats: (A) Storytelling UGC, (B) Problem/Reason Listicle, (C) Direct Mechanism Reveal.\n' +
      '- Address any limiting buyer beliefs listed below without medical cure or GLP-1/hormone claims.\n' +
      '- Turn the strongest script into an AIDA VSL storyboard split into <=5-second visual beats (~12 words per clip, digits written as words for voiceover, zero banned medical/before-after claims).',
    header:
      `Brand: ${dossier.brandName || 'My Brand'} | Target Awareness: ${AWARENESS_STAGE_META[dossier.targetAwareness].name}\n` +
      `Surface desire: ${dossier.surfaceDesire || '—'} | Deep (${dossier.deepDesireCategory}): ${dossier.deepDesire || '—'}\n` +
      `Root Mechanism: ${dossier.rootMechanism || '—'}\n` +
      `Positioning: ${dossier.positioningStatement || '—'}`,
    blocks: [
      ...avatarBlocks,
      ...beliefLines,
      ...(quoteLines.length ? ['Customer quotes to use verbatim:', ...quoteLines] : []),
    ],
    unit: 'quotes/avatars',
  });
}

export function googleAdsBuildPrompt(r: ShopReport): string {
  const hero = r.scorecard.hero?.title ?? r.products[0]?.title ?? r.name;
  return assemble({
    instruction:
      'Create a Google Ads launch plan for my competitor research below:\n' +
      '1. Split monthly budget into 70/20/10 (70% Standard Shopping, 20% Brand Search, 10% Testing Reserve).\n' +
      '2. Write 3 compliant 150-char Shopping Titles (Brand + Head Term + Mechanism + Audience + Kit, with high-intent terms front-loaded inside the first 70 chars).\n' +
      '3. List 15 starter Negative Keywords (DIY, free, Amazon, wholesale, dosage pdf, side effects).\n' +
      '4. Remind me of the Google Merchant Center compliance red lines (real address, matching prices, no medical cure claims, clear returns/shipping).',
    header: `Benchmark brand: ${r.name} (${r.domain}) | Hero: ${hero}`,
    blocks: shopFacts(r),
    unit: 'facts',
  });
}

export function googleSearchAuditPrompt(input: {
  brandName: string;
  headTerm: string;
  breakEvenRoas: number;
  currentRoas: number;
  searchTermsText: string;
}): string {
  const terms = input.searchTermsText
    .split(/\r?\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 120);
  return assemble({
    instruction:
      'Audit my Google Shopping / Generic Search terms report:\n' +
      '1. Group wasted terms to add immediately as Exact/Phrase Negative Keywords.\n' +
      '2. Highlight high-intent buyer terms to promote into Exact Match / Shopping title front-loading.\n' +
      '3. Compare current ROAS against Break-Even ROAS and tell me whether to hold (+10%), scale (+20%), or pause weak queries at >=2x Break-Even CPO.',
    header:
      `Brand: ${input.brandName || 'My Brand'} | Head term: ${input.headTerm || '—'}\n` +
      `Current ROAS: ${input.currentRoas.toFixed(2)}x vs Break-Even ROAS: ${input.breakEvenRoas.toFixed(2)}x`,
    blocks: terms.length ? terms.map((t) => `- ${t}`) : ['(Paste search terms from Google Ads > Insights & Reports > Search Terms.)'],
    unit: 'search terms',
  });
}

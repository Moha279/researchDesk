// Claim flags (spec §9, every-niche spec): a health set for supplement/pet-style wording, used when the
// niche has health checks on (or there is no niche), and a general set used in every niche.
// A quick warning list, NOT legal advice. It catches wording, not meaning, in English only.
// Edit the phrases here: each rule needs an id, a pattern, a level and a plain reason.
import type { Item } from './types.ts';

export interface ClaimRule {
  id: string;
  pattern: RegExp;
  level: 'red' | 'amber';
  why: string;
  set: 'health' | 'general';
}

const CONDITIONS =
  'arthritis|anxiety|disease|infections?|cancer|diabetes|allergies|pain|inflammation|ibs|ibd|depression|insomnia|dermatitis|hip dysplasia|[a-z]+itis';

export const CLAIM_RULES: ClaimRule[] = [
  // Red: claims that a product cures, treats or prevents disease, or other claims ad platforms and regulators reject.
  { id: 'cure', pattern: /\bcur(?:e|es|ed|ing)\b/i, level: 'red', why: 'Saying a product cures something is a medical claim supplements and pet products cannot make.', set: 'health' },
  { id: 'treat', pattern: new RegExp(`\\btreat(?:s|ed|ing)?\\s+(?:${CONDITIONS})\\b`, 'i'), level: 'red', why: 'Treating a condition is a drug claim, not allowed for supplements or pet products.', set: 'health' },
  { id: 'prevent-disease', pattern: /\bprevent(?:s|ing)?\s+(?:cancer|disease|diabetes|heart disease|infections?|alzheimer'?s|arthritis|dementia|illness)/i, level: 'red', why: 'Preventing a disease is a drug claim.', set: 'health' },
  { id: 'fda-approved', pattern: /\bfda[- ]approved\b/i, level: 'red', why: 'The FDA does not approve supplements; "FDA approved" is misleading (an "FDA-registered facility" is different).', set: 'health' },
  { id: 'no-side-effects', pattern: /\b(?:no|zero)\s+side[- ]effects\b/i, level: 'red', why: 'Absolute safety claims are hard to prove and often rejected by ad platforms.', set: 'health' },
  { id: 'weight-loss-number', pattern: /\blose\s+\d+\s*(?:lbs?|pounds|kgs?|kilos)\b/i, level: 'red', why: 'Specific weight-loss promises are restricted on Meta and TikTok.', set: 'health' },
  { id: 'glp1-rx', pattern: /\bglp[- ]?1\b|\bozempic\b|\bwegovy\b|\bmounjaro\b/i, level: 'red', why: 'GLP-1 and prescription drug comparisons trigger immediate Meta and Google ad-account bans. Frame around satiety or cravings instead.', set: 'health' },
  { id: 'hormone-claim', pattern: /\b(?:balance|fix|reset|heal)s?\s+(?:your\s+)?hormones?\b|\bpostpartum\s+(?:depression|anxiety|recovery)\b/i, level: 'red', why: 'Hormone-cure and postpartum medical framing get flagged as restricted medical claims. Use cycle comfort or daily mood support instead.', set: 'health' },
  { id: 'reverse-condition', pattern: /\brevers(?:e|es|ed|ing)\s+(?:diabetes|aging|hair loss|arthritis|disease|wrinkles)\b/i, level: 'red', why: 'Saying a product reverses a medical condition or aging is a disallowed drug claim.', set: 'health' },
  // Amber: claims that need solid proof you can show.
  { id: 'detox-organ', pattern: /\b(?:detox|flush(?:es|ing)?)\s+(?:your\s+)?(?:liver|kidneys?|gut|toxins)\b/i, level: 'amber', why: '"Detox organ" claims trigger medical policy reviews; "daily digestive or liver wellness support" is safer.', set: 'health' },
  { id: 'clinically-proven', pattern: /\bclinically[- ](?:proven|tested|shown)\b/i, level: 'amber', why: 'Needs a real clinical study on this exact product.', set: 'health' },
  { id: 'vet-recommended', pattern: /\b(?:vet|veterinarian|doctor)[- ](?:recommended|approved|formulated)\b/i, level: 'amber', why: 'Needs a real vet or doctor behind it, and proof you can show.', set: 'health' },
  { id: 'percent-claim', pattern: /\b\d+(?:\.\d+)?%\s+(?:reduction|less|more|improvement|increase|decrease|better|faster)\b/i, level: 'amber', why: 'A percentage result needs a study that measured exactly that.', set: 'health' },
  { id: 'miracle', pattern: /\bmiracle\b/i, level: 'amber', why: '"Miracle" wording is treated as exaggeration by ad platforms.', set: 'health' },
  // General set (every niche): amber, needs proof or care.
  { id: 'guaranteed-results', pattern: /\bguaranteed (?:results|to work)\b/i, level: 'amber', why: "Results can't be guaranteed; a money-back guarantee is the safe way to say it.", set: 'general' },
  { id: 'belly-fat', pattern: /\bbelly fat\b|\bspot[- ]reduce\b/i, level: 'amber', why: 'Body-part weight-loss promises like "belly fat" cause ad rejections; focus on energy, bloating comfort, or metabolism.', set: 'general' },
  { id: 'number-one', pattern: /(?<!\b(?:size|model|no\.?|item|step|pack|part|lot|batch|style|colou?r|version|nr\.?)\s?)#\s?1(?![\d.])\b|\bnumber one\b/i, level: 'amber', why: '"#1" needs data that shows it (sales rank, survey).', set: 'general' },
  { id: 'world-best', pattern: /\b(?:best in the world|world'?s best|the best [a-z ]{0,30}\bever)\b/i, level: 'amber', why: '"Best in the world" style claims need proof, or read as exaggeration.', set: 'general' },
  { id: 'fake-urgency', pattern: /\b(?:only today|last chance|ends tonight|selling out fast)\b/i, level: 'amber', why: 'Urgency must be true; fake deadlines break consumer rules and ad policies.', set: 'general' },
  { id: 'before-after', pattern: /\bbefore (?:and|&) after (?:photos?|pictures?|pics|results?|shots?|images?)\b|\b(?:loses?|grows?|clears?|removes?)\b(?!\s+(?:glass|plastic|acrylic|bottle|jar|lid|case|box))[^.!?]{0,40}\bin just \d+ days?\b|\bin just \d+ days?\b[^.!?]{0,40}\b(?:lose|grow|clear|remove)s?\b/i, level: 'amber', why: 'Before/after and "in just N days" promises are restricted on Meta and TikTok and need proof.', set: 'general' },
  { id: 'risk-free', pattern: /\brisk[- ]free\b|\b100\s?% safe\b/i, level: 'amber', why: '"Risk-free" and "100% safe" are absolute claims that are hard to back up.', set: 'general' },
  { id: 'hidden-subscription', pattern: /\bfree trial\b[\s\S]{0,300}\b(?:subscription|auto-?renew)|\b(?:subscription|auto-?renew)[\s\S]{0,300}\bfree trial\b/i, level: 'amber', why: 'A "free trial" that turns into a subscription must say so clearly next to the offer.', set: 'general' },
];

export interface ClaimHit {
  rule: ClaimRule;
  match: string;
}

// The legal line most supplement pages must show. It says the product does NOT cure, so it is not a claim.
const DISCLAIMER =
  /\bnot\s+(?:intended|meant)\s+to\s+(?:(?:diagnose|treat|cure|mitigate|prevent)\b[\s,/&]*(?:(?:and|or)\b\s*)?)+/gi;

/** Blanks the disclaimer with spaces, so positions in the text stay the same. */
export function withoutDisclaimer(text: string): string {
  return text.replace(DISCLAIMER, (m) => ' '.repeat(m.length));
}

/** Each rule at most once, in rule order (red first). */
/** `health: false` skips the health set (a niche with health checks off). */
export function findClaims(text: string, opts: { health?: boolean } = {}): ClaimHit[] {
  if (!text) return [];
  const claimText = withoutDisclaimer(text);
  const health = opts.health ?? true;
  const hits: ClaimHit[] = [];
  for (const rule of CLAIM_RULES) {
    if (rule.set === 'health' && !health) continue;
    const m = claimText.match(rule.pattern);
    if (m) hits.push({ rule, match: m[0] });
  }
  return hits;
}

/** The wording of a saved item that is checked: its title and ad copy (not your own notes). */
export function itemClaimText(item: Pick<Item, 'title' | 'details'>): string {
  return [item.title, item.details.adCopy ?? ''].join('\n');
}

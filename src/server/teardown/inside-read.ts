// Reads a product's label (or specs) from its page text lines (what's inside spec, "Rules").
// Only what the page writes is used: an amount must sit with its ingredient, claims never count.
import { absoluteHttp } from '../shopspy/parse.ts';
import { bundleQuantity, type ProductJs } from '../offers/parse-offers.ts';
import { nameKey, SALTS, SYNONYMS, type Active, type Blend, type InsideRead } from '../../shared/inside.ts';

const START =
  /^(supplement facts|nutrition facts|ingredients(?: list)?|inside each serving|key ingredients|active ingredients|zutaten|inhaltsstoffe|nährwerte|nährwertangaben)\s*:?$/i;
const FACTS = /facts|nährwert/i;
const END =
  /^(add to cart|in den warenkorb|†\s*daily value|%\s*daily value|\*\s*percent daily value|you may also like|frequently bought|pairs well|complete (?:your|the) routine|related products|customers also bought|bought together)/i;
/** Tab, menu and page-section words: they end a section and are never an ingredient. */
const STOP =
  /^(description|how to use|directions|suggested use|shipping.*|returns.*|reviews?|faqs?|benefits|about(?: us)?|contact(?: us)?|shop(?: now| all)?|subscribe|science|learn more|details|results|our story|why .+|money back guarantee)\s*:?$/i;
/** A name with a % that is a marketing number, not an ingredient: "Absorption 98%", "Satisfied 97%". */
const MARKETING = /customer|satisf|absorp|\bless\b|\bmore\b|people|users|reported|recommend|rating|off\b|save/i;
/** Every name the synonym table knows: a names-only list with one of these is a real ingredient list. */
const KNOWN = new Set([...Object.keys(SYNONYMS), ...Object.values(SYNONYMS)]);
const NOISE = /^(amount(?: per serving)?|%\s*dv|%\s*daily value|dv|%|†|\*|per serving|amount per serving\s*%\s*dv)$/i;
const MAX_SECTION = 60;
const MAX_LINE = 120;

const UNIT = String.raw`(mg|mcg|µg|μg|g|iu|ml|billion\s+cfu|million\s+cfu|cfu|%)`;
const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
/** A line that is only an amount, maybe with a %DV: "50 mg", "200 mg 9%". */
const AMOUNT_ONLY = new RegExp(String.raw`^${NUM}\s*${UNIT}(?:\s+(\d+(?:[.,]\d+)?\s*%|†))?$`, 'i');
/** A name followed by its amount: "Vitamin C - 10mg", "Zinc 15 mg 136%". */
const NAME_AMOUNT = new RegExp(String.raw`^(.*?[A-Za-zÀ-ÿ0-9)\]])(?:\s*[-–:]\s*|\s+)${NUM}\s*${UNIT}(?:\s+(\d+(?:[.,]\d+)?\s*%|†))?$`, 'i');
const DV_ONLY = /^(\d+(?:[.,]\d+)?\s*%|†)$/;
const CLINICAL =
  /\b(?:clinically\s+dosed|(?:clinical(?:ly)?(?:\s+(?:studied|proven|effective|backed|researched))?|therapeutic|research(?:ed)?)\s+(?:doses?|dosages?|levels?|amounts?))\b/i;
const LABEL_IMAGE = /supplement[-_ ]?facts|nutrition[-_ ]?(?:facts|label|info)|facts[-_ ]panel|\blabel\b|zutaten|n[aä]hrwert/i;
// "Size" is left out: on most pages it is the variant picker ("Size: 3 Pack"), not a spec.
const SPEC_KEYS = /^(materials?|fabric|dimensions|weight|capacity|volume|battery|power|material|maße|gewicht|inhalt)$/i;

const num = (s: string) => Number(s.replace(',', '.'));
const unitOf = (u: string) => {
  const l = u.toLowerCase().replace(/\s+/g, ' ');
  if (l === 'μg' || l === 'µg') return 'mcg';
  if (l === 'iu') return 'IU';
  if (l === 'ml') return 'mL';
  if (l.endsWith('cfu')) return l.replace('cfu', 'CFU');
  return l;
};

/** A short line that reads like an ingredient name, not a sentence. */
function nameLike(raw: string): boolean {
  if (raw.length < 2 || raw.length > 90) return false;
  // Latin names, plant parts and ratios don't count against a name: "Milk Thistle ( Silybum marianum ) Extract 30:1 (Seed)".
  const line = raw.replace(/\([^()]*\)/g, ' ').replace(/\b\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (line.length < 2 || line.length > 70) return false;
  if (!/^[A-Za-zÀ-ÿ]/.test(line)) return false;
  if (/[.!?]$/.test(line) || /\b(you|your|our|we|the first)\b/i.test(line)) return false;
  if (/:/.test(line)) return false;
  return line.split(/\s+/).length <= 8;
}

/** Splits "A (x, y), B" on commas outside brackets. */
function splitMembers(line: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of line) {
    if (ch === '(' || ch === '[') depth++;
    if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.replace(/^\s*(and|&)\s+/i, '').trim()).filter(Boolean);
}

/** Display name, key and note of one ingredient as written. */
function nameParts(raw: string): { name: string; key: string; note: string | null } {
  const notes: string[] = [];
  for (const m of raw.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1].trim();
    // Latin names and plant parts are dropped; forms, standardisation and ratios are kept as notes.
    if (/^as\s/i.test(inner) || /%/.test(inner) || /\d+\s*:\s*\d+/.test(inner)) notes.push(inner);
  }
  const ratio = raw.replace(/\([^()]*\)/g, ' ').match(/\b\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?\b/);
  if (ratio) notes.push(ratio[0].replace(/\s+/g, ''));
  let name = raw
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const salt = name.includes(' ') ? name.match(SALTS) : null;
  if (salt) {
    notes.push(salt[1].toLowerCase());
    name = name.slice(0, salt.index).trim();
  }
  return { name, key: nameKey(raw), note: notes.length ? notes.join(', ') : null };
}

interface Section {
  facts: boolean;
  actives: Active[];
  blends: Blend[];
  servingSize: string | null;
  servings: number | null;
  end: number;
  start: number;
  /** Names followed straight by a description line (Ritual's "name, then a paragraph" layout). */
  prosed: number;
}

function servingsOf(line: string): number | null {
  const per = line.match(/servings?\s+per\s+(?:container|pack|bottle|package)\s*:?\s*(?:about|approx\.?|ca\.?)?\s*(\d+)/i);
  if (per) return Number(per[1]);
  const pack = line.match(/(\d+)\s*(?:capsules|caps|tablets|softgels|gummies|chews|sticks|sachets|scoops)\b[^.]{0,30}?\b(\d+)\s*(?:\w+\s+)?per\s+serving/i);
  if (pack && Number(pack[2]) > 0) return Math.floor(Number(pack[1]) / Number(pack[2]));
  const supply = line.match(/\b(\d+)[- ]day\s+supply\b/i);
  return supply ? Number(supply[1]) : null;
}

function readSection(lines: string[], start: number): Section {
  const s: Section = { facts: FACTS.test(lines[start]), actives: [], blends: [], servingSize: null, servings: null, start, end: start, prosed: 0 };
  let pending: string | null = null; // a name still waiting for its amount
  let blend: Blend | null = null; // a blend still waiting for its total
  let blendLines = 0;
  let empty = 0;
  let last: Active | null = null; // the active that just got an amount, for a following %DV
  let afterName = false; // the previous line was a name
  const hasAmounts = () => s.actives.some((a) => a.amount !== null);

  const flushPending = () => {
    if (pending === null) return;
    // In a label with amounts, a short line without one is a review, badge or upsell line, not an ingredient.
    if (hasAmounts()) {
      pending = null;
      empty++;
      return;
    }
    const p = nameParts(pending);
    s.actives.push({ ...p, amount: null, unit: null, dv: null, inBlend: false, raw: pending });
    pending = null;
  };

  let i = start + 1;
  for (; i < lines.length && i <= start + MAX_SECTION; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (END.test(line) || /^(other ingredients|contains|free (?:of|from)|enthält|frei von)\s*:?/i.test(line) || START.test(line) || STOP.test(line)) break;
    if (NOISE.test(line)) continue;
    const size = line.match(/^serving size\s*:?\s*(.+)$/i);
    if (size) {
      s.servingSize = size[1].trim();
      continue;
    }
    const servings = servingsOf(line);
    if (servings !== null && /servings?\s+per/i.test(line)) {
      s.servings = servings;
      continue;
    }

    // A blend: its total is the first amount within the next 2 lines; lines before it are its members.
    if (blend) {
      const total = line.match(AMOUNT_ONLY);
      if (total) {
        blend.total = num(total[1]);
        blend.unit = unitOf(total[2]);
        blend = null;
        empty = 0;
        continue;
      }
      if (blendLines < 2 && !NAME_AMOUNT.test(line)) {
        blendLines++;
        for (const m of splitMembers(line)) {
          blend.members.push(m);
          s.actives.push({ ...nameParts(m), amount: null, unit: null, dv: null, inBlend: true, raw: m });
        }
        continue;
      }
      blend = null;
    }
    if (/\bblend\b|\bmischung\b/i.test(line) && line.length <= MAX_LINE) {
      flushPending();
      const own = line.match(NAME_AMOUNT);
      blend = { name: (own ? own[1] : line).trim(), total: own ? num(own[2]) : null, unit: own ? unitOf(own[3]) : null, members: [] };
      s.blends.push(blend);
      if (own) blend = null;
      blendLines = 0;
      empty = 0;
      last = null;
      continue;
    }

    const dvOnly = line.match(DV_ONLY);
    if (dvOnly) {
      // A %DV belongs to the amount just read; a lone % anywhere else is not an amount.
      if (last && last.dv === null) last.dv = dvOnly[1].replace(/\s+/g, '');
      last = null;
      continue;
    }
    const amountOnly = line.match(AMOUNT_ONLY);
    if (amountOnly) {
      if (pending !== null && amountOnly[2] !== '%') {
        const p = nameParts(pending);
        last = { ...p, amount: num(amountOnly[1]), unit: unitOf(amountOnly[2]), dv: amountOnly[3]?.replace(/\s+/g, '') ?? null, inBlend: false, raw: pending };
        s.actives.push(last);
        pending = null;
        empty = 0;
        continue;
      }
      last = null;
      if (++empty >= 2) break;
      continue;
    }
    const named = line.match(NAME_AMOUNT);
    if (named && nameLike(named[1].replace(/\([^()]*\)/g, '').trim() || named[1]) && num(named[2]) > 0 && !MARKETING.test(named[1])) {
      flushPending();
      const p = nameParts(named[1].trim());
      last = { ...p, amount: num(named[2]), unit: unitOf(named[3]), dv: named[4]?.replace(/\s+/g, '') ?? null, inBlend: false, raw: line };
      s.actives.push(last);
      empty = 0;
      afterName = false;
      continue;
    }
    last = null;
    if (nameLike(line)) {
      flushPending();
      if (empty >= 2) break;
      pending = line;
      if (!hasAmounts()) empty = 0;
      afterName = true;
      continue;
    }
    // Prose straight after the heading is not a label ("Key Ingredients" followed by a paragraph).
    if (!s.actives.length && !s.blends.length && pending === null) break;
    if (afterName) s.prosed++;
    afterName = false;
    // Descriptions between names are skipped; two such lines in a row end the section.
    if (++empty >= 2) break;
  }
  flushPending();
  if (hasAmounts()) s.actives = s.actives.filter((a) => a.amount !== null || a.inBlend);
  s.end = i;
  return s;
}

const amountsIn = (s: Section) => s.actives.filter((a) => a.amount !== null).length + s.blends.filter((b) => b.total !== null).length;

function bestSection(lines: string[]): Section | null {
  let best: Section | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (!START.test(lines[i].trim())) continue;
    const s = readSection(lines, i);
    if (!s.actives.length && !s.blends.length) continue;
    // A list of names alone counts only when it looks like ingredients: names with a description under each, or a known one.
    if (!amountsIn(s) && !s.blends.length) {
      const names = s.actives.length;
      if (names < 2 || (s.prosed * 2 < names && !s.actives.some((a) => KNOWN.has(a.key)))) continue;
    }
    if (
      !best ||
      amountsIn(s) > amountsIn(best) ||
      (amountsIn(s) === amountsIn(best) && s.facts && !best.facts) ||
      (amountsIn(s) === amountsIn(best) && s.facts === best.facts && s.actives.length > best.actives.length)
    ) {
      best = s;
    }
  }
  return best;
}

/** "Other ingredients", "Contains" and "Free of" lines near the label. */
function listsNear(lines: string[], from: number, to: number) {
  const pick = (re: RegExp) => {
    for (let i = from; i < Math.min(lines.length, to + 10); i++) {
      const m = lines[i].trim().match(re);
      if (m && m[1].trim()) return m[1].trim();
    }
    return null;
  };
  return {
    other: pick(/^(?:other|inactive|weitere)\s+(?:ingredients|zutaten)\s*:?\s*(.+)$/i),
    contains: pick(/^(?:contains|enthält)\s*:\s*(.+)$/i),
    freeOf: pick(/^(?:free (?:of|from)|frei von)\s*:\s*(.+)$/i),
  };
}

function specsOf(lines: string[]): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [];
  const seen = new Set<string>();
  const add = (key: string, value: string) => {
    const k = key.toLowerCase();
    if (seen.has(k) || !value || value.length > 120) return;
    seen.add(k);
    out.push({ key: k, value });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const kv = line.match(/^([A-Za-zÀ-ÿ]+)\s*:\s*(.+)$/);
    if (kv && SPEC_KEYS.test(kv[1])) add(kv[1], kv[2].trim());
    else if (SPEC_KEYS.test(line.replace(/:$/, '')) && lines[i + 1]) add(line.replace(/:$/, ''), lines[i + 1].trim());
  }
  return out;
}

/** The price for cost per serving: a one-unit one-time variant, else the subscription price. Never a bundle. */
function priceOf(js: ProductJs | null): InsideRead['price'] {
  if (!js?.variants.length) return null;
  const single = js.variants.length === 1;
  const unit = js.variants.find((v) => !v.requiresSellingPlan && !js.requiresSellingPlan && (single || (bundleQuantity(v.title) ?? 1) === 1));
  if (unit) return { amount: unit.price, kind: 'one-time' };
  const sub = js.variants.find((v) => (single || (bundleQuantity(v.title) ?? 1) === 1) && typeof v.subPrice === 'number');
  return sub?.subPrice != null ? { amount: sub.subPrice, kind: 'sub' } : null;
}

export function readInside(lines: string[], productJs: ProductJs | null, opts: { descriptionLines?: string[] } = {}): InsideRead {
  // The description is read only when the page text has no label section.
  let source = lines;
  let section = bestSection(lines);
  if (!section && opts.descriptionLines?.length) {
    section = bestSection(opts.descriptionLines);
    if (section) source = opts.descriptionLines;
  }
  const clinicalClaim = lines.some((l) => CLINICAL.test(l));
  let servings = section?.servings ?? null;
  if (servings === null) {
    // Bundle lines ("3 Bottles - 90 Day Supply") would cut the cost per serving; the smallest single-unit supply is kept.
    const found = [...source, ...lines]
      .filter((l) => (bundleQuantity(l) ?? 1) <= 1)
      .map(servingsOf)
      .filter((n): n is number => n !== null && n > 0);
    servings = found.length ? Math.min(...found) : null;
  }
  const lists = section ? listsNear(source, section.start, section.end) : { other: null, contains: null, freeOf: null };
  const images = section
    ? []
    : (productJs?.media ?? [])
        .filter((m) => LABEL_IMAGE.test(m.src.split('/').pop() ?? '') || LABEL_IMAGE.test(m.alt ?? ''))
        .map((m) => absoluteHttp(m.src))
        .filter((src): src is string => src !== null);
  const actives = section?.actives ?? [];
  const withAmount = actives.some((a) => a.amount !== null) || (section?.blends.some((b) => b.total !== null) ?? false);
  const status: InsideRead['status'] = section
    ? withAmount
      ? servings !== null
        ? 'full'
        : 'amounts'
      : 'names'
    : images.length
      ? 'image'
      : 'none';
  return {
    status,
    actives,
    blends: section?.blends ?? [],
    servingSize: section?.servingSize ?? null,
    servings,
    ...lists,
    specs: section ? [] : specsOf(lines),
    images,
    clinicalClaim,
    price: priceOf(productJs),
  };
}

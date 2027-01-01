// What's inside (what's inside spec): a hero's label or specs, read from its page text, and the heroes side by side.
// Amounts are only ever what the page writes next to the ingredient; claims stay out.
import { toCsv } from './csv.ts';
import { toUsd } from './currency.ts';

export type InsideStatus = 'full' | 'amounts' | 'names' | 'image' | 'none';

export const STATUS_TEXT: Record<InsideStatus, string> = {
  full: 'Full label in text',
  amounts: 'Amounts in text, no serving size',
  names: 'Names only — no amounts in the page text',
  image: 'Label may be an image',
  none: 'Nothing found',
};

export interface Active {
  /** The name without brackets, ratio or salt, e.g. "Organic Milk Thistle Extract". */
  name: string;
  /** For matching across brands (nameKey). */
  key: string;
  amount: number | null;
  unit: string | null;
  /** % Daily Value as written ("9%", "†"), only right after an amount. */
  dv: string | null;
  /** Standardisation, ratio, "as …" form or salt, e.g. "30:1", "80% Silymarin", "as Choline Citrate". */
  note: string | null;
  inBlend: boolean;
  /** The line as the page writes it. */
  raw: string;
}

export interface Blend { name: string; total: number | null; unit: string | null; members: string[] }

export interface InsideRead {
  status: InsideStatus;
  actives: Active[];
  blends: Blend[];
  servingSize: string | null;
  servings: number | null;
  other: string | null;
  contains: string | null;
  freeOf: string | null;
  specs: { key: string; value: string }[];
  /** Own product images that look like a label. */
  images: string[];
  /** The page says clinical / clinically studied / therapeutic dose(s). */
  clinicalClaim: boolean;
  /** The price for cost per serving, in the store's currency: one unit one-time, else the subscription price. */
  price: { amount: number; kind: 'one-time' | 'sub' } | null;
}

/** Variant spelling → the name used for matching. Turmeric and curcumin are kept apart on purpose. */
export const SYNONYMS: Record<string, string> = {
  silymarin: 'milk thistle',
  'silybum marianum': 'milk thistle',
  'milk thistle seed': 'milk thistle',
  nac: 'nac',
  'n-acetyl-l-cysteine': 'nac',
  'n-acetyl-cysteine': 'nac',
  'n-acetyl cysteine': 'nac',
  'n-acetylcysteine': 'nac',
  tumeric: 'turmeric',
  'curcuma longa': 'turmeric',
  'ascorbic acid': 'vitamin c',
  'l-glutathione': 'glutathione',
  'reduced glutathione': 'glutathione',
  'l-theanine': 'theanine',
  'vitamin d3': 'vitamin d',
  cholecalciferol: 'vitamin d',
  'vitamin b12': 'vitamin b12',
  cobalamin: 'vitamin b12',
  methylcobalamin: 'vitamin b12',
  'zinc oxide': 'zinc',
  'coenzyme q10': 'coq10',
  ubiquinol: 'coq10',
  'omega-3': 'omega 3',
  'fish oil': 'omega 3',
};

/** Salt and form words that are moved into the note: "Choline Bitartrate" is choline. */
export const SALTS =
  /\s+(citrate|bitartrate|hcl|hydrochloride|gluconate|glycinate|bisglycinate|malate|oxide|carbonate|picolinate|sulfate|sulphate|chloride|threonate|taurate|orotate|aspartate)$/i;

/** Words that don't change what the ingredient is. */
const FILLER =
  /\b(organic|extract|extrakt|powder|pulver|standardi[sz]ed|pure|natural|premium|root|roots|leaf|leaves|seed|seeds|fruit|flower|flowers|bark|herb|rhizome|aerial parts)\b/gi;

/** The name used to match one ingredient across brands. */
export function nameKey(name: string): string {
  let k = name
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?\b/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (k.includes(' ')) k = k.replace(SALTS, '').trim();
  return SYNONYMS[k] ?? k;
}

// ---------- flags, cost per serving, side by side ----------

export const OLD_INSIDE_NOTE = "Read page again to see what's inside.";
export const CLINICAL_FLAG = 'Clinical doses claimed — no amounts in the page text (images not read)';
export const SHORT_SUPPLY_FLAG = 'Under 30 servings — 30 servings is not always 30 days; check the daily use';
const SHORT_SUPPLY = 30;
/** "everyone" means little with fewer read heroes than this. */
const EVERYONE_FROM = 3;

const amountText = (amount: number, unit: string | null) => (unit === '%' ? `${amount}%` : `${amount} ${unit ?? ''}`.trim());

/** Facts from the page text that an expert looks at first. Never a judgement of the formula. */
export function flagsOf(r: InsideRead): string[] {
  const out: string[] = [];
  for (const b of r.blends) {
    out.push(`Hidden doses: proprietary blend${b.total !== null ? ` (${amountText(b.total, b.unit)} total)` : ''}`);
  }
  if (r.status === 'names' && r.clinicalClaim) out.push(CLINICAL_FLAG);
  if (r.servings !== null && r.servings < SHORT_SUPPLY) out.push(SHORT_SUPPLY_FLAG);
  return [...new Set(out)];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function costPerServing(
  r: InsideRead,
  currency: string | null,
  eurRates: Record<string, number> | null,
): { usd: number | null; amount: number; kind: 'one-time' | 'sub' } | null {
  if (!r.price || !Number.isFinite(r.price.amount) || r.price.amount <= 0) return null;
  if (r.servings === null || !Number.isFinite(r.servings) || r.servings <= 0) return null;
  const amount = round2(r.price.amount / r.servings);
  let usd: number | null = null;
  if (currency === 'USD') usd = amount;
  else if (currency && eurRates) {
    const price = toUsd(r.price.amount, currency, eurRates);
    usd = price === null ? null : round2(price / r.servings);
  }
  return { usd, amount, kind: r.price.kind };
}

export interface InsideHero {
  domain: string;
  shopName: string;
  mine: boolean;
  title: string;
  url: string;
  currency: string | null;
  /** The newest teardown of the hero page; null when it was never read. */
  teardownId: number | null;
  readAt: string | null;
  /** null when never read, or read before what's inside existed. */
  read: InsideRead | null;
  costPerServing: { usd: number | null; amount: number; kind: 'one-time' | 'sub' } | null;
  flags: string[];
}

export interface InsideRow {
  key: string;
  label: string;
  usedBy: number;
  tag: 'everyone' | 'only one' | null;
  /** By store domain; null when that hero doesn't list it. */
  cells: Record<string, { text: string; raw: string } | null>;
}

export interface InsideResult {
  niche: number | null;
  mineNiche: number | null;
  heroes: InsideHero[];
  rows: InsideRow[];
  specs: boolean;
  ratesMissing: boolean;
}

function cellText(a: Active): string {
  const what = a.amount !== null ? amountText(a.amount, a.unit) : a.inBlend ? 'in blend' : 'listed, no dose';
  return a.note && !a.inBlend ? `${what} · ${a.note}` : what;
}

/** One row per ingredient matched across the read heroes (or per spec key when no hero lists ingredients). */
export function insideRows(heroes: InsideHero[]): { rows: InsideRow[]; specs: boolean } {
  const specs = !heroes.some((h) => h.read?.actives.length) && heroes.some((h) => h.read?.specs.length);
  const read = heroes.filter((h) => (specs ? h.read?.specs.length : h.read?.actives.length));
  const rows = new Map<string, InsideRow & { names: Map<string, number> }>();
  for (const h of read) {
    const items = specs
      ? h.read!.specs.map((s) => ({ key: s.key, label: s.key[0].toUpperCase() + s.key.slice(1), text: s.value, raw: `${s.key}: ${s.value}` }))
      : h.read!.actives.map((a) => ({ key: a.key, label: a.name, text: cellText(a), raw: a.raw }));
    for (const it of items) {
      let row = rows.get(it.key);
      if (!row) {
        row = { key: it.key, label: it.label, usedBy: 0, tag: null, cells: {}, names: new Map() };
        rows.set(it.key, row);
      }
      row.names.set(it.label, (row.names.get(it.label) ?? 0) + 1);
      const cell = row.cells[h.domain];
      if (cell) row.cells[h.domain] = { text: `${cell.text} + ${it.text}`, raw: `${cell.raw}; ${it.raw}` };
      else {
        row.cells[h.domain] = { text: it.text, raw: it.raw };
        row.usedBy++;
      }
    }
  }
  const out = [...rows.values()].map(({ names, ...row }) => {
    // The shortest common wording reads best as the row name ("Milk Thistle" over "Organic Milk Thistle Extract").
    const label = [...names.keys()].sort((a, b) => names.get(b)! - names.get(a)! || a.length - b.length)[0];
    for (const h of heroes) if (!(h.domain in row.cells)) row.cells[h.domain] = null;
    const tag: InsideRow['tag'] =
      read.length >= EVERYONE_FROM && row.usedBy === read.length ? 'everyone' : read.length >= 2 && row.usedBy === 1 ? 'only one' : null;
    return { ...row, label, tag };
  });
  out.sort((a, b) => b.usedBy - a.usedBy || a.label.localeCompare(b.label));
  return { rows: out, specs };
}

const usdText = (n: number | null) => (n === null ? '' : n.toFixed(2));

export function insideCsv(r: InsideResult): string {
  const rows: (string | number | null)[][] = [
    ['Store', 'Hero product', 'Ingredient as written', 'Matched name', 'Amount', 'Unit', '% DV', 'Note', 'In blend', 'Status', 'Servings', 'Cost per serving ≈ $', 'Price used'],
  ];
  for (const h of r.heroes) {
    const status = h.read ? STATUS_TEXT[h.read.status] : OLD_INSIDE_NOTE;
    const price = h.read?.price ? `${h.read.price.amount} ${h.currency ?? ''} ${h.read.price.kind}`.replace(/\s+/g, ' ') : null;
    const tail = [status, h.read?.servings ?? null, usdText(h.costPerServing?.usd ?? null), price];
    if (r.specs && h.read?.specs.length) {
      for (const s of h.read.specs) rows.push([h.shopName, h.title, `${s.key}: ${s.value}`, s.key, null, null, null, s.value, null, ...tail]);
    } else if (!r.specs && h.read?.actives.length) {
      for (const a of h.read.actives) rows.push([h.shopName, h.title, a.raw, a.key, a.amount, a.unit, a.dv, a.note, a.inBlend ? 'yes' : '', ...tail]);
    } else rows.push([h.shopName, h.title, null, null, null, null, null, null, null, ...tail]);
  }
  return toCsv(rows);
}

/** One teardown's label as plain lines (report text and Ask Claude). */
export function insideLines(r: InsideRead): string[] {
  const out = [STATUS_TEXT[r.status]];
  if (r.servingSize) out.push(`Serving size: ${r.servingSize}`);
  if (r.servings !== null) out.push(`Servings: ${r.servings}`);
  for (const a of r.actives) out.push(`- ${a.name}: ${cellText(a)}${a.dv ? ` (${a.dv} DV)` : ''}`);
  for (const b of r.blends) {
    out.push(`- ${b.name}: ${b.total !== null ? amountText(b.total, b.unit) : 'no total'} — ${b.members.join(', ') || 'members not listed'}`);
  }
  if (r.other) out.push(`Other ingredients: ${r.other}`);
  if (r.contains) out.push(`Contains: ${r.contains}`);
  if (r.freeOf) out.push(`Free of: ${r.freeOf}`);
  for (const s of r.specs) out.push(`- ${s.key}: ${s.value}`);
  for (const i of r.images) out.push(`Label image: ${i}`);
  for (const f of flagsOf(r)) out.push(`Flag: ${f}`);
  return out;
}

export function insidePrompt(r: InsideResult, nicheLabel: string): string {
  const out = [
    `What's inside the hero products of ${nicheLabel}, side by side. Amounts are as written on the brands' pages; their claims (clinical doses, purity) are not checked.`,
    '',
  ];
  for (const h of r.heroes) {
    out.push(`## ${h.mine ? 'My store: ' : ''}${h.shopName} — ${h.title}`);
    if (!h.read) out.push('Not read yet.');
    else {
      out.push(...insideLines(h.read));
      const c = h.costPerServing;
      if (c) out.push(`Cost per serving: ${c.usd !== null ? `≈ $${c.usd.toFixed(2)}` : `${c.amount} ${h.currency ?? ''}`.trim()} (${c.kind} price)`);
    }
    out.push('');
  }
  if (r.rows.length) {
    out.push(r.specs ? 'Specs by store:' : 'Ingredients by how many heroes use them:');
    for (const row of r.rows) out.push(`- ${row.label}: ${row.usedBy}${row.tag ? ` (${row.tag})` : ''}`);
    out.push('');
  }
  out.push(
    'As an e-commerce and supplement-formulation expert, tell me:',
    '1. The formula gaps, and the price of entry (what every hero has).',
    '2. A positioning for a new one-product brand in this niche: formula, dose story and cost per serving.',
    '3. Which amounts to check against published research before relying on them, and why.',
    'Do not treat any brand claim as proven.',
  );
  return out.join('\n');
}

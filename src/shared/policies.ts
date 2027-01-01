// Offer & policies: the facts a store's shipping, returns and home pages state, each with the
// sentence it came from (offer & policies spec). Word matching in English and German; anything
// not found stays empty, never "no".

import { toCsv } from './csv.ts';
import { toUsd } from './currency.ts';
import { replaceHtmlBlocks, stripHtmlBlocks, stripHtmlComments, stripHtmlTags } from './strip-html.ts';

export const POLICY_MARKETS = ['US', 'UK', 'DE', 'CA', 'AU', 'NZ'] as const;
export type PolicyMarket = (typeof POLICY_MARKETS)[number];

/** Pop-up and email-capture apps whose welcome offer loads in the browser. */
export const POPUP_APPS = ['Klaviyo', 'Privy', 'Omnisend', 'Justuno', 'OptiMonk', 'Attentive', 'Postscript'];

export interface PolicySource {
  sentence: string;
  url: string;
}

export interface PolicyValue<T> {
  value: T;
  market: PolicyMarket | null;
  source: PolicySource;
}

export type FreeShipping = { kind: 'all' } | { kind: 'over'; amount: number; currency: string | null };
export interface Delivery {
  minDays: number;
  maxDays: number;
  business: boolean;
  express: boolean;
}
export type ShipStatus = 'yes' | 'no' | 'unknown';
export type Welcome = { kind: 'offer'; text: string; source: PolicySource } | { kind: 'app'; apps: string[] } | { kind: 'none' };
export type PolicyField = 'freeShipping' | 'delivery' | 'returnDays' | 'returnShipping' | 'guaranteeDays';

export interface PolicyFacts {
  freeShipping: PolicyValue<FreeShipping>[];
  delivery: PolicyValue<Delivery>[];
  returnDays: PolicyValue<number>[];
  returnShipping: PolicyValue<'store' | 'customer'>[];
  guaranteeDays: PolicyValue<number>[];
  shipsTo: Record<PolicyMarket, { status: ShipStatus; source: PolicySource | null }>;
  welcome: Welcome;
  disagree: PolicyField[];
}

export interface PolicyPage {
  url: string;
  text: string;
  kind: 'shipping' | 'returns' | 'terms' | 'home';
}

const MAX_SENTENCE = 200;

// ---------- page text ----------

const ENTITIES: Record<string, string> = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', euro: '€', pound: '£', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘' };

/** Visible text of a page: menus, header, footer and scripts left out; blocks become lines. */
export function htmlToText(html: string): string {
  const withoutBlocks = stripHtmlBlocks(html, ['script', 'style', 'noscript', 'svg', 'nav', 'footer', 'template', 'iframe']);
  // The header is menus and logos, except its announcement bar ("Free shipping over $35").
  // shortcut: the bar ends at its first closing tag of the same name (fine for <p>/<span> inside), upgrade to a balanced HTML parser if announcement bars ever nest same-name tags.
  const withoutHeader = replaceHtmlBlocks(withoutBlocks, 'header', (_open, _inner, h) => ` ${(h.match(ANNOUNCEMENT) ?? []).join('\n')}\n`);
  const withBreaks = stripHtmlComments(withoutHeader)
    // Table rows stay one line, cells split by " | ", so a row keeps its country with its values.
    .replace(/<\/t[dh]>/gi, CELL)
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<\/div>(?![^<]*<\/t[dh]>)/gi, '\n');
  return stripHtmlTags(withBreaks)
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, code: string) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[code.toLowerCase()] ?? m;
    })
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').replace(/^[\s|]+|[\s|]+$/g, ''))
    .filter(Boolean)
    .join('\n');
}

const CELL = ' | ';
/** An element whose tag, class or id names an announcement bar. */
const ANNOUNCEMENT = /<(?=[^>]*announcement)([a-z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi;
const isTableRow = (line: string) => line.includes(CELL);

/** Sentences outside tables. A line ending in ":" continues on the next line ("…folgende Länder:\nDeutschland, …"). */
function sentencesOf(lines: string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    if (joined.length && joined[joined.length - 1].endsWith(':')) joined[joined.length - 1] += ` ${line}`;
    else joined.push(line);
  }
  return joined
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"'(])/u))
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

// "binnen vierzehn Tagen", "within thirty days": number words before a day word become digits.
const NUMBER_WORDS: Record<string, number> = {
  seven: 7, ten: 10, fourteen: 14, fifteen: 15, 'twenty-one': 21, thirty: 30, sixty: 60, ninety: 90,
  sieben: 7, zehn: 10, vierzehn: 14, fünfzehn: 15, einundzwanzig: 21, dreißig: 30, dreissig: 30, sechzig: 60, neunzig: 90,
};
const NUMBER_WORD = new RegExp(String.raw`(?<![\p{L}])(${Object.keys(NUMBER_WORDS).join('|')})(?=[\s-]*(?:days?|tage?n?|werktage?n?)(?![\p{L}]))`, 'giu');
const withDigits = (s: string) => s.replace(NUMBER_WORD, (w) => String(NUMBER_WORDS[w.toLowerCase()]));

/** Columns of a shipping table header that we can read. */
const FREE_COL = /kostenlos\s+ab|versandkostenfrei\s+ab|gratis\s+ab|free\s+(?:shipping\s+)?(?:over|from|above)|free\s+shipping\s+threshold/i;
const DELIVERY_COL = /lieferzeit|lieferdauer|versanddauer|delivery\s+time|shipping\s+time|transit\s+time|delivery/i;

interface TableRow {
  header: string[];
  cells: string[];
}

/** A cell fits its column: money under a free-shipping column, a day range under a delivery column. */
function fits(title: string, cell: string): boolean {
  if (FREE_COL.test(title)) return !!moneyIn(cell);
  if (DELIVERY_COL.test(title)) return RANGE.test(withDigits(cell));
  return true;
}

const isHeaderCell = (c: string) => FREE_COL.test(c) || DELIVERY_COL.test(c);
const isValue = (c: string) => !!moneyIn(c) || RANGE.test(withDigits(c));

/**
 * Shipping tables, in two shapes: real tables ("Land | Kostenlos ab | Lieferzeit" per line) and
 * grids built from boxes, where every cell is its own line. For a grid, the header is the last N
 * short label lines before the values, N being the size that makes the following blocks fit their
 * columns. Returns the rows and the lines they used, so sentences skip them.
 */
function tableRows(lines: string[]): { rows: TableRow[]; consumed: Set<number> } {
  const rows: TableRow[] = [];
  const consumed = new Set<number>();
  let header: string[] | null = null;
  lines.forEach((line, i) => {
    if (!isTableRow(line)) {
      header = null;
      return;
    }
    consumed.add(i);
    const cells = line.split(CELL).map((c) => c.trim());
    if (cells.some(isHeaderCell) && !cells.some(isValue)) header = cells;
    else if (header && cells.length === header.length) rows.push({ header, cells });
  });

  for (let i = 0; i < lines.length; ) {
    let j = i;
    while (j < lines.length && !isTableRow(lines[j]) && lines[j].length <= 40 && !isValue(lines[j])) j++;
    // The first row's country name looks like a label too, so the rows may start one line earlier.
    let best: { n: number; start: number; blocks: number } | null = null;
    if (lines.slice(i, j).some(isHeaderCell)) {
      for (const start of [j, j - 1]) {
        for (let n = 2; n <= Math.min(start - i, 8); n++) {
          const head = lines.slice(start - n, start);
          if (!head.some(isHeaderCell)) continue;
          let blocks = 0;
          for (let k = start; k + n <= lines.length; k += n) {
            const block = lines.slice(k, k + n);
            if (isValue(block[0]) || !head.every((title, c) => c === 0 || fits(title, block[c])) || !block.slice(1).some(isValue)) break;
            blocks++;
          }
          if (blocks > 0 && (!best || blocks > best.blocks)) best = { n, start, blocks };
        }
      }
    }
    if (best) {
      const head = lines.slice(best.start - best.n, best.start);
      for (let c = best.start - best.n; c < best.start + best.n * best.blocks; c++) consumed.add(c);
      for (let b = 0; b < best.blocks; b++) rows.push({ header: head, cells: lines.slice(best.start + b * best.n, best.start + (b + 1) * best.n) });
      i = best.start + best.n * best.blocks;
    } else {
      i = Math.max(j, i + 1);
    }
  }
  return { rows, consumed };
}

const clip = (s: string) => (s.length > MAX_SENTENCE ? `${s.slice(0, MAX_SENTENCE - 1)}…` : s);

// ---------- money, markets ----------

const CURRENCY: Record<string, string> = { $: 'USD', usd: 'USD', '£': 'GBP', gbp: 'GBP', '€': 'EUR', eur: 'EUR', a$: 'AUD', au$: 'AUD', aud: 'AUD', nz$: 'NZD', nzd: 'NZD', c$: 'CAD', ca$: 'CAD', cad: 'CAD' };
const MONEY = /(?:(A\$|AU\$|NZ\$|C\$|CA\$|£|€|\$)\s?(\d[\d.,]*\d|\d)|(\d[\d.,]*\d|\d)\s?(€|£|EUR|USD|GBP|AUD|NZD|CAD)(?![A-Za-z]))/i;

/** "1.000" and "1,000" are a thousand; "29,90" and "29.90" are 29.9. */
export function parseAmount(raw: string): number | null {
  let s = raw;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? '.' : ',';
    s = s.replace(dec === '.' ? /,/g : /\./g, '').replace(',', '.');
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const after = s.length - s.lastIndexOf(sep) - 1;
    s = after === 3 ? s.split(sep).join('') : s.replace(sep, '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** `dollar`: what a bare "$" means — the store's own dollar (AUD, CAD, NZD) or USD. */
function moneyIn(text: string, dollar = 'USD'): { amount: number; currency: string | null; index: number } | null {
  const m = MONEY.exec(text);
  if (!m) return null;
  const symbol = (m[1] ?? m[4]).toLowerCase();
  const amount = parseAmount(m[2] ?? m[3]);
  return amount === null ? null : { amount, currency: symbol === '$' ? dollar : (CURRENCY[symbol] ?? null), index: m.index };
}

/** Markets named at the very start of a piece ("Australia or New Zealand"), not inside it ("PO boxes in the USA"). */
function marketsAtStart(text: string): PolicyMarket[] {
  return text
    .split(/,|\s+(?:or|and|oder|und)\s+/i)
    .flatMap((part) => MARKET_NAMES.filter(([, re]) => new RegExp(String.raw`^\s*(?:the\s+)?(?:${re.source})`, re.flags).test(part)).map(([m]) => m));
}

const MARKET_NAMES: [PolicyMarket, RegExp][] = [
  ['US', /\b(?:US|USA|U\.S\.A?\.?)\b|\bUnited States\b|\bVereinigte[n]? Staaten\b/],
  ['UK', /\b(?:UK|U\.K\.)\b|\bUnited Kingdom\b|\bGreat Britain\b|\bGro(?:ß|ss)britannien\b|\bEngland\b/i],
  // EU-wide rules (e.g. the 14-day right of return) are shown as the DE value.
  ['DE', /\b[Gg]ermany\b|\b[Dd]eutschland(?:s)?\b|\bEuropean Union\b|\bEurop(?:ä|ae)ische[n]? Union\b|\bEU\b/],
  ['CA', /\bCanada\b|\bKanada\b/i],
  ['AU', /\bAustralia\b|\bAustralien\b/i],
  ['NZ', /\bNew Zealand\b|\bNeuseeland\b/i],
];

/** Markets named in a piece of text. "US"/"UK" must be in capitals so "us" (we) never counts. */
function marketsNamed(text: string): PolicyMarket[] {
  return MARKET_NAMES.filter(([, re]) => re.test(text)).map(([m]) => m);
}

const GERMAN = /\b(?:versand|lieferung|liefern|rückgabe|tage|tagen|werktage|bestellung|ab|innerhalb|kostenlos)\b/i;

function marketOf(clause: string, sentence: string, currency: string | null): PolicyMarket | null {
  const named = marketsNamed(clause);
  if (named.length === 1) return named[0];
  if (currency === 'GBP') return 'UK';
  if (currency === 'AUD') return 'AU';
  if (currency === 'NZD') return 'NZ';
  if (currency === 'CAD') return 'CA';
  if (currency === 'EUR' && GERMAN.test(sentence) && marketsNamed(sentence).length <= 1) return marketsNamed(sentence)[0] ?? 'DE';
  return null;
}

// ---------- the facts ----------

const FREE_SHIP = /\bfree\s+(?:\w+\s+){0,2}(?:shipping|delivery)\b|\bships?\s+(?:for\s+)?free\b|versandkostenfrei|kostenlose[rn]?\s+(?:versand|lieferung)|gratis\s*versand|kostenfreie[rn]?\s+(?:versand|lieferung)/i;
const ALL_ORDERS = /\b(?:all|every|any)\s+(?:\w+\s+)?orders?\b|\balways\b|\balle[n]?\s+bestellungen\b|\bjede\s+bestellung\b|\bimmer\b/i;
const THRESHOLD = /\b(?:over|above|from|ab|über|orders?\s+(?:over|above|of))\b|\bor more\b|\d\s*\+/i;
/** Money in these clauses is a discount or a paid option, never a free-shipping threshold. */
const NOT_THRESHOLD = /\boff\b|discount|rabatt|\bexpress\b|\bexpedited\b|\bpriority\b/i;
/** Lost-parcel, damage-claim and contact lines name days that are not delivery times. */
const NOT_DELIVERY = /\bcontact\b|\bclaims?\b|\breport\b|not\s+(?:yet\s+)?(?:arrived|received)|\bwenden\b|\bmelde/i;
/** On the homepage a delivery time needs a shipping noun ("delivers results in 14 days" is not one). */
const SHIPPING_NOUN = /\bshipping\b|\bdelivery\b|\bversand\b|\blieferung\b|\blieferzeit\b|\bzustellung\b/i;
/** Refund payment timing ("your refund will be processed within 5-7 days") is not the return window. */
const REFUND_TIMING = /\b(?:processed|issued|credited|refunded\s+to|original\s+payment)\b|bearbeitet|gutgeschrieben|erstattet/i;
const DELIVERY_GUARANTEE = /guaranteed\s+deliver|delivery\s+guarantee|lieferung\s+garantiert|garantierte\s+lieferung/i;
const NEGATED = /\b(?:not|no|don't|cannot|can't|unable|unavailable)\b|\bnicht\b|\bkein/i;
const AT_YOUR_COST = /\bat\s+your\s+(?:own\s+)?(?:cost|expense)\b/i;
const EXCLUDE_TO = /(?:do\s+not|don't|cannot|can't|currently\s+do\s+not|no\s+longer)\s+(?:ship|deliver)\s+to\s+([^.;:]+)|(?:liefern\s+nicht\s+nach|kein(?:en)?\s+versand\s+nach)\s+([^.;:]+)/i;
const RETURN_WORD = /\breturns?\b|\brefunds?\b|\bexchanges?\b|rückgabe|zurücksend|rücksend|widerruf|umtausch|retoure/i;
const GUARANTEE_WORD = /guarantee|garantie|money[\s-]*back|geld[\s-]*zur(?:ü|ue)ck/i;
const DELIVERY_WORD = /\bship|\bdeliver|\barriv|\bdispatch|\btransit|versand|liefer|zustell/i;
const PROCESSING = /\bprocess(?:ed|es|ing)?\b|\bdispatch(?:ed|es)?\b|\bships?\s+(?:out\s+)?within\b|\bbearbeit|\bversandfertig/i;
const ARRIVAL = /\barriv|\bdeliver(?:ed|y)\b|\btransit\b|\bzugestellt|\bzustellung|\bankommen|\bbei dir\b|\bbei ihnen\b/i;
const EXPRESS = /\bexpress\b|\bexpedited\b|\bpriority\b|\bnext[\s-]day\b|\bovernight\b/i;
const DAYS = String.raw`(?:business\s+|working\s+)?(?:days?|werktag(?:e|en)?|arbeitstag(?:e|en)?|tag(?:e|en)?)`;
const RANGE = new RegExp(String.raw`(\d{1,2})\s*(?:-|–|—|to|bis)\s*(\d{1,2})\s*(${DAYS})`, 'i');
const SINGLE = new RegExp(String.raw`(?:within|in|innerhalb(?:\s+von)?)\s+(\d{1,2})\s*(${DAYS})`, 'i');
const RETURN_DAYS = /(\d{1,3})[\s-]*(?:days?|tage?n?)\b/i;
const GUARANTEE_DAYS = /(\d{1,3})[\s-]*(?:days?|tage?n?)[\s-]*(?:(?:100\s*%\s*)?(?:money[\s-]*back|geld[\s-]*zur(?:ü|ue)ck|risk[\s-]*free|satisfaction|zufriedenheits?)[\s-]*)?(?:guarantee|garantie)|(?:guarantee|garantie)[^.]{0,30}?(\d{1,3})\s*(?:days?|tage?n?)/i;
const CUSTOMER_PAYS = /\b(?:customers?|buyers?|you)\s+(?:are|is|will\s+be)\s+responsible\s+for\s+(?:the\s+)?(?:cost\s+of\s+)?return\s+shipping|return\s+shipping\s+(?:costs?\s+)?(?:is|are)\s+(?:paid\s+by|at\s+the\s+expense\s+of)\s+the\s+(?:customer|buyer)|kosten\s+der\s+rücksendung\s+trägt|rücksendekosten\s+(?:trägt|tragen|übernimmt)\s+(?:der|die)\s+(?:käufer|kunde|kundin)/i;
const STORE_PAYS = /(?<![-\w])free\s+returns?\b|(?<![-\w])free\s+return\s+shipping\b|\bprepaid\s+return\s+label\b|\breturns?\s+(?:are|is)\s+free\b|kostenlose\s+rücksendung|kostenloser\s+rückversand|rücksendung\s+ist\s+kostenlos|gratis\s+rückversand/i;
const WORLDWIDE = /\bship(?:s|ping)?\s+(?:worldwide|internationally|to\s+all\s+countries)\b|\bworldwide\s+shipping\b|\binternational\s+shipping\b|\bweltweit\b/i;
const EXCLUDE = /\b(?:do\s+not|don't|cannot|can't|currently\s+do\s+not|no\s+longer)\s+(?:ship|deliver)\s+to\b|\bliefern\s+nicht\s+nach\b|\bkein(?:en)?\s+versand\s+nach\b/i;
const ONLY = /\bonly\s+(?:ship|deliver)s?\s+(?:with\w+\s+)?(?:to|within)\b|\b(?:ship|deliver)s?\s+only\s+(?:to|within)\b|\bliefern\s+(?:nur|ausschließlich)\s+(?:nach|in(?:nerhalb)?)\b|\b(?:in\s+)?folgende\s+länder\b|\bto\s+the\s+following\s+countries\b/i;
const SHIP_TO = /\b(?:ship|deliver)(?:s|ping|y)?\s+(?:\w+\s+)?(?:to|within)\b|\bversand\s+nach\b|\bliefern\s+(?:nach|in)\b/i;
const WELCOME = /\d{1,2}\s?%\s*(?:off|rabatt|discount)[^.]{0,60}?(?:first|erste)|\bfirst\s+(?:order|purchase)\b|\berste[rn]?\s+bestellung\b|\bwelcome\s+(?:offer|discount|gift)\b|willkommens(?:rabatt|geschenk)|neukundenrabatt|\bsign\s+up\s+(?:and|to)\s+(?:get|save)\b|newsletter[^.]{0,40}?(?:\d+\s?%|rabatt|discount)/i;

function emptyShipsTo(): PolicyFacts['shipsTo'] {
  return Object.fromEntries(POLICY_MARKETS.map((m) => [m, { status: 'unknown' as ShipStatus, source: null }])) as PolicyFacts['shipsTo'];
}

/** `storeCurrency`: a bare "$" means the store's own dollar (AUD, CAD, NZD), else USD. */
export function extractPolicies(pages: PolicyPage[], popupApps: string[], storeCurrency: string | null = null): PolicyFacts {
  const dollar = storeCurrency && ['AUD', 'CAD', 'NZD'].includes(storeCurrency) ? storeCurrency : 'USD';
  const facts: PolicyFacts = {
    freeShipping: [],
    delivery: [],
    returnDays: [],
    returnShipping: [],
    guaranteeDays: [],
    shipsTo: emptyShipsTo(),
    welcome: { kind: 'none' },
    disagree: [],
  };
  const add = <T>(list: PolicyValue<T>[], value: T, market: PolicyMarket | null, sentence: string, url: string) => {
    const key = JSON.stringify(value);
    if (list.some((v) => v.market === market && JSON.stringify(v.value) === key)) return;
    list.push({ value, market, source: { sentence: clip(sentence), url } });
  };

  /**
   * Shipping tables ("Land | Paketversand | Kostenlos ab | Lieferzeit"): each row under a header
   * with a free-shipping or delivery column gives that country's values. Only our six markets count.
   */
  const readTables = (page: PolicyPage, rows: TableRow[]) => {
    for (const { header, cells } of rows) {
      const named = marketsNamed(cells[0]);
      if (named.length !== 1) continue;
      const market = named[0];
      header.forEach((title, i) => {
        if (i === 0) return;
        const sentence = `${cells[0]}: ${title} ${cells[i]}`;
        const money = FREE_COL.test(title) ? moneyIn(cells[i], dollar) : null;
        if (money) add(facts.freeShipping, { kind: 'over', amount: money.amount, currency: money.currency }, market, sentence, page.url);
        const r = DELIVERY_COL.test(title) ? RANGE.exec(withDigits(cells[i])) : null;
        if (r) {
          add(facts.delivery, { minDays: Number(r[1]), maxDays: Number(r[2]), business: /business|working|werk|arbeits/i.test(r[3]), express: EXPRESS.test(title) }, market, sentence, page.url);
        }
      });
    }
  };

  const onlyLists: { named: PolicyMarket[]; source: PolicySource }[] = [];
  const excluded: { market: PolicyMarket; source: PolicySource }[] = [];
  let worldwide: PolicySource | null = null;

  for (const page of pages) {
    const lines = page.text.split(/\n+/);
    const table = tableRows(lines);
    readTables(page, table.rows);
    for (const raw of sentencesOf(lines.filter((_, i) => !table.consumed.has(i)))) {
      const s = withDigits(raw);
      const source = { sentence: clip(raw), url: page.url };
      const isGuarantee = GUARANTEE_WORD.test(s);

      // Free shipping, per clause so "UK over £40, US over $50" gives two values.
      if (FREE_SHIP.test(s)) {
        const clauses = s.split(/,\s+|;|\s+(?:and|und|while|whereas)\s+(?=\p{Lu}|\d)/u);
        let found = false;
        let otherMoney = false; // money that could still be a threshold we didn't understand
        for (const clause of clauses) {
          const money = moneyIn(clause, dollar);
          if (!money || NOT_THRESHOLD.test(clause)) continue;
          if (THRESHOLD.test(clause) || /\bab\b/i.test(clause)) {
            add(facts.freeShipping, { kind: 'over', amount: money.amount, currency: money.currency }, marketOf(clause, s, money.currency), raw, page.url);
            found = true;
          } else otherMoney = true;
        }
        if (!found && !otherMoney && ALL_ORDERS.test(s)) add(facts.freeShipping, { kind: 'all' }, marketOf(s, s, null), raw, page.url);
      }

      // Delivery time: ranges, or "within N business days", in sentences about shipping.
      // On the shipping page every sentence is about delivery ("Express: 1-2 business days.").
      // Processing time ("processed within 1-3 days") is not delivery time, unless the sentence also says when it arrives.
      const processingOnly = PROCESSING.test(s) && !ARRIVAL.test(s);
      const aboutDelivery = page.kind === 'home' ? SHIPPING_NOUN.test(s) : DELIVERY_WORD.test(s) || page.kind === 'shipping';
      if (aboutDelivery && !RETURN_WORD.test(s) && !isGuarantee && !processingOnly && !NOT_DELIVERY.test(s)) {
        const clauses = s.split(/,\s+|;|\s+(?:and|und|while|whereas)\s+(?=\p{Lu}|\d)/u);
        const withRange = clauses.filter((c) => RANGE.test(c) || SINGLE.test(c));
        for (const clause of withRange) {
          const r = RANGE.exec(clause);
          const one = r ? null : SINGLE.exec(clause);
          const days = r ? r[3] : one?.[2];
          if (r || one) {
            const min = Number(r ? r[1] : one![1]);
            const max = Number(r ? r[2] : one![1]);
            if (min <= max && max <= 90) {
              add(
                facts.delivery,
                {
                  minDays: min,
                  maxDays: max,
                  business: /business|working|werk|arbeits/i.test(days ?? ''),
                  express: EXPRESS.test(clause) || (withRange.length === 1 && EXPRESS.test(s)),
                },
                marketOf(clause, s, null) ?? (withRange.length === 1 ? marketOf(s, s, null) : null),
                raw,
                page.url,
              );
            }
          }
        }
      }

      // Returns: a window in days, and who pays the return shipping.
      if (RETURN_WORD.test(s) && !isGuarantee && !REFUND_TIMING.test(s)) {
        const d = RETURN_DAYS.exec(s);
        const named = marketsNamed(s);
        if (d && Number(d[1]) > 0 && Number(d[1]) <= 365) add(facts.returnDays, Number(d[1]), named.length === 1 ? named[0] : null, raw, page.url);
      }
      // "At your own expense" only means return shipping when the sentence is about returns (not customs).
      if (CUSTOMER_PAYS.test(s) || (AT_YOUR_COST.test(s) && RETURN_WORD.test(s))) add(facts.returnShipping, 'customer' as const, null, raw, page.url);
      else if (STORE_PAYS.test(s)) add(facts.returnShipping, 'store' as const, null, raw, page.url);

      // Money-back guarantee ("guaranteed delivery within 5 days" is a delivery promise, not one).
      const g = DELIVERY_GUARANTEE.test(s) ? null : GUARANTEE_DAYS.exec(s);
      if (g) {
        const days = Number(g[1] ?? g[2]);
        if (days > 0 && days <= 3650) add(facts.guaranteeDays, days, null, raw, page.url);
      }

      // Where they ship.
      // ✗ only for a market named right after "do not ship to" (not "PO boxes in the USA", "outside the EU").
      // "Only ship to …" is a closed list only when it names a market and isn't about free or express shipping.
      const ex = EXCLUDE.test(s) ? EXCLUDE_TO.exec(s) : null;
      if (ex) for (const market of marketsAtStart(ex[1] ?? ex[2] ?? '')) excluded.push({ market, source });
      else if (EXCLUDE.test(s)) {
        // An exclusion we can't pin to a market says nothing about where they ship.
      } else if (ONLY.test(s) && marketsNamed(s).length > 0 && !FREE_SHIP.test(s) && !EXPRESS.test(s)) onlyLists.push({ named: marketsNamed(s), source });
      else if (SHIP_TO.test(s)) {
        for (const m of marketsNamed(s)) if (facts.shipsTo[m].status === 'unknown') facts.shipsTo[m] = { status: 'yes', source };
      }
      if (WORLDWIDE.test(s) && !NEGATED.test(s) && !/^(?:international|worldwide)\s+(?:shipping|delivery)\s*[:.]?$/i.test(s)) worldwide ??= source;

      // First-visit offer: only what the home page itself says.
      if (page.kind === 'home' && facts.welcome.kind === 'none' && WELCOME.test(s)) {
        facts.welcome = { kind: 'offer', text: clip(raw), source };
      }
    }
  }

  // "Only ship to X and Y": X and Y yes, every other market no. Explicit "do not ship to" wins.
  for (const only of onlyLists) {
    for (const m of only.named) facts.shipsTo[m] = { status: 'yes', source: only.source };
    for (const m of POLICY_MARKETS) if (!only.named.includes(m) && facts.shipsTo[m].status === 'unknown') facts.shipsTo[m] = { status: 'no', source: only.source };
  }
  if (worldwide) for (const m of POLICY_MARKETS) if (facts.shipsTo[m].status === 'unknown') facts.shipsTo[m] = { status: 'yes', source: worldwide };
  for (const ex of excluded) facts.shipsTo[ex.market] = { status: 'no', source: ex.source };

  if (facts.welcome.kind === 'none') {
    const apps = popupApps.filter((a) => POPUP_APPS.includes(a));
    if (apps.length) facts.welcome = { kind: 'app', apps };
  }

  // Express and standard delivery are different options, not a disagreement.
  facts.delivery.sort((a, b) => Number(a.value.express) - Number(b.value.express));
  const disagrees = <T>(list: PolicyValue<T>[], group: (v: PolicyValue<T>) => string) => {
    const seen = new Map<string, string>();
    for (const v of list) {
      const k = group(v);
      const val = JSON.stringify(v.value);
      if (seen.has(k) && seen.get(k) !== val) return true;
      seen.set(k, val);
    }
    return false;
  };
  if (disagrees(facts.freeShipping, (v) => String(v.market))) facts.disagree.push('freeShipping');
  if (disagrees(facts.delivery, (v) => `${v.market}|${v.value.express}`)) facts.disagree.push('delivery');
  if (disagrees(facts.returnDays, (v) => String(v.market))) facts.disagree.push('returnDays');
  if (disagrees(facts.returnShipping, (v) => String(v.market))) facts.disagree.push('returnShipping');
  if (disagrees(facts.guaranteeDays, (v) => String(v.market))) facts.disagree.push('guaranteeDays');
  return facts;
}

// ---------- stored read, wording, changes ----------

export interface PolicySummary {
  readAt: string;
  facts: PolicyFacts;
  pages: { kind: PolicyPage['kind']; url: string; ok: boolean }[];
  /** Set when the latest weekly read failed; the facts shown are from `readAt`. */
  lastError: string | null;
  lastTryAt: string;
}

const SYMBOL: Record<string, string> = { USD: '$', GBP: '£', EUR: '€', AUD: 'A$', NZD: 'NZ$', CAD: 'C$' };

export function formatMoney(amount: number, currency: string | null): string {
  const n = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const s = currency ? SYMBOL[currency] : undefined;
  return s ? `${s}${n}` : currency ? `${n} ${currency}` : n;
}

export const formatFreeShipping = (v: FreeShipping) => (v.kind === 'all' ? 'free on all orders' : `over ${formatMoney(v.amount, v.currency)}`);
export const formatDelivery = (v: Delivery) =>
  `${v.minDays === v.maxDays ? v.minDays : `${v.minDays}–${v.maxDays}`} ${v.business ? 'business ' : ''}days${v.express ? ' (express)' : ''}`;
export const formatReturnShipping = (v: 'store' | 'customer') => (v === 'store' ? 'store pays' : 'customer pays');

/**
 * What changed between two reads, one line per fact and market. A fact only counts as changed when
 * both reads state it: a page that failed or went quiet this time is not a change.
 */
export function describePolicyChanges(before: PolicyFacts, after: PolicyFacts): string[] {
  const lines: string[] = [];
  const compare = <T>(label: string, a: PolicyValue<T>[], b: PolicyValue<T>[], show: (v: T) => string, unit = '') => {
    const markets = [...new Set(a.map((v) => v.market))];
    for (const market of markets) {
      const old = a.find((v) => v.market === market);
      const now = b.find((v) => v.market === market);
      if (!old || !now || JSON.stringify(old.value) === JSON.stringify(now.value)) continue;
      lines.push(`${label}${market ? ` (${market})` : ''}: ${show(old.value)} → ${show(now.value)}${unit}`);
    }
  };
  compare('Free shipping', before.freeShipping, after.freeShipping, formatFreeShipping);
  const standard = (list: PolicyValue<Delivery>[]) => list.filter((v) => !v.value.express);
  compare('Delivery', standard(before.delivery), standard(after.delivery), formatDelivery);
  compare('Return window', before.returnDays, after.returnDays, String, ' days');
  compare('Return shipping', before.returnShipping, after.returnShipping, formatReturnShipping);
  compare('Guarantee', before.guaranteeDays, after.guaranteeDays, String, ' days');
  if (before.welcome.kind === 'offer' && after.welcome.kind === 'offer' && before.welcome.text !== after.welcome.text) {
    const short = (s: string) => (s.length > 80 ? `${s.slice(0, 79)}…` : s);
    lines.push(`Welcome offer: ${short(before.welcome.text)} → ${short(after.welcome.text)}`);
  }
  return lines;
}

// ---------- My store comparison ----------

export interface PolicyComparisonLine {
  fact: 'freeShipping' | 'returnDays' | 'guaranteeDays';
  mine: string;
  /** The shop whose page this is; null on My store's own page or when it doesn't say. */
  thisShop: string | null;
  /** The middle value (median) of the competitors that state it. */
  middle: string;
  stores: number;
}

/** A store's main value: the US one, else one with no market, else the first. */
function mainValue<T>(list: PolicyValue<T>[]): PolicyValue<T> | undefined {
  return list.find((v) => v.market === 'US') ?? list.find((v) => v.market === null) ?? list[0];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * You vs this shop vs the competitors' middle value, for free shipping, return window and
 * guarantee. Free-shipping amounts are compared in "≈ $"; "free on all orders" counts as $0.
 * Without exchange rates only dollar amounts can be compared.
 */
export function comparePolicies(
  mine: PolicyFacts,
  thisShop: PolicyFacts | null,
  competitors: PolicyFacts[],
  eurRates: Record<string, number> | null,
): PolicyComparisonLine[] {
  const lines: PolicyComparisonLine[] = [];
  const usd = (v: FreeShipping): number | null => {
    if (v.kind === 'all') return 0;
    if (v.currency === 'USD') return v.amount;
    const from = v.currency && eurRates?.[v.currency];
    return from && eurRates?.USD ? Math.round((v.amount / from) * eurRates.USD * 100) / 100 : null;
  };

  const myShip = mainValue(mine.freeShipping);
  if (myShip) {
    const values = competitors.map((c) => mainValue(c.freeShipping)).flatMap((v) => (v ? [usd(v.value)] : [])).filter((n): n is number => n !== null);
    if (values.length) {
      const m = median(values);
      const theirs = thisShop && mainValue(thisShop.freeShipping);
      lines.push({
        fact: 'freeShipping',
        mine: formatFreeShipping(myShip.value),
        thisShop: theirs ? formatFreeShipping(theirs.value) : null,
        middle: m === 0 ? 'free on all orders' : `over ≈ ${formatMoney(Math.round(m * 100) / 100, 'USD')}`,
        stores: values.length,
      });
    }
  }
  for (const fact of ['returnDays', 'guaranteeDays'] as const) {
    const own = mainValue(mine[fact]);
    const values = competitors.flatMap((c) => {
      const v = mainValue(c[fact]);
      return v ? [v.value] : [];
    });
    if (!own || !values.length) continue;
    const theirs = thisShop && mainValue(thisShop[fact]);
    lines.push({ fact, mine: `${own.value} days`, thisShop: theirs ? `${theirs.value} days` : null, middle: `${Math.round(median(values))} days`, stores: values.length });
  }
  return lines;
}

// ---------- text (Ask Claude, reports) ----------

export const NOT_FOUND = 'not found on these pages';

/** One line per fact, each with the sentence it came from; nothing when never read. */
export function policiesText(p: PolicySummary | null): string[] {
  if (!p || p.readAt === '') return [];
  const f = p.facts;
  const quote = (v: { source: PolicySource }) => ` — “${v.source.sentence}”`;
  const list = <T>(label: string, values: PolicyValue<T>[], show: (v: T) => string) =>
    values.length
      ? values.map((v) => `  - ${label}${v.market ? ` (${v.market})` : ''}: ${show(v.value)}${quote(v)}`)
      : [`  - ${label}: ${NOT_FOUND}`];
  const ships = POLICY_MARKETS.map((m) => `${m} ${f.shipsTo[m].status === 'yes' ? 'yes' : f.shipsTo[m].status === 'no' ? 'no' : '?'}`).join(', ');
  const welcome =
    f.welcome.kind === 'offer'
      ? `  - Welcome offer: ${f.welcome.text}`
      : f.welcome.kind === 'app'
        ? `  - Welcome offer: pop-up app found (${f.welcome.apps.join(', ')}); the offer loads in the browser`
        : '  - Welcome offer: none found in the page';
  return [
    `- Offer & policies (read ${p.readAt.slice(0, 10)}${f.disagree.length ? `; pages disagree on: ${f.disagree.join(', ')}` : ''}):`,
    ...list('Free shipping', f.freeShipping, formatFreeShipping),
    ...list('Delivery', f.delivery, formatDelivery),
    ...list('Return window', f.returnDays, (d) => `${d} days`),
    ...list('Return shipping', f.returnShipping, formatReturnShipping),
    ...list('Money-back guarantee', f.guaranteeDays, (d) => `${d} days`),
    `  - Ships to: ${ships} (? = not said)`,
    welcome,
  ];
}

// ---------- Compare ----------

export interface PolicyShop {
  name: string;
  domain: string;
  mine: boolean;
  policies: PolicySummary | null;
}

/**
 * One row per fact, one cell per shop: the main value (US first) and "+N more", or with `all`
 * every value joined with " · " (for the CSV). Free-shipping amounts in another currency get "(≈ $…)".
 */
export function policyCompareRows(shops: PolicyShop[], eurRates: Record<string, number> | null = null, all = false): { label: string; cells: string[] }[] {
  const cell = <T>(p: PolicySummary | null, values: (f: PolicyFacts) => PolicyValue<T>[], show: (v: T) => string) => {
    if (!p) return 'not read yet';
    const list = values(p.facts);
    if (!list.length) return NOT_FOUND;
    const text = (v: PolicyValue<T>) => `${v.market ? `${v.market}: ` : ''}${show(v.value)}`;
    if (all) return list.map(text).join(' · ');
    const main = mainValue(list)!;
    return list.length > 1 ? `${text(main)} · +${list.length - 1} more` : text(main);
  };
  const shipping = (v: FreeShipping) => {
    const usd = v.kind === 'over' && v.currency && v.currency !== 'USD' && eurRates ? toUsd(v.amount, v.currency, eurRates) : null;
    return usd === null ? formatFreeShipping(v) : `${formatFreeShipping(v)} (≈ $${usd.toFixed(2)})`;
  };
  const row = (label: string, make: (p: PolicySummary | null) => string) => ({ label, cells: shops.map((s) => make(s.policies)) });
  return [
    row('Free shipping', (p) => cell(p, (f) => f.freeShipping, shipping)),
    row('Delivery time', (p) => cell(p, (f) => f.delivery, formatDelivery)),
    row('Return window', (p) => cell(p, (f) => f.returnDays, (d) => `${d} days`)),
    row('Return shipping', (p) => cell(p, (f) => f.returnShipping, formatReturnShipping)),
    row('Money-back guarantee', (p) => cell(p, (f) => f.guaranteeDays, (d) => `${d} days`)),
    row('Ships to', (p) =>
      p ? POLICY_MARKETS.map((m) => `${m} ${p.facts.shipsTo[m].status === 'yes' ? '✓' : p.facts.shipsTo[m].status === 'no' ? '✗' : '?'}`).join(' · ') : 'not read yet',
    ),
    row('Welcome offer', (p) => {
      if (!p) return 'not read yet';
      const w = p.facts.welcome;
      return w.kind === 'offer' ? w.text : w.kind === 'app' ? `pop-up app: ${w.apps.join(', ')} (loads in the browser)` : 'none found in the page';
    }),
  ];
}

export function policyCompareCsv(shops: PolicyShop[], eurRates: Record<string, number> | null = null): string {
  return toCsv([['Fact', ...shops.map((s) => (s.mine ? `★ ${s.name}` : s.name))], ...policyCompareRows(shops, eurRates, true).map((r) => [r.label, ...r.cells])]);
}

// ---------- a read where some pages failed ----------

const LIST_FIELDS = ['freeShipping', 'delivery', 'returnDays', 'returnShipping', 'guaranteeDays'] as const;

/** The facts without anything that came from these pages (for comparing only pages read both times). */
export function withoutPages(facts: PolicyFacts, urls: Set<string>): PolicyFacts {
  const out: PolicyFacts = { ...facts, shipsTo: { ...facts.shipsTo } };
  for (const field of LIST_FIELDS) (out[field] as PolicyValue<unknown>[]) = (facts[field] as PolicyValue<unknown>[]).filter((v) => !urls.has(v.source.url));
  for (const m of POLICY_MARKETS) if (facts.shipsTo[m].source && urls.has(facts.shipsTo[m].source!.url)) out.shipsTo[m] = { status: 'unknown', source: null };
  return out;
}

/**
 * This read's facts plus the last read's facts from pages that failed this time, so one page
 * timing out doesn't blank its facts for a week. `carried` says whether anything was kept.
 */
export function carryForward(now: PolicyFacts, before: PolicyFacts, failed: Set<string>): { facts: PolicyFacts; carried: boolean } {
  const out: PolicyFacts = { ...now, shipsTo: { ...now.shipsTo } };
  let carried = false;
  for (const field of LIST_FIELDS) {
    const kept = (before[field] as PolicyValue<unknown>[]).filter((v) => failed.has(v.source.url));
    if (kept.length) {
      carried = true;
      (out[field] as PolicyValue<unknown>[]) = [...(now[field] as PolicyValue<unknown>[]), ...kept];
    }
  }
  for (const m of POLICY_MARKETS) {
    const b = before.shipsTo[m];
    if (now.shipsTo[m].status === 'unknown' && b.source && failed.has(b.source.url)) {
      out.shipsTo[m] = b;
      carried = true;
    }
  }
  return { facts: out, carried };
}

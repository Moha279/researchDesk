// Reads one page's HTML into a teardown checklist (teardown spec). No network here.
import { bundleQuantity, type ProductJs } from '../offers/parse-offers.ts';
import { extractReviewCount } from '../reviews.ts';
import { detectPlatforms } from '../review-platforms.ts';
import { SOURCE_LABEL, type ReviewReading } from '../../shared/reviews.ts';
import { findClaims, withoutDisclaimer } from '../../shared/claims.ts';
import { readInside } from './inside-read.ts';
import { pageKey, TEARDOWN_ITEMS, type Quote, type RiskyHit, type TeardownItem, type TeardownItemId, type TeardownResult } from '../../shared/teardown.ts';

const MAX_QUOTES = 3;
const MAX_QUOTE = 160;
const MAX_PENALTY = 10;

// ---------- page parts ----------

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '';

/** Shared parts of every page on a store: they would tick the same items on every product. */
function isSiteChrome(tag: string, name: string, inMain: boolean): 'chrome' | 'banner' | null {
  const id = attr(tag, 'id').toLowerCase();
  const cls = attr(tag, 'class').toLowerCase();
  if (id.includes('announcement') || /(?:^|\s)announcement/.test(cls)) return 'banner';
  if ((name === 'header' || name === 'nav' || name === 'footer') && !inMain) return 'chrome';
  if (/^shopify-section-.*(?:__|-)(?:header|footer)$/.test(id)) return 'chrome';
  if (/shopify-section-group-(?:header|footer)-group/.test(cls)) return 'chrome';
  if (id.includes('cart-drawer') || cls.includes('cart-drawer')) return 'chrome';
  return null;
}

/**
 * The page's own content, without header, nav, footer, announcement bar and cart drawer.
 * Elements are removed with a tag-balanced walk, so nested <div>s inside a footer go with it.
 * `banners` is the announcement bars' text (shown as "site-wide", worth no points).
 */
export function pageContent(html: string): { html: string; banners: string } {
  const source = html
    .replace(/<script\b(?![^<>]*application\/ld\+json)[^<>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^<>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const open = /<([a-zA-Z][\w-]*)(?=[\s>/])[^<>]*>/g;
  // <header>/<footer>/<nav> inside <main> belong to the product (e.g. a product__header block).
  const mainStart = source.search(/<main\b/i);
  const mainEnd = source.lastIndexOf('</main');
  const inMain = (at: number) => mainStart >= 0 && at > mainStart && at < mainEnd;
  let out = '';
  let banners = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = open.exec(source))) {
    const name = m[1].toLowerCase();
    const kind = isSiteChrome(m[0], name, inMain(m.index));
    if (!kind || VOID_TAGS.has(name) || m[0].endsWith('/>')) continue;
    const same = new RegExp(`<(/?)${name}(?=[\\s>/])[^<>]*>`, 'gi');
    same.lastIndex = open.lastIndex;
    let depth = 1;
    // Never closed: drop only the opening tag rather than the rest of the page.
    let end = open.lastIndex;
    let t: RegExpExecArray | null;
    while ((t = same.exec(source))) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = same.lastIndex;
        break;
      }
    }
    if (kind === 'banner') banners += `${source.slice(m.index, end)}\n`;
    out += source.slice(last, m.index);
    last = end;
    open.lastIndex = end;
  }
  out += source.slice(last);
  // A banner inside the header is gone with the header; find it there too.
  if (!banners) {
    for (const b of source.matchAll(/<(\w+)[^<>]*\sclass="[^"<>]*announcement[^"<>]*"[^<>]*>([\s\S]{0,2000}?)<\/\1>/gi)) banners += `${b[2]}\n`;
  }
  return { html: out, banners: pageText(banners) };
}

const ENTITIES: Record<string, string> = {
  amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', uuml: 'ü', ouml: 'ö', auml: 'ä', Uuml: 'Ü',
  Ouml: 'Ö', Auml: 'Ä', szlig: 'ß', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bdquo: '„', ndash: '–',
  mdash: '—', hellip: '…', eacute: 'é', middot: '·', euro: '€', pound: '£', times: '×',
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code] ?? whole;
  });
}

/** Visible text, one line per block (paragraph, list item, heading…). */
export function pageText(html: string): string {
  return decode(
    html
      // Some themes put HTML inside a script tag's attribute, so quoted values may hold < and >.
      .replace(/<script\b(?:[^<>]*|(?:"[^"]*"|'[^']*'|[^"'<>])*)>[\s\S]*?<\/script\s*>/gi, ' ')
      .replace(/<style\b[^<>]*>[\s\S]*?<\/style\s*>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|li|h[1-6]|div|tr|td|th|dt|dd|summary|blockquote|section|article|details|ul|ol|figcaption|label|button|option)\s*>/gi, '\n')
      .replace(/<[^<>]*>/g, ' '),
  )
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// ---------- quotes ----------

/** The line around a match, cut to 160 characters with the match inside. */
function quoteOf(line: string, index: number, length: number): Quote {
  const match = line.slice(index, index + Math.min(length, 120));
  if (line.length <= MAX_QUOTE) return { text: line, match };
  const room = MAX_QUOTE - 2; // two "…"
  let start = Math.max(0, index - 40);
  const end = Math.min(line.length, start + room);
  start = Math.max(0, end - room);
  return { text: `${start > 0 ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`, match };
}

/** Every line that matches, as quotes, in page order. */
function matchLines(lines: string[], re: RegExp): Quote[] {
  const quotes: Quote[] = [];
  for (const line of lines) {
    const m = re.exec(line);
    if (m) quotes.push(quoteOf(line, m.index, m[0].length));
  }
  return quotes;
}

const whole = (q: string): Quote => ({ text: q.slice(0, MAX_QUOTE), match: q.slice(0, MAX_QUOTE) });

/** Words that may start or end with letters like ü, which \b doesn't see as letters. */
const words = (parts: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}])`, 'iu');

// ---------- word lists (English and German) ----------

const BENEFIT = words(['helps?', 'supports?', 'so you can', 'without', 'promotes?', 'boosts?', 'improves?', 'reduces?', 'keeps?', 'unterstützt', 'fördert', 'ohne', 'stärkt', 'hilft', 'für gesunde']);
const STARS = words(['\\d(?:[.,]\\d)?\\s*(?:out of 5|/\\s*5|stars?|von 5(?: Sternen)?|Sterne(?:n)?)']);
const REVIEW_COUNT = words(['\\d[\\d,.]*\\s*(?:reviews?|ratings?|Bewertungen|Rezensionen|Kundenbewertungen)']);
const STUDIES = words(['clinically', 'clinical (?:study|trial)s?', 'stud(?:y|ies|ied)', 'scientifically', 'research(?:ed)?', '(?:independently |batch[- ])?tested', 'dermatologist', '\\d+ ?% of (?:customers|users|people|owners|dog owners|cat owners)', 'Studien?', 'klinisch', 'wissenschaftlich', 'getestet']);
const QUOTED = /[“"„«]([^“”"„«»]{20,200})[”"“»]/u;
const CERTS = words(['third[- ]party (?:tested|lab(?:s| tested)?)', 'lab[- ]tested', 'GMP', 'NSF', 'vegan', 'organic', 'made in(?: the)? [a-z]+', 'cruelty[- ]free', 'non[- ]GMO', 'gluten[- ]free', 'USDA', 'B Corp', 'certified', 'Bio', 'laborgeprüft', 'zertifiziert', 'hergestellt in', 'tierversuchsfrei', 'glutenfrei']);
const GUARANTEE = words(['\\d{2,3}[- ]?(?:day|Tage?)[^.]{0,30}?(?:guarantee|money[- ]back|refund|Garantie|Geld[- ]zurück)', 'money[- ]back', 'satisfaction guarantee(?:d)?', 'Geld[- ]zurück', 'Zufriedenheitsgarantie', 'Geld-zurück-Garantie']);
const BUNDLES = words(['buy \\d', 'bundles?', 'save \\d+ ?%', '\\d+[- ]?pack', 'multi[- ]?pack', 'spare \\d+ ?%', '\\d+er[- ]Pack', 'Vorteilspack', 'kaufe \\d']);
const SUBSCRIPTION = words(['subscri(?:be|ption)', 'auto[- ]?ship', 'Abo', 'Spar-Abo', 'abonnieren', 'Abonnement']);
const FREEBIES = words(['free (?:shipping|delivery|gifts?)', 'ships free', 'kostenlose[rn]? (?:Versand|Lieferung)', 'versandkostenfrei', 'gratis']);
const AS_SEEN = words(['as seen (?:in|on)', 'featured (?:in|on)', 'bekannt aus']);
// Counters and deadlines that push buyers; on most stores they are made up.
const PRESSURE_EXTRA = words(['\\d[\\d,.]*\\+? (?:sold|bought|orders?)(?: (?:in|this|today|last|since))?', '\\d+ (?:people |others |customers )?(?:are )?(?:viewing|looking at|watching)', 'low (?:in )?stock', 'almost (?:gone|sold out)', 'only a few left', '\\d[\\d.,]*\\+? (?:Mal )?verkauft']);
const URGENCY = words(['only \\d+ left', '\\d+ left in stock', 'sale ends', 'ends (?:tonight|today|soon|in)', 'limited (?:time|stock|edition|offer)', 'hurry', 'selling (?:out )?fast', 'last chance', 'nur noch \\d+', 'solange (?:der )?Vorrat', 'endet (?:heute|bald)', 'begrenzte?']);
const RETURNS = words(['(?:free|easy|hassle[- ]free|simple) returns?', 'returns? (?:policy|within|are|accepted)', 'return (?:it|them|policy|within|for a)', 'refund policy', 'exchanges?', 'shipping (?:policy|info(?:rmation)?|times?)', 'ships (?:in|within)', 'delivered (?:in|within)', 'delivery (?:in|within|time)', 'Rückgabe', 'Rücksendung', 'Widerruf', 'Lieferzeit', 'Versandinformationen']);
const PAYMENT = words(['secure (?:checkout|payment)', 'klarna', 'afterpay', 'clearpay', 'paypal', 'shop ?pay', 'apple pay', 'google pay', 'sezzle', 'affirm', 'sicher bezahlen', 'sichere Zahlung', 'Kauf auf Rechnung']);
const FAQ_HEADING = words(['FAQs?', 'frequently asked(?: questions)?', 'common questions', 'häufig gestellte Fragen', 'häufige Fragen', 'Fragen (?:&|und) Antworten']);
const REVIEW_APPS = /judge\.me|jdgm-|yotpo|okendo|loox|stamped\.io|stamped-|junip|reviews\.io/i;
const VIDEO = /<video\b|youtube(?:-nocookie)?\.com\/embed|youtu\.be\/|player\.vimeo\.com|fast\.wistia|wistia\.com\/embed/i;

// ---------- JSON-LD ----------

interface LdProduct {
  name?: unknown;
  url?: unknown;
  '@id'?: unknown;
  image?: unknown;
  aggregateRating?: { ratingValue?: unknown; reviewCount?: unknown; ratingCount?: unknown };
}

const PRODUCT_TYPES = ['Product', 'ProductGroup'];

function ldProducts(html: string): LdProduct[] {
  const found: LdProduct[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const o = node as Record<string, unknown>;
    const type = o['@type'];
    if ([type].flat().some((t) => PRODUCT_TYPES.includes(t as string))) found.push(o as LdProduct);
    if (o['@graph']) visit(o['@graph']);
  };
  for (const m of html.matchAll(/<script[^<>]*application\/ld\+json[^<>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      visit(JSON.parse(m[1]));
    } catch {
      // a broken block is skipped
    }
  }
  return found;
}

function imageUrls(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(imageUrls);
  if (value && typeof value === 'object' && typeof (value as { url?: unknown }).url === 'string') return [(value as { url: string }).url];
  return [];
}

const normaliseImage = (src: string) => src.split('?')[0].replace(/_(?:\d+x\d*|\d*x\d+|\{width\}x)(?=\.)/, '').replace(/^https?:/, '');

// ---------- the checklist ----------

/** What the page's review platform said about this product (read by the caller). */
export interface VerifiedReviews {
  product: ReviewReading | null;
  /** read: the platform answered; unreadable: named but not read (or not right now); none: no platform. */
  status: 'read' | 'unreadable' | 'none';
  store: ReviewReading | null; // a Trustpilot TrustBox on the page
  unreadable: string[];
}

export function analysePage(
  html: string,
  opts: { url: string; finalUrl: string; productJs: ProductJs | null; health: boolean; verified?: VerifiedReviews },
): TeardownResult {
  const content = pageContent(html);
  const text = pageText(content.html);
  const lines = text.split('\n');
  const key = pageKey(opts.finalUrl);
  const handle = key.match(/\/products\/([^/]+)$/)?.[1] ?? null;
  const products = ldProducts(html); // product data can sit in any section, footer included
  // Pages often carry data for cross-sold products too; the one at this page's address is the page's own.
  const ownPath = (p: LdProduct) => {
    const link = typeof p.url === 'string' ? p.url : typeof p['@id'] === 'string' ? p['@id'] : '';
    try {
      return new URL(link, opts.finalUrl).pathname.toLowerCase().replace(/\/+$/, '');
    } catch {
      return '';
    }
  };
  const ld = (handle && products.find((p) => ownPath(p).endsWith(`/products/${handle}`))) || products[0] || null;
  const bannerLines = content.banners ? content.banners.split('\n') : [];

  const found = new Map<TeardownItemId, { status: 'found' | 'maybe' | 'missing'; quotes: Quote[]; note?: string; half?: boolean }>();
  const set = (id: TeardownItemId, quotes: Quote[], note?: string) => {
    if (quotes.length) found.set(id, { status: 'found', quotes, note });
  };

  // Message
  // Some themes have no <h1>; their product name sits in a heading with a product-title class.
  const heading =
    content.html.match(/<h1\b[^<>]*>([\s\S]{0,2000}?)<\/h1\s*>/i)?.[1] ??
    content.html.match(/<(h[1-3])\b[^<>]*class="[^"<>]*(?:product[\w-]*title|title[\w-]*product)[^"<>]*"[^<>]*>([\s\S]{0,2000}?)<\/\1\s*>/i)?.[2] ??
    null;
  const headline = heading ? pageText(heading).replace(/\n/g, ' ') : '';
  if (headline.length >= 3 && headline.length <= 90) set('headline', [whole(headline)]);

  const listLines = [...content.html.matchAll(/<li\b[^<>]*>([\s\S]{0,2000}?)<\/li\s*>/gi)]
    .map((m) => pageText(m[1]).replace(/\n/g, ' '))
    .filter((l) => l.length >= 15 && l.length <= MAX_QUOTE && l.split(' ').length >= 3);
  // Lines with benefit wording first: plain list lines are often upsells or specs.
  const benefitLines = [...new Set([...lines.filter((l) => l.length <= MAX_QUOTE && BENEFIT.test(l)), ...listLines])];
  if (benefitLines.length >= 3) {
    set('benefits', benefitLines.map((l) => {
      const m = BENEFIT.exec(l);
      return m ? quoteOf(l, m.index, m[0].length) : whole(l);
    }));
  }

  // Proof
  const rating = Number(ld?.aggregateRating?.ratingValue);
  // The page's own product count; the largest count anywhere on the page only when it has none.
  const ownRaw = String(ld?.aggregateRating?.reviewCount ?? ld?.aggregateRating?.ratingCount ?? '').replace(/,/g, '');
  const ldCount = ownRaw && Number.isFinite(Number(ownRaw)) ? Number(ownRaw) : extractReviewCount(content.html);
  // What the page says about its own reviews is a claim; only a review platform's count is proof.
  const claimQuotes: Quote[] = [];
  if ((ldCount ?? 0) > 0 || (ldCount === null && rating > 0)) {
    claimQuotes.push(whole(`Rated ${rating > 0 ? rating : '?'} from ${ldCount ?? '?'} reviews (written in the page's own data)`));
  }
  for (const q of [...matchLines(lines, STARS), ...matchLines(lines, REVIEW_COUNT)]) {
    if (Number(q.match.match(/\d[\d,.]*/)?.[0].replace(/[,.](?=\d{3})/g, '').replace(',', '.')) > 0) claimQuotes.push(q);
  }
  const verified = opts.verified ?? guessVerified(html);
  const product = verified.product;
  const via = (r: ReviewReading) => SOURCE_LABEL[r.source];
  let reviewSource: string | null = null;
  if (product && product.count > 0) {
    reviewSource = via(product);
    set('reviews', [whole(`${product.count.toLocaleString('en')} reviews${product.rating !== null ? `, rated ${product.rating.toFixed(1)}` : ''} on ${via(product)}`)]);
  } else if (product) {
    reviewSource = via(product);
    found.set('reviews', { status: 'missing', quotes: [], note: `0 reviews on ${via(product)}.` });
  } else if (verified.store && verified.store.count > 0) {
    reviewSource = via(verified.store);
    found.set('reviews', {
      status: 'found', half: true, quotes: [whole(`${verified.store.count.toLocaleString('en')} store reviews on ${via(verified.store)}`)],
      note: 'Store reviews, not this product (half points).',
    });
  } else if (verified.status === 'unreadable' || verified.unreadable.length || REVIEW_APPS.test(html)) {
    const name = verified.unreadable.join(', ') || 'a review app';
    found.set('reviews', { status: 'maybe', quotes: [], note: `Reviews come from ${name}; not read here — check them on the platform.` });
  } else {
    found.set('reviews', { status: 'missing', quotes: [], note: 'No review platform found. Stars or counts written on the page are listed under claims, not counted.' });
  }

  set('studies', matchLines(lines, STUDIES));
  const blockquotes = [...content.html.matchAll(/<blockquote\b[^<>]*>([\s\S]{0,5000}?)<\/blockquote\s*>|<(\w+)[^<>]*class="[^"<>]*testimonial[^"<>]*"[^<>]*>([\s\S]{0,5000}?)<\/\2>/gi)]
    .map((m) => pageText(m[1] ?? m[3]).replace(/\n/g, ' '))
    .filter((l) => l.length >= 10)
    .map((l) => quoteOf(l, 0, Math.min(l.length, 60)));
  claimQuotes.push(...(blockquotes.length ? blockquotes : matchLines(lines, QUOTED)), ...matchLines(lines, AS_SEEN));
  set('certificates', matchLines(lines, CERTS));

  // Offer
  set('guarantee', matchLines(lines, GUARANTEE));
  const tiers = (opts.productJs?.variants ?? []).filter((v) => bundleQuantity(v.title) !== null);
  if (new Set(tiers.map((v) => bundleQuantity(v.title))).size >= 2) {
    set('bundles', tiers.map((v) => whole(`${v.title} — ${v.price.toFixed(2)} (store data)`)).map((q, i) => ({ text: q.text, match: tiers[i].title.slice(0, MAX_QUOTE) })));
  } else set('bundles', matchLines(lines, BUNDLES));
  const plans = opts.productJs?.subscriptions ?? [];
  if (plans.length) set('subscription', plans.map((p) => ({ text: `${p.label} — ${p.percent}% off (store data)`.slice(0, MAX_QUOTE), match: p.label.slice(0, 120) })));
  else set('subscription', matchLines(lines, SUBSCRIPTION));
  set('freebies', matchLines(lines, FREEBIES));

  // Urgency
  const pressure = lines
    .map((l) => URGENCY.exec(l) ?? PRESSURE_EXTRA.exec(l) ? matchLines([l], URGENCY.test(l) ? URGENCY : PRESSURE_EXTRA)[0] : null)
    .filter((q): q is Quote => q !== null);
  if (/(?:class|id)="[^"<>]*countdown/i.test(content.html)) pressure.push(whole('Countdown timer on the page'));
  for (const b of [...matchLines(bannerLines, URGENCY), ...matchLines(bannerLines, PRESSURE_EXTRA)]) {
    pressure.push({ text: `Site-wide banner: ${b.text}`.slice(0, MAX_QUOTE), match: b.match });
  }

  // Trust
  set('returns', matchLines(lines, RETURNS));
  set('payment', matchLines(lines, PAYMENT));
  const faqHeading = matchLines(lines, FAQ_HEADING);
  const questions = lines.filter((l) => l.length <= 200 && l.endsWith('?')).map((l) => whole(l));
  if (faqHeading.length || questions.length >= 3) set('faq', [...faqHeading, ...questions]);
  else if (/<(\w+)[^<>]*(?:class|id)="[^"<>]*(?:faq|accordion)[^"<>]*"[^<>]*>\s*<\/\1>/i.test(content.html)) {
    found.set('faq', { status: 'maybe', quotes: [], note: 'May be loaded later by the page — check it in your browser.' });
  }

  // Media
  const ldImages = new Set(imageUrls(ld?.image).map(normaliseImage));
  const pageImages = new Set(
    [...content.html.matchAll(/<img\b[^<>]*?\s(?:data-)?src\s*=\s*["']([^"']+)["']/gi)].map((m) => normaliseImage(m[1])),
  );
  const images = ldImages.size >= pageImages.size ? ldImages : pageImages;
  if (images.size >= 4) set('images', [whole(`${images.size} product images`)]);
  const video = content.html.match(VIDEO);
  if (video) set('video', [whole(`Video on the page (${video[0].replace(/[<\\/]/g, '')})`)]);

  const items: TeardownItem[] = TEARDOWN_ITEMS.map((def) => {
    const hit = found.get(def.id);
    let note = hit?.note ?? null;
    if (def.id === 'freebies') {
      const banner = matchLines(bannerLines, FREEBIES)[0];
      if (banner) note = `Site-wide banner (0 points): "${banner.text}"`;
    }
    return {
      ...def,
      status: hit?.status ?? 'missing',
      earned: hit?.status === 'found' ? (hit.half ? Math.round(def.points / 2) : def.points) : 0,
      quotes: (hit?.quotes ?? []).slice(0, MAX_QUOTES),
      note,
    };
  });

  const risky: RiskyHit[] = findClaims(text, { health: opts.health }).map((hit) => {
    const line = lines.find((l) => withoutDisclaimer(l).includes(hit.match));
    const quote = line ? quoteOf(line, withoutDisclaimer(line).indexOf(hit.match), hit.match.length) : whole(hit.match);
    return { id: hit.rule.id, level: hit.rule.level, why: hit.rule.why, quote };
  });
  const riskyPenalty = Math.min(MAX_PENALTY, risky.reduce((n, h) => n + (h.level === 'red' ? 5 : 2), 0));
  const earned = items.reduce((n, i) => n + i.earned, 0);

  const final = new URL(opts.finalUrl);
  const ldName = typeof ld?.name === 'string' ? decode(ld.name).trim() : '';
  const docTitle = html.match(/<title\b[^<>]*>([\s\S]*?)<\/title\s*>/i);
  return {
    url: opts.url,
    finalUrl: opts.finalUrl,
    pageKey: key,
    domain: final.hostname.toLowerCase().replace(/^www\./, ''),
    handle,
    title: ldName || headline || (docTitle ? pageText(docTitle[1]).replace(/\n/g, ' ') : '') || null,
    isProductPage: handle !== null || products.length > 0,
    items,
    risky,
    riskyPenalty,
    score: Math.max(0, Math.min(100, earned - riskyPenalty)),
    version: 2,
    claims: dedupeQuotes(claimQuotes),
    pressure: dedupeQuotes(pressure),
    reviewSource,
    inside: readInside(lines, opts.productJs, {
      descriptionLines: opts.productJs?.description ? pageText(opts.productJs.description).split(/\r?\n/) : undefined,
    }),
  };
}

const dedupeQuotes = (qs: Quote[]) => qs.filter((q, i) => qs.findIndex((o) => o.text === q.text) === i).slice(0, 12);

/** Without a read from the caller: a platform on the page counts as "not read here". */
function guessVerified(html: string): VerifiedReviews {
  const p = detectPlatforms(html);
  return { product: null, status: p.product || p.trustpilot ? 'unreadable' : 'none', store: null, unreadable: p.unreadable };
}

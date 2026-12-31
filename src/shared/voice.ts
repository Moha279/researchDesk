// Customer words: marks sentences as desire, pain, objection or result (Customer words spec).
// Word matching, not understanding: the page tells the user to check each line.
// Edit the phrases here. A phrase ending in "*" matches any word that starts with it.

export const VOICE_KINDS = ['desire', 'pain', 'objection', 'result'] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];

export const VOICE_LABELS: Record<VoiceKind, string> = {
  desire: 'Desire',
  pain: 'Pain',
  objection: 'Objection',
  result: 'Result',
};

export interface VoiceRule {
  id: string;
  kind: VoiceKind;
  lang: 'en' | 'de';
  pattern: RegExp;
  /** "Didn't work" and the like: the sentence is never also a Result. */
  negation?: boolean;
}

const PHRASES: Record<VoiceKind, Record<'en' | 'de', string[]>> = {
  desire: {
    en: [
      'i want', 'i wanted', 'i just want', 'all i want', 'i wish', 'i need', 'i needed', 'need something', 'want something',
      'looking for', 'searching for', 'trying to find', 'hoping', 'i hope', 'if only', 'would love', "i'd love", 'dream of',
      'anyone know', 'any recommendations', 'recommend something', 'is there anything',
      'wish it came in', 'wish it had', 'looking for something that', 'would buy again if',
    ],
    de: [
      'ich wünsche', 'wünsche mir', 'ich suche', 'suche etwas', 'hätte gern', 'hätte gerne', 'ich will', 'ich möchte',
      'ich brauche', 'ich hoffe', 'hoffentlich', 'wäre schön', 'kennt jemand', 'habt ihr tipps', 'hat jemand erfahrung', 'empfehlung*',
      'ich hätte gern eine', 'wünschte',
    ],
  },
  pain: {
    en: [
      'struggl*', 'suffer*', "can't sleep", 'cannot sleep', 'keeps scratching', 'scratching', 'limping', 'itching', 'itchy',
      'bloated', 'bloating', 'tired of', 'sick of', 'nothing works', 'nothing helps', 'embarrass*', 'worried', 'anxious',
      'anxiety', 'stressed', 'hurts', 'stiff', "can't walk", "won't stop", 'vomiting', 'diarrhea',
      'diarrhoea', 'constipat*', 'frustrat*', 'exhausted', 'desperate', 'losing hair', 'hot spots',
      'broke after', 'fell apart', 'runs small', 'runs large', 'looks cheap', 'poor quality', 'cheaply made', 'too tight',
    ],
    de: [
      'leidet', 'leide', 'juckt', 'juckreiz', 'ständig', 'schmerzen', 'schmerz', 'humpelt', 'kratzt sich', 'verzweifelt',
      'angst', 'blähungen', 'durchfall', 'erbricht', 'müde', 'nichts hilft', 'kann nicht schlafen', 'gestresst',
      'geht kaputt', 'ging kaputt', 'fällt klein aus', 'fällt groß aus', 'billig verarbeitet', 'schlechte qualität',
    ],
  },
  objection: {
    en: [
      'overpriced', 'pricey', 'not worth', 'waste of money', 'scam', 'side effects',
      "won't eat", "wouldn't eat", 'refuses', 'refused', 'skeptical', 'sceptical', 'not sure if', 'hard to give',
      'hates the taste', "doesn't like the taste", 'bad taste', 'tastes awful', 'smells bad', 'awful smell', 'too big',
      'returned it', 'shipping took', 'never arrived', 'gave up',
      'arrived damaged', 'not as pictured', 'not as described', 'customer service never', 'return process', 'took forever',
    ],
    de: [
      'frisst es nicht', 'frisst sie nicht', 'frisst er nicht', 'verweigert', 'abzocke', 'nebenwirkungen',
      'skeptisch', 'geld verschwendet', 'zurückgeschickt', 'schmeckt nicht', 'stinkt',
      'rücksendung', 'versand dauerte', 'kam beschädigt',
    ],
  },
  result: {
    en: [
      'finally', 'now he', 'now she', 'now they', 'now my', 'changed my life', 'game changer', 'game-changer',
      'works great', 'works wonders', 'it works', 'really works', 'worked', 'helped', 'it helps', 'so much better',
      'much better', 'runs again', 'sleeps through', 'noticed a difference', 'huge difference', 'highly recommend',
      "can't believe", 'back to his old self', 'back to her old self', 'love it', 'loves it', 'loves them', 'love these',
      // Customers say "cured"; the claim flag still warns not to copy that into an ad.
      'cured', 'completely gone', 'all gone', 'disappeared',
      'fits perfectly', 'great quality', 'exactly as described', 'worth every penny', 'well made', 'love the quality',
    ],
    de: [
      'endlich', 'seitdem', 'seit wir', 'viel besser', 'hat geholfen', 'hilft super', 'wirkt super', 'wieder fit', 'passt perfekt', 'top qualität',
      'sehr gute qualität', 'wie beschrieben',
      'begeistert', 'empfehle', 'kein juckreiz mehr', 'super zufrieden', 'geheilt', 'verschwunden', 'ist weg',
    ],
  },
};

const NEGATIONS: Record<'en' | 'de', string[]> = {
  en: [
    "didn't work", "doesn't work", 'did not work', 'does not work', "didn't help", "doesn't help", 'did not help',
    'no difference', 'no change', 'not working', "isn't working", 'stopped working', 'nothing worked', 'nothing helped',
    'never worked', 'never helped', "hasn't helped", "haven't helped", "didn't do anything", 'did nothing', 'does nothing', 'not worth', 'not well made', 'not great quality', 'not good quality',
    'not exactly as described', 'not as described', 'poorly made',
  ],
  de: [
    'nicht geholfen', 'hilft nicht', 'wirkt nicht', 'keine wirkung', 'kein unterschied', 'bringt nichts', 'nichts geholfen',
    'nichts gebracht', 'empfehle ich nicht', 'nicht zu empfehlen', 'nicht empfehlen', 'nicht weiterempfehlen',
  ],
};

// A letter or digit on either side means we're inside a longer word (works for umlauts, unlike \b).
const edge = (phrase: string) => {
  const prefix = phrase.endsWith('*');
  const body = (prefix ? phrase.slice(0, -1) : phrase).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${prefix ? '[\\p{L}]*' : '(?![\\p{L}\\p{N}])'}`, 'iu');
};

// Words that mean the opposite after "no", "not" or before "-free", so they need their own patterns.
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const rx = (s: string) => new RegExp(s, 'iu');
const guarded: VoiceRule[] = [
  { id: 'pain-en-pain', kind: 'pain', lang: 'en', pattern: rx(`${B}(?<!no )(?<!without )(?<!less )pain(?:ful)?${E}(?!-free)`) },
  { id: 'pain-de-sorgen', kind: 'pain', lang: 'de', pattern: rx(`${B}sorgen${E}(?! für)`) },
  { id: 'objection-en-expensive', kind: 'objection', lang: 'en', pattern: rx(`${B}(?<!not )(?<!not too )(?<!not that )(?:too )?expensive${E}`) },
  { id: 'objection-de-teuer', kind: 'objection', lang: 'de', pattern: rx(`${B}(?<!nicht )(?<!nicht zu )(?<!nicht so )(?:zu )?teuer${E}`) },
  { id: 'result-en-no-more', kind: 'result', lang: 'en', pattern: rx(`${B}no more${E}(?! than)`) },
];

const dynamicResults: VoiceRule[] = [
  { id: 'result-en-after-time', kind: 'result', lang: 'en', pattern: /(?<![\p{L}\p{N}])(?:after|within) (?:\d+|a few|two|three) (?:days?|weeks?|months?)(?![\p{L}])/iu },
  { id: 'result-de-after-time', kind: 'result', lang: 'de', pattern: /(?<![\p{L}\p{N}])nach (?:\d+|zwei|drei|ein paar) (?:tagen|wochen|monaten)(?![\p{L}])/iu },
];

export const VOICE_RULES: VoiceRule[] = [
  ...(['desire', 'pain', 'objection', 'result'] as const).flatMap((kind) =>
    (['en', 'de'] as const).flatMap((lang) =>
      PHRASES[kind][lang].map((p) => ({ id: `${kind}-${lang}-${p}`, kind, lang, pattern: edge(p) })),
    ),
  ),
  ...(['en', 'de'] as const).flatMap((lang) =>
    NEGATIONS[lang].map((p) => ({ id: `objection-${lang}-${p}`, kind: 'objection' as const, lang, pattern: edge(p), negation: true })),
  ),
  ...guarded,
  ...dynamicResults,
];

// "Sarah from Leeds -", "Mike R. -" or "John:" at the start of a line is a name. German capitalises
// every noun, so "Unser Hund -" or "Fazit:" are not: a dash needs "from <Place>" or an initial,
// and a colon must not follow a word from this list.
const NAME_WORDS = String.raw`\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,2}`;
const FROM_PLACE = String.raw`\s+from\s+\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)?`;
const NAME_FROM = new RegExp(String.raw`^\s*${NAME_WORDS}${FROM_PLACE}\s*(?::|\s[-–—]\s)\s*`, 'u');
const NAME_INITIAL = new RegExp(String.raw`^\s*(?=[^-–—:]*\b\p{Lu}\.)${NAME_WORDS}\s+[-–—]\s+`, 'u');
const NAME_COLON = new RegExp(String.raw`^\s*(${NAME_WORDS}):\s*`, 'u');
const NOT_NAMES = new Set(
  (
    'fazit update edit note tip tipp info wichtig achtung ergebnis result summary verdict overall honestly pros cons preis price ' +
    'der die das ein eine mein meine unser unsere my our the this'
  ).split(' '),
);

function stripLeadingName(s: string): string {
  if (NAME_FROM.test(s)) return s.replace(NAME_FROM, '');
  if (NAME_INITIAL.test(s)) return s.replace(NAME_INITIAL, '');
  const colon = NAME_COLON.exec(s);
  if (colon && !NOT_NAMES.has(colon[1].split(/\s+/)[0].toLowerCase())) return s.slice(colon[0].length);
  return s;
}

/** Removes e-mails, @handles, links and a leading "Name:" / "Sarah from Leeds -". */
export function cleanSentence(s: string): string {
  const withoutContacts = s
    .normalize('NFC')
    .replace(/\S+@\S+\.\S+/g, ' ')
    .replace(/(^|\s)@[\p{L}\p{N}_.]+/gu, ' ')
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, ' ');
  return stripLeadingName(withoutContacts).replace(/\s+/g, ' ').trim();
}

/** Pieces longer than a quote can hold are cut at a space. */
const MAX_PIECE = 5000;
function cutLong(piece: string): string[] {
  const parts: string[] = [];
  let rest = piece;
  while (rest.length > MAX_PIECE) {
    const at = rest.lastIndexOf(' ', MAX_PIECE);
    const cut = at > MAX_PIECE / 2 ? at : MAX_PIECE;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const BULLET = /^\s*(?:[•*·–-]|\d+[.)])\s+/;
const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Lines, then sentences; each cleaned. Pieces under 3 words are counted as too short. */
export function splitSentences(text: string): { sentences: string[]; tooShort: number } {
  const sentences: string[] = [];
  let tooShort = 0;
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = cleanSentence(raw.replace(BULLET, ''));
    if (!line) continue;
    for (const piece of line.split(/(?<=[.!?])\s+(?=[\p{Lu}])/u).flatMap(cutLong)) {
      const s = piece.trim();
      if (!s) continue;
      if (wordCount(s) < 3) tooShort++;
      else sentences.push(s);
    }
  }
  return { sentences, tooShort };
}

export interface MarkedSentence {
  text: string;
  kinds: VoiceKind[];
  /** The phrases that matched, for highlighting. */
  matches: string[];
}

export function markSentence(text: string): MarkedSentence {
  const found = new Set<VoiceKind>();
  const matches: string[] = [];
  let negated = false;
  for (const rule of VOICE_RULES) {
    const m = rule.pattern.exec(text);
    if (!m) continue;
    found.add(rule.kind);
    matches.push(m[0]);
    if (rule.negation) negated = true;
  }
  if (negated) found.delete('result');
  return { text, kinds: VOICE_KINDS.filter((k) => found.has(k)), matches: [...new Set(matches)] };
}

export function markText(text: string): { sentences: MarkedSentence[]; tooShort: number } {
  const { sentences, tooShort } = splitSentences(text);
  return { sentences: sentences.map(markSentence), tooShort };
}

/** Compares quotes: case, spaces and punctuation at the ends don't matter. */
export function quoteKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
}

export interface SampleReviewPack {
  id: string;
  label: string;
  topic: string;
  text: string;
}

/** Synthetic review batches for beginners to test Desire/Pain/Objection/Result auto-marking cleanly offline. */
export const SAMPLE_REVIEW_PACKS: SampleReviewPack[] = [
  {
    id: 'sleep-supplement',
    label: 'Sleep Supplement Reviews',
    topic: 'magnesium sleep capsules',
    text: [
      'I just want to sleep through the night without waking up at three in the morning.',
      'Honestly I feel exhausted before noon and tired of staring at the ceiling.',
      'Previous gummies tasted awful and felt like a waste of money.',
      'I was skeptical at first because the bottle looked pricey compared to plain store magnesium.',
      'Didn\'t work on night one, which almost made me stop too soon.',
      'After two weeks I noticed a huge difference and finally wake up calm.',
      'Worth every penny when you start morning errands feeling rested again.',
    ].join('\n'),
  },
  {
    id: 'pet-joints',
    label: 'Dog Joint Chews Reviews',
    topic: 'senior dog joint chews',
    text: [
      'Looking for something gentle for my senior lab\'s stiff morning walks.',
      'My dog was limping after five minutes in the yard and struggled on our porch steps.',
      'He normally refuses hard tablets, and I was not sure if chews would sit well.',
      'Other tubs arrived with a strong fish smell and felt overpriced for what was inside.',
      'After three weeks he runs again by the fence and sleeps through the night.',
      'Now my nine-year-old retriever meets us at the door every morning.',
      'Highly recommend mixing one soft chew into breakfast.',
    ].join('\n'),
  },
];

// Which sites in the Tranco list belong to a word list on the Discover page (spec: Rules).

export type Market = 'com' | 'uk' | 'de' | 'ca' | 'au' | 'nz' | 'other';

// Longest first, so "co.uk" wins over "uk".
const ENDINGS: [string, Market][] = (
  [
    ['co.uk', 'uk'], ['org.uk', 'uk'], ['uk', 'uk'],
    ['de', 'de'],
    ['ca', 'ca'],
    ['com.au', 'au'], ['net.au', 'au'], ['org.au', 'au'], ['au', 'au'],
    ['co.nz', 'nz'], ['net.nz', 'nz'], ['org.nz', 'nz'], ['nz', 'nz'],
    ['com', 'com'], ['net', 'other'], ['org', 'other'], ['shop', 'other'], ['store', 'other'], ['io', 'other'], ['co', 'other'],
  ] as [string, Market][]
).sort((a, b) => b[0].length - a[0].length);

/** "calmpaws.co.uk" → name "calmpaws", ending "co.uk", market "uk". The market is only a guess. */
const ENDING_MARKETS = new Map(ENDINGS);

export function splitDomain(domain: string): { name: string; ending: string; market: Market } {
  // Runs for a million domains per scan, so it looks up the last two labels instead of testing every ending.
  const d = domain.toLowerCase();
  const last = d.lastIndexOf('.');
  if (last <= 0) return { name: d, ending: '', market: 'other' };
  const prev = d.lastIndexOf('.', last - 1);
  if (prev > 0) {
    const two = d.slice(prev + 1);
    const market = ENDING_MARKETS.get(two);
    if (market) return { name: d.slice(0, prev), ending: two, market };
  }
  const one = d.slice(last + 1);
  return { name: d.slice(0, last), ending: one, market: ENDING_MARKETS.get(one) ?? 'other' };
}

/** Comma-separated words from a text box, cleaned. Throws a readable error for words under 3 letters. */
export function parseWords(text: string): string[] {
  const words = [...new Set(text.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean))];
  const short = words.find((w) => w.length < 3);
  if (short) throw new Error(`Each word needs at least 3 letters: "${short}".`);
  return words;
}

/**
 * The word a site name matches, or null. Skip words match anywhere and win. Words of 4+ letters
 * match anywhere; 3-letter words only at the start or end of the name or of a "-" part (plural s allowed).
 */
export function matchWord(name: string, words: string[], skip: string[]): string | null {
  // Called for every site in a million-site list, so the cheap word test runs first and skip words only on a hit.
  let parts: string[] | null = null;
  for (const w of words) {
    let hit: boolean;
    if (w.length >= 4) {
      hit = name.includes(w);
    } else {
      const edge = (p: string) => p.startsWith(w) || p.endsWith(w) || p.endsWith(`${w}s`);
      hit = edge(name) || (name.includes('-') && name.includes(w) && (parts ??= name.split('-')).some(edge));
    }
    if (hit) return skip.some((s) => name.includes(s)) ? null : w;
  }
  return null;
}

/**
 * matchWord for one list, with a combined pattern tried first: most sites match no word, and one
 * pattern test is much cheaper than testing each word.
 */
export function createMatcher(words: string[], skip: string[]): (name: string) => string | null {
  if (words.length === 0) return () => null;
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const long = words.filter((w) => w.length >= 4).map(esc);
  const short = words.filter((w) => w.length < 4).map(esc);
  const parts: string[] = [];
  if (long.length) parts.push(`(?:${long.join('|')})`);
  if (short.length) parts.push(`(?:^|-)(?:${short.join('|')})`, `(?:${short.join('|')})s?(?:-|$)`);
  const maybe = new RegExp(parts.join('|'));
  return (name) => (maybe.test(name) ? matchWord(name, words, skip) : null);
}

export const DEFAULT_LISTS: { name: string; words: string[]; skip: string[] }[] = [
  // Tuned on the real Tranco list (2026-10-20): "cat", "hund", "vita", "gut" and "omega" matched mostly
  // unrelated sites (the .cat ending, thunder, vital, gutenberg, watches), so longer words replace them.
  {
    name: 'Pets',
    words: ['dog', 'pup', 'paw', 'pet', 'pets', 'kitty', 'kitten', 'katze', 'katzen', 'hunde', 'canine', 'meow', 'woof', 'petfood', 'petshop', 'catfood', 'catlitter'],
    skip: [
      'thunder', 'neopets', 'marapets', 'starpets', 'dogdrip', 'sherdog', 'dogpile', 'ddog', 'macpaw', 'pawn', 'npaw', 'pawoo',
      'petit', 'petro', 'petal', 'peta', 'petr', 'petition', 'pawchive', 'pawwalls', 'competition', 'carpet', 'peter', 'compet',
      'pupil', 'puppet', 'dogecoin', 'doge', 'watchdog', 'datadog', 'hotdog', 'underdog', 'topdog', 'seadog', 'petsk', 'snippet',
      'popup', 'petzl', 'brewdog', 'hentai', 'petpooja', 'trumpet', 'limpet', 'meowconnect', 'meow-network',
    ],
  },
  {
    name: 'Supplements',
    words: [
      'vitamin', 'supplement', 'nutrition', 'nutri', 'collagen', 'probiotic', 'gummies', 'gummy', 'protein', 'creatine',
      'magnesium', 'ashwagandha', 'omega3', 'fishoil', 'multivitamin', 'wellness', 'guthealth', 'electrolyte', 'superfood',
    ],
    skip: [
      'proteinatlas', 'nutritionfacts', 'gummybear', 'gummydrop', 'wellnessmama', 'wellnessliving', 'mywellness', 'nutrislice',
      'nutritionvalue', 'nutritionjournal', 'nutrium', 'nutritionix',
    ],
  },
];

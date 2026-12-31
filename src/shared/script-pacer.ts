// Playbook VSL & Kling AI Clip Script Pacer (2.5 words/sec rule).

import { findClaims, type ClaimHit } from './claims.ts';

export type PacerMode = 'vsl' | 'kling';

export interface ScriptTemplate {
  id: string;
  label: string;
  mode: PacerMode;
  text: string;
}

export const SCRIPT_TEMPLATES: ScriptTemplate[] = [
  {
    id: 'ugc-problem',
    label: 'Everyday problem ad (30s)',
    mode: 'vsl',
    text: [
      'Waking up exhausted at three in the morning?',
      'Most night formulas hit your head fast then fade.',
      'Your body actually needs steady calming minerals until sunrise.',
      'Instead of heavy sedation you get gentle nervous support.',
      'Two clean evening capsules dissolve tension without morning grogginess.',
      'Thousands made this part of their nightly unwind ritual.',
      'Tap below and try your first thirty-night bottle today.',
    ].join('\n'),
  },
  {
    id: 'vsl-mechanism',
    label: 'How-it-works video (45s)',
    mode: 'vsl',
    text: [
      'Still counting hours while waiting for real deep rest?',
      'Ordinary bedtime blends only numb surface noise briefly.',
      'Once midnight passes stress signals bounce straight back.',
      'That is why our team studied mineral absorption rates.',
      'Chelated magnesium pairs with calming amino botanicals smoothly.',
      'Together they quiet evening restlessness through every deep cycle.',
      'Zero synthetic binders zero harsh habit forming fillers.',
      'Just two smooth capsules thirty minutes before turning lights down.',
      'Protected by our full sixty-day money back promise.',
      'Claim your starter bundle below while bottles stay stocked.',
    ].join('\n'),
  },
  {
    id: 'kling-broll',
    label: 'AI video scenes (28s)',
    mode: 'kling',
    text: [
      'Close up of a tired woman checking her glowing bedside clock at three in the dark room.',
      'Macro shot of golden calming mineral powder swirling slowly inside a clear glass of warm herbal water.',
      'Warm morning sunlight streaming over linen sheets as she stretches smiling peacefully with bright rested eyes.',
      'Minimal studio product shot on clean stone beside fresh chamomile flowers and soft evening candle glow.',
    ].join('\n'),
  },
];

export const DEFAULT_SCRIPT_TEXT = SCRIPT_TEMPLATES[0]!.text;

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function underThousandToWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) {
    const ten = TENS[Math.floor(n / 10)];
    const rem = n % 10;
    parts.push(rem > 0 ? `${ten}-${ONES[rem]}` : ten);
  } else if (n > 0 || parts.length === 0) {
    parts.push(ONES[n]!);
  }
  return parts.join(' ');
}

/** Spell integers 0..999,999 into clean ElevenLabs voiceover English words. */
export function numberToEnglishWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1_000_000) return String(n);
  if (n === 0) return 'zero';
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands === 0) return underThousandToWords(rest);
  if (rest === 0) return `${underThousandToWords(thousands)} thousand`;
  return `${underThousandToWords(thousands)} thousand ${underThousandToWords(rest)}`;
}

const digitsToWords = (digits: string): string =>
  digits
    .split('')
    .map((d) => ONES[Number(d)] ?? d)
    .join(' ');

const NUMBER_TOKEN_SOURCE =
  '(https?:\\/\\/\\S+)|(?:\\$(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)\\b|(?<![A-Za-z]-)\\b(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)\\b(%?))';

function transformScriptNumbers(text: string): { text: string; matches: string[] } {
  const matches: string[] = [];
  const out = text.replace(
    new RegExp(NUMBER_TOKEN_SOURCE, 'g'),
    (full, url: string | undefined, currencyRaw: string | undefined, plainRaw: string | undefined, pct: string | undefined) => {
      if (url) return full;
      const raw = currencyRaw ?? plainRaw;
      if (!raw) return full;
      const cleanRaw = raw.replaceAll(',', '');
      const [intStr, decStr] = cleanRaw.split('.');
      const intVal = Number.parseInt(intStr!, 10);
      if (!Number.isFinite(intVal) || intVal < 0 || intVal >= 1_000_000) return full;

      matches.push(raw);
      const intWords = numberToEnglishWords(intVal);

      if (currencyRaw !== undefined) {
        const dollarUnit = intVal === 1 ? 'dollar' : 'dollars';
        if (decStr === undefined) return `${intWords} ${dollarUnit}`;
        if (decStr.length === 2) {
          const cents = Number.parseInt(decStr, 10);
          if (cents === 0) return `${intWords} ${dollarUnit}`;
          const centUnit = cents === 1 ? 'cent' : 'cents';
          return `${intWords} ${dollarUnit} and ${numberToEnglishWords(cents)} ${centUnit}`;
        }
        return `${intWords} point ${digitsToWords(decStr)} dollars`;
      }

      const suffix = pct ? ' percent' : '';
      if (decStr !== undefined) return `${intWords} point ${digitsToWords(decStr)}${suffix}`;
      return `${intWords}${suffix}`;
    },
  );
  return { text: out, matches };
}

/**
 * Replace standalone digits, comma-grouped numbers, prices ($39.95), and percentages (30%)
 * with ElevenLabs-friendly words while leaving URLs, hyphenated compound tags (GLP-1), and >=1M intact.
 */
export function spellOutNumbersInScript(text: string): { text: string; replacements: number } {
  const res = transformScriptNumbers(text);
  return { text: res.text, replacements: res.matches.length };
}

/** Export cumulative scene-by-scene shotlist with pacing warnings for editors and AI tools. */
export function formatShotlistMarkdown(paced: PacedScriptResult): string {
  if (paced.beats.length === 0) {
    return 'No script beats yet — paste one scene per line in Time a script.';
  }
  const modeLabel = paced.mode === 'kling' ? `Kling AI (<=${paced.maxBeatSeconds}s)` : `VSL Cuts (<=${paced.maxBeatSeconds}s)`;
  const rows = paced.beats.map((b) => {
    const status = b.tooLong ? `SPLIT >${paced.maxBeatSeconds}s` : 'OK';
    return `${b.index}. [${b.startSeconds.toFixed(1)}s–${b.endSeconds.toFixed(1)}s · ${b.words}w · ${status}] ${b.text}`;
  });
  const ttsStatus = paced.unspelledNumbers.length > 0 ? `Digits left: ${paced.unspelledNumbers.join(', ')}` : 'TTS numbers clean';
  const claimStatus = paced.claims.length > 0 ? `${paced.claims.length} claim flag(s)` : '0 claim flags';
  return [
    `# Script Shotlist (${modeLabel})`,
    `Total: ${paced.totalWords} words · ~${paced.totalSeconds}s (${WORDS_PER_SECOND} w/s) · ${ttsStatus} · ${claimStatus}`,
    '',
    ...rows,
  ].join('\n');
}

export interface ScriptBeat {
  index: number;
  text: string;
  words: number;
  seconds: number;
  startSeconds: number;
  endSeconds: number;
  tooLong: boolean;
  numbers: string[];
}

export interface PacedScriptResult {
  mode: PacerMode;
  maxBeatSeconds: number;
  recommendedSeconds: number;
  totalWords: number;
  totalSeconds: number;
  beats: ScriptBeat[];
  unspelledNumbers: string[];
  claims: ClaimHit[];
  summary: string;
}

export const WORDS_PER_SECOND = 2.5;

export function paceScript(scriptText: string, mode: PacerMode = 'vsl'): PacedScriptResult {
  const maxBeatSeconds = mode === 'kling' ? 10 : 5;
  const recommendedSeconds = mode === 'kling' ? 7 : 4;
  const lines = scriptText
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const allNumbers: string[] = [];
  let cursor = 0;
  const beats: ScriptBeat[] = lines.map((text, idx) => {
    const wordsList = text.split(/\s+/).filter(Boolean);
    const words = wordsList.length;
    const seconds = Number((words / WORDS_PER_SECOND).toFixed(1));
    const startSeconds = cursor;
    const endSeconds = Number((startSeconds + seconds).toFixed(1));
    cursor = endSeconds;
    const numbers = transformScriptNumbers(text).matches;
    for (const n of numbers) allNumbers.push(n);
    return {
      index: idx + 1,
      text,
      words,
      seconds,
      startSeconds,
      endSeconds,
      tooLong: seconds > maxBeatSeconds,
      numbers,
    };
  });

  const totalWords = beats.reduce((s, b) => s + b.words, 0);
  const totalSeconds = Number((totalWords / WORDS_PER_SECOND).toFixed(1));
  const overCount = beats.filter((b) => b.tooLong).length;
  const unspelledNumbers = [...new Set(allNumbers)];
  const claims = findClaims(scriptText, { health: true });

  const summary =
    beats.length === 0
      ? 'Paste your script (1 scene per line) to check 2.5 words/sec timing and risky words.'
      : overCount > 0
        ? `${totalSeconds}s total (${totalWords} words). Split ${overCount} line(s) over ${maxBeatSeconds}s${mode === 'kling' ? ' (aim for ~7s per AI clip)' : ''}.`
        : `${totalSeconds}s total (${totalWords} words). All ${beats.length} line(s) fit under ${maxBeatSeconds}s.`;

  return {
    mode,
    maxBeatSeconds,
    recommendedSeconds,
    totalWords,
    totalSeconds,
    beats,
    unspelledNumbers,
    claims,
    summary,
  };
}

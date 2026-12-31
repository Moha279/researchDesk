import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSentence, markSentence, markText, quoteKey, splitSentences, VOICE_KINDS } from '../src/shared/voice.ts';

test('splits lines and sentences and counts short lines', () => {
  const r = splitSentences('Love it!\r\nMy dog was limping for months. Now he runs again.\n• ok');
  assert.deepEqual(r.sentences, ['My dog was limping for months.', 'Now he runs again.']);
  assert.equal(r.tooShort, 2);
});

test('bullets, numbering and emoji do not lose sentences', () => {
  const r = splitSentences('1. My cat refuses the chews 😿\n- She keeps scratching her ears\n* "Finally a food he likes!" Bought it twice.');
  assert.deepEqual(r.sentences, ['My cat refuses the chews 😿', 'She keeps scratching her ears', '"Finally a food he likes!" Bought it twice.']);
});

test('marks each kind in English', () => {
  assert.deepEqual(markSentence('I just want my dog to sleep through the night').kinds, ['desire']);
  assert.deepEqual(markSentence('She keeps scratching all day').kinds, ['pain']);
  assert.deepEqual(markSentence('Way too expensive for a small tub').kinds, ['objection']);
  assert.ok(markSentence('Finally no more itching after 2 weeks').kinds.includes('result'));
});

test('marks each kind in German, any case', () => {
  assert.ok(markSentence('Ich suche etwas gegen Gelenkschmerzen').kinds.includes('desire'));
  assert.ok(markSentence('Mein Hund leidet seit Jahren').kinds.includes('pain'));
  assert.ok(markSentence('Er frisst es nicht, ZU TEUER').kinds.includes('objection'));
  assert.ok(markSentence('Endlich schläft sie wieder durch').kinds.includes('result'));
});

test('negation counts as objection, not result', () => {
  assert.deepEqual(markSentence("It doesn't work for my cat").kinds, ['objection']);
  assert.deepEqual(markSentence('Hat leider nicht geholfen').kinds, ['objection']);
  assert.ok(markSentence('No more itching since we switched').kinds.includes('result'));
});

test('two kinds on one sentence', () => {
  assert.deepEqual(markSentence('My dog was limping, now he runs again').kinds, ['pain', 'result']);
});

test('matched phrases are returned for highlighting', () => {
  const m = markSentence('She keeps scratching all day');
  assert.ok(m.matches.some((x) => /keeps scratching/i.test(x)));
});

test('cleans names, handles, e-mails and links', () => {
  assert.equal(cleanSentence('Sarah from Leeds - my cat loves it @sarahcats https://t.co/abc sarah@x.com'), 'my cat loves it');
  assert.equal(cleanSentence('John: works great'), 'works great');
  assert.equal(cleanSentence('it works - honestly'), 'it works - honestly');
  assert.equal(cleanSentence('see www.example.com for more info'), 'see for more info');
});

test('markText counts and marks every sentence', () => {
  const r = markText('I wish there was a chew he would eat.\nWay too expensive.\nok');
  assert.equal(r.sentences.length, 2);
  assert.deepEqual(r.sentences.map((s) => s.kinds), [['desire'], ['objection']]);
  assert.equal(r.tooShort, 1);
});

test('quoteKey ignores case, spaces and end punctuation', () => {
  assert.equal(quoteKey('  Works GREAT!! '), quoteKey('works   great'));
  assert.notEqual(quoteKey('works great'), quoteKey('works'));
});

test('customers saying it cured or it is gone count as a result', () => {
  assert.ok(markSentence('This cured his arthritis completely').kinds.includes('result'));
  assert.ok(markSentence('The itching completely disappeared').kinds.includes('result'));
  assert.ok(markSentence('Der Juckreiz ist verschwunden').kinds.includes('result'));
});

test('"nothing worked" and "would not recommend" are objections, not results', () => {
  for (const s of [
    'We tried five brands and nothing worked for him',
    'It never helped at all',
    "Hasn't helped with the itching",
    "Honestly it didn't do anything",
    'Empfehle ich nicht weiter',
    'Hat leider nichts gebracht',
    'Nicht zu empfehlen, schade',
  ]) {
    const kinds = markSentence(s).kinds;
    assert.ok(kinds.includes('objection'), s);
    assert.ok(!kinds.includes('result'), s);
  }
});

test('"no pain", "pain-free" and "not expensive" are read the right way round', () => {
  assert.ok(!markSentence('He is pain-free for the first time in years').kinds.includes('pain'));
  assert.ok(!markSentence('No pain when he jumps now').kinds.includes('pain'));
  assert.ok(!markSentence('Not expensive at all for what you get').kinds.includes('objection'));
  assert.ok(!markSentence('Gar nicht teuer für die Menge').kinds.includes('objection'));
  assert.ok(!markSentence('Die Tabletten sorgen für gesunde Gelenke').kinds.includes('pain'));
  assert.ok(!markSentence('Give no more than two a day').kinds.includes('result'));
});

test('a leading word before a colon or dash is kept unless it looks like a name', () => {
  assert.equal(cleanSentence('Fazit: zu teuer für die Menge'), 'Fazit: zu teuer für die Menge');
  assert.equal(cleanSentence('Unser Hund - leidet seit Jahren'), 'Unser Hund - leidet seit Jahren');
  assert.equal(cleanSentence('Honestly - it works great'), 'Honestly - it works great');
  assert.equal(cleanSentence('Mike R. - my lab runs again every morning'), 'my lab runs again every morning');
  assert.equal(cleanSentence('Anna: the chews work'), 'the chews work');
});

test('decomposed umlauts match too', () => {
  assert.ok(markText('Mein Hund kratzt sich ständig am Ohr').sentences[0].kinds.includes('pain'));
});

test('one very long piece is cut into parts a quote can hold', () => {
  const long = Array.from({ length: 2000 }, () => 'word').join(' ') + ' finally';
  const { sentences } = splitSentences(long);
  assert.ok(sentences.length >= 2);
  assert.ok(sentences.every((s) => s.length <= 5000));
});

test('general phrases work outside health and pets', () => {
  const kinds = (s: string) => markSentence(s).kinds;
  assert.ok(kinds('It broke after two weeks').includes('pain'));
  assert.ok(kinds('Runs small, order a size up').includes('pain'));
  assert.ok(kinds('Arrived damaged and late').includes('objection'));
  assert.ok(kinds('Shipping took forever to arrive').includes('objection'));
  assert.ok(kinds('Fits perfectly and great quality').includes('result'));
  assert.ok(kinds('Not worth every penny honestly').includes('objection'));
  assert.ok(!kinds('Not worth every penny honestly').includes('result'));
  assert.ok(kinds('Worth every penny for sure').includes('result'));
  assert.ok(kinds('Der Schuh fällt klein aus').includes('pain'));
  assert.ok(kinds('Passt perfekt und sieht toll aus').includes('result'));
  assert.ok(kinds('Wish it came in black too').includes('desire'));
});

test('negated quality phrases are objections, not results', () => {
  for (const s of ['Not well made, fell apart in a week', 'It is not great quality but okay', 'Not exactly as described, sadly']) {
    const kinds = markSentence(s).kinds;
    assert.ok(!kinds.includes('result'), s);
    assert.ok(kinds.includes('objection'), s);
  }
});

test('SAMPLE_REVIEW_PACKS provide 2 ready-to-mark packs covering all 4 voice kinds cleanly', async () => {
  const { SAMPLE_REVIEW_PACKS } = await import('../src/shared/voice.ts');
  assert.deepEqual(
    SAMPLE_REVIEW_PACKS.map((p) => p.id),
    ['sleep-supplement', 'pet-joints'],
  );
  for (const pack of SAMPLE_REVIEW_PACKS) {
    assert.ok(pack.label.trim() && pack.topic.trim() && pack.text.trim(), pack.id);
    const res = markText(pack.text);
    assert.equal(res.tooShort, 0, `${pack.id} had tooShort lines`);
    assert.ok(res.sentences.length >= 6, `${pack.id} expected >= 6 sentences`);
    for (const kind of VOICE_KINDS) {
      assert.ok(
        res.sentences.some((s) => s.kinds.includes(kind)),
        `${pack.id} missing voice kind "${kind}"`,
      );
    }
  }
});

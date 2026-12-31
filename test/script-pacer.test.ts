import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShotlistMarkdown,
  paceScript,
  SCRIPT_TEMPLATES,
  spellOutNumbersInScript,
} from '../src/shared/script-pacer.ts';

test('paceScript computes 2.5 wps pacing, flags long Kling/VSL beats, digits, and claims', () => {
  // Line 1: 5 words -> 2.0s (OK)
  // Line 2: 20 words + digits "30" -> 8.0s (>5s VSL flag, <=10s Kling OK, digit warning)
  // Line 3: 30 words + "cures" -> 12.0s (>10s Kling flag, red claim flag)
  const script = [
    'Five words on screen now.',
    'This second beat has twenty words and mentions 30 nights so the voiceover model needs numbers written out as words.',
    'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven twenty-eight cures twenty-nine.',
  ].join('\n');

  const vsl = paceScript(script, 'vsl');
  assert.equal(vsl.beats.length, 3);
  assert.equal(vsl.beats[0].tooLong, false);
  assert.equal(vsl.beats[1].tooLong, true);
  assert.equal(vsl.beats[2].tooLong, true);
  assert.deepEqual(vsl.unspelledNumbers, ['30']);
  assert.ok(vsl.claims.some((c) => c.rule.id === 'cure'));

  const kling = paceScript(script, 'kling');
  assert.equal(kling.beats[1].tooLong, false); // 8s <= 10s Kling limit
  assert.equal(kling.beats[2].tooLong, true); // 12s > 10s Kling limit
});

test('SCRIPT_TEMPLATES provide 3 clean, claim-free, digit-free playbook scripts within beat limits', () => {
  assert.deepEqual(
    SCRIPT_TEMPLATES.map((t) => t.id),
    ['ugc-problem', 'vsl-mechanism', 'kling-broll'],
  );
  for (const tpl of SCRIPT_TEMPLATES) {
    const res = paceScript(tpl.text, tpl.mode);
    assert.ok(res.beats.length >= 4, `${tpl.id} should have >= 4 beats`);
    assert.deepEqual(res.unspelledNumbers, [], `${tpl.id} should have 0 digits`);
    assert.deepEqual(res.claims, [], `${tpl.id} should have 0 banned claims`);
    assert.equal(
      res.beats.filter((b) => b.tooLong).length,
      0,
      `${tpl.id} beats should all fit ${res.maxBeatSeconds}s`,
    );
  }
});

test('spellOutNumbersInScript converts integers, currencies, percents, decimals, and skips URLs and >=1M', () => {
  assert.equal(spellOutNumbersInScript('0').text, 'zero');
  assert.equal(spellOutNumbersInScript('7').text, 'seven');
  assert.equal(spellOutNumbersInScript('19').text, 'nineteen');
  assert.equal(spellOutNumbersInScript('30').text, 'thirty');
  assert.equal(spellOutNumbersInScript('24').text, 'twenty-four');
  assert.equal(spellOutNumbersInScript('105').text, 'one hundred five');
  assert.equal(spellOutNumbersInScript('2500').text, 'two thousand five hundred');

  assert.equal(spellOutNumbersInScript('$1').text, 'one dollar');
  assert.equal(spellOutNumbersInScript('$39').text, 'thirty-nine dollars');
  assert.equal(spellOutNumbersInScript('$39.95').text, 'thirty-nine dollars and ninety-five cents');
  assert.equal(spellOutNumbersInScript('$39.00').text, 'thirty-nine dollars');
  assert.equal(spellOutNumbersInScript('$1.01').text, 'one dollar and one cent');

  assert.equal(spellOutNumbersInScript('30%').text, 'thirty percent');
  assert.equal(spellOutNumbersInScript('2.5%').text, 'two point five percent');
  assert.equal(spellOutNumbersInScript('3.5').text, 'three point five');
  assert.equal(spellOutNumbersInScript('3.05').text, 'three point zero five');

  assert.equal(spellOutNumbersInScript('30-day guarantee 24/7').text, 'thirty-day guarantee twenty-four/seven');

  const urlRes = spellOutNumbersInScript('Visit https://example.com/v2/30 with 1000000 fans and 14 capsules.');
  assert.equal(
    urlRes.text,
    'Visit https://example.com/v2/30 with 1000000 fans and fourteen capsules.',
  );
  assert.equal(urlRes.replacements, 1);

  const realistic = spellOutNumbersInScript('Try it for $39 today, save 30%, take 3.5 drops for 14 nights.');
  assert.equal(realistic.replacements, 4);
  assert.deepEqual(paceScript(realistic.text, 'vsl').unspelledNumbers, []);

  const grouped = spellOutNumbersInScript('Over 1,500 members paid $1,000 less and never tried GLP-1.');
  assert.equal(grouped.text, 'Over one thousand five hundred members paid one thousand dollars less and never tried GLP-1.');
  assert.equal(grouped.replacements, 2);

  const aligned = paceScript('Visit https://example.com/30 with 1,000,000 views and GLP-1 warning.', 'vsl');
  assert.deepEqual(aligned.unspelledNumbers, []);
  assert.ok(aligned.claims.some((c) => c.rule.id === 'glp1-rx'));
});

test('formatShotlistMarkdown includes cumulative timestamps, SPLIT markers, and empty-script prompt', () => {
  const empty = formatShotlistMarkdown(paceScript('', 'vsl'));
  assert.match(empty, /No script beats/i);

  const paced = paceScript(
    'Five words on screen now.\nOne two three four five six seven eight nine ten eleven twelve thirteen fourteen.',
    'vsl',
  );
  const md = formatShotlistMarkdown(paced);
  assert.match(md, /VSL Cuts/);
  assert.match(md, /19 words|19w/);
  assert.match(md, /0\.0s–2\.0s/);
  assert.match(md, /2\.0s–7\.6s/);
  assert.match(md, /SPLIT >5s/);
});

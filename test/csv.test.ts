import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/shared/csv.ts';

test('CSV quotes commas and quotes, and defuses spreadsheet formulas', () => {
  assert.equal(toCsv([['a,b', 1, null], ['=SUM(A1)', 'x"y', 2]]), '"a,b",1,\r\n"\'=SUM(A1)","x""y",2');
  assert.equal(toCsv([['+1 555', '-5', '@x', 'plain']]), "\"'+1 555\",\"'-5\",\"'@x\",plain");
  assert.equal(toCsv([['\t=1+1', '\r=1+1']]), "\"'\t=1+1\",\"'\r=1+1\"");
  assert.equal(toCsv([[-5, 0.25]]), '-5,0.25', 'numbers stay numbers');
});

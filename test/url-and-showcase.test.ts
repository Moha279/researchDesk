import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeHttpUrl, safeImageUrl } from '../src/web/url.ts';
import { calculateMargins } from '../src/shared/margins.ts';
import { restoreLibraryState } from '../src/shared/remembered-shapes.ts';

test('safeHttpUrl and safeImageUrl reject dangerous schemes and traversal paths', () => {
  assert.equal(safeHttpUrl('https://example.com/p'), 'https://example.com/p');
  assert.equal(safeHttpUrl('http://example.com/p'), 'http://example.com/p');
  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpUrl('vbscript:msgbox(1)'), null);
  assert.equal(safeHttpUrl(''), null);

  assert.equal(safeImageUrl('/uploads/abc-123.png'), '/uploads/abc-123.png');
  assert.equal(safeImageUrl('/uploads/..'), null);
  assert.equal(safeImageUrl('/uploads/../secret.png'), null);
  assert.equal(safeImageUrl('/uploads/evil.svg'), null);
  assert.equal(safeImageUrl('javascript:alert(1)'), null);
  assert.equal(safeImageUrl('data:image/svg+xml,<svg/>'), null);
  assert.equal(safeImageUrl('blob:http://127.0.0.1:5317/uuid'), null);
  assert.equal(safeImageUrl('blob:http://127.0.0.1:5317/uuid', { allowBlob: true }), 'blob:http://127.0.0.1:5317/uuid');
});

test('docs/site/main.js margin math matches src/shared/margins.ts on $39 / $8 / $5 and avoids keyEls innerHTML', () => {
  const js = readFileSync(new URL('../docs/site/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /keyEls\[i\]\.innerHTML/);
  const start = js.indexOf('const round2 =');
  const end = js.indexOf('const KEYS =');
  assert.ok(start > 0 && end > start, 'margin snippet bounds not found in docs/site/main.js');
  const snippet = js.slice(start, end);
  const run = new Function(`${snippet}\nreturn { FIXED, buildOptions, margins };`) as () => {
    FIXED: { shippingCharged: number; extraUnitShipping: number; feePercent: number; feeFixed: number; freeShippingOver: number };
    buildOptions: (price: number) => { label: string; quantity: number; price: number }[];
    margins: (price: number, unitCost: number, shippingCost: number) => {
      label: string;
      revenue: number;
      cogs: number;
      paymentFee: number;
      profit: number;
      marginPercent: number;
      breakEvenCpa: number;
      breakEvenRoas: number | null;
    }[];
  };
  const { FIXED, buildOptions, margins } = run();
  const siteRows = margins(39, 8, 5);
  const appRows = calculateMargins(
    buildOptions(39).map((o) => ({ ...o, kind: o.label.includes('Subscribe') ? 'subscription' : o.quantity > 1 ? 'bundle' : 'one-time' })),
    { unitCost: 8, shippingCost: 5, ...FIXED },
  );
  assert.equal(siteRows.length, appRows.length);
  for (let i = 0; i < siteRows.length; i++) {
    assert.equal(siteRows[i]!.revenue, appRows[i]!.revenue);
    assert.equal(siteRows[i]!.cogs, appRows[i]!.cogs);
    assert.equal(siteRows[i]!.paymentFee, appRows[i]!.paymentFee);
    assert.equal(siteRows[i]!.profit, appRows[i]!.profit);
    assert.equal(siteRows[i]!.marginPercent, appRows[i]!.marginPercent);
    assert.equal(siteRows[i]!.breakEvenRoas, appRows[i]!.breakEvenRoas);
  }
});

test('restoreLibraryState preserves momentum sort key', () => {
  const restored = restoreLibraryState(
    { filter: {}, sort: { key: 'momentum', desc: true } },
    { filter: {}, sort: { key: 'name', desc: false } },
  );
  assert.deepEqual(restored.sort, { key: 'momentum', desc: true });
});

test('useFocusTrap captures opener focus during render before useEffect so autoFocus cannot overwrite it', () => {
  const src = readFileSync(new URL('../src/web/focus-trap.ts', import.meta.url), 'utf8');
  const capturePos = src.indexOf('document.activeElement');
  const effectPos = src.indexOf('useEffect(');
  assert.ok(capturePos > 0 && effectPos > 0, 'expected opener capture and useEffect');
  assert.ok(capturePos < effectPos, 'opener activeElement must be captured before useEffect runs');
});

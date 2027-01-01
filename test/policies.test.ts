import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractPolicies, htmlToText } from '../src/shared/policies.ts';

const SHIP = 'https://shop.example/policies/shipping-policy';
const RET = 'https://shop.example/policies/refund-policy';
const HOME = 'https://shop.example/';
const ship = (text: string) => ({ url: SHIP, text, kind: 'shipping' as const });
const ret = (text: string) => ({ url: RET, text, kind: 'returns' as const });
const home = (text: string) => ({ url: HOME, text, kind: 'home' as const });

test('free shipping threshold, all orders and per market', () => {
  const a = extractPolicies([ship('Free shipping on orders over $50.')], []);
  assert.deepEqual(a.freeShipping.map((v) => v.value), [{ kind: 'over', amount: 50, currency: 'USD' }]);
  const b = extractPolicies([ship('We offer free shipping on all orders!')], []);
  assert.deepEqual(b.freeShipping.map((v) => v.value), [{ kind: 'all' }]);
  const c = extractPolicies([ship('Free UK delivery over £40, US orders over $50 ship free.')], []);
  assert.deepEqual(
    c.freeShipping.map((v) => [v.market, v.value]),
    [['UK', { kind: 'over', amount: 40, currency: 'GBP' }], ['US', { kind: 'over', amount: 50, currency: 'USD' }]],
  );
  assert.deepEqual(c.disagree, []);
});

test('German wording', () => {
  const f = extractPolicies(
    [
      ship('Versandkostenfrei ab 29,90 € innerhalb Deutschlands. Lieferzeit: 2–4 Werktage.'),
      ret('Rückgabe innerhalb von 30 Tagen. 30 Tage Geld-zurück-Garantie.'),
    ],
    [],
  );
  assert.deepEqual(f.freeShipping.map((v) => [v.market, v.value]), [['DE', { kind: 'over', amount: 29.9, currency: 'EUR' }]]);
  assert.deepEqual(f.delivery.map((v) => v.value), [{ minDays: 2, maxDays: 4, business: true, express: false }]);
  assert.deepEqual(f.returnDays.map((v) => v.value), [30]);
  assert.deepEqual(f.guaranteeDays.map((v) => v.value), [30]);
});

test('delivery picks the standard option and marks express', () => {
  const f = extractPolicies([ship('Standard shipping takes 3-5 business days. Express: 1-2 business days.')], []);
  assert.deepEqual(f.delivery.map((v) => v.value), [
    { minDays: 3, maxDays: 5, business: true, express: false },
    { minDays: 1, maxDays: 2, business: true, express: true },
  ]);
});

test('returns', () => {
  assert.deepEqual(extractPolicies([ret('You have 30 days to return your item.')], []).returnDays.map((v) => v.value), [30]);
  assert.deepEqual(
    extractPolicies([ret('Customers are responsible for return shipping costs.')], []).returnShipping.map((v) => v.value),
    ['customer'],
  );
  const free60 = extractPolicies([ret('Free returns within 60 days.')], []);
  assert.deepEqual(free60.returnDays.map((v) => v.value), [60]);
  assert.deepEqual(free60.returnShipping.map((v) => v.value), ['store']);
  const free = extractPolicies([ret('Free returns.')], []);
  assert.deepEqual(free.returnShipping.map((v) => v.value), ['store']);
  assert.deepEqual(free.returnDays, []);
});

test('guarantee', () => {
  const f = extractPolicies([ret('Try it risk-free with our 90-day money-back guarantee.')], []);
  assert.deepEqual(f.guaranteeDays.map((v) => v.value), [90]);
});

test('ships to: yes only when named or worldwide, no only on exclusion', () => {
  const named = extractPolicies([ship('We ship to the US and Canada.')], []).shipsTo;
  assert.equal(named.US.status, 'yes');
  assert.equal(named.CA.status, 'yes');
  assert.equal(named.UK.status, 'unknown');
  const only = extractPolicies([ship('We only ship to the US and Canada.')], []).shipsTo;
  assert.equal(only.UK.status, 'no');
  assert.equal(only.DE.status, 'no');
  assert.equal(only.US.status, 'yes');
  assert.equal(extractPolicies([ship('We do not ship to Australia.')], []).shipsTo.AU.status, 'no');
  const world = extractPolicies([ship('We ship worldwide.')], []).shipsTo;
  assert.ok(Object.values(world).every((s) => s.status === 'yes'));
  assert.equal(extractPolicies([ship('Wir liefern weltweit.')], []).shipsTo.NZ.status, 'yes');
});

test('pages disagree only within one market', () => {
  const f = extractPolicies([ship('Free shipping over $50.'), home('Free shipping over $75.')], []);
  assert.ok(f.disagree.includes('freeShipping'));
  const g = extractPolicies([ship('Free shipping over $50.'), home('Free shipping over $50!')], []);
  assert.deepEqual(g.disagree, []);
  assert.equal(g.freeShipping.length, 1, 'the same value twice is kept once');
});

test('welcome offer: wording, then pop-up app, then none', () => {
  const offer = extractPolicies([home('Get 10% off your first order when you sign up.')], ['Klaviyo']).welcome;
  assert.equal(offer.kind, 'offer');
  assert.match(offer.kind === 'offer' ? offer.text : '', /10% off your first order/);
  assert.deepEqual(extractPolicies([home('Shop our best sellers.')], ['Klaviyo']).welcome, { kind: 'app', apps: ['Klaviyo'] });
  assert.deepEqual(extractPolicies([home('Shop our best sellers.')], []).welcome, { kind: 'none' });
  assert.deepEqual(extractPolicies([ship('Get 10% off your first order.')], []).welcome, { kind: 'none' });
  assert.equal(extractPolicies([home('Sichere dir 15 % Willkommensrabatt auf deine erste Bestellung')], []).welcome.kind, 'offer');
});

test('numbers with separators', () => {
  const amount = (t: string) => {
    const v = extractPolicies([ship(t)], []).freeShipping[0]?.value;
    return v && v.kind === 'over' ? v.amount : null;
  };
  assert.equal(amount('Free shipping over €1.000'), 1000);
  assert.equal(amount('Free shipping on orders over $1,000.'), 1000);
  assert.equal(amount('Kostenloser Versand ab 29,90 €'), 29.9);
});

test('htmlToText drops menus and scripts', () => {
  const text = htmlToText('<nav>Free shipping over $10</nav><script>var x = "$5"</script><main><p>Free shipping over $50.</p><p>Returns &amp; refunds</p></main>');
  assert.ok(text.includes('$50'));
  assert.ok(!text.includes('$10'));
  assert.ok(!text.includes('$5"'));
  assert.ok(text.includes('Returns & refunds'));
});

test('sources are kept and short', () => {
  const long = `Free shipping on orders over $50. ${'This sentence goes on and on '.repeat(20)}`;
  const f = extractPolicies([ship(long), ret('You have 30 days to return your item.')], []);
  for (const v of [...f.freeShipping, ...f.returnDays]) {
    assert.ok(v.source.sentence.length <= 200);
    assert.ok([SHIP, RET].includes(v.source.url));
  }
});

// ---------- My store comparison ----------
import { comparePolicies } from '../src/shared/policies.ts';

const facts = (text: string) => extractPolicies([ship(text)], []);

test('middle value of competitors in dollars', () => {
  const mine = facts('Free shipping on orders over $60. You have 30 days to return your item.');
  const others = [
    facts('Free shipping on orders over $40. You have 14 days to return your item.'),
    facts('Free shipping on orders over €40.'),
    facts('We offer free shipping on all orders! You have 60 days to return your item.'),
  ];
  const lines = comparePolicies(mine, others[0], others, { EUR: 1, USD: 1.1 });
  const ship = lines.find((l) => l.fact === 'freeShipping')!;
  assert.deepEqual(ship, { fact: 'freeShipping', mine: 'over $60', thisShop: 'over $40', middle: 'over ≈ $40', stores: 3 });
  const ret = lines.find((l) => l.fact === 'returnDays')!;
  assert.deepEqual(ret, { fact: 'returnDays', mine: '30 days', thisShop: '14 days', middle: '37 days', stores: 2 });
});

test('facts nobody states are left out, and no rates means dollar stores only', () => {
  const mine = facts('Free shipping on orders over $60.');
  assert.deepEqual(comparePolicies(mine, null, [facts('Nothing to see here today.')], null), []);
  const lines = comparePolicies(mine, null, [facts('Free shipping on orders over €40.'), facts('Free shipping on orders over $50.')], null);
  assert.deepEqual(lines, [{ fact: 'freeShipping', mine: 'over $60', thisShop: null, middle: 'over ≈ $50', stores: 1 }]);
});

// ---------- text for Ask Claude ----------
import { policiesText } from '../src/shared/policies.ts';

test('policiesText lists six facts and the welcome offer with sources', () => {
  const f = extractPolicies(
    [ship('Free shipping on orders over $50. Orders arrive in 3-5 business days. We ship worldwide.'), ret('You have 30 days to return your item. Free returns. 60-day money-back guarantee.'), home('Get 10% off your first order.')],
    [],
  );
  const text = policiesText({ readAt: '2026-10-02T00:00:00.000Z', facts: f, pages: [], lastError: null, lastTryAt: '' }).join('\n');
  for (const label of ['Offer & policies', 'Free shipping: over $50', 'Delivery: 3–5 business days', 'Return window: 30 days', 'Return shipping: store pays', 'Money-back guarantee: 60 days', 'Ships to: US yes', 'Welcome offer:']) {
    assert.ok(text.includes(label), `${label} in:\n${text}`);
  }
  assert.ok(text.includes('“Free shipping on orders over $50.”'));
  assert.deepEqual(policiesText(null), []);
  const missing = policiesText({ readAt: '2026-10-02T00:00:00.000Z', facts: extractPolicies([], []), pages: [], lastError: null, lastTryAt: '' }).join('\n');
  assert.ok(missing.includes('Free shipping: not found on these pages'));
});

// ---------- Compare rows and CSV ----------
import { NOT_FOUND as NOT_FOUND_TEXT, policyCompareCsv, policyCompareRows } from '../src/shared/policies.ts';

test('Compare rows: one column per shop, not read yet when never read', () => {
  const read = { readAt: '2026-10-02T00:00:00.000Z', facts: facts('Free shipping on orders over $50. We ship worldwide.'), pages: [], lastError: null, lastTryAt: '' };
  const shops = [
    { name: 'Mine', domain: 'mine.example', mine: true, policies: read },
    { name: 'Other', domain: 'other.example', mine: false, policies: null },
  ];
  const rows = policyCompareRows(shops);
  assert.deepEqual(rows.map((r) => r.label), ['Free shipping', 'Delivery time', 'Return window', 'Return shipping', 'Money-back guarantee', 'Ships to', 'Welcome offer']);
  assert.deepEqual(rows[0].cells, ['over $50', 'not read yet']);
  assert.equal(rows[2].cells[0], NOT_FOUND_TEXT);
  assert.equal(rows[5].cells[0], 'US ✓ · UK ✓ · DE ✓ · CA ✓ · AU ✓ · NZ ✓');
  const csv = policyCompareCsv(shops);
  assert.match(csv.split('\n')[0], /Fact,"?★ Mine"?,Other/);
  assert.match(csv, /Free shipping,over \$50,not read yet/);
});

test('Compare cells show the US value first, "+N more", and "≈ $" for other currencies', () => {
  const read = (text: string) => ({ readAt: '2026-10-02T00:00:00.000Z', facts: facts(text), pages: [], lastError: null, lastTryAt: '' });
  const shops = [
    { name: 'Two markets', domain: 'a.example', mine: false, policies: read('Free UK delivery over £40, US orders over $50 ship free.') },
    { name: 'Euro', domain: 'b.example', mine: false, policies: read('Free shipping on orders over €40.') },
  ];
  const rates = { EUR: 1, USD: 1.1, GBP: 0.85 };
  assert.deepEqual(policyCompareRows(shops, rates)[0].cells, ['US: over $50 · +1 more', 'over €40 (≈ $44.00)']);
  // Without rates there is no "≈ $"; the CSV keeps every value.
  assert.deepEqual(policyCompareRows(shops)[0].cells, ['US: over $50 · +1 more', 'over €40']);
  assert.match(policyCompareCsv(shops, rates), /UK: over £40 \(≈ \$51\.76\) · US: over \$50/);
});

test('htmlToText keeps an announcement bar inside the header but drops the rest of the header', () => {
  const html =
    '<header><div class="announcement-bar"><p>Free shipping on orders over $35</p></div><div class="logo">Brand $10 gift</div></header>' +
    '<announcement-bar><span>30-day money-back guarantee</span></announcement-bar><main><p>Hello</p></main>';
  const text = htmlToText(html);
  assert.ok(text.includes('Free shipping on orders over $35'));
  assert.ok(text.includes('30-day money-back guarantee'));
  assert.ok(!text.includes('$10 gift'));
  assert.equal(facts(text).freeShipping[0]?.value.kind, 'over');
});

test('processing time is not delivery time', () => {
  const f = extractPolicies([ship('All orders are processed within 1-3 business days. Orders typically arrive 5–14 business days after purchase.')], []);
  assert.deepEqual(f.delivery.map((v) => [v.value.minDays, v.value.maxDays]), [[5, 14]]);
});

test('an EU rule is the DE value, not a disagreement', () => {
  const f = extractPolicies(
    [ret('You can request a full refund within 30 days of receiving your order. If your order is shipped into the European Union, you have the right to return your order within 14 days of receipt.')],
    [],
  );
  assert.deepEqual(f.returnDays.map((v) => [v.market, v.value]), [[null, 30], ['DE', 14]]);
  assert.deepEqual(f.disagree, []);
});

test('shipping tables: one row per country, header names the columns', () => {
  const html =
    '<main><p>Versand &amp; Lieferung</p><p>Wir liefern aktuell in folgende Länder:</p><p>Deutschland, Österreich, Belgien.</p>' +
    '<table><tr><th>Land</th><th>Paketversand</th><th>Kostenlos ab</th><th>Lieferzeit</th></tr>' +
    '<tr><td>🇩🇪 Deutschland</td><td>4,95 €</td><td>59 €</td><td>1–3 Werktage</td></tr>' +
    '<tr><td>🇦🇹 Österreich</td><td>4,95 €</td><td>59 €</td><td>5–7 Werktage</td></tr></table></main>';
  const f = extractPolicies([ship(htmlToText(html))], []);
  assert.deepEqual(f.freeShipping.map((v) => [v.market, v.value]), [['DE', { kind: 'over', amount: 59, currency: 'EUR' }]]);
  assert.deepEqual(f.delivery.map((v) => [v.market, v.value.minDays, v.value.maxDays]), [['DE', 1, 3]]);
  assert.match(f.freeShipping[0].source.sentence, /Deutschland/);
  assert.deepEqual(f.disagree, []);
  assert.equal(f.shipsTo.DE.status, 'yes');
  assert.equal(f.shipsTo.US.status, 'no', '"in folgende Länder" is a closed list');
});

test('number words count as days', () => {
  assert.deepEqual(extractPolicies([ret('Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.')], []).returnDays.map((v) => v.value), [14]);
  assert.deepEqual(extractPolicies([ret('You may return items within thirty days.')], []).returnDays.map((v) => v.value), [30]);
});

test('shipping grids built from boxes: header lines, then one block per country', () => {
  const text = [
    'Versand & Lieferung',
    'Land', 'Paketversand', 'Kostenlos ab', 'Briefversand (bis 4 Proben)', 'Lieferzeit',
    '🇩🇪 Deutschland', '4,95 €', '59 €', '1,60 €', '1–3 Werktage',
    '🇦🇹 Österreich', '4,95 €', '59 €', '3,70 €', '5–7 Werktage',
    '🇨🇭 Schweiz', 'Für Lieferungen innerhalb der Schweiz nutze bitte unseren Partnershop edubily.ch .',
    'Zahlung',
  ].join('\n');
  const f = extractPolicies([ship(text)], []);
  assert.deepEqual(f.freeShipping.map((v) => [v.market, v.value]), [['DE', { kind: 'over', amount: 59, currency: 'EUR' }]]);
  assert.deepEqual(f.delivery.map((v) => [v.market, v.value.minDays, v.value.maxDays]), [['DE', 1, 3]]);
  assert.deepEqual(f.disagree, []);
});

// ---------- review findings: wording real stores use ----------
const shipsOf = (t: string) => extractPolicies([ship(t)], []).shipsTo;

test('"no international shipping" is not worldwide', () => {
  const s = shipsOf('We currently do not offer international shipping.');
  assert.ok(Object.values(s).every((x) => x.status !== 'yes'));
});

test('"only ship to" needs a named market and is not about free shipping', () => {
  assert.ok(Object.values(shipsOf('We only ship to the address provided at checkout.')).every((x) => x.status === 'unknown'));
  const free = shipsOf('Free shipping to the following countries: United States, Canada.');
  assert.equal(free.UK.status, 'unknown');
  assert.equal(free.DE.status, 'unknown');
});

test('excluding a region or "outside" never marks the market itself', () => {
  assert.notEqual(shipsOf('We ship to all US states but do not ship to Alaska or Hawaii (US).').US.status, 'no');
  assert.notEqual(shipsOf('We do not ship to PO boxes in the USA.').US.status, 'no');
  assert.notEqual(shipsOf("We don't ship to countries outside the EU.").DE.status, 'no');
  const both = shipsOf('We do not ship to Australia or New Zealand.');
  assert.equal(both.AU.status, 'no');
  assert.equal(both.NZ.status, 'no');
});

test('customs at your expense is not return shipping', () => {
  assert.deepEqual(extractPolicies([ship('Any customs duties or import taxes are charged at your own expense.')], []).returnShipping, []);
  assert.deepEqual(extractPolicies([ret('Returns are at your own expense.')], []).returnShipping.map((v) => v.value), ['customer']);
});

test('refund processing time is not the return window', () => {
  const f = extractPolicies([ret('We accept returns within 30 days. Once approved, your refund will be processed within 5-7 days.')], []);
  assert.deepEqual(f.returnDays.map((v) => v.value), [30]);
  assert.deepEqual(f.disagree, []);
  assert.deepEqual(extractPolicies([ret('Refunds are issued to your original payment method within 10 days.')], []).returnDays, []);
  assert.deepEqual(extractPolicies([ret('You can request a full refund within 30 days of receiving your order.')], []).returnDays.map((v) => v.value), [30]);
});

test('delivery ignores lost-parcel, claim, dispatch and product-result lines', () => {
  const f = extractPolicies(
    [
      ship('Orders arrive in 3-5 business days. If your order has not arrived within 30 days, please contact us. Damage claims must be made within 7 days of delivery. Orders are dispatched within 1-2 business days.'),
      home('Our formula delivers results within 14 days.'),
    ],
    [],
  );
  assert.deepEqual(f.delivery.map((v) => [v.value.minDays, v.value.maxDays]), [[3, 5]]);
  assert.deepEqual(f.disagree, []);
});

test('money in a free-shipping sentence must be a threshold', () => {
  const fs = (t: string) => extractPolicies([home(t)], []).freeShipping.map((v) => v.value);
  assert.deepEqual(fs('Get $10 off your first order + free shipping'), []);
  assert.deepEqual(fs('Enjoy free shipping and a discount of $15 on bundles.'), []);
  assert.deepEqual(fs('Free standard shipping on all US orders, express from $9.99.'), [{ kind: 'all' }]);
  assert.deepEqual(fs('Free standard US shipping is included on orders $50+.'), [{ kind: 'over', amount: 50, currency: 'USD' }]);
  assert.deepEqual(fs('Free shipping on orders of $40 or more.'), [{ kind: 'over', amount: 40, currency: 'USD' }]);
});

test('a bare $ uses the store currency', () => {
  const f = extractPolicies([ship('Free shipping on orders over $100.')], [], 'AUD');
  assert.deepEqual(f.freeShipping.map((v) => [v.market, v.value]), [['AU', { kind: 'over', amount: 100, currency: 'AUD' }]]);
});

test('guaranteed delivery is not a money-back guarantee; hassle-free returns is not "store pays"', () => {
  assert.deepEqual(extractPolicies([ship('Guaranteed delivery within 5 days.')], []).guaranteeDays, []);
  assert.deepEqual(extractPolicies([ret('Enjoy hassle-free returns.')], []).returnShipping, []);
  assert.deepEqual(extractPolicies([ret('Free returns on all orders.')], []).returnShipping.map((v) => v.value), ['store']);
});

test('the competitors value is marked as converted', () => {
  const mine = facts('Free shipping on orders over $60.');
  const lines = comparePolicies(mine, null, [facts('Free shipping on orders over $40.')], null);
  assert.equal(lines[0].middle, 'over ≈ $40');
});

test('multi-clause delivery sentence keeps each range and market', () => {
  const f = extractPolicies([ship('Delivery takes 3-5 business days in the US, and 7-14 business days internationally.')], []);
  assert.deepEqual(
    f.delivery.map((v) => [v.market, v.value.minDays, v.value.maxDays]),
    [['US', 3, 5], [null, 7, 14]],
  );
  assert.deepEqual(f.disagree, []);
});

test('bare International Shipping heading does not mark all markets yes', () => {
  const f = extractPolicies([ship('International Shipping\nFree standard US shipping is included on orders $50+.')], []);
  assert.equal(f.shipsTo.UK.status, 'unknown');
  assert.equal(f.shipsTo.DE.status, 'unknown');
});

test('out-of-range numeric HTML entity is safe and unread policiesText returns empty', () => {
  assert.doesNotThrow(() => htmlToText('<main><p>Bad &#999999999; entity &#x110000; ok</p></main>'));
  assert.deepEqual(
    policiesText({ readAt: '', facts: extractPolicies([ship('Free shipping over $50.')], []), pages: [], lastError: 'offline', lastTryAt: '2026-10-02T00:00:00.000Z' }),
    [],
  );
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CLAIM_WHY_AR } from '../src/shared/claims-ar.ts';
import { FUNNEL_KIND_LABEL } from '../src/shared/funnels.ts';
import { HELP_AR } from '../src/shared/help-ar.ts';
import type { HelpId } from '../src/shared/help.ts';
import { AR } from '../src/shared/i18n.ts';
import { localizeEntryPath } from '../src/shared/playbook-ar.ts';
import { describePolicyChanges, type PolicyFacts } from '../src/shared/policies.ts';
import { priceSummary } from '../src/shared/price-map.ts';
import { PRICE_TAB_LABEL_AR, PRICE_UNIT_WORD_AR, translatePositioningOpportunityAr, translatePositioningUnreadNoteAr, translatePriceBandAr, translatePriceSummaryAr, watchChangeTextAr } from '../src/shared/research-ar.ts';
import { flatReviewsMessage, HERO_HOW_AR, localizeChangeDetail, localizeDiscoverAgeLabel } from '../src/shared/shop-ar.ts';
import type { ProductChange } from '../src/shared/shop.ts';

/** Text without the invisible direction marks, so expected values stay readable. */
const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, '');
const ar = (detail: string) => localizeChangeDetail(detail, 'ar');

test('the price summary is Arabic for real prices with cents, with and without a gap', () => {
  const rows = (...v: number[]) => v.map((perUnitUsd) => ({ perUnitUsd }));
  const simple = priceSummary(rows(0.6, 0.66, 0.7), 'per capsule');
  assert.match(simple, /median \$0\.66\.$/);
  assert.equal(translatePriceSummaryAr(simple, 'لكل كبسولة'), 'الأرخص $0.60، الأغلى $0.70 لكل كبسولة؛ الوسيط $0.66.');

  const gap = priceSummary(rows(0.3, 0.4, 0.9, 1.2), 'per 100 g');
  assert.match(gap, /Nobody sells between \$0\.40 and \$0\.90/);
  assert.equal(
    translatePriceSummaryAr(gap, 'لكل 100 غ'),
    'الأرخص $0.30، الأغلى $1.20 لكل 100 غ؛ الوسيط $0.65. لا أحد يبيع بين $0.40 و$0.90 لكل 100 غ.',
  );

  const pack = priceSummary(rows(29.95, 39.95), 'per pack');
  assert.equal(PRICE_TAB_LABEL_AR.pack, 'لكل عبوة');
  assert.equal(PRICE_UNIT_WORD_AR.pack, 'لكل عبوة');
  assert.equal(PRICE_UNIT_WORD_AR.piece, 'لكل قطعة');
  assert.equal(translatePriceSummaryAr(pack, 'لكل عبوة'), 'الأرخص $29.95، الأغلى $39.95 لكل عبوة؛ الوسيط $34.95.');
});

const facts = (over: Partial<PolicyFacts>) =>
  ({
    freeShipping: [],
    delivery: [],
    returnDays: [],
    returnShipping: [],
    guaranteeDays: [],
    welcome: { kind: 'none' },
    ...over,
  }) as unknown as PolicyFacts;
const val = (value: unknown, market: string | null = null) => [{ value, market }] as never;

test('policy change lines are fully Arabic and keep old before new', () => {
  const before = facts({
    freeShipping: val({ kind: 'over', amount: 50, currency: 'USD' }, 'US'),
    delivery: val({ minDays: 3, maxDays: 5, business: true, express: false }),
    returnDays: val(30),
    returnShipping: val('customer'),
    guaranteeDays: val(60),
  });
  const after = facts({
    freeShipping: val({ kind: 'all' }, 'US'),
    delivery: val({ minDays: 2, maxDays: 2, business: false, express: false }),
    returnDays: val(60),
    returnShipping: val('store'),
    guaranteeDays: val(90),
  });
  const lines = describePolicyChanges(before, after);
  assert.equal(lines.length, 5);
  assert.deepEqual(lines.map((l) => plain(ar(l))), [
    'الشحن المجاني (US): فوق $50 ← مجاني على جميع الطلبات',
    'التوصيل: 3–5 أيام عمل ← يومان',
    'مدة الإرجاع: 30 يومًا ← 60 يومًا',
    'شحن الإرجاع: يتحمّله العميل ← يتحمّله المتجر',
    'الضمان: 60 يومًا ← 90 يومًا',
  ]);
  // The right-to-left mark keeps "old" on the right, whatever text stands next to it.
  for (const l of lines) assert.match(ar(l), /\u2067.+ ← .+\u2069$/);
});

test('store-written text inside a change is never translated', () => {
  const welcome = describePolicyChanges(
    facts({ welcome: { kind: 'offer', text: '10% off in 3 days' } as never }),
    facts({ welcome: { kind: 'offer', text: '15% off in 3 days' } as never }),
  );
  assert.equal(plain(ar(welcome[0]!)), 'عرض الترحيب: 10% off in 3 days → 15% off in 3 days');
  assert.equal(plain(ar(`${FUNNEL_KIND_LABEL.listicle}: 7 days to better sleep`)), 'قائمة أسباب: 7 days to better sleep');
});

test('offer change lines are Arabic', () => {
  assert.equal(
    plain(ar('new bundle 2 Pack $39.00; 3 Pack $60.00 → $54.00; bundle removed: 6 Pack; new subscription Monthly 15% off; subscribe & save Monthly 10% → 15%; subscription removed: Yearly')),
    'باقة جديدة: 2 Pack $39.00؛ 3 Pack $60.00 → $54.00؛ أُزيلت باقة: 6 Pack؛ اشتراك جديد: Monthly بخصم 15%؛ اشترك ووفّر: Monthly 10% → 15%؛ أُزيل اشتراك: Yearly',
  );
  assert.equal(localizeChangeDetail('bundle removed: 6 Pack', 'en'), 'bundle removed: 6 Pack');
});

test('Watch keeps price moves readable next to a Latin product title, and translates details', () => {
  const change = (over: Partial<ProductChange>) =>
    ({ kind: 'price', title: 'Joint Chews', url: 'https://a.com', productId: '1', oldPrice: 10, newPrice: 12, ...over }) as ProductChange;
  assert.equal(watchChangeTextAr(change({}), 'USD'), 'Joint Chews \u2066$10.00 → $12.00\u2069');
  assert.equal(
    plain(watchChangeTextAr(change({ kind: 'policy_change', detail: 'Return window: 30 → 60 days' }), 'USD')),
    'مدة الإرجاع: 30 يومًا ← 60 يومًا',
  );
  assert.equal(
    plain(watchChangeTextAr(change({ kind: 'offer_change', detail: 'bundle removed: 6 Pack' }), 'USD')),
    'Joint Chews (أُزيلت باقة: 6 Pack)',
  );
});

const webDir = new URL('../src/web/', import.meta.url);
const sharedDir = new URL('../src/shared/', import.meta.url);
const read = (dir: URL, keep: (f: string) => boolean) =>
  readdirSync(dir).filter(keep).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

test('Arabic help names buttons and labels exactly as the app shows them', () => {
  const ui = read(webDir, (f) => f.endsWith('.tsx')) + read(sharedDir, (f) => f.endsWith('-ar.ts') && f !== 'help-ar.ts');
  const named: [HelpId, string][] = [
    ['shop-page', 'افحص هذا المتجر'],
    ['how-they-sell', 'افحص هذا المتجر'],
    ['positioning-map', 'افحص هذا المتجر'],
    ['scorecard', 'تعيين كمنتج رئيسي'],
    ['products', 'تعيين كمنتج رئيسي'],
    ['traffic-rank', 'ليس ضمن أفضل مليون موقع'],
    ['reviews', 'لا توجد منصة مراجعات يمكننا قراءتها'],
    ['policies', 'غير مذكور في هذه الصفحات'],
    ['forms', 'مفتوح'],
    ['price-bands', 'لا أحد هنا'],
    ['gaps-offers', 'قليلون يستخدمون'],
  ];
  for (const [id, label] of named) {
    const h = HELP_AR[id];
    assert.ok(h, `no help entry ${id}`);
    assert.ok([h.what, ...h.read, h.tip ?? ''].join('\n').includes(`«${label}»`), `help "${id}" does not name «${label}»`);
    assert.ok(new RegExp(`['"]${label}[:'"]`).test(ui), `the app has no label "${label}"`);
  }
  const all = Object.values(HELP_AR).flatMap((h) => [h.what, ...h.read, h.tip ?? '']).join('\n');
  for (const label of ['عند متجر واحد فقط', 'أصلح', 'أفضل 100 ألف', 'اسأل Claude: 5 افتتاحيات + AIDA', 'يحتوي ادعاءات خطرة', 'المراجعات 30 يومًا']) {
    assert.ok(all.includes(`«${label}»`), `help does not name «${label}»`);
    assert.ok(ui.includes(`'${label}'`), `the app has no label "${label}"`);
  }
  assert.ok(ui.includes("'متابعة يومية'") && ui.includes('اضغط «متابعة يومية»'), 'Watch must name the real Track daily button');
  assert.ok(!ui.includes('«فحص هذا المتجر»'), 'the scan button is called «افحص هذا المتجر»');
});

test('there is one Arabic explanation per claim rule', () => {
  const copies = read(sharedDir, (f) => f.endsWith('-ar.ts')).match(/const CLAIM_WHY_AR\b/g) ?? [];
  assert.equal(copies.length, 1);
  assert.ok(Object.keys(CLAIM_WHY_AR).length > 0);
});

test('both Offer Lab tabs keep their tab role for screen readers', () => {
  const src = readFileSync(new URL('OfferLabPanel.tsx', webDir), 'utf8');
  for (const id of ['offer-tab-tiers', 'offer-tab-mrr']) assert.match(src, new RegExp(`id="${id}"\\s+type="button"\\s+role="tab"`));
});

test('customer reviews are always called «مراجعات»; «تقييم» only means a score or a star rating', () => {
  const files = [
    ...readdirSync(webDir).filter((f) => f.endsWith('.tsx')).map((f) => new URL(f, webDir)),
    ...readdirSync(sharedDir).filter((f) => f.endsWith('-ar.ts') || f === 'i18n.ts').map((f) => new URL(f, sharedDir)),
  ];
  const wrong = files.flatMap((url) =>
    readFileSync(url, 'utf8').split('\n').flatMap((line, i) =>
      /تقييمات|منصات التقييم|تقييمًا موثّق|(\}|<\/bdi>) تقييم/.test(line) ? [`${url.pathname.split('/').pop()}:${i + 1}`] : [],
    ),
  );
  assert.deepEqual(wrong, []);
});

test('Arabic ranks, prices, flat-review lines, Claude button and Watch label stay consistent', () => {
  assert.equal(HERO_HOW_AR['best seller #1'], 'الأكثر مبيعًا \u2066#1\u2069');
  assert.equal(translatePriceBandAr('<$20'), 'أقل من \u2066$20\u2069');
  assert.equal(translatePriceBandAr('$40–$60'), '\u2066$40–$60\u2069');
  assert.equal(flatReviewsMessage(11, 'en'), 'No new reviews in 11 days.');
  assert.equal(flatReviewsMessage(11, 'ar'), 'لا مراجعات جديدة خلال 11 يومًا.');
  assert.equal(flatReviewsMessage(7, 'ar'), 'لا مراجعات جديدة خلال 7 أيام.');
  assert.equal(AR['nav.watch'], 'المراقبة');
  const entry = localizeEntryPath({ path: 'market-differentiation', headline: '', summary: '', steps: [], warning: '' }, 'SA', 'ar');
  assert.match(entry.headline, /من أمريكا إلى بلدك/);
  assert.doesNotMatch(entry.headline, /\bUS\b/);
  const ui = read(webDir, (f) => f.endsWith('.tsx')) + read(sharedDir, (f) => f.endsWith('.ts'));
  assert.ok(!ui.includes('نسخ سؤال لـ Claude'), 'use one Arabic wording: نسخ سؤال إلى Claude');
  assert.ok(!ui.includes('المراقبة الأسبوعية'), 'Watch is checked daily and called المراقبة');
});

test('store and product names are isolated, so "6-in-1" keeps its order inside Arabic text', () => {
  const bare = /^\s*\{(h|p|c|e|r|s|offer|report)\.(title|shopName|name)\}\s*$|<td>\{r\.(shopName|title)\}/;
  const wrong = readdirSync(webDir).filter((f) => f.endsWith('.tsx')).flatMap((f) =>
    readFileSync(new URL(f, webDir), 'utf8').split('\n').flatMap((line, i) => (bare.test(line) ? [`${f}:${i + 1}`] : [])),
  );
  assert.deepEqual(wrong, []);
});

test('Arabic positioning headline leads with possible gap and unread note isolates Latin store names', () => {
  const base = {
    points: [],
    medianPriceUsd: 40,
    trustCutoff: 50,
    openOpportunity: 'Possible gap so far: no store we have fully read shows high trust at a fair price.',
  };
  const oneMap = {
    ...base,
    unreadNote: 'We have not read the offers of Uvola yet.',
    unreadStores: [{ domain: 'uvola.com', shopName: 'Uvola' }],
  };
  assert.equal(translatePositioningOpportunityAr(oneMap), 'فجوة محتملة حتى الآن: لم نجد ثقة عالية بسعر عادل في المتاجر التي قرأناها بالكامل.');
  assert.equal(translatePositioningUnreadNoteAr(oneMap), 'لم نقرأ عروض \u2066Uvola\u2069 بعد.');

  const twoMap = {
    ...base,
    unreadNote: 'We have not read the offers of Uvola and Verve yet.',
    unreadStores: [
      { domain: 'uvola.com', shopName: 'Uvola' },
      { domain: 'verve.com', shopName: 'Verve' },
    ],
  };
  assert.equal(translatePositioningUnreadNoteAr(twoMap), 'لم نقرأ عروض \u2066Uvola\u2069 و\u2066Verve\u2069 بعد.');

  const threeMap = {
    ...base,
    unreadNote: 'We have not read the offers of 3 stores yet.',
    unreadStores: [
      { domain: 'uvola.com', shopName: 'Uvola' },
      { domain: 'verve.com', shopName: 'Verve' },
      { domain: 'calm.com', shopName: 'Calm' },
    ],
  };
  assert.equal(translatePositioningUnreadNoteAr(threeMap), 'لم نقرأ عروض 3 متاجر بعد.');
  assert.equal(translatePositioningUnreadNoteAr({ ...base, unreadNote: null, unreadStores: [] }), null);
});

test('Arabic Discover age labels stay plain except for new domains and distinguish archive copies', () => {
  const now = new Date('2026-10-20T10:00:00Z');
  assert.deepEqual(localizeDiscoverAgeLabel({ registeredAt: '2026-03-10', firstArchivedAt: null }, now, 'ar'), {
    text: 'دومين جديد · منذ مارس 2026',
    badge: true,
    title: 'المصدر: سجل الدومين (RDAP)',
  });
  assert.deepEqual(localizeDiscoverAgeLabel({ registeredAt: '2007-04-02', firstArchivedAt: null }, now, 'ar'), {
    text: 'منذ 2007',
    badge: false,
    title: 'دومين منذ 2007 · المصدر: سجل الدومين (RDAP)',
  });
  assert.deepEqual(localizeDiscoverAgeLabel({ registeredAt: null, firstArchivedAt: '2007-06-01' }, now, 'ar'), {
    text: 'على الإنترنت منذ 2007',
    badge: false,
    title: 'على الإنترنت منذ 2007 (أول نسخة مؤرشفة) · المصدر: Wayback Machine',
  });
});

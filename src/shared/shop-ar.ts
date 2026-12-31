// Pure Arabic localization helpers for shop report and analysis panels (Slice C).
// English mode (lang === 'en') always falls back to the original English helper/string unchanged.
import type { StoreAge } from './discover.ts';
import { FUNNEL_KIND_LABEL, type FunnelKind } from './funnels.ts';
import { formatArabicCount, type Lang } from './i18n.ts';
import { CLINICAL_FLAG, OLD_INSIDE_NOTE, SHORT_SUPPLY_FLAG, STATUS_TEXT, type InsideStatus } from './inside.ts';
import { launchInsight, rankInsight, countInsight, type Insight } from './insights.ts';
import {
  evaluateMarginGuardrails,
  marginInsight,
  recommendOffer,
  simulateAdCpa,
  summarizeOfferAdvice,
  type MarginRow,
  type OfferRecommendation,
} from './margins.ts';
import type { RetentionOfferComparison } from './mrr.ts';
import {
  formatMoney,
  type Delivery,
  type FreeShipping,
  type PolicyComparisonLine,
} from './policies.ts';
import { NO_PLATFORM_NOTE, SHAPE_NOTE, SOURCE_LABEL, type ReviewSource } from './reviews.ts';
import {
  MOMENTUM_LABEL,
  type HeroHow,
  type Signal,
  type SignalId,
} from './scorecard.ts';
import { rankChangeText, shopTakeaway } from './shop-overview.ts';
import type { ChangeKind, MonthCount, RankPoint, ShopReport, TechCategory } from './shop.ts';
import { ageLabel, discoverAgeLabel, type DiscoverAgeDisplay } from './store-age.ts';

const LRI = '\u2066';
const PDI = '\u2069';
export const ltr = (s: string) => `${LRI}${s}${PDI}`;

const DAY_FORMS = { one: 'يوم واحد', two: 'يومان', few: 'أيام', many: 'يومًا', hundred: 'يوم' };
const MONTH_FORMS = { one: 'شهر واحد', two: 'شهران', few: 'أشهر', many: 'شهرًا', hundred: 'شهر' };
const YEAR_FORMS = { one: 'سنة واحدة', two: 'سنتان', few: 'سنوات', many: 'سنة', hundred: 'سنة' };
const PRODUCT_FORMS = { one: 'منتج واحد', two: 'منتجان', few: 'منتجات', many: 'منتجًا', hundred: 'منتج' };
const PAGE_FORMS = { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة', hundred: 'صفحة' };
const CHANGE_FORMS = { one: 'تغيير واحد', two: 'تغييران', few: 'تغييرات', many: 'تغييرًا', hundred: 'تغيير' };
const REVIEW_FORMS = { one: 'مراجعة واحدة', two: 'مراجعتان', few: 'مراجعات', many: 'مراجعة', hundred: 'مراجعة' };
const PLACE_FORMS = { one: 'مرتبة واحدة', two: 'مرتبتان', few: 'مراتب', many: 'مرتبة', hundred: 'مرتبة' };

export const MONTH_SHORT_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function formatShortMonth(month: string, lang: Lang): string {
  const [y, m] = month.split('-').map(Number);
  if (lang === 'ar') return MONTH_SHORT_AR[(m || 1) - 1] ?? month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
}

function formatDayShortAr(date: string): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return date;
  const day = d.getUTCDate();
  const mon = MONTH_SHORT_AR[d.getUTCMonth()] ?? '';
  return `${day} ${mon}`.trim();
}

export function formatDaysAr(days: number): string {
  return formatArabicCount(days, DAY_FORMS);
}

export function formatPagesAr(count: number): string {
  return formatArabicCount(count, PAGE_FORMS);
}

export function formatChangesCountAr(count: number): string {
  return formatArabicCount(count, CHANGE_FORMS);
}

export function formatReviewsCountAr(count: number): string {
  return formatArabicCount(count, REVIEW_FORMS);
}

export function formatProductsCountAr(count: number): string {
  return formatArabicCount(count, PRODUCT_FORMS);
}

// ---------- Country & Store Age ----------

export function countryNameLocalized(code: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang === 'ar' ? 'ar' : 'en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function localizeAgeLabel(
  age: StoreAge | null,
  now: Date,
  lang: Lang,
): { text: string; tone: 'new' | 'neutral'; source: string } | null {
  if (!age) return null;
  if (lang !== 'ar') return ageLabel(age, now);
  const yearMs = 365 * 24 * 60 * 60 * 1000;
  if (age.registeredAt) {
    const year = age.registeredAt.slice(0, 4);
    if (now.getTime() - Date.parse(age.registeredAt) < yearMs) {
      const month = MONTH_SHORT_AR[Number(age.registeredAt.slice(5, 7)) - 1] ?? '';
      return {
        text: `دومين جديد · منذ ${month} ${year}`,
        tone: 'new',
        source: 'سجل الدومين (RDAP)',
      };
    }
    return {
      text: `دومين منذ ${year}`,
      tone: 'neutral',
      source: 'سجل الدومين (RDAP)',
    };
  }
  if (age.firstArchivedAt) {
    return {
      text: `على الإنترنت منذ ${age.firstArchivedAt.slice(0, 4)} (أول نسخة مؤرشفة)`,
      tone: 'neutral',
      source: 'Wayback Machine',
    };
  }
  return null;
}

export function localizeDiscoverAgeLabel(
  age: StoreAge | null,
  now: Date,
  lang: Lang,
): DiscoverAgeDisplay | null {
  if (!age) return null;
  if (lang !== 'ar') return discoverAgeLabel(age, now);
  const full = localizeAgeLabel(age, now, 'ar');
  if (!full) return null;
  if (full.tone === 'new') {
    return { text: full.text, badge: true, title: `المصدر: ${full.source}` };
  }
  if (age.registeredAt) {
    return {
      text: `منذ ${age.registeredAt.slice(0, 4)}`,
      badge: false,
      title: `${full.text} · المصدر: ${full.source}`,
    };
  }
  if (age.firstArchivedAt) {
    return {
      text: `على الإنترنت منذ ${age.firstArchivedAt.slice(0, 4)}`,
      badge: false,
      title: `${full.text} · المصدر: ${full.source}`,
    };
  }
  return null;
}

// ---------- Scorecard ----------

export const SIGNAL_LABEL_AR: Record<SignalId, string> = {
  traffic: 'اتجاه الزيارات',
  reviews: 'نمو المراجعات',
  offers: 'قوة العرض',
  newItems: 'مقاسات ونكهات وباقات جديدة',
  newness: 'حداثة المتجر',
};

export const HERO_HOW_AR: Record<HeroHow, string> = {
  'your pick': 'اختيارك',
  'best seller #1': `الأكثر مبيعًا ${ltr('#1')}`,
  'most reviews': 'الأكثر مراجعات',
  'most variants': 'الأكثر خيارات',
  'oldest product': 'أقدم منتج',
};

export const MOMENTUM_LABEL_AR = 'الزخم من إشارات عامة — وليس المبيعات';
export const HERO_NOTE_AR = 'المنتج الرئيسي الذي اخترته لم يعد موجودًا في المتجر.';

export function localizeMomentumLabel(lang: Lang): string {
  return lang === 'ar' ? MOMENTUM_LABEL_AR : MOMENTUM_LABEL;
}

export function localizeSignalLabel(signal: Pick<Signal, 'id' | 'label'>, lang: Lang): string {
  return lang === 'ar' ? SIGNAL_LABEL_AR[signal.id] ?? signal.label : signal.label;
}

export function localizeHeroHow(how: HeroHow, lang: Lang): string {
  return lang === 'ar' ? HERO_HOW_AR[how] ?? how : how;
}

export function localizeHeroNote(note: string | null, lang: Lang): string | null {
  if (!note || lang !== 'ar') return note;
  if (note === 'The main product you picked is no longer in the store.') return HERO_NOTE_AR;
  return note;
}

function translateOfferParts(reason: string): string {
  return reason
    .split(' · ')
    .map((part) => {
      if (part === 'no bundles') return 'بدون باقات';
      if (part === 'no subscription') return 'بدون اشتراك';
      if (part === 'no guarantee') return 'بدون ضمان';
      let m = /^bundles \(up to (.+)\)$/.exec(part);
      if (m) return `باقات (حتى ${ltr(m[1])})`;
      m = /^subscribe & save up to (\d+)%$/.exec(part);
      if (m) return `اشترك ووفّر حتى ${ltr(`${m[1]}%`)}`;
      m = /^(\d+)-day guarantee$/.exec(part);
      if (m) return `ضمان ${formatDaysAr(Number(m[1]))}`;
      return part;
    })
    .join(' · ');
}

export function localizeSignalReason(signal: Signal, lang: Lang): string {
  const r = signal.reason;
  if (lang !== 'ar') return r;

  if (r === 'Not in the top 1M sites yet, or not enough rank history.') {
    return 'ليس ضمن أفضل مليون موقع بعد، أو لا يوجد سجل ترتيب كافٍ.';
  }
  let m = /^Last reading (\d{4}-\d{2}-\d{2}) is too old to show momentum now — track this store to refresh it\.$/.exec(r);
  if (m) {
    return `آخر قراءة (${ltr(m[1])}) قديمة جدًا لإظهار الزخم الآن — تابع هذا المتجر لتحديثها.`;
  }
  m = /^Rank (.+) → (.+) over the (\d+) days the score looks at$/.exec(r);
  if (m) {
    return `الترتيب ${ltr(`${m[1]} → ${m[2]}`)} خلال ${formatDaysAr(Number(m[3]))} التي يقيسها التقييم`;
  }
  if (r === 'Track this store daily to count reviews.') {
    return 'تابع هذا المتجر يوميًا لحساب المراجعات.';
  }
  if (r === 'No review-platform readings yet — reviews written on the page are not counted.') {
    return 'لا توجد قراءات من منصة مراجعات بعد — المراجعات المكتوبة داخل الصفحة لا تُحتسب.';
  }
  m = /^Track this store daily to count reviews \((\d+) days? so far, 14 needed\)\.$/.exec(r);
  if (m) {
    return `تابع هذا المتجر يوميًا لحساب المراجعات (${formatDaysAr(Number(m[1]))} حتى الآن، والمطلوب 14 يومًا).`;
  }
  m = /^([\d,]+) → ([\d,]+) reviews(?: via ([^,]+))?, ([+-]?\d+%) per 30 days(?: \(from (\d+) days of data\))?$/.exec(r);
  if (m) {
    const via = m[3] ? ` عبر ${m[3]}` : '';
    const scaled = m[5] ? ` (من بيانات ${formatDaysAr(Number(m[5]))})` : '';
    return `${ltr(`${m[1]} → ${m[2]}`)} مراجعة${via}، ${ltr(m[4])} لكل 30 يومًا${scaled}`;
  }
  if (r === 'The offers for the main product are not read yet.') {
    return 'لم تُقرأ عروض المنتج الرئيسي بعد.';
  }
  if (signal.id === 'offers') {
    return translateOfferParts(r);
  }
  if (r === 'This store hides its product list.') {
    return 'هذا المتجر يخفي قائمة منتجاته.';
  }
  if (r === 'Nothing new in 90 days.') {
    return 'لا توجد منتجات جديدة خلال 90 يومًا.';
  }
  m = /^(\d+) new in 90 days: (.+)$/.exec(r);
  if (m) {
    return `${formatArabicCount(Number(m[1]), PRODUCT_FORMS)} جديد خلال 90 يومًا: ${ltr(m[2])}`;
  }
  if (r === 'Store age is read when you open the shop.') {
    return 'يُقرأ عمر المتجر عند فتح صفحته.';
  }
  m = /^Domain registered in (\d{4}-\d{2}), about (\d+) (month|year)s? ago$/.exec(r);
  if (m) {
    const count = Number(m[2]);
    const ago = formatArabicCount(count, m[3] === 'month' ? MONTH_FORMS : YEAR_FORMS);
    return `سُجّل الدومين في ${ltr(m[1])}، منذ نحو ${ago}`;
  }
  m = /^First archived page copy from (\d{4}-\d{2}), about (\d+) (month|year)s? ago(?: \(domain registered in (\d{4})\))?$/.exec(r);
  if (m) {
    const count = Number(m[2]);
    const ago = formatArabicCount(count, m[3] === 'month' ? MONTH_FORMS : YEAR_FORMS);
    const reg = m[4] ? ` (سُجّل الدومين في ${m[4]})` : '';
    return `أول نسخة مؤرشفة للصفحة من ${ltr(m[1])}، منذ نحو ${ago}${reg}`;
  }
  return r;
}

// ---------- Insights & Takeaway ----------

const DAY_MS = 24 * 60 * 60 * 1000;
const STABLE_RANK_SHARE = 0.03;
const fmtNum = (n: number) => Math.round(n).toLocaleString('en');

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}

function pointNear<T>(sorted: T[], latestDate: string, days: number, dateOf: (t: T) => string): T | undefined {
  const target = Date.parse(latestDate) - days * DAY_MS;
  const candidates = sorted.slice(0, -1);
  return candidates.reduce<T | undefined>((best, p) => {
    if (!best) return p;
    return Math.abs(Date.parse(dateOf(p)) - target) < Math.abs(Date.parse(dateOf(best)) - target) ? p : best;
  }, undefined);
}

export function localizeLaunchInsight(months: MonthCount[], lang: Lang): Insight {
  const en = launchInsight(months);
  if (lang !== 'ar') return en;

  const total = months.reduce((sum, m) => sum + m.count, 0);
  const last3 = months.slice(-3).reduce((sum, m) => sum + m.count, 0);
  const prev3 = months.slice(-6, -3).reduce((sum, m) => sum + m.count, 0);
  const busiest = months.reduce<MonthCount | null>((best, m) => (m.count > (best?.count ?? 0) ? m : best), null);
  const average = (total / Math.max(1, months.length)).toFixed(1);
  const busiestText = busiest ? `${formatShortMonth(busiest.month, 'ar')} (${busiest.count})` : '—';
  const arrow = last3 > prev3 ? '▲' : last3 < prev3 ? '▼' : '=';
  const tone = total === 0 ? 'neutral' : last3 > prev3 ? 'good' : last3 < prev3 ? 'bad' : 'neutral';

  let headline: string;
  let sentence: string;
  if (total === 0) {
    headline = 'لا توجد إطلاقات';
    sentence = 'لا توجد منتجات جديدة خلال آخر 12 شهرًا.';
  } else if (last3 > prev3) {
    headline = 'الإطلاق أسرع';
    sentence = `${headline}: ${formatProductsCountAr(last3)} خلال آخر 3 أشهر مقارنة بـ ${prev3} في الأشهر الثلاثة قبلها. البراند الذي يطلق منتجات جديدة باستمرار غالبًا ما يكون في نمو.`;
  } else if (last3 < prev3) {
    headline = 'الإطلاق أبطأ';
    sentence = `${headline}: ${formatProductsCountAr(last3)} خلال آخر 3 أشهر مقارنة بـ ${prev3} في الأشهر الثلاثة قبلها.`;
  } else {
    headline = 'وتيرة ثابتة';
    sentence = `${headline}: ${formatProductsCountAr(last3)} خلال آخر 3 أشهر، مثل الأشهر الثلاثة قبلها.`;
  }

  return {
    tone,
    headline,
    sentence,
    reading: busiest
      ? `آخر 3 أشهر: ${last3} جديد، الأشهر الـ 3 قبلها: ${prev3}. المتوسط ${average} شهريًا، وأكثرها في ${busiestText}.`
      : sentence,
    stats: [
      { label: 'آخر 12 شهرًا', value: String(total) },
      { label: 'المتوسط / شهر', value: average },
      { label: 'آخر 3 أشهر', value: ltr(`${last3} vs ${prev3} ${arrow}`), tone },
      { label: 'أكثر شهر إطلاقًا', value: busiestText },
    ],
  };
}

export function localizeRankInsight(ranks: RankPoint[], lang: Lang): Insight | null {
  const en = rankInsight(ranks);
  if (!en || lang !== 'ar') return en;

  const sorted = [...ranks].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const before = pointNear(sorted, latest.date, 30, (r) => r.date)!;
  const climbed = before.rank - latest.rank;
  const best = sorted.reduce((a, b) => (b.rank < a.rank ? b : a));
  const worst = sorted.reduce((a, b) => (b.rank > a.rank ? b : a));
  const days = daysBetween(before.date, latest.date);
  const stable = Math.abs(climbed) / before.rank < STABLE_RANK_SHARE;
  const tone = stable ? 'neutral' : climbed > 0 ? 'good' : 'bad';
  const change = climbed === 0 ? '0' : `${climbed > 0 ? '▲' : '▼'} ${fmtNum(Math.abs(climbed))}`;

  const headline = stable ? 'مستقر' : climbed > 0 ? 'الزيارات في نمو' : 'الزيارات في تراجع';
  const sentence = stable
    ? `مستقر: تحرّك الترتيب ${formatArabicCount(Math.abs(climbed), PLACE_FORMS)} خلال ${formatDaysAr(days)}، لذا فالزيارات شبه ثابتة.`
    : climbed > 0
      ? `الزيارات في نمو: تقدّم الموقع ${formatArabicCount(climbed, PLACE_FORMS)} خلال ${formatDaysAr(days)}، ما يعني عدد زوار أكبر من قبل.`
      : `الزيارات في تراجع: تراجع الموقع ${formatArabicCount(-climbed, PLACE_FORMS)} خلال ${formatDaysAr(days)}، ما يعني عدد زوار أقل من قبل.`;

  return {
    tone,
    headline,
    sentence,
    reading:
      best.rank === worst.rank
        ? `${ltr(`#${fmtNum(best.rank)}`)} منذ ${formatDayShortAr(best.date)}.`
        : `الأفضل ${ltr(`#${fmtNum(best.rank)}`)} في ${formatDayShortAr(best.date)}، والأسوأ ${ltr(`#${fmtNum(worst.rank)}`)} في ${formatDayShortAr(worst.date)}.`,
    stats: [
      { label: 'اليوم', value: ltr(`#${fmtNum(latest.rank)}`) },
      { label: `التغير خلال ${days} يومًا`, value: ltr(change), tone },
      { label: 'الأفضل', value: ltr(`#${fmtNum(best.rank)}`) },
      { label: 'الأسوأ', value: ltr(`#${fmtNum(worst.rank)}`) },
    ],
  };
}

export function localizeRankChangeText(ranks: RankPoint[], lang: Lang): string | null {
  if (lang !== 'ar') return rankChangeText(ranks);
  const en = rankInsight(ranks);
  const ar = localizeRankInsight(ranks, 'ar');
  if (!en || !ar) return null;
  const { label, value } = en.stats[1];
  const days = Number(label.replace('-day change', ''));
  const places = value === '0'
    ? 'لا تغيير'
    : value.startsWith('▲')
      ? `تقدّم ${formatArabicCount(Number(value.slice(1).trim().replace(/,/g, '')), PLACE_FORMS)}`
      : `تراجع ${formatArabicCount(Number(value.slice(1).trim().replace(/,/g, '')), PLACE_FORMS)}`;
  return `${ar.headline} · ${places} خلال ${Number.isFinite(days) ? formatDaysAr(days) : label}`;
}

export function localizeCountInsight(points: { date: string; value: number }[], what: string, lang: Lang): Insight | null {
  const en = countInsight(points, what);
  if (!en || lang !== 'ar') return en;

  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const week = pointNear(sorted, latest.date, 7, (p) => p.date)!;
  const month = pointNear(sorted, latest.date, 30, (p) => p.date)!;
  const span = daysBetween(sorted[0].date, latest.date);
  const weekDays = daysBetween(week.date, latest.date);
  const growth7 = span >= 7 && Math.abs(weekDays - 7) <= 1 ? latest.value - week.value : null;
  const growth30 = latest.value - month.value;
  const days = Math.max(1, daysBetween(month.date, latest.date));
  const tone = growth30 > 0 ? 'good' : growth30 < 0 ? 'bad' : 'neutral';
  const signed = (n: number) => `${n > 0 ? '+' : ''}${fmtNum(n)}`;
  const average = (growth30 / days).toFixed(1);
  const headline = growth30 > 0 ? 'المراجعات في نمو' : growth30 < 0 ? 'المراجعات في تراجع' : 'لا توجد مراجعات جديدة';
  const sentence = growth30 === 0 ? `لا توجد مراجعات جديدة خلال ${formatDaysAr(days)}.` : `${headline}: ${ltr(signed(growth30))} خلال ${formatDaysAr(days)}.`;

  return {
    tone,
    headline,
    sentence,
    reading: `${formatReviewsCountAr(latest.value)} مسجّلة اليوم: ${ltr(signed(growth30))} خلال ${formatDaysAr(days)}${growth7 !== null ? `، و${ltr(signed(growth7))} خلال آخر 7 أيام` : ''}، بمعدل نحو ${average} يوميًا.`,
    stats: [
      { label: 'الإجمالي اليوم', value: fmtNum(latest.value) },
      { label: 'جديد في 7 أيام', value: growth7 === null ? '—' : ltr(signed(growth7)) },
      { label: `جديد في ${days} يومًا`, value: ltr(signed(growth30)), tone },
      { label: 'المتوسط يوميًا', value: average },
    ],
  };
}

type TakeawayInput = Pick<
  ShopReport,
  'scorecard' | 'ranks' | 'productsAvailable' | 'launchesByMonth' | 'offers' | 'policies' | 'funnels' | 'mine'
>;

export function localizeShopTakeaway(r: TakeawayInput, lang: Lang): string {
  if (lang !== 'ar') return shopTakeaway(r);
  const score = (id: string) => r.scorecard.signals.find((s) => s.id === id)?.score ?? null;
  const traffic = rankInsight(r.ranks)?.tone;
  const reviews = score('reviews');
  const launches = r.productsAvailable ? launchInsight(r.launchesByMonth) : null;

  const good: string[] = [];
  const bad: string[] = [];
  if (traffic === 'good') good.push('الزيارات في نمو');
  if (traffic === 'bad') bad.push('الزيارات في تراجع');
  if (reviews !== null && reviews > 0) good.push('المراجعات في نمو');
  if (reviews === 0) bad.push('وصلت مراجعات قليلة أو لم تصل مراجعات جديدة');
  if (launches?.headline === 'No launches') bad.push('لم تُطلق منتجات جديدة خلال آخر 12 شهرًا');
  else if (launches?.tone === 'good') good.push('تُطلق منتجات جديدة بوتيرة أسرع من قبل');
  else if (launches?.tone === 'bad') {
    if ((score('newItems') ?? 0) >= 75) good.push('ما زالت تُطلق منتجات جديدة لكن بوتيرة أبطأ');
    else bad.push('تُطلق منتجات جديدة بوتيرة أبطأ من قبل');
  }

  const total = r.scorecard.score;
  const start =
    total === null
      ? 'لا توجد بيانات كافية بعد للحكم على أداء هذا المتجر'
      : total >= 70
        ? 'المؤشرات إيجابية'
        : total >= 40
          ? 'المؤشرات متباينة'
          : 'المؤشرات ضعيفة';
  const joinAr = (parts: string[]) => parts.join(' و');
  const reasons = total !== null && total >= 70 ? [joinAr(good), joinAr(bad)] : [joinAr(bad), joinAr(good)];
  const why = reasons.filter(Boolean).join('، لكن ');
  const unread = [
    !r.offers && r.productsAvailable && 'العروض',
    !r.policies && 'قواعد الشحن',
    !r.funnels && 'صفحات الهبوط',
  ].filter(Boolean) as string[];
  const unreadList = unread.length <= 1 ? unread.join('') : `${unread.slice(0, -1).join('، ')} و${unread[unread.length - 1]}`;
  const next = r.mine
    ? ''
    : unread.length
      ? ` الخطوة التالية: اضغط «افحص هذا المتجر» لإضافة ${unreadList}.`
      : ' الخطوة التالية: راجع عروضهم وأرباحهم.';
  return `${start}${why ? `: ${why}` : ''}.${next}`;
}

// ---------- Shop View Maps ----------

export const CHANGE_LABEL_AR: Record<ChangeKind, string> = {
  new: 'جديد',
  removed: 'أُزيل',
  price: 'السعر',
  app_added: 'أُضيف تطبيق',
  app_removed: 'أُزيل تطبيق',
  offer_change: 'العرض',
  policy_change: 'السياسة',
  funnel_change: 'صفحة هبوط',
};

export const TECH_CATEGORY_AR: Record<TechCategory, string> = {
  'Ad pixel': 'بيكسل إعلانات',
  Subscriptions: 'الاشتراكات',
  'Bundles & upsells': 'الباقات والترقيات',
  Reviews: 'المراجعات',
  'Email & SMS': 'البريد والرسائل',
  'Page builder': 'منشئ الصفحات',
  'A/B testing': 'اختبارات A/B',
  'Analytics & attribution': 'التحليلات والإسناد',
  Affiliate: 'التسويق بالعمولة',
  'Pop-ups': 'النوافذ المنبثقة',
  Support: 'الدعم',
  Payments: 'المدفوعات',
};

export const SCAN_STEP_AR: Record<string, string> = {
  offers: 'العروض',
  policies: 'السياسات',
  'landing pages': 'صفحات الهبوط',
};

export function localizeShopNote(note: string, lang: Lang): string {
  if (lang !== 'ar') return note;
  if (note === 'This store does not run on Shopify, so its product list is not available.') {
    return 'لا يعمل هذا المتجر على Shopify، لذا فإن قائمة منتجاته غير متاحة.';
  }
  if (note === "The store's robots.txt could not be read right now, so its product list was skipped this time.") {
    return 'تعذّرت قراءة ملف robots.txt حاليًا، لذا تم تجاوز قائمة المنتجات هذه المرة.';
  }
  if (note === "The store's robots.txt asks tools not to read its product list, so it was skipped.") {
    return 'يطلب ملف robots.txt للمتجر عدم قراءة قائمة المنتجات، لذا تم تجاوزها.';
  }
  if (note === 'This store hides its product list (custom storefront), so products are not available.') {
    return 'هذا المتجر يخفي قائمة منتجاته (واجهة مخصّصة)، لذا فإن المنتجات غير متاحة.';
  }
  if (note === 'Only part of the product list could be read.') {
    return 'تمت قراءة جزء فقط من قائمة المنتجات.';
  }
  const many = /^This store has more than (\d+) products; the first ones were read\.$/.exec(note);
  if (many) {
    return `يضم هذا المتجر أكثر من ${Number(many[1]).toLocaleString('en')} منتج؛ تمت قراءة المنتجات الأولى فقط.`;
  }
  if (note === 'No traffic rank: the site is outside the Tranco top 1 million, or the rank could not be read.') {
    return 'لا يوجد ترتيب زيارات: الموقع خارج أفضل مليون موقع في Tranco، أو تعذّرت قراءة الترتيب.';
  }
  return note;
}

export function localizeFilterLeftOutReason(reason: string, lang: Lang): string {
  if (lang !== 'ar') return reason;
  if (reason === 'offers not read for them') return 'لم تُقرأ عروضها';
  return reason;
}

/** "old → new" that stays in that order next to any text: left to right for numbers and store words, right to left for Arabic. */
function fromTo(before: string, after: string): string {
  if (!/[\u0600-\u06ff]/.test(before + after)) return ltr(`${before} → ${after}`);
  return `\u2067\u2068${before}${PDI} ← \u2068${after}${PDI}${PDI}`;
}

const POLICY_CHANGE_AR: Record<string, { label: string; value: (v: string) => string }> = {
  'Free shipping': { label: 'الشحن المجاني', value: (v) => localizePolicyComparisonValue(v, 'ar') },
  Delivery: { label: 'التوصيل', value: deliveryTextAr },
  'Return window': { label: 'مدة الإرجاع', value: dayCountAr },
  'Return shipping': {
    label: 'شحن الإرجاع',
    value: (v) => (v === 'store pays' || v === 'customer pays' ? formatReturnShippingAr(v === 'store pays' ? 'store' : 'customer') : v),
  },
  Guarantee: { label: 'الضمان', value: dayCountAr },
  'Welcome offer': { label: 'عرض الترحيب', value: (v) => v },
};

function dayCountAr(text: string): string {
  const m = /^(\d+)(?: days)?$/.exec(text);
  return m ? formatDaysAr(Number(m[1])) : text;
}

function deliveryTextAr(text: string): string {
  const m = /^(\d+)(?:–(\d+))? (business )?days( \(express\))?$/.exec(text);
  if (!m) return text;
  return formatDeliveryAr({ minDays: Number(m[1]), maxDays: Number(m[2] ?? m[1]), business: Boolean(m[3]), express: Boolean(m[4]) });
}

function offerChangeAr(part: string): string {
  let m = /^new bundle (.+)$/.exec(part);
  if (m) return `باقة جديدة: ${ltr(m[1])}`;
  m = /^bundle removed: (.+)$/.exec(part);
  if (m) return `أُزيلت باقة: ${ltr(m[1])}`;
  m = /^new subscription (.+) (\d+)% off$/.exec(part);
  if (m) return `اشتراك جديد: ${ltr(m[1])} بخصم ${m[2]}%`;
  m = /^subscribe & save (.+ \d+% → \d+%)$/.exec(part);
  if (m) return `اشترك ووفّر: ${ltr(m[1])}`;
  m = /^subscription removed: (.+)$/.exec(part);
  if (m) return `أُزيل اشتراك: ${ltr(m[1])}`;
  return part.includes(' → ') ? ltr(part) : part;
}

/** Translates the app's own words in a change line; page titles and offer texts written by the store stay as they are. */
export function localizeChangeDetail(detail: string, lang: Lang): string {
  if (lang !== 'ar') return detail;
  for (const [kind, label] of Object.entries(FUNNEL_KIND_LABEL) as [FunnelKind, string][]) {
    if (detail.startsWith(`${label}: `)) return `${FUNNEL_KIND_LABEL_AR[kind]}: ${detail.slice(label.length + 2)}`;
  }
  const m = /^([A-Z][a-z]+(?: [a-z]+)?)( \([^)]+\))?: (.+?) → (.+)$/.exec(detail);
  const policy = m && POLICY_CHANGE_AR[m[1]];
  if (policy) return `${policy.label}${m[2] ?? ''}: ${fromTo(policy.value(m[3]), policy.value(m[4]))}`;
  return detail.split('; ').map(offerChangeAr).join('؛ ');
}

// ---------- Offers ----------

export function localizeOfferHeadline(headline: string, lang: Lang): string {
  if (lang !== 'ar') return headline;
  if (headline === 'No offers found.') return 'لم يُعثر على عروض.';
  const m = /^Across (\d+) products?: (.+)$/.exec(headline);
  if (!m) return headline;
  const total = Number(m[1]);
  const parts = m[2].split(' · ').map((p) => {
    if (p === 'no guarantee found') return 'بدون ضمان واضح';
    if (p === 'no bundles') return 'بدون باقات';
    if (p === 'no subscription') return 'بدون اشتراك';
    let x = /^(\d+)-day guarantee on (\d+)$/.exec(p);
    if (x) return `ضمان ${formatDaysAr(Number(x[1]))} في ${x[2]}`;
    x = /^bundles on (\d+) \(up to (.+)\)$/.exec(p);
    if (x) return `باقات في ${x[1]} (حتى ${ltr(x[2])})`;
    x = /^subscribe & save on (\d+) \(up to (\d+)%\)$/.exec(p);
    if (x) return `اشترك ووفّر في ${x[1]} (حتى ${ltr(`${x[2]}%`)})`;
    x = /^(free shipping|free gift|trial offer) (site-wide|on (\d+))$/.exec(p);
    if (x) {
      const label = x[1] === 'free shipping' ? 'شحن مجاني' : x[1] === 'free gift' ? 'هدية مجانية' : 'عرض تجريبي';
      return x[2] === 'site-wide' ? `${label} على كامل المتجر` : `${label} في ${x[3]}`;
    }
    return p;
  });
  return `عبر ${formatProductsCountAr(total)}: ${parts.join(' · ')}`;
}

export function localizeOfferUnavailable(reason: string, lang: Lang): string {
  if (lang !== 'ar') return reason;
  if (reason === "The store's robots.txt asks tools not to read its product pages, so offers are not available.") {
    return 'يطلب ملف robots.txt للمتجر عدم قراءة صفحات المنتجات، لذا فالعروض غير متاحة.';
  }
  if (reason === "This store's product pages could not be read.") {
    return 'تعذّرت قراءة صفحات منتجات هذا المتجر.';
  }
  return reason;
}

// ---------- Policies ----------

export const POLICY_NOT_FOUND_AR = 'غير مذكور في هذه الصفحات';

export const POLICY_PAGE_NAME_AR: Record<string, string> = {
  shipping: 'سياسة الشحن',
  returns: 'سياسة الإرجاع',
  terms: 'الشروط',
  home: 'الصفحة الرئيسية',
};

export const POLICY_COMPARE_LABEL_AR: Record<PolicyComparisonLine['fact'], string> = {
  freeShipping: 'الشحن المجاني',
  returnDays: 'مدة الإرجاع',
  guaranteeDays: 'الضمان',
};

export function formatFreeShippingAr(v: FreeShipping): string {
  return v.kind === 'all' ? 'مجاني على جميع الطلبات' : `للطلبات فوق ${ltr(formatMoney(v.amount, v.currency))}`;
}

export function formatDeliveryAr(v: Delivery): string {
  const express = v.express ? ' (سريع)' : '';
  if (v.minDays === v.maxDays) {
    if (v.business) return `${ltr(String(v.minDays))} أيام عمل${express}`;
    return `${formatDaysAr(v.minDays)}${express}`;
  }
  return `${ltr(`${v.minDays}–${v.maxDays}`)} ${v.business ? 'أيام عمل' : 'أيام'}${express}`;
}

export function formatReturnShippingAr(v: 'store' | 'customer'): string {
  return v === 'store' ? 'يتحمّله المتجر' : 'يتحمّله العميل';
}

export function localizePolicyComparisonValue(text: string, lang: Lang): string {
  if (lang !== 'ar') return text;
  if (text === 'free on all orders') return 'مجاني على جميع الطلبات';
  let m = /^over (.+)$/.exec(text);
  if (m) return `فوق ${ltr(m[1])}`;
  m = /^(\d+) days$/.exec(text);
  if (m) return formatDaysAr(Number(m[1]));
  return text;
}

// ---------- Funnels ----------

export const FUNNEL_KIND_LABEL_AR: Record<FunnelKind, string> = {
  listicle: 'قائمة أسباب',
  advertorial: 'مقال إعلاني',
  offer: 'صفحة عرض',
  comparison: 'مقارنة',
  quiz: 'اختبار تفاعلي',
  custom: 'صفحة هبوط',
  creator: 'صنّاع المحتوى / الجملة',
};

// ---------- History ----------

export function localizeHistoryMessage(msg: string, lang: Lang): string {
  if (lang !== 'ar') return msg;
  if (msg === 'The archive stopped answering; try again later. What loaded is shown.') {
    return 'توقّف الأرشيف عن الاستجابة؛ حاول مجددًا لاحقًا. يتم عرض ما تم تحميله.';
  }
  if (msg === 'No archived copies found for this site.') {
    return 'لم يُعثر على نسخ مؤرشفة لهذا الموقع.';
  }
  return msg;
}

// ---------- Inside ----------

export const INSIDE_STATUS_TEXT_AR: Record<InsideStatus, string> = {
  full: 'ملصق مكونات كامل نصيًا',
  amounts: 'كميات مذكورة نصيًا بدون حجم الحصة',
  names: 'أسماء فقط — لا توجد كميات في نص الصفحة',
  image: 'قد يكون الملصق صورة',
  none: 'لم يُعثر على شيء',
};

export const OLD_INSIDE_NOTE_AR = 'أعد قراءة الصفحة لعرض المكونات.';

export function localizeInsideStatus(status: InsideStatus, lang: Lang): string {
  return lang === 'ar' ? INSIDE_STATUS_TEXT_AR[status] : STATUS_TEXT[status];
}

export function localizeOldInsideNote(lang: Lang): string {
  return lang === 'ar' ? OLD_INSIDE_NOTE_AR : OLD_INSIDE_NOTE;
}

export function localizeInsideFlag(flag: string, lang: Lang): string {
  if (lang !== 'ar') return flag;
  if (flag === CLINICAL_FLAG) {
    return 'تزعم الصفحة جرعات سريرية — لا توجد كميات في نص الصفحة (لم تُقرأ الصور)';
  }
  if (flag === SHORT_SUPPLY_FLAG) {
    return 'أقل من 30 حصة — 30 حصة لا تعني دائمًا 30 يومًا؛ راجع الاستخدام اليومي';
  }
  const m = /^Hidden doses: proprietary blend(?: \((.+ total)\))?$/.exec(flag);
  if (m) {
    const total = m[1] ? ` (الإجمالي ${ltr(m[1].replace(' total', ''))})` : '';
    return `جرعات مخفية: مزيج خاص${total}`;
  }
  return flag;
}

// ---------- Reviews ----------

export function flatReviewsMessage(days: number, lang: Lang): string {
  if (lang === 'ar') return `لا مراجعات جديدة خلال ${formatDaysAr(days)}.`;
  return `No new reviews in ${days === 1 ? '1 day' : `${days} days`}.`;
}

export const REVIEW_SHAPE_NOTE_AR = 'نسبة المراجعات ذات النجوم القليلة منخفضة جدًا مقارنة بعدد المراجعات — تحقّق منها على المنصة.';

export function localizeReviewShapeNote(lang: Lang): string {
  return lang === 'ar' ? REVIEW_SHAPE_NOTE_AR : SHAPE_NOTE;
}

export function localizeReviewsUnavailable(reason: string, lang: Lang): string {
  if (lang !== 'ar') return reason;
  if (reason === NO_PLATFORM_NOTE) {
    return 'لم يُعثر على منصة مراجعات — المراجعات المكتوبة داخل الصفحة لا تُحتسب.';
  }
  if (reason === "The store's robots.txt asks tools not to read its product pages, and no review platform was found on its homepage.") {
    return 'يطلب ملف robots.txt عدم قراءة صفحات المنتجات، ولم يُعثر على منصة مراجعات في الصفحة الرئيسية.';
  }
  let m = /^Reviews by (.+) — not readable yet\.$/.exec(reason);
  if (m) return `مراجعات عبر ${m[1]} — غير قابلة للقراءة بعد.`;
  m = /^(.+) could not be read for 3 days; looking for the store's review platform again\.$/.exec(reason);
  if (m) return `تعذّرت قراءة ${m[1]} لمدة 3 أيام؛ جارٍ البحث عن منصة مراجعات المتجر مجددًا.`;
  m = /^(.+) could not be read today; trying again tomorrow\.$/.exec(reason);
  if (m) return `تعذّرت قراءة ${m[1]} اليوم؛ ستُعاد المحاولة غدًا.`;
  m = /^Product pages are blocked; counts come from (.+)\.$/.exec(reason);
  if (m) return `صفحات المنتجات محجوبة؛ تأتي الأعداد من ${m[1]}.`;
  return reason;
}

// ---------- Margins, Offer Lab & MRR ----------

export const OFFER_PRESET_LABEL_AR: Record<string, string> = {
  'lean-capsule': `كبسولات النوم (${ltr('$39')})`,
  'premium-gummy': `حلوى الهدوء (${ltr('$49')})`,
  'pet-chews': `مكافآت تهدئة للحيوانات (${ltr('$36')})`,
};

export const MRR_PRESET_LABEL_AR: Record<string, string> = {
  'lean-launch': `بداية صغيرة (${ltr('$5k')})`,
  benchmark: `الهدف (${ltr('$25k')})`,
  'high-churn': 'مغادرة مرتفعة (25%)',
  'scale-on': 'الإعلانات مستمرة في السنة الثانية',
};

export function localizeOfferOptionLabel(label: string, lang: Lang): string {
  if (lang !== 'ar') return label;
  if (label === '1 unit') return 'وحدة واحدة';
  let m = /^Subscribe & save \(-(\d+)%\)$/.exec(label);
  if (m) return `اشترك ووفّر (${ltr(`-${m[1]}%`)})`;
  m = /^(\d+)-Pack(?: \(-(\d+)%\))?$/.exec(label);
  if (m) {
    const pct = m[2] ? ` (${ltr(`-${m[2]}%`)})` : '';
    return `عبوة من ${m[1]}${pct}`;
  }
  return label;
}

function fmtCurrencySimple(amount: number, currency: string | null): string {
  if (currency === undefined || currency === 'USD') {
    return `${amount < 0 ? '-' : ''}$${Math.abs(amount).toFixed(2)}`;
  }
  if (!currency) return amount.toFixed(2);
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function localizeMarginInsight(rows: MarginRow[], currency: string | null, lang: Lang): string | null {
  if (lang !== 'ar') return marginInsight(rows, currency);
  if (!rows.length) return null;
  if (rows.every((r) => r.profit <= 0)) {
    return 'كل خيار يخسر قبل تكلفة الإعلانات بهذه التكاليف. ارفع السعر، أو خفّض تكلفة المنتج والشحن.';
  }
  const best = rows.reduce((a, b) => (b.breakEvenCpa > a.breakEvenCpa ? b : a));
  const single = rows.find((r) => r.kind === 'one-time') ?? rows[0];
  const bestLabel = localizeOfferOptionLabel(best.label, 'ar');
  const singleLabel = localizeOfferOptionLabel(single.label, 'ar');
  const fmt = (n: number) => ltr(fmtCurrencySimple(n, currency));
  const returnText = best.breakEvenRoas !== null ? `${fmt(best.breakEvenRoas)} مبيعات لكل ${fmt(1)} إعلانات` : '—';
  if (best.label !== single.label && best.breakEvenCpa > single.breakEvenCpa) {
    const diff = Math.round((best.breakEvenCpa - single.breakEvenCpa) * 100) / 100;
    return `خيار «${bestLabel}» يترك ${fmt(best.breakEvenCpa)} لكل طلب للإعلانات والربح (${returnText}). أي أكثر بـ ${fmt(diff)} من «${singleLabel}».`;
  }
  return `خيار «${bestLabel}» يترك ${fmt(best.breakEvenCpa)} لكل طلب للإعلانات والربح (${returnText}).`;
}

function shortOfferLabelAr(label: string): string {
  const localized = localizeOfferOptionLabel(label, 'ar');
  return localized.replace(/\s*\(\u2066-\d+%\u2069\)$/, '').replace(/\s*\(-\d+%\)$/, '').trim() || localized;
}

export function localizeOfferRecommendation(
  rows: MarginRow[],
  targetCpa: number,
  singleUnitPrice: number | null,
  currency: string | null = 'USD',
  daysPerUnit = 30,
  lang: Lang = 'en',
): OfferRecommendation | null {
  if (lang !== 'ar') return recommendOffer(rows, targetCpa, singleUnitPrice, currency, daysPerUnit);
  if (!rows.length) return null;
  const cpa = Number.isFinite(targetCpa) ? Math.max(0, targetCpa) : 0;
  const fmt = (n: number) => ltr(fmtCurrencySimple(Math.abs(n), currency));

  if (rows.every((r) => r.profit <= 0)) {
    const lead = 'كل خيار يخسر بهذه التكاليف.';
    const body = 'ارفع السعر، أو خفّض تكلفة المنتج أو الشحن.';
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  let bestIndex = 0;
  let bestSim = simulateAdCpa(rows[0]!, cpa);
  for (let i = 1; i < rows.length; i++) {
    const sim = simulateAdCpa(rows[i]!, cpa);
    if (sim.netProfit > bestSim.netProfit) {
      bestIndex = i;
      bestSim = sim;
    }
  }

  const bestRow = rows[bestIndex]!;
  const name = shortOfferLabelAr(bestRow.label);

  if (bestSim.netProfit < 0) {
    const lead = `كل خيار يخسر عند تكلفة إعلان ${fmt(cpa)} للطلب.`;
    const body = 'خفّض تكلفة الإعلان، أو ارفع السعر، أو قلّل تكلفة المنتج أو الشحن.';
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  if (bestSim.netProfit === 0) {
    const lead = `لا يوجد خيار يحقق ربحًا عند ${fmt(cpa)} إعلانات للطلب.`;
    const body = `«${name}» يصل لنقطة التعادل فقط — خفّض تكلفة الإعلان، أو ارفع السعر، أو قلّل التكاليف.`;
    return { bestIndex: null, tone: 'bad', lead, body, text: `${lead} ${body}` };
  }

  const guard = evaluateMarginGuardrails(bestRow, singleUnitPrice, daysPerUnit);
  if (guard.discountOverCap) {
    const overCap = `لكن خصمه (${guard.discountPercent}%) يتجاوز حد 50%.`;
    const allowed = rows.filter((r) => !evaluateMarginGuardrails(r, singleUnitPrice, daysPerUnit).discountOverCap);
    const next = localizeOfferRecommendation(allowed, cpa, singleUnitPrice, currency, daysPerUnit, 'ar');
    if (next === null || next.bestIndex === null) {
      const lead = 'لا يوجد خيار موصى به.';
      const body = `«${name}» يحقق ربحًا، ${overCap} ارفع سعره.`;
      return { bestIndex: null, tone: 'warn', lead, body, text: `${lead} ${body}` };
    }
    const body = `${next.body} «${name}» يربح أكثر، ${overCap}`;
    return { ...next, bestIndex: rows.indexOf(allowed[next.bestIndex]!), body, text: `${next.lead} ${body}` };
  }

  const lead = `بِع «${name}»:`;
  const countClause = rows.length > 1 ? `، وهو الأعلى بين هذه الخيارات (${rows.length})` : '';
  const kept = `يتبقى لك ${fmt(bestSim.netProfit)} للطلب بعد الإعلانات${countClause}.`;

  if (guard.marginBand === 'warn') {
    const body = `${kept} حصته ${ltr(`${bestRow.marginPercent}%`)}، أقل من هدف 65%.`;
    return { bestIndex, tone: 'good', lead, body, text: `${lead} ${body}` };
  }

  if (guard.marginBand === 'fail') {
    const body = `${kept} نسبته ${bestRow.marginPercent}%، أقل من الحد الأدنى 50% — ارفع السعر، أو خفّف الخصم، أو خفّض التكاليف قبل تشغيل الإعلانات.`;
    return { bestIndex, tone: 'warn', lead, body, text: `${lead} ${body}` };
  }

  return { bestIndex, tone: 'good', lead, body: kept, text: `${lead} ${kept}` };
}

export function localizeMarginGuardrailVerdict(
  row: MarginRow,
  singleUnitPrice: number | null,
  daysPerUnit: number,
  lang: Lang,
): string {
  const g = evaluateMarginGuardrails(row, singleUnitPrice, daysPerUnit);
  if (lang !== 'ar') return g.verdict;
  if (g.marginBand === 'fail') {
    return row.kind === 'bundle'
      ? `الهامش ${row.marginPercent}% — أقل من الحد الأدنى 50%. ارفع سعر الباقة، أو خفّف خصمها، أو خفّض تكلفة الوحدة قبل تشغيل الإعلانات.`
      : `الهامش ${row.marginPercent}% — أقل من الحد الأدنى 50%. ارفع السعر، أو أضف باقات، أو خفّض تكلفة الوحدة قبل تشغيل الإعلانات.`;
  }
  if (g.discountOverCap) {
    return `الخصم (${g.discountPercent}%) يتجاوز حد 50%. لا تجمع خصمًا كبيرًا مع كوبونات إضافية.`;
  }
  if (g.marginBand === 'target') {
    return `نسبة صحية ${row.marginPercent}% قبل الإعلانات (الهدف 65–75%) مع مساحة قوية للإعلانات.`;
  }
  return row.kind === 'bundle'
    ? `الهامش ${row.marginPercent}% (فوق الحد الأدنى 50% وأقل من هدف 65% — خفّف خصم الباقة أو خفّض تكلفة الوحدة لتوسيع مساحة الإعلانات).`
    : `الهامش ${row.marginPercent}% (فوق الحد الأدنى 50% وأقل من هدف 65% — الباقات أو رسوم شحن صغيرة توسّع مساحة الإعلانات).`;
}

export function localizeOfferAdvice(
  rows: MarginRow[],
  singleUnitPrice: number | null,
  daysPerUnit = 30,
  lang: Lang = 'en',
): string | null {
  if (lang !== 'ar') return summarizeOfferAdvice(rows, singleUnitPrice, daysPerUnit);
  if (!rows.length) return null;
  const evaluated = rows.map((row) => ({ row, guard: evaluateMarginGuardrails(row, singleUnitPrice, daysPerUnit) }));
  const parts: string[] = [];

  const failRows = evaluated.filter((e) => e.guard.marginBand === 'fail');
  const warnRows = evaluated.filter((e) => e.guard.marginBand === 'warn');
  const overCapRows = evaluated.filter((e) => e.guard.discountOverCap);
  const zeroShipSingle = evaluated.some((e) => e.guard.zeroSingleShippingWarn);

  if (failRows.length > 0) {
    const names = failRows.map((e) => `«${localizeOfferOptionLabel(e.row.label, 'ar')}»`).join('، ');
    parts.push(`${names} أقل من الحد الأدنى 50% — ارفع السعر، أو خفّف الخصم، أو خفّض تكلفة الوحدة قبل تشغيل الإعلانات.`);
  }
  if (overCapRows.length > 0) {
    const names = overCapRows.map((e) => `«${localizeOfferOptionLabel(e.row.label, 'ar')}»`).join('، ');
    parts.push(`${names} يتجاوز حد الخصم 50%.`);
  }
  if (warnRows.length > 0) {
    const hasWarnBundle = warnRows.some((e) => e.row.kind === 'bundle');
    const allWarnBundles = warnRows.every((e) => e.row.kind === 'bundle');
    const names = warnRows.map((e) => `«${localizeOfferOptionLabel(e.row.label, 'ar')}»`).join('، ');
    const fix = allWarnBundles
      ? 'خفّف خصومات الباقات أو خفّض تكلفة الوحدة للوصول إلى هدف 65%.'
      : hasWarnBundle
        ? 'ارفع السعر، أو خفّف الخصومات، أو خفّض تكلفة الوحدة للوصول إلى هدف 65%.'
        : 'الباقات أو رسوم شحن صغيرة على وحدة واحدة قد تقرّبك من هدف 65%.';
    parts.push(`${names} ضمن نطاق المقبول (50–64%) — ${fix}`);
  }
  if (zeroShipSingle) {
    parts.push(`تحصيل رسوم شحن ${ltr('$2.99–$4.99')} على وحدة واحدة يجعل الشحن المجاني للباقات أكثر جاذبية.`);
  }
  if (parts.length === 0) {
    return 'كل خيار يصل إلى هدف 65% قبل الإعلانات.';
  }
  return parts.join(' ');
}

export function localizeRetentionReading(compare: RetentionOfferComparison, visitors: number, lang: Lang): string {
  if (lang !== 'ar') return compare.reading;
  const bal = ltr(`$${compare.balancedTotalRevenue.toLocaleString('en')}`);
  const disc = ltr(`$${compare.discountTotalRevenue.toLocaleString('en')}`);
  const vis = visitors.toLocaleString('en');
  return compare.balancedTotalRevenue >= compare.discountTotalRevenue
    ? `الاحتفاظ المتوازن يحقّق ${bal} مقابل ${disc} (${ltr(`${compare.revenueMultiplier.toFixed(1)}x`)}) من نفس عدد الزوار (${vis} زائر).`
    : `بهذه القيم، حجم الخصم الأولي (${disc}) يتفوّق على الاحتفاظ المتوازن (${bal}).`;
}

// Pure Arabic copy helpers for Research & Discovery views (zero React imports).
import type { Market } from './discover-match.ts';
import type { DiscoverShow } from './discover.ts';
import type { WikiSeries } from './demand.ts';
import type { PositioningMap } from './dossier.ts';
import { formatArabicCount, type Lang } from './i18n.ts';
import { CLINICAL_FLAG, SHORT_SUPPLY_FLAG, type InsideStatus } from './inside.ts';
import { ALL_NICHES_TEXT, nicheName } from './niche-registry.ts';
import { NOT_FOUND } from './policies.ts';
import { money } from './report-text.ts';
import { localizeChangeDetail, ltr } from './shop-ar.ts';
import type { ProductChange, TechCategory } from './shop.ts';
import type { UnitTab } from './sizes.ts';
import type { WatchReport } from './watch.ts';
import type { WatchType } from './watch-filter.ts';

export const ALL_NICHES_AR = 'كل نيتشاتي';

export function localizedNicheLabel(nicheId: number | null, lang: Lang): string {
  if (nicheId === null) return lang === 'ar' ? ALL_NICHES_AR : ALL_NICHES_TEXT;
  return nicheName(nicheId) ?? (lang === 'ar' ? 'هذا النيتش' : 'this niche');
}

// ---------- Arabic month & count formatters ----------

const AR_MONTHS = [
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
];

export function shortMonthAr(month: string): string {
  const m = Number(month.split('-')[1]);
  return AR_MONTHS[m - 1] ?? month;
}

export const formatCountResultsAr = (n: number) =>
  formatArabicCount(n, { one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة', hundred: 'نتيجة' });

export const formatCountProductsAr = (n: number) =>
  formatArabicCount(n, { one: 'منتج واحد', two: 'منتجان', few: 'منتجات', many: 'منتجًا', hundred: 'منتج' });

export const formatCountMainProductsAr = (n: number) =>
  formatArabicCount(n, {
    one: 'منتج رئيسي واحد',
    two: 'منتجان رئيسيان',
    few: 'منتجات رئيسية',
    many: 'منتجًا رئيسيًا',
    hundred: 'منتج رئيسي',
  });

export const formatCountStoresAr = (n: number) =>
  formatArabicCount(n, { one: 'متجر واحد', two: 'متجران', few: 'متاجر', many: 'متجرًا', hundred: 'متجر' });

export const formatCountDaysAr = (n: number) =>
  formatArabicCount(n, { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', hundred: 'يوم' });

export const formatCountServingsAr = (n: number) =>
  formatArabicCount(n, { one: 'حصة واحدة', two: 'حصتين', few: 'حصص', many: 'حصة', hundred: 'حصة' });

export const formatCountReportsAr = (n: number) =>
  formatArabicCount(n, { one: 'بلاغ واحد', two: 'بلاغان', few: 'بلاغات', many: 'بلاغًا', hundred: 'بلاغ' });

export const formatCountSignalsAr = (n: number, total: number) =>
  `${n.toLocaleString('en')} من ${total.toLocaleString('en')} إشارات`;

// ---------- Discover ----------

export const DISCOVER_SHOW_AR: Record<DiscoverShow, string> = {
  all: 'الكل',
  new: 'جديد منذ آخر زيارة',
  saved: 'محفوظ لاحقًا',
  hidden: 'مخفي',
};

export const DISCOVER_MARKET_AR: Record<Market, string> = {
  com: '.com',
  uk: '.co.uk / .uk',
  de: '.de',
  ca: '.ca',
  au: '.com.au / .au',
  nz: '.co.nz / .nz',
  other: 'أخرى',
};

export const DISCOVER_PRESET_NAME_AR: Record<string, string> = {
  'sleep-magnesium': 'النوم والمغنيسيوم',
  'gut-probiotics': 'الهضم والبروبيوتيك',
  'pet-mobility': 'مفاصل الحيوانات وفراؤها',
  'hair-scalp': 'سيروم الشعر وفروة الرأس',
};

// ---------- My shops (Library) ----------

export const LIBRARY_PRICE_LABEL_AR = '≈ $، محوّل';

export const LIBRARY_COLUMN_AR: Record<string, string> = {
  Shop: 'المتجر',
  Niche: 'النيتش',
  Country: 'البلد',
  Products: 'المنتجات',
  'New 30d': 'جديد 30 يومًا',
  'Typical price': 'السعر المعتاد',
  'Traffic rank': 'ترتيب الزيارات',
  Momentum: 'الزخم',
  'Reviews 30d': 'المراجعات 30 يومًا',
  Offers: 'العروض',
  Age: 'العمر',
  Checked: 'آخر فحص',
};

const FILTER_REASON_AR: Record<string, string> = {
  'country not known': 'البلد غير معروف',
  'no product list': 'دون قائمة منتجات',
  'no price in dollars': 'دون سعر بالدولار',
  'offers not read yet': 'لم تُقرأ العروض بعد',
  'offers not read for them': 'لم تُقرأ العروض لها',
  'age not known yet': 'العمر غير معروف بعد',
};

export const translateFilterReasonAr = (reason: string): string => FILTER_REASON_AR[reason] ?? reason;

// ---------- Compare & scorecard ----------

export const APP_GROUP_AR: Partial<Record<TechCategory, string>> = {
  Subscriptions: 'الاشتراكات',
  'Bundles & upsells': 'الباقات والترقيات',
  Reviews: 'المراجعات',
  'Email & SMS': 'البريد والرسائل النصية',
  'Page builder': 'منشئ الصفحات',
  'Ad pixel': 'بكسل الإعلانات',
};

const POLICY_LABEL_AR: Record<string, string> = {
  'Free shipping': 'الشحن المجاني',
  'Delivery time': 'مدة التوصيل',
  'Return window': 'مهلة الإرجاع',
  'Return shipping': 'شحن الإرجاع',
  'Money-back guarantee': 'ضمان استرداد المال',
  'Ships to': 'يشحن إلى',
  'Welcome offer': 'عرض الترحيب',
};

export const translatePolicyLabelAr = (label: string): string => POLICY_LABEL_AR[label] ?? label;

function translatePolicyValueAr(value: string): string {
  if (value === 'free on all orders') return 'مجاني لكل الطلبات';
  if (value.startsWith('over ')) return `فوق ${value.slice(5)}`;
  if (value === 'store pays') return 'على حساب المتجر';
  if (value === 'customer pays') return 'على حساب العميل';
  const days = /^(\d+) days$/.exec(value);
  if (days) return formatCountDaysAr(Number(days[1]));
  const deliv = /^(\d+(?:–\d+)?) (business )?days( \(express\))?$/.exec(value);
  if (deliv) {
    const unit = deliv[2] ? 'أيام عمل' : 'أيام';
    const express = deliv[3] ? ' (سريع)' : '';
    return `${deliv[1]} ${unit}${express}`;
  }
  const mkt = /^([A-Z]{2}): (.+)$/.exec(value);
  if (mkt) return `${mkt[1]}: ${translatePolicyValueAr(mkt[2])}`;
  return value;
}

export function translatePolicyCellAr(cell: string): string {
  if (cell === 'not read yet') return 'لم تُقرأ بعد';
  if (cell === NOT_FOUND) return 'غير مذكور في هذه الصفحات';
  if (cell === 'none found in the page') return 'لم يُعثر عليه في الصفحة';
  const popup = /^pop-up app: (.+) \(loads in the browser\)$/.exec(cell);
  if (popup) return `تطبيق نافذة منبثقة: ${popup[1]} (يُحمَّل في المتصفح)`;
  const more = /^(.+) · \+(\d+) more$/.exec(cell);
  if (more) return `${translatePolicyValueAr(more[1])} · +${more[2]} أخرى`;
  return translatePolicyValueAr(cell);
}

// ---------- Gaps ----------

export const thinNoteAr = (n: number): string =>
  `لا يوجد سوى ${formatCountMainProductsAr(n)} حتى الآن، لذا قد يتغير هذا.`;

const FORM_AR: Record<string, string> = {
  gummies: 'جاميز',
  softgels: 'كبسولات هلامية',
  chews: 'أقراص مضغ',
  capsules: 'كبسولات',
  tablets: 'أقراص',
  powder: 'مسحوق',
  liquid: 'سائل',
  spray: 'بخاخ',
  cream: 'كريم',
  serum: 'سيروم',
  tea: 'شاي',
  bar: 'ألواح',
  patch: 'لصقات',
  device: 'جهاز',
  other: 'أخرى',
};

export const formLabelAr = (form: string): string => FORM_AR[form.toLowerCase()] ?? form;

export const translatePriceBandAr = (band: string): string =>
  band === '<$20' ? `أقل من ${ltr('$20')}` : ltr(band);

const STANDOUT_OFFER_AR: Record<string, string> = {
  bundle: 'باقات',
  subscription: 'اشتراك',
  guarantee: 'ضمان',
};

export const translateStandoutOfferAr = (offer: string): string =>
  STANDOUT_OFFER_AR[offer] ?? offer;

export function translateYouLineAr(line: string): string {
  if (line === 'You: form not clear from the product name (read its offers on the shop page)') {
    return 'أنت: الشكل غير واضح من اسم المنتج (اقرأ عروضه في صفحة المتجر)';
  }
  const noOthers = /^You: (.+) \(no other heroes yet\)$/.exec(line);
  if (noOthers) return `أنت: ${formLabelAr(noOthers[1])} (لا توجد منتجات رئيسية أخرى بعد)`;
  const formLine = /^You: (.+) \((.+)\)$/.exec(line);
  if (formLine) {
    const note = formLine[2];
    const formAr = formLabelAr(formLine[1]);
    if (note === 'only you') return `أنت: ${formAr} (أنت وحدك)`;
    const crowded = /^crowded, (\d+) others$/.exec(note);
    if (crowded) return `أنت: ${formAr} (مزدحم، ${crowded[1]} غيرك)`;
    const others = /^(\d+) others?$/.exec(note);
    if (others) return `أنت: ${formAr} (${others[1]} غيرك)`;
    return `أنت: ${formAr} (${note})`;
  }
  const priceLine = /^(\$[\d.]+) \(the (.+) band has (\d+) others?\)$/.exec(line);
  if (priceLine) {
    return `${ltr(priceLine[1])} (شريحة ${translatePriceBandAr(priceLine[2])} تضم ${priceLine[3]} غيرك)`;
  }
  const haveNone = /^You have a (bundle|subscription|guarantee); none of the (\d+) others do$/.exec(line);
  if (haveNone) return `لديك ${translateStandoutOfferAr(haveNone[1])}؛ ولا يقدّمه أي من الـ ${haveNone[2]} الآخرين`;
  const haveFew = /^You have a (bundle|subscription|guarantee); only (\d+) of (\d+) others do$/.exec(line);
  if (haveFew) return `لديك ${translateStandoutOfferAr(haveFew[1])}؛ و${haveFew[2]} فقط من ${haveFew[3]} يقدّمونه`;
  const missingMany = /^No (bundle|subscription|guarantee); (\d+) of (\d+) others have one$/.exec(line);
  if (missingMany) return `دون ${translateStandoutOfferAr(missingMany[1])}؛ و${missingMany[2]} من ${missingMany[3]} يقدّمونه`;
  if (line === "Your hero's offers are not read yet") return 'لم تُقرأ عروض منتجك الرئيسي بعد';
  const myRev = /^Your (.+) verified reviews vs the others' median (.+)$/.exec(line);
  if (myRev) return `مراجعاتك الموثّقة ${myRev[1]} مقابل وسيط الآخرين ${myRev[2]}`;
  const noRev = /^No verified reviews yet; the others' median is (.+)$/.exec(line);
  if (noRev) return `لا توجد مراجعات موثّقة بعد؛ وسيط الآخرين ${noRev[1]}`;
  return line;
}

export function translatePositioningOpportunityAr(map: PositioningMap): string {
  const s = map.openOpportunity;
  if (s === 'No store here has a main product with a price in dollars, so prices cannot be compared yet.') {
    return 'لا يوجد متجر هنا لديه منتج رئيسي بسعر بالدولار، لذا لا يمكن مقارنة الأسعار بعد.';
  }
  if (s === 'Only your own store has a price in dollars here. Look up competitors to compare.') {
    return 'متجرك وحده له سعر بالدولار هنا. ابحث عن منافسين للمقارنة.';
  }
  if (s === 'Possible gap so far: no store we have fully read shows high trust at a fair price.') {
    return 'فجوة محتملة حتى الآن: لم نجد ثقة عالية بسعر عادل في المتاجر التي قرأناها بالكامل.';
  }
  const nobody = /^Nobody offers high trust at a fair price yet \(\$([\d.]+) or less, with verified reviews and strong offers\)\. Stores that charge more with weak proof: (\d+)\.$/.exec(s);
  if (nobody) {
    return `لا أحد يقدّم ثقة عالية بسعر عادل بعد (${ltr(`$${nobody[1]}`)} أو أقل مع مراجعات موثّقة وعروض قوية). متاجر تطلب سعرًا أعلى بإثبات ضعيف: ${nobody[2]}.`;
  }
  const existing = /^Stores that already offer high trust at a fair price: (\d+)\. Explain better why your product works, or beat the stores that charge more with weak proof \((\d+)\)\.$/.exec(s);
  if (existing) {
    return `متاجر تقدّم بالفعل ثقة عالية بسعر عادل: ${existing[1]}. وضّح سبب فاعلية منتجك بشكل أفضل، أو تفوّق على المتاجر الأعلى سعرًا بإثبات ضعيف (${existing[2]}).`;
  }
  return s;
}

export function translatePositioningUnreadNoteAr(map: PositioningMap): string | null {
  if (map.unreadStores.length === 1) {
    return `لم نقرأ عروض ${ltr(map.unreadStores[0]!.shopName)} بعد.`;
  }
  if (map.unreadStores.length === 2) {
    return `لم نقرأ عروض ${ltr(map.unreadStores[0]!.shopName)} و${ltr(map.unreadStores[1]!.shopName)} بعد.`;
  }
  if (map.unreadStores.length >= 3) {
    return `لم نقرأ عروض ${formatCountStoresAr(map.unreadStores.length)} بعد.`;
  }
  return null;
}

// ---------- Price map ----------

export const PRICE_TAB_LABEL_AR: Record<UnitTab, string> = {
  pill: 'لكل كبسولة/قرص',
  chew: 'لكل جاميز/قطعة مضغ',
  serving: 'لكل حصة',
  piece: 'لكل قطعة',
  pack: 'لكل عبوة',
  weight: 'لكل 100 غ',
  volume: 'لكل 100 مل',
  product: 'لكل منتج',
};

export const PRICE_UNIT_WORD_AR: Record<UnitTab, string> = {
  pill: 'لكل كبسولة',
  chew: 'لكل جاميز',
  serving: 'لكل حصة',
  piece: 'لكل قطعة',
  pack: 'لكل عبوة',
  weight: 'لكل 100 غ',
  volume: 'لكل 100 مل',
  product: 'لكل منتج',
};

export function translatePriceSummaryAr(summary: string, unitWordAr: string): string {
  const m = /^Cheapest (\S+), most expensive (\S+) per .+?; median (\S+)\.(?: Nobody sells between (\S+) and (\S+) per .+?\.)?$/.exec(summary);
  if (!m) return summary;
  const base = `الأرخص ${m[1]}، الأغلى ${m[2]} ${unitWordAr}؛ الوسيط ${m[3]}.`;
  return m[4] && m[5] ? `${base} لا أحد يبيع بين ${m[4]} و${m[5]} ${unitWordAr}.` : base;
}

export function translatePriceMessageAr(message: string): string {
  if (message === 'Type what product to compare.') return 'اكتب اسم المنتج الذي تريد مقارنته.';
  if (message === 'No products match these words in your looked-up stores.') {
    return 'لا توجد منتجات تطابق هذه الكلمات في المتاجر التي فحصتها.';
  }
  return message;
}

// ---------- What's inside ----------

export const INSIDE_STATUS_AR: Record<InsideStatus, string> = {
  full: 'ملصق كامل كنص',
  amounts: 'الكميات كنص، دون حجم الحصة',
  names: 'الأسماء فقط — دون كميات في نص الصفحة',
  image: 'قد يكون الملصق صورة',
  none: 'لم يُعثر على شيء',
};

export const OLD_INSIDE_NOTE_AR = 'اقرأ الصفحة مجددًا لمعرفة المكونات.';

export function translateInsideFlagAr(flag: string): string {
  if (flag === CLINICAL_FLAG) return 'يدّعي جرعات سريرية — دون كميات في نص الصفحة (لا تُقرأ الصور)';
  if (flag === SHORT_SUPPLY_FLAG) return 'أقل من 30 حصة — 30 حصة لا تعني دائمًا 30 يومًا؛ تحقق من الاستخدام اليومي';
  const blend = /^Hidden doses: proprietary blend(?: \((.+) total\))?$/.exec(flag);
  if (blend) return `جرعات مخفية: خلطة حصرية${blend[1] ? ` (الإجمالي ${blend[1]})` : ''}`;
  return flag;
}

export const translateInsideTagAr = (tag: 'everyone' | 'only one'): string =>
  tag === 'everyone' ? 'عند الجميع' : 'عند متجر واحد فقط';

export function translateInsideCellAr(text: string): string {
  return text
    .replaceAll('in blend', 'ضمن خلطة')
    .replaceAll('listed, no dose', 'مذكور دون جرعة');
}

// ---------- Watch ----------

export const WATCH_TYPE_AR: Record<WatchType, string> = {
  new: 'منتجات جديدة',
  removed: 'محذوف',
  drop: 'تخفيض سعر',
  rise: 'ارتفاع سعر',
  apps: 'تغيير تطبيقات',
  offers: 'تغيير عروض',
  policies: 'تغيير سياسات',
  funnels: 'صفحات قمع',
};

export const WATCH_KIND_AR: Record<ProductChange['kind'], string> = {
  new: 'جديد',
  removed: 'محذوف',
  price: 'السعر',
  app_added: 'تطبيق مضاف',
  app_removed: 'تطبيق محذوف',
  offer_change: 'عرض',
  policy_change: 'سياسة',
  funnel_change: 'صفحة قمع',
};

export function watchSummaryLineAr(r: WatchReport): string {
  const s = r.summary;
  if (s.shopsChanged === 0) return 'لا توجد تغييرات في متاجرك المتتبَّعة.';
  const shopsText = formatArabicCount(s.shopsChanged, {
    one: 'تغيّر متجر واحد',
    two: 'تغيّر متجران',
    few: 'متاجر تغيّرت',
    many: 'متجرًا تغيّر',
    hundred: 'متجر تغيّر',
  });
  const parts = [
    s.newProducts &&
      formatArabicCount(s.newProducts, {
        one: 'منتج جديد واحد',
        two: 'منتجان جديدان',
        few: 'منتجات جديدة',
        many: 'منتجًا جديدًا',
        hundred: 'منتج جديد',
      }),
    s.priceDrops &&
      formatArabicCount(s.priceDrops, {
        one: 'تخفيض سعر واحد',
        two: 'تخفيضا سعر',
        few: 'تخفيضات سعر',
        many: 'تخفيض سعر',
        hundred: 'تخفيض سعر',
      }),
    s.priceRises &&
      formatArabicCount(s.priceRises, {
        one: 'ارتفاع سعر واحد',
        two: 'ارتفاعا سعر',
        few: 'ارتفاعات سعر',
        many: 'ارتفاع سعر',
        hundred: 'ارتفاع سعر',
      }),
    s.removed && `${s.removed.toLocaleString('en')} محذوف`,
    s.appChanges &&
      formatArabicCount(s.appChanges, {
        one: 'تغيير تطبيق واحد',
        two: 'تغييرا تطبيقات',
        few: 'تغييرات تطبيقات',
        many: 'تغيير تطبيق',
        hundred: 'تغيير تطبيق',
      }),
    s.offerChanges &&
      formatArabicCount(s.offerChanges, {
        one: 'تغيير عرض واحد',
        two: 'تغييرا عروض',
        few: 'تغييرات عروض',
        many: 'تغيير عرض',
        hundred: 'تغيير عرض',
      }),
    s.policyChanges &&
      formatArabicCount(s.policyChanges, {
        one: 'تغيير سياسة واحد',
        two: 'تغييرا سياسات',
        few: 'تغييرات سياسات',
        many: 'تغيير سياسة',
        hundred: 'تغيير سياسة',
      }),
    s.funnelChanges &&
      formatArabicCount(s.funnelChanges, {
        one: 'صفحة قمع جديدة',
        two: 'صفحتا قمع جديدتان',
        few: 'صفحات قمع جديدة',
        many: 'صفحة قمع جديدة',
        hundred: 'صفحة قمع جديدة',
      }),
  ].filter(Boolean);
  return `${shopsText}: ${parts.join('، ')}.`;
}

export function watchChangeTextAr(c: ProductChange, currency: string | null): string {
  switch (c.kind) {
    case 'new':
      return `${c.title} (${money(c.newPrice, currency)})`;
    case 'removed':
    case 'app_added':
    case 'app_removed':
      return c.title;
    case 'price':
      return `${c.title} \u2066${money(c.oldPrice, currency)} → ${money(c.newPrice, currency)}\u2069`;
    case 'offer_change':
      return `${c.title}${c.detail ? ` (${localizeChangeDetail(c.detail, 'ar')})` : ''}`;
    case 'policy_change':
    case 'funnel_change':
      return c.detail ? localizeChangeDetail(c.detail, 'ar') : c.title;
  }
}

// ---------- Demand (Wikipedia & FDA) ----------

export function translateDemandSentenceAr(series: WikiSeries): string {
  if (series.unread) return 'تعذرت قراءة Wikipedia الآن. حاول مرة أخرى بعد بضع دقائق.';
  if (!series.article && series.points.length === 0) {
    return `لم يُعثر على مقال مطابق في ${series.lang === 'en' ? 'Wikipedia الإنجليزية' : 'Wikipedia الألمانية'}.`;
  }
  if (series.points.length === 0) return 'لا توجد مشاهدات في Wikipedia.';
  if (series.points.length < 6) {
    return `آخر شهر: ${series.latestMonth.toLocaleString('en')} مشاهدة (يلزم 6 أشهر لإظهار الاتجاه).`;
  }
  const avg = Math.round(series.points.slice(-3).reduce((sum, p) => sum + p.views, 0) / 3).toLocaleString('en');
  if (series.changePercent === null) {
    return `متوسط آخر 3 أشهر: ${avg} مشاهدة/شهر.`;
  }
  const sign = series.changePercent > 0 ? '+' : '';
  return `متوسط آخر 3 أشهر: ${avg} مشاهدة/شهر (${sign}${series.changePercent}% مقارنة بالأشهر الثلاثة السابقة).`;
}

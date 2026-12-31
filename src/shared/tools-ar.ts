import type {
  CreativeBottleneckVerdict,
  GoogleShoppingAudit,
  GoogleShoppingInput,
  MetaAdSetInput,
  MetaDoctorVerdict,
} from './ads-doctor.ts';
import type {
  CreativeMatrixSummary,
  HookInspection,
} from './creative-matrix.ts';
import { AWARENESS_LABELS } from './creative-matrix.ts';
import type {
  AvatarRole,
  AwarenessStage,
  DeepDesireCategory,
  DossierCheck,
  DossierInput,
  DossierResult,
} from './dossier.ts';
import { AWARENESS_STAGE_META, DEEP_DESIRE_CATEGORIES } from './dossier.ts';
import { formatArabicCount, type Lang } from './i18n.ts';
import type {
  GateStatus,
  HeroCandidateInput,
  HeroCandidateResult,
  HeroGateCheck,
  NinePdpAudit,
  PdpBlockId,
  ProductForm,
} from './product-gate.ts';
import { PRODUCT_FORMS } from './product-gate.ts';
import type { PacedScriptResult } from './script-pacer.ts';
import type {
  ItemStatus,
  TeardownGroup,
  TeardownItem,
  TeardownItemId,
} from './teardown.ts';
import {
  CLAIMS_TITLE,
  NOT_PRODUCT_NOTE,
  OLD_TEARDOWN_NOTE,
  PRESSURE_TITLE,
  SCORE_LABEL,
  STATIC_NOTE,
  TEARDOWN_ITEMS,
} from './teardown.ts';
import {
  QUOTE_SOURCE_LABELS,
  type AdAwareness,
  type AdFormat,
  type ItemSort,
  type QuoteSource,
} from './types.ts';
import { VOICE_LABELS, type VoiceKind } from './voice.ts';

// ---------- Hero Product Validator ----------

export const PRODUCT_FORM_LABELS_AR: Record<ProductForm, string> = {
  capsule: 'كبسولات / أقراص',
  softgel: 'كبسولات هلامية',
  gummy: 'علكات (Gummy)',
  powder: 'مسحوق / مشروب',
  liquid: 'سائل / قطرات',
  chew: 'مضغ (بشري / للحيوانات)',
  topical: 'كريم / سيروم موضعي',
  device: 'جهاز / أداة (شراء لمرة واحدة)',
};

export function localizeProductFormLabel(id: ProductForm, fallback: string, lang: Lang): string {
  return lang === 'ar' ? PRODUCT_FORM_LABELS_AR[id] ?? fallback : fallback;
}

export const HERO_PRESET_LABELS_AR: Record<string, string> = {
  'pass-sleep': 'جيد · مركب معادن للنوم',
  'warn-gummy': 'راجع · علكة بمكونين',
  'fail-trap': 'أصلح · فخ جهاز GLP-1',
};

export function localizeHeroPresetLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? HERO_PRESET_LABELS_AR[id] ?? fallback : fallback;
}

export function localizeHeroVerdict(verdict: GateStatus, lang: Lang): string {
  if (lang === 'en') return verdict === 'pass' ? 'Good' : verdict === 'warn' ? 'Check' : 'Fix';
  return verdict === 'pass' ? 'جيد' : verdict === 'warn' ? 'راجع' : 'أصلح';
}

export const HERO_CHECK_LABELS_AR: Record<HeroGateCheck['id'], string> = {
  form: 'يُستهلك ويُعاد شراؤه',
  cycle: 'إعادة تعبئة 30 / 60 / 90 يومًا',
  blend: '3 مكونات فعّالة أو أكثر',
  seasonal: 'طلب طوال العام',
  claims: 'صياغة إعلانية آمنة',
  sophistication: 'مستوى تشبّع السوق (3–4)',
  'meta-ads': '100 إعلان نشط أو أكثر على Meta',
  'amazon-rating': 'تقييم 4.2★ أو أعلى',
};

export function localizeHeroResult(
  input: HeroCandidateInput,
  res: HeroCandidateResult,
  lang: Lang,
): { summary: string; checks: HeroGateCheck[] } {
  if (lang === 'en') return { summary: res.summary, checks: res.checks };

  const formMeta = PRODUCT_FORMS.find((f) => f.id === input.form) ?? PRODUCT_FORMS[0]!;
  const formLabel = PRODUCT_FORM_LABELS_AR[formMeta.id] ?? formMeta.label;
  const redClaims = res.blockedClaims.filter((c) => c.rule.level === 'red');
  const amberClaims = res.blockedClaims.filter((c) => c.rule.level === 'amber');

  const detailById: Record<HeroGateCheck['id'], string> = {
    form: formMeta.consumable
      ? `${formLabel} يُستهلك بانتظام ويعود العميل لشرائه.`
      : 'الأدوات والأجهزة تُباع مرة واحدة ونادرًا ما تجلب طلبات متكررة.',
    cycle:
      input.cycleDays > 0
        ? `دورة إعادة شراء ${input.cycleDays} يومًا تناسب الطلبات المتكررة المستقرة.`
        : 'لا توجد دورة إعادة تعبئة — يصعب بناء مبيعات متكررة.',
    blend:
      input.ingredientCount >= 2
        ? `${input.ingredientCount} مكونات فعّالة تصعّب حروب الأسعار مع المقلّدين.`
        : 'منتج بمكون واحد: يسهل تقليده وخفض سعره على Amazon.',
    seasonal: input.nonSeasonal
      ? 'الطلب المستمر طوال العام يبقي تكاليف الإعلانات مستقرة.'
      : 'الطلب الموسمي يقطع سلسلة الطلبات المتكررة.',
    claims:
      redClaims.length > 0
        ? `خطر حظر إعلاني أحمر: ${redClaims.map((c) => c.match).join(', ')}.`
        : amberClaims.length > 0
          ? `تحتاج إلى إثبات أو صياغة أخف: ${amberClaims.map((c) => c.match).join(', ')}.`
          : 'لم يُعثر على عبارات طبية أو هرمونية أو GLP-1 محظورة.',
    sophistication:
      input.sophisticationLevel >= 2 && input.sophisticationLevel <= 4
        ? `المستوى ${input.sophisticationLevel}: هناك مساحة للتميّز بآلية العمل والعرض.`
        : input.sophisticationLevel === 1
          ? 'أسواق المستوى 1 تحتاج إلى شرح وتثقيف مكثف أولًا.'
          : 'المستوى 5 سوق مزدحم — مشترون متشككون وCPA مرتفع.',
    'meta-ads':
      input.metaAdsCount >= 100
        ? `${input.metaAdsCount} إعلانًا نشطًا تؤكد أن المشترين ينفقون المال هنا.`
        : input.metaAdsCount >= 50
          ? `${input.metaAdsCount} إعلانًا نشطًا — إثبات متوسط؛ راجع الطلب في الصفحة الأولى من Amazon.`
          : `${input.metaAdsCount} إعلانًا نشطًا فقط — طلب مدفوع ضعيف (أقل من 50).`,
    'amazon-rating':
      input.amazonRating >= 4.0
        ? `تقييم ${input.amazonRating.toFixed(1)}★ يظهر رضا المشترين عن النتيجة؛ اقرأ مراجعات 3★ لاكتشاف الفجوات.`
        : `تقييم ${input.amazonRating.toFixed(1)}★ (أقل من 4.0★) يشير إلى شكاوى حقيقية في الجودة أو المنتج.`,
  };

  const checks: HeroGateCheck[] = res.checks.map((ch) => ({
    ...ch,
    label: HERO_CHECK_LABELS_AR[ch.id] ?? ch.label,
    detail: detailById[ch.id] ?? ch.detail,
  }));

  const warnLabels = checks.filter((c) => c.status === 'warn').map((c) => c.label).join('، ');
  const failLabels = checks.filter((c) => c.status === 'fail').map((c) => c.label).join('، ');

  const summary =
    res.verdict === 'pass'
      ? `فكرة منتج قوية (${res.score}/100)${res.geoArbitrage ? ' · حصة US تبلغ 85%+: هناك فرصة للإطلاق في UK/CA/AU/NZ بمنافسة أقل.' : '.'}`
      : res.verdict === 'warn'
        ? `راجع بدقة (${res.score}/100): عزّز ${warnLabels} قبل التواصل مع الموردين.`
        : `أصلح أو تجاوز (${res.score}/100): لم تنجح في ${failLabels}.`;

  return { summary, checks };
}

// ---------- 9-Block PDP Audit ----------

export const PDP_BLOCK_LABELS_AR: Record<PdpBlockId, string> = {
  promise: '1. الوعد الرئيسي أعلى الصفحة',
  benefits: '2. الفوائد الحسية والعاطفية',
  timeline: '3. الجدول الزمني للنتائج (الأسبوع 1 إلى اليوم 30+)',
  comparison: '4. نحن مقابلهم وآلية العمل الجذرية',
  'daily-cost': '5. التكلفة اليومية ($X/يوم)',
  'lab-authority': '6. المختبر / COA / موثوقية الخبراء',
  reviews: '7. أداة مراجعات موثّقة',
  offer: '8. هيكلة العرض (باقات + اشتراك)',
  'trust-faq': '9. الضمان والإرجاع والأسئلة الشائعة للاعتراضات',
};

export const PDP_BLOCK_TIPS_AR: Record<PdpBlockId, string> = {
  promise: 'نتيجة واضحة + الفئة المستهدفة + آلية العمل الرئيسية في الجزء الأول من الصفحة.',
  benefits: 'حوّل المكونات إلى نتائج يشعر بها المشتري لا مواصفات جافة.',
  timeline: 'اعرض مراحل واقعية (الأسبوع 1، الأسبوع 4، اليوم 90) ليواصل العملاء الاشتراك.',
  comparison: 'قارن آلية منتجك بما جرّبه العميل سابقًا ولم ينجح معه.',
  'daily-cost': 'أعد صياغة سعر العبوة (40–80$) ليظهر كـ 1.13$ يوميًا تقريبًا (أقل من كوب قهوة).',
  'lab-authority': 'اعرض شهادة COA لكل دفعة وشارة GMP وجرعات واضحة — لا خلطات مخفية.',
  reviews: 'مراجعات حقيقية موثّقة مصنّفة حسب النتائج وفئات العملاء، لا نجوم غير موثّقة.',
  offer: 'رتّب باقات 1/2/3 عبوات بهامش 65–75% واجعل الاشتراك مع التوفير هو الخيار الافتراضي.',
  'trust-faq': 'ضمان واضح 30–60 يومًا + أسئلة شائعة تغطي الطعم والأدوية والشحن والإلغاء في أي وقت.',
};

export const PDP_BLOCK_ANGLES_AR: Record<PdpBlockId, string> = {
  offer: 'تفوّق على الباقات الضعيفة بعرض واضح 1/2/3 عبوات مع اشتراك افتراضي وهدية مجانية.',
  comparison: 'أضف جدولًا بسيطًا (نحن مقابلهم) يوضح لماذا فشلت الحلول السابقة.',
  timeline: 'أضف جدولًا زمنيًا للأسبوع 1 / الأسبوع 4 / اليوم 90 لرفع ثقة الطلب الأول والاحتفاظ بالعميل.',
  'lab-authority': 'انشر شهادة COA للدفعة والمنطق العلمي والجرعات الشفافة.',
  'daily-cost': 'اعرض التكلفة اليومية ($X/يوم مقابل القهوة) بجانب السعر.',
  reviews: 'اربط مراجعات Judge.me أو Okendo الموثّقة المصنّفة حسب نوع المشتري.',
  'trust-faq': 'أضف ضمانًا سلسًا وأسئلة شائعة حول الإلغاء في أي وقت والأمان.',
  benefits: 'أعد كتابة المواصفات الجافة كفوائد عاطفية مرتبطة بأهم رغبات العميل.',
  promise: 'اجعل العنوان الرئيسي أدق بذكر الجمهور المستهدف والآلية والمدة الزمنية.',
};

export function localizeNinePdpAudit(audit: NinePdpAudit, lang: Lang): NinePdpAudit {
  if (lang === 'en') return audit;
  return {
    ...audit,
    blocks: audit.blocks.map((b) => ({
      ...b,
      label: PDP_BLOCK_LABELS_AR[b.id] ?? b.label,
      tip: PDP_BLOCK_TIPS_AR[b.id] ?? b.tip,
    })),
    threeWeakestToBeat: audit.threeWeakestToBeat.map((w) => ({
      ...w,
      label: PDP_BLOCK_LABELS_AR[w.id] ?? w.label,
      angle: PDP_BLOCK_ANGLES_AR[w.id] ?? w.angle,
    })),
  };
}

// ---------- Script Pacer ----------

export const SCRIPT_TEMPLATE_LABELS_AR: Record<string, string> = {
  'ugc-problem': 'إعلان مشكلة يومية (30ث)',
  'vsl-mechanism': 'فيديو آلية العمل (45ث)',
  'kling-broll': 'مشاهد فيديو AI (28ث)',
};

export function localizeScriptTemplateLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? SCRIPT_TEMPLATE_LABELS_AR[id] ?? fallback : fallback;
}

export function localizePacedSummary(paced: PacedScriptResult, lang: Lang): string {
  if (lang === 'en') return paced.summary;
  if (paced.beats.length === 0) {
    return 'الصق النص الإعلاني (مشهد واحد لكل سطر) لفحص توقيت 2.5 كلمة/ثانية والعبارات الخطرة.';
  }
  const overCount = paced.beats.filter((b) => b.tooLong).length;
  const words = formatArabicCount(paced.totalWords, {
    one: 'كلمة واحدة',
    two: 'كلمتين',
    few: 'كلمات',
    many: 'كلمة',
    hundred: 'كلمة',
  });
  if (overCount > 0) {
    const lines = formatArabicCount(overCount, {
      one: 'سطر واحد',
      two: 'سطرين',
      few: 'أسطر',
      many: 'سطرًا',
      hundred: 'سطر',
    });
    return `الإجمالي ${paced.totalSeconds} ثانية (${words}). قسّم ${lines} تتجاوز ${paced.maxBeatSeconds} ثوانٍ${paced.mode === 'kling' ? ' (استهدف ~7 ثوانٍ لكل مقطع AI)' : ''}.`;
  }
  const allLines = formatArabicCount(paced.beats.length, {
    one: 'السطر الوحيد مناسب',
    two: 'السطران مناسبان',
    few: 'جميع الأسطر الـ',
    many: 'جميع الأسطر الـ',
    hundred: 'جميع الأسطر الـ',
  });
  if (paced.beats.length <= 2) {
    return `الإجمالي ${paced.totalSeconds} ثانية (${words}). ${allLines} لأقل من ${paced.maxBeatSeconds} ثوانٍ.`;
  }
  return `الإجمالي ${paced.totalSeconds} ثانية (${words}). جميع الأسطر (${paced.beats.length}) أقل من ${paced.maxBeatSeconds} ثوانٍ.`;
}

// ---------- Ads Doctor ----------

export const META_PRESET_LABELS_AR: Record<string, string> = {
  'lp-bottleneck': 'نقرات بلا مبيعات',
  'kill-24h': 'إيقاف مبكر عند 24 ساعة',
  'scale-winner': 'رابح عند 48 ساعة (+20%)',
  'fatigue-rotate': 'إعلان مرهق',
};

export function localizeMetaPresetLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? META_PRESET_LABELS_AR[id] ?? fallback : fallback;
}

export const GOOGLE_RED_LINE_LABELS_AR: Record<string, string> = {
  address: '1. عنوان عمل حقيقي وهاتف في التذييل + Google Merchant Center (دون صندوق بريد وهمي)',
  policies: '2. صفحات الشحن والاسترداد والخصوصية متطابقة وروابطها واضحة في التذييل',
  'price-match': '3. السعر والعملة والتوفر في الـ Feed تطابق صفحة المنتج 1:1 (شامل الضريبة والشحن)',
  'no-claims': '4. خلو العنوان وصفحة المنتج من عبارات الشفاء والأمراض وGLP-1 وتنظيم الهرمونات',
  'clean-gtin': '5. باركود صحيح (GTIN/MPN) أو اسم البراند + Identifier Exists = FALSE للمنتجات الخاصة',
  checkout: '6. صفحة دفع HTTPS عاملة وتقبل البطاقات قبل المراجعة',
  images: '7. صورة منتج رئيسية نظيفة (دون شارات "خصم 50%" على خلفية بيضاء)',
  contact: '8. بريد إلكتروني بنفس دومين المتجر (مثل support@brand.com لا Gmail)',
  'no-dropship': '9. مدد توصيل واقعية ومعلنة بوضوح (دون إخفاء تأخير الشحن الطويل)',
  'one-account': '10. حساب Google Merchant Center واحد نظيف بدومين موثّق قبل الإنفاق',
};

export function localizeGoogleRedLineLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? GOOGLE_RED_LINE_LABELS_AR[id] ?? fallback : fallback;
}

export function localizeMetaVerdict(
  m: MetaAdSetInput,
  verdict: MetaDoctorVerdict,
  lang: Lang,
): MetaDoctorVerdict {
  if (lang === 'en') return verdict;

  if (m.spend <= 0) {
    return {
      ...verdict,
      title: 'أدخل إنفاقًا فعليًا (أكبر من $0)',
      reason: 'الإنفاق $0 — أدخل نتائج إعلانات Meta الفعلية خلال 24 ساعة أو 48 ساعة أو 7 أيام لمعرفة الخطوة التالية.',
      nextStep: 'أدخل الإنفاق وأقصى تكلفة إعلان للبيع والمبيعات وCTR للروابط وCPC للروابط ونسبة مشاهدة 3 ثوانٍ والتكرار.',
    };
  }
  if (m.breakEvenCpp <= 0) {
    return {
      ...verdict,
      title: 'أدخل أقصى تكلفة إعلان للبيع (أكبر من $0)',
      reason: 'أقصى تكلفة إعلان للبيع $0 — حدّدها من أداة تخطيط الأسعار قبل إيقاف أو زيادة الميزانية.',
      nextStep: 'راجع تخطيط الأسعار أو تقرير أي متجر لمعرفة الحد الأقصى للتكلفة الإعلانية لكل عملية بيع.',
    };
  }

  const cpp = m.purchases > 0 ? m.spend / m.purchases : Infinity;
  switch (verdict.action) {
    case 'rollback-minus-10':
      return {
        ...verdict,
        title: `خفّض الميزانية -10% ($${cpp.toFixed(2)} لكل بيع > الحد $${m.breakEvenCpp.toFixed(2)})`,
        reason: 'ارتفعت تكلفة الإعلان لكل بيع فوق الحد الذي يمكنك تحمله.',
        nextStep: 'خفّض الميزانية بنسبة -10% كل 48 ساعة بدل إيقاف مجموعة إعلانية ما زالت تحقق مبيعات.',
      };
    case 'scale-plus-20':
      return {
        ...verdict,
        title: `ارفع الميزانية +20% ($${cpp.toFixed(2)} لكل بيع)`,
        reason: '3 مبيعات أو أكثر بتكلفة أقل بكثير من الحد الأقصى لتكلفة البيع (CPP).',
        nextStep: 'ارفع الميزانية بحد أقصى +20% كل 48 ساعة وراقب إجمالي عائد المتجر من الإعلانات (ROAS).',
      };
    case 'fix-landing-page':
      return {
        ...verdict,
        title: 'الإعلان يعمل — أصلح صفحة المنتج أو العرض',
        reason: `نسبة النقر على الرابط ${m.linkCtrPercent.toFixed(2)}% (≥1.5%) وCPC ${m.linkCpc.toFixed(2)}$ تُظهر اهتمامًا قويًا مع 0 مبيعات — افحص خرائط Microsoft Clarity واحتكاك صفحة الدفع.`,
        nextStep: 'راجع العنوان الرئيسي وأسعار الباقات مقابل المنافسين وسرعة التحميل على الجوال في Clarity.',
      };
    case 'kill-24h':
      return {
        ...verdict,
        title: 'أوقف عند 24 ساعة (نقرات مكلفة أو ضعيفة)',
        reason: `تم إنفاق ≥1x من أقصى تكلفة بيع ($${m.spend.toFixed(0)}) مع 0 مبيعات وCPC ${m.linkCpc.toFixed(2)}$ وCTR ${m.linkCtrPercent.toFixed(2)}%.`,
        nextStep: 'أوقف هذه المجموعة الإعلانية عند 24 ساعة واختبر افتتاحية جديدة.',
      };
    case 'kill-48h':
      return {
        ...verdict,
        title: 'أوقف عند 48 ساعة (1.5x من الحد الأقصى، 0 مبيعات)',
        reason: `تم إنفاق $${m.spend.toFixed(0)} (≥1.5x من أقصى تكلفة بيع) خلال ${m.daysRunning} أيام مع 0 مبيعات${m.addToCarts === 0 ? ' و0 إضافات للسلة' : ''}.`,
        nextStep: 'أوقف المجموعة وانقل الميزانية إلى الإعلانات ذات أقوى افتتاحيات.',
      };
    case 'rotate-creative':
      return {
        ...verdict,
        title: 'الإعلان يرهق الجمهور / أول 3 ثوانٍ ضعيفة (<25%)',
        reason: `الظهور ${m.frequency.toFixed(1)} مرة لكل شخص أو مشاهدة 3 ثوانٍ بنسبة ${m.hookRatePercent.toFixed(0)}% يشير إلى تشبّع الجمهور.`,
        nextStep: 'صوّر 3 افتتاحيات جديدة لأول 3 ثوانٍ فوق جسم الفيديو الرابح.',
      };
    case 'hold':
    default:
      return {
        ...verdict,
        title: 'اثبت على الإعدادات (احترم نافذة التعلّم 7 أيام)',
        reason: 'الأرقام لا تزال ضمن النطاق الطبيعي للتعلّم؛ تجنّب التعديل قبل استقرار بيانات 48 ساعة إلى 7 أيام.',
        nextStep: 'راقب CTR للروابط (≥1.5%) ونسبة مشاهدة 3 ثوانٍ (≥25%) وإضافات السلة يوميًا دون إعادة ضبط التعلّم.',
      };
  }
}

export function localizeCreativeBottleneck(
  input: {
    hookRatePercent: number;
    linkCtrPercent: number;
    purchases: number;
    spend: number;
    breakEvenCpp: number;
  },
  verdict: CreativeBottleneckVerdict,
  lang: Lang,
): CreativeBottleneckVerdict {
  if (lang === 'en') return verdict;
  if (input.spend <= 0) {
    return {
      ...verdict,
      label: 'بانتظار بيانات الإنفاق (> $0)',
      detail: 'أدخل الإنفاق ونسبة مشاهدة 3 ثوانٍ وCTR للروابط لفحص الافتتاحية مقابل جسم الفيديو.',
    };
  }
  switch (verdict.focus) {
    case 'full-reset':
      return {
        ...verdict,
        label: 'افتتاحية ونقرات ضعيفة · اختبر زاوية جديدة',
        detail: 'كلٌ من مشاهدة 3 ثوانٍ (<25%) وCTR للروابط (<1%) منخفضان — جرّب مشكلة أو رغبة جديدة للعميل.',
      };
    case 'rewrite-body':
      return {
        ...verdict,
        label: 'احتفظ بالافتتاحية · أعد كتابة جسم الفيديو',
        detail: `نسبة مشاهدة 3 ثوانٍ قوية (${input.hookRatePercent.toFixed(0)}%) وتوقف التمرير، لكن CTR (${input.linkCtrPercent.toFixed(2)}%) ينخفض — احتفظ بالسطر الأول وأعد كتابة الوسط والدعوة لاتخاذ إجراء.`,
      };
    case 'new-hooks':
      return {
        ...verdict,
        label: 'جسم الفيديو يبيع · صوّر 3 افتتاحيات جديدة',
        detail: 'ينقر المشترون أو يشترون بعد تجاوز البداية، لذا احتفظ بجسم الفيديو واختبر 3 افتتاحيات أقوى لأول 3 ثوانٍ.',
      };
    case 'landing-page':
      return {
        ...verdict,
        label: 'الإعلان قوي · افحص صفحة المنتج في Clarity',
        detail: 'نجحت نسبة مشاهدة 3 ثوانٍ (≥25%) وCTR للروابط (≥1.5%) مع 0 مبيعات — افحص وضوح صفحة المنتج وباقات العرض.',
      };
    case 'healthy':
    default:
      return {
        ...verdict,
        label: 'الافتتاحية والنقرات على المسار الصحيح',
        detail: 'راقب مشاهدة 3 ثوانٍ (≥25%) وCTR للروابط (≥1.5%) ومشاهدي 75%/95% من الفيديو معًا.',
      };
  }
}

export function localizeGoogleRoasNote(
  g: GoogleShoppingInput,
  audit: GoogleShoppingAudit,
  lang: Lang,
): string {
  if (lang === 'en') return audit.roasNote;
  switch (audit.roasAction) {
    case 'pause-2x-cpo':
      return `أوقف المنتج أو المجموعة الإعلانية: وصلت تكلفة الطلب ($${g.currentCpo.toFixed(2)}) إلى ضعف الحد الأقصى ($${g.breakEvenCpo.toFixed(2)}) أو أكثر.`;
    case 'scale-plus-20':
      return `ارفع الميزانية +20%: عائد $${g.currentRoas.toFixed(2)} لكل دولار إعلان يتفوق على نقطة التعادل ($${g.breakEvenRoas.toFixed(2)}) بـ 20% أو أكثر.`;
    case 'hold-plus-10':
      return `أبقِ الميزانية أو ارفعها +10%: عائد $${g.currentRoas.toFixed(2)} لكل دولار إعلان فوق نقطة التعادل؛ احجب كلمات البحث غير المناسبة أسبوعيًا.`;
    case 'tighten-negatives':
    default:
      return 'أقل من نقطة التعادل: احجب كلمات البحث غير المرتبطة واضبط عناوين المنتجات.';
  }
}

// ---------- Customer Words / Voice ----------

export const VOICE_LABELS_AR: Record<VoiceKind, string> = {
  desire: 'رغبة',
  pain: 'ألم',
  objection: 'اعتراض',
  result: 'نتيجة',
};

export function localizeVoiceLabel(kind: VoiceKind, lang: Lang): string {
  return lang === 'ar' ? VOICE_LABELS_AR[kind] : VOICE_LABELS[kind];
}

export const QUOTE_SOURCE_LABELS_AR: Record<QuoteSource, string> = {
  youtube: 'YouTube',
  amazon: 'Amazon',
  store: 'مراجعات المتجر',
  reddit: 'Reddit',
  email: 'بريد إلكتروني',
  other: 'أخرى',
};

export function localizeQuoteSourceLabel(source: QuoteSource, lang: Lang): string {
  return lang === 'ar' ? QUOTE_SOURCE_LABELS_AR[source] : QUOTE_SOURCE_LABELS[source];
}

export const SAMPLE_PACK_LABELS_AR: Record<string, string> = {
  'sleep-supplement': 'مراجعات مكمل نوم',
  'pet-joints': 'مراجعات مضغ مفاصل الكلاب',
};

export function localizeSamplePackLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? SAMPLE_PACK_LABELS_AR[id] ?? fallback : fallback;
}

export function formatSentencesCount(n: number, lang: Lang): string {
  if (lang === 'en') return `${n} sentence${n === 1 ? '' : 's'}`;
  return formatArabicCount(n, {
    one: 'جملة واحدة',
    two: 'جملتين',
    few: 'جمل',
    many: 'جملة',
    hundred: 'جملة',
  });
}

// ---------- Dossier / Buyer Profile ----------

export const AWARENESS_STAGE_META_AR: Record<AwarenessStage, { name: string; launchFit: string }> = {
  1: {
    name: '1. غير واعٍ بالمشكلة',
    launchFit: 'استخدم ~10% من إعلانات الجمهور البارد (قصص فضول دون ذكر اسم المنتج في السطر الأول).',
  },
  2: {
    name: '2. واعٍ بالمشكلة',
    launchFit: '60% من نواة الإطلاق البارد: يشعر العميل بالألم يوميًا ولم يختر نوع الحل بعد.',
  },
  3: {
    name: '3. واعٍ بالحل',
    launchFit: '30% من نواة الإطلاق البارد: يبحث العميل عن آلية عمل جذرية أفضل.',
  },
  4: {
    name: '4. واعٍ بالمنتج',
    launchFit: 'لإعادة الاستهداف والمقارنة فقط (يعرف العميل منتجات مشابهة مسبقًا).',
  },
  5: {
    name: '5. الأكثر وعيًا',
    launchFit: 'لعروض البريد واسترجاع السلة الدافئة فقط — أضيق من التوسع في الإعلانات الباردة.',
  },
};

export function localizeAwarenessStageMeta(
  stage: AwarenessStage,
  lang: Lang,
): { name: string; launchFit: string } {
  return lang === 'ar' ? AWARENESS_STAGE_META_AR[stage] : AWARENESS_STAGE_META[stage];
}

export const DEEP_DESIRE_LABELS_AR: Record<DeepDesireCategory, { label: string; hint: string }> = {
  body: { label: 'الجسد', hint: 'الراحة، حركة أخف، سهولة جسدية' },
  appearance: { label: 'المظهر', hint: 'بشرة صافية، قوام، مظهر مرتاح وشاب' },
  performance: { label: 'الأداء', hint: 'تركيز حاد، قدرة على التحمّل، إنجاز العمل بقوة' },
  'well-being': { label: 'الرفاه النفسي', hint: 'هدوء المزاج، صبر مع العائلة، تعافٍ ليلي عميق' },
};

export function localizeDeepDesireMeta(id: DeepDesireCategory, lang: Lang): { label: string; hint: string } {
  if (lang === 'ar') return DEEP_DESIRE_LABELS_AR[id];
  const meta = DEEP_DESIRE_CATEGORIES.find((c) => c.id === id);
  return { label: meta?.label ?? id, hint: meta?.hint ?? '' };
}

export const DOSSIER_EXAMPLE_LABELS_AR: Record<string, string> = {
  'sleep-complex': 'RestRoot · مركب النوم',
  'pet-mobility': 'StridePaws · مضغ للكلاب الكبيرة',
};

export function localizeDossierExampleLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? DOSSIER_EXAMPLE_LABELS_AR[id] ?? fallback : fallback;
}

export const AVATAR_ROLE_LABELS_AR: Record<AvatarRole, string> = {
  'self-buyer': 'مشتري لنفسه',
  'caregiver-gift': 'شريك / مُهدٍ / زاوية ثانية',
  custom: 'مخصّص',
};

export function localizeAvatarRole(role: AvatarRole, lang: Lang): string {
  return lang === 'ar' ? AVATAR_ROLE_LABELS_AR[role] ?? role : role;
}

export function localizeDossierResult(
  input: DossierInput,
  res: DossierResult,
  lang: Lang,
): { summary: string; swapTestReason: string; checks: DossierCheck[] } {
  if (lang === 'en') {
    return { summary: res.summary, swapTestReason: res.swapTest.reason, checks: res.checks };
  }

  const statement = input.positioningStatement.trim();
  const words = statement ? statement.split(/\s+/).filter(Boolean) : [];
  const comp = input.competitorName.trim();
  const swapTestReason = !statement
    ? 'اكتب عبارة تموضع: لمن [فئة ضيقة] يعاني من [الألم]، يقدّم [البراند] [آلية العمل الجذرية] ليصل إلى [النتيجة].'
    : words.length < 12
      ? 'قصيرة جدًا (أقل من 12 كلمة) — أضف الجمهور الدقيق وآلية العمل حتى لا يتمكن المنافس من استبدال الاسم.'
      : comp && statement.toLowerCase().includes(comp.toLowerCase())
        ? `تجنّب ذكر "${comp}" داخل وعد التموضع الخاص بك.`
        : !input.rootMechanism.trim()
          ? 'حدّد آلية العمل الجذرية أولًا؛ دونها يمكن لأي منافس وضع شعاره على العبارة نفسها.'
          : 'الجمهور المحدد مع آلية العمل الجذرية يجتاز اختبار استبدال الاسم.';

  const redClaims = res.blockedClaims.filter((c) => c.rule.level === 'red');
  const amberClaims = res.blockedClaims.filter((c) => c.rule.level === 'amber');
  const desiresOk = Boolean(input.surfaceDesire.trim() && input.deepDesire.trim());
  const mechOk = Boolean(input.usp.trim() && input.failedSolutionsWhy.trim() && input.rootMechanism.trim());

  const labels: Record<DossierCheck['id'], string> = {
    avatars: 'بطاقتا مشترين فأكثر (2+)',
    awareness: 'مرحلة وعي الإطلاق البارد (2–3)',
    desires: 'الرغبة السطحية مقابل العميقة',
    mechanism: 'الميزة ← فشل السابق ← آلية العمل',
    'swap-test': 'اختبار استبدال اسم البراند',
    claims: 'فحص سياسات الإعلانات',
  };

  const details: Record<DossierCheck['id'], string> = {
    avatars:
      res.avatarCount >= 2
        ? `تم ملء ${res.avatarCount} شخصيات مشترين مختلفة (جاهزة لإعلانات بزوايا متعددة).`
        : `تم ملء ${res.avatarCount}/2 فقط — أضف زاوية المشتري لنفسه وزاوية الشريك أو المشتري الثاني.`,
    awareness: AWARENESS_STAGE_META_AR[input.targetAwareness].launchFit,
    desires: desiresOk
      ? `مرتكز على رغبة عاطفية (${DEEP_DESIRE_LABELS_AR[input.deepDesireCategory].label}) لا على ميزات سطحية فقط.`
      : 'املأ الرغبة السطحية والدافع العاطفي الأعمق خلفها.',
    mechanism: mechOk
      ? 'سلسلة تغيير القناعات مكتملة وجاهزة لتثقيف مشتري المرحلتين 2 و3.'
      : 'اشرح لماذا فشلت الحلول القديمة قبل تقديم آلية عملك الفريدة.',
    'swap-test': swapTestReason,
    claims:
      redClaims.length > 0
        ? `وُجدت عبارات حظر حمراء: ${redClaims.map((c) => c.match).join(', ')}.`
        : amberClaims.length > 0
          ? `تحتاج إلى عبارات مدعومة بإثبات: ${amberClaims.map((c) => c.match).join(', ')}.`
          : 'تبدو صياغة الآلية والتموضع آمنة وفق السياسات.',
  };

  const checks: DossierCheck[] = res.checks.map((ch) => ({
    ...ch,
    label: labels[ch.id] ?? ch.label,
    detail: details[ch.id] ?? ch.detail,
  }));

  const summary =
    res.verdict === 'pass'
      ? 'ملف المشتري مكتمل: 2+ شخصيات، وسلسلة آلية واضحة، واجتياز اختبار الاستبدال وملاءمة الوعي البارد.'
      : res.verdict === 'warn'
        ? 'الملف قابل للاستخدام مع تحذيرات: اضبط مرحلة الوعي أو عبارات الإثبات قبل إطلاق الإعلانات الباردة.'
        : 'الملف غير مكتمل أو به مخاطرة: أصلح الفحوص الراسبة قبل كتابة النصوص أو صفحة البيع.';

  return { summary, swapTestReason, checks };
}

// ---------- Creative Matrix (12-ad launch plan) ----------

export const AWARENESS_LABELS_AR: Record<AdAwareness, string> = {
  unaware: 'غير واعٍ (10%)',
  problem: 'واعٍ بالمشكلة (60%)',
  solution: 'واعٍ بالحل (30%)',
  product: 'واعٍ بالمنتج (إعادة استهداف)',
  most: 'الأكثر وعيًا (دافئ/عرض)',
};

export function localizeAwarenessLabel(aw: AdAwareness, lang: Lang): string {
  return lang === 'ar' ? AWARENESS_LABELS_AR[aw] : AWARENESS_LABELS[aw];
}

export const SLOT_LABELS_AR: Record<string, string> = {
  'v-prob-1': 'فيديو مشكلة #1',
  'v-prob-2': 'فيديو مشكلة #2',
  'v-prob-3': 'فيديو مشكلة #3',
  'v-prob-4': 'فيديو مشكلة #4',
  'v-sol-1': 'فيديو حل #1',
  'v-sol-2': 'فيديو حل #2',
  's-prob-1': 'صورة مشكلة #1',
  's-prob-2': 'صورة مشكلة #2',
  's-prob-3': 'صورة مشكلة #3',
  's-sol-1': 'صورة حل #1',
  's-sol-2': 'صورة حل #2',
  's-unaware-1': 'صورة غير واعٍ #1',
};

export function localizeSlotLabel(slotId: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? SLOT_LABELS_AR[slotId] ?? fallback : fallback;
}

export function localizeHookNote(inspection: HookInspection, hasHook: boolean, lang: Lang): string {
  if (lang === 'en') return inspection.note;
  if (!hasHook) return 'أضف السطر الأول للافتتاحية.';
  return inspection.leaksProduct
    ? 'السطر الأول يذكر المنتج أو المكون — هذا يخاطب المرحلتين 4–5 لا المراحل الباردة 1–3.'
    : 'افتتاحية باردة نظيفة (تبدأ بالألم أو الفضول قبل كشف المنتج).';
}

export function localizeCreativeMatrixSummary(m: CreativeMatrixSummary, lang: Lang): string {
  if (lang === 'en') return m.summary;
  if (m.readyForLaunch) {
    return `جاهز: ${m.videos} فيديوهات و${m.statics} صور (${m.problemPercent}% يعرفون المشكلة، ${m.solutionPercent}% يعرفون الحل، ${m.unawarePercent}% غير واعين).`;
  }
  const mixNote =
    m.videos >= 6 && m.statics >= 6
      ? ' التوزيع ليس مثاليًا بعد: استهدف 60% واعٍ بالمشكلة و30% واعٍ بالحل.'
      : '';
  return `${m.totalAds}/12 إعلانًا محفوظًا: ${m.videos}/6 فيديوهات و${m.statics}/6 صور.${mixNote}`;
}

// ---------- Saved / Item Editor ----------

export const AD_FORMAT_LABELS_AR: Record<AdFormat, string> = {
  image: 'صورة',
  video: 'فيديو',
  carousel: 'كاروسيل',
};

export function localizeAdFormatLabel(fmt: AdFormat, lang: Lang): string {
  if (lang === 'en') return fmt[0]!.toUpperCase() + fmt.slice(1);
  return AD_FORMAT_LABELS_AR[fmt] ?? fmt;
}

export const MARKET_NAMES_AR: Record<string, string> = {
  US: 'US',
  GB: 'UK',
  DE: 'ألمانيا (DE)',
  CA: 'كندا (CA)',
  AU: 'أستراليا (AU)',
  NZ: 'نيوزيلندا (NZ)',
};

export function localizeMarketName(code: string, fallback: string, lang: Lang): string {
  return lang === 'ar' ? MARKET_NAMES_AR[code] ?? fallback : fallback;
}

export const SORT_LABELS_AR: Record<ItemSort, string> = {
  newest: 'الأحدث حفظًا',
  oldest: 'الأقدم حفظًا',
  rating: 'الأعلى تقييمًا',
  title: 'العنوان أ–ي',
};

export function localizeSortLabel(sort: ItemSort, fallback: string, lang: Lang): string {
  return lang === 'ar' ? SORT_LABELS_AR[sort] ?? fallback : fallback;
}

// ---------- Teardown ----------

export const TEARDOWN_GROUP_LABELS_AR: Record<TeardownGroup, string> = {
  Message: 'الرسالة',
  Proof: 'الإثبات',
  Offer: 'العرض',
  Urgency: 'الاستعجال',
  Trust: 'الثقة',
  Media: 'الوسائط',
};

export function localizeTeardownGroup(group: TeardownGroup, lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_GROUP_LABELS_AR[group] ?? group : group;
}

export const TEARDOWN_ITEM_LABELS_AR: Record<TeardownItemId, string> = {
  headline: 'عنوان واضح',
  benefits: 'الفوائد / الوعد',
  reviews: 'مراجعات موثّقة',
  studies: 'أرقام ودراسات',
  testimonials: 'شهادات عملاء',
  certificates: 'شهادات / شارات',
  guarantee: 'الضمان',
  bundles: 'شراء متعدد / باقات',
  subscription: 'اشتراك',
  freebies: 'شحن مجاني / هدية',
  urgency: 'الاستعجال',
  returns: 'معلومات الإرجاع / الشحن',
  payment: 'الدفع / الأمان',
  faq: 'الأسئلة الشائعة',
  images: 'عدة صور',
  video: 'فيديو',
};

export function localizeTeardownItemLabel(id: TeardownItemId, fallback: string, lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_ITEM_LABELS_AR[id] ?? fallback : fallback;
}

export function localizeTeardownStatusLabel(status: ItemStatus, lang: Lang): string {
  if (lang === 'en') return status;
  return status === 'found' ? 'موجود' : status === 'missing' ? 'مفقود' : 'غير واضح';
}

export const TEARDOWN_TEXT_AR = {
  scoreLabel: 'مدى اكتمال الصفحة، وليس توقّعًا للمبيعات',
  staticNote: 'يُقرأ فقط ما يرسله المتجر كـ HTML؛ قد يغيب المحتوى الذي تضيفه التطبيقات لاحقًا.',
  notProductNote: 'لا تبدو هذه كصفحة منتج — قد لا تنطبق عناصر مثل المراجعات والباقات.',
  oldTeardownNote: 'قُرئت قبل توثيق المراجعات — اضغط «فحص مجددًا» للحصول على القائمة الجديدة.',
  claimsTitle: 'ادعاءات (غير موثّقة)',
  pressureTitle: 'أساليب ضغط — غالبًا وهمية',
} as const;

export function teardownStaticNote(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.staticNote : STATIC_NOTE;
}

export function teardownScoreLabel(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.scoreLabel : SCORE_LABEL;
}

export function teardownNotProductNote(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.notProductNote : NOT_PRODUCT_NOTE;
}

export function teardownOldNote(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.oldTeardownNote : OLD_TEARDOWN_NOTE;
}

export function teardownClaimsTitle(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.claimsTitle : CLAIMS_TITLE;
}

export function teardownPressureTitle(lang: Lang): string {
  return lang === 'ar' ? TEARDOWN_TEXT_AR.pressureTitle : PRESSURE_TITLE;
}

export function localizeTeardownNote(note: string | null, lang: Lang): string | null {
  if (!note || lang === 'en') return note;

  if (note === 'Store reviews, not this product (half points).') {
    return 'مراجعات المتجر لا هذا المنتج تحديدًا (نصف النقاط).';
  }
  if (note === 'No review platform found. Stars or counts written on the page are listed under claims, not counted.') {
    return 'لم يُعثر على منصة مراجعات موثّقة. النجوم والأعداد المكتوبة في الصفحة تُدرج ضمن الادعاءات دون احتساب.';
  }
  if (note === 'May be loaded later by the page — check it in your browser.') {
    return 'قد يُحمَّل لاحقًا بواسطة الصفحة — تحقّق منه في المتصفح.';
  }
  const zeroReviews = /^0 reviews on (.+)\.$/.exec(note);
  if (zeroReviews) {
    return `0 مراجعات على ${zeroReviews[1]}.`;
  }
  const unreadApp = /^Reviews come from (.+); not read here — check them on the platform\.$/.exec(note);
  if (unreadApp) {
    const app = unreadApp[1] === 'a review app' ? 'تطبيق مراجعات' : unreadApp[1];
    return `المراجعات تأتي من ${app}؛ لم تُقرأ هنا — تحقّق منها على المنصة.`;
  }
  const siteBanner = /^Site-wide banner \(0 points\): "(.*)"$/.exec(note);
  if (siteBanner) {
    return `شريط أعلى الموقع (0 نقاط): "${siteBanner[1]}"`;
  }
  return note;
}

export function localizeCopyIdea(
  line: string,
  items: TeardownItem[],
  lang: Lang,
): { tag: string | null; quote: string } {
  const splitAt = line.indexOf(': ');
  const rawTag = splitAt > 0 ? line.slice(0, splitAt) : null;
  const quote = splitAt > 0 ? line.slice(splitAt + 2) : line;
  if (!rawTag || lang === 'en') return { tag: rawTag, quote };
  const match = items.find((i) => i.label === rawTag) ?? TEARDOWN_ITEMS.find((i) => i.label === rawTag);
  return { tag: match ? TEARDOWN_ITEM_LABELS_AR[match.id] ?? rawTag : rawTag, quote };
}

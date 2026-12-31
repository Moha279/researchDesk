import { evaluateDossier } from './dossier.ts';
import { formatArabicCount, formatShopsCount, type Lang } from './i18n.ts';
import type { LaunchBriefInput, LaunchReadinessReport, ReadinessGate } from './launch-brief.ts';
import {
  MARKET_PROFILES,
  type EntryPathRecommendation,
  type LaunchMarketCode,
  type MarketCardAnswers,
  type MarketCardRecommendation,
  type MarketProfile,
  type PlaybookContext,
  type PlaybookStage,
} from './market-card.ts';
import { evaluateHeroCandidate, type HeroGateCheck } from './product-gate.ts';
import {
  PRELAUNCH_TEST_STEPS,
  type buildCreatorUtmLink,
  type SourcingPlanInput,
  type SourcingPlanResult,
} from './sourcing.ts';
import { DEFAULT_LAUNCH_TASKS, type LaunchTask, type TaskQuadrant } from './task-square.ts';

type MarketProfileText = Pick<
  MarketProfile,
  'name' | 'shopifyStoresRef' | 'avgCpmRef' | 'importDuty' | 'gateways' | 'modelNote'
>;

export const MARKET_PROFILES_AR: Record<LaunchMarketCode, MarketProfileText> = {
  SA: {
    name: 'السعودية',
    shopifyStoresRef: 'حوالي 4,500 متجر Shopify',
    avgCpmRef: '~$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay', 'mada', 'Tabby', 'Tamara'],
    modelNote: '85% من الطلبات مدفوعة مسبقًا أونلاين (7–8% COD). ركّز على الباقات المدفوعة مسبقًا وعروض AOV المرتفعة.',
  },
  AE: {
    name: 'الإمارات',
    shopifyStoresRef: 'حوالي 28,000 متجر Shopify',
    avgCpmRef: '~$10 CPM',
    importDuty: '~5%',
    gateways: ['Shopify Payments / Card', 'Apple Pay', 'Tabby', 'Tamara'],
    modelNote: 'بوابة Shopify Payments متاحة رسميًا؛ إنفاق فردي مرتفع بالبطاقات المسبقة وTabby/Tamara.',
  },
  KW: {
    name: 'الكويت',
    shopifyStoresRef: 'منافسة Shopify محلية خفيفة',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay', 'KNET'],
    modelNote: 'ثقافة دفع مسبق قوية عبر البطاقات وKNET؛ توسّع نحو السعودية بعد التحقق المحلي.',
  },
  QA: {
    name: 'قطر',
    shopifyStoresRef: 'منافسة Shopify محلية خفيفة',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'مشترون بمتوسط طلب AOV مرتفع ودفع مسبق؛ أضف السعودية لاحقًا بعد نجاح العرض.',
  },
  BH: {
    name: 'البحرين',
    shopifyStoresRef: 'منافسة Shopify محلية خفيفة',
    avgCpmRef: '~$10–$12 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'ابدأ محليًا بالبطاقات المدفوعة مسبقًا، ثم توسّع إلى السعودية.',
  },
  OM: {
    name: 'عُمان',
    shopifyStoresRef: 'منافسة Shopify محلية خفيفة',
    avgCpmRef: '~$9–$11 CPM',
    importDuty: '~5%',
    gateways: ['Card', 'Apple Pay'],
    modelNote: 'اختبر عرض الدفع المسبق محليًا أولًا، ثم توسّع إلى السعودية.',
  },
  US: {
    name: 'الولايات المتحدة',
    shopifyStoresRef: 'أكثر من 1,300,000 متجر Shopify',
    avgCpmRef: '~$16 CPM',
    importDuty: '12.5%',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'أكبر بـ 55–65 مرة من SA+AE مع اشتراكات MRR شهرية ناضجة، لكنها الأعلى منافسة.',
  },
  UK: {
    name: 'المملكة المتحدة',
    shopifyStoresRef: 'أكثر من 250,000 متجر Shopify',
    avgCpmRef: '~$13 CPM',
    importDuty: 'تعرفة بريطانيا + VAT',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'سوق اشتراكات يعتمد على البطاقات مع إعلانات أقل بحوالي 3 مرات من أمريكا في أغلب النيتشات.',
  },
  CA: {
    name: 'كندا',
    shopifyStoresRef: 'منافسة غربية متوسطة',
    avgCpmRef: '~$13 CPM',
    importDuty: 'تعرفة كندا + GST/HST',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'سوق موازٍ ممتاز للعروض المثبتة في أمريكا مع بنية دفع تلقائي ناضجة بالبطاقات.',
  },
  AU: {
    name: 'أستراليا',
    shopifyStoresRef: 'منافسة غربية متوسطة',
    avgCpmRef: '~$13 CPM',
    importDuty: 'قواعد AU GST (تحقق من جمارك TGA)',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'سوق عالي التحويل يعتمد على البطاقات؛ تحقق دائمًا من قواعد استيراد مكونات المكملات أولًا.',
  },
  NZ: {
    name: 'نيوزيلندا',
    shopifyStoresRef: 'منافسة غربية منخفضة',
    avgCpmRef: '~$11–$12 CPM',
    importDuty: 'قواعد NZ GST',
    gateways: ['Shopify Payments', 'Apple Pay', 'Google Pay'],
    modelNote: 'أقل ضغط إعلاني بين الأسواق الإنجليزية المعتمدة على البطاقات؛ جرّبها مع أستراليا وبريطانيا وكندا.',
  },
  DE: {
    name: 'ألمانيا',
    shopifyStoresRef: 'منافسة أوروبية متوسطة',
    avgCpmRef: '~$12–$14 CPM',
    importDuty: 'رسوم €3/قطعة في EU + VAT',
    gateways: ['Shopify Payments', 'Klarna', 'Apple Pay', 'PayPal'],
    modelNote: 'أكبر سوق في EU؛ صُغ النصوص بألمانية طبيعية واحسب رسوم €3/قطعة ضمن COGS.',
  },
};

export function getMarketProfile(code: LaunchMarketCode, lang: Lang): MarketProfile {
  const base = MARKET_PROFILES[code];
  if (lang === 'en') return base;
  return { ...base, ...MARKET_PROFILES_AR[code] };
}

export function localizeMarketRecommendation(
  rec: MarketCardRecommendation,
  answers: MarketCardAnswers,
  lang: Lang,
): MarketCardRecommendation {
  if (lang === 'en') return rec;
  const profile = getMarketProfile(rec.market, 'ar');

  if (answers.wantsUsOrUk) {
    if (rec.gateStatus === 'passed') {
      return {
        ...rec,
        profile,
        reason: `تستوفي الشروط الأربعة لـ ${profile.name}. بع فيها وحدها في البداية، وابنِ عرضك حول اشتراك شهري.`,
        expansionNote: 'أثبت نجاح منتج واحد في هذا البلد قبل إضافة بلد آخر.',
      };
    }
    const missingCount = rec.missingGates.length;
    const missingLabel =
      missingCount === 1
        ? 'شرط واحد ناقص'
        : missingCount === 2
          ? 'شرطان ناقصان'
          : `${missingCount} شروط ناقصة`;
    const targetLabel = answers.usUkTarget === 'US' ? 'أمريكا' : 'بريطانيا';
    return {
      ...rec,
      profile,
      reason: `يتطلب البيع في ${targetLabel} استيفاء الشروط الأربعة، وهناك ${missingLabel}. ابدأ في ${profile.name} حيث المنافسة أقل وتكلفة الإعلانات أخفض.`,
      expansionNote: 'ابحث عن منتجات ناجحة في أمريكا، ثم بع في هذا البلد وحده أولًا.',
    };
  }

  if (answers.livesInWestWithBank) {
    if (answers.preferSimplerGulfTax) {
      return {
        ...rec,
        profile,
        reason: `تتيح لك ${profile.name} تجاوز تعقيدات الضرائب الغربية في البداية، والعملاء هناك يدفعون أونلاين.`,
        expansionNote: 'ابقَ في بلد واحد حتى يحقق عرضك مبيعات مستقرة.',
      };
    }
    return {
      ...rec,
      profile,
      reason: `تعيش في ${profile.name} ولديك حساب بنكي فيها، فابدأ من بلدك. الناس هناك يدفعون بالبطاقة مما يسهّل الاشتراكات.`,
      expansionNote: 'ابقَ في بلد واحد أولًا. أضف المملكة المتحدة أو كندا أو أستراليا أو نيوزيلندا فقط بعد إثبات المبيعات.',
    };
  }

  if (answers.livesInGulfWithOwnership) {
    const smallerGulf = answers.gulfCountry !== 'SA' && answers.gulfCountry !== 'AE';
    return {
      ...rec,
      profile,
      reason: `تعيش في ${profile.name} ويحق لك تملّك نشاط تجاري فيها، فابدأ منها.`,
      expansionNote: smallerGulf
        ? `ابدأ في ${profile.name}، ثم أضف السعودية بمجرد نجاح المنتج.`
        : 'أتقن هذا البلد أولًا قبل إضافة بلد ثانٍ.',
    };
  }

  return {
    ...rec,
    profile,
    reason: answers.hasUaeEntity
      ? 'شركتك في الإمارات، فابدأ منها. تعمل بوابات Shopify Payments وApple Pay وTabby/Tamara كلها بدون COD.'
      : 'السعودية خيار قوي كبداية: نحو 36 مليون نسمة، 85% من الطلبات مدفوعة مسبقًا أونلاين، ونحو 4,500 متجر Shopify (مقابل أكثر من 1.3 مليون في أمريكا).',
    expansionNote: 'ابحث عن منتجات ناجحة في أمريكا، وتحقق من وجود طلب عليها هنا، ثم بع في هذا البلد وحده.',
  };
}

export function localizeEntryPath(
  rec: EntryPathRecommendation,
  targetMarket: LaunchMarketCode,
  lang: Lang,
): EntryPathRecommendation {
  if (lang === 'en') return rec;
  const targetName = MARKET_PROFILES_AR[targetMarket].name;

  if (rec.path === 'out-compete') {
    return {
      ...rec,
      headline: 'المسار 2: المنافسة المباشرة بتسويق أقوى (Out-compete)',
      summary: `لديك الميزانية والخبرة للمنافسة المباشرة في ${targetName}.`,
      steps: [
        'ادرس 3–5 منافسين، على أن يقدم أحدهم على الأقل نوعًا مختلفًا من الحل: لمن يبيعون، وما المشاكل التي يذكرونها، وكيف يقدّمون أنفسهم.',
        'اصنع إعلانات لعملاء لا يعرفون المشكلة بعد دون ذكر المنتج في السطر الأول، ووجّههم إلى مقال أو صفحة قائمة أو فيديو من 5–10 دقائق أولًا.',
        'تفوّق في 3 أجزاء من صفحة المنتج (PDP): الباقات، وجدول المقارنة، وإثباتات التحاليل المخبرية أو الأطباء.',
      ],
      warning: 'لا تنسخ الإعلانات أو نصوص الصفحات أبدًا. يقلل Meta وصول الفيديوهات المنسوخة (Andromeda)، ويمكن لـ Shopify إغلاق صفحتك (DMCA).',
    };
  }

  return {
    ...rec,
    headline: 'المسار 1: نقل فكرة ناجحة من أمريكا إلى بلدك (تمايز السوق)',
    summary: `الأنسب للمبتدئين والميزانيات الصغيرة. خذ منتجًا يبيع بالفعل في أمريكا وانقله إلى ${targetName} حيث تقل الإعلانات المنافسة بـ 3–10 مرات. ويمكن أيضًا إجراء اختبار لمدة 10–14 يومًا في بريطانيا أو كندا أو أستراليا أو نيوزيلندا.`,
    steps: [
      'ابحث عن منتج استهلاكي متنامٍ في أمريكا: أكثر من 100 إعلان Meta نشط، و85% أو أكثر من الزوار من أمريكا، مع نظام اشتراك.',
      `قارن عدد الإعلانات في أمريكا وفي ${targetName}. استهدف أقل من 30–35% من عدد إعلانات أمريكا مع وجود بحث فعلي من الناس عنه.`,
      'ابنِ صفحة منتج (PDP) بالأقسام التسعة نفسها، لكن بهويتك ونصوصك وصورك الخاصة.',
    ],
    warning: 'اكتب نصوصك وصمّم صورك بنفسك. يقلل Meta وصول الفيديوهات المنسوخة (Andromeda)، ويمكن لـ Shopify إغلاق صفحتك (DMCA).',
  };
}

const QUOTE_FORMS = {
  one: 'اقتباس واحد',
  two: 'اقتباسين',
  few: 'اقتباسات',
  many: 'اقتباسًا',
  hundred: 'اقتباس',
} as const;

const AD_FORMS = {
  one: 'إعلان نموذجي واحد',
  two: 'إعلانين نموذجيين',
  few: 'إعلانات نموذجية',
  many: 'إعلانًا نموذجيًا',
  hundred: 'إعلان نموذجي',
} as const;

const TRACKED_FORMS = {
  one: 'منافس واحد',
  two: 'منافسين',
  few: 'منافسين',
  many: 'منافسًا',
  hundred: 'منافس',
} as const;

const STAGE_LINK_LABELS_AR: Record<string, string> = {
  'Choose your country': 'اختر بلدك',
  'Find competitors': 'استكشف المنافسين',
  'Look up a store': 'افحص متجرًا',
  'Check a product': 'افحص فكرة منتج',
  Trends: 'الترندات',
  'Plan prices': 'تخطيط الأسعار',
  'My shops': 'متاجري',
  'Price map': 'خريطة الأسعار',
  'Add customer words': 'أضف كلمات العملاء',
  'Find gaps': 'اكتشف الفجوات',
  'Check a page': 'افحص صفحة',
  "What's inside": 'المكونات',
  'Open saved ads': 'افتح الإعلانات المحفوظة',
  'Time a script': 'توقيت النص',
  'See competitor changes': 'شاهد تغيّرات المنافسين',
  'Budget and suppliers': 'الميزانية والموردون',
  'Check ads': 'فحص الإعلانات',
};

export function localizePlaybookStages(
  stages: PlaybookStage[],
  ctx: Pick<PlaybookContext, 'lockedMarket' | 'shopsCount' | 'trackedCount' | 'hasMyStore' | 'quotesCount' | 'adsCount'>,
  lang: Lang,
): PlaybookStage[] {
  if (lang === 'en') return stages;
  const marketName = ctx.lockedMarket ? `${MARKET_PROFILES_AR[ctx.lockedMarket].name} (${ctx.lockedMarket})` : null;

  const textByStep: Record<number, { progressText: string; rule: string }> = {
    1: {
      progressText: marketName
        ? `بلدك: ${marketName}.`
        : 'حدّد ما ينطبق عليك. بعدها سترى البلد المناسب مع تكاليفه وطرق الدفع فيه.',
      rule: 'اختر بلدًا واحدًا قبل اختيار المنتج. تجنّب البلدان التي يعتمد أغلب الناس فيها على الدفع عند الاستلام (COD).',
    },
    2: {
      progressText:
        ctx.shopsCount === 0
          ? 'لم تفحص أي متجر بعد. الهدف 3–5 منافسين مباشرين ومنافس واحد يحل المشكلة نفسها بطريقة مختلفة.'
          : `فحصت ${formatShopsCount(ctx.shopsCount, 'ar')}. الهدف 3–5 منافسين مباشرين ومنافس واحد يحل المشكلة نفسها بطريقة مختلفة.`,
      rule: 'افحص 3–5 متاجر نشطة تبيع منتجًا يُستهلك ويُعاد شراؤه كل 30 أو 60 أو 90 يومًا. ابتعد عن الأدوية والهرمونات والمنتجات التي تتطلب صور قبل وبعد.',
    },
    3: {
      progressText: ctx.hasMyStore
        ? 'حدّدت متجرك الخاص، ويمكنك مقارنة العروض والهوامش جنبًا إلى جنب. علّم هذه الخطوة بنفسك عندما تحتفظ بـ 50% على الأقل.'
        : 'أدخل سعرك وتكاليفك لترى ما يتبقى لك. علّم هذه الخطوة بنفسك عندما تحتفظ بـ 50% على الأقل.',
      rule: 'اقرأ عروض وسياسات منافس قوي واحد، ثم تأكد أن هامش الربح الإجمالي 50% على الأقل (الهدف 65–75%) وأن الخصم لا يتجاوز 50%.',
    },
    4: {
      progressText:
        ctx.quotesCount === 0
          ? 'لم تحفظ أي اقتباسات عملاء بعد. الهدف 15 أو أكثر.'
          : `تم حفظ ${formatArabicCount(ctx.quotesCount, QUOTE_FORMS)} من العملاء. الهدف 15 أو أكثر.`,
      rule: 'احفظ اقتباسات حرفية من Amazon أو Reddit أو المراجعات قبل أن تصف شخصيتين (Avatars) أو أكثر من العملاء وما يميّز منتجك.',
    },
    5: {
      progressText: 'قارن الأسعار والمكونات وصفحات المنتجات (PDP). علّم هذه الخطوة بنفسك عندما تحدد الفجوة.',
      rule: 'افحص صفحات منتجات المنافسين وصفحات الهبوط وملصقات المكونات. طوّر أضعف 3 أجزاء لديهم دون نسخ نصوصهم.',
    },
    6: {
      progressText:
        ctx.adsCount === 0
          ? 'لم تحفظ أي إعلانات نموذجية بعد. الهدف 10 أو أكثر.'
          : `تم حفظ ${formatArabicCount(ctx.adsCount, AD_FORMS)}. الهدف 10 أو أكثر.`,
      rule: 'خطّط لـ 6 فيديوهات و6 صور: 60% لمن يعرف المشكلة، و30% لمن يعرف الحل، و10% لمن لا يعرفهما.',
    },
    7: {
      progressText:
        ctx.trackedCount === 0
          ? 'لا يوجد منافسون تحت المراقبة اليومية بعد. الهدف 3–5.'
          : `تتابع ${formatArabicCount(ctx.trackedCount, TRACKED_FORMS)} يوميًا. الهدف 3–5.`,
      rule: 'راقب 3–5 منافسين مباشرين. راجع أسبوعيًا أسعارهم وعروضهم وصفحات الهبوط والمراجعات، ومدة استمرار المشتركين لديك.',
    },
  };

  return stages.map((s) => {
    const ar = textByStep[s.step];
    if (!ar) return s;
    return {
      ...s,
      progressText: ar.progressText,
      rule: ar.rule,
      links: s.links.map((l) => ({ ...l, label: STAGE_LINK_LABELS_AR[l.label] ?? l.label })),
    };
  });
}

const HERO_CHECK_LABELS_AR: Record<HeroGateCheck['id'], string> = {
  form: 'منتج يُستهلك ويُعاد شراؤه',
  cycle: 'دورة إعادة شراء 30/60/90 يومًا',
  blend: '3 مكونات فعّالة أو أكثر',
  seasonal: 'طلب طوال العام',
  claims: 'صياغة إعلانية آمنة',
  sophistication: 'مستوى نضج السوق (3–4)',
  'meta-ads': '100 إعلان Meta نشط أو أكثر',
  'amazon-rating': 'تقييم 4.2★ أو أكثر',
};

const OPEN_TASK_FORMS = {
  one: 'مهمة',
  two: 'مهمتان',
  few: 'مهام',
  many: 'مهمة',
  hundred: 'مهمة',
} as const;

export function localizeReadinessReport(
  report: LaunchReadinessReport,
  input: LaunchBriefInput,
  lang: Lang,
): LaunchReadinessReport {
  if (lang === 'en') return report;

  const lockedProfile = input.lockedMarket ? getMarketProfile(input.lockedMarket, 'ar') : null;
  const topHero = input.candidates.length
    ? input.candidates
        .map((candidate) => ({ candidate, result: evaluateHeroCandidate(candidate) }))
        .sort(
          (a, b) =>
            (b.result.verdict === 'pass' ? 2 : b.result.verdict === 'warn' ? 1 : 0) -
              (a.result.verdict === 'pass' ? 2 : a.result.verdict === 'warn' ? 1 : 0) ||
            b.result.score - a.result.score,
        )[0] ?? null
    : null;
  const topHasRedClaims = Boolean(topHero?.result.blockedClaims.some((c) => c.rule.level === 'red'));
  const dossierResult = input.dossier ? evaluateDossier(input.dossier) : null;
  const dossierHasRedClaims = Boolean(dossierResult?.blockedClaims.some((c) => c.rule.level === 'red'));
  const missingCapital =
    !input.sourcingPlan.passes40Rule &&
    input.sourcingPlan.inventorySharePercent === 0 &&
    input.sourcingPlan.reservedForAdsOps === 0;
  const launchSet = new Set(input.checkedLaunchIds);
  const mobileTestsDone = PRELAUNCH_TEST_STEPS.filter((s) => launchSet.has(s.id)).length;
  const openDoNowCount = input.tasks.filter((t) => !t.done && t.important && t.urgent).length;

  const openTaskText =
    openDoNowCount === 0
      ? 'لا توجد مهام مفتوحة في خانة «نفّذ اليوم».'
      : openDoNowCount === 1
        ? 'توجد مهمة واحدة مفتوحة في خانة «نفّذ اليوم».'
        : openDoNowCount === 2
          ? 'توجد مهمتان مفتوحتان في خانة «نفّذ اليوم».'
          : `توجد ${formatArabicCount(openDoNowCount, OPEN_TASK_FORMS)} مفتوحة في خانة «نفّذ اليوم».`;

  const heroSummary = topHero
    ? topHasRedClaims
      ? `المنتج «${topHero.candidate.name}» يستخدم ادعاءات صحية لا تسمح بها الإعلانات. عدّل الصياغة أولًا.`
      : topHero.result.verdict === 'fail'
        ? `أصلح أو تجاوز (${topHero.result.score}/100): لم يجتز فحص ${topHero.result.checks
            .filter((c) => c.status === 'fail')
            .map((c) => HERO_CHECK_LABELS_AR[c.id])
            .join('، ')}.`
        : `أفضل فكرة لديك «${topHero.candidate.name}» حصلت على ${topHero.result.score}/100. درستَ ${input.counts.shopsCount} من 3 متاجر.`
    : input.counts.shopsCount > 0
      ? `درستَ ${formatShopsCount(input.counts.shopsCount, 'ar')}. الآن قيّم فكرة منتجك.`
      : 'أضف فكرة منتج واحدة على الأقل وادرس 3 متاجر منافسة أو أكثر.';

  const creativeSummaryText = input.creativeSummary
    ? input.creativeSummary.readyForLaunch
      ? `جاهز: ${input.creativeSummary.videos} فيديو و${input.creativeSummary.statics} صورة (${input.creativeSummary.problemPercent}% يعرفون المشكلة، ${input.creativeSummary.solutionPercent}% يعرفون الحل، ${input.creativeSummary.unawarePercent}% لا يعرفون أيًا منهما).`
      : `حُفظ ${input.creativeSummary.totalAds}/12 إعلانًا: ${input.creativeSummary.videos}/6 فيديو و${input.creativeSummary.statics}/6 صورة.${
          input.creativeSummary.videos >= 6 && input.creativeSummary.statics >= 6
            ? ' التوزيع غير متوازن بعد: استهدف 60% لمن يعرف المشكلة و30% لمن يعرف الحل.'
            : ''
        }`
    : `حُفظ ${input.counts.adsCount}/12 إعلانًا. تحتاج إلى 6 فيديوهات و6 صور.`;

  const gateOverrides: Record<ReadinessGate['id'], Pick<ReadinessGate, 'title' | 'actionLabel' | 'summary' | 'rule'>> = {
    market: {
      title: 'البلد · الخطوة 1',
      actionLabel: lockedProfile ? 'عرض بلدك' : 'اختر بلدك',
      summary: lockedProfile
        ? `${lockedProfile.name} (${lockedProfile.code}). طرق الدفع: ${lockedProfile.gateways.join('، ')}.`
        : `لم يُختر بلد بعد.${
            input.recommendedMarket
              ? ` المقترح: ${MARKET_PROFILES_AR[input.recommendedMarket].name} (${input.recommendedMarket}).`
              : ''
          }`,
      rule: 'اختر بلدًا واحدًا يدفع فيه الناس بالبطاقة قبل اختيار المنتجات أو الموردين.',
    },
    hero: {
      title: 'المنتج الرئيسي · الخطوة 2',
      actionLabel: 'افحص فكرة منتج',
      summary: heroSummary,
      rule: 'فكرة منتج واحدة تجتاز الفحص وتُعاد شراؤها كل 30–90 يومًا، مع دراسة 3 منافسين أو أكثر.',
    },
    'voc-dossier': {
      title: 'كلمات العملاء · الخطوة 4',
      actionLabel: 'أضف كلمات العملاء',
      summary: dossierHasRedClaims
        ? 'ملاحظات استراتيجيتك تحتوي على ادعاء صحي ممنوع في الإعلانات. عدّله قبل كتابة الإعلانات.'
        : dossierResult
          ? `حُفظ ${input.counts.quotesCount}/10 اقتباسات عملاء. وُصف ${dossierResult.avatarCount}/2 عميل نموذجي${
              dossierResult.verdict === 'pass' ? '' : '، وملاحظات الاستراتيجية غير مكتملة بعد'
            }.`
          : `حُفظ ${input.counts.quotesCount}/10 اقتباسات عملاء. بعدها صف عميلين نموذجيين وما الذي يجعل منتجك فعّالًا.`,
      rule: '10 اقتباسات حرفية أو أكثر، وعميلان نموذجيان (Avatars) أو أكثر، ورسالة لا يمكن لغير علامتك قولها، ودون ادعاءات ممنوعة.',
    },
    creative: {
      title: 'أول 12 إعلانًا · الخطوة 6',
      actionLabel: 'افتح الإعلانات المحفوظة',
      summary: creativeSummaryText,
      rule: '6 فيديوهات و6 صور: 60% لمن يعرف المشكلة، و30% لمن يعرف الحل، و10% لمن لا يعرفهما.',
    },
    sourcing: {
      title: 'الميزانية والمصنع · الخطوة 7',
      actionLabel: 'الميزانية والموردون',
      summary: missingCapital
        ? `أدخل رأس المال الذي ستبدأ به. فحص المصنع: ${input.factoryGate.score}/${input.factoryGate.total}.`
        : !input.sourcingPlan.passes40Rule
          ? `طلبك الأول يستهلك ${input.sourcingPlan.inventorySharePercent}% من رأس المال والحد الأقصى 40%. فحص المصنع: ${input.factoryGate.score}/${input.factoryGate.total}.`
          : `الميزانية سليمة: ${input.sourcingPlan.inventorySharePercent}% للمخزون، و$${input.sourcingPlan.reservedForAdsOps.toLocaleString('en')} للإعلانات. فحص المصنع: ${input.factoryGate.score}/${input.factoryGate.total}.`,
      rule: 'أبقِ الطلب الأول عند 40% أو أقل من رأس المال، وأكمل فحوص المصنع العشرة قبل دفع أي عربون.',
    },
    'launch-ops': {
      title: 'الطلب التجريبي والمهام · الخطوة 7',
      actionLabel: 'افتح فحوص الإطلاق',
      summary: `أُنجز ${mobileTestsDone}/${PRELAUNCH_TEST_STEPS.length} من فحوص الطلب التجريبي. ${openTaskText}`,
      rule: 'أنجز فحوص الطلب التجريبي الستة ومهام «نفّذ اليوم» قبل الإنفاق على الإعلانات.',
    },
  };

  const summary =
    report.verdict === 'ready'
      ? 'جميع بوابات الإطلاق الست خضراء. نفّذ فحص الطلب التجريبي الأخير وأطلق بإعلانات 60/30/10.'
      : report.verdict === 'stop'
        ? `توقّف (${report.score}/100): أصلح ${
            report.failCount === 1 ? 'عائقًا أحمر واحدًا' : report.failCount === 2 ? 'عائقين أحمرين' : `${report.failCount} عوائق حمراء`
          } قبل شراء المخزون أو إنفاق ميزانية الإعلانات.`
        : `انتبه (${report.score}/100): لا توجد عوائق حمراء، وبقي ${
            report.warnCount === 1 ? 'فحص واحد' : report.warnCount === 2 ? 'فحصان' : `${report.warnCount} فحوص`
          } باللون الأصفر لإكمالها قبل التوسع.`;

  return {
    ...report,
    summary,
    gates: report.gates.map((g) => ({ ...g, ...gateOverrides[g.id] })),
  };
}

export const SOURCING_PRESETS_AR: Record<string, string> = {
  'lean-5k': '$5,000 · 300 وحدة',
  'standard-10k': '$10,000 · 500 وحدة',
  'funded-25k': '$25,000 · 1,500 وحدة',
};

export const FACTORY_GATE_ITEMS_AR: Record<string, string> = {
  'license-bank': '1. اسم الشركة في السجل التجاري مطابق للاسم في الحساب البنكي',
  'mfg-scope': '2. يوضح السجل نشاط «التصنيع» أو «الإنتاج» وليس التجارة فقط',
  'live-video': '3. شاهدت خط الإنتاج في مكالمة فيديو مباشرة مع إظهار تاريخ اليوم',
  'certs-valid': '4. شهادات الجودة حقيقية وسارية المفعول (GMP، ISO 22000، تسجيل منشأة FDA)',
  'batch-coa': '5. اختبر مختبر مستقل الدفعة للمعادن الثقيلة والميكروبات والجرعات الدقيقة (COA)',
  'golden-sample': '6. وصلت عينتان متطابقتان: واحدة اختبرتها واحتفظت بها، والثانية موقّعة من المصنع',
  'payment-30-70': '7. تدفع 30% مقدمًا و70% بعد فحص جودة مستقل مع حماية للدفع',
  'full-formula': '8. ورقة التركيبة تُظهر المقدار الدقيق لكل مكوّن دون إخفاء أي عنصر',
  'label-check': '9. الملصق يطابق اشتراطات بلدك (FDA أو SFDA أو بريطانيا أو الاتحاد الأوروبي)',
  'defect-clause': '10. عقد الطلب يضمن إعادة تصنيع مجانية أو استرداد المبلغ عند فشل الفحص أو تلف أكثر من 2% من الأختام',
};

export const PRELAUNCH_TEST_STEPS_AR: Record<string, string> = {
  'mobile-speed': '1. افتح صفحة المنتج والسلة عبر بيانات الجوال لا عبر Wi-Fi',
  'real-checkout': '2. نفّذ طلبًا حقيقيًا بقيمة $1، مرة بـ Apple Pay ومرة بالبطاقة',
  'sub-toggle': '3. اشترك في المنتج، ثم تخطَّ دفعة وألغِ الاشتراك بنفسك',
  'pixel-fire': '4. تأكد أن Meta وGoogle يسجّلان الطلب مرة واحدة وبالقيمة الصحيحة',
  'receipt-email': '5. تحقق من وصول رسائل تأكيد الطلب والتتبع دون ذهابها إلى البريد المزعج',
  'legal-links': '6. افتح كل روابط التذييل: الشحن والاسترجاع والشروط والتواصل',
};

export const POST_PURCHASE_EMAILS_AR: Record<string, { day: string; purpose: string }> = {
  'e-d0': {
    day: 'اليوم 0 (فوري)',
    purpose: 'اشكر العميل واشرح له ما يتوقعه في الأسبوع الأول والأسبوع الرابع.',
  },
  'e-d3': {
    day: 'الأيام 3–5 (قبل الوصول)',
    purpose: 'قدّم 3 نصائح قصيرة للحصول على أفضل نتيجة.',
  },
  'e-d10': {
    day: 'الأيام 7–10 (أول متابعة)',
    purpose: 'اسأل إن وصل الطلب سليمًا واعرض المساعدة قبل تحوّل أي مشكلة إلى اعتراض مالي (Chargeback).',
  },
  'e-d14': {
    day: 'اليوم 14 (منتصف الدورة)',
    purpose: 'ذكّره بالاستمرار واشرح ما هو طبيعي في الأسبوع الثاني مع رابط الأسئلة الشائعة.',
  },
  'e-d30': {
    day: 'اليوم 30 (مراجعة وولاء)',
    purpose: 'اطلب مراجعة عبر Judge.me، وأضف مكافأة لإعادة الشراء عندما تصل إلى 50 عميلًا وفيًا.',
  },
};

export const LEAN_FIVE_APPS_AR: Record<string, { role: string; costRule: string }> = {
  'Loop Subscriptions': {
    role: 'اشتراكات يمكن للمشترين تخطّيها أو إلغاؤها بسهولة',
    costRule: 'مجاني حتى 50 مشتركًا',
  },
  'Judge.me': {
    role: 'مراجعات من مشترين حقيقيين مع صور',
    costRule: '$0–$15/شهريًا',
  },
  'Kaching Bundles': {
    role: 'سعر أقل عند شراء 2 أو 3 عبوات',
    costRule: 'تحقق من السعر الحالي',
  },
  Commslayer: {
    role: 'صندوق وارد موحّد لأسئلة العملاء',
    costRule: 'باقة بداية منخفضة التكلفة',
  },
  'Parcel Panel': {
    role: 'صفحة يتتبع منها المشتري شحنته',
    costRule: 'خطة مجانية أو منخفضة لحجم قليل',
  },
};

export function localizeSourcingPlan(
  plan: SourcingPlanResult,
  input: SourcingPlanInput,
  lang: Lang,
): { summary: string; holidayWarning: string | null } {
  if (lang === 'en') {
    return { summary: plan.summary, holidayWarning: plan.holidayWarning };
  }
  const capital = Number.isFinite(input.totalCapital) ? Math.max(0, input.totalCapital) : 0;
  const summary =
    capital <= 0
      ? 'أدخل إجمالي رأس مال الإطلاق (أكبر من $0) لفحص قاعدة 40/60 للمخزون.'
      : plan.passes40Rule
        ? `ممتاز: ${plan.inventorySharePercent}% للمخزون و$${plan.reservedForAdsOps.toLocaleString('en')} متبقٍ للإعلانات.`
        : `مرتفع جدًا: ${plan.inventorySharePercent}% للمخزون ولا يتبقى سوى $${plan.reservedForAdsOps.toLocaleString('en')} للإعلانات. اطلب 300–500 وحدة أو ابدأ برأس مال أكبر.`;

  let holidayWarning: string | null = null;
  if (input.orderMonth === 1 || input.orderMonth === 2) {
    holidayWarning = 'موسم رأس السنة الصينية (CNY): تتوقف المصانع 2–4 أسابيع؛ أضف +21 يومًا احتياطيًا واحجز خط الإنتاج مبكرًا.';
  } else if (input.orderMonth === 9 || input.orderMonth === 10) {
    holidayWarning = 'موسم الأسبوع الذهبي (1 أكتوبر): تتباطأ اللوجستيات في الصين نحو 10 أيام؛ ثبّت الطلب والعربون قبل أواخر سبتمبر.';
  }

  return { summary, holidayWarning };
}

export function localizeUtmNote(
  preview: ReturnType<typeof buildCreatorUtmLink>,
  discountPercent: number,
  lang: Lang,
): string {
  if (lang === 'en') return preview.note;
  if (!preview.validUrl) {
    return 'أدخل رابط منتج يبدأ بـ \u2066https://\u2069 (يُستخدم نطاق تجريبي حاليًا).';
  }
  if (preview.commissionOk) {
    return `نسبة ${discountPercent}% تقع ضمن النطاق المثالي لصنّاع المحتوى (15–20%).`;
  }
  if (discountPercent < 15) {
    return `نسبة ${discountPercent}% قد لا تحفّز صنّاع المحتوى؛ استهدف 15–20% صافي عمولة وخصم.`;
  }
  return `نسبة ${discountPercent}% مرتفعة — أبقِ عمولة صنّاع المحتوى قريبًا من 15–20% للحفاظ على صحة تكلفة الاستحواذ.`;
}

export const QUADRANT_META_AR: Record<TaskQuadrant, { title: string; badge: string; actionNote: string }> = {
  'do-now': {
    title: 'نفّذ اليوم',
    badge: 'مهم + عاجل',
    actionNote: 'مهم وعاجل. أنجز هذه المهام قبل إطلاق الإعلانات أو دفع أي مبلغ لمورد.',
  },
  schedule: {
    title: 'خصّص له وقتًا',
    badge: 'مهم · غير عاجل',
    actionNote: 'مهم لكنه غير عاجل. احجز له ساعات هذا الأسبوع للبحث والتخطيط.',
  },
  delegate: {
    title: 'فوّضه لغيرك',
    badge: 'عاجل · غير مهم',
    actionNote: 'عاجل لكنه غير مهم. أسنِد تعديلات الصفحة الصغيرة أو مونتاج الفيديو لمستقل أو أداة.',
  },
  drop: {
    title: 'اتركه الآن',
    badge: 'غير مهم · غير عاجل',
    actionNote: 'غير مهم وغير عاجل. تعديلات الشعار والتفاصيل الصغيرة تنتظر لما بعد الإطلاق.',
  },
};

export const DEFAULT_LAUNCH_TASKS_AR: Record<string, string> = {
  t1: 'اختر بلدًا واحدًا قبل اختيار المنتجات',
  t2: 'نفّذ طلبًا تجريبيًا بقيمة $1 على جوالك وألغِ اشتراكًا',
  t3: 'ادرس 5 منافسين في أمريكا واحفظ 20 اقتباسًا من العملاء',
  t4: 'الجمعة، 30 دقيقة: راجع صفحة المراقبة ونقّح المهام المفتوحة',
  t5: 'اطلب من مستقل قصّ المقاطع وإضافة الترجمة لأول 12 إعلانًا',
  t6: 'اترك الشعار والخطوط كما هي حتى تصل إلى 10 طلبات',
};

const DEFAULT_TASK_TITLE_BY_ID = new Map(DEFAULT_LAUNCH_TASKS.map((t) => [t.id, t.title]));

/** UI display translation for default launch tasks only; never mutates stored task titles. */
export function localizeTaskTitle(task: LaunchTask, lang: Lang): string {
  if (lang === 'en') return task.title;
  const defaultEn = DEFAULT_TASK_TITLE_BY_ID.get(task.id);
  if (defaultEn && task.title === defaultEn) {
    return DEFAULT_LAUNCH_TASKS_AR[task.id] ?? task.title;
  }
  return task.title;
}

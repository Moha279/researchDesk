import {
  COMMANDS,
  filterCommands,
  type CommandGroup,
  type PaletteCommand,
  type ShopCommandInput,
} from './command-palette.ts';
import { formatProductsCount, type Lang } from './i18n.ts';

export const COMMAND_GROUP_AR: Record<CommandGroup, string> = {
  Playbook: 'دليل الإطلاق',
  Research: 'البحث',
  'Product & Margin': 'المنتج والهامش',
  'Creative & Ads': 'الإعلانات والمحتوى',
  Shops: 'المتاجر',
  Settings: 'الإعدادات',
  Help: 'المساعدة',
};

export interface LocalizedCommandText {
  title: string;
  subtitle: string;
  keywords: string;
  badge?: string;
}

/** Arabic Quick Jump command text keeping globally known English acronyms and tool names intact. */
export const COMMANDS_AR: Record<string, LocalizedCommandText> = {
  'playbook-roadmap': {
    title: 'دليل الإطلاق',
    subtitle: 'مسار الإطلاق من 7 خطوات وأداة اختيار البلد',
    keywords: 'دليل الاطلاق خطوات بلد سوق بطاقة بداية مبتدئ',
  },
  search: {
    title: 'البحث',
    subtitle: 'افحص دومين أي متجر أو ابحث في مكتبات الإعلانات',
    keywords: 'بحث متجر موقع دومين اعلانات',
  },
  'tools-validator': {
    title: 'فحص فكرة منتج',
    subtitle: 'قيّم أفكار المنتجات من حيث التكرار والمكونات والإعلانات والأمان',
    keywords: 'فحص منتج تكرار مكونات اعلانات بطاقة تقييم',
  },
  'tools-margins': {
    title: 'تخطيط الأسعار',
    subtitle: 'خطّط أسعار الوحدة والاشتراك والباقات ومساحة الإعلانات وخطط 24 شهرًا',
    keywords: 'تخطيط اسعار هامش ربح باقات اشتراك 24 شهر MRR LTV CPA ROAS',
    badge: 'حاسبة',
  },
  discover: {
    title: 'استكشاف المتاجر',
    subtitle: 'اعثر على متاجر ضمن أفضل مليون موقع حسب كلمات النيتش والبلد',
    keywords: 'استكشاف مواقع متاجر جديدة ترانكو نيتش بلد',
  },
  trends: {
    title: 'الترندات والطلب',
    subtitle: 'كلمات المنتجات الصاعدة ومشاهدات Wikipedia وفحوص openFDA',
    keywords: 'ترند طلب كلمات صاعدة ويكيبيديا openFDA موسمية',
  },
  shops: {
    title: 'متاجري',
    subtitle: 'افتح المتاجر المفحوصة لمراجعة الهوامش والعروض والسياسات',
    keywords: 'متاجري قائمة جدول هوامش عروض سياسات',
  },
  prices: {
    title: 'خريطة الأسعار',
    subtitle: 'قارن السعر لكل عبوة أو وحدة أو حصة بين المنافسين',
    keywords: 'خريطة اسعار وحدة حصة عبوة مقارنة',
  },
  words: {
    title: 'كلمات العملاء',
    subtitle: 'اجمع الرغبات والآلام والاعتراضات وملفات العملاء والرسالة',
    keywords: 'كلمات عملاء رغبات آلام اعتراضات شخصيات ملف عميل',
  },
  gaps: {
    title: 'فجوات السوق',
    subtitle: 'اعثر على الشرائح السعرية المفتوحة وفجوات العروض والسعر مقابل الثقة',
    keywords: 'فجوات سوق تموضع سعر ثقة فرص',
  },
  'tools-teardown': {
    title: 'فحص صفحة',
    subtitle: 'افحص صفحات منتجات المنافسين لرصد نقص الدليل والعروض والعبارات الخطرة',
    keywords: 'فحص صفحة تفكيك منتج 9 اقسام ادعاءات COA',
  },
  inside: {
    title: 'المكونات',
    subtitle: 'قارن المكونات الفعّالة والخلطات وتكلفة الحصة بين المنتجات الرئيسية',
    keywords: 'مكونات ملصق مكملات خلطات جرعات حصة',
  },
  saved: {
    title: 'كل المحفوظات',
    subtitle: 'مكتبة الإعلانات والمتاجر والمنتجات والاقتباسات ومصفوفة 12 إعلانًا',
    keywords: 'محفوظات مجلدات اعلانات مصفوفة 12 60 30 10',
  },
  'tools-pacer': {
    title: 'توقيت النص',
    subtitle: 'احسب توقيت النصوص بسرعة 2.5 كلمة/ثانية ونبّه للمشاهد الطويلة والأرقام',
    keywords: 'توقيت نص سكريبت مشاهد VSL Kling ElevenLabs',
  },
  'tools-ads-doctor': {
    title: 'فحص الإعلانات',
    subtitle: 'راجع قواعد إيقاف أو رفع Meta (24/48 ساعة) وعناوين Google Shopping',
    keywords: 'فحص اعلانات ميتا جوجل شوبينج CPC CTR CPP CPO ROAS',
  },
  watch: {
    title: 'المراقبة',
    subtitle: 'أحدث تغييرات الأسعار والعروض والسياسات وصفحات الهبوط والترتيب والمراجعات',
    keywords: 'مراقبة تغييرات يومية اسبوعية متابعة منافسين',
  },
  'playbook-sourcing': {
    title: 'الميزانية والموردون',
    subtitle: 'أبقِ الطلب الأول عند 40% أو أقل وأكمل 10 فحوص مصنع وانسخ رسائل الموردين',
    keywords: 'ميزانية موردين مصنع 40/60 عينات رسائل MOQ',
  },
  'playbook-launch': {
    title: 'فحوص الإطلاق',
    subtitle: 'طلب تجريبي على الجوال و5 رسائل بعد الشراء و5 تطبيقات وروابط صنّاع المحتوى',
    keywords: 'فحوص اطلاق طلب تجريبي ايميلات تطبيقات UTM',
  },
  'playbook-tasks': {
    title: 'مهام الأسبوع',
    subtitle: 'رتّب مهام الإطلاق الأسبوعية حسب المهم والعاجل',
    keywords: 'مهام اسبوع مهمة عاجلة ايزنهاور جدول',
  },
  compare: {
    title: 'مقارنة المتاجر',
    subtitle: 'قارن 2 إلى 4 متاجر جنبًا إلى جنب في السعر والمراجعات والعروض والسياسات',
    keywords: 'مقارنة متاجر جنب عملات مراجعات',
  },
  guide: {
    title: 'كيف تعمل الأداة',
    subtitle: 'خطوات الإطلاق ودليل مبسط لكل نتيجة ومصطلح',
    keywords: 'دليل مساعدة شرح خطوات قاموس',
  },
  'tour-start': {
    title: 'جولة إرشادية',
    subtitle: 'جولة 30 ثانية في البحث والانتقال السريع ودليل الإطلاق',
    keywords: 'جولة تعليمية بداية ارشادية',
    badge: 'جولة',
  },
  'launch-brief': {
    title: 'ملخص الجاهزية للإطلاق',
    subtitle: '6 فحوص جاهزية وتحميل Markdown وسؤال مراجعة لـ Claude',
    keywords: 'ملخص جاهزية تصدير تحميل Markdown مراجعة',
    badge: 'ملخص',
  },
  settings: {
    title: 'الإعدادات',
    subtitle: 'اللغة ومظهر الشاشة وربط الذكاء الاصطناعي والنسخ الاحتياطي والنيتشات',
    keywords: 'اعدادات تفضيلات خيارات نيتشات',
  },
  'settings-language': {
    title: 'اللغة',
    subtitle: 'التبديل بين الإنجليزية والعربية',
    keywords: 'لغة عربي انجليزي RTL',
  },
  'settings-screen': {
    title: 'مظهر الشاشة',
    subtitle: 'مثل Windows أو فاتح أو داكن',
    keywords: 'مظهر شاشة داكن فاتح ثيم الوان',
  },
  'settings-ai': {
    title: 'ربط الذكاء الاصطناعي',
    subtitle: 'إنشاء أو فصل رموز MCP لأداة Claude Code وتطبيقات الذكاء الاصطناعي',
    keywords: 'ربط ذكاء اصطناعي MCP Claude Code Desktop Cursor رمز صلاحية',
  },
  'settings-about': {
    title: 'عن BrandPilot',
    subtitle: 'ما هي هذه الأداة وماذا تفعل',
    keywords: 'عن حول معلومات خصوصية',
  },
  'settings-backup': {
    title: 'النسخ الاحتياطي',
    subtitle: 'اعرف آخر نسخة احتياطية ومسار المجلد أو احفظ نسخة الآن',
    keywords: 'نسخ احتياطي بيانات مجلد حفظ نسخة',
  },
};

function localizeCommand(cmd: PaletteCommand): PaletteCommand {
  if (cmd.id.startsWith('shop:')) {
    return {
      ...cmd,
      group: 'Shops',
      badge: cmd.badge === 'Tracked' ? 'مُراقَب' : 'متجر',
      subtitle: cmd.subtitle.includes('products')
        ? cmd.subtitle.replace(/(\d[\d,]*)\s+products?/, (_, n: string) => formatProductsCount(Number(n.replace(/,/g, '')), 'ar'))
        : cmd.subtitle.replace('store report', 'تقرير المتجر'),
    };
  }
  const ar = COMMANDS_AR[cmd.id];
  if (!ar) return cmd;
  return {
    ...cmd,
    title: ar.title,
    subtitle: ar.subtitle,
    keywords: `${cmd.keywords} ${ar.keywords}`,
    badge: ar.badge ?? COMMAND_GROUP_AR[cmd.group],
  };
}

/** Filters Quick Jump commands in English or Arabic (Arabic search matches both Arabic and English terms). */
export function filterLocalizedCommands(
  query: string,
  shops: ShopCommandInput[] = [],
  lang: Lang = 'en',
  limit = 12,
): PaletteCommand[] {
  if (lang === 'en') return filterCommands(query, shops, limit);

  const cap = Math.max(1, limit);
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    return filterCommands('', shops, cap).map(localizeCommand);
  }

  const tokens = normalized.split(' ').filter(Boolean);
  const shopCommands: PaletteCommand[] = [...shops]
    .sort((a, b) => Number(Boolean(b.tracked)) - Number(Boolean(a.tracked)))
    .map((shop) => {
      const countText =
        typeof shop.productCount === 'number' && shop.productCount > 0
          ? formatProductsCount(shop.productCount, 'ar')
          : 'تقرير المتجر';
      return {
        id: `shop:${shop.domain}`,
        title: shop.name || shop.domain,
        subtitle: `${shop.domain} · ${countText}`,
        href: `#/shop/${encodeURIComponent(shop.domain)}`,
        group: 'Shops',
        keywords: `${shop.domain} ${shop.name} ${shop.tracked ? 'tracked مراقب' : 'shop report متجر تقرير'}`,
        badge: shop.tracked ? 'مُراقَب' : 'متجر',
      };
    });

  const pool = [...COMMANDS.map(localizeCommand), ...shopCommands];
  const scored: { cmd: PaletteCommand; score: number; order: number }[] = [];

  pool.forEach((cmd, idx) => {
    const base = COMMANDS.find((c) => c.id === cmd.id);
    const title = cmd.title.toLowerCase();
    const baseTitle = base?.title.toLowerCase() ?? '';
    const subtitle = `${cmd.subtitle} ${base?.subtitle ?? ''}`.toLowerCase();
    const keywords = `${cmd.keywords} ${base?.keywords ?? ''}`.toLowerCase();
    const group = `${cmd.group} ${COMMAND_GROUP_AR[cmd.group] ?? ''}`.toLowerCase();
    const stepText = cmd.step ? `step ${cmd.step} step${cmd.step} خطوة ${cmd.step}` : '';
    const all = `${title} ${baseTitle} ${keywords} ${subtitle} ${group} ${stepText}`;
    if (!tokens.every((tok) => all.includes(tok))) return;

    let score = 0;
    if (title.startsWith(normalized) || baseTitle.startsWith(normalized)) score += 120;
    else if (title.includes(normalized) || baseTitle.includes(normalized)) score += 70;
    if (cmd.step && (normalized === `step ${cmd.step}` || normalized === `step${cmd.step}` || normalized === `خطوة ${cmd.step}`)) {
      score += 110;
    }
    for (const tok of tokens) {
      if (title.startsWith(tok) || baseTitle.startsWith(tok)) score += 90;
      else if (title.includes(tok) || baseTitle.includes(tok)) score += 50;
      if (keywords.includes(tok)) score += 25;
      if (subtitle.includes(tok)) score += 12;
    }
    if (cmd.badge === 'مُراقَب') score += 8;
    scored.push({ cmd, score, order: idx });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, cap).map((e) => e.cmd);
}

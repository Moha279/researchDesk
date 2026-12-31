// Arabic translations for claim flag labels, categories, disclaimers, and explanations.
// Keeps English mode (lang === 'en') tied directly to src/shared/claims.ts.
import type { ClaimRule } from './claims.ts';
import type { Lang } from './i18n.ts';

export const CLAIM_LEVEL_LABELS_AR: Record<'red' | 'amber', string> = {
  red: 'ادّعاء عالي المخاطر',
  amber: 'يحتاج إلى إثبات',
};

export const CLAIM_WHY_AR: Record<string, string> = {
  // Health set (red)
  cure: 'ادّعاء أن المنتج «يشفي» حالة صحية يُعد ادّعاءً طبيًا لا يُسمح به للمكملات أو منتجات الحيوانات الأليفة.',
  treat: 'ادّعاء «علاج» حالة صحية يُعد ادّعاءً دوائيًا غير مسموح به للمكملات أو منتجات الحيوانات الأليفة.',
  'prevent-disease': 'ادّعاء «الوقاية من» مرض يُعد ادّعاءً دوائيًا.',
  'fda-approved': 'لا تعتمد FDA المكملات الغذائية، لذا فإن عبارة «معتمد من FDA» مضلّلة (تختلف عن «منشأة مسجلة لدى FDA»).',
  'no-side-effects': 'ادّعاءات الأمان المطلق يصعب إثباتها وغالبًا ما ترفضها منصات الإعلانات.',
  'weight-loss-number': 'وعود خسارة وزن برقم محدد مقيّدة على Meta وTikTok.',
  'glp1-rx': 'المقارنات مع GLP-1 والأدوية الموصوفة تؤدي إلى حظر فوري لحسابات إعلانات Meta وGoogle. تحدّث بدلًا من ذلك عن الشبع أو الشهية.',
  'hormone-claim': 'صياغة «إصلاح الهرمونات» أو الحالات الطبية بعد الولادة تُصنَّف كادّعاءات طبية مقيّدة. استخدم بدلًا منها دعم الراحة الدورية أو المزاج اليومي.',
  'reverse-condition': 'ادّعاء أن المنتج يعكس حالة طبية أو يوقف الشيخوخة يُعد ادّعاءً دوائيًا غير مسموح به.',
  // Health set (amber)
  'detox-organ': 'ادّعاءات «تنظيف الأعضاء من السموم» تُفعّل مراجعات السياسة الطبية؛ عبارة «دعم صحة الهضم أو الكبد اليومية» أكثر أمانًا.',
  'clinically-proven': 'يحتاج إلى دراسة سريرية حقيقية على هذا المنتج تحديدًا.',
  'vet-recommended': 'يحتاج إلى طبيب بيطري أو طبيب حقيقي يوصي به، ودليل يمكن عرضه.',
  'percent-claim': 'أي نتيجة بنسبة مئوية تحتاج إلى دراسة قاست هذه النتيجة بالضبط.',
  miracle: 'كلمة «معجزة» تُعامل كمبالغة في منصات الإعلانات.',
  // General set (amber)
  'guaranteed-results': 'لا يمكن ضمان النتائج؛ الضمان الآمن هو «ضمان استرداد المال».',
  'belly-fat': 'وعود خسارة الدهون من منطقة محددة مثل «دهون البطن» تسبّب رفض الإعلانات؛ ركّز على الطاقة أو راحة الانتفاخ أو الأيض.',
  'number-one': 'وصف «رقم 1» يحتاج إلى بيانات تثبته (ترتيب مبيعات أو استبيان).',
  'world-best': 'عبارات مثل «الأفضل في العالم» تحتاج إلى إثبات وإلا تُقرأ كمبالغة.',
  'fake-urgency': 'يجب أن يكون الاستعجال حقيقيًا؛ المواعيد الوهمية تخالف قوانين حماية المستهلك وسياسات الإعلانات.',
  'before-after': 'صور «قبل وبعد» ووعود «في N أيام فقط» مقيّدة على Meta وTikTok وتحتاج إلى إثبات.',
  'risk-free': 'عبارتا «بلا مخاطر» و«آمن 100%» ادّعاءان مطلقان يصعب إثباتهما.',
  'hidden-subscription': 'أي «تجربة مجانية» تتحوّل إلى اشتراك يجب أن تُوضّح ذلك صراحةً بجانب العرض.',
};

export function claimLevelLabel(level: 'red' | 'amber', lang: Lang): string {
  if (lang === 'ar') return CLAIM_LEVEL_LABELS_AR[level];
  return level === 'red' ? 'Risky claim' : 'Needs proof';
}

export function claimWhy(rule: Pick<ClaimRule, 'id' | 'why'>, lang: Lang): string {
  if (lang === 'ar') return CLAIM_WHY_AR[rule.id] ?? rule.why;
  return rule.why;
}

export function claimDisclaimer(lang: Lang): string {
  return lang === 'ar' ? '(فحص سريع، وليس استشارة قانونية.)' : '(Quick check, not legal advice.)';
}

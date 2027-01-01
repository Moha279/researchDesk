// Filters saved in the browser are checked before use: a value from an older version (or a
// hand-edited one) must never break a page, so anything unexpected falls back to the default.
import type { LibraryFilter, LibrarySort, LibrarySortKey } from './library.ts';
import { WATCH_TYPES, type WatchFilter, type WatchType } from './watch-filter.ts';
import { LEGACY_NICHE_IDS } from './niches.ts';
import { niches } from './niche-registry.ts';
import {
  OFFER_PRESETS,
  type CustomOfferInput,
} from './margins.ts';
import type { PacerMode } from './script-pacer.ts';
import {
  GOOGLE_MERCHANT_RED_LINES,
  type GoogleShoppingInput,
  type MetaAdSetInput,
} from './ads-doctor.ts';
import {
  GULF_MARKETS,
  LAUNCH_MARKETS,
  WEST_MARKETS,
  type GulfMarketCode,
  type LaunchMarketCode,
  type MarketCardAnswers,
  type WestMarketCode,
} from './market-card.ts';
import {
  DEFAULT_HERO_CANDIDATE,
  PRODUCT_FORMS,
  type HeroCandidateInput,
  type ProductForm,
} from './product-gate.ts';
import {
  DEFAULT_BELIEF_SHIFTS,
  DEFAULT_DOSSIER,
  type AvatarCard,
  type AvatarRole,
  type BeliefShifts,
  type DeepDesireCategory,
  type DossierInput,
} from './dossier.ts';
import type { LaunchTask } from './task-square.ts';
import {
  DEFAULT_SOURCING_INPUT,
  type SourcingPlanInput,
  type SupplierQuote,
} from './sourcing.ts';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function restoreWatchFilter(saved: unknown, d: WatchFilter): WatchFilter {
  if (!isObject(saved)) return d;
  return {
    types: Array.isArray(saved.types) ? saved.types.filter((t): t is WatchType => WATCH_TYPES.includes(t as WatchType)) : d.types,
    onlyChanged: typeof saved.onlyChanged === 'boolean' ? saved.onlyChanged : d.onlyChanged,
    sort: saved.sort === 'changes' || saved.sort === 'rank' || saved.sort === 'name' ? saved.sort : d.sort,
  };
}

export interface TrendsState {
  country: string;
  minShops: 2 | 3 | 5;
  hide: string[];
}

export function restoreTrendsState(saved: unknown, d: TrendsState): TrendsState {
  if (!isObject(saved)) return d;
  return {
    country: typeof saved.country === 'string' && /^([A-Z]{2})?$/.test(saved.country) ? saved.country : d.country,
    minShops: saved.minShops === 3 || saved.minShops === 5 || saved.minShops === 2 ? saved.minShops : d.minShops,
    hide: Array.isArray(saved.hide) ? saved.hide.filter((w): w is string => typeof w === 'string') : d.hide,
  };
}

export interface LibraryState {
  filter: LibraryFilter;
  sort: LibrarySort;
}

const SORT_KEYS: LibrarySortKey[] = ['name', 'niche', 'country', 'productCount', 'new30d', 'medianUsd', 'rank', 'reviewGrowth30d', 'checkedAt', 'momentum'];
const CHOICES: Partial<Record<keyof LibraryFilter, readonly unknown[]>> = {
  products: ['lt50', '50to200', 'gt200'],
  price: ['lt20', '20to50', 'gt50'],
  launched: [30, 90],
  rank: ['top100k', 'top500k', 'ranked', 'unranked'],
};

export function restoreLibraryState(saved: unknown, d: LibraryState): LibraryState {
  if (!isObject(saved) || !isObject(saved.filter)) return d;
  const filter: LibraryFilter = {};
  const f = saved.filter;
  for (const [key, choices] of Object.entries(CHOICES) as [keyof LibraryFilter, readonly unknown[]][]) {
    if (choices.includes(f[key])) (filter as Record<string, unknown>)[key] = f[key];
  }
  // Niches: an id from the current list, 'none', or an old 'health'/'pets' word mapped once.
  const savedNiche = typeof f.niche === 'string' && f.niche in LEGACY_NICHE_IDS ? LEGACY_NICHE_IDS[f.niche] : f.niche;
  if (savedNiche === 'none') filter.niche = 'none';
  // Before the niche list has loaded, an id can't be checked yet, so it is kept.
  else if (typeof savedNiche === 'number' && (niches().length === 0 || niches().some((n) => n.id === savedNiche))) filter.niche = savedNiche;
  for (const key of ['q', 'country', 'app'] as const) if (typeof f[key] === 'string' && f[key]) filter[key] = f[key] as string;
  for (const key of ['tracked', 'bundles', 'subscriptions', 'newStore'] as const) if (f[key] === true) filter[key] = true;
  const s = saved.sort;
  const sort = isObject(s) && SORT_KEYS.includes(s.key as LibrarySortKey) && typeof s.desc === 'boolean' ? { key: s.key as LibrarySortKey, desc: s.desc } : d.sort;
  return { filter, sort };
}

export interface PriceState {
  keyword: string;
  niche: number | null;
  domains: string[];
  inStock: boolean;
}

export function restorePriceState(saved: unknown, d: PriceState): PriceState {
  if (!isObject(saved)) return d;
  return {
    keyword: typeof saved.keyword === 'string' ? saved.keyword.slice(0, 200) : d.keyword,
    niche: typeof saved.niche === 'number' && Number.isInteger(saved.niche) ? saved.niche : d.niche,
    domains: Array.isArray(saved.domains) ? saved.domains.filter((x): x is string => typeof x === 'string') : d.domains,
    inStock: typeof saved.inStock === 'boolean' ? saved.inStock : d.inStock,
  };
}

/** What's inside page: the niche, chosen or not (like Gaps, it starts at My store's niche). */
export interface InsideState {
  niche: number | null;
  nicheChosen: boolean;
}

export function restoreInsideState(saved: unknown, d: InsideState): InsideState {
  if (!isObject(saved)) return d;
  return {
    niche: typeof saved.niche === 'number' && Number.isInteger(saved.niche) ? saved.niche : d.niche,
    nicheChosen: typeof saved.nicheChosen === 'boolean' ? saved.nicheChosen : d.nicheChosen,
  };
}

/** Gaps page: niche and the in-stock choice. */
export interface GapsState {
  niche: number | null;
  inStock: boolean;
  /** false until the user picks a niche: the page then starts at My store's niche. */
  nicheChosen: boolean;
}

export function restoreGapsState(saved: unknown, d: GapsState): GapsState {
  if (!isObject(saved)) return d;
  return {
    niche: typeof saved.niche === 'number' && Number.isInteger(saved.niche) ? saved.niche : d.niche,
    inStock: typeof saved.inStock === 'boolean' ? saved.inStock : d.inStock,
    nicheChosen: typeof saved.nicheChosen === 'boolean' ? saved.nicheChosen : d.nicheChosen,
  };
}

/** Cost assumptions typed into the Offer Margin calculator (kept as strings for clean editing). */
export interface MarginState {
  unitCost: string;
  shippingCost: string;
  extraUnitShipping?: string;
  shippingCharged: string;
  feePercent: string;
  feeFixed: string;
  daysPerUnit?: string;
}

export function restoreMarginState(saved: unknown, d: MarginState): MarginState {
  if (!isObject(saved)) return d;
  const str = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.length <= 20 && (v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0)) ? v : fallback;
  const out: MarginState = {
    unitCost: str(saved.unitCost, d.unitCost),
    shippingCost: str(saved.shippingCost, d.shippingCost),
    shippingCharged: str(saved.shippingCharged, d.shippingCharged),
    feePercent: str(saved.feePercent, d.feePercent),
    feeFixed: str(saved.feeFixed, d.feeFixed),
  };
  if (saved.extraUnitShipping !== undefined || d.extraUnitShipping !== undefined) {
    out.extraUnitShipping = str(saved.extraUnitShipping, d.extraUnitShipping ?? '1.50');
  }
  if (saved.daysPerUnit !== undefined || d.daysPerUnit !== undefined) {
    out.daysPerUnit = str(saved.daysPerUnit, d.daysPerUnit ?? '30');
  }
  return out;
}

export interface MrrState {
  month1NewRevenue: string;
  aov: string;
  monthlyGrowthPercent: string;
  subAdoptionPercent: string;
  monthlyChurnPercent: string;
  renewalMarginPercent: string;
  adSpendPercent: string;
  adOffInYear2: boolean;
}

export function restoreMrrState(saved: unknown, d: MrrState): MrrState {
  if (!isObject(saved)) return d;
  const str = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.length <= 20 && (v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0)) ? v : fallback;
  return {
    month1NewRevenue: str(saved.month1NewRevenue, d.month1NewRevenue),
    aov: str(saved.aov, d.aov),
    monthlyGrowthPercent: str(saved.monthlyGrowthPercent, d.monthlyGrowthPercent),
    subAdoptionPercent: str(saved.subAdoptionPercent, d.subAdoptionPercent),
    monthlyChurnPercent: str(saved.monthlyChurnPercent, d.monthlyChurnPercent),
    renewalMarginPercent: str(saved.renewalMarginPercent, d.renewalMarginPercent),
    adSpendPercent: str(saved.adSpendPercent, d.adSpendPercent),
    adOffInYear2: typeof saved.adOffInYear2 === 'boolean' ? saved.adOffInYear2 : d.adOffInYear2,
  };
}

export interface PlaybookState {
  answers: MarketCardAnswers;
  lockedMarket: LaunchMarketCode | null;
  budgetTier: 'lean' | 'funded';
  experience: 'beginner' | 'experienced';
  keyword: string;
  checkedStages: number[];
}

export function restorePlaybookState(saved: unknown, d: PlaybookState): PlaybookState {
  if (!isObject(saved)) return d;
  const a = isObject(saved.answers) ? saved.answers : {};
  const g = isObject(a.usUkGates) ? a.usUkGates : {};
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const answers: MarketCardAnswers = {
    livesInWestWithBank: bool(a.livesInWestWithBank, d.answers.livesInWestWithBank),
    westCountry: WEST_MARKETS.includes(a.westCountry as WestMarketCode) ? (a.westCountry as WestMarketCode) : d.answers.westCountry,
    preferSimplerGulfTax: bool(a.preferSimplerGulfTax, d.answers.preferSimplerGulfTax),
    livesInGulfWithOwnership: bool(a.livesInGulfWithOwnership, d.answers.livesInGulfWithOwnership),
    gulfCountry: GULF_MARKETS.includes(a.gulfCountry as GulfMarketCode) ? (a.gulfCountry as GulfMarketCode) : d.answers.gulfCountry,
    hasUaeEntity: bool(a.hasUaeEntity, d.answers.hasUaeEntity),
    wantsUsOrUk: bool(a.wantsUsOrUk, d.answers.wantsUsOrUk),
    usUkTarget: a.usUkTarget === 'US' || a.usUkTarget === 'UK' ? a.usUkTarget : d.answers.usUkTarget,
    usUkGates: {
      strongEnglish: bool(g.strongEnglish, d.answers.usUkGates.strongEnglish),
      entityAndProcessor: bool(g.entityAndProcessor, d.answers.usUkGates.entityAndProcessor),
      highAdBudget: bool(g.highAdBudget, d.answers.usUkGates.highAdBudget),
      subscriptionOrUsNeed: bool(g.subscriptionOrUsNeed, d.answers.usUkGates.subscriptionOrUsNeed),
    },
  };
  const lockedMarket =
    saved.lockedMarket === null
      ? null
      : LAUNCH_MARKETS.includes(saved.lockedMarket as LaunchMarketCode)
        ? (saved.lockedMarket as LaunchMarketCode)
        : d.lockedMarket;
  const checkedStages = Array.isArray(saved.checkedStages)
    ? saved.checkedStages.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 7)
    : d.checkedStages;
  return {
    answers,
    lockedMarket,
    budgetTier: saved.budgetTier === 'lean' || saved.budgetTier === 'funded' ? saved.budgetTier : d.budgetTier,
    experience: saved.experience === 'beginner' || saved.experience === 'experienced' ? saved.experience : d.experience,
    keyword: typeof saved.keyword === 'string' ? saved.keyword.slice(0, 120) : d.keyword,
    checkedStages: [...new Set(checkedStages)],
  };
}

export interface HeroCandidateEntry {
  id: string;
  candidate: HeroCandidateInput;
}

const VALID_FORMS = new Set<ProductForm>(PRODUCT_FORMS.map((f) => f.id));

export function restoreHeroCandidatesState(saved: unknown, d: HeroCandidateEntry[]): HeroCandidateEntry[] {
  if (!Array.isArray(saved)) return d;
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const out: HeroCandidateEntry[] = [];
  for (const row of saved.slice(0, 12)) {
    if (!isObject(row) || typeof row.id !== 'string' || !isObject(row.candidate)) continue;
    const c = row.candidate;
    const base = DEFAULT_HERO_CANDIDATE;
    const soph = c.sophisticationLevel;
    out.push({
      id: row.id.slice(0, 40),
      candidate: {
        // 'New Hero Candidate' is the old name of the untouched example.
        name: typeof c.name === 'string' && c.name !== 'New Hero Candidate' ? c.name.slice(0, 120) : base.name,
        form: VALID_FORMS.has(c.form as ProductForm) ? (c.form as ProductForm) : base.form,
        cycleDays: num(c.cycleDays, base.cycleDays, 0, 365),
        ingredientCount: num(c.ingredientCount, base.ingredientCount, 0, 50),
        nonSeasonal: typeof c.nonSeasonal === 'boolean' ? c.nonSeasonal : base.nonSeasonal,
        copyAndClaims: typeof c.copyAndClaims === 'string' ? c.copyAndClaims.slice(0, 1000) : base.copyAndClaims,
        sophisticationLevel:
          soph === 1 || soph === 2 || soph === 3 || soph === 4 || soph === 5 ? soph : base.sophisticationLevel,
        metaAdsCount: num(c.metaAdsCount, base.metaAdsCount, 0, 50_000),
        amazonRating: num(c.amazonRating, base.amazonRating, 0, 5),
        usSharePercent: num(c.usSharePercent, base.usSharePercent, 0, 100),
      },
    });
  }
  return out.length > 0 ? out : d;
}

export function restoreHeroActiveId(saved: unknown, d = 'c1'): string {
  if (typeof saved !== 'string') return d;
  const trimmed = saved.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 40) : d;
}

const VALID_DEEP_CATS = new Set<DeepDesireCategory>(['body', 'appearance', 'performance', 'well-being']);
const VALID_AVATAR_ROLES = new Set<AvatarRole>(['self-buyer', 'caregiver-gift', 'custom']);

export function restoreDossierState(saved: unknown, d: DossierInput = DEFAULT_DOSSIER): DossierInput {
  if (!isObject(saved)) return d;
  const txt = (v: unknown, fallback: string, max = 500) => (typeof v === 'string' ? v.slice(0, max) : fallback);
  const aw = saved.targetAwareness;
  const avatars: AvatarCard[] = Array.isArray(saved.avatars)
    ? saved.avatars
        .slice(0, 6)
        .filter((a): a is Record<string, unknown> => isObject(a))
        .map((a, idx) => ({
          id: txt(a.id, `a${idx + 1}`, 40),
          role: VALID_AVATAR_ROLES.has(a.role as AvatarRole) ? (a.role as AvatarRole) : 'custom',
          label: txt(a.label, `Avatar ${idx + 1}`, 120),
          who: txt(a.who, '', 240),
          painTrigger: txt(a.painTrigger, '', 300),
          failedPastSolutions: txt(a.failedPastSolutions, '', 300),
          objection: txt(a.objection, '', 300),
          desiredOutcome: txt(a.desiredOutcome, '', 300),
        }))
    : d.avatars;
  const rawShifts = isObject(saved.beliefShifts) ? saved.beliefShifts : null;
  const fallbackShifts = d.beliefShifts ?? DEFAULT_BELIEF_SHIFTS;
  const beliefShifts: BeliefShifts = rawShifts
    ? {
        categorySkepticism: txt(rawShifts.categorySkepticism, fallbackShifts.categorySkepticism, 400),
        pastFailure: txt(rawShifts.pastFailure, fallbackShifts.pastFailure, 400),
        medComparison: txt(rawShifts.medComparison, fallbackShifts.medComparison, 400),
        brandDistrust: txt(rawShifts.brandDistrust, fallbackShifts.brandDistrust, 400),
      }
    : fallbackShifts;
  return {
    brandName: txt(saved.brandName, d.brandName, 120),
    competitorName: txt(saved.competitorName, d.competitorName, 120),
    targetAwareness: aw === 1 || aw === 2 || aw === 3 || aw === 4 || aw === 5 ? aw : d.targetAwareness,
    surfaceDesire: txt(saved.surfaceDesire, d.surfaceDesire),
    deepDesireCategory: VALID_DEEP_CATS.has(saved.deepDesireCategory as DeepDesireCategory)
      ? (saved.deepDesireCategory as DeepDesireCategory)
      : d.deepDesireCategory,
    deepDesire: txt(saved.deepDesire, d.deepDesire),
    avatars: avatars.length > 0 ? avatars : d.avatars,
    beliefShifts,
    usp: txt(saved.usp, d.usp),
    failedSolutionsWhy: txt(saved.failedSolutionsWhy, d.failedSolutionsWhy),
    rootMechanism: txt(saved.rootMechanism, d.rootMechanism),
    positioningStatement: txt(saved.positioningStatement, d.positioningStatement, 800),
  };
}

export function restoreTaskSquareState(saved: unknown, d: LaunchTask[]): LaunchTask[] {
  if (!Array.isArray(saved)) return d;
  return saved
    .slice(0, 40)
    .filter((row): row is Record<string, unknown> => isObject(row) && typeof row.title === 'string' && row.title.trim().length > 0)
    .map((row, idx) => ({
      id: typeof row.id === 'string' && row.id.trim() ? row.id.slice(0, 40) : `t-${idx + 1}`,
      title: String(row.title).trim().slice(0, 160),
      important: typeof row.important === 'boolean' ? row.important : true,
      urgent: typeof row.urgent === 'boolean' ? row.urgent : false,
      done: typeof row.done === 'boolean' ? row.done : false,
    }));
}

export interface SourcingState {
  input: SourcingPlanInput;
  checkedFactoryIds: string[];
  checkedLaunchIds: string[];
}

export function restoreSourcingState(saved: unknown, d: SourcingState): SourcingState {
  if (!isObject(saved)) return d;
  const num = (v: unknown, fallback: number, min = 0, max = 10_000_000) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const rawIn = isObject(saved.input) ? saved.input : {};
  const rawQuotes = Array.isArray(rawIn.quotes)
    ? rawIn.quotes
        .slice(0, 6)
        .filter((q): q is Record<string, unknown> => isObject(q))
        .map((q, idx): SupplierQuote => ({
          supplier: typeof q.supplier === 'string' ? q.supplier.slice(0, 80) : `Factory ${idx + 1}`,
          moq: num(q.moq, 500, 1, 1_000_000),
          unitPrice: num(q.unitPrice, 5, 0, 10_000),
          freightPerUnit: num(q.freightPerUnit, 1.5, 0, 10_000),
        }))
    : d.input.quotes;
  const quotes = rawQuotes.length > 0 ? rawQuotes : DEFAULT_SOURCING_INPUT.quotes;
  const strArr = (v: unknown, fallback: string[]) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 30) : fallback;

  return {
    input: {
      totalCapital: num(rawIn.totalCapital, d.input.totalCapital),
      quotes,
      pickedIndex: Math.min(quotes.length - 1, Math.floor(num(rawIn.pickedIndex, d.input.pickedIndex, 0, 10))),
      dailyUnitsSold: num(rawIn.dailyUnitsSold, d.input.dailyUnitsSold, 0, 100_000),
      currentStockUnits: num(rawIn.currentStockUnits, d.input.currentStockUnits),
      productionDays: num(rawIn.productionDays, d.input.productionDays, 0, 365),
      qcDays: num(rawIn.qcDays, d.input.qcDays, 0, 90),
      shippingDays: num(rawIn.shippingDays, d.input.shippingDays, 0, 180),
      customsDays: num(rawIn.customsDays, d.input.customsDays, 0, 90),
      orderMonth: Math.floor(num(rawIn.orderMonth, d.input.orderMonth, 1, 12)),
    },
    checkedFactoryIds: strArr(saved.checkedFactoryIds, d.checkedFactoryIds),
    checkedLaunchIds: strArr(saved.checkedLaunchIds, d.checkedLaunchIds),
  };
}

export type OfferLabState = CustomOfferInput;

export function restoreOfferLabState(saved: unknown, d: OfferLabState = OFFER_PRESETS[0].offer): OfferLabState {
  if (!isObject(saved)) return d;
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  return {
    productName: typeof saved.productName === 'string' ? saved.productName.slice(0, 120) : d.productName,
    singlePrice: num(saved.singlePrice, d.singlePrice, 1, 10_000),
    subDiscountPercent: num(saved.subDiscountPercent, d.subDiscountPercent, 0, 95),
    twoPackDiscountPercent: num(saved.twoPackDiscountPercent, d.twoPackDiscountPercent, 0, 95),
    threePackDiscountPercent: num(saved.threePackDiscountPercent, d.threePackDiscountPercent, 0, 95),
    freeShippingOver: num(saved.freeShippingOver, d.freeShippingOver, 0, 10_000),
  };
}

export interface ScriptPacerState {
  mode: PacerMode;
  text: string;
}

export function restoreScriptPacerState(saved: unknown, d: ScriptPacerState): ScriptPacerState {
  if (!isObject(saved)) return d;
  return {
    mode: saved.mode === 'vsl' || saved.mode === 'kling' ? saved.mode : d.mode,
    text: typeof saved.text === 'string' ? saved.text.slice(0, 12_000) : d.text,
  };
}

export interface AdsDoctorState {
  platform: 'meta' | 'google';
  meta: MetaAdSetInput;
  google: GoogleShoppingInput;
  searchTerms: string;
}

const VALID_RED_LINES = new Set(GOOGLE_MERCHANT_RED_LINES.map((r) => r.id));

export function restoreAdsDoctorState(saved: unknown, d: AdsDoctorState): AdsDoctorState {
  if (!isObject(saved)) return d;
  const nonNeg = (v: unknown, fallback: number, max = 10_000_000) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, v) : fallback;
  const nonNegInt = (v: unknown, fallback: number, max = 1_000_000) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : fallback;

  const rm = isObject(saved.meta) ? saved.meta : {};
  const rg = isObject(saved.google) ? saved.google : {};

  const redLinesChecked = Array.isArray(rg.redLinesChecked)
    ? [...new Set(rg.redLinesChecked.filter((id): id is string => typeof id === 'string' && VALID_RED_LINES.has(id)))]
    : d.google.redLinesChecked;

  return {
    platform: saved.platform === 'meta' || saved.platform === 'google' ? saved.platform : d.platform,
    meta: {
      spend: nonNeg(rm.spend, d.meta.spend),
      breakEvenCpp: nonNeg(rm.breakEvenCpp, d.meta.breakEvenCpp),
      purchases: nonNegInt(rm.purchases, d.meta.purchases),
      addToCarts: nonNegInt(rm.addToCarts, d.meta.addToCarts),
      linkCtrPercent: nonNeg(rm.linkCtrPercent, d.meta.linkCtrPercent, 100),
      linkCpc: nonNeg(rm.linkCpc, d.meta.linkCpc, 1000),
      hookRatePercent: nonNeg(rm.hookRatePercent, d.meta.hookRatePercent, 100),
      frequency: nonNeg(rm.frequency, d.meta.frequency, 100),
      daysRunning: nonNeg(rm.daysRunning, d.meta.daysRunning, 3650),
    },
    google: {
      title: typeof rg.title === 'string' ? rg.title.slice(0, 300) : d.google.title,
      brandName: typeof rg.brandName === 'string' ? rg.brandName.slice(0, 100) : d.google.brandName,
      headTerm: typeof rg.headTerm === 'string' ? rg.headTerm.slice(0, 100) : d.google.headTerm,
      monthlyBudget: nonNeg(rg.monthlyBudget, d.google.monthlyBudget),
      breakEvenRoas: nonNeg(rg.breakEvenRoas, d.google.breakEvenRoas, 100),
      currentRoas: nonNeg(rg.currentRoas, d.google.currentRoas, 100),
      currentCpo: nonNeg(rg.currentCpo, d.google.currentCpo),
      breakEvenCpo: nonNeg(rg.breakEvenCpo, d.google.breakEvenCpo),
      redLinesChecked,
    },
    searchTerms: typeof saved.searchTerms === 'string' ? saved.searchTerms.slice(0, 5_000) : d.searchTerms,
  };
}

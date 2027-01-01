// Pure launch-math calculator adapters exposed by the MCP `evaluate_launch_math` tool.
import {
  DEFAULT_MARKET_ANSWERS,
  recommendEntryPath,
  recommendMarket,
  type EntryPathInput,
  type MarketCardAnswers,
} from '../../shared/market-card.ts';
import { DEFAULT_HERO_CANDIDATE, evaluateHeroCandidate, type HeroCandidateInput } from '../../shared/product-gate.ts';
import {
  buildCustomOfferOptions,
  calculateMargins,
  evaluateMarginGuardrails,
  OFFER_PRESETS,
  type CustomOfferInput,
  type MarginCostInput,
} from '../../shared/margins.ts';
import { DEFAULT_MRR_INPUT, simulateMrr24Months, type MrrInput } from '../../shared/mrr.ts';
import {
  DEFAULT_SOURCING_INPUT,
  evaluateFactoryGate,
  evaluateSourcingPlan,
  type SourcingPlanInput,
} from '../../shared/sourcing.ts';
import {
  auditGoogleShopping,
  DEFAULT_GOOGLE_SHOPPING_INPUT,
  DEFAULT_META_ADSET_INPUT,
  diagnoseMetaAdSet,
  type GoogleShoppingInput,
  type MetaAdSetInput,
} from '../../shared/ads-doctor.ts';
import { paceScript, type PacerMode } from '../../shared/script-pacer.ts';

function asObj(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function finiteNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeNumberFields<T extends object>(base: T, raw: Record<string, unknown>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const key of Object.keys(base)) {
    const val = raw[key];
    if (val === undefined) continue;
    const baseVal = (base as Record<string, unknown>)[key];
    if (typeof baseVal === 'number') {
      if (typeof val === 'number' && Number.isFinite(val)) out[key] = val;
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

export function runCalculator(calculator: string, rawInput: Record<string, unknown>): unknown {
  switch (calculator) {
    case 'market_card': {
      const answers: MarketCardAnswers = {
        ...DEFAULT_MARKET_ANSWERS,
        ...(rawInput as Partial<MarketCardAnswers>),
        usUkGates: {
          ...DEFAULT_MARKET_ANSWERS.usUkGates,
          ...asObj(rawInput.usUkGates),
        },
      };
      const recommendation = recommendMarket(answers);
      const budgetTier = rawInput.budgetTier === 'funded' ? 'funded' : 'lean';
      const experience = rawInput.experience === 'experienced' ? 'experienced' : 'beginner';
      const entryPath = recommendEntryPath({
        targetMarket: recommendation.market,
        budgetTier,
        experience,
      } satisfies EntryPathInput);
      return { recommendation, entryPath };
    }
    case 'hero_validator': {
      const candidate = sanitizeNumberFields(DEFAULT_HERO_CANDIDATE, rawInput) as HeroCandidateInput;
      return evaluateHeroCandidate(candidate);
    }
    case 'offer_margins': {
      const baseOffer = OFFER_PRESETS[0]!.offer;
      const mergedOffer = { ...asObj(rawInput.offer), ...rawInput };
      const offer: CustomOfferInput = sanitizeNumberFields(baseOffer, mergedOffer);
      const rawCosts = { ...rawInput, ...asObj(rawInput.costs) };
      const rawThreshold =
        rawCosts.freeShippingOver === null
          ? null
          : typeof rawCosts.freeShippingOver === 'number' && Number.isFinite(rawCosts.freeShippingOver)
            ? rawCosts.freeShippingOver
            : offer.freeShippingOver;
      const freeShippingOver = rawThreshold === null || rawThreshold <= 0 ? null : rawThreshold;
      const costs: MarginCostInput = {
        unitCost: finiteNum(rawCosts.unitCost, 8),
        shippingCost: finiteNum(rawCosts.shippingCost, 5),
        extraUnitShipping: finiteNum(rawCosts.extraUnitShipping, 1.5),
        shippingCharged: finiteNum(rawCosts.shippingCharged, 4.99),
        feePercent: finiteNum(rawCosts.feePercent, 2.9),
        feeFixed: finiteNum(rawCosts.feeFixed, 0.3),
        freeShippingOver,
      };
      const daysPerUnit = Math.max(1, finiteNum(rawInput.daysPerUnit, 30));
      const options = buildCustomOfferOptions(offer);
      const rows = calculateMargins(options, costs);
      const guardrails = rows.map((r) => ({
        label: r.label,
        ...evaluateMarginGuardrails(r, offer.singlePrice, daysPerUnit),
      }));
      const rawMrr = rawInput.mrr ? asObj(rawInput.mrr) : null;
      const mrr = rawMrr
        ? simulateMrr24Months({
            ...sanitizeNumberFields(DEFAULT_MRR_INPUT, rawMrr),
            adOffFromMonth:
              rawMrr.adOffFromMonth === null
                ? null
                : typeof rawMrr.adOffFromMonth === 'number' && Number.isFinite(rawMrr.adOffFromMonth)
                  ? rawMrr.adOffFromMonth
                  : DEFAULT_MRR_INPUT.adOffFromMonth,
          } satisfies MrrInput)
        : undefined;
      return { rows, guardrails, ...(mrr ? { mrr } : {}) };
    }
    case 'sourcing_40_60': {
      const planInput: SourcingPlanInput = {
        ...sanitizeNumberFields(DEFAULT_SOURCING_INPUT, rawInput),
        quotes: Array.isArray(rawInput.quotes) ? rawInput.quotes : DEFAULT_SOURCING_INPUT.quotes,
      };
      const plan = evaluateSourcingPlan(planInput);
      const checkedFactoryIds = Array.isArray(rawInput.checkedFactoryIds)
        ? rawInput.checkedFactoryIds.filter((x): x is string => typeof x === 'string')
        : [];
      return { plan, factoryGate: evaluateFactoryGate(checkedFactoryIds) };
    }
    case 'ads_doctor': {
      const channel = rawInput.channel === 'google' ? 'google' : rawInput.channel === 'both' ? 'both' : 'meta';
      const meta =
        channel === 'meta' || channel === 'both'
          ? diagnoseMetaAdSet(sanitizeNumberFields(DEFAULT_META_ADSET_INPUT, asObj(rawInput.meta ?? rawInput)) as MetaAdSetInput)
          : undefined;
      const google =
        channel === 'google' || channel === 'both'
          ? auditGoogleShopping(
              sanitizeNumberFields(DEFAULT_GOOGLE_SHOPPING_INPUT, asObj(rawInput.google ?? rawInput)) as GoogleShoppingInput,
            )
          : undefined;
      return { ...(meta ? { meta } : {}), ...(google ? { google } : {}) };
    }
    case 'script_pacer': {
      const scriptText = typeof rawInput.scriptText === 'string' ? rawInput.scriptText : '';
      const mode: PacerMode = rawInput.mode === 'kling' ? 'kling' : 'vsl';
      return paceScript(scriptText, mode);
    }
    default:
      throw new Error(
        `Field "calculator" is required and must be one of: market_card, hero_validator, offer_margins, sourcing_40_60, ads_doctor, script_pacer.`,
      );
  }
}

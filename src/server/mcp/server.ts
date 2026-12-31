import { createHash, timingSafeEqual } from 'node:crypto';
import {
  isSavingCall,
  MCP_AUTH_REQUIRED_ERROR,
  MCP_INSTRUCTIONS,
  MCP_PROTOCOL_VERSION,
  MCP_RESEARCH_ONLY_ERROR,
  MCP_RESOURCES,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  resolveDiscoverAction,
  resolveTeardownAction,
  resolveWorkspaceAction,
  SUPPORTED_MCP_VERSIONS,
  toolsFor,
  type JsonRpcId,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../../shared/mcp.ts';
import {
  MAX_SUMMARY_CHARS,
  MCP_PAGE_SIZE,
  normalizeOffset,
  pageOf,
  SHOP_SECTIONS,
  shopSections,
  summarizeShop,
  type ShopSection,
} from '../../shared/mcp-summary.ts';
import type { CompareResult } from '../../shared/compare.ts';
import type { PriceMapResult } from '../../shared/price-map.ts';
import type { LookupResult, ShopReport, TrendTerm } from '../../shared/shop.ts';
import type { WatchReport } from '../../shared/watch.ts';
import {
  DEFAULT_MARKET_ANSWERS,
  recommendEntryPath,
  recommendMarket,
  type EntryPathInput,
  type MarketCardAnswers,
} from '../../shared/market-card.ts';
import { auditNinePdpBlocks, DEFAULT_HERO_CANDIDATE, evaluateHeroCandidate, type HeroCandidateInput } from '../../shared/product-gate.ts';
import type { Teardown } from '../../shared/teardown.ts';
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
import { markSentence, VOICE_KINDS, type VoiceKind } from '../../shared/voice.ts';

/**
 * Transport-agnostic execution context.
 * Locally, `request` calls in-process Hono `app.request`.
 * In future multi-tenant SaaS deployments, pass a tenant-scoped request dispatcher & `caller`.
 */
export interface McpContext {
  request: (path: string, init?: RequestInit) => Response | Promise<Response>;
  canSave: boolean;
  caller?: {
    tenantId?: string;
    userId?: string;
  };
}

export type McpAuthorizer = () => { canSave: boolean } | null;

export type McpMessageHandler = (message: unknown) => Promise<JsonRpcResponse | null>;

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest();

/** Extracts the raw token from an `Authorization: Bearer <token>` header. */
export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match ? match[1]! : null;
}

/** Constant-time Bearer token check for `BRANDPILOT_MCP_TOKEN`. */
export function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  return timingSafeEqual(sha256(match[1]!), sha256(expectedToken));
}

function ok(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function err(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } };
}

function toolResult(data: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    ...(isError ? { isError: true } : {}),
  };
}

function asObj(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function encodePathSegment(value: string): string {
  if (!value || value === '.' || value === '..') {
    throw new Error('Invalid path value.');
  }
  return encodeURIComponent(value);
}

async function apiJson(ctx: McpContext, path: string, init?: RequestInit): Promise<unknown> {
  const pathname = new URL(path, 'http://localhost').pathname;
  if (!pathname.startsWith('/api/') || pathname === '/api/mcp-codes' || pathname.startsWith('/api/mcp-codes/')) {
    throw new Error('Invalid API path.');
  }
  const res = await ctx.request(path, init);
  if (res.status === 204) return { ok: true };
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed !== null && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `BrandPilot API error (${res.status}).`;
    throw new Error(msg);
  }
  return parsed;
}

function postJson(path: string, body: unknown): [string, RequestInit] {
  return [
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  ];
}

function patchJson(path: string, body: unknown): [string, RequestInit] {
  return [
    path,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  ];
}

function qs(entries: Record<string, string | number | boolean | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(entries)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

function sanitizeErrorPaths(message: string): string {
  return message
    .replace(/[A-Za-z]:\\[^\s"'`,;)]+/g, '<local-path>')
    .replace(/\/(?:Users|home|var|tmp|opt|etc)\/[^\s"'`,;)]+/g, '<local-path>');
}

function normalizeDiscoverMarket(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return undefined;
  if (cleaned === 'us') return 'com';
  if (cleaned === 'gb') return 'uk';
  return cleaned;
}

function runCalculator(calculator: string, rawInput: Record<string, unknown>): unknown {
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
      const candidate: HeroCandidateInput = {
        ...DEFAULT_HERO_CANDIDATE,
        ...(rawInput as Partial<HeroCandidateInput>),
      };
      return evaluateHeroCandidate(candidate);
    }
    case 'offer_margins': {
      const offer: CustomOfferInput = {
        ...OFFER_PRESETS[0]!.offer,
        ...asObj(rawInput.offer),
        ...(rawInput as Partial<CustomOfferInput>),
      };
      const rawCosts = { ...rawInput, ...asObj(rawInput.costs) };
      const costs: MarginCostInput = {
        unitCost: typeof rawCosts.unitCost === 'number' ? rawCosts.unitCost : 8,
        shippingCost: typeof rawCosts.shippingCost === 'number' ? rawCosts.shippingCost : 5,
        extraUnitShipping: typeof rawCosts.extraUnitShipping === 'number' ? rawCosts.extraUnitShipping : 1.5,
        shippingCharged: typeof rawCosts.shippingCharged === 'number' ? rawCosts.shippingCharged : 4.99,
        feePercent: typeof rawCosts.feePercent === 'number' ? rawCosts.feePercent : 2.9,
        feeFixed: typeof rawCosts.feeFixed === 'number' ? rawCosts.feeFixed : 0.3,
        freeShippingOver:
          rawCosts.freeShippingOver === null || typeof rawCosts.freeShippingOver === 'number'
            ? rawCosts.freeShippingOver
            : offer.freeShippingOver,
      };
      const daysPerUnit = typeof rawInput.daysPerUnit === 'number' ? rawInput.daysPerUnit : 30;
      const options = buildCustomOfferOptions(offer);
      const rows = calculateMargins(options, costs);
      const guardrails = rows.map((r) => ({
        label: r.label,
        ...evaluateMarginGuardrails(r, offer.singlePrice, daysPerUnit),
      }));
      const mrr = rawInput.mrr
        ? simulateMrr24Months({ ...DEFAULT_MRR_INPUT, ...asObj(rawInput.mrr) } as MrrInput)
        : undefined;
      return { rows, guardrails, ...(mrr ? { mrr } : {}) };
    }
    case 'sourcing_40_60': {
      const planInput: SourcingPlanInput = {
        ...DEFAULT_SOURCING_INPUT,
        ...(rawInput as Partial<SourcingPlanInput>),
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
          ? diagnoseMetaAdSet({ ...DEFAULT_META_ADSET_INPUT, ...asObj(rawInput.meta ?? rawInput) } as MetaAdSetInput)
          : undefined;
      const google =
        channel === 'google' || channel === 'both'
          ? auditGoogleShopping({
              ...DEFAULT_GOOGLE_SHOPPING_INPUT,
              ...asObj(rawInput.google ?? rawInput),
            } as GoogleShoppingInput)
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

const ALLOWED_SECTIONS = new Set<string>(SHOP_SECTIONS);
const ALLOWED_ITEM_TYPES = new Set(['ad', 'shop', 'product', 'quote']);
const ALLOWED_DISCOVER_SHOW = new Set(['all', 'new', 'saved', 'hidden']);

function parseSections(raw: unknown): ShopSection[] | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw)) {
    throw new Error(`Field "sections" must be an array containing allowed sections: ${SHOP_SECTIONS.join(', ')}.`);
  }
  const sections: ShopSection[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !ALLOWED_SECTIONS.has(item)) {
      throw new Error(`Invalid "sections" value "${String(item)}". Allowed sections: ${SHOP_SECTIONS.join(', ')}.`);
    }
    sections.push(item as ShopSection);
  }
  return sections;
}

async function executeTool(ctx: McpContext, name: string, args: Record<string, unknown>): Promise<unknown> {
  if (!ctx.canSave && isSavingCall(name, args)) {
    throw new Error(MCP_RESEARCH_ONLY_ERROR);
  }
  switch (name) {
    case 'list_shops': {
      const shops = (await apiJson(ctx, '/api/shops')) as unknown[];
      const page = pageOf(shops, args.offset as number | undefined);
      return { shops: page.items, total: page.total, offset: page.offset, left: page.left };
    }
    case 'lookup_shop': {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) {
        throw new Error('Field "query" is required: pass a store domain (e.g. "brand.com") or brand/product search term.');
      }
      const result = (await apiJson(ctx, ...postJson('/api/lookup', { query, refresh: args.refresh === true }))) as LookupResult;
      if (result.kind === 'shop') {
        const envelopeBudget = Math.max(2500, MAX_SUMMARY_CHARS - JSON.stringify({ kind: 'shop', report: {}, links: result.links }).length);
        return { kind: 'shop', report: summarizeShop(result.report, envelopeBudget), links: result.links };
      }
      const page = pageOf(result.matches, args.offset as number | undefined);
      return { kind: 'name', query: result.query, links: result.links, matches: page.items, total: page.total, offset: page.offset, left: page.left };
    }
    case 'get_shop_report': {
      const domain = typeof args.domain === 'string' ? args.domain.trim() : '';
      if (!domain) {
        throw new Error('Field "domain" is required: pass a saved shop domain (e.g. "brand.com"). Call list_shops first to see saved domains.');
      }
      const sections = parseSections(args.sections);
      const res = (await apiJson(ctx, `/api/shops/${encodePathSegment(domain)}`)) as {
        kind: 'shop';
        report: ShopReport;
        links: unknown;
      };
      if (sections && sections.length > 0) {
        return shopSections(res.report, sections, args.offset as number | undefined);
      }
      const linksOverhead = JSON.stringify({ links: res.links }).length;
      return { ...summarizeShop(res.report, Math.max(2500, MAX_SUMMARY_CHARS - linksOverhead)), links: res.links };
    }
    case 'set_shop_options': {
      const domain = typeof args.domain === 'string' ? args.domain.trim() : '';
      if (!domain) {
        throw new Error('Field "domain" is required: pass a saved shop domain (e.g. "brand.com"). Call list_shops first to see saved domains.');
      }
      const patch: Record<string, unknown> = {};
      if ('tracked' in args) patch.tracked = args.tracked;
      if ('niche' in args) patch.niche = args.niche;
      if ('hero' in args) patch.hero = args.hero;
      if ('mine' in args) patch.mine = args.mine;
      return apiJson(ctx, ...patchJson(`/api/shops/${encodePathSegment(domain)}`, patch));
    }
    case 'compare_shops': {
      const domains = Array.isArray(args.domains)
        ? args.domains.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        : [];
      if (domains.length < 2 || domains.length > 4) {
        throw new Error('Field "domains" must be an array of 2 to 4 shop domains (e.g. ["a.com", "b.com"]). Call list_shops first to see saved domains.');
      }
      const result = (await apiJson(ctx, `/api/compare${qs({ domains: domains.join(',') })}`)) as CompareResult;
      return {
        shops: result.shops.map((s) => summarizeShop(s)),
        missing: result.missing,
        mixedCurrencies: result.mixedCurrencies,
        eurRates: result.eurRates,
      };
    }
    case 'teardown_product': {
      const action = resolveTeardownAction(args);
      if (action === 'list') {
        const teardowns = (await apiJson(ctx, '/api/teardowns')) as unknown[];
        const page = pageOf(teardowns, args.offset as number | undefined);
        return { teardowns: page.items, total: page.total, offset: page.offset, left: page.left };
      }
      if (action === 'get') {
        const id = Number(args.id);
        if (!Number.isInteger(id) || id < 1) {
          throw new Error('Field "id" must be a positive integer teardown id. Call teardown_product with action="list" first to see saved ids.');
        }
        const teardown = (await apiJson(ctx, `/api/teardowns/${encodePathSegment(String(id))}`)) as Teardown;
        return { teardown, nineBlockAudit: auditNinePdpBlocks(teardown) };
      }
      if (action === 'run') {
        const url = typeof args.url === 'string' ? args.url.trim() : '';
        if (!url) {
          throw new Error('Field "url" is required for action="run": pass a full product page URL (e.g. "https://brand.com/products/item").');
        }
        const teardown = (await apiJson(ctx, ...postJson('/api/teardowns', { url }))) as Teardown;
        return { teardown, nineBlockAudit: auditNinePdpBlocks(teardown) };
      }
      throw new Error('Field "action" must be one of: run, list, get.');
    }
    case 'get_market_gaps': {
      return apiJson(
        ctx,
        `/api/gaps${qs({
          niche: typeof args.niche === 'number' ? args.niche : undefined,
          inStock: args.inStock === true ? '1' : undefined,
        })}`,
      );
    }
    case 'get_price_map': {
      const result = (await apiJson(
        ctx,
        `/api/prices${qs({
          q: typeof args.q === 'string' ? args.q : undefined,
          niche: typeof args.niche === 'number' ? args.niche : undefined,
          inStock: args.inStock === true ? '1' : undefined,
        })}`,
      )) as PriceMapResult;
      return {
        tabs: result.tabs.map((t) => {
          const page = pageOf(t.rows, args.offset as number | undefined);
          return {
            tab: t.tab,
            label: t.label,
            unitWord: t.unitWord,
            summary: t.summary,
            rows: page.items,
            total: page.total,
            ...(t.total > t.rows.length
              ? { matchedTotal: t.total, note: 'Too many matches: rows hold only the cheapest and priciest. Use a narrower q for the rest.' }
              : {}),
            offset: page.offset,
            left: page.left,
          };
        }),
        olderStores: result.olderStores,
        ratesAvailable: result.ratesAvailable,
        message: result.message,
      };
    }
    case 'get_watch_report': {
      if (args.days !== undefined && args.days !== 7 && args.days !== 30) {
        throw new Error('Field "days" must be 7 or 30.');
      }
      const result = (await apiJson(
        ctx,
        `/api/watch${qs({
          days: args.days === 30 ? 30 : 7,
          niche: typeof args.niche === 'number' ? args.niche : undefined,
        })}`,
      )) as WatchReport;
      const page = pageOf(result.shops, args.offset as number | undefined);
      return {
        days: result.days,
        niche: result.niche,
        generatedAt: result.generatedAt,
        summary: result.summary,
        shops: page.items,
        total: page.total,
        offset: page.offset,
        left: page.left,
      };
    }
    case 'get_trends': {
      if (args.days !== undefined && args.days !== 30 && args.days !== 90) {
        throw new Error('Field "days" must be 30 or 90.');
      }
      if (args.minShops !== undefined && args.minShops !== 2 && args.minShops !== 3 && args.minShops !== 5) {
        throw new Error('Field "minShops" must be 2, 3, or 5.');
      }
      const terms = (await apiJson(
        ctx,
        `/api/trends${qs({
          days: args.days === 90 ? 90 : 30,
          niche: typeof args.niche === 'number' ? args.niche : undefined,
          country: typeof args.country === 'string' ? args.country.toUpperCase() : undefined,
          min: typeof args.minShops === 'number' ? args.minShops : undefined,
        })}`,
      )) as TrendTerm[];
      const page = pageOf(terms, args.offset as number | undefined);
      return { terms: page.items, total: page.total, offset: page.offset, left: page.left };
    }
    case 'check_demand': {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) return { checks: await apiJson(ctx, '/api/demand') };
      return apiJson(ctx, ...postJson('/api/demand', { query, refresh: args.refresh === true }));
    }
    case 'discover_stores': {
      const action = resolveDiscoverAction(args);
      if (action === 'overview') return apiJson(ctx, '/api/discover');
      if (action === 'rows') {
        const listId = Number(args.listId);
        if (!Number.isInteger(listId) || listId < 1) {
          throw new Error('Field "listId" must be a positive integer. Call discover_stores with action="overview" first to see list ids.');
        }
        if (args.show !== undefined && (typeof args.show !== 'string' || !ALLOWED_DISCOVER_SHOW.has(args.show))) {
          throw new Error('Field "show" must be one of: all, new, saved, hidden.');
        }
        const safeOffset = normalizeOffset(args.offset);
        const result = (await apiJson(
          ctx,
          `/api/discover/lists/${encodePathSegment(String(listId))}/rows${qs({
            show: typeof args.show === 'string' ? args.show : undefined,
            market: normalizeDiscoverMarket(args.market),
            offset: safeOffset,
          })}`,
        )) as { rows: unknown[]; total: number };
        const items = Array.isArray(result.rows) ? result.rows.slice(0, MCP_PAGE_SIZE) : [];
        const total = typeof result.total === 'number' ? result.total : items.length;
        const left = Math.max(0, total - (safeOffset + items.length));
        return { rows: items, total, offset: safeOffset, left };
      }
      if (action === 'create_list') {
        const listName = typeof args.name === 'string' ? args.name.trim() : '';
        if (!listName) {
          throw new Error('Field "name" is required for action="create_list": pass a short list name (1 to 60 characters).');
        }
        const words = typeof args.words === 'string' ? args.words.trim() : '';
        if (!words) {
          throw new Error('Field "words" is required for action="create_list": pass comma- or newline-separated keywords.');
        }
        return apiJson(
          ctx,
          ...postJson('/api/discover/lists', {
            name: listName,
            words,
            skip: typeof args.skip === 'string' ? args.skip : '',
          }),
        );
      }
      if (action === 'set_status') {
        const domain = typeof args.domain === 'string' ? args.domain.trim() : '';
        if (!domain) {
          throw new Error('Field "domain" is required for action="set_status". Call discover_stores with action="rows" first to see domains.');
        }
        if (args.status !== undefined && args.status !== null && args.status !== 'saved' && args.status !== 'hidden') {
          throw new Error('Field "status" must be "saved", "hidden", or null.');
        }
        return apiJson(ctx, `/api/discover/sites/${encodePathSegment(domain)}/status`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status: args.status ?? null }),
        });
      }
      throw new Error('Field "action" must be one of: overview, rows, create_list, set_status.');
    }
    case 'list_saved_items': {
      if (args.type !== undefined && (typeof args.type !== 'string' || !ALLOWED_ITEM_TYPES.has(args.type))) {
        throw new Error('Field "type" must be one of: ad, shop, product, quote.');
      }
      const query = qs({
        folder: typeof args.folderId === 'number' ? args.folderId : undefined,
        type: typeof args.type === 'string' ? args.type : undefined,
        niche: typeof args.niche === 'number' ? args.niche : undefined,
        q: typeof args.q === 'string' ? args.q : undefined,
        risky: args.risky === true ? '1' : undefined,
      });
      const [items, folders, niches, tags] = await Promise.all([
        apiJson(ctx, `/api/items${query}`),
        apiJson(ctx, '/api/folders'),
        apiJson(ctx, '/api/niches'),
        apiJson(ctx, '/api/tags'),
      ]);
      const page = pageOf(Array.isArray(items) ? items : [], args.offset as number | undefined);
      return { items: page.items, total: page.total, offset: page.offset, left: page.left, folders, niches, tags };
    }
    case 'save_item': {
      if (args.mode !== undefined && args.mode !== 'item' && args.mode !== 'quotes') {
        throw new Error('Field "mode" must be "item" or "quotes".');
      }
      if (args.mode === 'quotes') {
        const validKinds = new Set<string>(VOICE_KINDS);
        const quotes = Array.isArray(args.quotes)
          ? args.quotes.map((q) => {
              const obj = asObj(q);
              const text = typeof obj.text === 'string' ? obj.text : '';
              const provided = Array.isArray(obj.kinds)
                ? obj.kinds.filter((k): k is VoiceKind => typeof k === 'string' && validKinds.has(k))
                : [];
              const kinds = provided.length > 0 ? provided : markSentence(text).kinds;
              return { text, kinds };
            })
          : [];
        if (quotes.length === 0) {
          throw new Error('Field "quotes" is required for mode="quotes": pass a non-empty array of { text } objects.');
        }
        return apiJson(
          ctx,
          ...postJson('/api/quotes', {
            niche: args.niche ?? null,
            source: typeof args.source === 'string' ? args.source : undefined,
            link: typeof args.url === 'string' ? args.url : undefined,
            topic: typeof args.topic === 'string' ? args.topic : typeof args.brand === 'string' ? args.brand : undefined,
            quotes,
          }),
        );
      }
      if (args.type !== undefined && (typeof args.type !== 'string' || !ALLOWED_ITEM_TYPES.has(args.type))) {
        throw new Error('Field "type" must be one of: ad, shop, product, quote.');
      }
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) {
        throw new Error('Field "title" is required for mode="item": pass a short title for the item.');
      }
      const itemType =
        args.type === 'ad' || args.type === 'shop' || args.type === 'product' || args.type === 'quote'
          ? args.type
          : 'ad';
      const folderIds = Array.isArray(args.folderIds)
        ? args.folderIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id))
        : typeof args.folderId === 'number' && Number.isInteger(args.folderId)
          ? [args.folderId]
          : [];
      const details: Record<string, unknown> = {};
      if (typeof args.brand === 'string' && args.brand.trim()) details.advertiser = args.brand.trim();
      if (typeof args.hookText === 'string' && args.hookText.trim()) details.hookText = args.hookText.trim();
      if (typeof args.bodyText === 'string' && args.bodyText.trim()) {
        if (itemType === 'quote') {
          details.quoteText = args.bodyText.trim();
          details.kinds = markSentence(args.bodyText.trim()).kinds;
        } else {
          details.adCopy = args.bodyText.trim();
        }
      }
      if (itemType === 'quote') {
        if (typeof args.source === 'string' && args.source.trim()) details.source = args.source.trim();
        if (typeof args.topic === 'string' && args.topic.trim()) details.topic = args.topic.trim();
      }
      return apiJson(
        ctx,
        ...postJson('/api/items', {
          type: itemType,
          title,
          folderIds,
          niche: args.niche ?? null,
          url: typeof args.url === 'string' ? args.url : null,
          notes: typeof args.notes === 'string' ? args.notes : '',
          details,
          tags: Array.isArray(args.tags) ? args.tags : [],
        }),
      );
    }
    case 'manage_workspace': {
      const action = resolveWorkspaceAction(args);
      if (action === 'create_folder') {
        if (typeof args.name !== 'string' || !args.name.trim()) {
          throw new Error('Field "name" is required for action="create_folder".');
        }
        return apiJson(ctx, ...postJson('/api/folders', { name: args.name, parentId: args.parentId ?? null }));
      }
      if (action === 'rename_folder') {
        const id = Number(args.id);
        if (!Number.isInteger(id) || id < 1) {
          throw new Error('Field "id" must be a positive integer folder id. Call list_saved_items first to see folder ids.');
        }
        if (typeof args.name !== 'string' || !args.name.trim()) {
          throw new Error('Field "name" is required for action="rename_folder".');
        }
        return apiJson(ctx, ...patchJson(`/api/folders/${encodePathSegment(String(id))}`, { name: args.name }));
      }
      if (action === 'create_niche') {
        if (typeof args.name !== 'string' || !args.name.trim()) {
          throw new Error('Field "name" is required for action="create_niche".');
        }
        const tags = Array.isArray(args.tags)
          ? args.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          : typeof args.words === 'string'
            ? args.words
                .split(/[,\r\n]+/)
                .map((w) => w.trim())
                .filter(Boolean)
            : undefined;
        return apiJson(
          ctx,
          ...postJson('/api/niches', {
            name: args.name,
            colour: typeof args.colour === 'string' ? args.colour : undefined,
            tags,
          }),
        );
      }
      if (action === 'backup_status') {
        const status = asObj(await apiJson(ctx, '/api/backup'));
        return {
          lastBackupAt: status.lastBackupAt ?? null,
          lastError: typeof status.lastError === 'string' ? sanitizeErrorPaths(status.lastError) : null,
        };
      }
      if (action === 'backup_now') {
        try {
          const status = asObj(await apiJson(ctx, '/api/backup', { method: 'POST' }));
          return {
            lastBackupAt: status.lastBackupAt ?? null,
            lastError: typeof status.lastError === 'string' ? sanitizeErrorPaths(status.lastError) : null,
          };
        } catch (e) {
          throw new Error(sanitizeErrorPaths(e instanceof Error ? e.message : String(e)));
        }
      }
      throw new Error('Field "action" is required and must be one of: create_folder, rename_folder, create_niche, backup_status, backup_now.');
    }
    case 'evaluate_launch_math': {
      const calculator = typeof args.calculator === 'string' ? args.calculator : '';
      return runCalculator(calculator, asObj(args.input));
    }
    default:
      throw new Error(`Unknown tool "${name}".`);
  }
}

async function readResource(ctx: McpContext, uri: string) {
  if (uri !== 'brandpilot://workspace/summary') {
    throw new Error(`Unknown resource "${uri}".`);
  }
  const [shops, folders, niches, items] = await Promise.all([
    apiJson(ctx, '/api/shops').catch(() => []),
    apiJson(ctx, '/api/folders').catch(() => []),
    apiJson(ctx, '/api/niches').catch(() => []),
    apiJson(ctx, '/api/items').catch(() => []),
  ]);
  const shopList = Array.isArray(shops) ? shops : [];
  const folderList = Array.isArray(folders) ? folders : [];
  const nicheList = Array.isArray(niches) ? niches : [];
  const itemList = Array.isArray(items) ? items : [];
  const summary = {
    shopsCount: shopList.length,
    trackedShopsCount: shopList.filter((s) => Boolean(asObj(s).tracked)).length,
    foldersCount: folderList.length,
    nichesCount: nicheList.length,
    savedItemsCount: itemList.length,
    domains: shopList.slice(0, 25).map((s) => asObj(s).domain).filter((d): d is string => typeof d === 'string'),
  };
  return {
    contents: [
      {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(summary),
      },
    ],
  };
}

/** Creates a JSON-RPC 2.0 MCP message handler backed by the supplied `McpContext`. */
export function createMcpHandler(ctx: McpContext): McpMessageHandler {
  return async (raw: unknown): Promise<JsonRpcResponse | null> => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return err(null, -32600, 'Invalid JSON-RPC request.');
    }
    const req = raw as Partial<JsonRpcRequest>;
    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return err(req.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.');
    }
    const isNotification = req.id === undefined;
    const id: JsonRpcId = req.id ?? null;

    if (isNotification || req.method.startsWith('notifications/')) {
      return null;
    }

    const params = asObj(req.params);

    try {
      switch (req.method) {
        case 'initialize': {
          const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : MCP_PROTOCOL_VERSION;
          const protocolVersion = (SUPPORTED_MCP_VERSIONS as readonly string[]).includes(requested)
            ? requested
            : MCP_PROTOCOL_VERSION;
          return ok(id, {
            protocolVersion,
            capabilities: { tools: {}, resources: {} },
            serverInfo: MCP_SERVER_INFO,
            instructions: MCP_INSTRUCTIONS,
          });
        }
        case 'ping':
          return ok(id, {});
        case 'tools/list':
          return ok(id, { tools: toolsFor(ctx.canSave) });
        case 'tools/call': {
          const name = typeof params.name === 'string' ? params.name : '';
          if (!name) return err(id, -32602, 'Tool name is required.');
          if (!MCP_TOOLS.some((t) => t.name === name)) {
            return ok(id, toolResult({ error: `Unknown tool "${name}".` }, true));
          }
          try {
            const data = await executeTool(ctx, name, asObj(params.arguments));
            return ok(id, toolResult(data));
          } catch (e) {
            return ok(id, toolResult({ error: e instanceof Error ? e.message : String(e) }, true));
          }
        }
        case 'resources/list':
          return ok(id, { resources: MCP_RESOURCES });
        case 'resources/read': {
          const uri = typeof params.uri === 'string' ? params.uri : '';
          if (!uri) return err(id, -32602, 'Resource uri is required.');
          try {
            return ok(id, await readResource(ctx, uri));
          } catch (e) {
            return err(id, -32002, e instanceof Error ? e.message : String(e));
          }
        }
        default:
          return isNotification ? null : err(id, -32601, `Method not found: ${req.method}`);
      }
    } catch (e) {
      return isNotification ? null : err(id, -32603, e instanceof Error ? e.message : 'Internal MCP error.');
    }
  };
}

/** Creates a message handler that verifies a code on every message (used by stdio transport). */
export function createAuthorizedMcpHandler(opts: {
  request: McpContext['request'];
  authorize: McpAuthorizer;
  caller?: McpContext['caller'];
}): McpMessageHandler {
  return async (raw: unknown): Promise<JsonRpcResponse | null> => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return err(null, -32600, 'Invalid JSON-RPC request.');
    }
    const req = raw as Partial<JsonRpcRequest>;
    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return err(req.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.');
    }
    const isNotification = req.id === undefined;
    const id: JsonRpcId = req.id ?? null;

    const auth = opts.authorize();
    if (!auth) {
      if (isNotification || req.method.startsWith('notifications/')) return null;
      return err(id, -32001, MCP_AUTH_REQUIRED_ERROR);
    }

    const handler = createMcpHandler({
      request: opts.request,
      canSave: auth.canSave,
      caller: opts.caller,
    });
    return handler(raw);
  };
}

/** Processes one newline-delimited JSON-RPC 2.0 line for stdio MCP transport. */
export async function processJsonRpcLine(line: string, handler: McpMessageHandler): Promise<string | null> {
  const trimmed = line.trim();
  if (!trimmed) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return JSON.stringify(err(null, -32700, 'Parse error: invalid JSON.'));
  }
  const response = await handler(parsed);
  return response ? JSON.stringify(response) : null;
}

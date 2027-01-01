import type { Folder, Item, ItemFilter, ItemInput, ItemPatch, Niche, QuoteSource, TagCount } from '../shared/types.ts';
import type { VoiceKind } from '../shared/voice.ts';
import type { LibraryRow } from '../shared/library.ts';
import type { NicheInfo } from '../shared/niches.ts';
import type { PriceMapResult } from '../shared/price-map.ts';
import type { Teardown, TeardownSummary } from '../shared/teardown.ts';
import type { GapsResult } from '../shared/gaps.ts';
import type { InsideResult } from '../shared/inside.ts';
import type { WatchReport } from '../shared/watch.ts';
import type { CompareResult } from '../shared/compare.ts';
import type { HistoryResult, LookupResult, ShopReport, ShopSummary, TrendTerm } from '../shared/shop.ts';
import type { DemandResult, DemandSummary } from '../shared/demand.ts';
import type { PolicyComparisonLine } from '../shared/policies.ts';
import type { BackupStatus } from '../shared/backup.ts';
import type { DiscoverFilter, DiscoverList, DiscoverRow, DiscoverStatus } from '../shared/discover.ts';
import type { McpCode } from '../shared/mcp.ts';

const isArDoc = () => typeof document !== 'undefined' && document.documentElement.lang === 'ar';

const offlineMessage = () =>
  isArDoc()
    ? 'التطبيق غير قيد التشغيل. شغّله بالأمر "npm start" ثم حاول مرة أخرى.'
    : 'BrandPilot is not running. Start it with "npm start", then try again.';

/** fetch, but a dropped connection becomes a message that says what to do. */
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new Error(offlineMessage());
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await send(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(
      data?.error ?? (isArDoc() ? `فشل الطلب (${res.status}).` : `Request failed (${res.status}).`),
    );
  }
  if (res.status === 204) return null as T;
  try {
    return (await res.json()) as T;
  } catch {
    // Usually the page is newer than the running app (it was updated but not restarted).
    throw new Error(
      isArDoc()
        ? 'أرسل التطبيق إجابة غير متوقعة. أغلقه ثم شغّله من جديد وحاول مرة أخرى.'
        : 'The app sent an unexpected answer. Close BrandPilot and start it again, then retry.',
    );
  }
}

export const api = {
  folders: () => request<Folder[]>('GET', '/api/folders'),
  createFolder: (name: string, parentId: number | null) =>
    request<Folder>('POST', '/api/folders', { name, parentId }),
  updateFolder: (id: number, patch: { name?: string; parentId?: number | null; archived?: boolean }) =>
    request<Folder>('PATCH', `/api/folders/${id}`, patch),
  deleteFolder: (id: number) => request<null>('DELETE', `/api/folders/${id}`),

  items: (filter: ItemFilter) => {
    const params = new URLSearchParams();
    if (filter.folderId !== undefined) params.set('folder', String(filter.folderId));
    if (filter.type) params.set('type', filter.type);
    if (filter.niche) params.set('niche', String(filter.niche));
    if (filter.tag) params.set('tag', filter.tag);
    if (filter.q) params.set('q', filter.q);
    if (filter.sort) params.set('sort', filter.sort);
    if (filter.risky) params.set('risky', '1');
    return request<Item[]>('GET', `/api/items?${params}`);
  },
  createItem: (input: ItemInput) => request<Item>('POST', '/api/items', input),
  saveQuotes: (input: {
    quotes: { text: string; kinds: VoiceKind[] }[];
    source?: QuoteSource;
    link?: string | null;
    topic?: string;
    niche?: Niche | null;
  }) => request<{ saved: Item[]; already: number; tooLong: number }>('POST', '/api/quotes', input),
  updateItem: (id: number, patch: ItemPatch) => request<Item>('PATCH', `/api/items/${id}`, patch),
  deleteItem: (id: number) => request<null>('DELETE', `/api/items/${id}`),

  tags: () => request<TagCount[]>('GET', '/api/tags'),

  backupStatus: () => request<BackupStatus>('GET', '/api/backup'),
  backupNow: () => request<BackupStatus>('POST', '/api/backup'),

  mcpCodes: () => request<McpCode[]>('GET', '/api/mcp-codes'),
  createMcpCode: (input: { label: string; canSave: boolean }) =>
    request<{ code: McpCode; token: string; projectRoot: string }>('POST', '/api/mcp-codes', input),
  deleteMcpCode: (id: number) => request<null>('DELETE', `/api/mcp-codes/${id}`),

  lookup: (query: string, refresh = false) => request<LookupResult>('POST', '/api/lookup', { query, refresh }),
  teardown: (url: string) => request<Teardown>('POST', '/api/teardowns', { url }),
  teardowns: () => request<TeardownSummary[]>('GET', '/api/teardowns'),
  getTeardown: (id: number) => request<Teardown>('GET', `/api/teardowns/${id}`),
  deleteTeardown: (id: number) => request<void>('DELETE', `/api/teardowns/${id}`),
  prices: (q: { keyword: string; niche: number | null; domains: string[]; inStock: boolean }) => {
    const params = new URLSearchParams({ q: q.keyword });
    if (q.niche) params.set('niche', String(q.niche));
    if (q.domains.length) params.set('domains', q.domains.join(','));
    if (q.inStock) params.set('inStock', '1');
    return request<PriceMapResult>('GET', `/api/prices?${params}`);
  },
  shops: () => request<ShopSummary[]>('GET', '/api/shops'),
  niches: () => request<NicheInfo[]>('GET', '/api/niches'),
  createNiche: (input: { name: string }) => request<NicheInfo>('POST', '/api/niches', input),
  updateNiche: (id: number, patch: Partial<Pick<NicheInfo, 'name' | 'colour' | 'tags' | 'trendIgnore' | 'healthChecks'>>) =>
    request<NicheInfo>('PATCH', `/api/niches/${id}`, patch),
  reorderNiches: (ids: number[]) => request<NicheInfo[]>('PUT', '/api/niches/order', { ids }),
  nicheUsage: (id: number) => request<{ shops: number; items: number }>('GET', `/api/niches/${id}/usage`),
  deleteNiche: (id: number) => request<null>('DELETE', `/api/niches/${id}`),
  library: () => request<{ rows: LibraryRow[]; ratesAvailable: boolean }>('GET', '/api/library'),
  shop: (domain: string) => request<LookupResult>('GET', `/api/shops/${encodeURIComponent(domain)}`),
  trackShop: (domain: string, tracked: boolean) =>
    request<ShopReport>('PATCH', `/api/shops/${encodeURIComponent(domain)}`, { tracked }),
  setShopNiche: (domain: string, niche: Niche | null) =>
    request<ShopReport>('PATCH', `/api/shops/${encodeURIComponent(domain)}`, { niche }),
  setMine: (domain: string, mine: boolean) =>
    request<ShopReport>('PATCH', `/api/shops/${encodeURIComponent(domain)}`, { mine }),
  inside: (q: { niche: number | null }) =>
    request<InsideResult>('GET', `/api/inside?${new URLSearchParams(q.niche !== null ? { niche: String(q.niche) } : {})}`),
  gaps: (q: { niche: number | null; inStock: boolean }) =>
    request<GapsResult>('GET', `/api/gaps?${new URLSearchParams({ ...(q.niche !== null ? { niche: String(q.niche) } : {}), ...(q.inStock ? { inStock: '1' } : {}) })}`),
  setHero: (domain: string, productId: string | null) =>
    request<ShopReport>('PATCH', `/api/shops/${encodeURIComponent(domain)}`, { hero: productId }),
  watch: (days: 7 | 30, niche: Niche | null) =>
    request<WatchReport>('GET', `/api/watch?days=${days}${niche ? `&niche=${niche}` : ''}`),
  readOffers: (domain: string) => request<LookupResult>('POST', `/api/shops/${encodeURIComponent(domain)}/offers`),
  readPolicies: (domain: string) => request<LookupResult>('POST', `/api/shops/${encodeURIComponent(domain)}/policies`),
  readFunnels: (domain: string) => request<LookupResult>('POST', `/api/shops/${encodeURIComponent(domain)}/funnels`),
  policyPeers: (domain: string) =>
    request<{ myStore: string | null; lines: PolicyComparisonLine[] }>('GET', `/api/shops/${encodeURIComponent(domain)}/policy-peers`),
  compare: (domains: string[]) =>
    request<CompareResult>('GET', `/api/compare?domains=${domains.map(encodeURIComponent).join(',')}`),
  trends: (days: 30 | 90, niche: Niche | null, more: { country?: string; minShops?: 2 | 3 | 5; hide?: string[] } = {}) => {
    const params = new URLSearchParams({ days: String(days) });
    if (niche) params.set('niche', String(niche));
    if (more.country) params.set('country', more.country);
    if (more.minShops && more.minShops !== 2) params.set('min', String(more.minShops));
    if (more.hide?.length) params.set('hide', more.hide.join(','));
    return request<TrendTerm[]>('GET', `/api/trends?${params}`);
  },
  trendCountries: () => request<string[]>('GET', '/api/trends/countries'),
  demandList: () => request<DemandSummary[]>('GET', '/api/demand'),
  checkDemand: (query: string, refresh = false) =>
    request<DemandResult>('POST', '/api/demand', { query, refresh }),
  history: (domain: string) => request<HistoryResult>('GET', `/api/shops/${encodeURIComponent(domain)}/history`),
  loadHistory: (domain: string) => request<HistoryResult>('POST', `/api/shops/${encodeURIComponent(domain)}/history`),
  checkAllTracked: () => request<{ checked: number; failed: string[] }>('POST', '/api/watch/check-all'),
  deleteShop: (domain: string) => request<null>('DELETE', `/api/shops/${encodeURIComponent(domain)}`),

  discover: () => request<{ status: DiscoverStatus; lists: DiscoverList[] }>('GET', '/api/discover'),
  updateDiscover: () => request<DiscoverStatus>('POST', '/api/discover/update'),
  createDiscoverList: (input: { name: string; words: string; skip: string }) =>
    request<DiscoverList>('POST', '/api/discover/lists', input),
  updateDiscoverList: (id: number, patch: { name?: string; words?: string; skip?: string }) =>
    request<DiscoverList>('PATCH', `/api/discover/lists/${id}`, patch),
  deleteDiscoverList: (id: number) => request<null>('DELETE', `/api/discover/lists/${id}`),
  discoverRows: (id: number, filter: DiscoverFilter, visit: boolean) => {
    const params = new URLSearchParams({ show: filter.show, offset: String(filter.offset) });
    if (filter.market) params.set('market', filter.market);
    if (filter.maxRank) params.set('maxRank', String(filter.maxRank));
    if (filter.order) params.set('order', filter.order);
    if (visit) params.set('visit', '1');
    return request<{ rows: DiscoverRow[]; total: number }>('GET', `/api/discover/lists/${id}/rows?${params}`);
  },
  setSiteStatus: (domain: string, status: 'saved' | 'hidden' | null) =>
    request<null>('PUT', `/api/discover/sites/${encodeURIComponent(domain)}/status`, { status }),

  upload: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    const res = await send('/api/uploads', { method: 'POST', body: form });
    const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (!res.ok || !data?.url) {
      throw new Error(data?.error ?? (isArDoc() ? 'فشل رفع الصورة.' : 'Upload failed.'));
    }
    return data.url;
  },
};

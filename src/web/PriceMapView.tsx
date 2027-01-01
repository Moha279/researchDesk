import { Heading, Help } from './Help.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { safeHttpUrl } from './url.ts';
import { CopyButton } from './CopyButton.tsx';
import { TeardownButton } from './TeardownButton.tsx';
import { useShowAll } from './ShowAll.tsx';
import { DotChart } from './charts.tsx';
import { formatPrice } from './format.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { useValidNiche } from './niches-context.tsx';
import { useRemembered } from './remembered.ts';
import { pricePrompt } from '../shared/claude-export.ts';
import { toCsv } from '../shared/csv.ts';
import { restorePriceState, type PriceState } from '../shared/remembered-shapes.ts';
import { PRICE_MAP_STARTER_KEYWORDS } from '../shared/query.ts';
import type { PriceMapResult, PriceRow } from '../shared/price-map.ts';
import type { ShopSummary } from '../shared/shop.ts';
import type { UnitTab } from '../shared/sizes.ts';
import { useI18n } from './i18n.tsx';
import {
  formatCountStoresAr,
  PRICE_TAB_LABEL_AR,
  PRICE_UNIT_WORD_AR,
  translatePriceMessageAr,
  translatePriceSummaryAr,
} from '../shared/research-ar.ts';

type SortKey = 'perUnit' | 'price' | 'title' | 'shop' | 'best';

const usd = (v: number) => `$${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}`;

export function PriceMapView() {
  const { lang, bi } = useI18n();
  const [saved, setSaved] = useRemembered<PriceState>('prices', { keyword: '', niche: null, domains: [], inStock: false }, restorePriceState);
  const [keyword, setKeyword] = useState(saved.keyword);
  const [result, setResult] = useState<PriceMapResult | null>(null);
  const [tab, setTab] = useState<UnitTab | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'perUnit', desc: false });
  const [stores, setStores] = useState<ShopSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const setNiche = useCallback((niche: number | null) => setSaved({ ...saved, niche }), [saved, setSaved]);
  useValidNiche<number | null>(saved.niche, setNiche);

  useEffect(() => {
    api.shops().then(setStores, (e: unknown) => {
      setStores([]);
      setError(e instanceof Error ? e.message : String(e));
    });
  }, []);

  const search = useCallback(
    async (state: PriceState) => {
      if (!state.keyword.trim()) return;
      const seq = ++reqSeqRef.current;
      setBusy(bi('Searching…', 'جارٍ البحث…'));
      try {
        const res = await api.prices(state);
        if (seq !== reqSeqRef.current) return;
        setResult(res);
        setTab((t) => (t && res.tabs.some((x) => x.tab === t) ? t : (res.tabs[0]?.tab ?? null)));
        setError(null);
      } catch (e) {
        if (seq !== reqSeqRef.current) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (seq === reqSeqRef.current) setBusy(null);
      }
    },
    [],
  );

  // A remembered search runs again when the page opens.
  useEffect(() => {
    if (saved.keyword) void search(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = (patch: Partial<PriceState> = {}) => {
    const next = { ...saved, keyword, ...patch };
    setSaved(next);
    void search(next);
  };

  async function refreshStores(domains: string[]) {
    const failed: string[] = [];
    try {
      for (const [i, d] of domains.entries()) {
        setBusy(bi(`Refreshing ${i + 1} of ${domains.length}: ${d}…`, `جارٍ تحديث ${i + 1} من ${domains.length}: ${d}…`));
        await api.lookup(d, true).catch((e: unknown) => failed.push(`${d} (${e instanceof Error ? e.message : String(e)})`));
      }
    } finally {
      setBusy(null);
    }
    await search({ ...saved, keyword });
    // Shown after the new search, which would otherwise clear it.
    if (failed.length) {
      setError(bi(
        `${failed.length} of ${domains.length} stores couldn't be refreshed: ${failed.join('; ')}`,
        `تعذّر تحديث ${failed.length} من ${domains.length} متاجر: ${failed.join('؛ ')}`,
      ));
    }
  }

  const current = result?.tabs.find((t) => t.tab === tab) ?? null;
  const currentUnitWord = current ? (lang === 'ar' ? PRICE_UNIT_WORD_AR[current.tab] : current.unitWord) : '';

  const rows = useMemo(() => {
    if (!current) return [];
    const value = (r: PriceRow): string | number => {
      if (sort.key === 'perUnit') return r.perUnitUsd ?? r.perUnit;
      if (sort.key === 'price') return r.price;
      if (sort.key === 'title') return r.title.toLowerCase();
      if (sort.key === 'shop') return r.shopName.toLowerCase();
      return r.bestSeller?.position ?? Number.MAX_SAFE_INTEGER;
    };
    return [...current.rows].sort((a, b) => {
      const [va, vb] = [value(a), value(b)];
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.desc ? -cmp : cmp;
    });
  }, [current, sort]);
  const visibleRows = useShowAll(rows, 10);

  const chartRows = useMemo(() => {
    if (!current) return [];
    const byStore = new Map<string, PriceRow[]>();
    for (const r of current.rows) if (r.perUnitUsd !== null) byStore.set(r.shopName, [...(byStore.get(r.shopName) ?? []), r]);
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    return [...byStore.entries()]
      .map(([label, rs]) => ({
        label,
        median: median(rs.map((r) => r.perUnitUsd!)),
        points: rs.map((r) => ({
          value: r.perUnitUsd!,
          filled: r.bestSeller !== null,
          title: lang === 'ar'
            ? `${r.title}${r.variant ? ` (${r.variant})` : ''} · ${r.sizeText || 'دون حجم'} · ${usd(r.perUnitUsd!)} ${PRICE_UNIT_WORD_AR[current.tab]}`
            : `${r.title}${r.variant ? ` (${r.variant})` : ''} · ${r.sizeText || 'no size'} · ${usd(r.perUnitUsd!)} ${current.unitWord}`,
        })),
      }))
      .sort((a, b) => a.median - b.median);
  }, [current]);

  function downloadCsv() {
    if (!current || !result) return;
    const header = ['Product', 'Variant', 'Store', 'Size found', 'Price', 'Currency', `Price ${current.unitWord}`, `≈ $ ${current.unitWord}`, 'Best seller', 'In stock', 'Link'];
    const body = rows.map((r) => [
      r.title,
      r.variant,
      r.shopName,
      r.sizeText || null,
      r.price,
      r.currency,
      r.perUnit,
      r.perUnitUsd,
      r.bestSeller ? `#${r.bestSeller.position} in ${r.bestSeller.list}` : null,
      r.available ? 'yes' : 'no',
      r.url,
    ]);
    const blob = new Blob([`﻿${toCsv([header, ...body])}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `price-map-${saved.keyword.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'search'}-${current.tab}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : false }));
  const head = (key: SortKey, label: string) => (
    <th>
      <button type="button" className="link-button sort-button" onClick={() => sortBy(key)}>
        {label} {sort.key === key ? (sort.desc ? '▼' : '▲') : ''}
      </button>
    </th>
  );

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="prices-page" className="title">{bi('Price map', 'خريطة الأسعار')}</Heading>
        </div>
      </header>

      <div className="filter-bar">
        <input
          className="search"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && busy === null && run()}
          placeholder={bi('Product keyword, e.g. joint chews, vitamin c', 'كلمة المنتج، مثل: joint chews, vitamin c')}
          aria-label={bi('What product', 'اسم المنتج')}
          maxLength={200}
        />
        <button type="button" className="btn primary" onClick={() => run()} disabled={!keyword.trim() || busy !== null}>
          {bi('Compare prices', 'مقارنة الأسعار')}
        </button>
        <NicheSelect value={saved.niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => run({ niche: typeof v === 'number' ? v : null })} />
        <label className="check">
          <input type="checkbox" checked={saved.inStock} onChange={(e) => run({ inStock: e.target.checked })} />
          {bi('In stock only', 'المتوفر فقط')}
        </label>
      </div>
      {stores !== null && stores.length > 0 && (
        <div className="preset-strip" role="group" aria-label={bi('Try a product keyword', 'جرّب كلمة منتج')}>
          <span className="muted small">
            {lang === 'ar'
              ? `جرّب كلمة (${formatCountStoresAr(stores.length)}):`
              : `Try a keyword (${stores.length} ${stores.length === 1 ? 'store' : 'stores'}):`}
          </span>
          {PRICE_MAP_STARTER_KEYWORDS.map((kw) => {
            const active =
              saved.keyword.trim().toLowerCase() === kw.toLowerCase() &&
              (result !== null || busy !== null);
            return (
              <button
                key={kw}
                type="button"
                disabled={busy !== null}
                aria-pressed={active}
                className={`chip-toggle ${active ? 'on' : ''}`}
                onClick={() => {
                  setKeyword(kw);
                  run({ keyword: kw });
                }}
              >
                {kw}
              </button>
            );
          })}
        </div>
      )}
      <details>
        <summary className="muted small">
          {bi('Stores:', 'المتاجر:')}{' '}
          {saved.domains.length
            ? (lang === 'ar' ? `تم اختيار ${formatCountStoresAr(saved.domains.length)}` : `${saved.domains.length} chosen`)
            : bi('all looked-up stores', 'جميع المتاجر المفحوصة')}
        </summary>
        <div className="store-picker">
          {(stores ?? []).map((s) => (
            <label key={s.domain} className="check">
              <input
                type="checkbox"
                checked={saved.domains.includes(s.domain)}
                onChange={(e) =>
                  run({ domains: e.target.checked ? [...saved.domains, s.domain] : saved.domains.filter((d) => d !== s.domain) })
                }
              />
              <bdi>{s.name}</bdi>
            </label>
          ))}
          {saved.domains.length > 0 && (
            <button className="btn ghost small" onClick={() => run({ domains: [] })}>
              {bi('All stores', 'كل المتاجر')}
            </button>
          )}
        </div>
      </details>

      {busy && <p className="muted">{busy}</p>}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {result?.message && <p className="muted">{lang === 'ar' ? translatePriceMessageAr(result.message) : result.message}</p>}
      {!result && !busy && !error && stores !== null && stores.length === 0 && (
        <section className="panel" aria-label={bi('Price map getting started', 'البدء بخريطة الأسعار')}>
          <p className="muted">
            {bi(
              'No looked-up stores yet. Search 3–5 competitor domains first so Price map can compare price per capsule, chew, or ml across them — or model your own tiers in Offer & MRR Lab.',
              'لا توجد متاجر مفحوصة بعد. ابحث عن 3–5 دومينات لمنافسين أولًا حتى تقارن خريطة الأسعار السعر لكل كبسولة أو قطعة مضغ أو مل عبرها — أو خطّط شرائحك في تخطيط الأسعار وMRR.',
            )}
          </p>
          <div className="toolbar-row">
            <a className="btn primary small" href="#/search">
              {bi('Search a competitor →', 'ابحث عن منافس ←')}
            </a>
            <a className="btn ghost small" href="#/tools/margins">
              {bi('Open Plan prices →', 'افتح تخطيط الأسعار ←')}
            </a>
          </div>
        </section>
      )}
      {result && result.olderStores.length > 0 && (
        <div className="alert">
          {lang === 'ar'
            ? `لدى ${formatCountStoresAr(result.olderStores.length)} بيانات أقدم (الأحجام من أسماء المنتجات فقط).`
            : `${result.olderStores.length} store${result.olderStores.length === 1 ? ' has' : 's have'} older data (sizes from product names only).`}{' '}
          <button className="btn small" onClick={() => refreshStores(result.olderStores)} disabled={busy !== null}>
            {bi('Refresh these stores', 'تحديث هذه المتاجر')}
          </button>
        </div>
      )}
      {result && !result.ratesAvailable && <p className="muted small">{bi('No exchange rates right now: only USD stores show ≈ $.', 'لا توجد أسعار صرف حاليًا: تظهر قيمة ≈ $ لمتاجر USD فقط.')}</p>}

      {result && result.tabs.length > 0 && current && (
        <>
          <div className="toolbar-row filters">
            <div className="segmented" role="tablist" aria-label={bi('Unit', 'الوحدة')}>
              {result.tabs.map((t) => (
                <button key={t.tab} role="tab" aria-selected={t.tab === tab} className={t.tab === tab ? 'active' : ''} onClick={() => setTab(t.tab)}>
                  {lang === 'ar' ? PRICE_TAB_LABEL_AR[t.tab] : t.label} ({t.total})
                </button>
              ))}
            </div>
            <Help id="price-units" />
            <button className="btn" onClick={downloadCsv}>
              {bi('Download CSV', 'تنزيل CSV')}
            </button>
            <CopyButton
              label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
              doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
              title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude وتطلب تحليلًا متخصصًا.' : undefined}
              text={() => pricePrompt({ keyword: saved.keyword, tab: current })}
            />
          </div>
          {current.tab === 'product' && <p className="muted small">{bi('Price per product — no size in the name.', 'السعر لكل منتج — لا يوجد حجم في الاسم.')}</p>}
          {current.summary && <p className="price-summary">{lang === 'ar' ? translatePriceSummaryAr(current.summary, currentUnitWord) : current.summary}</p>}
          {current.total > current.rows.length && (
            <p className="muted small">
              {lang === 'ar'
                ? `عرض الأرخص (${current.rows.length / 2}) والأغلى (${current.rows.length / 2}) من أصل ${current.total.toLocaleString('en')} منتج (الملخص أعلاه يستخدمها كلها). أضف كلمات لتضييق البحث.`
                : `Showing the ${current.rows.length / 2} cheapest and ${current.rows.length / 2} priciest of ${current.total.toLocaleString('en')} products (the sentence above uses all of them). Add words to narrow the search.`}
            </p>
          )}
          <DotChart rows={chartRows} format={usd} ariaLabel={lang === 'ar' ? `الأسعار ${currentUnitWord} حسب المتجر` : `Prices ${current.unitWord} by store`} />
          <p className="muted small">
            {lang === 'ar'
              ? `كل نقطة تمثل منتجًا واحدًا (≈ $ ${currentUnitWord}). النقاط المعبّأة ضمن قائمة الأكثر مبيعًا في المتجر.`
              : `Each dot is one product (≈ $ ${current.unitWord}). Filled dots are on the store's own best-seller list.`}
          </p>

          <div className="table-scroll">
            <table className="compare">
              <thead>
                <tr>
                  {head('title', bi('Product', 'المنتج'))}
                  {head('shop', bi('Store', 'المتجر'))}
                  <th>
                    {bi('Size found', 'الحجم المكتشف')} <Help id="size-found" />
                  </th>
                  {head('price', bi('Price', 'السعر'))}
                  {head('perUnit', lang === 'ar' ? `السعر ${currentUnitWord}` : `Price ${current.unitWord}`)}
                  {head('best', bi('Best seller', 'الأكثر مبيعًا'))}
                  <th>
                    {bi('In stock', 'متوفر')} <Help id="in-stock" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.shown.map((r, i) => {
                  const rowHref = safeHttpUrl(r.url);
                  return (
                  <tr key={`${r.domain}-${r.productId}-${r.variant}-${i}`}>
                    <td>
                      {rowHref ? (
                        <a href={rowHref} target="_blank" rel="noreferrer noopener">
                          <bdi>{r.title.length > 60 ? `${r.title.slice(0, 59)}…` : r.title}</bdi>
                        </a>
                      ) : (
                        <bdi>{r.title.length > 60 ? `${r.title.slice(0, 59)}…` : r.title}</bdi>
                      )}
                      {r.variant && <div className="muted small">{r.variant}</div>}
                      {r.olderData && <div className="muted small">{bi('older data — refresh for all sizes', 'بيانات أقدم — حدّث لجلب كل الأحجام')}</div>}
                      <TeardownButton url={r.url} className="link-button small" />
                    </td>
                    <td><bdi>{r.shopName}</bdi></td>
                    <td title={r.sizeText ? bi(`Read from: "${r.sizeText}"`, `قُرئ من: «${r.sizeText}»`) : bi('No size in the name', 'لا يوجد حجم في الاسم')}>{r.sizeText || '—'}</td>
                    <td><bdi dir="ltr">{formatPrice(r.price, r.currency)}</bdi></td>
                    <td>
                      <bdi dir="ltr">{formatPrice(r.perUnit, r.currency)}</bdi>
                      {r.currency !== 'USD' && r.perUnitUsd !== null && <div className="muted small"><bdi dir="ltr">≈ {usd(r.perUnitUsd)}</bdi></div>}
                    </td>
                    <td>{r.bestSeller ? <span className="best-badge" title={r.bestSeller.list}><bdi dir="ltr">#{r.bestSeller.position}</bdi></span> : '—'}</td>
                    <td>{r.available ? bi('yes', 'نعم') : bi('no', 'لا')}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleRows.button}
        </>
      )}
      <p className="muted small">
        {bi(
          'Sizes are read from product and variant names, so check the store page before you rely on one. Best-seller places come from each store\'s own "best sellers" collection; stores without one have none.',
          'تُقرأ الأحجام من أسماء المنتجات والخيارات، لذا تحقّق من صفحة المتجر قبل الاعتماد عليها. وتأتي مراكز الأكثر مبيعًا من مجموعة «الأكثر مبيعًا» في كل متجر؛ والمتاجر التي لا تملكها لا تظهر لها مراكز.',
        )}
      </p>
    </main>
  );
}

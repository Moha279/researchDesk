import { Heading, Help } from './Help.tsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { AgeBadge } from './AgeBadge.tsx';
import { formatPrice } from './format.ts';
import { gaugeArc } from '../shared/insights.ts';
import { signedReviews } from '../shared/reviews.ts';
import { useRemembered } from './remembered.ts';
import { restoreLibraryState } from '../shared/remembered-shapes.ts';
import { filterLibrary, libraryCsv, LIBRARY_PRICE_LABEL, type LibraryFilter, type LibraryRow, type LibrarySort, type LibrarySortKey } from '../shared/library.ts';
import { NicheBadge, NicheSelect } from './NicheSelect.tsx';
import { useValidNiche } from './niches-context.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import {
  formatCountSignalsAr,
  LIBRARY_COLUMN_AR,
  LIBRARY_PRICE_LABEL_AR,
  translateFilterReasonAr,
} from '../shared/research-ar.ts';
import { localizeAgeLabel } from '../shared/shop-ar.ts';

const COLUMNS: [LibrarySortKey | null, string][] = [
  ['name', 'Shop'],
  ['niche', 'Niche'],
  ['country', 'Country'],
  ['productCount', 'Products'],
  ['new30d', 'New 30d'],
  ['medianUsd', 'Typical price'],
  ['rank', 'Traffic rank'],
  ['momentum', 'Momentum'],
  ['reviewGrowth30d', 'Reviews 30d'],
  [null, 'Offers'],
  [null, 'Age'],
  ['checkedAt', 'Checked'],
];
const MAIN_COLUMNS = ['Shop', 'Products', 'Typical price', 'Traffic rank', 'Momentum', 'Age', 'Checked'];
const NUMBER_COLUMNS = ['Products', 'New 30d', 'Typical price', 'Traffic rank', 'Momentum', 'Reviews 30d'];
const EXTRA_COLUMNS = COLUMNS.map(([, label]) => label).filter((label) => !MAIN_COLUMNS.includes(label));

/** The rows as shown (filters and sort applied), as a spreadsheet file. */
function downloadCsv(rows: LibraryRow[]) {
  const blob = new Blob([`\uFEFF${libraryCsv(rows)}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'my-shops.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function LibraryView() {
  const { lang, bi } = useI18n();
  const [rows, setRows] = useState<LibraryRow[] | null>(null);
  const [ratesAvailable, setRatesAvailable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useRemembered<{ filter: LibraryFilter; sort: LibrarySort }>('shops', {
    filter: {},
    sort: { key: 'checkedAt', desc: true },
  }, restoreLibraryState);
  const [extraColumns, setExtraColumns] = useRemembered<string[]>('shops-columns', [], (saved, initial) =>
    Array.isArray(saved) ? saved.filter((name): name is string => EXTRA_COLUMNS.includes(name)) : initial,
  );
  const { filter, sort } = state;
  const setNicheFilter = useCallback(
    (niche: number | 'none' | null) => setState({ ...state, filter: { ...state.filter, niche: niche ?? undefined } }),
    [state, setState],
  );
  useValidNiche<number | 'none' | null>(filter.niche ?? null, setNicheFilter);
  const set = (patch: Partial<LibraryFilter>) => setState({ ...state, filter: { ...filter, ...patch } });

  useEffect(() => {
    api
      .library()
      .then((res) => {
        setRows(res.rows);
        setRatesAvailable(res.ratesAvailable);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const result = useMemo(() => (rows ? filterLibrary(rows, filter, sort, new Date()) : null), [rows, filter, sort]);
  const visibleRows = useShowAll(result?.rows ?? [], 10);
  const countries = useMemo(() => [...new Set((rows ?? []).map((r) => r.country).filter((c): c is string => !!c))].sort(), [rows]);
  const apps = useMemo(() => [...new Set((rows ?? []).flatMap((r) => r.apps))].sort((a, b) => a.localeCompare(b)), [rows]);
  const active = Object.values(filter).some((v) => v !== undefined && v !== '' && v !== false);
  const activeFilterCount = Object.values(filter).filter((v) => v !== undefined && v !== '' && v !== false).length;

  const sortBy = (key: LibrarySortKey) =>
    setState({ ...state, sort: { key, desc: sort.key === key ? !sort.desc : key !== 'name' && key !== 'niche' && key !== 'country' && key !== 'rank' } });

  // Selects store '' for "any"; undefined keeps the saved filter small.
  const pick = <K extends keyof LibraryFilter>(key: K, raw: string, parse: (v: string) => LibraryFilter[K] = (v) => v as LibraryFilter[K]) =>
    set({ [key]: raw === '' ? undefined : parse(raw) } as Partial<LibraryFilter>);

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="shops-page" className="title">{bi('My shops', 'متاجري')}</Heading>
          {result && result.rows.length > 0 && (
            <button className="btn" onClick={() => downloadCsv(result.rows)}>
              {bi('Download CSV', 'تنزيل CSV')}
            </button>
          )}
        </div>
      </header>

      {rows && rows.length > 0 && (
        <>
          <div className="quick-presets">
            <button
              type="button"
              className={`chip-toggle ${!active ? 'on' : ''}`}
              aria-pressed={!active}
              onClick={() => setState({ ...state, filter: {} })}
            >
              {bi('All shops', 'كل المتاجر')}
            </button>
            <button
              type="button"
              className={`chip-toggle ${filter.tracked ? 'on' : ''}`}
              aria-pressed={!!filter.tracked}
              onClick={() => set({ tracked: filter.tracked ? undefined : true })}
            >
              {bi('Tracked only', 'المتتبَّعة فقط')}
            </button>
            <button
              type="button"
              className={`chip-toggle ${filter.rank === 'top100k' ? 'on' : ''}`}
              aria-pressed={filter.rank === 'top100k'}
              onClick={() => set({ rank: filter.rank === 'top100k' ? undefined : 'top100k' })}
            >
              {bi('Top 100k rank', 'أفضل 100 ألف')}
            </button>
            <button
              type="button"
              className={`chip-toggle ${filter.bundles ? 'on' : ''}`}
              aria-pressed={!!filter.bundles}
              onClick={() => set({ bundles: filter.bundles ? undefined : true })}
            >
              {bi('With bundles', 'مع باقات')}
            </button>
            <button
              type="button"
              className={`chip-toggle ${filter.subscriptions ? 'on' : ''}`}
              aria-pressed={!!filter.subscriptions}
              onClick={() => set({ subscriptions: filter.subscriptions ? undefined : true })}
            >
              {bi('With subscriptions', 'مع اشتراكات')}
            </button>
            <button
              type="button"
              className={`chip-toggle ${filter.newStore ? 'on' : ''}`}
              aria-pressed={!!filter.newStore}
              onClick={() => set({ newStore: filter.newStore ? undefined : true })}
            >
              {bi('New stores (under 1 year)', 'متاجر جديدة (أقل من سنة)')}
            </button>
          </div>

          <div className="shop-filter-row filter-controls-row">
            <input className="search" placeholder={bi('Name or website', 'الاسم أو الموقع')} value={filter.q ?? ''} onChange={(e) => pick('q', e.target.value)} aria-label={bi('Name or website', 'الاسم أو الموقع')} />
            <MoreMenu label={bi('More columns', 'أعمدة إضافية')}>
              <div className="more-title">{bi('Show these columns', 'إظهار هذه الأعمدة')}</div>
              {EXTRA_COLUMNS.map((name) => <label key={name} className="check"><input type="checkbox" checked={extraColumns.includes(name)} onChange={(e) => setExtraColumns(e.target.checked ? [...extraColumns, name] : extraColumns.filter((x) => x !== name))} />{lang === 'ar' ? (LIBRARY_COLUMN_AR[name] ?? name) : name}</label>)}
            </MoreMenu>
            <MoreMenu label={bi(`Filters${activeFilterCount ? ` (${activeFilterCount})` : ''}`, `تصفية${activeFilterCount ? ` (${activeFilterCount})` : ''}`)}>
              <div className="more-title">{bi('Store', 'المتجر')}</div>
              <NicheSelect value={filter.niche ?? null} anyLabel={bi('Any niche', 'أي نيتش')} label={bi('Niche', 'النيتش')} allowNone onChange={(v) => set({ niche: v ?? undefined })} />
              <select value={filter.country ?? ''} onChange={(e) => pick('country', e.target.value)} aria-label={bi('Country', 'البلد')}>
                <option value="">{bi('Any country', 'أي بلد')}</option>
                {countries.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="unknown">{bi('Country unknown', 'البلد غير معروف')}</option>
              </select>
              <div className="more-title">{bi('Metrics', 'المقاييس')}</div>
              <select value={filter.products ?? ''} onChange={(e) => pick('products', e.target.value)} aria-label={bi('Products', 'المنتجات')}>
                <option value="">{bi('Any number of products', 'أي عدد من المنتجات')}</option>
                <option value="lt50">{bi('Under 50 products', 'أقل من 50 منتجًا')}</option>
                <option value="50to200">{bi('50–200 products', '50–200 منتج')}</option>
                <option value="gt200">{bi('Over 200 products', 'أكثر من 200 منتج')}</option>
              </select>
              <select value={filter.price ?? ''} onChange={(e) => pick('price', e.target.value)} aria-label={bi(`Typical price (${LIBRARY_PRICE_LABEL})`, `السعر المعتاد (${LIBRARY_PRICE_LABEL_AR})`)}>
                <option value="">{bi(`Any typical price (${ratesAvailable ? LIBRARY_PRICE_LABEL : 'USD stores only — no exchange rates'})`, `أي سعر معتاد (${ratesAvailable ? LIBRARY_PRICE_LABEL_AR : 'متاجر USD فقط — لا توجد أسعار صرف'})`)}</option>
                <option value="lt20">{bi('Under $20', 'أقل من $20')}</option>
                <option value="20to50">$20–50</option>
                <option value="gt50">{bi('Over $50', 'أكثر من $50')}</option>
              </select>
              <select value={filter.launched ?? ''} onChange={(e) => pick('launched', e.target.value, (v) => Number(v) as 30 | 90)} aria-label={bi('Launched', 'تاريخ الإطلاق')}>
                <option value="">{bi('Any launches', 'أي إطلاقات')}</option>
                <option value="30">{bi('Launched in the last 30 days', 'إطلاقات آخر 30 يومًا')}</option>
                <option value="90">{bi('Launched in the last 90 days', 'إطلاقات آخر 90 يومًا')}</option>
              </select>
              <select value={filter.rank ?? ''} onChange={(e) => pick('rank', e.target.value)} aria-label={bi('Traffic rank', 'ترتيب الزيارات')}>
                <option value="">{bi('Any traffic rank', 'أي ترتيب زيارات')}</option>
                <option value="top100k">{bi('Top 100k', 'أفضل 100 ألف')}</option>
                <option value="top500k">{bi('Top 500k', 'أفضل 500 ألف')}</option>
                <option value="ranked">{bi('In the top 1M', 'ضمن أفضل مليون')}</option>
                <option value="unranked">{bi('Not ranked', 'غير مصنّف')}</option>
              </select>
              <Help id="traffic-rank" />
              <div className="more-title">{bi('Stack', 'الأدوات والتطبيقات')}</div>
              <select value={filter.app ?? ''} onChange={(e) => pick('app', e.target.value)} aria-label={bi('Uses app', 'يستخدم تطبيق')}>
                <option value="">{bi('Any apps', 'أي تطبيقات')}</option>
                {apps.map((a) => <option key={a} value={a}>{bi(`Uses ${a}`, `يستخدم ${a}`)}</option>)}
              </select>
              <Help id="tech" />
              {active && <button className="btn ghost small" onClick={() => setState({ ...state, filter: {} })}>{bi('Clear', 'مسح')}</button>}
            </MoreMenu>
          </div>
        </>
      )}

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      {rows === null && !error && <p className="muted">{bi('Loading…', 'جارٍ التحميل…')}</p>}

      {result && rows && rows.length > 0 && (
        <p className="muted small">
          {lang === 'ar'
            ? `عرض ${result.rows.length} من ${rows.length} متجر${result.leftOut.map((l) => ` · (استُبعد ${l.count}: ${translateFilterReasonAr(l.reason)})`).join('')}`
            : `Showing ${result.rows.length} of ${rows.length} shops${result.leftOut.map((l) => ` · (${l.count} left out: ${l.reason})`).join('')}`}
        </p>
      )}

      {rows && rows.length === 0 ? (
        <div className="empty">
          <p className="empty-title">{bi('No shops yet', 'لا توجد متاجر بعد')}</p>
          <p>{bi('Search a store, or open one from Discover. Every store you look up appears here.', 'ابحث عن متجر أو افتح واحدًا من الاستكشاف. كل متجر تفحصه يظهر هنا.')}</p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={() => navigate({ view: 'search' })}>
              {bi('Search a competitor', 'ابحث عن منافس')}
            </button>
            <button type="button" className="btn" onClick={() => navigate({ view: 'discover' })}>
              {bi('Discover stores', 'استكشف المتاجر')}
            </button>
          </div>
        </div>
      ) : result && result.rows.length === 0 ? (
        <div className="empty">
          <p className="empty-title">{bi('No shops match these filters', 'لا توجد متاجر تطابق هذه المرشّحات')}</p>
          <p>{bi('Try clearing one of the filters or search for a different store.', 'جرّب إزالة أحد المرشّحات أو البحث عن متجر آخر.')}</p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={() => setState({ ...state, filter: {} })}>
              {bi('Clear filters', 'مسح التصفية')}
            </button>
          </div>
        </div>
      ) : (
        result && (
          <section className="panel">
            <div className="table-scroll">
              <table className="compare library-table">
                <thead>
                  <tr>
                    {COLUMNS.filter(([, label]) => MAIN_COLUMNS.includes(label) || extraColumns.includes(label)).map(([key, label]) => {
                      const shownLabel = lang === 'ar' ? (LIBRARY_COLUMN_AR[label] ?? label) : label;
                      return (
                      <th
                        key={label}
                        className={[NUMBER_COLUMNS.includes(label) ? 'num' : '', label === 'Age' ? 'library-age' : ''].filter(Boolean).join(' ') || undefined}
                        aria-sort={key ? (sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none') : undefined}
                      >
                        {key ? (
                          <button className="link-button sort-button" onClick={() => sortBy(key)}>
                            {shownLabel} {sort.key === key ? (sort.desc ? '▼' : '▲') : ''}
                          </button>
                        ) : (
                          shownLabel
                        )}
                      </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.shown.map((r) => {
                    const arAge = lang === 'ar' ? localizeAgeLabel(r.age, new Date(), 'ar') : null;
                    return (
                    <tr key={r.domain}>
                      <td>
                        <button className="link-button" onClick={() => navigate({ view: 'shop', domain: r.domain })}>
                          <strong>{r.name}</strong>
                        </button>
                        <div className="muted small">
                          <bdi dir="ltr">{r.domain}</bdi>
                          {r.tracked && bi(' · tracked', ' · متتبَّع')}
                        </div>
                      </td>
                      {extraColumns.includes('Niche') && <td>{r.niche ? <NicheBadge id={r.niche} /> : '—'}</td>}
                      {extraColumns.includes('Country') && <td>{r.country ?? '—'}</td>}
                      <td className="num">{r.productsAvailable ? r.productCount.toLocaleString('en') : '—'}</td>
                      {extraColumns.includes('New 30d') && <td className="num">{r.productsAvailable ? r.new30d : '—'}</td>}
                      <td className="num">
                        {r.medianPrice === null ? (
                          '—'
                        ) : (
                          <>
                            <bdi dir="ltr">{formatPrice(r.medianPrice, r.currency)}</bdi>
                            {r.currency !== 'USD' && r.medianUsd !== null && <div className="muted small"><bdi dir="ltr">≈ {formatPrice(r.medianUsd, 'USD')}</bdi></div>}
                          </>
                        )}
                      </td>
                      <td className="num" title={bi('lower number = more visitors', 'الرقم الأقل = زوار أكثر')}>{r.rank === null ? '—' : <bdi dir="ltr">#{r.rank.toLocaleString('en')}</bdi>}</td>
                      <td className="num" title={lang === 'ar' ? `بطاقة أداء العلامة، مبنية على ${formatCountSignalsAr(r.momentumBasedOn, 5)}${r.hero ? ` · المنتج الرئيسي: ${r.hero}` : ''}` : `Brand scorecard, based on ${r.momentumBasedOn} of 5 signals${r.hero ? ` · main product: ${r.hero}` : ''}`}>
                        {r.momentum === null ? (
                          '—'
                        ) : (
                          <span className={`score-tier-pill score-tier-${gaugeArc(r.momentum).tier}`}>{r.momentum}</span>
                        )}
                      </td>
                      {extraColumns.includes('Reviews 30d') && <td className="num">{r.reviewGrowth30d === null ? '—' : <bdi dir="ltr">{signedReviews(r.reviewGrowth30d)}</bdi>}</td>}
                      {extraColumns.includes('Offers') && <td>
                        {!r.offersRead ? (
                          <span className="muted small">{bi('not read', 'لم تُقرأ')}</span>
                        ) : (
                          <>
                            {r.bundles && <span className="offer-badge">{bi('Bundles', 'باقات')}</span>}
                            {r.subscriptions && <span className="offer-badge">{bi('Subscriptions', 'اشتراكات')}</span>}
                            {!r.bundles && !r.subscriptions && <span className="muted small">{bi('None', 'لا يوجد')}</span>}
                          </>
                        )}
                      </td>}
                      <td className="library-age">{r.age ? (arAge ? <span className={`age-badge ${arAge.tone}`} title={`المصدر: ${arAge.source}`}>{arAge.text}</span> : <AgeBadge age={r.age} />) : '—'}</td>
                      <td className="muted small">{r.checkedAt.slice(0, 10)}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              {visibleRows.button}
            </div>
          </section>
        )
      )}
      {rows && rows.length > 0 && (
        <p className="muted small">
          {bi(
            'Typical price is the median product price in the store\'s currency; "≈ $" is converted with European Central Bank rates. Traffic rank: lower number = more visitors.',
            'السعر المعتاد هو الوسيط السعري لمنتجات المتجر بعملته؛ وقيمة «≈ $» محوّلة حسب أسعار صرف البنك المركزي الأوروبي (ECB). ترتيب الزيارات: الرقم الأقل = زوار أكثر.',
          )}
        </p>
      )}
    </main>
  );
}

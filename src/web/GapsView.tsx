import { Heading, Help } from './Help.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { hrefFor, navigate } from './route.ts';
import { safeHttpUrl } from './url.ts';
import { CopyButton } from './CopyButton.tsx';
import { NicheSelect } from './NicheSelect.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useRemembered } from './remembered.ts';
import { formatPrice } from './format.ts';
import { useChartWidth } from './charts.tsx';
import { buildPositioningMap } from '../shared/dossier.ts';
import { positioning2x2Prompt } from '../shared/claude-export.ts';
import { gapsCsv, gapsPrompt, openFormsForDisplay, priceBand, sortHeroes, thinNote, type GapsResult, type HeroRow, type HeroSortKey } from '../shared/gaps.ts';
import { restoreGapsState, type GapsState } from '../shared/remembered-shapes.ts';
import { ALL_NICHES_TEXT, nicheName } from '../shared/niche-registry.ts';
import { gaugeArc } from '../shared/insights.ts';
import { useNiches } from './niches-context.tsx';
import { useI18n } from './i18n.tsx';
import {
  formatCountProductsAr,
  formatCountStoresAr,
  formLabelAr,
  localizedNicheLabel,
  PRICE_UNIT_WORD_AR,
  thinNoteAr,
  translatePositioningOpportunityAr,
  translatePositioningUnreadNoteAr,
  translatePriceBandAr,
  translateStandoutOfferAr,
  translateYouLineAr,
} from '../shared/research-ar.ts';
import { formatDaysAr, formatReviewsCountAr, ltr } from '../shared/shop-ar.ts';
import type { UnitTab } from '../shared/sizes.ts';

type SortKey = HeroSortKey;

/** Gap finder: each store's hero product in a niche, and where there is room (gap finder spec). */
export function GapsView() {
  const { lang, bi } = useI18n();
  const [saved, setSaved] = useRemembered<GapsState>('gaps', { niche: null, inStock: false, nicheChosen: false }, restoreGapsState);
  const [result, setResult] = useState<GapsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'reviews', desc: true });
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const { list: nicheList } = useNiches();
  const tableRows = useRef(new Map<string, HTMLTableRowElement>());

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    setHighlight(new Set());
    api.gaps(saved).then(
      (r) => {
        if (cancelled) return;
        // First visit: start at My store's niche (spec), until the user picks one.
        if (!saved.nicheChosen && saved.niche === null && r.mineNiche !== null) setSaved({ ...saved, niche: r.mineNiche, nicheChosen: true });
        else setResult(r);
      },
      (e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [saved]);

  const rows = useMemo(() => (result ? sortHeroes(result.heroes, sort.key, sort.desc) : []), [result, sort]);
  const posMap = useMemo(() => (result ? buildPositioningMap(result) : null), [result]);

  const nicheLabel = saved.niche === null ? ALL_NICHES_TEXT : (nicheName(saved.niche) ?? 'this niche');
  const shownNicheLabel = localizedNicheLabel(saved.niche, lang);
  const missingDetails = result ? gapsMissingDetails(result, lang) : [];
  const pick = (domains: string[]) => {
    setHighlight(new Set(domains));
    requestAnimationFrame(() => {
      const row = domains.map((domain) => tableRows.current.get(domain)).find(Boolean);
      if (!row) return;
      const rect = row.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) row.scrollIntoView({ block: 'nearest' });
    });
  };
  const of = (test: (h: HeroRow) => boolean) => (result?.heroes ?? []).filter(test).map((h) => h.domain);

  const downloadCsv = () => {
    if (!result) return;
    const blob = new Blob([`﻿${gapsCsv(result)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hero-map-${nicheLabel.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const head = (key: SortKey, label: string) => (
    <th className={key === 'shop' || key === 'form' ? undefined : 'num'}>
      <button className="link-button sort-button" onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'shop' && key !== 'form' }))}>
        {label} {sort.key === key ? (sort.desc ? '▼' : '▲') : ''}
      </button>
    </th>
  );
  const unreadLinks = posMap && posMap.unreadStores.length > 0
    ? (posMap.unreadStores.length >= 3 ? posMap.unreadStores.slice(0, 1) : posMap.unreadStores)
    : [];

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row spread">
          <Heading level={1} help="gaps-page" className="title">{bi('Gaps', 'فجوات السوق')}</Heading>
          <MoreMenu>
            <button type="button" className="btn" onClick={downloadCsv} disabled={!result?.heroes.length}>
              {bi('Download CSV', 'تنزيل CSV')}
            </button>
            <div className="more-title">
              {bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
            </div>
            <CopyButton
              label={bi('Where is there room?', 'أين توجد فرصة؟')}
              doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
              disabled={!result?.heroes.length}
              text={() => (result ? gapsPrompt(result, nicheLabel) : '')}
            />
            <CopyButton
              label={bi('Price and trust map', 'خريطة السعر والثقة')}
              doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
              disabled={!result?.heroes.length}
              text={() => (result ? positioning2x2Prompt(nicheLabel, result) : '')}
            />
          </MoreMenu>
        </div>
      </header>

      <div className="quick-presets filter-controls-row">
        {nicheList.length > 1 ? (
          <div className="niche-control">
            <NicheSelect className="compact-select" value={saved.niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => setSaved({ ...saved, niche: typeof v === 'number' ? v : null, nicheChosen: true })} />
            <Help id="niche" />
          </div>
        ) : (
          <button className={`chip-toggle ${saved.niche === null ? 'on' : ''}`} aria-pressed={saved.niche === null} onClick={() => setSaved({ ...saved, niche: null, nicheChosen: true })}>{bi('All niches', 'كل النيتشات')}</button>
        )}
        <button className={`chip-toggle ${saved.inStock ? 'on' : ''}`} aria-pressed={saved.inStock} onClick={() => setSaved({ ...saved, inStock: !saved.inStock })}>{bi('In stock only', 'المتوفر فقط')}</button>
        {nicheList.length <= 1 && <MoreMenu label={bi('Filters', 'تصفية')}>
          <NicheSelect value={saved.niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => setSaved({ ...saved, niche: typeof v === 'number' ? v : null, nicheChosen: true })} />
          <Help id="niche" />
        </MoreMenu>}
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!result && !error && <p className="muted">{bi('Loading…', 'جارٍ التحميل…')}</p>}

      {result && (
        <>
          {result.heroes.length === 0 && result.noProducts > 0 && (
            <p className="muted small">
              {lang === 'ar'
                ? `استُبعد ${formatCountStoresAr(result.noProducts)} دون قائمة منتجات.`
                : `${result.noProducts} store(s) without a product list are left out.`}
            </p>
          )}
          {result.heroes.length === 0 && result.ratesMissing && (
            <p className="muted small">{bi('Exchange rates are not available right now: non-dollar prices are left out of the price bands.', 'أسعار الصرف غير متاحة حاليًا: استُبعدت الأسعار بغير الدولار من الشرائح السعرية.')}</p>
          )}

          {result.heroes.length === 0 ? (
            <>
              {result.mine && (
                <section className="panel you-lines">
                  <h2 className="you-title">
                    ★ {lang === 'ar' ? <bdi>{result.mine.shopName}</bdi> : result.mine.shopName}:{' '}
                    {lang === 'ar' ? <bdi>{result.mine.title}</bdi> : result.mine.title}
                    {result.mineElsewhere && <span className="muted small"> {bi('(your store is in another niche)', '(متجرك في نيتش آخر)')}</span>}
                  </h2>
                  <ul>
                    {result.you.map((y) => (
                      <li key={y}>{lang === 'ar' ? translateYouLineAr(y) : y}</li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="empty">
                <p className="empty-title">
                  {saved.niche !== null
                    ? bi(`No main products in ${nicheLabel} yet`, `لا توجد منتجات رئيسية في ${shownNicheLabel} بعد`)
                    : bi('No main products yet', 'لا توجد منتجات رئيسية بعد')}
                </p>
                <p>{bi('Look up 3–5 competitor stores first — BrandPilot maps each store’s main product, form, price band, and Trust vs Price position.', 'ابحث عن 3–5 متاجر منافسة أولًا — يرسم BrandPilot خريطة المنتج الرئيسي والشكل والشريحة السعرية وموقع الثقة مقابل السعر لكل متجر.')}</p>
                <div className="empty-actions">
                  {(saved.niche !== null || saved.inStock) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setSaved({ ...saved, niche: null, inStock: false, nicheChosen: true })}
                    >
                      {saved.niche !== null ? bi('Show all niches', 'عرض كل النيتشات') : bi('Include sold-out products', 'تضمين المنتجات النافدة')}
                    </button>
                  )}
                  <button type="button" className="btn primary" onClick={() => navigate({ view: 'search' })}>
                    {bi('Search a competitor', 'ابحث عن منافس')}
                  </button>
                  <button type="button" className="btn" onClick={() => navigate({ view: 'discover' })}>
                    {bi('Discover stores', 'استكشف المتاجر')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="gap-summary">
                <p className="gap-reading">
                  {posMap
                    ? (lang === 'ar' ? translatePositioningOpportunityAr(posMap) : posMap.openOpportunity)
                    : bi(
                        `Here are the main products from ${result.heroes.length} stores in ${nicheLabel}.`,
                        `هذه هي المنتجات الرئيسية من ${formatCountStoresAr(result.heroes.length)} في ${shownNicheLabel}.`,
                      )}
                </p>
                <p className="muted small gap-caution">
                  {posMap?.unreadNote && (
                    <>
                      {lang === 'ar' ? translatePositioningUnreadNoteAr(posMap) : posMap.unreadNote}
                      {unreadLinks.map((store, i) => (
                        <span key={store.domain}>
                          {i === 0 ? ' ' : ' · '}
                          <a className="link-button" href={hrefFor({ view: 'shop', domain: store.domain })}>
                            {lang === 'ar' ? <>افتح <bdi>{store.shopName}</bdi></> : <>Open <bdi>{store.shopName}</bdi></>}
                          </a>
                        </span>
                      ))}
                      {' · '}
                    </>
                  )}
                  {result.thin && (
                    <>
                      {lang === 'ar' ? thinNoteAr(result.heroes.length) : thinNote(result.heroes.length)}{' '}
                      <a className="link-button" href={hrefFor({ view: 'discover' })}>
                        {bi('Add stores', 'إضافة متاجر')}
                      </a>
                      {' · '}
                    </>
                  )}
                  {bi(
                    'Few competitors do not prove demand. Check search volume and ads.',
                    'قلة المنافسين لا تثبت وجود طلب. تحقّق من حجم البحث والإعلانات.',
                  )}
                </p>
              </div>
              {posMap && posMap.points.length > 0 && <Positioning2x2Panel map={posMap} highlight={highlight} pick={pick} />}
              <section className="panel">
                <div className="panel-head">
                  <Heading level={2} help="hero-map">{bi(`Main products (${result.heroes.length})`, `المنتجات الرئيسية (${result.heroes.length})`)}</Heading>
                  {highlight.size > 0 && (
                    <button type="button" className="chip-toggle on" onClick={() => setHighlight(new Set())}>
                      {lang === 'ar'
                        ? `تمييز ${formatCountStoresAr(highlight.size)} · مسح ×`
                        : `Highlighting ${highlight.size} store${highlight.size === 1 ? '' : 's'} · Clear ×`}
                    </button>
                  )}
                </div>
                <div className="table-scroll">
                  <table className="compare">
                    <thead>
                      <tr>
                        {head('shop', bi('Store', 'المتجر'))}
                        <th>{bi('Main product', 'المنتج الرئيسي')}</th>
                        {head('form', bi('Form', 'الشكل'))}
                        {head('price', bi('Price', 'السعر'))}
                        {head('perUnit', bi('Per unit', 'لكل وحدة'))}
                        <th>{bi('Offers', 'العروض')}</th>
                        {head('reviews', bi('Verified reviews', 'المراجعات الموثّقة'))}
                        {head('momentum', bi('Momentum', 'الزخم'))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...(result.mine ? [result.mine] : []), ...rows].map((h) => (
                        <tr key={h.domain} ref={(el) => { if (el) tableRows.current.set(h.domain, el); else tableRows.current.delete(h.domain); }} className={`${h.mine ? 'mine-row' : ''} ${highlight.has(h.domain) ? 'highlight' : ''}`}>
                          <td>
                            <a className="link-button" href={hrefFor({ view: 'shop', domain: h.domain })}>
                              {h.mine && '★ '}
                              {lang === 'ar' ? <bdi>{h.shopName}</bdi> : h.shopName}
                            </a>
                          </td>
                          <td>
                            {safeHttpUrl(h.url) ? (
                              <a href={safeHttpUrl(h.url)!} target="_blank" rel="noreferrer noopener">
                                {lang === 'ar' ? <bdi>{h.title}</bdi> : h.title}
                              </a>
                            ) : (
                              lang === 'ar' ? <bdi>{h.title}</bdi> : h.title
                            )}
                            {!h.available && <div className="muted small">{bi('sold out', 'نافد')}</div>}
                          </td>
                          <td>
                            {h.formListed ? (lang === 'ar' ? formLabelAr(h.form) : h.form) : <span className="muted small" title={bi(`Product type: ${h.form}`, `نوع المنتج: ${h.form}`)}>{bi('unclear', 'غير واضح')}</span>}
                          </td>
                          <td className="num">
                            {h.price !== null ? <bdi dir="ltr">{formatPrice(h.price, h.currency)}</bdi> : '—'}
                            {h.priceUsd !== null && h.currency !== 'USD' && <div className="muted small"><bdi dir="ltr">≈ ${h.priceUsd.toFixed(2)}</bdi></div>}
                          </td>
                          <td className="num">
                            {h.perUnit ? (
                              <>
                                <bdi dir="ltr">{h.perUnit.usd !== null ? `$${h.perUnit.usd.toFixed(2)}` : formatPrice(h.perUnit.amount, h.perUnit.currency)}</bdi>
                                <div className="muted small">{lang === 'ar' ? (PRICE_UNIT_WORD_AR[h.perUnit.tab as UnitTab] ?? h.perUnit.unitWord) : h.perUnit.unitWord}</div>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            {h.offers.read ? (
                              <>
                                {h.offers.bundle && <span className="offer-badge">{bi('Bundle', 'باقة')}</span>}
                                {h.offers.subscription !== null && <span className="offer-badge">{bi(`Sub ${h.offers.subscription}%`, `اشتراك ${h.offers.subscription}%`)}</span>}
                                {h.offers.guarantee !== null && <span className="offer-badge">{bi(`${h.offers.guarantee}-day guarantee`, `ضمان ${formatDaysAr(h.offers.guarantee)}`)}</span>}
                                {!h.offers.bundle && h.offers.subscription === null && h.offers.guarantee === null && <span className="muted small">{bi('none', 'لا يوجد')}</span>}
                              </>
                            ) : (
                              <span className="muted small">{bi('not read', 'لم تُقرأ')}</span>
                            )}
                          </td>
                          <td className="num">
                            {h.reviews ? (
                              <>
                                {h.reviews.count.toLocaleString('en')}
                                <div className="muted small">
                                  {lang === 'ar' ? <bdi dir="ltr">{h.reviews.source}</bdi> : h.reviews.source}
                                  {h.reviews.wholeStore && bi(' (whole store)', ' (المتجر كاملًا)')}
                                </div>
                              </>
                            ) : (
                              <span className="muted small">{bi('none verified', 'لا يوجد موثّق')}</span>
                            )}
                          </td>
                          <td className="num">{h.momentum === null ? '—' : <span className={`score-tier-pill score-tier-${gaugeArc(h.momentum).tier}`}>{h.momentum}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {result.noProducts > 0 && (
                <p className="muted small">
                  {lang === 'ar'
                    ? `استُبعد ${formatCountStoresAr(result.noProducts)} دون قائمة منتجات.`
                    : `${result.noProducts} store(s) without a product list are left out.`}
                </p>
              )}
              {result.ratesMissing && <p className="muted small">{bi('Exchange rates are not available right now: non-dollar prices are left out of the price bands.', 'أسعار الصرف غير متاحة حاليًا: استُبعدت الأسعار بغير الدولار من الشرائح السعرية.')}</p>}
              <details className="advanced">
                <summary>{bi('See details', 'عرض التفاصيل')}</summary>
                {missingDetails.length > 0 && <p className="muted small gap-missing">{bi('To fill missing details:', 'لإكمال التفاصيل الناقصة:')} {missingDetails.join(' ')}</p>}
                {result.mine ? (
                  <section className="panel you-lines">
                    <h2 className="you-title">
                      ★ {lang === 'ar' ? <bdi>{result.mine.shopName}</bdi> : result.mine.shopName}:{' '}
                      {lang === 'ar' ? <bdi>{result.mine.title}</bdi> : result.mine.title}
                      {result.mineElsewhere && <span className="muted small"> {bi('(your store is in another niche)', '(متجرك في نيتش آخر)')}</span>}
                    </h2>
                    <ul>{result.you.map((y) => <li key={y}>{lang === 'ar' ? translateYouLineAr(y) : y}</li>)}</ul>
                  </section>
                ) : result.mineDomain ? (
                  <p className="muted small">
                    {lang === 'ar' ? (
                      <>متجرك (<bdi dir="ltr">{result.mineDomain}</bdi>) ليس لديه منتج رئيسي بعد — قائمة منتجاته غير منشورة أو لم تُقرأ. أعد فحصه من صفحة المتجر.</>
                    ) : (
                      <>Your store ({result.mineDomain}) has no main product yet — its product list isn&apos;t published or not read. Check it again on its shop page.</>
                    )}
                  </p>
                ) : (
                  <p className="muted small">{bi('Mark your own store (or the one you plan) on its shop page to see where you stand.', 'حدّد متجرك (أو المتجر الذي تخطط له) من صفحته لترى موقعك بين المنافسين.')}</p>
                )}
                <Cards result={result} pick={pick} of={of} />
              </details>
            </>
          )}
        </>
      )}
    </main>
  );
}

const heroes = (n: number, lang: 'en' | 'ar') =>
  lang === 'ar' ? formatCountProductsAr(n) : `${n} product${n === 1 ? '' : 's'}`;

function gapsMissingDetails(result: GapsResult, lang: 'en' | 'ar'): string[] {
  const c = result.cards;
  const ar = lang === 'ar';
  return [
    c.forms.unclear > 0 && (ar ? 'افتح تقارير المتاجر لقراءة تفاصيل المنتجات وتحديد الأشكال.' : 'Open shop reports to read product details and identify forms.'),
    c.bands.leftOut === result.heroes.length && (ar ? 'اقرأ صفحات المنتجات لتعبئة الأسعار.' : 'Read product pages to fill in prices.'),
    c.offers.read === 0 && (ar ? 'اقرأ العروض في صفحات المتاجر.' : 'Read offers on shop pages.'),
    c.proof.leaders.length === 0 && (ar ? 'افتح تقارير المتاجر لفحص منصات المراجعات الموثّقة.' : 'Open shop reports to check verified review platforms.'),
    result.heroes.length < 3 && (ar ? 'افحص 3 متاجر على الأقل لمقارنة أسماء المنتجات.' : 'Look up at least 3 stores to compare product names.'),
  ].filter(Boolean) as string[];
}

function Cards({ result, pick, of }: { result: GapsResult; pick: (d: string[]) => void; of: (t: (h: HeroRow) => boolean) => string[] }) {
  const { lang, bi } = useI18n();
  const c = result.cards;
  const maxFormCount = Math.max(1, ...c.forms.counts.map((f) => f.heroes));
  const maxBandCount = Math.max(1, ...c.bands.counts.map((b) => b.heroes));
  return (
    <div className="gap-cards">
      {(c.forms.counts.length > 0 || c.forms.unclear > 0) && <section className="panel">
        <Heading level={2} help="forms">{bi('Forms', 'الأشكال')}</Heading>
        <div className="gap-bar-list">
          {c.forms.counts.map((f) => (
            <button
              key={f.form}
              type="button"
              className="gap-bar-btn"
              onClick={() => pick(of((h) => h.form === f.form))}
            >
              <span className="gap-bar-label">{lang === 'ar' ? formLabelAr(f.form) : f.form}</span>
              <span className="gap-bar-track" aria-hidden="true">
                <span className="gap-bar-fill" style={{ width: `${(f.heroes / maxFormCount) * 100}%` }} />
              </span>
              <span className="gap-bar-count">{f.heroes}</span>
            </button>
          ))}
        </div>
        {c.forms.unclear > 0 && (
          <p className="muted small">
            {lang === 'ar'
              ? `${heroes(c.forms.unclear, lang)} دون شكل واضح في الاسم. اقرأ صفحات المنتجات لتحديدها.`
              : `${heroes(c.forms.unclear, lang)} with no clear form in the name. Read product pages to identify them.`}
          </p>
        )}
        {openFormsForDisplay(c.forms).length > 0 && (
          <p>
            {bi('Open:', 'مفتوح:')}{' '}
            {openFormsForDisplay(c.forms).map((f) => (
              <span key={f} className="gap-chip open" title={bi('Sold in this niche, but at most one main product uses it', 'يُباع في هذا النيتش، لكن منتجًا رئيسيًا واحدًا على الأكثر يستخدمه')}>
                {lang === 'ar' ? formLabelAr(f) : f}
              </span>
            ))}
          </p>
        )}
      </section>}

      {c.bands.leftOut < result.heroes.length && <section className="panel">
        <Heading level={2} help="price-bands">{bi('Price bands', 'الشرائح السعرية')}</Heading>
        <div className="gap-bar-list">
          {c.bands.counts.map((b) => (
            <button
              key={b.band}
              type="button"
              className={`gap-bar-btn ${b.empty ? 'empty' : ''}`}
              title={b.empty ? bi('Nobody here', 'لا أحد هنا') : undefined}
              onClick={() => pick(of((h) => h.priceUsd !== null && priceBand(h.priceUsd) === b.band))}
            >
              <span className="gap-bar-label"><bdi dir={b.band === '<$20' && lang === 'ar' ? 'rtl' : 'ltr'}>{lang === 'ar' ? translatePriceBandAr(b.band) : b.band}</bdi></span>
              <span className="gap-bar-track" aria-hidden="true">
                <span className="gap-bar-fill" style={{ width: `${b.empty ? 0 : (b.heroes / maxBandCount) * 100}%` }} />
              </span>
              <span className="gap-bar-count">{b.empty ? bi('nobody here', 'لا أحد هنا') : b.heroes}</span>
            </button>
          ))}
        </div>
        {c.bands.byForm.map((f) => (
          <p key={f.form} className="muted small">
            {lang === 'ar' ? formLabelAr(f.form) : f.form}: {f.counts.map((b) => `${lang === 'ar' ? translatePriceBandAr(b.band) : b.band} ${b.heroes}`).join(' · ')}
          </p>
        ))}
        {c.bands.leftOut > 0 && (
          <p className="muted small">
            {lang === 'ar'
              ? `استُبعد ${heroes(c.bands.leftOut, lang)} دون سعر بالدولار.`
              : `${heroes(c.bands.leftOut, lang)} without a dollar price left out.`}
          </p>
        )}
      </section>}

      {c.offers.read > 0 && <section className="panel">
        <Heading level={2} help="gaps-offers">{bi('Offers', 'العروض')}</Heading>
        <div className="gap-bar-list">
            {(
              [
                [bi('Bundles', 'باقات'), c.offers.bundle, () => pick(of((h) => h.offers.bundle))],
                [bi('Subscription', 'اشتراك'), c.offers.subscription, () => pick(of((h) => h.offers.subscription !== null))],
                [
                  c.offers.commonGuaranteeDays !== null
                    ? bi(`Guarantee (${c.offers.commonGuaranteeDays}d common)`, `ضمان (${c.offers.commonGuaranteeDays} يومًا شائع)`)
                    : bi('Guarantee', 'ضمان'),
                  c.offers.guarantee,
                  () => pick(of((h) => h.offers.guarantee !== null)),
                ],
              ] as [string, number, () => void][]
            ).map(([label, count, onClick]) => (
              <button key={label} type="button" className="gap-bar-btn" onClick={onClick}>
                <span className="gap-bar-label">{label}</span>
                <span className="gap-bar-track" aria-hidden="true">
                  <span className="gap-bar-fill" style={{ width: `${Math.round((count / c.offers.read) * 100)}%` }} />
                </span>
                <span className="gap-bar-count">
                  {count}/{c.offers.read}
                </span>
              </button>
            ))}
          </div>
        {c.offers.standout.length > 0 && (
          <div className="insight-banner good">
            <span className="insight-badge">{bi('Stand out', 'فرصة تميّز')}</span>
            <span>{bi('Few use:', 'قليلون يستخدمون:')} {c.offers.standout.map((s) => (lang === 'ar' ? translateStandoutOfferAr(s) : s)).join(lang === 'ar' ? '، ' : ', ')}</span>
          </div>
        )}
        {c.offers.notRead > 0 && (
          <p className="muted small">
            {lang === 'ar'
              ? `${heroes(c.offers.notRead, lang)} لم تُقرأ عروضها بعد.`
              : `${heroes(c.offers.notRead, lang)} without offers read yet.`}
          </p>
        )}
      </section>}

      {c.proof.leaders.length > 0 && <section className="panel">
        <Heading level={2} help="proof-bar">{bi('Proof bar', 'معيار الإثبات')}</Heading>
        <p>
          {bi('Leaders:', 'المتصدرون:')}{' '}
          {c.proof.leaders.length
            ? c.proof.leaders.map((l, i) => (
                <span key={l.shopName}>
                  {i > 0 && ' · '}
                  {lang === 'ar' ? <bdi>{l.shopName}</bdi> : l.shopName} {l.count.toLocaleString('en')}
                </span>
              ))
            : bi('none verified', 'لا يوجد موثّق')}
        </p>
        <p className="muted small">
          {lang === 'ar'
            ? `الوسيط ${c.proof.median?.toLocaleString('en') ?? '—'} مراجعة موثّقة · ${c.proof.none} دون مراجعات موثّقة. الأرقام من منصات المراجعات فقط؛ ولا تُحتسب المراجعات المكتوبة على صفحات العلامة.`
            : `Median ${c.proof.median?.toLocaleString('en') ?? '—'} verified reviews · ${c.proof.none} with none verified. Counts from review platforms only; reviews written on brand pages are not counted.`}
        </p>
      </section>}

      {result.heroes.length >= 3 && <section className="panel">
        <Heading level={2} help="positioning">{bi('Positioning words', 'كلمات التموضع')}</Heading>
        <p>
          {bi('Crowded:', 'مزدحمة:')}{' '}
          {c.words.crowded.length ? c.words.crowded.map((w) => <span key={w.term} className="gap-chip">{w.term} {w.heroes}</span>) : bi('none', 'لا يوجد')}
        </p>
        <p>
          {bi('Words used by one store:', 'كلمات يستخدمها متجر واحد:')}{' '}
          {c.words.unique.length
            ? c.words.unique.map((w) => (
                <span key={w.term} className="gap-chip" title={w.shopName}>
                  {w.term}
                </span>
              ))
            : bi('none', 'لا يوجد')}
        </p>
      </section>}
    </div>
  );
}

function Positioning2x2Panel({
  map,
  highlight,
  pick,
}: {
  map: ReturnType<typeof buildPositioningMap>;
  highlight: Set<string>;
  pick: (d: string[]) => void;
}) {
  const { lang, bi } = useI18n();
  const prices = map.points.map((p) => p.priceUsd);
  const minP = Math.max(0, Math.min(...prices) * 0.85);
  const maxP = Math.max(minP + 10, Math.max(...prices) * 1.15);
  const { ref, width: w } = useChartWidth();
  const h = 330;
  const padL = 44;
  const padR = 16;
  const padT = 26;
  const padB = 46;
  const xFor = (p: number) => padL + ((p - minP) / (maxP - minP)) * (w - padL - padR);
  const yFor = (t: number) => padT + ((100 - t) / 100) * (h - padT - padB);
  const midX = xFor(map.medianPriceUsd);
  const midY = yFor(map.trustCutoff);
  const sweetWidth = Math.max(0, midX - padL);
  const showGap =
    sweetWidth >= 96 && map.points.some((p) => !p.mine) && !map.points.some((p) => p.quadrant === 'high-trust-fair-price');

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="positioning-map">{bi(`Price and trust map (${map.points.length} priced)`, `خريطة السعر والثقة (${map.points.length} مسعّر)`)}</Heading>
      </div>

      <div className="pos-map-wrap">
        <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="pos-map-svg" role="img" aria-label={bi('Price and trust map chart', 'مخطط خريطة السعر والثقة')}>
          <rect
            x={padL}
            y={padT}
            width={sweetWidth}
            height={Math.max(0, midY - padT)}
            className="pos-sweet-quad"
          />
          <rect x={padL} y={padT} width={w - padL - padR} height={h - padT - padB} fill="none" stroke="var(--border)" />
          <line x1={midX} y1={padT} x2={midX} y2={h - padB} stroke="var(--muted)" strokeDasharray="4 4" />
          <line x1={padL} y1={midY} x2={w - padR} y2={midY} stroke="var(--muted)" strokeDasharray="4 4" />

          <text x={padL} y={14} className="pos-axis-title">{bi('Trust', 'الثقة')}</text>
          <text x={padL + 6} y={padT + 14} className="pos-quad-label good">{bi('Fair price · high trust', 'سعر عادل · ثقة عالية')}</text>
          {showGap && (
            <text
              x={padL + sweetWidth / 2}
              y={(padT + 20 + midY) / 2}
              textAnchor="middle"
              className="pos-gap-label"
            >
              {bi('Possible gap', 'فجوة محتملة')}
            </text>
          )}
          <text x={w - padR - 6} y={padT + 14} textAnchor="end" className="pos-quad-label">{bi('Premium', 'فاخر')}</text>
          <text x={padL + 6} y={h - padB - 6} className="pos-quad-label">{bi('Budget', 'اقتصادي')}</text>
          <text x={w - padR - 6} y={h - padB - 6} textAnchor="end" className="pos-quad-label">{bi('High price · low trust', 'سعر مرتفع · ثقة منخفضة')}</text>

          {midX - padL > 64 && <text x={padL} y={h - 24} className="pos-axis-label">${minP.toFixed(0)}</text>}
          <text x={midX} y={h - 24} textAnchor="middle" className="pos-axis-label">{bi(`Middle $${map.medianPriceUsd.toFixed(0)}`, `\u2067الوسيط ${ltr(`$${map.medianPriceUsd.toFixed(0)}`)}\u2069`)}</text>
          {w - padR - midX > 64 && <text x={w - padR} y={h - 24} textAnchor="end" className="pos-axis-label">${maxP.toFixed(0)}</text>}
          <text x={padL + (w - padL - padR) / 2} y={h - 6} textAnchor="middle" className="pos-axis-title">{bi('Price', 'السعر')}</text>
          <text x={padL - 8} y={padT + 10} textAnchor="end" className="pos-axis-label">100</text>
          <text x={padL - 8} y={midY + 4} textAnchor="end" className="pos-axis-label">50</text>
          <text x={padL - 8} y={h - padB} textAnchor="end" className="pos-axis-label">0</text>

          {map.points.map((pt) => {
            const cx = xFor(pt.priceUsd);
            const cy = yFor(pt.trustScore);
            const selected = highlight.has(pt.domain);
            return (
              <g
                key={pt.domain}
                className="pos-dot-group"
                tabIndex={0}
                role="button"
                aria-label={bi(`Highlight ${pt.shopName} in Main products`, `تمييز ${pt.shopName} في المنتجات الرئيسية`)}
                onClick={() => pick([pt.domain])}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick([pt.domain]);
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                {selected && <circle cx={cx} cy={cy} r={10} className="pos-dot-halo" />}
                <circle
                  cx={cx}
                  cy={cy}
                  r={pt.mine ? 7 : 5.5}
                  className={`pos-dot ${pt.mine ? 'mine' : pt.quadrant === 'high-trust-fair-price' ? 'sweet' : ''} ${selected ? 'selected' : ''}`}
                />
                <text x={cx > w - padR - 90 ? cx - 10 : cx + 10} y={cy + 4} textAnchor={cx > w - padR - 90 ? 'end' : 'start'} className="pos-dot-label">
                  {pt.mine ? `★ ${pt.shopName}` : pt.shopName}
                </text>
                <title>
                  {lang === 'ar'
                    ? `${ltr(pt.shopName)} — ${ltr(`$${pt.priceUsd.toFixed(2)} USD`)}، الثقة ${ltr(`${pt.trustScore}/100`)} (${formatReviewsCountAr(pt.reviewsCount)})`
                    : `${pt.shopName} — $${pt.priceUsd.toFixed(2)} USD, Trust ${pt.trustScore}/100 (${pt.reviewsCount} reviews)`}
                </title>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="muted small">{bi('Price runs left to right in US dollars. Trust runs bottom to top: a 0 to 100 score from verified reviews (up to 55), offers (up to 30) and momentum (up to 15). Click a dot to find the store below.', 'يمتد السعر من اليسار إلى اليمين بالدولار الأمريكي (USD). وتمتد الثقة من الأسفل إلى الأعلى بدرجة من 0 إلى 100 من المراجعات الموثّقة (حتى 55) والعروض (حتى 30) والزخم (حتى 15). اضغط أي نقطة لتحديد المتجر بالأسفل.')}</p>
    </section>
  );
}

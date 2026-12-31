import { Heading } from './Help.tsx';
import { NOT_FOUND, policyCompareCsv, policyCompareRows } from '../shared/policies.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { COMPARE_EVENT, COMPARE_MAX, addToCompare, getCompareList, removeFromCompare } from './compare-list.ts';
import { formatPercent, formatPrice } from './format.ts';
import { launchInsight, rankInsight } from '../shared/insights.ts';
import { toUsd } from '../shared/currency.ts';
import { CopyButton } from './CopyButton.tsx';
import { comparePrompt } from '../shared/claude-export.ts';
import { SIGNALS } from '../shared/scorecard.ts';
import { signedReviews } from '../shared/reviews.ts';
import type { CompareResult } from '../shared/compare.ts';
import type { ShopReport, ShopSummary, TechCategory } from '../shared/shop.ts';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import {
  APP_GROUP_AR,
  formatCountDaysAr,
  formatCountSignalsAr,
  translatePolicyCellAr,
  translatePolicyLabelAr,
} from '../shared/research-ar.ts';
import { localizeSignalReason, SIGNAL_LABEL_AR } from '../shared/shop-ar.ts';

type Better = 'high' | 'low';
interface Row {
  label: string;
  cell: (r: ShopReport) => ReactNode;
  /** Number used to highlight the best shop; only for rows where "best" is obvious. */
  score?: (r: ShopReport) => number | null;
  better?: Better;
  hint?: string;
}

const APP_GROUPS: TechCategory[] = ['Subscriptions', 'Bundles & upsells', 'Reviews', 'Email & SMS', 'Page builder', 'Ad pixel'];

function downloadPoliciesCsv(shops: ShopReport[], eurRates: Record<string, number> | null) {
  const blob = new Blob([`﻿${policyCompareCsv(shops, eurRates)}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'compare-policies.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function CompareView() {
  const { lang, bi } = useI18n();
  const [domains, setDomains] = useState(getCompareList);
  const [lookedUp, setLookedUp] = useState<ShopSummary[] | null>(null);
  const [data, setData] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onChange = () => setDomains(getCompareList());
    window.addEventListener(COMPARE_EVENT, onChange);
    return () => window.removeEventListener(COMPARE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (domains.length >= 2 || lookedUp !== null) return;
    let cancelled = false;
    api
      .shops()
      .then((list) => {
        if (!cancelled) setLookedUp(list);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [domains.length, lookedUp]);

  useEffect(() => {
    if (domains.length < 2) {
      setData(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setData(null);
    setError(null);
    api
      .compare(domains)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [domains]);

  const shops = data?.shops ?? [];
  const priceWithUsd = (r: ShopReport, n: number | null) => {
    if (n === null) return '—';
    const usd = data?.mixedCurrencies && data.eurRates && r.currency ? toUsd(n, r.currency, data.eurRates) : null;
    return (
      <>
        {formatPrice(n, r.currency)}
        {usd !== null && r.currency !== 'USD' && <div className="muted small">≈ ${usd.toFixed(2)}</div>}
      </>
    );
  };
  const offersHint = bi('Read offers on the shop page first', 'اقرأ العروض في صفحة المتجر أولًا');

  const rows: Row[] = [
    { label: bi('Based in', 'المقر'), cell: (r) => r.country ?? '—' },
    { label: bi('Products', 'المنتجات'), cell: (r) => (r.productsAvailable ? r.stats.productCount : '—') },
    {
      label: bi('New in 90 days', 'جديد خلال 90 يومًا'),
      cell: (r) => (r.productsAvailable ? r.stats.newLast90d : '—'),
      score: (r) => (r.productsAvailable ? r.stats.newLast90d : null),
      better: 'high',
    },
    {
      label: bi('Launches: last 3 vs previous 3 months', 'الإطلاقات: آخر 3 مقابل الـ 3 السابقة'),
      cell: (r) => (r.productsAvailable ? <bdi dir="ltr">{launchInsight(r.launchesByMonth).stats[2].value}</bdi> : '—'),
      score: (r) => (r.productsAvailable ? r.launchesByMonth.slice(-3).reduce((a, m) => a + m.count, 0) : null),
      better: 'high',
    },
    { label: bi('Median price', 'وسيط السعر'), cell: (r) => priceWithUsd(r, r.stats.medianPrice) },
    {
      label: bi('Price range', 'نطاق السعر'),
      cell: (r) =>
        r.stats.minPrice === null ? '—' : <bdi dir="ltr">{formatPrice(r.stats.minPrice, r.currency)} – {formatPrice(r.stats.maxPrice!, r.currency)}</bdi>,
    },
    { label: bi('On sale', 'عليه خصم'), cell: (r) => formatPercent(r.stats.onSaleShare), hint: bi("The store's own 'was' price — often inflated", 'السعر السابق الذي يضعه المتجر نفسه — غالبًا ما يكون مبالغًا فيه') },
    { label: bi('In stock', 'متوفر'), cell: (r) => formatPercent(r.stats.inStockShare) },
    {
      label: bi('Traffic rank', 'ترتيب الزيارات'),
      cell: (r) => {
        const ins = rankInsight(r.ranks);
        return r.ranks.length ? (
          <>
            <bdi dir="ltr">#{r.ranks[r.ranks.length - 1].rank.toLocaleString('en')}</bdi>
            {ins && <div className="muted small">{lang === 'ar' ? <><bdi dir="ltr">{ins.stats[1].value}</bdi> خلال 30 يومًا</> : `${ins.stats[1].value} in 30 days`}</div>}
          </>
        ) : (
          bi('Not ranked', 'غير مصنّف')
        );
      },
      score: (r) => (r.ranks.length ? r.ranks[r.ranks.length - 1].rank : null),
      better: 'low',
    },
    {
      label: bi('Momentum', 'الزخم'),
      cell: (r) =>
        r.scorecard.score === null ? (
          <span className="muted">— ({lang === 'ar' ? formatCountSignalsAr(r.scorecard.basedOn, 5) : `${r.scorecard.basedOn} of 5 signals`})</span>
        ) : (
          <>
            <bdi dir="ltr">{r.scorecard.score} / 100</bdi>
            <div className="muted small">{lang === 'ar' ? formatCountSignalsAr(r.scorecard.basedOn, 5) : `${r.scorecard.basedOn} of 5 signals`}{r.scorecard.hero ? bi(` · main product: ${r.scorecard.hero.title}`, ` · المنتج الرئيسي: ${r.scorecard.hero.title}`) : ''}</div>
          </>
        ),
      score: (r) => r.scorecard.score,
      better: 'high',
    },
    ...SIGNALS.map(
      (sig): Row => ({
        label: `· ${lang === 'ar' ? SIGNAL_LABEL_AR[sig.id] : sig.label} (${sig.weight})`,
        cell: (r) => {
          const x = r.scorecard.signals.find((s) => s.id === sig.id);
          const tip = x?.reason ? localizeSignalReason(x, lang) : undefined;
          return x?.score == null ? <span className="muted" title={tip}>—</span> : <span title={tip}>{x.score}</span>;
        },
        score: (r) => r.scorecard.signals.find((s) => s.id === sig.id)?.score ?? null,
        better: 'high',
      }),
    ),
    {
      label: bi('Reviews (30-day growth)', 'المراجعات (نمو 30 يومًا)'),
      cell: (r) =>
        r.reviews ? (
          <>
            {r.reviews.total.toLocaleString('en')}
            <div className="muted small">{bi(`via ${r.reviews.source}`, `عبر ${r.reviews.source}`)}</div>
            {r.reviews.growth30d !== null && <div className="muted small"><bdi dir="ltr">{signedReviews(r.reviews.growth30d)}</bdi></div>}
          </>
        ) : (
          '—'
        ),
      score: (r) => r.reviews?.growth30d ?? null,
      better: 'high',
      hint: bi('Track the shop to start counting reviews', 'تتبّع المتجر لبدء عدّ المراجعات'),
    },
    {
      label: bi('Guarantee', 'الضمان'),
      cell: (r) => {
        const days = r.offers?.products.map((p) => p.guarantee?.days).filter(Boolean) as number[] | undefined;
        return days?.length ? (lang === 'ar' ? formatCountDaysAr(Math.max(...days)) : `${Math.max(...days)} days`) : '—';
      },
      hint: offersHint,
    },
    {
      label: bi('Subscribe & save', 'اشترك ووفّر'),
      cell: (r) => {
        const best = Math.max(0, ...(r.offers?.products.flatMap((p) => p.subscriptions.map((s) => s.percent)) ?? []));
        return r.offers ? (best ? bi(`up to ${best}%`, `حتى ${best}%`) : bi('none', 'لا يوجد')) : '—';
      },
      hint: offersHint,
    },
    {
      label: bi('Best bundle', 'أفضل باقة'),
      cell: (r) => {
        const tiers = r.offers?.products.flatMap((p) => p.tiers) ?? [];
        if (!r.offers) return '—';
        if (!tiers.length) return bi('none', 'لا يوجد');
        const best = tiers.reduce((a, b) => ((b.quantity ?? 0) > (a.quantity ?? 0) ? b : a));
        return (
          <>
            {best.label}
            {best.unitPrice !== null && <div className="muted small">{lang === 'ar' ? <><bdi dir="ltr">{formatPrice(best.unitPrice, r.currency)}</bdi> للقطعة</> : `${formatPrice(best.unitPrice, r.currency)} each`}</div>}
          </>
        );
      },
      hint: offersHint,
    },
    ...APP_GROUPS.map(
      (group): Row => ({
        label: lang === 'ar' ? (APP_GROUP_AR[group] ?? group) : group,
        cell: (r) => r.tech.filter((t) => t.category === group).map((t) => t.name).join(', ') || '—',
      }),
    ),
  ];

  const bestOf = (row: Row): number | null => {
    if (!row.score) return null;
    const scores = shops.map(row.score).filter((s): s is number => s !== null);
    if (scores.length < 2) return null;
    return row.better === 'low' ? Math.min(...scores) : Math.max(...scores);
  };
  const visibleRows = useShowAll(rows, 10);

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="compare-page" className="title">{bi('Compare', 'المقارنة')}</Heading>
          <CopyButton
            label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
            doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
            title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude وتطلب تحليلًا متخصصًا.' : undefined}
            disabled={shops.length < 2}
            text={() => comparePrompt(shops)}
          />
        </div>
      </header>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {domains.length < 2 ? (
        error ? null : lookedUp === null ? (
          <p className="muted">{bi('Loading your shops…', 'جارٍ تحميل متاجرك…')}</p>
        ) : (
          <div className="empty">
            <p className="empty-title">{bi('Pick at least 2 shops to compare', 'اختر متجرين على الأقل للمقارنة')}</p>
            {lookedUp.length > 0 ? (
              <>
                <p>
                  {lookedUp.some((s) => !domains.includes(s.domain))
                    ? bi(
                        `Click ${2 - domains.length} more below (up to ${COMPARE_MAX}), or search a new competitor.`,
                        `اختر ${2 - domains.length} من الأسفل (حتى ${COMPARE_MAX})، أو ابحث عن منافس جديد.`,
                      )
                    : bi('Look up 1 more competitor store to compare side by side.', 'افحص متجرًا منافسًا إضافيًا للمقارنة جنبًا إلى جنب.')}
                </p>
                <div className="preset-strip" style={{ justifyContent: 'center' }} role="group" aria-label={bi('Pick looked-up shops to compare', 'اختر متاجر مفحوصة للمقارنة')}>
                  {lookedUp.map((s) => {
                    const picked = domains.includes(s.domain);
                    return (
                      <button
                        key={s.domain}
                        type="button"
                        className={`chip-toggle ${picked ? 'on' : ''}`}
                        aria-pressed={picked}
                        onClick={() => (picked ? removeFromCompare(s.domain) : addToCompare(s.domain))}
                      >
                        {picked ? '✓ ' : ''}
                        <bdi>{s.name}</bdi>
                      </button>
                    );
                  })}
                </div>
                {domains.some((d) => !lookedUp.some((s) => s.domain === d)) && (
                  <p className="muted small">
                    {bi('Picked so far:', 'المختار حتى الآن:')}{' '}
                    <bdi dir="ltr">{domains.join(', ')}</bdi>{' '}
                    <button type="button" className="btn ghost small" onClick={() => domains.forEach(removeFromCompare)}>
                      {bi('Clear', 'مسح')}
                    </button>
                  </p>
                )}
              </>
            ) : (
              <>
                <p>{bi('Look up 2–4 competitor stores first, then compare their prices, offers, policies, momentum, and apps side by side.', 'افحص 2–4 متاجر منافسة أولًا، ثم قارن أسعارها وعروضها وسياساتها وزخمها وتطبيقاتها جنبًا إلى جنب.')}</p>
                {domains.length === 1 && (
                  <p className="muted small">
                    {bi('Picked so far:', 'المختار حتى الآن:')}{' '}
                    <bdi dir="ltr">{domains[0]}</bdi>{' '}
                    <button type="button" className="btn ghost small" onClick={() => removeFromCompare(domains[0])}>
                      {bi('Remove', 'إزالة')}
                    </button>
                  </p>
                )}
              </>
            )}
            <div className="empty-actions">
              <button type="button" className="btn primary" onClick={() => navigate({ view: 'search' })}>
                {bi('Search a competitor', 'ابحث عن منافس')}
              </button>
              <button type="button" className="btn" onClick={() => navigate({ view: 'discover' })}>
                {bi('Discover stores', 'استكشف المتاجر')}
              </button>
            </div>
          </div>
        )
      ) : (
        <>
          {data?.missing.length ? (
            <p className="muted">{bi('Not found (search them first):', 'غير موجودة (ابحث عنها أولًا):')} <bdi dir="ltr">{data.missing.join(', ')}</bdi></p>
          ) : null}
          {data?.mixedCurrencies && (
            <p className="muted small">
              {bi("Prices are in each shop's own currency.", 'الأسعار بعملة كل متجر.')}{' '}
              {data.eurRates
                ? bi('“≈ $” uses today’s European Central Bank rates.', 'قيمة «≈ $» تستخدم أسعار صرف البنك المركزي الأوروبي (ECB) اليوم.')
                : bi('Exchange rates are not available right now.', 'أسعار الصرف غير متاحة حاليًا.')}
            </p>
          )}
          <div className="table-wrap panel">
            <table className="compare">
              <thead>
                <tr>
                  <th />
                  {shops.map((r) => (
                    <th key={r.domain}>
                      <button className="link-button" onClick={() => navigate({ view: 'shop', domain: r.domain })}>
                        <strong>{r.name}</strong>
                      </button>
                      <div className="muted small"><bdi dir="ltr">{r.domain}</bdi></div>
                      <button className="btn ghost small" onClick={() => removeFromCompare(r.domain)}>
                        {bi('Remove', 'إزالة')}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.shown.map((row) => {
                  const best = bestOf(row);
                  return (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      {shops.map((r) => {
                        const content = row.cell(r);
                        const isBest = best !== null && row.score?.(r) === best;
                        return (
                          <td key={r.domain} className={isBest ? 'best' : ''} title={content === '—' ? row.hint : undefined}>
                            {isBest && <span aria-hidden="true">★ </span>}
                            {content}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleRows.button}
          <p className="muted small">{bi('Green + ★ marks the strongest value where “best” is clear (more launches, better rank, faster review growth).', 'اللون الأخضر مع ★ يميّز القيمة الأقوى حين يكون «الأفضل» واضحًا (إطلاقات أكثر، ترتيب أفضل، نمو مراجعات أسرع).')}</p>
          {shops.length >= 2 && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <Heading level={2} help="compare-policies">
                    {bi('Offer & policies', 'العرض والسياسات')}
                  </Heading>
                </div>
                <button className="btn" onClick={() => downloadPoliciesCsv(shops, data?.eurRates ?? null)}>
                  {bi('Download CSV', 'تنزيل CSV')}
                </button>
              </div>
              <div className="table-wrap">
                <table className="compare">
                  <thead>
                    <tr>
                      <th />
                      {shops.map((r) => (
                        <th key={r.domain} className={r.mine ? 'mine-col' : ''}>
                          {r.mine ? '★ ' : ''}
                          <bdi>{r.name}</bdi>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {policyCompareRows(shops, data?.eurRates ?? null).map((row) => (
                      <tr key={row.label}>
                        <th scope="row">{lang === 'ar' ? translatePolicyLabelAr(row.label) : row.label}</th>
                        {row.cells.map((c, i) => (
                          <td key={shops[i].domain} className={shops[i].mine ? 'mine-col' : c === 'not read yet' || c === NOT_FOUND ? 'muted' : ''}>
                            {lang === 'ar' ? translatePolicyCellAr(c) : c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

import { Heading, Help } from './Help.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { safeHttpUrl } from './url.ts';
import { timeAgo } from './format.ts';
import { CopyButton } from './CopyButton.tsx';
import { watchPrompt } from '../shared/claude-export.ts';
import { changeLine, summaryLine, watchReportText } from '../shared/report-text.ts';
import { signedReviews } from '../shared/reviews.ts';
import type { Niche } from '../shared/types.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { useNiches, useValidNiche } from './niches-context.tsx';
import { nicheName } from '../shared/niche-registry.ts';
import type { WatchReport, WatchShop } from '../shared/watch.ts';
import { filterWatch, WATCH_TYPE_LABELS, WATCH_TYPES, type WatchFilter, type WatchType } from '../shared/watch-filter.ts';
import { useRemembered } from './remembered.ts';
import { restoreWatchFilter } from '../shared/remembered-shapes.ts';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import {
  formatCountDaysAr,
  WATCH_KIND_AR,
  WATCH_TYPE_AR,
  watchChangeTextAr,
  watchSummaryLineAr,
} from '../shared/research-ar.ts';

export function WatchView() {
  const { lang, bi } = useI18n();
  const [days, setDays] = useState<7 | 30>(7);
  const [niche, setNiche] = useState<Niche | null>(null);
  useValidNiche(niche, setNiche);
  useNiches(); // re-render when niches are renamed
  const [report, setReport] = useState<WatchReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useRemembered<WatchFilter>('watch', { types: [], onlyChanged: true, sort: 'changes' }, restoreWatchFilter);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);
  // Summary, list, Copy report and Ask Claude all use what the filters show.
  const shown = useMemo(() => (report ? filterWatch(report, filter) : null), [report, filter]);
  const visibleShops = useShowAll(shown?.shops ?? [], 10);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setReport(null);
    setCheckError(null);
  }, [days, niche]);

  useEffect(() => {
    const seq = ++reqSeqRef.current;
    setError(null);
    api
      .watch(days, niche)
      .then((next) => {
        if (seq === reqSeqRef.current) setReport(next);
      })
      .catch((e: unknown) => {
        if (seq === reqSeqRef.current) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      reqSeqRef.current++;
    };
  }, [days, niche, reload]);

  const checkAll = async () => {
    setChecking(true);
    setCheckError(null);
    try {
      const res = await api.checkAllTracked();
      if (!mountedRef.current) return;
      if (res.failed.length) setCheckError(bi(`Could not check: ${res.failed.join(', ')}`, `تعذّر فحص: ${res.failed.join('، ')}`));
      setReload((n) => n + 1);
    } catch (e) {
      if (mountedRef.current) setCheckError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  };

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="watch-page" className="title">{bi('Watch', 'المراقبة')}</Heading>
          <button type="button" className="btn" onClick={checkAll} disabled={checking}>
            {checking ? bi('Checking all shops…', 'جارٍ فحص كل المتاجر…') : bi('Check all now', 'فحص الكل الآن')}
          </button>
          <CopyButton label={bi('Copy report', 'نسخ التقرير')} doneLabel={bi('Copied ✓', 'تم النسخ ✓')} disabled={!shown} text={() => (shown ? watchReportText(shown) : '')} />
          <Help id="copy-report" />
          <CopyButton
            label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
            doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
            title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude وتطلب تحليلًا متخصصًا.' : undefined}
            disabled={!shown}
            text={() => (shown ? watchPrompt(shown) : '')}
          />
        </div>
        <div className="toolbar-row filters">
          <div className="segmented" role="tablist" aria-label={bi('Period', 'الفترة')}>
            {([7, 30] as const).map((d) => (
              <button type="button" key={d} role="tab" aria-selected={days === d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>
                {lang === 'ar' ? `آخر ${formatCountDaysAr(d)}` : `Last ${d} days`}
              </button>
            ))}
          </div>
          <NicheSelect value={niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => setNiche(typeof v === 'number' ? v : null)} />
          <select
            value={filter.sort}
            onChange={(e) => setFilter({ ...filter, sort: e.target.value as WatchFilter['sort'] })}
            aria-label={bi('Sort shops', 'ترتيب المتاجر')}
          >
            <option value="changes">{bi('Most changes first', 'الأكثر تغييرًا أولًا')}</option>
            <option value="rank">{bi('Biggest rank climb first', 'الأكبر تقدمًا في الترتيب أولًا')}</option>
            <option value="name">{bi('Name A–Z', 'الاسم أ–ي')}</option>
          </select>
        </div>
        <div className="filter-bar" aria-label={bi('Change types', 'أنواع التغييرات')}>
          {WATCH_TYPES.map((t) => {
            const on = filter.types.includes(t);
            return (
              <button
                type="button"
                key={t}
                className={`chip-toggle ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() => setFilter({ ...filter, types: on ? filter.types.filter((x) => x !== t) : [...filter.types, t] })}
              >
                {lang === 'ar' ? WATCH_TYPE_AR[t] : WATCH_TYPE_LABELS[t]}
              </button>
            );
          })}
          <label className="check">
            <input type="checkbox" checked={filter.onlyChanged} onChange={(e) => setFilter({ ...filter, onlyChanged: e.target.checked })} />
            {bi('Only shops with changes', 'المتاجر التي تغيّرت فقط')}
          </label>
          {(filter.types.length > 0 || !filter.onlyChanged) && (
            <button type="button" className="btn ghost small" onClick={() => setFilter({ ...filter, types: [], onlyChanged: true })}>
              {bi('Clear filters', 'مسح التصفية')}
            </button>
          )}
        </div>
      </header>

      {(error || checkError) && (
        <div className="alert" role="alert">
          {error ?? checkError}
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setError(null);
              setCheckError(null);
            }}
          >
            {bi('Dismiss', 'إغلاق')}
          </button>
        </div>
      )}

      {report && report.shops.length === 0 ? (
        <div className="empty">
          <p className="empty-title">
            {lang === 'ar'
              ? `لا توجد متاجر متتبَّعة${nicheName(niche) ? ` في ${nicheName(niche)}` : ''} بعد`
              : `No tracked shops${nicheName(niche) ? ` in ${nicheName(niche)}` : ''} yet`}
          </p>
          <p>{bi('Search a competitor and click “Track daily” on its page. Its changes will show up here.', 'ابحث عن منافس واضغط «متابعة يومية» في صفحته لتظهر تغييراته هنا.')}</p>
          <div className="empty-actions">
            {niche !== null && (
              <button type="button" className="btn" onClick={() => setNiche(null)}>
                {bi('Show all niches', 'عرض كل النيتشات')}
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
      ) : (
        shown && (
          <>
            {(() => {
              const s = shown.summary;
              const cards: [string, WatchType[], number][] = [
                [bi('New launches', 'إطلاقات جديدة'), ['new'], s.newProducts],
                [bi('Price moves', 'تحركات الأسعار'), ['drop', 'rise'], s.priceDrops + s.priceRises],
                [bi('Offers & policies', 'العروض والسياسات'), ['offers', 'policies'], s.offerChanges + s.policyChanges],
                [bi('Funnel pages', 'صفحات القمع'), ['funnels'], s.funnelChanges],
                [bi('Apps & pixels', 'التطبيقات والبكسلات'), ['apps'], s.appChanges],
              ];
              return (
                <div className="watch-pulse-grid">
                  {cards.map(([label, types, n]) => {
                    const isOn = types.every((t) => filter.types.includes(t));
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={isOn}
                        className={`watch-pulse-card ${isOn ? 'active' : ''}`}
                        onClick={() =>
                          setFilter({
                            ...filter,
                            types: isOn
                              ? filter.types.filter((t) => !types.includes(t))
                              : [...new Set([...filter.types, ...types])],
                          })
                        }
                      >
                        <span className="tile-label">{label}</span>
                        <span className="watch-pulse-count">{n}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
            <p className="watch-summary">{lang === 'ar' ? watchSummaryLineAr(shown) : summaryLine(shown)}</p>
            {shown.shops.length === 0 && filter.types.length > 0 && <p className="muted">{bi('No changes match these filters.', 'لا توجد تغييرات تطابق هذه المرشّحات.')}</p>}
            <div className="watch-list">
              {visibleShops.shown.map((s) => (
                <WatchCard key={s.domain} shop={s} />
              ))}
            </div>
            {visibleShops.button}
            <p className="muted small">
              {bi(
                'Changes appear from the day a shop is tracked. Tracked shops are checked about once a day while the app is open.',
                'تظهر التغييرات بدءًا من يوم تتبّع المتجر. وتُفحص المتاجر المتتبَّعة مرة واحدة يوميًا تقريبًا ما دام التطبيق مفتوحًا.',
              )}
            </p>
          </>
        )
      )}
    </main>
  );
}

function WatchCard({ shop }: { shop: WatchShop }) {
  const { lang, bi } = useI18n();
  return (
    <section className={`panel watch-card ${shop.changes.length > 0 ? 'panel-accent-emerald' : ''}`}>
      <div className="panel-head">
        <div className="watch-title">
          <button type="button" className="link-button" onClick={() => navigate({ view: 'shop', domain: shop.domain })}>
            <h2>{shop.name}</h2>
          </button>
          <span className="muted small">
            <bdi dir="ltr">{shop.domain}</bdi>
            {nicheName(shop.niche) && ` · ${nicheName(shop.niche)}`} · {lang === 'ar' ? `آخر فحص ${formatRelativeTime(shop.checkedAt, 'ar')}` : `checked ${timeAgo(shop.checkedAt)}`}
          </span>
        </div>
        <div className="watch-signals">
          {shop.rank && (
            <span className={`badge-inline ${shop.rank.change > 0 ? '' : 'muted-badge'}`}>
              {bi('Rank', 'الترتيب')} <bdi dir="ltr">#{shop.rank.latest.toLocaleString('en')}</bdi>{' '}
              {shop.rank.change > 0 ? <bdi dir="ltr">▲ {shop.rank.change.toLocaleString('en')}</bdi> : shop.rank.change < 0 ? <bdi dir="ltr">▼ {(-shop.rank.change).toLocaleString('en')}</bdi> : ''}
            </span>
          )}
          {shop.reviews && (
            <span className="badge-inline">{lang === 'ar' ? <><bdi dir="ltr">{signedReviews(shop.reviews.growth)}</bdi> مراجعة</> : `${signedReviews(shop.reviews.growth)} reviews`}</span>
          )}
        </div>
      </div>
      {shop.lastError && <p className="backup-error small">{bi('Last check failed:', 'فشل آخر فحص:')} {shop.lastError}</p>}
      {shop.changes.length === 0 ? (
        <p className="muted">{bi('Nothing changed.', 'لا يوجد تغيير.')}</p>
      ) : (
        <ul className="changes">
          {shop.changes.map((c) => {
            const label = lang === 'ar' ? watchChangeTextAr(c, shop.currency) : changeLine(c, shop.currency).replace(/^[^:]+: /, '');
            const href = safeHttpUrl(c.url);
            return (
            <li key={`${c.kind}-${c.productId}-${c.detectedAt}`}>
              <span className={`change-kind ${c.kind}`}>{lang === 'ar' ? WATCH_KIND_AR[c.kind] : KIND_LABELS[c.kind]}</span>
              {href ? (
                <a href={href} target="_blank" rel="noreferrer noopener">
                  {label}
                </a>
              ) : (
                <span>{label}</span>
              )}
              <span className="muted small">{lang === 'ar' ? formatRelativeTime(c.detectedAt, 'ar') : timeAgo(c.detectedAt)}</span>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const KIND_LABELS = {
  new: 'New',
  removed: 'Removed',
  price: 'Price',
  app_added: 'App added',
  app_removed: 'App removed',
  offer_change: 'Offer',
  policy_change: 'Policy',
  funnel_change: 'Funnel',
} as const;

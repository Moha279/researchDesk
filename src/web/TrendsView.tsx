import { Heading, Help } from './Help.tsx';
import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { useRemembered } from './remembered.ts';
import { restoreTrendsState, type TrendsState } from '../shared/remembered-shapes.ts';
import { navigate } from './route.ts';
import { safeHttpUrl, safeImageUrl } from './url.ts';
import { DemandPanel } from './DemandPanel.tsx';
import { formatPrice } from './format.ts';
import type { Niche } from '../shared/types.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { useValidNiche } from './niches-context.tsx';
import type { TrendTerm } from '../shared/shop.ts';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import { formatCountDaysAr, formatCountProductsAr, formatCountStoresAr } from '../shared/research-ar.ts';

export function TrendsView() {
  const { lang, bi } = useI18n();
  const [days, setDays] = useState<30 | 90>(30);
  const [niche, setNiche] = useState<Niche | null>(null);
  useValidNiche(niche, setNiche);
  const [trends, setTrends] = useState<TrendTerm[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [countries, setCountries] = useState<string[]>([]);
  const [demandPick, setDemandPick] = useState<{ term: string; seq: number } | null>(null);
  const [more, setMore] = useRemembered<TrendsState>('trends', { country: '', minShops: 2, hide: [] }, restoreTrendsState);
  // Hidden words are typed as text and applied on Enter or when leaving the box.
  const [hideText, setHideText] = useState(more.hide.join(', '));
  const applyHide = () => setMore({ ...more, hide: hideText.split(',').map((w) => w.trim()).filter(Boolean) });
  const visibleTrends = useShowAll(trends ?? [], 10);

  useEffect(() => {
    api.trendCountries().then(setCountries).catch(() => setCountries([]));
  }, []);

  useEffect(() => {
    api
      .trends(days, niche, { country: more.country || undefined, minShops: more.minShops, hide: more.hide })
      .then(setTrends)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [days, niche, more]);

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="trends-page" className="title">{bi('Trends', 'الترندات')}</Heading>
        </div>
        <div className="toolbar-row filters">
          <div className="segmented" role="tablist" aria-label={bi('Period', 'الفترة')}>
            {([30, 90] as const).map((d) => (
              <button key={d} role="tab" aria-selected={days === d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>
                {lang === 'ar' ? `جديد خلال آخر ${formatCountDaysAr(d)}` : `New in last ${d} days`}
              </button>
            ))}
          </div>
          <NicheSelect value={niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => setNiche(typeof v === 'number' ? v : null)} />
          <select value={more.country} onChange={(e) => setMore({ ...more, country: e.target.value })} aria-label={bi('Country', 'البلد')}>
            <option value="">{bi('All countries', 'كل البلدان')}</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={more.minShops}
            onChange={(e) => setMore({ ...more, minShops: Number(e.target.value) as 2 | 3 | 5 })}
            aria-label={bi('At least this many shops', 'الحد الأدنى لعدد المتاجر')}
          >
            <option value={2}>{bi('At least 2 shops', 'متجران على الأقل')}</option>
            <option value={3}>{bi('At least 3 shops', '3 متاجر على الأقل')}</option>
            <option value={5}>{bi('At least 5 shops', '5 متاجر على الأقل')}</option>
          </select>
          <input
            value={hideText}
            onChange={(e) => setHideText(e.target.value)}
            onBlur={applyHide}
            onKeyDown={(e) => e.key === 'Enter' && applyHide()}
            placeholder={bi('Hide words: gummies, chews', 'إخفاء كلمات: gummies, chews')}
            aria-label={bi('Hide words (comma between words)', 'إخفاء كلمات (فاصلة بين الكلمات)')}
          />
        </div>
      </header>

      <p className="muted">
        {lang === 'ar' ? (
          <>
            كلمات تظهر في أسماء المنتجات <strong>الجديدة</strong> في {formatCountStoresAr(more.minShops)} أو أكثر من المتاجر التي فحصتها{more.country && ` في ${more.country}`}. الرمز ▲ يعني أن عدد المتاجر التي تستخدمها الآن أكبر من الـ {days} يومًا السابقة. نصيحة: افحص 20+ متجرًا لكل نيتش لترندات مفيدة، وحدّد نيتش كل متجر في صفحته.
          </>
        ) : (
          <>
            Words that appear in the names of <strong>new</strong> products at {more.minShops} or more of the shops you've looked up{more.country && ` in ${more.country}`}. ▲ means
            more shops use it now than in the {days} days before. Tip: look up 20+ shops per niche for useful trends, and set
            each shop's niche on its page.
          </>
        )}
      </p>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      <DemandPanel selected={demandPick} />

      {trends && trends.length === 0 && (
        <div className="empty">
          <p className="empty-title">{bi('No shared words yet', 'لا توجد كلمات مشتركة بعد')}</p>
          <p>{bi("Trends appear once several shops you've looked up launch products with similar names.", 'تظهر الترندات بمجرد أن تطلق عدة متاجر فحصتها منتجات بأسماء متشابهة.')}</p>
          <button className="btn primary" onClick={() => navigate({ view: 'search' })}>
            {bi('Look up more shops', 'فحص المزيد من المتاجر')}
          </button>
        </div>
      )}

      {trends && trends.length > 0 && (() => {
        const maxShops = Math.max(1, ...trends.map((x) => x.shops));
        return (
          <>
            <ol className="trend-list">
              {visibleTrends.shown.map((t, idx) => (
              <li key={t.term} className={`panel trend ${t.rising ? 'panel-accent-emerald' : ''}`}>
                <div className="trend-row">
                  <button className="trend-head" onClick={() => setOpen(open === t.term ? null : t.term)} aria-expanded={open === t.term}>
                    <span className="trend-rank-badge"><bdi dir="ltr">#{idx + 1}</bdi></span>
                    <span className="trend-term">{t.term}</span>
                    {t.rising && <span className="badge-inline">{bi('▲ rising', '▲ صاعد')}</span>}
                    <span className="trend-adoption-wrap" title={lang === 'ar' ? formatCountStoresAr(t.shops) : `${t.shops} shops`}>
                      <span className="trend-adoption-bar" aria-hidden="true">
                        <span className="trend-adoption-fill" style={{ width: `${Math.round((t.shops / maxShops) * 100)}%` }} />
                      </span>
                      <span className="muted small">
                        {lang === 'ar'
                          ? `${formatCountStoresAr(t.shops)} · ${formatCountProductsAr(t.products)}${t.previousShops ? ` · ${t.previousShops} سابقًا` : ''}`
                          : `${t.shops} shops · ${t.products} products${t.previousShops ? ` · ${t.previousShops} before` : ''}`}
                      </span>
                    </span>
                    <span className="spacer" />
                    <span className="muted">{open === t.term ? '▾' : lang === 'ar' ? '◂' : '▸'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setDemandPick((prev) => ({ term: t.term, seq: (prev?.seq ?? 0) + 1 }))}
                  >
                    {bi('Check demand', 'فحص الطلب')}
                  </button>
                </div>
                {open === t.term && (
                  <ul className="trend-examples">
                    {t.examples.map((e) => {
                      const exHref = safeHttpUrl(e.url);
                      const exImg = safeImageUrl(e.imageUrl);
                      return (
                      <li key={e.url}>
                        {exImg ? <img src={exImg} alt="" loading="lazy" /> : <span className="no-img" />}
                        {exHref ? (
                          <a href={exHref} target="_blank" rel="noreferrer noopener">
                            <bdi>{e.title}</bdi>
                          </a>
                        ) : (
                          <bdi>{e.title}</bdi>
                        )}
                        <button className="link-button muted small" onClick={() => navigate({ view: 'shop', domain: e.domain })}>
                          <bdi dir="ltr">{e.domain}</bdi>
                        </button>
                        <span>{e.price !== null ? <bdi dir="ltr">{formatPrice(e.price, e.currency)}</bdi> : ''}</span>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </li>
              ))}
            </ol>
            {visibleTrends.button}
          </>
        );
      })()}
    </main>
  );
}

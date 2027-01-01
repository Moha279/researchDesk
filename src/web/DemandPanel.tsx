import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Heading } from './Help.tsx';
import { api } from './api.ts';
import { safeHttpUrl } from './url.ts';
import { LineChart } from './charts.tsx';
import { CopyButton } from './CopyButton.tsx';
import { shortMonth, timeAgo } from './format.ts';
import {
  demandPrompt,
  STARTER_DEMAND_TERMS,
  trendLinksFor,
  type DemandResult,
  type DemandSummary,
  type WikiSeries,
} from '../shared/demand.ts';
import { useI18n } from './i18n.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import {
  formatCountReportsAr,
  shortMonthAr,
  translateDemandSentenceAr,
} from '../shared/research-ar.ts';

function WikiCard({ label, series }: { label: string; series: WikiSeries }) {
  const { lang, bi } = useI18n();
  const badge =
    series.changePercent === null
      ? null
      : `${series.changePercent > 0 ? '+' : ''}${series.changePercent}%`;
  const sentence = lang === 'ar' ? translateDemandSentenceAr(series) : series.sentence;

  return (
    <div className="panel demand-wiki">
      <div className="panel-head">
        <h3>
          {label}
          {series.article && safeHttpUrl(series.articleUrl) && (
            <>
              {' — '}
              <a href={safeHttpUrl(series.articleUrl)!} target="_blank" rel="noreferrer noopener">
                {series.article} ↗
              </a>
            </>
          )}
        </h3>
        {badge && (
          <span className={`badge-inline ${series.direction === 'rising' ? '' : 'muted-badge'}`}>
            {series.direction === 'rising' ? '▲ ' : series.direction === 'falling' ? '▼ ' : ''}
            <bdi dir="ltr">{badge}</bdi>
          </span>
        )}
      </div>

      {series.points.length > 0 && (
        <div className="chart-stats">
          <div className="chart-stat">
            <span className="tile-label">{bi('12-month views', 'مشاهدات 12 شهرًا')}</span>
            <span className="chart-stat-value">{series.total12m.toLocaleString('en')}</span>
          </div>
          <div className="chart-stat">
            <span className="tile-label">{bi('Latest month', 'آخر شهر')}</span>
            <span className="chart-stat-value">{series.latestMonth.toLocaleString('en')}</span>
          </div>
        </div>
      )}

      {series.points.length >= 2 ? (
        <LineChart
          ariaLabel={lang === 'ar' ? `مشاهدات ${label} خلال 12 شهرًا` : `${label} 12-month pageviews`}
          data={series.points.map((p) => ({ label: lang === 'ar' ? shortMonthAr(p.month) : shortMonth(p.month), value: p.views }))}
        />
      ) : (
        <p className="muted">{sentence}</p>
      )}
      {series.points.length >= 2 && (
        <p className={`insight ${series.direction === 'rising' ? 'good' : series.direction === 'falling' ? 'warn' : ''}`}>
          {sentence}
        </p>
      )}
    </div>
  );
}

export function DemandPanel({ selected }: { selected?: { term: string; seq: number } | null }) {
  const { lang, bi } = useI18n();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<DemandResult | null>(null);
  const [recent, setRecent] = useState<DemandSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [includeGulf, setIncludeGulf] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const reqSeqRef = useRef(0);

  const loadRecent = () => {
    api.demandList().then(setRecent).catch(() => {});
  };

  useEffect(() => {
    loadRecent();
  }, []);

  const run = async (term: string, refresh = false) => {
    const clean = term.trim();
    if (!clean) return;
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api.checkDemand(clean, refresh);
      if (seq !== reqSeqRef.current) return;
      setResult(res);
      loadRecent();
    } catch (e) {
      if (seq !== reqSeqRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!selected) return;
    setQuery(selected.term);
    void run(selected.term);
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.seq]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(query);
  };

  return (
    <section className="panel demand-panel" ref={panelRef}>
      <div className="panel-head">
        <Heading level={2} help="demand-check">
          {bi('Ingredient & niche demand checker', 'فاحص طلب المكوّنات والنيتش')}
        </Heading>
        {result && (
          <div className="toolbar-row">
            <button type="button" className="btn" onClick={() => void run(result.term, true)} disabled={loading}>
              {bi('Refresh', 'تحديث')}
            </button>
            <CopyButton
              label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
              doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
              title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude وتطلب تحليلًا متخصصًا.' : undefined}
              text={() => demandPrompt(result)}
            />
          </div>
        )}
      </div>

      <p className="muted small">
        {bi(
          'Checks 12 months of English & German Wikipedia reader views, US FDA CAERS adverse-event reports, and opens Google / Pinterest Trends for your 6 markets — $0, no API keys needed.',
          'يفحص مشاهدات القرّاء في Wikipedia الإنجليزية والألمانية خلال 12 شهرًا، وبلاغات الأعراض الجانبية في US FDA CAERS، ويفتح Google Trends وPinterest Trends لأسواقك الستة — مجانًا ودون مفاتيح API.',
        )}
      </p>

      <form className="filter-bar" onSubmit={submit}>
        <input
          className="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={bi('e.g. Berberine, Ashwagandha, Hyaluronic acid…', 'مثال: Berberine, Ashwagandha, Hyaluronic acid…')}
          aria-label={bi('Ingredient or topic', 'المكوّن أو الموضوع')}
          maxLength={100}
        />
        <button className="btn primary" disabled={loading || !query.trim()}>
          {loading ? bi('Checking…', 'جارٍ الفحص…') : bi('Check demand', 'فحص الطلب')}
        </button>
      </form>

      <div className="preset-strip" role="group" aria-label={bi('Popular starter ingredients', 'مكوّنات جاهزة للتجربة')} style={{ marginTop: 8 }}>
        <span className="muted small">{bi('Try an ingredient:', 'جرّب مكوّنًا:')}</span>
        {STARTER_DEMAND_TERMS.map((term) => {
          const isMatch =
            result?.term.toLowerCase() === term.toLowerCase() ||
            (loading && query.trim().toLowerCase() === term.toLowerCase());
          return (
            <button
              key={term}
              type="button"
              disabled={loading}
              aria-pressed={isMatch}
              className={`chip-toggle ${isMatch ? 'on' : ''}`}
              onClick={() => {
                setQuery(term);
                void run(term);
              }}
            >
              {term}
            </button>
          );
        })}
      </div>

      {recent.length > 0 && (
        <div className="demand-recent" role="group" aria-label={bi('Recent demand checks', 'آخر فحوص الطلب')}>
          <span className="muted small">{bi('Recent:', 'الأخيرة:')}</span>
          {recent.slice(0, 8).map((r) => {
            const active = result?.term.toLowerCase() === r.term.toLowerCase();
            return (
              <button
                key={r.term}
                type="button"
                disabled={loading}
                aria-pressed={active}
                className={`chip-toggle ${active ? 'on' : ''}`}
                onClick={() => {
                  setQuery(r.term);
                  void run(r.term);
                }}
              >
                {r.term}
                {r.enChangePercent !== null && <> (<bdi dir="ltr">{r.enChangePercent > 0 ? '+' : ''}{r.enChangePercent}%</bdi>)</>}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      {result && (
        <div className="demand-results">
          <div className="two-col">
            <WikiCard label={bi('English Wikipedia', 'Wikipedia الإنجليزية')} series={result.en} />
            <WikiCard label={bi('German Wikipedia', 'Wikipedia الألمانية')} series={result.de} />
          </div>

          <section className="panel demand-fda">
            <Heading level={2} help="demand-fda">
              {bi('FDA adverse-event reports (US CAERS)', 'بلاغات الأعراض الجانبية في FDA (US CAERS)')}
            </Heading>
            {result.fda.status === 'unavailable' ? (
              <p className="muted">{bi('openFDA could not be reached right now.', 'تعذّر الوصول إلى openFDA حاليًا.')}</p>
            ) : (
              <>
                <p>
                  {lang === 'ar' ? (
                    <>
                      <strong>{formatCountReportsAr(result.fda.totalReports ?? 0)}</strong> تطابق «{result.term}» في أسماء المنتجات الغذائية والمكملات.
                    </>
                  ) : (
                    <>
                      <strong>{(result.fda.totalReports ?? 0).toLocaleString('en')}</strong> report
                      {result.fda.totalReports === 1 ? '' : 's'} matching “{result.term}” in food/supplement product names.
                    </>
                  )}
                </p>
                {result.fda.topReactions.length > 0 && (
                  <div className="demand-reactions">
                    <span className="muted small">{bi('Top reported reactions:', 'أكثر الأعراض المُبلَّغ عنها:')}</span>
                    {result.fda.topReactions.map((r) => (
                      <span key={r.term} className="chip">
                        {r.term} ({r.count})
                      </span>
                    ))}
                  </div>
                )}
                <p className="muted small">
                  {lang === 'ar' ? (
                    <>
                      المصدر: openFDA <code dir="ltr">food/event</code> (CC0). وجود بلاغ عرض جانبي لا يثبت أن المكوّن هو سببه.
                    </>
                  ) : (
                    <>
                      Source: openFDA <code>food/event</code> (CC0). An adverse-event report does not prove the ingredient
                      caused the reaction.
                    </>
                  )}
                </p>
              </>
            )}
          </section>

          <div className="demand-markets">
            <span className="muted small">{bi('Search trends by market:', 'ترندات البحث حسب السوق:')}</span>
            {(includeGulf ? trendLinksFor(result.term, { includeGulf: true }) : result.links).map((l) => (
              <span key={l.market} className="demand-market-group">
                <strong>{l.market}</strong>
                {safeHttpUrl(l.googleTrends) && (
                  <a className="chip link-chip" href={safeHttpUrl(l.googleTrends)!} target="_blank" rel="noreferrer noopener">
                    Google Trends ↗
                  </a>
                )}
                {safeHttpUrl(l.pinterestTrends) && (
                  <a className="chip link-chip" href={safeHttpUrl(l.pinterestTrends)!} target="_blank" rel="noreferrer noopener">
                    {bi('Pinterest ↗', 'Pinterest Trends ↗')}
                  </a>
                )}
              </span>
            ))}
            <button
              type="button"
              aria-pressed={includeGulf}
              className={`chip-toggle ${includeGulf ? 'on' : ''}`}
              onClick={() => setIncludeGulf((v) => !v)}
            >
              {includeGulf ? bi('✓ Gulf (SA, AE) shown', '✓ تم إظهار الخليج (SA, AE)') : bi('+ Gulf (SA, AE)', '+ الخليج (SA, AE)')}
            </button>
          </div>

          <p className="muted small">
            {lang === 'ar'
              ? `آخر فحص ${formatRelativeTime(result.checkedAt, 'ar')} (مخزّن مؤقتًا لمدة 24 ساعة).`
              : `Checked ${timeAgo(result.checkedAt)} (cached for 24 hours).`}
          </p>
        </div>
      )}
    </section>
  );
}

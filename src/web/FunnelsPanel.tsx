import { useEffect, useMemo, useRef, useState } from 'react';
import { Heading } from './Help.tsx';
import { useShowAll } from './ShowAll.tsx';
import { TeardownButton } from './TeardownButton.tsx';
import { api } from './api.ts';
import { timeAgo } from './format.ts';
import { safeHttpUrl } from './url.ts';
import { useI18n } from './i18n.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import { FUNNEL_KIND_LABEL_AR } from '../shared/shop-ar.ts';
import { adLibraryLinks } from '../shared/query.ts';
import { FUNNEL_KIND_LABEL, type FunnelKind } from '../shared/funnels.ts';
import type { LookupResult, ShopReport } from '../shared/shop.ts';

type ShopResult = Extract<LookupResult, { kind: 'shop' }>;

export function FunnelsPanel({ report, onUpdated }: { report: ShopReport; onUpdated: (r: ShopResult) => void }) {
  const { lang, bi } = useI18n();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<FunnelKind | 'all'>('all');
  const mountedRef = useRef(true);
  const domainRef = useRef(report.domain);
  domainRef.current = report.domain;
  const f = report.funnels;
  const hasRead = !!f && f.readAt !== '';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const read = async () => {
    const targetDomain = report.domain;
    setReading(true);
    setError(null);
    try {
      const res = await api.readFunnels(targetDomain);
      if (mountedRef.current && domainRef.current === targetDomain && res.kind === 'shop') onUpdated(res);
    } catch (e) {
      if (mountedRef.current && domainRef.current === targetDomain) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && domainRef.current === targetDomain) setReading(false);
    }
  };

  const kinds = useMemo(() => {
    if (!f) return [];
    const seen = new Set<FunnelKind>();
    for (const p of f.pages) seen.add(p.kind);
    return [...seen];
  }, [f]);

  const shown = useMemo(() => {
    if (!f) return [];
    return kindFilter === 'all' ? f.pages : f.pages.filter((p) => p.kind === kindFilter);
  }, [f, kindFilter]);

  const { shown: rows, button } = useShowAll(shown);
  const kindLabel = (k: FunnelKind) => (lang === 'ar' ? FUNNEL_KIND_LABEL_AR[k] : FUNNEL_KIND_LABEL[k]);
  const whenRead = (iso: string) => (lang === 'ar' ? formatRelativeTime(iso, 'ar') : timeAgo(iso));

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="funnels">{bi('Landing pages', 'صفحات الهبوط')}</Heading>
        <button type="button" className="btn" onClick={read} disabled={reading}>
          {reading
            ? bi('Reading sitemap…', 'جارٍ قراءة خريطة الموقع…')
            : hasRead
              ? bi('Read again', 'إعادة القراءة')
              : bi('Read landing pages', 'قراءة صفحات الهبوط')}
        </button>
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      {!f && !reading && (
        <p className="muted">
          {bi(
            'Finds the pages their ads send people to: landing pages, articles, quizzes and special offers that are often not in the menu. They come from the store’s public sitemap.',
            'يعثر على الصفحات التي توجّه إعلاناتهم الزوار إليها: صفحات الهبوط والمقالات والاختبارات التفاعلية والعروض الخاصة التي لا تظهر غالبًا في القائمة، من خريطة الموقع العامة للمتجر.',
          )}
        </p>
      )}
      {f && !hasRead && (
        <>
          {f.lastError && <p className="backup-error">{f.lastError}</p>}
          <p className="muted small">{bi('Not read yet.', 'لم تُقرأ بعد.')}</p>
        </>
      )}

      {hasRead && f && (
        <>
          {f.lastError && <p className="backup-error">{f.lastError}</p>}
          {!f.sitemapFound ? (
            <p className="muted">{bi('No public sitemap was found for this store.', 'لم يُعثر على خريطة موقع عامة لهذا المتجر.')}</p>
          ) : f.pages.length === 0 ? (
            <p className="muted">
              {lang === 'ar' ? (
                <>
                  لم يُعثر على صفحات هبوط في خريطة الموقع
                  {f.standardCount ? ` (تم تخطّي ${f.standardCount} صفحة قياسية مثل ${f.standardExamples.join(', ')})` : ''}.
                </>
              ) : (
                <>
                  No landing pages found in the sitemap
                  {f.standardCount ? ` (${f.standardCount} standard pages like ${f.standardExamples.join(', ')} skipped)` : ''}.
                </>
              )}
            </p>
          ) : (
            <>
              {kinds.length > 1 && (
                <div className="filter-bar">
                  <button
                    type="button"
                    aria-pressed={kindFilter === 'all'}
                    className={`chip-toggle ${kindFilter === 'all' ? 'on' : ''}`}
                    onClick={() => setKindFilter('all')}
                  >
                    {bi(`All (${f.pages.length})`, `الكل (${f.pages.length})`)}
                  </button>
                  {kinds.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kindFilter === k}
                      className={`chip-toggle ${kindFilter === k ? 'on' : ''}`}
                      onClick={() => setKindFilter(k)}
                    >
                      {kindLabel(k)} ({f.pages.filter((p) => p.kind === k).length})
                    </button>
                  ))}
                </div>
              )}

              <div className="table-wrap">
                <table className="offers">
                  <thead>
                    <tr>
                      <th>{bi('Type', 'النوع')}</th>
                      <th>{bi('Page', 'الصفحة')}</th>
                      <th>{bi('Updated', 'آخر تحديث')}</th>
                      <th>{bi('Tools', 'الأدوات')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const pageHref = safeHttpUrl(p.url);
                      const metaHref = safeHttpUrl(adLibraryLinks(`${report.domain}/pages/${p.slug}`, report.domain).meta);
                      return (
                      <tr key={p.url}>
                        <td>
                          <span className="offer-badge">{kindLabel(p.kind)}</span>
                        </td>
                        <td>
                          {pageHref ? (
                            <a href={pageHref} target="_blank" rel="noreferrer noopener">
                              <bdi>{p.title}</bdi>
                            </a>
                          ) : (
                            <bdi>{p.title}</bdi>
                          )}
                          <div className="muted small">
                            <bdi dir="ltr">/pages/{p.slug}</bdi>
                          </div>
                        </td>
                        <td className="muted small">{p.lastmod ? <bdi dir="ltr">{p.lastmod}</bdi> : '—'}</td>
                        <td className="funnel-actions">
                          <TeardownButton url={p.url} />
                          {metaHref && (
                          <a
                            className="btn ghost small"
                            href={metaHref}
                            target="_blank"
                            rel="noreferrer noopener"
                            title={bi(
                              'Search Meta Ad Library for ads linking to this page',
                              'ابحث في مكتبة إعلانات Meta عن الإعلانات المرتبطة بهذه الصفحة',
                            )}
                          >
                            {bi('Meta Ads ↗', 'إعلانات Meta ↗')}
                          </a>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {button}
            </>
          )}
          <p className="muted small">
            {lang === 'ar' ? (
              <>
                قُرئت {whenRead(f.readAt)}
                {f.standardCount ? ` · تم تخطّي ${f.standardCount} صفحة قياسية (${f.standardExamples.join(', ')})` : ''}.
              </>
            ) : (
              <>
                Read {whenRead(f.readAt)}
                {f.standardCount ? ` · skipped ${f.standardCount} standard pages (${f.standardExamples.join(', ')})` : ''}.
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}

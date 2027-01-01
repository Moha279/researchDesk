import { Heading } from './Help.tsx';
import { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { safeHttpUrl } from './url.ts';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import { localizeHistoryMessage } from '../shared/shop-ar.ts';
import type { HistoryResult } from '../shared/shop.ts';

export function HistoryPanel({ domain }: { domain: string }) {
  const { lang, bi } = useI18n();
  const [history, setHistory] = useState<HistoryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const domainRef = useRef(domain);
  domainRef.current = domain;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .history(domain)
      .then((res) => {
        if (!cancelled) setHistory(res);
      })
      .catch(() => {
        if (!cancelled) setHistory(null);
      });
    return () => {
      cancelled = true;
    };
  }, [domain]);

  const load = async () => {
    const targetDomain = domain;
    setLoading(true);
    setError(null);
    try {
      const res = await api.loadHistory(targetDomain);
      if (mountedRef.current && domainRef.current === targetDomain) setHistory(res);
    } catch (e) {
      if (mountedRef.current && domainRef.current === targetDomain) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && domainRef.current === targetDomain) setLoading(false);
    }
  };

  const rows = history?.snapshots ?? [];
  const { shown, button } = useShowAll([...rows].reverse());
  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="history">{bi('Homepage history', 'سجل الصفحة الرئيسية')}</Heading>
        <button type="button" className="btn" onClick={load} disabled={loading}>
          {loading
            ? bi('Reading up to 24 archived months…', 'جارٍ قراءة حتى 24 شهرًا مؤرشَفًا…')
            : rows.length
              ? bi('Check for newer months', 'تحقّق من الأشهر الأحدث')
              : bi('Load history', 'تحميل السجل')}
        </button>
      </div>
      <p className="muted small">
        {bi(
          'One saved copy of their homepage per month, for up to 24 months, from the free Internet Archive. It shows how their message and offers changed. Old prices are not saved.',
          'نسخة محفوظة واحدة من الصفحة الرئيسية لكل شهر، حتى 24 شهرًا، من Internet Archive المجاني. توضّح كيف تطوّرت رسالتهم وعروضهم. الأسعار القديمة غير محفوظة.',
        )}
      </p>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {history?.message && <p className="muted">{localizeHistoryMessage(history.message, lang)}</p>}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="offers history">
            <thead>
              <tr>
                <th>{bi('Month', 'الشهر')}</th>
                <th>{bi('Page title', 'عنوان الصفحة')}</th>
                <th>{bi('Main headline', 'العنوان الرئيسي')}</th>
                <th>{bi('Offers on the page', 'العروض في الصفحة')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.timestamp}>
                  <td className="nowrap"><bdi dir="ltr">{s.date}</bdi></td>
                  <td>{s.title ?? '—'}</td>
                  <td>{s.headline ?? '—'}</td>
                  <td>
                    {s.phrases.length === 0
                      ? '—'
                      : s.phrases.map((p) => (
                          <span
                            key={p}
                            className={`chip ${s.newPhrases.includes(p) ? 'new-phrase' : ''}`}
                            title={s.newPhrases.includes(p) ? bi('New this month', 'جديد هذا الشهر') : undefined}
                          >
                            {s.newPhrases.includes(p) ? bi('New: ', 'جديد: ') : ''}
                            {p}
                          </span>
                        ))}
                  </td>
                  <td>
                    {safeHttpUrl(s.archiveUrl) ? (
                      <a href={safeHttpUrl(s.archiveUrl)!} target="_blank" rel="noreferrer noopener" className="nowrap">
                        {bi('View ↗', 'عرض ↗')}
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {button}
        </div>
      )}
    </section>
  );
}

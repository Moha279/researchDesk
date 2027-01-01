import { Heading } from './Help.tsx';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { safeImageUrl } from './url.ts';
import { AdLibraryButtons } from './AdLibraryButtons.tsx';
import { CompareButton } from './CompareButton.tsx';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import { usePlaybookProgress } from './StepTrail.tsx';
import {
  formatProductsCount,
  formatRelativeTime,
  formatShopsCount,
  type TranslationKey,
} from '../shared/i18n.ts';
import { portfolioPulse } from '../shared/insights.ts';
import { domainFromQuery, STARTER_SEARCH_QUERIES } from '../shared/query.ts';
import { isWideAvatarLogo, type LookupResult, type ShopSummary } from '../shared/shop.ts';

export function SearchView({
  onStartTour,
  tourDone = false,
  suppressAutoFocus = false,
}: {
  onStartTour?: () => void;
  tourDone?: boolean;
  suppressAutoFocus?: boolean;
}) {
  const { lang, t } = useI18n();
  const { nextMove } = usePlaybookProgress();
  const [text, setText] = useState('');
  const [nameResult, setNameResult] = useState<Extract<LookupResult, { kind: 'name' }> | null>(null);
  const [recent, setRecent] = useState<ShopSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    api
      .shops()
      .then(setRecent)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const runSearch = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query || busy) {
      if (!query) inputRef.current?.focus();
      return;
    }
    setError(null);
    setNameResult(null);
    const domain = domainFromQuery(query);
    if (domain) {
      navigate({ view: 'shop', domain });
      return;
    }
    const seq = ++reqSeqRef.current;
    setBusy(true);
    try {
      const result = await api.lookup(query);
      if (seq !== reqSeqRef.current) return;
      if (result.kind === 'name') setNameResult(result);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (seq === reqSeqRef.current) setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(text);
  };

  const pulse = portfolioPulse(recent);
  const nextMoveTitle = nextMove.allDone
    ? t('search.allDoneTitle')
    : t(`playbook.stage.${nextMove.step}` as TranslationKey);
  const nextMoveAction = nextMove.allDone
    ? t('search.next.doneAction')
    : t(`search.next.action.${nextMove.step}` as TranslationKey);

  return (
    <main className="main search-page">
      <section className="search-hero-card">
        <div data-tour="search-help">
          <Heading level={1} help="search-page">{t('search.title')}</Heading>
        </div>
        <p className="muted">
          {t('search.subtitle')}
        </p>
        <form className="search-form" onSubmit={submit} role="search">
          <input
            ref={inputRef}
            autoFocus={!suppressAutoFocus}
            value={text}
            onChange={(e) => {
              reqSeqRef.current += 1;
              setBusy(false);
              setText(e.target.value);
              setNameResult(null);
            }}
            placeholder={t('search.placeholder')}
            aria-label={t('search.ariaInput')}
          />
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? t('search.searching') : t('search.submit')}
          </button>
        </form>
        <div className="preset-strip" role="group" aria-label={t('search.tryAd')}>
          <span className="muted small">{t('search.tryAd')}</span>
          {STARTER_SEARCH_QUERIES.map((q) => {
            const active =
              nameResult?.query.toLowerCase() === q.toLowerCase() ||
              (busy && text.trim().toLowerCase() === q.toLowerCase());
            return (
              <button
                key={q}
                type="button"
                disabled={busy}
                aria-pressed={active}
                className={`chip-toggle ${active ? 'on' : ''}`}
                onClick={() => {
                  setText(q);
                  void runSearch(q);
                }}
              >
                {q}
              </button>
            );
          })}
        </div>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
      </section>

      <section className="next-move-line" data-tour="next-step" aria-label={t('search.nextStepAria')}>
        <p className="next-move-text">
          <span className="muted">{t('search.nextStepLine', { done: nextMove.doneCount, total: nextMove.totalCount })}</span>{' '}
          <strong>{nextMoveTitle}</strong>
          {' · '}
          <a href={nextMove.primaryHref} className="next-move-link">
            <span className="next-move-link-text">{nextMoveAction}</span>
            <span className="dir-flip" aria-hidden="true">→</span>
          </a>
        </p>
        {onStartTour && (
          <button type="button" className="btn ghost small" onClick={onStartTour}>
            {tourDone ? t('search.tourReplay') : t('search.tourStart')}
          </button>
        )}
      </section>

      {nameResult && (
        <section className="panel">
          <Heading level={2} help="search-ads">{t('search.adsFor', { query: nameResult.query })}</Heading>
          <p className="muted">{t('search.adsHint')}</p>
          <AdLibraryButtons links={nameResult.links} />
          {nameResult.matches.length > 0 && (
            <>
              <h3>{t('search.shopsBefore')}</h3>
              <ShopList shops={nameResult.matches} />
            </>
          )}
          <p className="hint">{t('search.knowWebsite')}</p>
        </section>
      )}

      {recent.length > 0 && (
        <section className="panel">
          <div className="panel-head">
            <Heading level={2} help="recent-shops">{t('search.recentShops')}</Heading>
            <a href="#/shops" className="link-button">
              {t('search.seeAll')} <span className="dir-flip" aria-hidden="true">→</span>
            </a>
          </div>
          <p className="muted small search-summary-line">
            {t('search.summaryLine', {
              shops: formatShopsCount(pulse.totalShops, lang),
              tracked: pulse.trackedCount,
              ranked: pulse.rankedCount,
              products: formatProductsCount(pulse.totalProducts, lang),
            })}
          </p>
          <ShopList shops={recent} />
        </section>
      )}
    </main>
  );
}

function ShopAvatar({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  const safeUrl = safeImageUrl(imageUrl);
  const [useLetter, setUseLetter] = useState(!safeUrl);
  useEffect(() => {
    setUseLetter(!safeUrl);
  }, [safeUrl]);

  const letter = (name.trim().slice(0, 1) || '?').toUpperCase();
  if (!safeUrl || useLetter) {
    return <span className="shop-avatar">{letter}</span>;
  }
  return (
    <span className="shop-avatar has-img">
      <img
        src={safeUrl}
        alt=""
        loading="lazy"
        onError={() => setUseLetter(true)}
        onLoad={(e) => {
          if (isWideAvatarLogo(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)) {
            setUseLetter(true);
          }
        }}
      />
    </span>
  );
}

function ShopList({ shops }: { shops: ShopSummary[] }) {
  const { lang, t } = useI18n();
  const { shown, button } = useShowAll(shops, 10);
  return (
    <>
      <ul className="shop-list">
        {shown.map((s) => (
          <li key={s.domain}>
            <button type="button" className="shop-row" onClick={() => navigate({ view: 'shop', domain: s.domain })}>
              <ShopAvatar name={s.name} imageUrl={s.imageUrl} />
              <span className="shop-row-main">
                <strong className="link-button"><bdi>{s.name}</bdi></strong>
                <span className="muted"><bdi dir="ltr">{s.domain}</bdi></span>
              </span>
              <span className="shop-row-stat">
                {s.productCount ? formatProductsCount(s.productCount, lang) : '—'}
              </span>
              <span className="shop-row-stat">
                {s.latestRank ? (
                  <>
                    {t('search.rankLabel')} <bdi dir="ltr">#{s.latestRank.toLocaleString('en')}</bdi>
                  </>
                ) : (
                  t('search.noRank')
                )}
              </span>
              <span className="shop-row-stat muted">{formatRelativeTime(s.checkedAt, lang)}</span>
              {s.tracked && <span className="badge-inline">{t('search.tracked')}</span>}
            </button>
            <CompareButton domain={s.domain} small />
          </li>
        ))}
      </ul>
      {button}
    </>
  );
}

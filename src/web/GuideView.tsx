import { useMemo, useState } from 'react';
import { Heading } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import type { TranslationKey } from '../shared/i18n.ts';
import {
  BRAND_MASTERY_RULES,
  filterBrandRules,
  filterHelpEntries,
  GUIDE_STEPS,
  HELP,
  HELP_PAGES,
  type HelpId,
  type HelpPage,
  type HelpText,
} from '../shared/help.ts';
import {
  BRAND_RULES_AR,
  GUIDE_STEP_LINKS_AR,
  HELP_AR,
  HELP_PAGE_AR,
} from '../shared/help-ar.ts';

const helpEntries = Object.entries(HELP) as [HelpId, HelpText][];
const texts = helpEntries.map(([, h]) => h);
const ACTIVE_HELP_PAGES = HELP_PAGES.filter((p) => texts.some((h) => h.page === p));
const idByTitle = new Map<string, HelpId>(helpEntries.map(([id, h]) => [h.title + h.what, id]));

/** How it works: beginner launch guide, key numbers cheat sheet, and searchable help glossary. */
export function GuideView({ onStartTour }: { onStartTour?: () => void }) {
  const { lang, t } = useI18n();
  const isAr = lang === 'ar';
  const [query, setQuery] = useState('');
  const [pageFilter, setPageFilter] = useState<HelpPage | 'ALL'>('ALL');
  const [showSteps, setShowSteps] = useState(true);
  const [openPages, setOpenPages] = useState<Set<HelpPage>>(() => new Set());
  const isFiltered = query.trim().length > 0 || pageFilter !== 'ALL';
  const togglePage = (page: HelpPage) => {
    if (isFiltered) return;
    setOpenPages((prev) => {
      const next = new Set(prev);
      if (next.has(page)) next.delete(page);
      else next.add(page);
      return next;
    });
  };
  const matchedRules = useMemo(() => {
    const base = filterBrandRules(BRAND_MASTERY_RULES, query);
    if (!isAr || !query.trim()) return base;
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const seen = new Set(base.map((r) => r.id));
    const arMatches = BRAND_MASTERY_RULES.filter((r) => {
      if (seen.has(r.id)) return true;
      const ar = BRAND_RULES_AR[r.id];
      const hay = [
        r.step, r.title, r.rule, r.actionLabel,
        ar?.step ?? '', ar?.title ?? '', ar?.rule ?? '', ar?.actionLabel ?? '',
      ].join(' ').toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
    return arMatches;
  }, [query, isAr]);
  const matchedHelp = useMemo(() => {
    const scoped = pageFilter === 'ALL' ? helpEntries : helpEntries.filter(([, h]) => h.page === pageFilter);
    if (!isAr || !query.trim()) return filterHelpEntries(texts, query, pageFilter);
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return scoped
      .filter(([id, h]) => {
        const ar = HELP_AR[id];
        const pageLabel = h.page === 'all' ? 'everywhere' : h.page;
        const pageAr = HELP_PAGE_AR[h.page] ?? '';
        const hay = [
          h.title, h.what, ...h.read, h.tip ?? '', pageLabel,
          ar?.title ?? '', ar?.what ?? '', ...(ar?.read ?? []), ar?.tip ?? '', pageAr,
        ].join(' ').toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .map(([, h]) => h);
  }, [query, pageFilter, isAr]);
  const showEmpty = matchedHelp.length === 0 && (pageFilter !== 'ALL' || matchedRules.length === 0);

  const resetFilter = () => {
    setQuery('');
    setPageFilter('ALL');
  };

  return (
    <main className="main guide">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="guide" className="title">
            {t('guide.title')}
          </Heading>
          {onStartTour && (
            <button type="button" className="btn ghost small" onClick={onStartTour}>
              {t('guide.startTour')}
            </button>
          )}
          <a className="btn primary small" href="#/playbook">
            {t('guide.openPlaybook')} <span className="dir-flip" aria-hidden="true">→</span>
          </a>
        </div>
        <p className="muted small">
          {t('guide.subtitle')}
        </p>
      </header>

      <section className="panel guide-quickstart" aria-label={t('guide.startHere')}>
        <p className="guide-quickstart-text">
          {t('guide.quickstartText')}
        </p>
        <div className="guide-legend-grid">
          <div className="guide-legend-card">
            <span className="guide-icon-chip indigo" aria-hidden="true">i</span>
            <div>
              <strong>{t('guide.legend.infoTitle')}</strong>
              <p className="muted small">{t('guide.legend.infoDesc')}</p>
              <p className="muted small">
                <mark className="guide-mark good">{t('guide.legend.markGood')}</mark> · <mark className="guide-mark warn">{t('guide.legend.markWarn')}</mark> · <mark className="guide-mark bad">{t('guide.legend.markBad')}</mark>
              </p>
            </div>
          </div>
          <div className="guide-legend-card">
            <span className="guide-icon-chip emerald" aria-hidden="true"><bdi dir="ltr">1→7</bdi></span>
            <div>
              <strong>{t('guide.legend.barTitle')}</strong>
              <p className="muted small">{t('guide.legend.barDesc')}</p>
            </div>
          </div>
        </div>
      </section>

      {!isFiltered && (
        <section className="panel" aria-label={t('guide.stepsTitle')}>
          <div className="panel-head">
            <h3 className="guide-finder-title">{t('guide.stepsTitle')}</h3>
            <button
              type="button"
              className="btn ghost small"
              aria-expanded={showSteps}
              onClick={() => setShowSteps((v) => !v)}
            >
              {showSteps ? `${t('guide.collapseSteps')} ▴` : `${t('guide.showSteps')} ▾`}
            </button>
          </div>
          {showSteps && (
            <ol className="guide-steps" style={{ marginTop: 12, marginBottom: 0 }}>
              {GUIDE_STEPS.map((step, idx) => (
                <li key={step.title} className="guide-step-card">
                  <div className="guide-step-head">
                    <span className="guide-step-badge">{t('common.step', { step: idx + 1 })}</span>
                    <strong>{t(`guide.step.${idx + 1}.title` as TranslationKey)}</strong>
                  </div>
                  <p className="small">{t(`guide.step.${idx + 1}.text` as TranslationKey)}</p>
                  <div className="guide-links">
                    {step.links.map((l) => (
                      <a key={l.href} className="btn ghost small" href={l.href}>
                        {isAr ? (GUIDE_STEP_LINKS_AR[l.label] ?? l.label) : l.label} <span className="dir-flip" aria-hidden="true">→</span>
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section className="panel" aria-label={t('guide.rulesTitle')}>
        <div className="panel-head">
          <h3 className="guide-finder-title">{t('guide.rulesTitle')}</h3>
          <span className="muted small">
            {pageFilter === 'ALL'
              ? `${matchedRules.length === 1 ? t('guide.rulesCountOne') : t('guide.rulesCountMany', { count: matchedRules.length })} · `
              : ''}
            {matchedHelp.length === 1
              ? t('guide.helpCountOne', { shown: matchedHelp.length, total: texts.length })
              : t('guide.helpCountMany', { shown: matchedHelp.length, total: texts.length })}
          </span>
        </div>

        <div className="toolbar-row filters" style={{ marginTop: 10 }}>
          <input
            type="search"
            className="guide-search-input"
            aria-label={t('guide.searchAria')}
            placeholder={t('guide.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label={t('guide.filterAria')}
            value={pageFilter}
            onChange={(e) => setPageFilter(e.target.value as HelpPage | 'ALL')}
          >
            <option value="ALL">{t('guide.allPages')}</option>
            {ACTIVE_HELP_PAGES.map((page) => (
              <option key={page} value={page}>
                {page === 'all' ? t('guide.everywhere') : isAr ? HELP_PAGE_AR[page] : page}
              </option>
            ))}
          </select>
          {isFiltered && (
            <button type="button" className="btn ghost small" onClick={resetFilter}>
              {t('common.reset')}
            </button>
          )}
        </div>

        {pageFilter === 'ALL' && matchedRules.length > 0 && (
          <div className="rules-cheat-grid">
            {matchedRules.map((r) => {
              const ar = isAr ? BRAND_RULES_AR[r.id] : undefined;
              return (
                <div key={r.id} className="rule-cheat-card">
                  <div>
                    <span className="rule-step muted small">{ar?.step ?? r.step}</span>
                    <div className="rule-cheat-title">{ar?.title ?? r.title}</div>
                    <p className="muted small" style={{ margin: '4px 0 0' }}>{ar?.rule ?? r.rule}</p>
                  </div>
                  <div>
                    <a className="btn ghost small" href={r.href}>
                      {ar?.actionLabel ?? r.actionLabel} <span className="dir-flip" aria-hidden="true">→</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showEmpty ? (
        <section className="panel">
          <p className="muted">
            {t('guide.noMatches')}
          </p>
          <button type="button" className="btn ghost small" onClick={resetFilter}>
            {t('guide.resetFilter')}
          </button>
        </section>
      ) : (
        HELP_PAGES.map((page) => {
          const list = matchedHelp.filter((h) => h.page === page);
          if (!list.length) return null;
          const expanded = isFiltered || openPages.has(page);
          return (
            <section key={page} className={`panel guide-page ${expanded ? 'open' : 'collapsed'}`}>
              <button
                type="button"
                className="guide-accordion-btn"
                aria-expanded={expanded}
                onClick={() => togglePage(page)}
              >
                <span className="guide-accordion-title">{page === 'all' ? t('guide.everywhere') : isAr ? HELP_PAGE_AR[page] : page}</span>
                <span className="muted small">
                  {list.length === 1 ? t('guide.topicOne') : t('guide.topics', { count: list.length })} {expanded ? '▴' : '▾'}
                </span>
              </button>
              {expanded && (
                <dl>
                  {list.map((h) => {
                    const id = idByTitle.get(h.title + h.what);
                    const localized = isAr && id ? HELP_AR[id] : h;
                    return (
                      <div key={h.title + h.what} className="guide-topic-card">
                        <dt>{localized.title}</dt>
                        <dd>
                          <p>{localized.what}</p>
                          <ul>
                            {localized.read.map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                          {localized.tip && (
                            <p className="guide-tip-box small">
                              <strong>{t('guide.tip')}</strong> <bdi>{localized.tip}</bdi>
                            </p>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </section>
          );
        })
      )}

      {!isFiltered && (
        <section className="panel" aria-label={t('guide.aiTitle')}>
          <div className="panel-head">
            <h3 className="guide-finder-title">{t('guide.aiTitle')}</h3>
            <a className="btn ghost small" href="#/settings/ai">
              {t('guide.aiLink')} <span className="dir-flip" aria-hidden="true">→</span>
            </a>
          </div>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            {t('guide.aiSentence')}
          </p>
        </section>
      )}
    </main>
  );
}

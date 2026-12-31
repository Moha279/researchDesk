import { useMemo } from 'react';
import { CopyButton } from './CopyButton.tsx';
import { Heading, Help } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import type { TranslationKey } from '../shared/i18n.ts';
import {
  buildLaunchAuditPrompt,
  buildLaunchBriefMarkdown,
  evaluateLaunchReadiness,
} from '../shared/launch-brief.ts';
import {
  buildPlaybookStages,
  countryAdLibraryLinks,
  GULF_MARKETS,
  MARKET_PROFILES,
  recommendEntryPath,
  recommendMarket,
  WEST_MARKETS,
  type GulfMarketCode,
  type LaunchMarketCode,
  type WestMarketCode,
} from '../shared/market-card.ts';
import {
  getMarketProfile,
  localizeEntryPath,
  localizeMarketRecommendation,
  localizePlaybookStages,
  localizeReadinessReport,
} from '../shared/playbook-ar.ts';
import { STARTER_SEARCH_QUERIES } from '../shared/query.ts';
import type { PlaybookState } from '../shared/remembered-shapes.ts';

export interface PlaybookRoadmapTabProps {
  state: PlaybookState;
  setState: (next: PlaybookState) => void;
  rec: ReturnType<typeof recommendMarket>;
  noneFits: boolean;
  setNoneFits: (next: boolean) => void;
  marketAnswered: boolean;
  activeMarket: LaunchMarketCode;
  entryPath: ReturnType<typeof recommendEntryPath>;
  stages: ReturnType<typeof buildPlaybookStages>;
  countsLoaded: boolean;
  openStages: Set<number>;
  onToggleStageOpen: (step: number) => void;
  onToggleStage: (step: number) => void;
  onLockMarket: (market: LaunchMarketCode) => void;
  showEntryPath: boolean;
  onToggleEntryPath: () => void;
  showGates: boolean;
  onToggleGates: () => void;
  readinessInput: Parameters<typeof evaluateLaunchReadiness>[0];
  readiness: ReturnType<typeof evaluateLaunchReadiness>;
  onOpenGate: (gate: ReturnType<typeof evaluateLaunchReadiness>['gates'][number]) => void;
}

/** Playbook roadmap tab: 7-stage accordion with Market Card wizard, entry path, and launch readiness. */
export function PlaybookRoadmapTab({
  state,
  setState,
  rec,
  noneFits,
  setNoneFits,
  marketAnswered,
  activeMarket,
  entryPath,
  stages,
  countsLoaded,
  openStages,
  onToggleStageOpen,
  onToggleStage,
  onLockMarket,
  showEntryPath,
  onToggleEntryPath,
  showGates,
  onToggleGates,
  readinessInput,
  readiness,
  onOpenGate,
}: PlaybookRoadmapTabProps) {
  const { lang, t, bi } = useI18n();

  const activeProfile = getMarketProfile(activeMarket, lang);
  const localizedRec = useMemo(
    () => localizeMarketRecommendation(rec, state.answers, lang),
    [rec, state.answers, lang],
  );
  const localizedEntryPath = useMemo(
    () => localizeEntryPath(entryPath, activeMarket, lang),
    [entryPath, activeMarket, lang],
  );
  const localizedStages = useMemo(
    () =>
      localizePlaybookStages(
        stages,
        {
          lockedMarket: state.lockedMarket,
          ...readinessInput.counts,
        },
        lang,
      ),
    [stages, state.lockedMarket, readinessInput.counts, lang],
  );
  const localizedReadiness = useMemo(
    () => localizeReadinessReport(readiness, readinessInput, lang),
    [readiness, readinessInput, lang],
  );
  const adLinks = useMemo(() => countryAdLibraryLinks(state.keyword), [state.keyword]);
  const openGates = localizedReadiness.gates.filter((g) =>
    localizedReadiness.verdict === 'stop' ? g.status === 'fail' : g.status === 'warn',
  );

  const setAnswers = (patch: Partial<PlaybookState['answers']>) => {
    setNoneFits(false);
    setState({ ...state, answers: { ...state.answers, ...patch } });
  };

  const setGate = (key: keyof PlaybookState['answers']['usUkGates'], value: boolean) =>
    setState({
      ...state,
      answers: {
        ...state.answers,
        usUkGates: { ...state.answers.usUkGates, [key]: value },
      },
    });

  const downloadBrief = () => {
    const md = buildLaunchBriefMarkdown(readinessInput, readiness);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `brand-launch-brief-${readiness.dateIso}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Step 1 is answered right in the list: four questions, then one suggested country and one button. */
  const marketStep = (
    <>
      {state.lockedMarket ? (
        <div className="toolbar-row">
          <button type="button" className="btn small" onClick={() => setState({ ...state, lockedMarket: null })}>
            {t('playbook.market.change')}
          </button>
          <Help id="market-card" />
        </div>
      ) : (
        <>
          <div className="market-questions">
            <div className="market-q-card">
              <label className="check">
                <input
                  type="checkbox"
                  checked={state.answers.livesInWestWithBank}
                  onChange={(e) => setAnswers({ livesInWestWithBank: e.target.checked })}
                />
                {t('playbook.market.q1')}
              </label>
              {state.answers.livesInWestWithBank && (
                <div className="market-q-sub">
                  <label className="small">
                    {bi('Country:', 'البلد:')}{' '}
                    <select
                      value={state.answers.westCountry}
                      onChange={(e) => setAnswers({ westCountry: e.target.value as WestMarketCode })}
                    >
                      {WEST_MARKETS.map((c) => (
                        <option key={c} value={c}>
                          {getMarketProfile(c, lang).name} ({c})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check small">
                    <input
                      type="checkbox"
                      checked={state.answers.preferSimplerGulfTax}
                      onChange={(e) => setAnswers({ preferSimplerGulfTax: e.target.checked })}
                    />
                    {bi('Start in the Gulf first, to skip Western tax setup', 'ابدأ في الخليج أولًا لتجاوز إعداد الضرائب الغربية')}
                  </label>
                </div>
              )}
            </div>

            <div className="market-q-card">
              <label className="check">
                <input
                  type="checkbox"
                  checked={state.answers.livesInGulfWithOwnership}
                  onChange={(e) => setAnswers({ livesInGulfWithOwnership: e.target.checked })}
                />
                {t('playbook.market.q2')}
              </label>
              {state.answers.livesInGulfWithOwnership && (
                <div className="market-q-sub">
                  <label className="small">
                    {bi('Gulf country:', 'دولة الخليج:')}{' '}
                    <select
                      value={state.answers.gulfCountry}
                      onChange={(e) => setAnswers({ gulfCountry: e.target.value as GulfMarketCode })}
                    >
                      {GULF_MARKETS.map((c) => (
                        <option key={c} value={c}>
                          {getMarketProfile(c, lang).name} ({c})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>

            <div className="market-q-card">
              <label className="check">
                <input
                  type="checkbox"
                  checked={state.answers.hasUaeEntity}
                  onChange={(e) => setAnswers({ hasUaeEntity: e.target.checked })}
                />
                {t('playbook.market.q3')}
              </label>
            </div>

            <div className={`market-q-card ${state.answers.wantsUsOrUk ? 'wide' : ''}`}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={state.answers.wantsUsOrUk}
                  onChange={(e) => setAnswers({ wantsUsOrUk: e.target.checked })}
                />
                {t('playbook.market.q4')}
              </label>
              {state.answers.wantsUsOrUk && (
                <div className="market-q-sub">
                  <div className="segmented" role="tablist" aria-label={bi('US or UK target', 'السوق المستهدف: أمريكا أو بريطانيا')}>
                    {(['US', 'UK'] as const).map((target) => (
                      <button
                        key={target}
                        type="button"
                        role="tab"
                        aria-selected={state.answers.usUkTarget === target}
                        className={state.answers.usUkTarget === target ? 'active' : ''}
                        onClick={() => setAnswers({ usUkTarget: target })}
                      >
                        {lang === 'ar' ? (target === 'US' ? 'أمريكا' : 'بريطانيا') : target}
                      </button>
                    ))}
                  </div>
                  <p className="muted small">
                    {bi(
                      'All 4 must be true. If one is missing, start in the suggested Gulf country first.',
                      'يجب تحقق الشروط الأربعة كلها. إن نقص واحد منها فابدأ في دولة الخليج المقترحة أولًا.',
                    )}
                  </p>
                  <div className="market-gates">
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={state.answers.usUkGates.strongEnglish}
                        onChange={(e) => setGate('strongEnglish', e.target.checked)}
                      />
                      {bi('I write strong English for ads and support', 'أكتب إنجليزية قوية للإعلانات وخدمة العملاء')}
                    </label>
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={state.answers.usUkGates.entityAndProcessor}
                        onChange={(e) => setGate('entityAndProcessor', e.target.checked)}
                      />
                      {bi('I have a US or UK company and payment account', 'لدي شركة وحساب دفع في أمريكا أو بريطانيا')}
                    </label>
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={state.answers.usUkGates.highAdBudget}
                        onChange={(e) => setGate('highAdBudget', e.target.checked)}
                      />
                      {bi(
                        'I have a larger ad budget (about $13–$16 per 1,000 views, plus fees)',
                        'لدي ميزانية إعلانات أكبر (حوالي $13–$16 لكل 1,000 ظهور مع الرسوم)',
                      )}
                    </label>
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={state.answers.usUkGates.subscriptionOrUsNeed}
                        onChange={(e) => setGate('subscriptionOrUsNeed', e.target.checked)}
                      />
                      {bi(
                        'I sell a subscription, or something only the US needs',
                        'أبيع باشتراك شهري، أو منتجًا يخص السوق الأمريكي وحده',
                      )}
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="market-q-card">
              <label className="check">
                <input
                  type="checkbox"
                  checked={noneFits}
                  onChange={(e) => {
                    setAnswers({ livesInWestWithBank: false, livesInGulfWithOwnership: false, hasUaeEntity: false, wantsUsOrUk: false });
                    setNoneFits(e.target.checked);
                  }}
                />
                {t('playbook.market.none')}
              </label>
            </div>
          </div>
          {marketAnswered && (
            <div className="market-result">
              <p>
                <strong>{t('playbook.market.suggested', { name: localizedRec.profile.name })}</strong> <Help id="market-card" />
                <br />
                <span className="muted">{localizedRec.reason}</span>
              </p>
              <button
                type="button"
                className="btn primary"
                onClick={() => onLockMarket(rec.market)}
              >
                {t('playbook.market.lockBtn', { name: localizedRec.profile.name })}
              </button>
            </div>
          )}
        </>
      )}
      {(state.lockedMarket || marketAnswered) && (
        <>
          <dl className="market-facts">
            <div>
              <dt>{t('playbook.market.stat.competition')}</dt>
              <dd>{activeProfile.shopifyStoresRef}</dd>
            </div>
            <div>
              <dt>{t('playbook.market.stat.cpm')}</dt>
              <dd>
                {lang === 'ar' ? (
                  <>
                    <bdi dir="ltr">{activeProfile.avgCpmRef.replace(' CPM', '')}</bdi> لكل 1,000 ظهور · جمارك {activeProfile.importDuty}
                  </>
                ) : (
                  `${activeProfile.avgCpmRef.replace(' CPM', '')} per 1,000 ad views · duty ${activeProfile.importDuty}`
                )}
              </dd>
            </div>
            <div>
              <dt>{t('playbook.market.stat.gateways')}</dt>
              <dd>
                {lang === 'ar' ? (
                  <bdi dir="ltr">{activeProfile.gateways.join(' · ')}</bdi>
                ) : (
                  activeProfile.gateways.join(' · ')
                )}
              </dd>
            </div>
          </dl>
          <p className="muted small">{state.lockedMarket ? activeProfile.modelNote : localizedRec.expansionNote}</p>
        </>
      )}
    </>
  );

  return (
    <>
      <section className="panel">
        <Heading level={2} help="playbook-stages">
          {t('playbook.stages.title')}
        </Heading>
        <ol className="playbook-stages">
          {localizedStages.map((s) => {
            const isOpen = openStages.has(s.step);
            const stageTitle = t(`playbook.stage.${s.step}` as TranslationKey);
            return (
              <li key={s.step} id={`step-${s.step}`} className={`playbook-stage status-${s.status}`}>
                <div className="playbook-stage-row">
                  <input
                    type="checkbox"
                    checked={s.status === 'done'}
                    disabled={s.autoDone}
                    title={s.autoDone ? t('playbook.stages.autoDone') : undefined}
                    aria-label={`${t('common.step', { step: s.step })}: ${stageTitle}`}
                    onChange={() => onToggleStage(s.step)}
                  />
                  <button
                    type="button"
                    className="playbook-stage-toggle"
                    aria-expanded={isOpen}
                    onClick={() => onToggleStageOpen(s.step)}
                  >
                    <span className="playbook-stage-title">
                      {s.step}. {stageTitle}
                      {!isOpen && s.hint && countsLoaded && (
                        <span className="playbook-stage-hint">{t(s.hint.key, { value: s.hint.value })}</span>
                      )}
                    </span>
                    <span className="playbook-stage-status">
                      {s.status === 'done'
                        ? t('common.done')
                        : s.status === 'next'
                          ? t('playbook.stages.now')
                          : t('playbook.stages.todo')}
                    </span>
                    <span className="playbook-stage-open">
                      {isOpen ? `${t('common.collapse')} ▴` : `${t('common.open')} ▾`}
                    </span>
                  </button>
                </div>
                {isOpen && (
                  <div className="playbook-stage-body">
                    <p>
                      {s.step === 1
                        ? state.lockedMarket
                          ? t('playbook.market.locked', {
                              country: `${getMarketProfile(state.lockedMarket, lang).name} (${state.lockedMarket})`,
                            })
                          : t('playbook.market.intro')
                        : s.progressText}
                    </p>
                    {s.step === 1 ? (
                      marketStep
                    ) : (
                      <div className="toolbar-row">
                        {s.links.map((l, idx) => (
                          <a
                            key={l.href + l.label}
                            className={`btn ${idx === 0 && s.status === 'next' ? 'primary' : idx === 0 ? '' : 'ghost'} small`}
                            href={l.href}
                          >
                            {l.label}
                          </a>
                        ))}
                        {s.status !== 'done' && (
                          <button type="button" className="btn ghost small" onClick={() => onToggleStage(s.step)}>
                            ✓ {t('playbook.stages.markDone')}
                          </button>
                        )}
                      </div>
                    )}
                    <p className="muted small">
                      <strong>{t('playbook.stages.passRule')}</strong> <bdi>{s.rule}</bdi>
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel">
        <div className="panel-head">
          <Heading level={2} help="entry-path">
            {t('playbook.entry.title')}
          </Heading>
          <button
            type="button"
            className="btn ghost small"
            aria-expanded={showEntryPath}
            onClick={onToggleEntryPath}
          >
            {showEntryPath ? `${t('common.collapse')} ▴` : `${t('common.open')} ▾`}
          </button>
        </div>
        <p className={showEntryPath ? '' : 'muted'}>{localizedEntryPath.headline}</p>
        {showEntryPath && (
          <>
            <div className="filter-bar">
              <div className="segmented" role="group" aria-label={bi('Budget tier', 'مستوى الميزانية')}>
                <button
                  type="button"
                  aria-pressed={state.budgetTier === 'lean'}
                  className={state.budgetTier === 'lean' ? 'active' : ''}
                  onClick={() => setState({ ...state, budgetTier: 'lean' })}
                >
                  {bi('Small budget', 'ميزانية صغيرة')}
                </button>
                <button
                  type="button"
                  aria-pressed={state.budgetTier === 'funded'}
                  className={state.budgetTier === 'funded' ? 'active' : ''}
                  onClick={() => setState({ ...state, budgetTier: 'funded' })}
                >
                  {bi('Funded ($10k+ a month)', 'ميزانية مموّلة ($10k+ شهريًا)')}
                </button>
              </div>
              <div className="segmented" role="group" aria-label={bi('Experience level', 'مستوى الخبرة')}>
                <button
                  type="button"
                  aria-pressed={state.experience === 'beginner'}
                  className={state.experience === 'beginner' ? 'active' : ''}
                  onClick={() => setState({ ...state, experience: 'beginner' })}
                >
                  {bi('Beginner', 'مبتدئ')}
                </button>
                <button
                  type="button"
                  aria-pressed={state.experience === 'experienced'}
                  className={state.experience === 'experienced' ? 'active' : ''}
                  onClick={() => setState({ ...state, experience: 'experienced' })}
                >
                  {bi('Experienced', 'صاحب خبرة')}
                </button>
              </div>
            </div>

            <p>{localizedEntryPath.summary}</p>
            <ul className="playbook-bullets">
              {localizedEntryPath.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
            <p className="muted small">
              <strong>{bi('Stay safe:', 'للبقاء آمنًا:')}</strong> {localizedEntryPath.warning}
            </p>

            <div className="filter-bar">
              <input
                className="search"
                value={state.keyword}
                onChange={(e) => setState({ ...state, keyword: e.target.value })}
                placeholder={bi(
                  'Product or ingredient keyword (e.g. ceylon cinnamon, magnesium)',
                  'اسم منتج أو مكوّن (مثل: ceylon cinnamon أو magnesium)',
                )}
                aria-label={bi('Keyword for country Meta Ad Library check', 'كلمة البحث لمقارنة مكتبة إعلانات Meta حسب البلد')}
                maxLength={120}
              />
            </div>
            <div className="preset-strip" role="group" aria-label={bi('Try an ad-density keyword', 'جرّب كلمة لفحص كثافة الإعلانات')}>
              <span className="muted small">{bi('Try a keyword:', 'جرّب كلمة:')}</span>
              {STARTER_SEARCH_QUERIES.map((q) => {
                const active = state.keyword.trim().toLowerCase() === q.toLowerCase();
                return (
                  <button
                    key={q}
                    type="button"
                    aria-pressed={active}
                    className={`chip-toggle ${active ? 'on' : ''}`}
                    onClick={() => setState({ ...state, keyword: q })}
                  >
                    {q}
                  </button>
                );
              })}
            </div>
            <div className="demand-markets">
              <span className="muted small">{bi('Compare active ads by country:', 'قارن الإعلانات النشطة حسب البلد:')}</span>
              {adLinks.map((l) => (
                <a
                  key={l.market}
                  className={`chip link-chip ${(state.lockedMarket || marketAnswered) && l.market === activeMarket ? 'active-market' : ''}`}
                  href={l.metaAdsUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {lang === 'ar' ? (
                    <>
                      <bdi dir="ltr">{l.market} Meta Ads</bdi> ↗
                    </>
                  ) : (
                    `${l.market} Meta Ads ↗`
                  )}
                </a>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <Heading level={2} help="launch-readiness">
            {t('playbook.readiness.title')}
          </Heading>
          <button
            type="button"
            className="btn ghost small"
            aria-expanded={showGates}
            onClick={onToggleGates}
          >
            {showGates ? `${t('playbook.readiness.hideGates')} ▴` : `${t('playbook.readiness.showGates')} ▾`}
          </button>
        </div>
        <p>{t(`playbook.readiness.${localizedReadiness.verdict}`)}</p>
        {!showGates && openGates.length > 0 && (
          <ul className="readiness-open">
            {openGates.map((gate) => (
              <li key={gate.id}>
                <strong>{gate.title}.</strong> <span className="muted">{gate.summary}</span>
              </li>
            ))}
          </ul>
        )}
        {showGates && (
          <>
            <div className="readiness-grid">
              {localizedReadiness.gates.map((gate) => (
                <div key={gate.id} className="readiness-gate">
                  <div className="readiness-gate-head">
                    <strong>{gate.title}</strong>
                    <span className={`guard-pill ${gate.status === 'pass' ? 'good' : gate.status === 'fail' ? 'bad' : 'warn'}`}>
                      {gate.status === 'pass'
                        ? bi('Good', 'جيد')
                        : gate.status === 'fail'
                          ? bi('Fix first', 'أصلحه أولًا')
                          : bi('To do', 'قيد التنفيذ')}
                    </span>
                  </div>
                  <p className="small">{gate.summary}</p>
                  <p className="small muted">
                    <strong>{t('playbook.stages.passRule')}</strong> <bdi>{gate.rule}</bdi>
                  </p>
                  <button type="button" className="link-button" onClick={() => onOpenGate(gate)}>
                    {gate.actionLabel}
                  </button>
                </div>
              ))}
            </div>
            <p className="muted">{t('playbook.readiness.score', { score: localizedReadiness.score })}</p>
            <div className="toolbar-row">
              <button type="button" className="btn small" onClick={downloadBrief}>
                {t('playbook.readiness.download')}
              </button>
              <CopyButton
                label={t('playbook.readiness.audit')}
                doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
                className="btn small"
                text={() => buildLaunchAuditPrompt(readinessInput, readiness)}
              />
            </div>
          </>
        )}
      </section>
    </>
  );
}

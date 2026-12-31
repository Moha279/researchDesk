import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api.ts';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { useShowAll } from './ShowAll.tsx';
import { NumberInput } from './NumberInput.tsx';
import { OfferLabPanel } from './OfferLabPanel.tsx';
import { PageTabs } from './PageTabs.tsx';
import { useRemembered } from './remembered.ts';
import { hrefFor, navigate, type ToolsTab } from './route.ts';
import { useI18n } from './i18n.tsx';
import { claimWhy } from '../shared/claims-ar.ts';
import {
  localizeCreativeBottleneck,
  localizeGoogleRedLineLabel,
  localizeGoogleRoasNote,
  localizeHeroPresetLabel,
  localizeHeroResult,
  localizeHeroVerdict,
  localizeMetaPresetLabel,
  localizeMetaVerdict,
  localizePacedSummary,
  localizeProductFormLabel,
  localizeScriptTemplateLabel,
  teardownStaticNote,
} from '../shared/tools-ar.ts';
import {
  DEFAULT_HERO_CANDIDATE,
  evaluateHeroCandidate,
  formatHeroScorecardMarkdown,
  HERO_CANDIDATE_PRESETS,
  PRODUCT_FORMS,
  rankHeroCandidates,
  sameHeroCandidate,
  type HeroCandidateInput,
  type ProductForm,
} from '../shared/product-gate.ts';
import {
  DEFAULT_SCRIPT_TEXT,
  formatShotlistMarkdown,
  paceScript,
  SCRIPT_TEMPLATES,
  spellOutNumbersInScript,
  type PacerMode,
} from '../shared/script-pacer.ts';
import {
  auditGoogleShopping,
  DEFAULT_GOOGLE_SHOPPING_INPUT,
  DEFAULT_META_ADSET_INPUT,
  DEFAULT_SEARCH_TERMS,
  diagnoseCreativeBottleneck,
  diagnoseMetaAdSet,
  GOOGLE_MERCHANT_RED_LINES,
  googleActionPlanText,
  META_DIAGNOSTIC_PRESETS,
  metaActionPlanText,
  metaColumnsSetupText,
  type GoogleShoppingInput,
  type MetaAdSetInput,
} from '../shared/ads-doctor.ts';
import { googleSearchAuditPrompt } from '../shared/claude-export.ts';
import {
  restoreAdsDoctorState,
  restoreHeroActiveId,
  restoreHeroCandidatesState,
  restoreScriptPacerState,
  type AdsDoctorState,
  type HeroCandidateEntry,
  type ScriptPacerState,
} from '../shared/remembered-shapes.ts';
import { type TeardownSummary } from '../shared/teardown.ts';

const DEFAULT_CANDIDATES: HeroCandidateEntry[] = [
  { id: 'c1', candidate: { ...DEFAULT_HERO_CANDIDATE } },
];

const DEFAULT_PACER_STATE: ScriptPacerState = {
  mode: 'vsl',
  text: DEFAULT_SCRIPT_TEXT,
};

const DEFAULT_ADS_DOCTOR_STATE: AdsDoctorState = {
  platform: 'meta',
  meta: DEFAULT_META_ADSET_INPUT,
  google: DEFAULT_GOOGLE_SHOPPING_INPUT,
  searchTerms: DEFAULT_SEARCH_TERMS,
};

const sameMetaInput = (a: MetaAdSetInput, b: MetaAdSetInput) =>
  a.spend === b.spend &&
  a.breakEvenCpp === b.breakEvenCpp &&
  a.purchases === b.purchases &&
  a.addToCarts === b.addToCarts &&
  a.linkCtrPercent === b.linkCtrPercent &&
  a.linkCpc === b.linkCpc &&
  a.hookRatePercent === b.hookRatePercent &&
  a.frequency === b.frequency &&
  a.daysRunning === b.daysRunning;

/** Product tools: sequential Hero Product Validator + Page Teardown + Script Pacer + Ads Doctor. */
export function ProductToolsView({ initialTab = 'teardown' }: { initialTab?: ToolsTab }) {
  const { lang, bi } = useI18n();
  const [tab, setTab] = useState<ToolsTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const pickTab = (next: ToolsTab) => {
    setTab(next);
    navigate({ view: 'tools', tab: next });
  };
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<TeardownSummary[] | null>(null);
  const [candidates, setCandidates] = useRemembered<HeroCandidateEntry[]>(
    'hero-candidates',
    DEFAULT_CANDIDATES,
    restoreHeroCandidatesState,
  );
  const [activeId, setActiveId] = useRemembered<string>('hero-active-id', 'c1', restoreHeroActiveId);
  const [pacer, setPacer] = useRemembered<ScriptPacerState>(
    'script-pacer',
    DEFAULT_PACER_STATE,
    restoreScriptPacerState,
  );
  const [ads, setAds] = useRemembered<AdsDoctorState>(
    'ads-doctor',
    DEFAULT_ADS_DOCTOR_STATE,
    restoreAdsDoctorState,
  );

  useEffect(() => {
    api.teardowns().then(setList, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const t = await api.teardown(url.trim());
      navigate({ view: 'teardown', id: t.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  const activeEntry = candidates.find((c) => c.id === activeId) ?? candidates[0] ?? DEFAULT_CANDIDATES[0];
  const updateCandidate = <K extends keyof HeroCandidateInput>(key: K, value: HeroCandidateInput[K]) => {
    setCandidates(
      candidates.map((row) =>
        row.id === activeEntry.id ? { ...row, candidate: { ...row.candidate, [key]: value } } : row,
      ),
    );
  };
  const addCandidate = () => {
    if (candidates.length >= 12) return;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `c-${crypto.randomUUID().slice(0, 8)}`
        : `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: HeroCandidateEntry = {
      id,
      candidate: { ...DEFAULT_HERO_CANDIDATE, name: bi(`Idea ${candidates.length + 1}`, `فكرة ${candidates.length + 1}`) },
    };
    setCandidates([...candidates, next]);
    setActiveId(id);
  };
  const removeCandidate = (id: string) => {
    if (candidates.length <= 1) return;
    const next = candidates.filter((c) => c.id !== id);
    setCandidates(next);
    if ((activeId === id || activeEntry.id === id) && next[0]) setActiveId(next[0].id);
  };

  const evaluated = candidates.map((row) => ({
    row,
    res: evaluateHeroCandidate(row.candidate),
  }));
  const activeRes = evaluated.find((e) => e.row.id === activeEntry.id)?.res ?? evaluateHeroCandidate(activeEntry.candidate);
  const localizedActiveRes = localizeHeroResult(activeEntry.candidate, activeRes, lang);
  const rankedCandidates = candidates.length >= 2 ? rankHeroCandidates(candidates) : [];
  const visibleEvaluated = useShowAll(evaluated, 10);
  const visibleRankedCandidates = useShowAll(rankedCandidates, 10);
  const visibleTeardowns = useShowAll(list ?? [], 10);
  const applyPreset = (candidate: HeroCandidateInput) =>
    setCandidates(candidates.map((row) => (row.id === activeEntry.id ? { ...row, candidate: { ...candidate } } : row)));

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="tools-page" className="title">{bi('Product tools', 'أدوات المنتج')}</Heading>
        </div>
        <PageTabs
          label={bi('Product tools', 'أدوات المنتج')}
          tabs={[
            ['teardown', bi('Check a page', 'فحص صفحة')],
            ['validator', bi('Check a product', 'فحص فكرة منتج')],
            ['margins', bi('Plan prices', 'تخطيط الأسعار')],
            ['pacer', bi('Time a script', 'توقيت النص')],
            ['ads-doctor', bi('Check ads', 'فحص الإعلانات')],
          ]}
          value={tab}
          onChange={pickTab}
        />
      </header>

      {tab === 'margins' ? (
        <OfferLabPanel />
      ) : tab === 'pacer' ? (
        <ScriptPacerPanel
          mode={pacer.mode}
          setMode={(mode) => setPacer({ ...pacer, mode })}
          text={pacer.text}
          setText={(text) => setPacer({ ...pacer, text })}
          onSelectTemplate={(mode, text) => setPacer({ mode, text })}
        />
      ) : tab === 'ads-doctor' ? (
        <AdsDoctorPanel
          platform={ads.platform}
          setPlatform={(platform) => setAds({ ...ads, platform })}
          metaInput={ads.meta}
          setMetaInput={(meta) => setAds({ ...ads, meta })}
          googleInput={ads.google}
          setGoogleInput={(google) => setAds({ ...ads, google })}
          searchTerms={ads.searchTerms}
          setSearchTerms={(searchTerms) => setAds({ ...ads, searchTerms })}
        />
      ) : tab === 'validator' ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <Heading level={2} help="hero-validator">{bi('Check a product', 'فحص فكرة منتج')}</Heading>
            </div>
            <div className="toolbar-row">
              <span className={`guard-pill ${activeRes.verdict === 'pass' ? 'good' : activeRes.verdict === 'warn' ? 'warn' : 'bad'}`}>
                {localizeHeroVerdict(activeRes.verdict, lang)} · {activeRes.score}/100
              </span>
              {activeRes.geoArbitrage && (
                <span className="guard-pill info">
                  {bi(
                    `US ${activeEntry.candidate.usSharePercent}% · Room in other countries`,
                    `حصة US ${activeEntry.candidate.usSharePercent}% · فرصة في دول أخرى`,
                  )}
                </span>
              )}
              <CopyButton
                label={bi('Copy summary (.md)', 'نسخ الملخص (.md)')}
                doneLabel={bi('Copied summary', 'تم نسخ الملخص')}
                className="btn small"
                text={() => formatHeroScorecardMarkdown(candidates)}
              />
              <button type="button" className="btn small" onClick={addCandidate} disabled={candidates.length >= 12}>
                {bi(`+ Add idea (${candidates.length}/12)`, `+ أضف فكرة (${candidates.length}/12)`)}
              </button>
            </div>
          </div>

          <div className="preset-strip" role="group" aria-label={bi('Load example products', 'تحميل أمثلة منتجات')}>
            <span className="muted small">{bi('Examples:', 'أمثلة:')}</span>
            {HERO_CANDIDATE_PRESETS.map((p) => {
              const isMatch = sameHeroCandidate(activeEntry.candidate, p.candidate);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isMatch}
                  className={`chip-toggle ${isMatch ? 'on' : ''}`}
                  onClick={() => applyPreset(p.candidate)}
                >
                  {localizeHeroPresetLabel(p.id, p.label, lang)}
                </button>
              );
            })}
          </div>

          <div className="filter-bar" role="group" aria-label={bi('Saved product ideas', 'أفكار المنتجات المحفوظة')}>
            <span className="muted small">{bi('Your ideas:', 'أفكارك:')}</span>
            {visibleEvaluated.shown.map(({ row, res }) => (
              <button
                key={row.id}
                type="button"
                aria-pressed={row.id === activeEntry.id}
                className={`chip-toggle ${row.id === activeEntry.id ? 'on' : ''}`}
                onClick={() => setActiveId(row.id)}
              >
                {res.verdict === 'pass' ? '✓' : res.verdict === 'warn' ? '!' : '✗'} {row.candidate.name.trim() || bi('(unnamed)', '(بدون اسم)')} ({res.score})
              </button>
            ))}
            {visibleEvaluated.button}
          </div>

          <div className="margin-inputs">
            <label className="margin-field wide">
              <span className="muted small">{bi('Product idea', 'فكرة المنتج')}</span>
              <input
                type="text"
                maxLength={120}
                value={activeEntry.candidate.name}
                onChange={(e) => updateCandidate('name', e.target.value)}
              />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Product form', 'شكل المنتج')}</span>
              <select
                value={activeEntry.candidate.form}
                onChange={(e) => updateCandidate('form', e.target.value as ProductForm)}
              >
                {PRODUCT_FORMS.map((f) => (
                  <option key={f.id} value={f.id}>{localizeProductFormLabel(f.id, f.label, lang)}</option>
                ))}
              </select>
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Refill cycle (days)', 'دورة إعادة الشراء (أيام)')}</span>
              <NumberInput min={0} max={365} integer value={activeEntry.candidate.cycleDays} onChange={(v) => updateCandidate('cycleDays', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Active ingredients', 'المكونات الفعّالة')}</span>
              <NumberInput min={0} max={50} integer value={activeEntry.candidate.ingredientCount} onChange={(v) => updateCandidate('ingredientCount', v)} />
            </label>
            <label className="margin-field wide">
              <span className="muted small">{bi('How crowded the market is (1–5)', 'مدى ازدحام السوق (1–5)')}</span>
              <select
                value={activeEntry.candidate.sophisticationLevel}
                onChange={(e) => updateCandidate('sophisticationLevel', Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                <option value={1}>{bi('1 — Brand new (buyers need explaining)', '1 — جديد تمامًا (يحتاج لشرح مكثف)')}</option>
                <option value={2}>{bi('2 — Bigger promise (good spot)', '2 — وعد أكبر (موقع جيد)')}</option>
                <option value={3}>{bi('3 — New way it works (best spot)', '3 — آلية عمل جديدة (أفضل موقع)')}</option>
                <option value={4}>{bi('4 — Stronger proof or dose (good)', '4 — إثبات أو جرعة أقوى (جيد)')}</option>
                <option value={5}>{bi('5 — Very crowded / tired buyers', '5 — مزدحم جدًا / مشترون متعبون')}</option>
              </select>
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Active Meta ads', 'إعلانات Meta النشطة')}</span>
              <NumberInput min={0} max={50000} integer value={activeEntry.candidate.metaAdsCount} onChange={(v) => updateCandidate('metaAdsCount', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Average review score (★)', 'متوسط التقييم (★)')}</span>
              <NumberInput min={0} max={5} value={activeEntry.candidate.amazonRating} onChange={(v) => updateCandidate('amazonRating', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('US share of competitors (%)', 'حصة US من المنافسين (%)')}</span>
              <NumberInput min={0} max={100} integer value={activeEntry.candidate.usSharePercent} onChange={(v) => updateCandidate('usSharePercent', v)} />
            </label>
          </div>

          <div className="toolbar-row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <label className="check-label">
              <input
                type="checkbox"
                checked={activeEntry.candidate.nonSeasonal}
                onChange={(e) => updateCandidate('nonSeasonal', e.target.checked)}
              />
              {bi('Year-round problem (not seasonal)', 'مشكلة طوال العام (غير موسمية)')}
            </label>
            {candidates.length > 1 && (
              <button type="button" className="btn ghost danger" onClick={() => removeCandidate(activeEntry.id)}>
                {bi('Remove idea', 'إزالة الفكرة')}
              </button>
            )}
          </div>

          <label className="margin-field" style={{ marginTop: 10 }}>
            <span className="muted small">{bi('Test your headline or promise for words ads ban', 'اختبر العنوان أو الوعد بحثًا عن كلمات محظورة إعلانيًا')}</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={activeEntry.candidate.copyAndClaims}
              onChange={(e) => updateCandidate('copyAndClaims', e.target.value)}
              placeholder={bi(
                'Paste your planned headline or claim to scan for GLP-1, hormone, detox, or medical traps...',
                'الصق العنوان أو الادعاء المخطط لفحص فخاخ GLP-1 والهرمونات وإزالة السموم والعبارات الطبية...',
              )}
            />
          </label>

          <p className={`insight-banner ${activeRes.verdict === 'fail' ? 'bad' : activeRes.verdict === 'warn' ? 'warn' : ''}`} style={{ marginTop: 12 }}>
            <strong>{bi('Verdict:', 'النتيجة:')}</strong> {localizedActiveRes.summary}
          </p>

          {activeRes.blockedClaims.length > 0 && (
            <ul className="teardown-list" style={{ marginTop: 8 }}>
              {activeRes.blockedClaims.map((hit) => (
                <li key={hit.rule.id}>
                  <span className={`claim ${hit.rule.level}`}>
                    {hit.rule.level === 'red' ? bi('AD BAN RISK', 'خطر حظر إعلاني') : bi('NEEDS PROOF', 'يحتاج إلى إثبات')}
                  </span>{' '}
                  <strong>"<bdi dir="ltr">{hit.match}</bdi>"</strong> — {claimWhy(hit.rule, lang)}
                </li>
              ))}
            </ul>
          )}

          <div className="product-checks-grid" style={{ marginTop: 12 }}>
            {localizedActiveRes.checks.map((ch) => (
              <div key={ch.id} className={`pdp-block-card status-${ch.status === 'pass' ? 'found' : ch.status === 'warn' ? 'maybe' : 'missing'}`}>
                <div className="pdp-block-head">
                  <span className="status-icon">{ch.status === 'pass' ? '✓' : ch.status === 'warn' ? '!' : '✗'}</span>
                  <strong>{ch.label}</strong>
                </div>
                <p className="muted small">{ch.detail}</p>
              </div>
            ))}
          </div>

          {rankedCandidates.length >= 2 && (
            <div style={{ marginTop: 14 }}>
              <h3 className="small" style={{ margin: '0 0 6px' }}>{bi(`Ideas ranked (${rankedCandidates.length})`, `ترتيب الأفكار (${rankedCandidates.length})`)}</h3>
              <div className="table-wrap">
                <table className="compare" aria-label={bi('Ranked product ideas comparison', 'مقارنة ترتيب أفكار المنتجات')}>
                  <thead>
                    <tr>
                      <th>{bi('Rank', 'الترتيب')}</th>
                      <th>{bi('Idea', 'الفكرة')}</th>
                      <th>{bi('Result', 'الحكم')}</th>
                      <th>{bi('Score', 'النقاط')}</th>
                      <th>{bi('Cycle', 'الدورة')}</th>
                      <th>{bi('Ingredients', 'المكونات')}</th>
                      <th>{bi('Meta ads', 'إعلانات Meta')}</th>
                      <th>{bi('US share', 'حصة US')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRankedCandidates.shown.map((r) => (
                      <tr key={r.id}>
                        <td>#{r.rank}</td>
                        <td>
                          <button
                            type="button"
                            className={`chip-toggle ${r.id === activeEntry.id ? 'on' : ''}`}
                            aria-pressed={r.id === activeEntry.id}
                            style={{ whiteSpace: 'nowrap', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}
                            onClick={() => setActiveId(r.id)}
                          >
                            {r.candidate.name.trim() || bi('(unnamed)', '(بدون اسم)')}
                          </button>
                        </td>
                        <td>
                          <span className={`guard-pill ${r.result.verdict === 'pass' ? 'good' : r.result.verdict === 'warn' ? 'warn' : 'bad'}`}>
                            {localizeHeroVerdict(r.result.verdict, lang)}
                          </span>
                        </td>
                        <td>{r.result.score}/100</td>
                        <td>{bi(`${r.candidate.cycleDays}d`, `${r.candidate.cycleDays}ي`)}</td>
                        <td>{r.candidate.ingredientCount}</td>
                        <td>{r.candidate.metaAdsCount}</td>
                        <td>{r.candidate.usSharePercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {visibleRankedCandidates.button}
            </div>
          )}
        </section>
      ) : (
        <>
          <section className="panel">
            <Heading level={2} help="teardown-tool">{bi('Check a page', 'فحص صفحة')}</Heading>
            <form onSubmit={submit} className="search-form">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={bi(
                  'Paste any product or landing page URL, e.g. https://brand.com/products/chews',
                  'الصق رابط أي صفحة منتج أو صفحة هبوط، مثل https://brand.com/products/chews',
                )}
                aria-label={bi('Product or landing page URL', 'رابط صفحة المنتج أو صفحة الهبوط')}
                required
              />
              <button type="submit" disabled={busy || !url.trim()}>
                {busy ? bi('Reading page…', 'جارٍ قراءة الصفحة…') : bi('Check page', 'فحص الصفحة')}
              </button>
            </form>
            <p className="muted small">{teardownStaticNote(lang)}</p>
            {error && (
              <div className="alert" role="alert">
                {error}
              </div>
            )}
          </section>

          <section className="panel">
            <Heading level={2} help="recent-teardowns">{bi('Recent page checks', 'أحدث فحوص الصفحات')}</Heading>
            {list === null ? (
              <p className="muted small">{bi('Loading…', 'جارٍ التحميل…')}</p>
            ) : list.length === 0 ? (
              <p className="muted">{bi('No page checks yet — paste a link above or check a product from a shop page.', 'لا توجد فحوص صفحات بعد — الصق رابطًا أعلاه أو افحص منتجًا من صفحة أي متجر.')}</p>
            ) : (
              <div className="table-wrap">
                <table className="compare">
                  <thead>
                    <tr>
                      <th>{bi('Product', 'المنتج')}</th>
                      <th>{bi('Store', 'المتجر')}</th>
                      <th>{bi('Score', 'النقاط')}</th>
                      <th>{bi('Read', 'تاريخ القراءة')}</th>
                    </tr>
                  </thead>
                  <tbody>
                {visibleTeardowns.shown.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <a href={hrefFor({ view: 'teardown', id: t.id })}>{t.title ?? t.url}</a>
                        </td>
                        <td><bdi dir="ltr">{t.domain}</bdi></td>
                        <td>{t.score} / 100</td>
                        <td>{new Date(t.readAt).toLocaleDateString('en-GB')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleTeardowns.button}
              </div>
            )}
          </section>

          <section className="panel">
            <Heading level={2} help="inside-page">{bi("What's inside", 'المكونات')}</Heading>
            <p className="muted small">{bi("Ingredients, materials and specs of each niche's main products, side by side.", 'المكونات والخامات ومواصفات المنتجات الرئيسية لكل نيتش جنبًا إلى جنب.')}</p>
            <a className="btn" href="#/inside">
              {bi("Open What's inside →", 'فتح المكونات ←')}
            </a>
          </section>
        </>
      )}
    </main>
  );
}

function ScriptPacerPanel({
  mode,
  setMode,
  text,
  setText,
  onSelectTemplate,
}: {
  mode: PacerMode;
  setMode: (m: PacerMode) => void;
  text: string;
  setText: (s: string) => void;
  onSelectTemplate: (mode: PacerMode, text: string) => void;
}) {
  const { lang, bi } = useI18n();
  const paced = paceScript(text, mode);
  const visibleBeats = useShowAll(paced.beats, 10);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <Heading level={2} help="script-pacer">{bi('Time a script', 'توقيت النص')}</Heading>
        </div>
        <div className="toolbar-row">
          <div className="segmented" role="group" aria-label={bi('Clip timing mode', 'وضع توقيت المقاطع')}>
            <button
              type="button"
              aria-pressed={mode === 'vsl'}
              className={mode === 'vsl' ? 'active' : ''}
              onClick={() => setMode('vsl')}
            >
              {bi('Short video cuts (≤5s)', 'مقاطع فيديو قصيرة (≤5ث)')}
            </button>
            <button
              type="button"
              aria-pressed={mode === 'kling'}
              className={mode === 'kling' ? 'active' : ''}
              onClick={() => setMode('kling')}
            >
              {bi('AI video clips (≤10s)', 'مقاطع فيديو AI (≤10ث)')}
            </button>
          </div>
          <CopyButton
            label={bi('Copy shotlist', 'نسخ قائمة المشاهد')}
            doneLabel={bi('Copied shotlist', 'تم نسخ القائمة')}
            className="btn small"
            text={() => formatShotlistMarkdown(paced)}
          />
        </div>
      </div>

      <div className="preset-strip" role="group" aria-label={bi('Starter script templates', 'قوالب نصوص جاهزة')}>
        <span className="muted small">{bi('Starter scripts:', 'نصوص جاهزة:')}</span>
        {SCRIPT_TEMPLATES.map((tpl) => {
          const isMatch = text === tpl.text && mode === tpl.mode;
          return (
            <button
              key={tpl.id}
              type="button"
              aria-pressed={isMatch}
              className={`chip-toggle ${isMatch ? 'on' : ''}`}
              onClick={() => onSelectTemplate(tpl.mode, tpl.text)}
            >
              {localizeScriptTemplateLabel(tpl.id, tpl.label, lang)}
            </button>
          );
        })}
      </div>

      <label className="margin-field">
        <span className="muted small">{bi('Paste your script (1 line per visual clip / scene beat)', 'الصق النص الإعلاني (سطر واحد لكل مقطع أو مشهد)')}</span>
        <textarea rows={6} maxLength={12_000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>

      <div className="guardrail-pills" style={{ marginTop: 10 }}>
        <span className="guard-pill info">
          {bi(
            `${paced.totalWords} words · ~${paced.totalSeconds}s total`,
            `${paced.totalWords} كلمة · ~${paced.totalSeconds}ث إجماليًا`,
          )}
        </span>
        <span className={`guard-pill ${paced.unspelledNumbers.length > 0 ? 'warn' : 'good'}`}>
          {paced.unspelledNumbers.length > 0
            ? bi(
                `Digits found (${paced.unspelledNumbers.join(', ')}) — write as words`,
                `وُجدت أرقام (${paced.unspelledNumbers.join(', ')}) — اكتبها بالكلمات`,
              )
            : bi('Numbers ready for voiceover', 'الأرقام جاهزة للتعليق الصوتي')}
        </span>
        <span className={`guard-pill ${paced.claims.length > 0 ? 'bad' : 'good'}`}>
          {paced.claims.length > 0
            ? bi(`${paced.claims.length} risky claim warning(s)`, `${paced.claims.length} تحذير ادعاءات خطرة`)
            : bi('No risky claim words', 'لا توجد عبارات خطرة')}
        </span>
        {paced.unspelledNumbers.length > 0 && (
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              const converted = spellOutNumbersInScript(text);
              if (converted.replacements > 0) setText(converted.text);
            }}
          >
            {bi('Convert digits → words', 'تحويل الأرقام إلى كلمات')}
          </button>
        )}
      </div>

      <p className="insight-banner" style={{ marginTop: 10 }}>
        <strong>{bi('Timing:', 'التوقيت:')}</strong> {localizePacedSummary(paced, lang)}
      </p>

      {paced.claims.length > 0 && (
        <ul className="teardown-list" style={{ marginTop: 8 }}>
          {paced.claims.map((c) => (
            <li key={c.rule.id}>
              <span className={`claim ${c.rule.level}`}>
                {c.rule.level === 'red' ? bi('RED', 'أحمر') : bi('AMBER', 'أصفر')}
              </span>{' '}
              <strong>"<bdi dir="ltr">{c.match}</bdi>"</strong> — {claimWhy(c.rule, lang)}
            </li>
          ))}
        </ul>
      )}

      {paced.beats.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="compare">
            <thead>
              <tr>
                <th>#</th>
                <th>{bi('Scene beat', 'المشهد')}</th>
                <th>{bi('Words', 'الكلمات')}</th>
                <th>{bi('Est. duration', 'المدة التقديرية')}</th>
                <th>{bi('Cut status', 'حالة المقطع')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleBeats.shown.map((b) => (
                <tr key={b.index}>
                  <td>{b.index}</td>
                  <td>{b.text}</td>
                  <td>{b.words}</td>
                  <td>
                    {bi(
                      `${b.seconds}s (${b.startSeconds.toFixed(1)}–${b.endSeconds.toFixed(1)}s)`,
                      `${b.seconds}ث (${b.startSeconds.toFixed(1)}–${b.endSeconds.toFixed(1)}ث)`,
                    )}
                  </td>
                  <td>
                    <span className={`guard-pill ${b.tooLong ? 'warn' : 'good'}`}>
                      {b.tooLong
                        ? bi(`Split (> ${paced.maxBeatSeconds}s)`, `قسّم (> ${paced.maxBeatSeconds}ث)`)
                        : bi('Fits cut', 'مناسب')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
            {visibleBeats.button}
        </div>
      )}
    </section>
  );
}

function AdsDoctorPanel({
  platform,
  setPlatform,
  metaInput,
  setMetaInput,
  googleInput,
  setGoogleInput,
  searchTerms,
  setSearchTerms,
}: {
  platform: 'meta' | 'google';
  setPlatform: (p: 'meta' | 'google') => void;
  metaInput: MetaAdSetInput;
  setMetaInput: (v: MetaAdSetInput) => void;
  googleInput: GoogleShoppingInput;
  setGoogleInput: (v: GoogleShoppingInput) => void;
  searchTerms: string;
  setSearchTerms: (v: string) => void;
}) {
  const { lang, bi } = useI18n();
  const metaVerdict = localizeMetaVerdict(metaInput, diagnoseMetaAdSet(metaInput), lang);
  const creativeVerdict = localizeCreativeBottleneck(metaInput, diagnoseCreativeBottleneck(metaInput), lang);
  const googleAudit = auditGoogleShopping(googleInput);
  const googleRoasNote = localizeGoogleRoasNote(googleInput, googleAudit, lang);

  const toggleRedLine = (id: string) => {
    const has = googleInput.redLinesChecked.includes(id);
    setGoogleInput({
      ...googleInput,
      redLinesChecked: has
        ? googleInput.redLinesChecked.filter((x) => x !== id)
        : [...googleInput.redLinesChecked, id],
    });
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <Heading level={2} help="ads-doctor">{bi('Check ads', 'فحص الإعلانات')}</Heading>
        </div>
        <PageTabs
          level={2}
          label={bi('Ad platform', 'منصة الإعلانات')}
          tabs={[
            ['meta', bi('Meta ads', 'إعلانات Meta')],
            ['google', 'Google Shopping'],
          ]}
          value={platform}
          onChange={setPlatform}
        />
      </div>

      {platform === 'meta' ? (
        <>
          <div className="preset-strip" role="group" aria-label={bi('Meta example scenarios', 'سيناريوهات Meta تجريبية')}>
            <span className="muted small">{bi('Example:', 'مثال:')}</span>
            {META_DIAGNOSTIC_PRESETS.map((preset) => {
              const isMatch = sameMetaInput(metaInput, preset.input);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isMatch}
                  className={`chip-toggle ${isMatch ? 'on' : ''}`}
                  onClick={() => setMetaInput({ ...preset.input })}
                >
                  {localizeMetaPresetLabel(preset.id, preset.label, lang)}
                </button>
              );
            })}
          </div>
          <div className="margin-inputs">
            {(
              [
                ['spend', bi('Money spent ($)', 'المبلغ المنفق ($)')],
                ['breakEvenCpp', bi('Max ad cost per sale ($)', 'أقصى تكلفة إعلان للبيع ($)')],
                ['purchases', bi('Sales', 'المبيعات')],
                ['addToCarts', bi('Added to cart', 'إضافات السلة')],
                ['linkCtrPercent', bi('Link click rate (%)', 'نسبة النقر على الرابط (CTR %)')],
                ['linkCpc', bi('Cost per link click ($)', 'تكلفة النقر على الرابط (CPC $)')],
                ['hookRatePercent', bi('3-second watch rate (%)', 'نسبة مشاهدة 3 ثوانٍ (%)')],
                ['frequency', bi('Times shown per person', 'مرات الظهور لكل شخص')],
                ['daysRunning', bi('Days running', 'أيام التشغيل')],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="margin-field">
                <span className="muted small">{label}</span>
                <NumberInput
                  min={0}
                  integer={k === 'purchases' || k === 'addToCarts'}
                  value={metaInput[k]}
                  onChange={(v) => setMetaInput({ ...metaInput, [k]: v })}
                />
              </label>
            ))}
          </div>

          <div className={`insight-banner ${metaVerdict.tone === 'bad' ? 'bad' : metaVerdict.tone === 'warn' ? 'warn' : ''}`} style={{ marginTop: 12 }}>
            <span className="insight-badge">{metaVerdict.title}</span>
            <span>{metaVerdict.reason} <strong>{bi('Next:', 'التالي:')}</strong> {metaVerdict.nextStep}</span>
          </div>
          {metaInput.spend > 0 && (
            <div className={`insight-banner ${creativeVerdict.tone === 'bad' ? 'bad' : creativeVerdict.tone === 'warn' ? 'warn' : ''}`} style={{ marginTop: 8 }}>
              <span className="insight-badge">{creativeVerdict.label}</span>
              <span>{creativeVerdict.detail}</span>
            </div>
          )}
          <div className="toolbar-row" style={{ marginTop: 10 }}>
            <CopyButton
              label={bi('Copy action plan', 'نسخ خطة العمل')}
              doneLabel={bi('Copied plan', 'تم نسخ الخطة')}
              className="btn small"
              text={() => metaActionPlanText(metaInput)}
            />
            <CopyButton
              label={bi('Copy Meta 10-column setup', 'نسخ إعداد 10 أعمدة لـ Meta')}
              doneLabel={bi('Copied columns', 'تم نسخ الأعمدة')}
              className="btn small"
              text={metaColumnsSetupText}
            />
            <span className="muted small">{bi('Includes link clicks (not all clicks), max ad cost per sale, and 3-second watch rate.', 'يتضمن نقرات الرابط فقط (لا جميع النقرات)، وأقصى تكلفة بيع، ونسبة مشاهدة 3 ثوانٍ.')}</span>
          </div>
        </>
      ) : (
        <>
          <label className="margin-field">
            <span className="muted small">
              {bi(
                `Google Shopping title (${googleAudit.titleLength}/150 chars · put brand and main word in first 70)`,
                `عنوان Google Shopping (${googleAudit.titleLength}/150 حرفًا · ضع اسم البراند والكلمة الرئيسية في أول 70 حرفًا)`,
              )}
            </span>
            <input
              type="text"
              maxLength={300}
              value={googleInput.title}
              onChange={(e) => setGoogleInput({ ...googleInput, title: e.target.value })}
            />
          </label>
          <div className="guardrail-pills" style={{ marginTop: 6 }}>
            <span className={`guard-pill ${googleAudit.titleLengthOk ? 'good' : 'bad'}`}>
              {bi(`Length: ${googleAudit.titleLength}/150`, `الطول: ${googleAudit.titleLength}/150`)}
            </span>
            <span className={`guard-pill ${googleAudit.frontLoadedOk ? 'good' : 'warn'}`}>
              {bi(
                `First 70 chars: ${googleAudit.frontLoadedOk ? 'Good' : 'Add brand and main word'}`,
                `أول 70 حرفًا: ${googleAudit.frontLoadedOk ? 'جيد' : 'أضف اسم البراند والكلمة الرئيسية'}`,
              )}
            </span>
            <span className={`guard-pill ${googleAudit.redLinesPassed === 10 ? 'good' : 'warn'}`}>
              {bi(`Google store rules: ${googleAudit.redLinesPassed}/10`, `قواعد متجر Google: ${googleAudit.redLinesPassed}/10`)}
            </span>
          </div>

          <div className="margin-inputs" style={{ marginTop: 10 }}>
            <label className="margin-field">
              <span className="muted small">{bi('Brand name', 'اسم البراند')}</span>
              <input type="text" maxLength={100} value={googleInput.brandName} onChange={(e) => setGoogleInput({ ...googleInput, brandName: e.target.value })} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Main product word', 'الكلمة الرئيسية للمنتج')}</span>
              <input type="text" maxLength={100} value={googleInput.headTerm} onChange={(e) => setGoogleInput({ ...googleInput, headTerm: e.target.value })} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Monthly Google budget ($)', 'ميزانية Google الشهرية ($)')}</span>
              <NumberInput min={0} value={googleInput.monthlyBudget} onChange={(v) => setGoogleInput({ ...googleInput, monthlyBudget: v })} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Sales needed per ad dollar', 'المبيعات المطلوبة لكل دولار (ROAS التعادل)')}</span>
              <NumberInput min={0} max={100} value={googleInput.breakEvenRoas} onChange={(v) => setGoogleInput({ ...googleInput, breakEvenRoas: v })} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Current sales per ad dollar', 'المبيعات الحالية لكل دولار (ROAS الحالي)')}</span>
              <NumberInput min={0} max={100} value={googleInput.currentRoas} onChange={(v) => setGoogleInput({ ...googleInput, currentRoas: v })} />
            </label>
            <div className="margin-field">
              <span className="muted small">{bi('Cost per order ($) vs max ($)', 'تكلفة الطلب (CPO $) مقابل الحد الأقصى ($)')}</span>
              <div className="toolbar-row">
                <NumberInput min={0} value={googleInput.currentCpo} onChange={(v) => setGoogleInput({ ...googleInput, currentCpo: v })} ariaLabel={bi('Current cost per order', 'تكلفة الطلب الحالية')} />
                <NumberInput min={0} value={googleInput.breakEvenCpo} onChange={(v) => setGoogleInput({ ...googleInput, breakEvenCpo: v })} ariaLabel={bi('Max cost per order', 'أقصى تكلفة للطلب')} />
              </div>
            </div>
          </div>

          <div className="pulse-strip" style={{ marginTop: 10 }}>
            <div className="pulse-card accent-emerald">
              <span className="tile-label">{bi('70% Standard Shopping', '70% تسوّق عادي')}</span>
              <span className="pulse-value">${googleAudit.budgetSplit.shopping}</span>
            </div>
            <div className="pulse-card accent-indigo">
              <span className="tile-label">{bi('20% Brand Search', '20% بحث باسم البراند')}</span>
              <span className="pulse-value">${googleAudit.budgetSplit.brandSearch}</span>
            </div>
            <div className="pulse-card accent-amber">
              <span className="tile-label">{bi('10% Test / Remarketing', '10% اختبار / إعادة استهداف')}</span>
              <span className="pulse-value">${googleAudit.budgetSplit.reserve}</span>
            </div>
          </div>

          <p className={`insight-banner ${googleAudit.roasAction === 'pause-2x-cpo' ? 'bad' : googleAudit.roasAction === 'scale-plus-20' ? '' : 'warn'}`} style={{ marginTop: 10 }}>
            <strong>{bi('Decision:', 'القرار:')}</strong> {googleRoasNote}
          </p>

          <div className="market-gates" style={{ marginTop: 10 }}>
            {GOOGLE_MERCHANT_RED_LINES.map((rl) => (
              <label key={rl.id} className="check small">
                <input
                  type="checkbox"
                  checked={googleInput.redLinesChecked.includes(rl.id)}
                  onChange={() => toggleRedLine(rl.id)}
                />
                {localizeGoogleRedLineLabel(rl.id, rl.label, lang)}
              </label>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <label className="margin-field">
              <span className="muted small">{bi('Search terms report (paste searches people typed to spot wasted ad spend)', 'تقرير عبارات البحث (الصق ما كتبه الناس لاكتشاف الإنفاق المهدور)')}</span>
              <textarea rows={3} maxLength={5_000} value={searchTerms} onChange={(e) => setSearchTerms(e.target.value)} />
            </label>
            <div className="toolbar-row" style={{ marginTop: 6 }}>
              <CopyButton
                label={bi('Copy Shopping audit', 'نسخ فحص Shopping')}
                doneLabel={bi('Copied audit', 'تم نسخ الفحص')}
                className="btn small"
                text={() => googleActionPlanText(googleInput)}
              />
              <CopyButton
                label={bi('Ask Claude: check search terms', 'اسأل Claude: افحص عبارات البحث')}
                doneLabel={bi('Copied prompt', 'تم نسخ الأمر')}
                className="btn small"
                text={() =>
                  googleSearchAuditPrompt({
                    brandName: googleInput.brandName,
                    headTerm: googleInput.headTerm,
                    breakEvenRoas: googleInput.breakEvenRoas,
                    currentRoas: googleInput.currentRoas,
                    searchTermsText: searchTerms,
                  })
                }
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

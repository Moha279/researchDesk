import { Heading } from './Help.tsx';
import { invalidateStepTrailCache } from './StepTrail.tsx';
import { useRemembered } from './remembered.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { Advanced } from './Advanced.tsx';
import { CopyButton } from './CopyButton.tsx';
import { ClaimFlags } from './ClaimFlags.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import {
  formatSentencesCount,
  localizeAvatarRole,
  localizeAwarenessStageMeta,
  localizeDeepDesireMeta,
  localizeDossierExampleLabel,
  localizeDossierResult,
  localizeQuoteSourceLabel,
  localizeSamplePackLabel,
  localizeVoiceLabel,
} from '../shared/tools-ar.ts';
import { creativeBatchPrompt, voicePrompt } from '../shared/claude-export.ts';
import {
  cloneDossier,
  DEEP_DESIRE_CATEGORIES,
  DEFAULT_BELIEF_SHIFTS,
  DEFAULT_DOSSIER,
  DOSSIER_EXAMPLES,
  evaluateDossier,
  formatDossierMarkdown,
  sameDossier,
  type AvatarCard,
  type AwarenessStage,
  type BeliefShifts,
  type DeepDesireCategory,
  type DossierInput,
} from '../shared/dossier.ts';
import { restoreDossierState } from '../shared/remembered-shapes.ts';
import { voiceBreakdown } from '../shared/insights.ts';
import {
  markText,
  SAMPLE_REVIEW_PACKS,
  VOICE_KINDS,
  type SampleReviewPack,
  type VoiceKind,
} from '../shared/voice.ts';
import { QUOTE_SOURCES, type Niche, type QuoteSource } from '../shared/types.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { PageTabs } from './PageTabs.tsx';
import { useNiches } from './niches-context.tsx';
import { restoreDraftNiche } from '../shared/niches.ts';
import { nicheHealthChecks } from '../shared/niche-registry.ts';

const DRAFT_KEY = 'research-desk:customer-words-draft';
const MAX_PASTE = 50_000;

type Draft = { text: string; source: QuoteSource | ''; link: string; topic: string; niche: Niche | null };
const EMPTY: Draft = { text: '', source: '', link: '', topic: '', niche: null };

type Row = { text: string; kinds: VoiceKind[]; matches: string[]; saved: 'saved' | 'already' | null };
type Tab = 'marked' | VoiceKind | 'none';

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return EMPTY;
    const obj = parsed as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const source =
      typeof obj.source === 'string' && (QUOTE_SOURCES as readonly string[]).includes(obj.source)
        ? (obj.source as QuoteSource)
        : '';
    const niche =
      obj.niche === null || obj.niche === undefined
        ? null
        : typeof obj.niche === 'number' && Number.isInteger(obj.niche) && obj.niche > 0
          ? obj.niche
          : obj.niche === 'health' || obj.niche === 'pets'
            ? (obj.niche as unknown as Niche)
            : null;
    return {
      text: str(obj.text).slice(0, MAX_PASTE),
      source,
      link: str(obj.link),
      topic: str(obj.topic),
      niche,
    };
  } catch {
    return EMPTY;
  }
}

export function CustomerWordsView() {
  const { lang, bi } = useI18n();
  const tabs: [Tab, string][] = [
    ['marked', bi('All marked', 'كل المُعلَّمة')],
    ['desire', bi('Desires', 'الرغبات')],
    ['pain', bi('Pains', 'الآلام')],
    ['objection', bi('Objections', 'الاعتراضات')],
    ['result', bi('Results', 'النتائج')],
    ['none', bi('Not marked', 'غير مُعلَّمة')],
  ];
  const [draft, setDraft] = useState<Draft>(loadDraft);
  // A draft saved before niches were editable may hold 'health' or 'pets': map it once the list is here.
  const { list: nicheList, loaded: nichesLoaded } = useNiches();
  useEffect(() => {
    if (!nichesLoaded) return;
    const mapped = restoreDraftNiche(draft.niche, nicheList);
    if (mapped !== draft.niche) setDraft((d) => ({ ...d, niche: mapped }));
  }, [nichesLoaded, nicheList, draft.niche]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tooShort, setTooShort] = useState(0);
  const [workspaceTab, setWorkspaceTab] = useState<'voc' | 'dossier'>('voc');
  const [tab, setTab] = useState<Tab>('marked');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const [dossier, setDossier] = useRemembered<DossierInput>('dossier', DEFAULT_DOSSIER, restoreDossierState);
  const dossierEval = useMemo(() => evaluateDossier(dossier), [dossier]);
  const localizedDossierEval = useMemo(
    () => localizeDossierResult(dossier, dossierEval, lang),
    [dossier, dossierEval, lang],
  );

  const setDossierField = <K extends keyof DossierInput>(key: K, value: DossierInput[K]) =>
    setDossier({ ...dossier, [key]: value });
  const setAvatarField = (id: string, key: keyof AvatarCard, value: string) =>
    setDossier({
      ...dossier,
      avatars: dossier.avatars.map((a) => (a.id === id ? { ...a, [key]: value } : a)),
    });
  const setBeliefField = (key: keyof BeliefShifts, value: string) =>
    setDossier({
      ...dossier,
      beliefShifts: { ...(dossier.beliefShifts ?? DEFAULT_BELIEF_SHIFTS), [key]: value },
    });
  const addAvatar = () => {
    if (dossier.avatars.length >= 6) return;
    setDossier({
      ...dossier,
      avatars: [
        ...dossier.avatars,
        {
          id: `a${Date.now()}`,
          role: 'custom',
          label: bi(`Customer ${dossier.avatars.length + 1}`, `عميل ${dossier.avatars.length + 1}`),
          who: '',
          painTrigger: '',
          failedPastSolutions: '',
          objection: '',
          desiredOutcome: '',
        },
      ],
    });
  };
  const removeAvatar = (id: string) => {
    if (dossier.avatars.length <= 2) return;
    setDossier({
      ...dossier,
      avatars: dossier.avatars.filter((a) => a.id !== id),
    });
  };
  const dossierIsBlank = sameDossier(dossier, DEFAULT_DOSSIER);
  const matchesAnyExample = DOSSIER_EXAMPLES.some((ex) => sameDossier(dossier, ex.dossier));
  const loadDossierExample = (next: DossierInput) => {
    if (!dossierIsBlank && !matchesAnyExample && !confirm(bi('Replace your current buyer profile with this example?', 'هل تريد استبدال ملف المشتري الحالي بهذا المثال؟'))) return;
    setDossier(cloneDossier(next));
  };
  const clearDossier = () => {
    if (!dossierIsBlank && !matchesAnyExample && !confirm(bi('Clear your current buyer profile back to blank?', 'هل تريد مسح ملف المشتري الحالي وإعادته فارغًا؟'))) return;
    setDossier(cloneDossier(DEFAULT_DOSSIER));
  };

  // The paste is kept in this browser until cleared, so a refresh or page switch doesn't lose it.
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Private window or blocked storage: the page still works, the draft just isn't kept.
    }
  }, [draft]);

  function mark(inputText = draft.text) {
    if (!inputText.trim()) {
      pasteRef.current?.focus();
      return;
    }
    const result = markText(inputText);
    setRows(result.sentences.map((s) => ({ ...s, saved: null })));
    setTooShort(result.tooShort);
    setTab('marked');
    setError(null);
  }

  function loadSamplePack(pack: SampleReviewPack) {
    const isSample = SAMPLE_REVIEW_PACKS.some((p) => p.text === draft.text);
    if (draft.text.trim() && !isSample && !confirm(bi('Replace your pasted text with this sample pack?', 'هل تريد استبدال النص الملصق بهذه الحزمة التجريبية؟'))) return;
    setDraft((d) => ({
      ...d,
      text: pack.text,
      topic: pack.topic,
      source: 'other',
      link: '',
    }));
    mark(pack.text);
  }

  function clear() {
    if (draft.text && !confirm(bi('Clear the pasted text?', 'هل تريد مسح النص الملصق؟'))) return;
    setDraft(EMPTY);
    setRows(null);
    setTooShort(0);
  }

  const toggle = (i: number, kind: VoiceKind) =>
    setRows((rs) =>
      rs!.map((r, j) =>
        j !== i ? r : { ...r, kinds: VOICE_KINDS.filter((k) => (k === kind ? !r.kinds.includes(k) : r.kinds.includes(k))) },
      ),
    );

  const visible = useMemo(() => {
    if (!rows) return [];
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => (tab === 'marked' ? r.kinds.length > 0 : tab === 'none' ? r.kinds.length === 0 : r.kinds.includes(tab)));
  }, [rows, tab]);

  const { shown: shownVisible, button: showAllVisible } = useShowAll(visible, 10);

  async function save(indexes: number[]) {
    if (!rows || indexes.length === 0) return;
    setSaving(true);
    try {
      const todo = indexes.filter((i) => !rows[i].saved);
      if (todo.length === 0) return;
      const res = await api.saveQuotes({
        quotes: todo.map((i) => ({ text: rows[i].text, kinds: rows[i].kinds })),
        source: draft.source || undefined,
        link: draft.link.trim() || null,
        topic: draft.topic.trim() || undefined,
        niche: draft.niche || null,
      });
      // The server keeps the order it was given; texts it skipped come back as "already".
      const savedTexts = new Set(res.saved.map((q) => q.details.quoteText));
      setRows((rs) => rs!.map((r, i) => (todo.includes(i) ? { ...r, saved: savedTexts.has(r.text) ? 'saved' : 'already' } : r)));
      if (res.saved.length > 0) invalidateStepTrailCache();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  function saveTab() {
    const todo = visible.filter(({ r }) => !r.saved).map(({ i }) => i);
    if (todo.length > 20 && !confirm(bi(`Save ${todo.length} quotes?`, `حفظ ${todo.length} اقتباسًا؟`))) return;
    void save(todo);
  }

  const count = (k: VoiceKind) => rows?.filter((r) => r.kinds.includes(k)).length ?? 0;
  const unmarked = rows?.filter((r) => r.kinds.length === 0).length ?? 0;

  const selectedNicheName = typeof draft.niche === 'number'
    ? nicheList.find((n) => n.id === draft.niche)?.name ?? null
    : null;
  const optionalParts = [
    draft.source ? localizeQuoteSourceLabel(draft.source, lang) : null,
    draft.topic.trim() || null,
    selectedNicheName,
    draft.link.trim() ? bi('link added', 'تمت إضافة رابط') : null,
  ].filter(Boolean);
  const optionalSummary = optionalParts.length
    ? optionalParts.join(' · ')
    : bi('source, link, product, niche (optional)', 'المصدر، الرابط، المنتج، النيتش (اختياري)');

  const dossierTabLabel = dossierIsBlank
    ? bi('Buyer profile', 'ملف المشتري')
    : matchesAnyExample
      ? bi('Buyer profile · Sample', 'ملف المشتري · مثال')
      : dossierEval.verdict === 'pass'
        ? bi('Buyer profile · Ready', 'ملف المشتري · جاهز')
        : dossierEval.verdict === 'warn'
          ? bi('Buyer profile · Almost', 'ملف المشتري · قريب')
          : bi('Buyer profile · Needs work', 'ملف المشتري · يحتاج عملًا');

  const beliefs = dossier.beliefShifts ?? DEFAULT_BELIEF_SHIFTS;
  const filledBeliefs = [
    beliefs.categorySkepticism,
    beliefs.pastFailure,
    beliefs.medComparison,
    beliefs.brandDistrust,
  ].filter((s) => s.trim().length > 0).length;

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="words-page" className="title">{bi('Customer words', 'كلمات العملاء')}</Heading>
        </div>
        <PageTabs
          label={bi('Customer words workspace', 'مساحة عمل كلمات العملاء')}
          tabs={[
            ['voc', bi('Sort comments', 'فرز التعليقات')],
            ['dossier', dossierTabLabel],
          ]}
          value={workspaceTab}
          onChange={setWorkspaceTab}
        />
      </header>

      {workspaceTab === 'voc' && (
        <>
          <p className="muted small words-intro">
            {bi(
              'Splits your text into sentences and groups desires, pains, objections and results so you can save the best quotes.',
              'يقسّم النص إلى جمل ويصنّف الرغبات والآلام والاعتراضات والنتائج لتتمكن من حفظ أفضل الاقتباسات.',
            )}
          </p>
          <section className="panel words-form">
            <div className="words-paste">
              <label htmlFor="words-paste-input" className="words-paste-label">
                {bi('Paste customer comments, reviews or messages', 'الصق تعليقات العملاء أو المراجعات أو الرسائل')}
              </label>
              <textarea
                ref={pasteRef}
                id="words-paste-input"
                value={draft.text}
                maxLength={MAX_PASTE}
                rows={8}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                placeholder={bi(
                  'Example: "My dog was limping for months. Now he runs again!"\nPaste one comment per line.',
                  'مثال: "My dog was limping for months. Now he runs again!"\nالصق تعليقًا واحدًا في كل سطر.',
                )}
              />
            </div>

            <div className="toolbar-row spread">
              <div className="toolbar-row">
                <button type="button" className="btn primary" onClick={() => mark()}>
                  {bi('Find desires & pains', 'استخراج الرغبات والآلام')}
                </button>
                {draft.text && (
                  <button type="button" className="btn ghost" onClick={clear}>
                    {bi('Clear', 'مسح')}
                  </button>
                )}
              </div>
              <span className="muted small">
                {bi(
                  `${draft.text.length.toLocaleString('en')} / ${MAX_PASTE.toLocaleString('en')} characters`,
                  `${draft.text.length.toLocaleString('en')} / ${MAX_PASTE.toLocaleString('en')} حرف`,
                )}
              </span>
            </div>

            <div className="preset-strip" role="group" aria-label={bi('Try sample customer reviews', 'جرّب مراجعات عملاء جاهزة')}>
              <span className="muted small">{bi('Try a sample pack:', 'جرّب حزمة جاهزة:')}</span>
              {SAMPLE_REVIEW_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  aria-pressed={draft.text === pack.text}
                  className={`chip-toggle ${draft.text === pack.text ? 'on' : ''}`}
                  onClick={() => loadSamplePack(pack)}
                >
                  {localizeSamplePackLabel(pack.id, pack.label, lang)}
                </button>
              ))}
            </div>

            <Advanced defaults={optionalSummary}>
              <div className="words-fields">
                <label>
                  {bi('Source', 'المصدر')}
                  <select value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value as QuoteSource | '' })}>
                    <option value="">—</option>
                    {QUOTE_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {localizeQuoteSourceLabel(s, lang)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {bi('Link', 'الرابط')}
                  <input value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value })} placeholder="https://…" />
                </label>
                <label>
                  {bi('Product or topic', 'المنتج أو الموضوع')}
                  <input value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })} placeholder="dog joint chews" />
                </label>
                <label>
                  {bi('Niche', 'النيتش')}
                  <NicheSelect value={draft.niche} anyLabel="—" label={bi('Niche', 'النيتش')} onChange={(v) => setDraft({ ...draft, niche: typeof v === 'number' ? v : null })} />
                </label>
              </div>
            </Advanced>

            <p className="muted small">{bi('Copy comments yourself; this page never reads YouTube, Amazon or any site.', 'انسخ التعليقات بنفسك؛ لا تقرأ هذه الصفحة YouTube أو Amazon أو أي موقع تلقائيًا.')}</p>
          </section>

          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}

          {rows && (
            <section>
              <div className="voice-cards">
                {voiceBreakdown(
                  [
                    ['desire', count('desire')],
                    ['pain', count('pain')],
                    ['objection', count('objection')],
                    ['result', count('result')],
                  ] as [VoiceKind, number][],
                  rows.length,
                ).map((v) => (
                  <button
                    key={v.kind}
                    type="button"
                    className={`voice-card ${tab === v.kind ? 'active' : ''}`}
                    onClick={() => setTab(v.kind)}
                  >
                    <div className="voice-card-head">
                      <span>{localizeVoiceLabel(v.kind, lang)}</span>
                      <span>
                        {v.count} ({v.share}%)
                      </span>
                    </div>
                    <div className="gap-bar-track" aria-hidden="true">
                      <div className={`gap-bar-fill voice-bar-fill ${v.kind}`} style={{ width: `${v.share}%` }} />
                    </div>
                  </button>
                ))}
              </div>
              <p className="muted small">
                {bi(
                  `${formatSentencesCount(rows.length, 'en')} total · ${unmarked} not marked${tooShort > 0 ? ` · ${tooShort} too short` : ''}`,
                  `الإجمالي ${formatSentencesCount(rows.length, 'ar')} · ${unmarked} غير مُعلَّمة${tooShort > 0 ? ` · ${tooShort} قصيرة جدًا` : ''}`,
                )}
              </p>
              <div className="toolbar-row filters">
                <div className="segmented" role="tablist" aria-label={bi('Show', 'عرض')}>
                  {tabs.map(([value, label]) => (
                    <button type="button" key={value} role="tab" aria-selected={tab === value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn" onClick={saveTab} disabled={saving || visible.every(({ r }) => r.saved)}>
                  {bi('Save all in this tab', 'حفظ الكل في هذا التبويب')}
                </button>
                <CopyButton
                  label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
                  disabled={!rows.some((r) => r.kinds.length)}
                  text={() =>
                    voicePrompt({
                      sentences: rows,
                      topic: draft.topic.trim() || undefined,
                      source: draft.source || undefined,
                      niche: draft.niche || null,
                    })
                  }
                />
              </div>

              {visible.length === 0 ? (
                <p className="muted">{bi('Nothing in this tab.', 'لا توجد عناصر في هذا التبويب.')}</p>
              ) : (
                <>
                  <ul className="words-list">
                    {shownVisible.map(({ r, i }) => (
                      <li key={i} className="words-row">
                        <div className="words-text">
                          <Highlight text={r.text} matches={r.matches} />
                          <ClaimFlags text={r.text} health={nicheHealthChecks(draft.niche)} />
                        </div>
                        <div className="words-actions">
                          {VOICE_KINDS.map((k) => {
                            const kindLabel = localizeVoiceLabel(k, lang);
                            return (
                              <button
                                type="button"
                                key={k}
                                className={`kind-chip kind-${k} ${r.kinds.includes(k) ? 'on' : ''}`}
                                aria-pressed={r.kinds.includes(k)}
                                onClick={() => toggle(i, k)}
                                disabled={r.saved !== null}
                                title={r.saved ? bi('Change the kind in Saved', 'غيّر التصنيف من المحفوظات') : bi(`Mark as ${kindLabel}`, `تصنيف كـ ${kindLabel}`)}
                              >
                                {kindLabel}
                              </button>
                            );
                          })}
                          <button type="button" className="btn small" onClick={() => save([i])} disabled={saving || r.saved !== null}>
                            {r.saved === 'saved'
                              ? bi('✓ Saved', '✓ تم الحفظ')
                              : r.saved === 'already'
                                ? bi('Already saved', 'محفوظ مسبقًا')
                                : bi('Save quote', 'حفظ الاقتباس')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {showAllVisible}
                </>
              )}
              <p className="muted small">{bi('Marked by phrases, not by meaning. Check each line. Text stays on this computer.', 'يعتمد التصنيف على العبارات لا على المعنى. راجع كل سطر. يبقى النص على هذا الجهاز.')}</p>
            </section>
          )}
        </>
      )}

      {workspaceTab === 'dossier' && (
        <section className="panel">
          <div className="panel-head">
            <Heading level={2} help="strategy-dossier">{bi('Buyer profile & positioning', 'ملف المشتري والتموضع')}</Heading>
            <div className="toolbar-row">
              {matchesAnyExample && (
                <span className="guard-pill info">{bi('Sample example', 'مثال تجريبي')}</span>
              )}
              {!dossierIsBlank && (
                <>
                  <span className={`guard-pill ${dossierEval.verdict === 'pass' ? 'good' : dossierEval.verdict === 'warn' ? 'warn' : 'bad'}`}>
                    {dossierEval.verdict === 'pass'
                      ? bi('Ready', 'جاهز')
                      : dossierEval.verdict === 'warn'
                        ? bi('Almost', 'قريب')
                        : bi('Needs work', 'يحتاج عملًا')}{' '}
                    · {bi(`${dossierEval.avatarCount}/2+ buyers`, `${dossierEval.avatarCount}/2+ مشترين`)}
                  </span>
                  <span className={`guard-pill ${dossierEval.swapTest.passed ? 'good' : 'bad'}`}>
                    {bi(
                      `Swap test: ${dossierEval.swapTest.passed ? 'Pass' : 'Needs work'}`,
                      `اختبار الاستبدال: ${dossierEval.swapTest.passed ? 'ناجح' : 'يحتاج عملًا'}`,
                    )}
                  </span>
                </>
              )}
              <MoreMenu label={bi('Export', 'تصدير')}>
                <CopyButton
                  label={bi('Copy profile (.md)', 'نسخ الملف (.md)')}
                  doneLabel={bi('Copied profile', 'تم نسخ الملف')}
                  className="btn small"
                  text={() => formatDossierMarkdown(dossier)}
                />
                <CopyButton
                  label={bi('Ask Claude: 5 Hooks + AIDA', 'اسأل Claude: 5 افتتاحيات + AIDA')}
                  doneLabel={bi('Copied prompt', 'تم نسخ الأمر')}
                  className="btn small"
                  text={() =>
                    creativeBatchPrompt(
                      dossier,
                      (rows ?? []).filter((r) => r.kinds.length > 0).map((r) => ({ text: r.text, kinds: r.kinds })),
                    )
                  }
                />
                {!dossierIsBlank && (
                  <button type="button" className="btn small" onClick={clearDossier}>
                    {bi('Clear profile', 'مسح الملف')}
                  </button>
                )}
              </MoreMenu>
            </div>
          </div>

          {dossierIsBlank && (
            <p className="muted small">
              {bi(
                'Describe your brand, why it works, and at least 2 types of buyers — or load an example to see a finished one.',
                'صف علامتك ولماذا تنجح ونوعين على الأقل من المشترين — أو حمّل مثالًا جاهزًا لمشاهدة نموذج مكتمل.',
              )}
            </p>
          )}

          <div className="preset-strip" role="group" aria-label={bi('Example buyer profiles', 'أمثلة ملفات مشترين')}>
            <span className="muted small">{bi('Examples:', 'أمثلة:')}</span>
            {DOSSIER_EXAMPLES.map((ex) => {
              const active = sameDossier(dossier, ex.dossier);
              return (
                <button
                  key={ex.id}
                  type="button"
                  aria-pressed={active}
                  className={`chip-toggle ${active ? 'on' : ''}`}
                  onClick={() => loadDossierExample(ex.dossier)}
                >
                  {localizeDossierExampleLabel(ex.id, ex.label, lang)}
                </button>
              );
            })}
          </div>

          <div className="margin-inputs">
            <label className="margin-field">
              <span className="muted small">{bi('Your planned brand name', 'اسم علامتك المقترح')}</span>
              <input type="text" maxLength={120} value={dossier.brandName} onChange={(e) => setDossierField('brandName', e.target.value)} placeholder={bi('e.g. RestRoot', 'مثال: RestRoot')} />
            </label>
            <label className="margin-field wide">
              <span className="muted small">{bi('Main competitor (for swap test)', 'المنافس الرئيسي (لاختبار الاستبدال)')}</span>
              <input type="text" maxLength={120} value={dossier.competitorName} onChange={(e) => setDossierField('competitorName', e.target.value)} placeholder={bi('e.g. LeaderBrand', 'مثال: LeaderBrand')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Buyer awareness stage', 'مرحلة وعي المشتري')}</span>
              <select value={dossier.targetAwareness} onChange={(e) => setDossierField('targetAwareness', Number(e.target.value) as AwarenessStage)}>
                {([1, 2, 3, 4, 5] as AwarenessStage[]).map((lvl) => (
                  <option key={lvl} value={lvl}>{localizeAwarenessStageMeta(lvl, lang).name}</option>
                ))}
              </select>
            </label>
            <label className="margin-field wide">
              <span className="muted small">{bi('Deep emotional desire', 'الرغبة العاطفية العميقة')}</span>
              <select value={dossier.deepDesireCategory} onChange={(e) => setDossierField('deepDesireCategory', e.target.value as DeepDesireCategory)}>
                {DEEP_DESIRE_CATEGORIES.map((c) => {
                  const meta = localizeDeepDesireMeta(c.id, lang);
                  return (
                    <option key={c.id} value={c.id}>{meta.label} — {meta.hint}</option>
                  );
                })}
              </select>
            </label>
          </div>

          <div className="dossier-grid" style={{ marginTop: 10 }}>
            <label className="margin-field">
              <span className="muted small">{bi('What they think they want', 'ما يعتقد العميل أنه يريده')}</span>
              <input type="text" maxLength={500} value={dossier.surfaceDesire} onChange={(e) => setDossierField('surfaceDesire', e.target.value)} placeholder={bi('e.g. Fall asleep in 20 minutes without grogginess', 'مثال: النوم خلال 20 دقيقة دون خمول صباحي')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Why it really matters to them', 'لماذا يهمّه الأمر حقًا')}</span>
              <input type="text" maxLength={500} value={dossier.deepDesire} onChange={(e) => setDossierField('deepDesire', e.target.value)} placeholder={bi('e.g. Wake up patient and sharp for my kids before work', 'مثال: الاستيقاظ صبورًا ومنتبهًا لأطفالي قبل العمل')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('1. What makes your product different', '1. ما الذي يميّز منتجك')}</span>
              <input type="text" maxLength={500} value={dossier.usp} onChange={(e) => setDossierField('usp', e.target.value)} placeholder={bi('e.g. Melatonin-free dual magnesium + L-theanine', 'مثال: مغنيسيوم مزدوج دون ميلاتونين + L-theanine')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('2. Why past solutions failed', '2. لماذا فشلت الحلول السابقة')}</span>
              <input type="text" maxLength={500} value={dossier.failedSolutionsWhy} onChange={(e) => setDossierField('failedSolutionsWhy', e.target.value)} placeholder={bi('e.g. High-dose melatonin spikes receptors and wears off at 3 AM', 'مثال: جرعات الميلاتونين العالية يزول مفعولها عند 3 فجرًا')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('3. How your product works (the “Aha”)', '3. كيف يعمل منتجك (اللحظة المقنعة)')}</span>
              <input type="text" maxLength={500} value={dossier.rootMechanism} onChange={(e) => setDossierField('rootMechanism', e.target.value)} placeholder={bi('e.g. Supports natural GABA calm all night cleanly', 'مثال: يدعم هدوء GABA الطبيعي طوال الليل بنقاء')} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('One-line positioning (“For [who] who [pain], [brand] delivers [how]…”)', 'عبارة تموضع في سطر واحد («لمن [الجمهور] الذي يعاني [الألم]، يقدّم [البراند] [الآلية]…»)')}</span>
              <textarea rows={2} maxLength={800} value={dossier.positioningStatement} onChange={(e) => setDossierField('positioningStatement', e.target.value)} />
            </label>
          </div>

          <div className="toolbar-row spread" style={{ marginTop: 12 }}>
            <strong>{bi(`Customer types (${dossier.avatars.length}/6)`, `أنواع العملاء (${dossier.avatars.length}/6)`)}</strong>
            <button type="button" className="btn small" onClick={addAvatar} disabled={dossier.avatars.length >= 6}>
              {bi('+ Add buyer', '+ أضف مشتريًا')}
            </button>
          </div>
          <div className="avatar-cards-grid">
            {dossier.avatars.map((a, idx) => (
              <div key={a.id} className="market-q-card">
                <div className="toolbar-row spread">
                  <span className="muted small">{bi(`Buyer #${idx + 1} · ${a.role}`, `مشتري #${idx + 1} · ${localizeAvatarRole(a.role, lang)}`)}</span>
                  {dossier.avatars.length > 2 && (
                    <button
                      type="button"
                      className="btn ghost small"
                      aria-label={bi(
                        `Remove ${a.label.trim() || `Buyer ${idx + 1}`}`,
                        `إزالة ${a.label.trim() || `مشتري ${idx + 1}`}`,
                      )}
                      onClick={() => removeAvatar(a.id)}
                    >
                      {bi('Remove', 'إزالة')}
                    </button>
                  )}
                </div>
                <label className="margin-field">
                  <span className="muted small">{bi('Label', 'الاسم المختصر')}</span>
                  <input type="text" maxLength={120} value={a.label} onChange={(e) => setAvatarField(a.id, 'label', e.target.value)} />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Who they are', 'من هم')}</span>
                  <input type="text" maxLength={240} value={a.who} onChange={(e) => setAvatarField(a.id, 'who', e.target.value)} placeholder={bi('e.g. Busy parent waking at 3 AM', 'مثال: أب مشغول يستيقظ عند 3 فجرًا')} />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Daily pain trigger', 'محفّز الألم اليومي')}</span>
                  <input type="text" maxLength={300} value={a.painTrigger} onChange={(e) => setAvatarField(a.id, 'painTrigger', e.target.value)} placeholder={bi('e.g. Racing thoughts at midnight', 'مثال: أفكار متسارعة عند منتصف الليل')} />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('What they already tried & failed with', 'ما جرّبوه سابقًا وفشل')}</span>
                  <input type="text" maxLength={300} value={a.failedPastSolutions} onChange={(e) => setAvatarField(a.id, 'failedPastSolutions', e.target.value)} />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Top objection', 'أبرز اعتراض')}</span>
                  <input type="text" maxLength={300} value={a.objection} onChange={(e) => setAvatarField(a.id, 'objection', e.target.value)} placeholder={bi('e.g. Will it make me groggy?', 'مثال: هل سيسبّب لي خمولًا؟')} />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Desired outcome', 'النتيجة المرغوبة')}</span>
                  <input type="text" maxLength={300} value={a.desiredOutcome} onChange={(e) => setAvatarField(a.id, 'desiredOutcome', e.target.value)} />
                </label>
              </div>
            ))}
          </div>

          <Advanced defaults={bi(`4 belief shifts · ${filledBeliefs} of 4 filled`, `4 تحوّلات قناعة · اكتمل ${filledBeliefs} من 4`)}>
            <div className="dossier-grid" style={{ marginTop: 8 }}>
              <label className="margin-field">
                <span className="muted small">{bi('1. Category doubt (“Supplements don’t work”)', '1. الشك بالفئة («المكملات لا تجدي»)')}</span>
                <input
                  type="text"
                  maxLength={400}
                  value={beliefs.categorySkepticism}
                  onChange={(e) => setBeliefField('categorySkepticism', e.target.value)}
                  placeholder={bi('e.g. Published 3rd-party lab COAs with exact mg doses', 'مثال: شهادات COA مخبرية من طرف ثالث بجرعات mg الدقيقة')}
                />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('2. Failed past attempts (“I tried this before”)', '2. التجارب السابقة الفاشلة («جرّبت هذا سابقًا»)')}</span>
                <input
                  type="text"
                  maxLength={400}
                  value={beliefs.pastFailure}
                  onChange={(e) => setBeliefField('pastFailure', e.target.value)}
                  placeholder={bi('e.g. Poorly absorbed powder vs chelated oil delivery', 'مثال: مسحوق ضعيف الامتصاص مقابل صيغة مخلبية')}
                />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('3. Alongside doctor care (companion framing)', '3. بجانب رعاية الطبيب (صياغة مرافقة)')}</span>
                <input
                  type="text"
                  maxLength={400}
                  value={beliefs.medComparison}
                  onChange={(e) => setBeliefField('medComparison', e.target.value)}
                  placeholder={bi('e.g. Daily supportive nutrition alongside clinician care', 'مثال: دعم غذائي يومي بجانب متابعة الطبيب')}
                />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('4. Brand distrust (“Same promises everywhere”)', '4. عدم الثقة بالبراند («نفس الوعود في كل مكان»)')}</span>
                <input
                  type="text"
                  maxLength={400}
                  value={beliefs.brandDistrust}
                  onChange={(e) => setBeliefField('brandDistrust', e.target.value)}
                  placeholder={bi('e.g. Batch COA lookup + 60-day no-questions guarantee', 'مثال: التحقق من COA الدفعة + ضمان 60 يومًا دون أسئلة')}
                />
              </label>
            </div>
          </Advanced>

          {!dossierIsBlank && (
            <>
              <p className={`insight-banner ${dossierEval.verdict === 'fail' ? 'bad' : dossierEval.verdict === 'warn' ? 'warn' : ''}`} style={{ marginTop: 10 }}>
                <strong>{bi('Profile check:', 'فحص الملف:')}</strong> {localizedDossierEval.summary}
              </p>
              <div className="guardrail-pills">
                {localizedDossierEval.checks.map((ch) => (
                  <span key={ch.id} className={`guard-pill ${ch.status === 'pass' ? 'good' : ch.status === 'warn' ? 'warn' : 'bad'}`} title={ch.detail}>
                    {ch.status === 'pass' ? '✓' : ch.status === 'warn' ? '!' : '✗'} {ch.label}
                  </span>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}

/** The sentence with the phrases that marked it highlighted. */
function Highlight({ text, matches }: { text: string; matches: string[] }) {
  if (!matches.length) return <span>{text}</span>;
  const escaped = matches.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'giu'));
  return (
    <span>
      {parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p))}
    </span>
  );
}

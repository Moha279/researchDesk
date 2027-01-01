import { Heading, Help } from './Help.tsx';
import { GROUP_HELP } from '../shared/help.ts';
import { auditNinePdpBlocks } from '../shared/product-gate.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api.ts';
import { hrefFor, navigate } from './route.ts';
import { safeHttpUrl } from './url.ts';
import { CopyButton } from './CopyButton.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useShowAll } from './ShowAll.tsx';
import { teardownPrompt } from '../shared/claude-export.ts';
import { gaugeArc } from '../shared/insights.ts';
import { InsidePanel } from './InsidePanel.tsx';
import { useI18n } from './i18n.tsx';
import { claimWhy } from '../shared/claims-ar.ts';
import { formatArabicCount } from '../shared/i18n.ts';
import {
  localizeCopyIdea,
  localizeNinePdpAudit,
  localizeTeardownGroup,
  localizeTeardownItemLabel,
  localizeTeardownNote,
  localizeTeardownStatusLabel,
  teardownClaimsTitle,
  teardownNotProductNote,
  teardownOldNote,
  teardownPressureTitle,
  teardownScoreLabel,
  teardownStaticNote,
} from '../shared/tools-ar.ts';
import {
  teardownChanges,
  teardownGroupScores,
  teardownReportText,
  whatToCopy,
  type ItemStatus,
  type Quote,
  type Teardown,
  type TeardownItem,
} from '../shared/teardown.ts';

const ICON = { found: '✓', missing: '✗', maybe: '?' } as const;
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB');

export function TeardownView({ id }: { id: number }) {
  const { lang, bi } = useI18n();
  const [t, setT] = useState<Teardown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ItemStatus | 'all'>('all');
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [showNineBlocks, setShowNineBlocks] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const activeIdRef = useRef<number | null>(id);

  useEffect(() => {
    activeIdRef.current = id;
    let cancelled = false;
    setT(null);
    setError(null);
    setBusy(false);
    setStatusFilter('all');
    setShowAllQuotes(false);
    setShowNineBlocks(false);
    setExpandedItems(new Set());
    api.getTeardown(id).then(
      (res) => {
        if (!cancelled) setT(res);
      },
      (e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
      activeIdRef.current = null;
    };
  }, [id]);

  const pressureList = t?.pressure ?? [];
  const claimsList = t?.claims ?? [];
  const copyList = t ? whatToCopy(t) : [];
  const { shown: shownPressure, button: showAllPressure } = useShowAll(pressureList, 6);
  const { shown: shownClaims, button: showAllClaims } = useShowAll(claimsList, 6);
  const { shown: shownCopy, button: showAllCopy } = useShowAll(copyList, 8);

  if (error && !t) {
    return (
      <main className="main">
        <div className="alert" role="alert">
          {error} <a href={hrefFor({ view: 'tools' })}>{bi('Back to Product tools', 'العودة إلى أدوات المنتج')}</a>
        </div>
      </main>
    );
  }
  if (!t) return <main className="main"><p className="muted">{bi('Loading…', 'جارٍ التحميل…')}</p></main>;

  const again = async () => {
    if (busy) return;
    const startedId = t.id;
    setBusy(true);
    setError(null);
    try {
      const next = await api.teardown(t.url);
      if (activeIdRef.current !== startedId) return;
      navigate({ view: 'teardown', id: next.id });
    } catch (e) {
      if (activeIdRef.current === startedId) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (activeIdRef.current === startedId) setBusy(false);
    }
  };
  const remove = async () => {
    if (busy || !window.confirm(bi('Delete this page check?', 'هل تريد حذف فحص الصفحة هذا؟'))) return;
    const startedId = t.id;
    setBusy(true);
    setError(null);
    try {
      await api.deleteTeardown(startedId);
      if (activeIdRef.current !== startedId) return;
      navigate({ view: 'tools' });
    } catch (e) {
      if (activeIdRef.current === startedId) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
      }
    }
  };

  const toggleItem = (itemId: string) =>
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });

  const changes = teardownChanges(t);
  const translateChangeLabel = (label: string) => {
    if (lang === 'en') return label;
    const match = t.items.find((i) => i.label === label);
    return match ? localizeTeardownItemLabel(match.id, label, lang) : label;
  };
  const nineAudit = localizeNinePdpAudit(auditNinePdpBlocks(t), lang);
  const groups = [...new Set(t.items.map((i) => i.group))];
  const groupScores = teardownGroupScores(t.items);
  const arc = gaugeArc(t.score);
  const foundCount = t.items.filter((i) => i.status === 'found').length;
  const missingCount = t.items.filter((i) => i.status === 'missing').length;
  const maybeCount = t.items.filter((i) => i.status === 'maybe').length;

  return (
    <main className="main teardown">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="teardown-page" className="title">
            <bdi>{t.title ?? bi('Page check', 'فحص صفحة')}</bdi>
          </Heading>
          <button type="button" className="btn" onClick={again} disabled={busy}>
            {busy ? bi('Reading page…', 'جارٍ قراءة الصفحة…') : bi('Check again', 'فحص مجددًا')}
          </button>
          <MoreMenu label={bi('More', 'المزيد')}>
            <CopyButton label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')} className="btn small" text={() => teardownPrompt(t)} />
            <div className="more-row">
              <CopyButton label={bi('Copy report', 'نسخ التقرير')} doneLabel={bi('Copied', 'تم النسخ')} className="btn small" text={() => teardownReportText(t)} />
              <Help id="copy-report" />
            </div>
            <button type="button" className="btn small danger" onClick={remove} disabled={busy}>
              {bi('Delete page check', 'حذف فحص الصفحة')}
            </button>
          </MoreMenu>
        </div>
        <p className="muted small">
          {safeHttpUrl(t.url) ? (
            <a href={safeHttpUrl(t.url)!} target="_blank" rel="noreferrer noopener"><bdi dir="ltr">{t.url}</bdi></a>
          ) : (
            <bdi dir="ltr">{t.url}</bdi>
          )}
          {' · '}
          {t.shop ? <a href={hrefFor({ view: 'shop', domain: t.shop.domain })}><bdi dir="ltr">{t.domain}</bdi></a> : <bdi dir="ltr">{t.domain}</bdi>}
          {bi(' · read ', ' · قُرئت ')}
          {date(t.readAt)}
        </p>
      </header>

      <section className="panel teardown-score">
        <div className="teardown-dashboard">
          <div className="teardown-gauge-col">
            <svg
              className={`score-gauge score-tier-${arc.tier}`}
              viewBox="0 0 120 74"
              role="img"
              aria-label={bi(`Page completeness score ${t.score} out of 100`, `نسبة اكتمال الصفحة ${t.score} من 100`)}
            >
              <path d="M 12 62 A 48 48 0 0 1 108 62" className="score-gauge-track" />
              <path
                d="M 12 62 A 48 48 0 0 1 108 62"
                className="score-gauge-fill"
                strokeDasharray={`${arc.filled} ${arc.circumference}`}
              />
              <text x={60} y={53} textAnchor="middle" className="score-gauge-value">
                {t.score}
              </text>
              <text x={60} y={67} textAnchor="middle" className="score-gauge-max">
                / 100
              </text>
            </svg>
            <div className="teardown-score-meta">
              <div className="score-summary-head">
                <strong>{t.score} / 100</strong>
                <Help id="teardown-score" />
                {t.riskyPenalty > 0 && (
                  <span className="claim amber">
                    {bi(`−${t.riskyPenalty} risky wording`, `−${t.riskyPenalty} صياغة خطرة`)}
                  </span>
                )}
              </div>
              <span className="muted small">{teardownScoreLabel(lang)}</span>
            </div>
          </div>

          <div className="group-meters">
            {groupScores.map((g) => (
              <div key={g.group} className="group-meter">
                <div className="group-meter-head">
                  <span>{localizeTeardownGroup(g.group, lang)}</span>
                  <span className="muted small">{g.earned}/{g.total}</span>
                </div>
                <div className="gap-bar-track" aria-hidden="true">
                  <div className="gap-bar-fill" style={{ width: `${g.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="weakest-links-box">
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <Heading level={2} help="pdp-nine-blocks">{bi('3 weakest points to beat', 'أضعف 3 نقاط للتفوّق عليها')}</Heading>
            <div className="toolbar-row">
              <span className={`guard-pill ${nineAudit.passedCount >= 7 ? 'good' : nineAudit.passedCount >= 4 ? 'warn' : 'bad'}`}>
                {bi(
                  `${nineAudit.passedCount} of 9 page blocks found`,
                  `وُجد ${nineAudit.passedCount} من أصل 9 أقسام في الصفحة`,
                )}
              </span>
              <button
                type="button"
                className="btn ghost small"
                aria-expanded={showNineBlocks}
                onClick={() => setShowNineBlocks((v) => !v)}
              >
                {showNineBlocks ? bi('Hide all 9 blocks ▴', 'إخفاء الأقسام الـ 9 ▴') : bi('Show all 9 blocks ▾', 'عرض الأقسام الـ 9 ▾')}
              </button>
            </div>
          </div>
          <ul className="playbook-bullets">
            {nineAudit.threeWeakestToBeat.map((w) => (
              <li key={w.id}>
                <strong>{w.label}:</strong> {w.angle}
              </li>
            ))}
          </ul>
          {showNineBlocks && (
            <div className="pdp-nine-grid" style={{ marginTop: 12 }}>
              {nineAudit.blocks.map((b) => (
                <div key={b.id} className={`pdp-block-card status-${b.status}`}>
                  <div className="pdp-block-head">
                    <span className="status-icon" aria-label={localizeTeardownStatusLabel(b.status, lang)}>{ICON[b.status]}</span>
                    <strong>{b.label}</strong>
                  </div>
                  <p className="muted small">{b.tip}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && <div className="alert" role="alert">{error}</div>}
        {!t.isProductPage && <p className="note">{teardownNotProductNote(lang)}</p>}
        {t.version !== 2 && <p className="note">{teardownOldNote(lang)}</p>}
        <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>{teardownStaticNote(lang)}</p>
      </section>

      {changes && (
        <section className="panel">
          <Heading level={2} help="changed-since">{bi(`Changed since ${date(changes.since)}`, `تغيّر منذ ${date(changes.since)}`)}</Heading>
          <div className="insight-banner">
            <span className={`insight-badge ${changes.scoreChange < 0 ? 'bad' : ''}`}>
              {bi(
                `${changes.scoreChange >= 0 ? `+${changes.scoreChange}` : changes.scoreChange} pts`,
                `${changes.scoreChange >= 0 ? `+${changes.scoreChange}` : changes.scoreChange} نقطة`,
              )}
            </span>
            <span>
              {changes.added.length > 0 && <>{bi('Added:', 'أُضيف:')} {changes.added.map(translateChangeLabel).join(bi(', ', '، '))}</>}
              {changes.added.length > 0 && changes.dropped.length > 0 && ' · '}
              {changes.dropped.length > 0 && <>{bi('Dropped:', 'أُزيل:')} {changes.dropped.map(translateChangeLabel).join(bi(', ', '، '))}</>}
              {!changes.added.length && !changes.dropped.length && bi('Same checklist items as before.', 'نفس عناصر القائمة كما في المرة السابقة.')}
            </span>
          </div>
        </section>
      )}

      <div className="filter-bar teardown-filters">
        {(
          [
            ['all', bi(`All (${t.items.length})`, `الكل (${t.items.length})`)],
            ['found', bi(`✓ Found (${foundCount})`, `✓ موجود (${foundCount})`)],
            ['missing', bi(`✗ Missing (${missingCount})`, `✗ مفقود (${missingCount})`)],
            ...(maybeCount > 0 ? ([['maybe', bi(`? Unclear (${maybeCount})`, `? غير واضح (${maybeCount})`)]] as [ItemStatus, string][]) : []),
          ] as [ItemStatus | 'all', string][]
        ).map(([status, label]) => (
          <button
            key={status}
            type="button"
            aria-pressed={statusFilter === status}
            className={`chip-toggle ${statusFilter === status ? 'on' : ''}`}
            onClick={() => setStatusFilter(status)}
          >
            {label}
          </button>
        ))}
        <span className="spacer" />
        <button
          type="button"
          aria-pressed={showAllQuotes}
          className={`chip-toggle ${showAllQuotes ? 'on' : ''}`}
          onClick={() => setShowAllQuotes((v) => !v)}
        >
          {showAllQuotes ? bi('Hide page quotes', 'إخفاء اقتباسات الصفحة') : bi('Show all page quotes', 'عرض كل اقتباسات الصفحة')}
        </button>
      </div>

      {groups.map((group) => {
        const items = t.items.filter((i) => i.group === group && (statusFilter === 'all' || i.status === statusFilter));
        if (items.length === 0) return null;
        return (
          <section className="panel" key={group}>
            <Heading level={2} help={GROUP_HELP[group]}>{localizeTeardownGroup(group, lang)}</Heading>
            <ul className="teardown-list">
              {items.map((i) => (
                <Item
                  key={i.id}
                  item={i}
                  expanded={showAllQuotes || expandedItems.has(i.id)}
                  onToggle={() => toggleItem(i.id)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <InsidePanel inside={t.inside} />

      {pressureList.length > 0 && (
        <section className="panel">
          <Heading level={2} help="pressure">{teardownPressureTitle(lang)}</Heading>
          <p className="muted small">
            {bi(
              'Stock counters & timers push people to buy now, are often fake, and score nothing.',
              'عدّادات المخزون والمؤقّتات تضغط على المشتري، وتكون غالبًا وهمية ولا تُحتسب في النقاط.',
            )}
          </p>
          <ul className="teardown-list">
            {shownPressure.map((q, n) => (
              <li key={n}>
                <blockquote>{highlight(q)}</blockquote>
              </li>
            ))}
          </ul>
          {showAllPressure}
        </section>
      )}

      {claimsList.length > 0 && (
        <section className="panel">
          <Heading level={2} help="claims">{teardownClaimsTitle(lang)}</Heading>
          <p className="muted small">
            {bi(
              'Self-reported stars, counts and testimonials from the page (not independently verified; score nothing).',
              'نجوم وأعداد وشهادات ذاتية من الصفحة نفسها (غير موثّقة بشكل مستقل ولا تُحتسب في النقاط).',
            )}
          </p>
          <ul className="teardown-list">
            {shownClaims.map((q, n) => (
              <li key={n}>
                <blockquote>{highlight(q)}</blockquote>
              </li>
            ))}
          </ul>
          {showAllClaims}
        </section>
      )}

      {t.risky.length > 0 && (
        <section className="panel">
          <Heading level={2} help="risky">{bi('Risky wording', 'صياغة خطرة')}</Heading>
          <ul className="teardown-list">
            {t.risky.map((h) => (
              <li key={h.id}>
                <span className={`claim ${h.level}`}>
                  {h.level === 'red' ? bi('High risk', 'خطر مرتفع') : bi('Needs proof', 'يحتاج إلى إثبات')}
                </span>{' '}
                {claimWhy(h, lang)}
                <blockquote>{highlight(h.quote)}</blockquote>
              </li>
            ))}
          </ul>
        </section>
      )}

      {copyList.length > 0 && (
        <section className="panel">
          <Heading level={2} help="what-to-copy">{bi('What to copy', 'ما يمكن الاستفادة منه')}</Heading>
          <div className="copy-ideas-list">
            {shownCopy.map((c) => {
              const { tag, quote } = localizeCopyIdea(c, t.items, lang);
              return (
                <div key={c} className="copy-idea-card">
                  {tag && <span className="badge-inline">{tag}</span>}
                  <span>{quote}</span>
                </div>
              );
            })}
          </div>
          {showAllCopy}
        </section>
      )}
    </main>
  );
}

function Item({ item, expanded, onToggle }: { item: TeardownItem; expanded: boolean; onToggle: () => void }) {
  const { lang, bi } = useI18n();
  const hasQuotes = item.quotes.length > 0;
  const note = localizeTeardownNote(item.note, lang);
  return (
    <li className={`teardown-item ${item.status}`}>
      <div className="teardown-item-head">
        <span className="status-icon" aria-label={localizeTeardownStatusLabel(item.status, lang)}>{ICON[item.status]}</span>
        <strong>{localizeTeardownItemLabel(item.id, item.label, lang)}</strong>
        <span className="muted small">+{item.earned} / {item.points}</span>
        {hasQuotes && (
          <button type="button" className="chip-toggle quote-toggle" aria-expanded={expanded} onClick={onToggle}>
            {expanded ? (
              bi('Hide quote ▾', 'إخفاء الاقتباس ▾')
            ) : (
              <>
                {bi(
                  `${item.quotes.length} quote${item.quotes.length > 1 ? 's' : ''}`,
                  formatArabicCount(item.quotes.length, {
                    one: 'اقتباس واحد',
                    two: 'اقتباسان',
                    few: 'اقتباسات',
                    many: 'اقتباسًا',
                    hundred: 'اقتباس',
                  }),
                )}{' '}
                <span className="dir-flip" aria-hidden="true">▸</span>
              </>
            )}
          </button>
        )}
      </div>
      {expanded && item.quotes.map((q, n) => <blockquote key={n}>{highlight(q)}</blockquote>)}
      {note && <p className="muted small">{note}</p>}
    </li>
  );
}

function highlight(q: Quote): ReactNode {
  const at = q.match ? q.text.indexOf(q.match) : -1;
  if (at < 0) return q.text;
  return (
    <>
      {q.text.slice(0, at)}
      <mark>{q.match}</mark>
      {q.text.slice(at + q.match.length)}
    </>
  );
}

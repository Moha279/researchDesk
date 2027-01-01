import { Heading, Help } from './Help.tsx';
import { invalidateStepTrailCache } from './StepTrail.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { PageTabs } from './PageTabs.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useI18n } from './i18n.tsx';
import type { Market } from '../shared/discover-match.ts';
import {
  DISCOVER_WORD_PRESETS,
  type DiscoverFilter,
  type DiscoverList,
  type DiscoverRow,
  type DiscoverShow,
  type DiscoverStatus,
  withSiteStatus,
} from '../shared/discover.ts';
import {
  DISCOVER_MARKET_AR,
  DISCOVER_PRESET_NAME_AR,
  DISCOVER_SHOW_AR,
  formatCountResultsAr,
} from '../shared/research-ar.ts';
import { localizeDiscoverAgeLabel } from '../shared/shop-ar.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const discoverPageSize = () => (typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches ? 8 : 15);
const SHOWS: [DiscoverShow, string][] = [
  ['all', 'All'],
  ['new', 'New since last look'],
  ['saved', 'Saved for later'],
  ['hidden', 'Hidden'],
];
const MARKETS: [Market, string][] = [
  ['com', '.com'],
  ['uk', '.co.uk / .uk'],
  ['de', '.de'],
  ['ca', '.ca'],
  ['au', '.com.au / .au'],
  ['nz', '.co.nz / .nz'],
  ['other', 'other'],
];

type Draft = { id: number | null; name: string; words: string; skip: string };

export function DiscoverView() {
  const { lang, bi } = useI18n();
  const [status, setStatus] = useState<DiscoverStatus | null>(null);
  const [lists, setLists] = useState<DiscoverList[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Omit<DiscoverFilter, 'offset'>>({ show: 'all', order: 'mid' });
  const [rows, setRows] = useState<DiscoverRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [visibleCount, setVisibleCount] = useState(discoverPageSize);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A list's visit is stamped once per page visit, so New tags stay while you stay on the page.
  const visited = useRef(new Set<number>());
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqSeqRef.current++;
    };
  }, []);
  const fail = (e: unknown) => {
    if (mountedRef.current) setError(e instanceof Error ? e.message : String(e));
  };

  const loadLists = useCallback(async () => {
    const data = await api.discover();
    setStatus(data.status);
    setLists(data.lists);
    setActiveId((id) => (id !== null && data.lists.some((l) => l.id === id) ? id : (data.lists[0]?.id ?? null)));
    return data.status;
  }, []);

  useEffect(() => {
    loadLists().catch(fail);
  }, [loadLists]);

  const loadRows = useCallback(
    async (offset: number) => {
      if (activeId === null) return;
      const seq = ++reqSeqRef.current;
      const visit = !visited.current.has(activeId);
      visited.current.add(activeId);
      const res = await api.discoverRows(activeId, { ...filter, offset }, visit);
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      setRows((old) => (offset === 0 ? res.rows : [...(old ?? []), ...res.rows]));
      setTotal(res.total);
    },
    [activeId, filter],
  );

  // Only another list or filter closes the rows you opened.
  useEffect(() => {
    setVisibleCount(discoverPageSize());
    loadRows(0).catch(fail);
  }, [loadRows]);

  // While the list downloads in the background, check back every few seconds.
  useEffect(() => {
    if (!status?.updating) return;
    const timer = setTimeout(() => {
      loadLists()
        .then((next) => (next?.updating ? undefined : loadRows(0)))
        .catch(fail);
    }, 4000);
    return () => clearTimeout(timer);
  }, [status, loadLists, loadRows]);

  async function updateNow() {
    setStatus((s) => (s ? { ...s, updating: true } : s));
    try {
      const next = await api.updateDiscover();
      await loadLists();
      setStatus(next);
      await loadRows(0);
    } catch (e) {
      fail(e);
    }
  }

  async function saveDraft() {
    if (!draft) return;
    try {
      const saved = draft.id
        ? await api.updateDiscoverList(draft.id, { name: draft.name, words: draft.words, skip: draft.skip })
        : await api.createDiscoverList({ name: draft.name, words: draft.words, skip: draft.skip });
      setDraft(null);
      setError(null);
      await loadLists();
      setActiveId(saved.id);
      await loadRows(0);
    } catch (e) {
      fail(e);
    }
  }

  async function deleteList(list: DiscoverList) {
    if (!confirm(bi(
      `Delete the word list "${list.name}"? Saved and hidden sites stay.`,
      `هل تريد حذف قائمة الكلمات «${list.name}»؟ ستبقى المواقع المحفوظة والمخفية.`,
    ))) return;
    try {
      await api.deleteDiscoverList(list.id);
      setDraft(null);
      setActiveId(null);
      await loadLists();
    } catch (e) {
      fail(e);
    }
  }

  async function setSite(domain: string, next: 'saved' | 'hidden' | null) {
    try {
      await api.setSiteStatus(domain, next);
      const row = (rows ?? []).filter((r) => r.domain === domain);
      if (withSiteStatus(row, domain, next, filter.show).length < row.length) setTotal((n) => n - 1);
      setRows((old) => old && withSiteStatus(old, domain, next, filter.show));
      setLists((await api.discover()).lists);
    } catch (e) {
      fail(e);
    }
  }

  async function openReport(domain: string) {
    setOpening(domain);
    try {
      await api.lookup(domain);
      invalidateStepTrailCache();
      navigate({ view: 'shop', domain });
    } catch (e) {
      fail(e);
      setOpening(null);
    }
  }

  const active = lists.find((l) => l.id === activeId) ?? null;
  const fresh = status?.downloadedAt ? Date.now() - Date.parse(status.downloadedAt) < DAY_MS : false;
  const foundDates = rows?.map((r) => r.foundAt.slice(0, 10)) ?? [];
  const sameFoundDate = foundDates.length > 0 && foundDates.every((date) => date === foundDates[0]);

  return (
    <main className="main discover-page">
      <header className="toolbar">
        <div className="toolbar-row spread">
          <Heading level={1} help="discover-page" className="title">{bi('Discover', 'استكشاف المتاجر')}</Heading>
          {status?.updating && <span className="muted small">{bi("Updating today's list…", 'جارٍ تحديث قائمة اليوم…')}</span>}
          <MoreMenu label={bi('Edit lists', 'تعديل القوائم')}>
            <button type="button" className="btn small" onClick={() => setDraft({ id: null, name: '', words: '', skip: '' })}>{bi('New list', 'قائمة جديدة')}</button>
            {active && <button type="button" className="btn small" onClick={() => setDraft({ id: active.id, name: active.name, words: active.words.join(', '), skip: active.skip.join(', ') })}>{bi('Edit words', 'تعديل الكلمات')}</button>}
            {status?.downloadedAt && <button type="button" className="btn small" onClick={updateNow} disabled={fresh || status?.updating} title={fresh ? bi('The list updates once a day', 'تُحدَّث القائمة مرة واحدة يوميًا') : undefined}>{status?.updating ? bi('Updating…', 'جارٍ التحديث…') : bi('Update now', 'تحديث الآن')}</button>}
          </MoreMenu>
        </div>
        <p className="muted small discover-intro">
          {bi(
            'Find stores in your niche. These sites have one of your words in their name, but not every site is a store: open the report to check.',
            'ابحث عن متاجر في نيتشك. تحتوي هذه المواقع على إحدى كلماتك في اسمها، لكن ليس كل موقع متجرًا: افتح التقرير للتحقق.',
          )}
        </p>
        <div className="discover-controls">
          <div className="discover-lists-row filter-controls-row">
            <div className="discover-tabs-wrap">
              <PageTabs label={bi('Word lists', 'قوائم الكلمات')} tabs={lists.map((l) => [String(l.id), `${l.name}${l.newCount > 0 ? bi(` · ${l.newCount} new`, ` · ${l.newCount} جديد`) : ''}`] as const)} value={String(activeId ?? '')} onChange={(id) => { setActiveId(Number(id)); setDraft(null); }} />
              <Help id="word-lists" />
            </div>
          </div>

          <div className="discover-filters filter-controls-row">
            <div className="quick-presets discover-chips">
              {SHOWS.map(([value, label]) => <button key={value} type="button" className={`chip-toggle ${filter.show === value ? 'on' : ''}`} aria-pressed={filter.show === value} onClick={() => setFilter({ ...filter, show: value })}>{lang === 'ar' ? DISCOVER_SHOW_AR[value] : label}</button>)}
            </div>
            <div className="discover-sort-row">
              <label className="compact-select-label">{bi('Sort by', 'ترتيب حسب')}
                <select className="compact-select" value={filter.order ?? ''} onChange={(e) => setFilter({ ...filter, order: e.target.value ? 'mid' : undefined })}>
                  <option value="mid">{bi('Mid-size first', 'المتوسطة أولًا')}</option>
                  <option value="">{bi('Biggest first', 'الأكبر أولًا')}</option>
                </select>
              </label>
              <MoreMenu label={bi(`Filters${filter.market || filter.maxRank ? ' · on' : ''}`, `تصفية${filter.market || filter.maxRank ? ' · مفعّلة' : ''}`)}>
                <select aria-label={bi('Market (guess from domain ending)', 'السوق (تقدير من لاحقة الدومين)')} value={filter.market ?? ''} onChange={(e) => setFilter({ ...filter, market: (e.target.value || undefined) as Market | undefined })}>
                  <option value="">{bi('Any market', 'أي سوق')}</option>
                  {MARKETS.map(([value, label]) => <option key={value} value={value}>{lang === 'ar' ? DISCOVER_MARKET_AR[value] : label}</option>)}
                </select>
                <select aria-label={bi('Rank', 'الترتيب')} value={filter.maxRank ?? ''} onChange={(e) => setFilter({ ...filter, maxRank: (Number(e.target.value) || undefined) as DiscoverFilter['maxRank'] })}>
                  <option value="">{bi('Any rank', 'أي ترتيب')}</option><option value="100000">{bi('Top 100k', 'أفضل 100 ألف')}</option><option value="250000">{bi('Top 250k', 'أفضل 250 ألف')}</option><option value="500000">{bi('Top 500k', 'أفضل 500 ألف')}</option>
                </select>
                <Help id="discover-show" />
                {(filter.market || filter.maxRank) && <button type="button" className="btn ghost small" onClick={() => setFilter({ ...filter, market: undefined, maxRank: undefined })}>{bi('Clear filters', 'مسح التصفية')}</button>}
              </MoreMenu>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div className="alert" role="alert">
          {error}
          <button type="button" className="btn ghost small" onClick={() => setError(null)}>
            {bi('Dismiss', 'إغلاق')}
          </button>
        </div>
      )}
      {status?.lastError && <div className="alert">{status.lastError}</div>}

      {draft && (
        <section className="discover-editor">
          {draft.id === null && (
            <div className="preset-strip" role="group" aria-label={bi('Starter niche word lists', 'قوائم كلمات نيتش جاهزة')}>
              <span className="muted small">{bi('Starter niche words:', 'كلمات نيتش جاهزة:')}</span>
              {DISCOVER_WORD_PRESETS.map((p) => {
                const isMatch = draft.name === p.name && draft.words === p.words && draft.skip === p.skip;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isMatch}
                    className={`chip-toggle ${isMatch ? 'on' : ''}`}
                    onClick={() => setDraft({ ...draft, name: p.name, words: p.words, skip: p.skip })}
                  >
                    {lang === 'ar' ? (DISCOVER_PRESET_NAME_AR[p.id] ?? p.name) : p.name}
                  </button>
                );
              })}
            </div>
          )}
          <label>
            {bi('Name', 'الاسم')}
            <input autoFocus maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={bi('Skin care', 'العناية بالبشرة')} />
          </label>
          <label>
            {bi('Words (comma between words, at least 3 letters each)', 'الكلمات (فاصلة بين كل كلمة، 3 أحرف إنجليزية على الأقل)')}
            <input value={draft.words} onChange={(e) => setDraft({ ...draft, words: e.target.value })} placeholder="serum, glow, skin" />
          </label>
          <label>
            {bi('Skip words (sites containing these are left out)', 'كلمات مستبعدة (تُستثنى المواقع التي تحتويها)')}
            <input value={draft.skip} onChange={(e) => setDraft({ ...draft, skip: e.target.value })} placeholder="skinny" />
          </label>
          <div className="toolbar-row">
            <button type="button" className="btn primary" onClick={saveDraft}>
              {bi('Save list', 'حفظ القائمة')}
            </button>
            <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
              {bi('Cancel', 'إلغاء')}
            </button>
            {draft.id !== null && active && (
              <button type="button" className="btn danger-ghost" onClick={() => deleteList(active)}>
                {bi('Delete list', 'حذف القائمة')}
              </button>
            )}
          </div>
        </section>
      )}

      {active?.capped && <div className="alert">{bi('Too many matches; use longer words', 'تطابقات كثيرة جدًا؛ استخدم كلمات أطول')}</div>}

      {rows && rows.length > 0 && (
        <p className="muted small discover-count">
          {lang === 'ar' ? (
            <>عرض {Math.min(visibleCount, rows.length, total)} من {formatCountResultsAr(total)}{sameFoundDate && <> · وُجدت في <span className="nowrap-date"><bdi dir="ltr">{foundDates[0]}</bdi></span></>}</>
          ) : (
            <>Showing {Math.min(visibleCount, rows.length, total)} of {total.toLocaleString('en')} results{sameFoundDate && <> · found <span className="nowrap-date">{foundDates[0]}</span></>}</>
          )}
        </p>
      )}

      {!status?.downloadedAt && !status?.updating ? (
        <div className="empty">
          <p className="empty-title">{bi('No list yet', 'لا توجد قائمة بعد')}</p>
          <p className="muted">{bi("Download today's public website traffic list (Tranco, about 10 MB) to find stores matching your niche words.", 'نزّل قائمة زيارات المواقع العامة اليومية (Tranco، نحو 10 MB) للعثور على متاجر تطابق كلمات نيتشك.')}</p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={updateNow} disabled={fresh || status?.updating}>
              {bi("Download today's list", 'تنزيل قائمة اليوم')}
            </button>
          </div>
        </div>
      ) : rows && rows.length === 0 ? (
        <div className="empty">
          <p className="muted">
            {filter.show === 'all' && !filter.market && !filter.maxRank
              ? bi('No sites contain these words. Try shorter words, or remove skip words.', 'لا توجد مواقع تحتوي على هذه الكلمات. جرّب كلمات أقصر أو أزل الكلمات المستبعدة.')
              : bi('Nothing here with these filters.', 'لا توجد نتائج بهذه المرشّحات.')}
          </p>
        </div>
      ) : (
        rows && (
          <div className="discover-list">
            <p className="muted small discover-mobile-rank-note">{bi('Rank: lower number = more visitors.', 'الترتيب: الرقم الأقل = زوار أكثر.')}</p>
            <div className={`discover-list-head ${sameFoundDate ? '' : 'has-found'}`}><span>{bi('Website', 'الموقع')}</span><span className="discover-card-rank">{bi('Rank · lower = more visitors', 'الترتيب · الأقل = زوار أكثر')}</span><span>{bi('Age', 'العمر')} <Help id="store-age" /></span>{!sameFoundDate && <span>{bi('Found', 'تاريخ الاكتشاف')}</span>}<span>{bi('Actions', 'الإجراءات')}</span></div>
            <div className="discover-cards">
            {rows.slice(0, visibleCount).map((r) => {
              const ageInfo = localizeDiscoverAgeLabel(r.age, new Date(), lang);
              return (
              <article key={r.domain} className={`discover-card ${r.rank === null ? 'gone' : ''} ${sameFoundDate ? '' : 'has-found'}`}>
                <div className="discover-card-main">
                  <button className="link-button" onClick={() => (r.hasReport ? navigate({ view: 'shop', domain: r.domain }) : openReport(r.domain))} disabled={!r.hasReport && opening !== null}>
                    <strong dir="ltr"><Highlight domain={r.domain} word={r.word} /></strong>
                  </button>
                  <a href={`https://${r.domain}/`} target="_blank" rel="noreferrer noopener" aria-label={bi(`Open the website ${r.domain}`, `فتح الموقع ${r.domain}`)} title={bi('Open the website', 'فتح الموقع')}>↗</a>
                  {r.isNew && <span className="badge-inline discover-new">{bi('New', 'جديد')}</span>}
                </div>
                <div className="discover-card-rank">{r.rank === null ? <span className="muted small">{bi('Not ranked today', 'غير مصنّف اليوم')}</span> : <bdi dir="ltr">#{r.rank.toLocaleString('en')}</bdi>}</div>
                <div className="discover-card-age">{ageInfo ? (ageInfo.badge ? <span className="age-badge new" title={ageInfo.title}>{ageInfo.text}</span> : <span title={ageInfo.title}>{ageInfo.text}</span>) : '—'}</div>
                {!sameFoundDate && <div className="discover-card-found nowrap-date"><bdi dir="ltr">{r.foundAt.slice(0, 10)}</bdi></div>}
                <div className="discover-card-actions">
                  <button type="button" className="btn small" onClick={() => (r.hasReport ? navigate({ view: 'shop', domain: r.domain }) : openReport(r.domain))} disabled={!r.hasReport && opening !== null}>
                    {r.hasReport ? bi('Report ready', 'التقرير جاهز') : opening === r.domain ? bi('Reading the store…', 'جارٍ قراءة المتجر…') : bi('Open report', 'فتح التقرير')}
                  </button>
                  {r.status === 'saved' ? (
                    <button type="button" className="btn small ghost" onClick={() => setSite(r.domain, null)}>{bi('✓ Saved', '✓ محفوظ')}</button>
                  ) : (
                    <button type="button" className="btn small ghost" onClick={() => setSite(r.domain, 'saved')}>{bi('Save for later', 'حفظ لاحقًا')}</button>
                  )}
                  {r.status === 'hidden' ? (
                    <button type="button" className="btn small ghost" onClick={() => setSite(r.domain, null)}>{bi('Show again', 'إظهار مجددًا')}</button>
                  ) : (
                    <button type="button" className="btn small ghost" onClick={() => setSite(r.domain, 'hidden')}>{bi('Hide', 'إخفاء')}</button>
                  )}
                </div>
              </article>
              );
            })}
            </div>
          </div>
        )
      )}

      {rows && Math.min(visibleCount, rows.length) < total && (
        <button type="button" className="btn" onClick={() => {
          if (visibleCount < rows.length) setVisibleCount((n) => Math.min(rows.length, total, n + discoverPageSize()));
          else { setVisibleCount((n) => n + discoverPageSize()); loadRows(rows.length).catch(fail); }
        }}>
          {bi(
            `Show more (${(total - Math.min(visibleCount, rows.length, total)).toLocaleString('en')} left)`,
            `عرض المزيد (${(total - Math.min(visibleCount, rows.length, total)).toLocaleString('en')} متبقٍ)`,
          )}
        </button>
      )}

      <p className="muted small">
        {lang === 'ar' ? (
          <>
            المصدر: قائمة Tranco لأكثر مليون موقع زيارة
            {status?.downloadedAt && (
              <>
                {' · آخر تحديث '}
                <span className="nowrap-date"><bdi dir="ltr">{status.downloadedAt.slice(0, 10)}</bdi></span>
              </>
            )}
            . قد لا تظهر المتاجر الصغيرة الجديدة فيها بعد. تأتي الأعمار من سجل الدومين (RDAP) وWayback Machine.
          </>
        ) : (
          <>
            Source: Tranco top 1 million websites
            {status?.downloadedAt && (
              <>
                {' · updated '}
                <span className="nowrap-date">{status.downloadedAt.slice(0, 10)}</span>
              </>
            )}
            . Small new stores may not be in it yet. Ages come from the domain registry (RDAP) and the Wayback Machine.
          </>
        )}
      </p>
    </main>
  );
}

function Highlight({ domain, word }: { domain: string; word: string }) {
  const at = word ? domain.indexOf(word) : -1;
  if (at < 0) return <>{domain}</>;
  return (
    <>
      {domain.slice(0, at)}
      <mark>{domain.slice(at, at + word.length)}</mark>
      {domain.slice(at + word.length)}
    </>
  );
}

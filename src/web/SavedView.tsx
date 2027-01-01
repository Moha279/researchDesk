import { Heading } from './Help.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { ItemCard } from './ItemCard.tsx';
import { ItemEditor, type EditorDefaults } from './ItemEditor.tsx';
import { CopyButton } from './CopyButton.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { useShowAll } from './ShowAll.tsx';
import { PLAYBOOK_SYNC_EVENT } from './remembered.ts';
import { useI18n } from './i18n.tsx';
import { formatArabicCount } from '../shared/i18n.ts';
import {
  localizeAwarenessLabel,
  localizeCreativeMatrixSummary,
  localizeSlotLabel,
  localizeSortLabel,
} from '../shared/tools-ar.ts';
import { itemsPrompt } from '../shared/claude-export.ts';
import {
  buildCreativeSlots,
  evaluateCreativeMatrix,
  formatCreativeMatrixMarkdown,
  missingCreativeSlotsPrompt,
  slotPrefillTemplate,
} from '../shared/creative-matrix.ts';
import { DEFAULT_MARKET_ANSWERS } from '../shared/market-card.ts';
import { restorePlaybookState, type PlaybookState } from '../shared/remembered-shapes.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { useValidNiche } from './niches-context.tsx';
import {
  AD_AWARENESS,
  type AdAwareness,
  type Folder,
  type Item,
  type ItemSort,
  type ItemType,
  type Niche,
  type TagCount,
} from '../shared/types.ts';

const SORT_LABELS: Record<ItemSort, string> = {
  newest: 'Newest saved',
  oldest: 'Oldest saved',
  rating: 'Highest rated',
  title: 'Title A–Z',
};

type EditorState = { mode: 'add'; prefill?: EditorDefaults['prefill']; slotId?: string } | { mode: 'edit'; item: Item } | null;

const DEFAULT_PLAYBOOK_LITE: PlaybookState = {
  answers: DEFAULT_MARKET_ANSWERS,
  lockedMarket: null,
  budgetTier: 'lean',
  experience: 'beginner',
  keyword: '',
  checkedStages: [],
};

function readProductKeyword(): string {
  try {
    const raw = localStorage.getItem('research-desk:filters:playbook');
    return raw ? restorePlaybookState(JSON.parse(raw), DEFAULT_PLAYBOOK_LITE).keyword : '';
  } catch {
    return '';
  }
}

interface Props {
  folderId: number | null;
  folders: Folder[];
  onFoldersChanged: () => void;
}

export function SavedView({ folderId, folders, onFoldersChanged }: Props) {
  const { lang, bi } = useI18n();
  const typeTabs: { value: ItemType | ''; label: string }[] = [
    { value: '', label: bi('All', 'الكل') },
    { value: 'ad', label: bi('Ads', 'الإعلانات') },
    { value: 'shop', label: bi('Shops', 'المتاجر') },
    { value: 'product', label: bi('Products', 'المنتجات') },
    { value: 'quote', label: bi('Quotes', 'الاقتباسات') },
  ];
  const [tags, setTags] = useState<TagCount[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [matrixAds, setMatrixAds] = useState<Item[]>([]);
  const [productKeyword, setProductKeyword] = useState<string>(readProductKeyword);
  const [type, setType] = useState<ItemType | ''>('');
  const [niche, setNiche] = useState<Niche | 'none' | null>(null);
  useValidNiche(niche, setNiche);
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ItemSort>('newest');
  const [risky, setRisky] = useState(false);
  const [awarenessFilter, setAwarenessFilter] = useState<AdAwareness | ''>('');
  const [showMatrix, setShowMatrix] = useState(false);
  const [editor, setEditor] = useState<EditorState>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqSeqRef.current++;
    };
  }, []);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const refreshMeta = useCallback(async () => {
    setTags(await api.tags());
  }, []);

  const refreshItems = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const [list, allAds] = await Promise.all([
      api.items({
        folderId: folderId ?? undefined,
        type: type || undefined,
        niche: niche ?? undefined,
        tag: tag || undefined,
        q: query || undefined,
        sort,
        risky,
      }),
      api.items({
        folderId: folderId ?? undefined,
        type: 'ad',
        niche: niche ?? undefined,
      }),
    ]);
    if (!mountedRef.current || seq !== reqSeqRef.current) return;
    setItems(list);
    setMatrixAds(allAds);
  }, [folderId, type, niche, tag, query, sort, risky]);

  useEffect(() => {
    const syncKw = () => setProductKeyword(readProductKeyword());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'research-desk:filters:playbook') syncKw();
    };
    window.addEventListener(PLAYBOOK_SYNC_EVENT, syncKw);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PLAYBOOK_SYNC_EVENT, syncKw);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const run = useCallback(async (task: () => Promise<unknown>) => {
    try {
      setError(null);
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    run(refreshMeta);
  }, [run, refreshMeta]);

  // `folders` is a dependency because sidebar changes (delete, move) can change which items show here.
  useEffect(() => {
    run(refreshItems).finally(() => setLoading(false));
  }, [run, refreshItems, folders]);

  // Folder counts live in the shell's sidebar, so it reloads folders too.
  const refreshAll = useCallback(() => {
    onFoldersChanged();
    return run(() => Promise.all([refreshMeta(), refreshItems()]));
  }, [run, refreshMeta, refreshItems, onFoldersChanged]);

  const currentFolder = folders.find((f) => f.id === folderId) ?? null;
  const extraFilterCount =
    Number(niche !== null) + Number(Boolean(tag)) + Number(sort !== 'newest') + Number(risky);
  const filtersActive = Boolean(type || niche || tag || query || risky || awarenessFilter);
  const matrix = useMemo(() => evaluateCreativeMatrix(matrixAds, productKeyword), [matrixAds, productKeyword]);
  const slots = useMemo(() => buildCreativeSlots(matrixAds, productKeyword), [matrixAds, productKeyword]);
  const videoSlots = slots.filter((s) => s.formatGroup === 'video');
  const staticSlots = slots.filter((s) => s.formatGroup === 'static');
  const filledVideos = videoSlots.filter((s) => s.item !== null).length;
  const filledStatics = staticSlots.filter((s) => s.item !== null).length;
  const filledSlotsCount = filledVideos + filledStatics;
  const displayedItems = useMemo(
    () => (awarenessFilter ? items.filter((it) => it.type === 'ad' && it.details.awareness === awarenessFilter) : items),
    [items, awarenessFilter],
  );
  const { shown: shownItems, button: showAllItems } = useShowAll(displayedItems, 12);

  const heading = useMemo(() => {
    if (!currentFolder) return bi('All saved', 'كل المحفوظات');
    const path: string[] = [];
    let node: Folder | undefined = currentFolder;
    while (node) {
      path.unshift(node.name);
      node = folders.find((f) => f.id === node!.parentId);
    }
    return path.join(' / ');
  }, [currentFolder, folders, bi]);

  const clearFilters = () => {
    setType('');
    setNiche(null);
    setTag('');
    setSearch('');
    setQuery('');
    setSort('newest');
    setRisky(false);
    setAwarenessFilter('');
  };

  return (
    <>
      <main className="main">
        <header className="toolbar">
          <div className="toolbar-row">
            <Heading level={1} help="saved-page" className="title">{heading}</Heading>
            <CopyButton
              label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
              disabled={displayedItems.length === 0}
              text={() => itemsPrompt(displayedItems, filtersActive ? `${heading} (filtered)` : heading)}
            />
            <button type="button" className="btn primary" onClick={() => setEditor({ mode: 'add' })}>
              {bi('+ Add item', '+ إضافة عنصر')}
            </button>
          </div>
          <div className="toolbar-row filters">
            <div className="segmented" role="tablist" aria-label={bi('Item type', 'نوع العنصر')}>
              {typeTabs.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={type === t.value}
                  className={type === t.value ? 'active' : ''}
                  onClick={() => {
                    setType(t.value);
                    if (t.value && t.value !== 'ad') setAwarenessFilter('');
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <input
              className="search"
              type="search"
              placeholder={bi('Search titles, notes, ad copy, links…', 'ابحث في العناوين والملاحظات ونصوص الإعلانات والروابط…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={bi('Search saved items', 'البحث في المحفوظات')}
            />
            <MoreMenu label={extraFilterCount ? bi(`Filters (${extraFilterCount})`, `فلاتر (${extraFilterCount})`) : bi('Filters', 'فلاتر')}>
              <div className="more-title">{bi('Filter by', 'تصفية حسب')}</div>
              <NicheSelect value={niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} allowNone onChange={setNiche} />
              <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label={bi('Tag', 'الوسم')}>
                <option value="">{bi('All tags', 'كل الوسوم')}</option>
                {tags.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    #{t.tag} ({t.count})
                  </option>
                ))}
              </select>
              <div className="more-title">{bi('Sort', 'ترتيب')}</div>
              <select value={sort} onChange={(e) => setSort(e.target.value as ItemSort)} aria-label={bi('Sort', 'ترتيب')}>
                {(Object.keys(SORT_LABELS) as ItemSort[]).map((s) => (
                  <option key={s} value={s}>
                    {localizeSortLabel(s, SORT_LABELS[s], lang)}
                  </option>
                ))}
              </select>
              <label className="check-filter more-check" title={bi('Ads and products whose wording has a health-claim flag', 'إعلانات ومنتجات تتضمن عبارات ذات تنبيه صحي')}>
                <input type="checkbox" checked={risky} onChange={(e) => setRisky(e.target.checked)} />
                {bi('Has risky claims', 'يحتوي ادعاءات خطرة')}
              </label>
              {filtersActive && (
                <button type="button" className="btn ghost small" onClick={clearFilters}>
                  {bi('Clear filters', 'مسح الفلاتر')}
                </button>
              )}
            </MoreMenu>
            {filtersActive && (
              <button type="button" className="btn ghost small" onClick={clearFilters}>
                {bi('Clear filters', 'مسح الفلاتر')}
              </button>
            )}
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

        {!loading && displayedItems.length === 0 ? (
          <div className="empty">
            {filtersActive ? (
              <>
                <p>{bi('No saved items match these filters.', 'لا توجد عناصر محفوظة تطابق هذه الفلاتر.')}</p>
                <div className="empty-actions">
                  <button type="button" className="btn" onClick={clearFilters}>
                    {bi('Clear filters', 'مسح الفلاتر')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="empty-title">{bi('Nothing saved here yet', 'لا توجد محفوظات هنا بعد')}</p>
                <p>{bi('Save ads, shops and products you want to study. Paste a screenshot, add a link and notes.', 'احفظ الإعلانات والمتاجر والمنتجات التي تريد دراستها. الصق لقطة شاشة وأضف رابطًا وملاحظات.')}</p>
                <button type="button" className="btn" onClick={() => setEditor({ mode: 'add' })}>
                  {bi('+ Add your first item', '+ أضف أول عنصر')}
                </button>
              </>
            )}
          </div>
        ) : (
          <section className="saved-items-section">
            <p className="count">
              {bi(
                `${displayedItems.length} ${displayedItems.length === 1 ? 'item' : 'items'}`,
                formatArabicCount(displayedItems.length, {
                  one: 'عنصر واحد',
                  two: 'عنصران',
                  few: 'عناصر',
                  many: 'عنصرًا',
                  hundred: 'عنصر',
                }),
              )}
              {awarenessFilter && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setAwarenessFilter('')}
                  >
                    {bi(
                      `Stage: ${localizeAwarenessLabel(awarenessFilter, 'en')} ×`,
                      `المرحلة: ${localizeAwarenessLabel(awarenessFilter, 'ar')} ×`,
                    )}
                  </button>
                </>
              )}
            </p>
            <div className="grid">
              {shownItems.map((item) => (
                <ItemCard key={item.id} item={item} productKeyword={productKeyword} onOpen={() => setEditor({ mode: 'edit', item })} />
              ))}
            </div>
            {showAllItems}
          </section>
        )}

        {(type === '' || type === 'ad') && (
          <section className="panel saved-matrix-panel">
            <div className="panel-head">
              <Heading level={2} help="creative-matrix">{bi('12-ad launch plan', 'خطة إطلاق 12 إعلانًا')}</Heading>
              <div className="toolbar-row">
                <span className={`guard-pill ${filledSlotsCount === 12 ? 'good' : 'info'}`}>
                  {bi(
                    `${filledVideos}/6 Videos · ${filledStatics}/6 Statics`,
                    `${filledVideos}/6 فيديوهات · ${filledStatics}/6 صور`,
                  )}
                </span>
                {matrix.hookLeakIds.length > 0 && (
                  <span className="guard-pill warn">
                    {bi(
                      `${matrix.hookLeakIds.length} hook(s) name product in line 1`,
                      `${matrix.hookLeakIds.length} افتتاحية تذكر المنتج في السطر الأول`,
                    )}
                  </span>
                )}
                <MoreMenu label={bi('Copy', 'نسخ')}>
                  <CopyButton
                    label={bi('Copy plan (.md)', 'نسخ الخطة (.md)')}
                    doneLabel={bi('Copied plan', 'تم نسخ الخطة')}
                    className="btn small"
                    text={() => formatCreativeMatrixMarkdown(slots, matrix, heading)}
                  />
                  <CopyButton
                    label={
                      filledSlotsCount === 12
                        ? bi('Copy 12-Ad QA Brief', 'نسخ مراجعة 12 إعلانًا')
                        : bi('Copy Missing Slots Brief', 'نسخ ملخص الخانات الناقصة')
                    }
                    className="btn small"
                    text={() => missingCreativeSlotsPrompt(slots, heading)}
                  />
                </MoreMenu>
                <button
                  type="button"
                  className="btn ghost small"
                  aria-expanded={showMatrix}
                  onClick={() => setShowMatrix((v) => !v)}
                >
                  {showMatrix
                    ? bi('Hide 12-slot board ▴', 'إخفاء لوحة 12 إعلانًا ▴')
                    : bi('Open 12-slot board ▾', 'فتح لوحة 12 إعلانًا ▾')}
                </button>
              </div>
            </div>
            <p className="muted small" style={{ marginBottom: showMatrix ? 8 : 0 }}>
              {bi(
                `${filledSlotsCount}/12 launch slots filled · ${localizeCreativeMatrixSummary(matrix, 'en')}`,
                `تم ملء ${filledSlotsCount}/12 خانة إطلاق · ${localizeCreativeMatrixSummary(matrix, 'ar')}`,
              )}
            </p>
            {showMatrix && (
              <>
                <div className="filter-bar" role="group" aria-label={bi('Filter matrix and grid by awareness stage', 'تصفية اللوحة والعناصر حسب مرحلة الوعي')} style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    aria-pressed={awarenessFilter === ''}
                    className={`chip-toggle ${awarenessFilter === '' ? 'on' : ''}`}
                    onClick={() => setAwarenessFilter('')}
                  >
                    {bi(`All ads (${matrix.totalAds})`, `كل الإعلانات (${matrix.totalAds})`)}
                  </button>
                  {AD_AWARENESS.map((aw) => (
                    <button
                      key={aw}
                      type="button"
                      aria-pressed={awarenessFilter === aw}
                      className={`chip-toggle ${awarenessFilter === aw ? 'on' : ''}`}
                      onClick={() => setAwarenessFilter(awarenessFilter === aw ? '' : aw)}
                    >
                      {localizeAwarenessLabel(aw, lang)}: {matrix.awarenessCounts[aw]}
                    </button>
                  ))}
                </div>

                <div className="slot-board" aria-label={bi('12-slot launch ad board', 'لوحة خطة 12 إعلانًا')}>
                  {[
                    { key: 'video', label: bi(`Videos (${filledVideos}/6)`, `فيديوهات (${filledVideos}/6)`), list: videoSlots },
                    { key: 'static', label: bi(`Statics (${filledStatics}/6)`, `صور ثابتة (${filledStatics}/6)`), list: staticSlots },
                  ].map((group) => (
                    <div key={group.key} className="slot-col">
                      <div className="slot-col-head">
                        <strong>{group.label}</strong>
                        <span className="muted small">{bi('Click any empty slot to add', 'اضغط أي خانة فارغة للإضافة')}</span>
                      </div>
                      <div className="slot-list">
                        {group.list.map((slot) =>
                          slot.item ? (
                            <button
                              key={slot.id}
                              type="button"
                              className={`slot-card filled ${slot.hookLeak ? 'warn' : ''}`}
                              onClick={() => setEditor({ mode: 'edit', item: slot.item! })}
                            >
                              <div className="slot-card-top">
                                <span className="slot-state">✓ {localizeSlotLabel(slot.id, slot.label, lang)}</span>
                                {slot.hookLeak && <span className="slot-leak-pill">{bi('⚠ Line-1 leak', '⚠ ذكر مبكر بالسطر 1')}</span>}
                              </div>
                              <strong className="slot-card-title">{slot.item.title || bi('Untitled ad', 'إعلان بلا عنوان')}</strong>
                              <span className="muted small">{localizeAwarenessLabel(slot.awareness, lang)}</span>
                            </button>
                          ) : (
                            <button
                              key={slot.id}
                              type="button"
                              className="slot-card empty"
                              onClick={() => {
                                if (awarenessFilter && awarenessFilter !== slot.awareness) setAwarenessFilter('');
                                const tpl = slotPrefillTemplate(slot);
                                setEditor({
                                  mode: 'add',
                                  slotId: slot.id,
                                  prefill: {
                                    type: 'ad',
                                    title: tpl.title,
                                    details: {
                                      format: slot.prefillFormat,
                                      awareness: slot.awareness,
                                      angle: tpl.angle,
                                      hookText: tpl.hookText,
                                    },
                                  },
                                });
                              }}
                            >
                              <div className="slot-card-top">
                                <span className="slot-state">+ {localizeSlotLabel(slot.id, slot.label, lang)}</span>
                              </div>
                              <span className="muted small">
                                {bi(
                                  `${localizeAwarenessLabel(slot.awareness, 'en')} · Click to add`,
                                  `${localizeAwarenessLabel(slot.awareness, 'ar')} · اضغط للإضافة`,
                                )}
                              </span>
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {editor && (
        <ItemEditor
          key={editor.mode === 'edit' ? `edit-${editor.item.id}` : `new-${editor.slotId ?? 'any'}`}
          item={editor.mode === 'edit' ? editor.item : null}
          defaults={{
            folderIds: folderId === null ? [] : [folderId],
            niche: typeof niche === 'number' ? niche : null,
            prefill: editor.mode === 'add' ? editor.prefill : undefined,
          }}
          folders={folders}
          productKeyword={productKeyword}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            refreshAll();
          }}
        />
      )}
    </>
  );
}

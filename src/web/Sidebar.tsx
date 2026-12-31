import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { api } from './api.ts';
import { navigate, type Route } from './route.ts';
import { BackupAlert } from './BackupStatus.tsx';
import { BrandMark } from './BrandMark.tsx';
import { useI18n } from './i18n.tsx';
import { COMPARE_EVENT, getCompareList } from './compare-list.ts';
import { usePlaybookProgress } from './StepTrail.tsx';
import {
  isMoreToolView,
  MORE_TOOLS_STORAGE_KEY,
  shouldOpenMoreTools,
} from '../shared/sidebar-nav.ts';
import type { Folder } from '../shared/types.ts';

function readMoreToolsOpen(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MORE_TOOLS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface Props {
  folders: Folder[];
  route: Route;
  open?: boolean;
  desktopCollapsed?: boolean;
  collapseBtnRef?: RefObject<HTMLButtonElement | null>;
  onToggleDesktopCollapse?: () => void;
  onOpenPalette?: () => void;
  onClose?: () => void;
  onChanged: () => void;
  onError: (message: string) => void;
}

// Which inline text box is open: a new folder (under parentId) or renaming a folder.
type Draft = { kind: 'new'; parentId: number | null } | { kind: 'rename'; id: number } | null;

export function Sidebar({
  folders,
  route,
  open = false,
  desktopCollapsed = false,
  collapseBtnRef,
  onToggleDesktopCollapse,
  onOpenPalette,
  onClose,
  onChanged,
  onError,
}: Props) {
  const { t, bi } = useI18n();
  const selectedId = route.view === 'saved' ? route.folderId : undefined;
  const { nextMove } = usePlaybookProgress();
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 900px)').matches,
  );
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 900px)');
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!isNarrow || !open) return;
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [isNarrow, open]);

  const go = (r: Route) => {
    navigate(r);
    onClose?.();
  };
  const onSelect = (folderId: number | null) => go({ view: 'saved', folderId });
  const [compareCount, setCompareCount] = useState(() => getCompareList().length);
  useEffect(() => {
    const onChange = () => setCompareCount(getCompareList().length);
    window.addEventListener(COMPARE_EVENT, onChange);
    return () => window.removeEventListener(COMPARE_EVENT, onChange);
  }, []);
  const [draft, setDraft] = useState<Draft>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [showMoreTools, setShowMoreTools] = useState(() => shouldOpenMoreTools(readMoreToolsOpen(), route.view));
  const [showFolders, setShowFolders] = useState(() => selectedId !== undefined && selectedId !== null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (isMoreToolView(route.view)) setShowMoreTools(true);
  }, [route.view]);

  const toggleMoreTools = () =>
    setShowMoreTools((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MORE_TOOLS_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });

  useEffect(() => {
    if (selectedId !== undefined && selectedId !== null) setShowFolders(true);
  }, [selectedId]);

  const active = folders.filter((f) => !f.archived);
  const archived = folders.filter((f) => f.archived);

  const act = async (task: () => Promise<unknown>) => {
    try {
      await task();
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  const submitDraft = (name: string) => {
    const current = draft;
    setDraft(null);
    if (!current || !name.trim()) return;
    act(() =>
      current.kind === 'new' ? api.createFolder(name, current.parentId) : api.updateFolder(current.id, { name }),
    );
  };

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderTree = (parentId: number | null, depth: number, pool: Folder[]) => {
    const children = pool.filter((f) => f.parentId === parentId);
    return children.map((folder) => {
      const hasChildren = pool.some((f) => f.parentId === folder.id);
      const isCollapsed = collapsed.has(folder.id);
      return (
        <li key={folder.id}>
          {draft?.kind === 'rename' && draft.id === folder.id ? (
            <InlineName initial={folder.name} depth={depth} onDone={submitDraft} />
          ) : (
            <div
              className={`folder-row ${selectedId === folder.id ? 'selected' : ''}`}
              style={{ paddingInlineStart: 8 + depth * 14 }}
            >
              <button
                type="button"
                className="twisty"
                aria-label={isCollapsed ? bi('Expand', 'توسيع') : t('common.collapse')}
                aria-expanded={hasChildren ? !isCollapsed : undefined}
                onClick={() => toggle(folder.id)}
                style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
              >
                <span className="dir-flip" aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>
              </button>
              <button
                type="button"
                className="folder-name"
                aria-current={selectedId === folder.id ? 'page' : undefined}
                onClick={() => onSelect(folder.id)}
                title={folder.name}
              >
                {folder.name}
              </button>
              <span className="folder-count">{folder.itemCount || ''}</span>
              <FolderMenu
                folder={folder}
                onNewSub={() => {
                  setCollapsed((prev) => {
                    const next = new Set(prev);
                    next.delete(folder.id);
                    return next;
                  });
                  setDraft({ kind: 'new', parentId: folder.id });
                }}
                onRename={() => setDraft({ kind: 'rename', id: folder.id })}
                onArchive={() => act(() => api.updateFolder(folder.id, { archived: !folder.archived }))}
                onDelete={() => {
                  const ok = window.confirm(
                    bi(
                      `Delete "${folder.name}" and its sub-folders?\nSaved items are kept in All saved.`,
                      `هل تريد حذف "${folder.name}" ومجلداته الفرعية؟\nستبقى العناصر المحفوظة في «كل المحفوظات».`,
                    ),
                  );
                  if (ok) act(() => api.deleteFolder(folder.id));
                }}
              />
            </div>
          )}
          {!isCollapsed && (
            <ul>
              {renderTree(folder.id, depth + 1, pool)}
              {draft?.kind === 'new' && draft.parentId === folder.id && (
                <li>
                  <InlineName initial="" depth={depth + 1} onDone={submitDraft} />
                </li>
              )}
            </ul>
          )}
        </li>
      );
    });
  };

  return (
    <>
      {open && <div className="sidebar-backdrop" aria-hidden="true" onClick={() => onClose?.()} />}
      <aside
        id="app-sidebar"
        className={`sidebar ${open ? 'open' : ''}`}
        aria-hidden={(isNarrow && !open) || (!isNarrow && desktopCollapsed) ? true : undefined}
        inert={(isNarrow && !open) || (!isNarrow && desktopCollapsed) ? true : undefined}
      >
        <div className="brand-block drawer-brand-row">
          <a className="brand-lockup" href="#/search" aria-label={t('sidebar.home')} title={t('sidebar.home')} onClick={() => onClose?.()}>
            <BrandMark size={28} className="brand-mark" />
            <span className="brand">BrandPilot</span>
          </a>
          {isNarrow ? (
            <button
              ref={closeBtnRef}
              type="button"
              className="btn ghost small drawer-close-btn"
              aria-label={t('sidebar.closeMenu')}
              onClick={() => onClose?.()}
            >
              ×
            </button>
          ) : (
            onToggleDesktopCollapse && (
              <button
                ref={collapseBtnRef}
                type="button"
                className="btn ghost small sidebar-collapse-btn"
                aria-expanded={!desktopCollapsed}
                aria-controls="app-sidebar"
                aria-label={t('sidebar.hide')}
                title={t('sidebar.hide')}
                onClick={onToggleDesktopCollapse}
              >
                <span className="dir-flip" aria-hidden="true">«</span>
              </button>
            )
          )}
        </div>

      <button
        type="button"
        className="quick-jump-btn"
        onClick={() => {
          onClose?.();
          onOpenPalette?.();
        }}
      >
        <span>⌕ {t('sidebar.quickJump')}</span>
        <kbd className="kbd-hint">Ctrl K</kbd>
      </button>

      <button
        type="button"
        className={`nav-row nav-playbook-row ${route.view === 'playbook' ? 'selected' : ''}`}
        aria-current={route.view === 'playbook' ? 'page' : undefined}
        onClick={() => go({ view: 'playbook' })}
      >
        <span className="nav-icon" aria-hidden="true">⚑</span>
        <span className="nav-playbook-label">{t('nav.playbook')}</span>
        <span className="nav-progress-pill">{nextMove.doneCount}/{nextMove.totalCount}</span>
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'search' || route.view === 'shop' ? 'selected' : ''}`}
        aria-current={route.view === 'search' || route.view === 'shop' ? 'page' : undefined}
        onClick={() => go({ view: 'search' })}
      >
        <span className="nav-icon" aria-hidden="true">⌕</span> {t('nav.search')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'discover' ? 'selected' : ''}`}
        aria-current={route.view === 'discover' ? 'page' : undefined}
        onClick={() => go({ view: 'discover' })}
      >
        <span className="nav-icon" aria-hidden="true">✦</span> {t('nav.discover')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'shops' ? 'selected' : ''}`}
        aria-current={route.view === 'shops' ? 'page' : undefined}
        onClick={() => go({ view: 'shops' })}
      >
        <span className="nav-icon" aria-hidden="true">◈</span> {t('nav.shops')}
      </button>
      {compareCount > 0 && (
        <button
          type="button"
          className={`nav-row ${route.view === 'compare' ? 'selected' : ''}`}
          aria-current={route.view === 'compare' ? 'page' : undefined}
          onClick={() => go({ view: 'compare' })}
        >
          <span className="nav-icon" aria-hidden="true">⇄</span> {t('nav.compare', { count: compareCount })}
        </button>
      )}
      <button
        type="button"
        className={`nav-row ${route.view === 'tools' || route.view === 'teardown' ? 'selected' : ''}`}
        aria-current={route.view === 'tools' || route.view === 'teardown' ? 'page' : undefined}
        onClick={() => go({ view: 'tools' })}
      >
        <span className="nav-icon" aria-hidden="true">⚒</span> {t('nav.tools')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'words' ? 'selected' : ''}`}
        aria-current={route.view === 'words' ? 'page' : undefined}
        onClick={() => go({ view: 'words' })}
      >
        <span className="nav-icon" aria-hidden="true">❝</span> {t('nav.words')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'gaps' ? 'selected' : ''}`}
        aria-current={route.view === 'gaps' ? 'page' : undefined}
        onClick={() => go({ view: 'gaps' })}
      >
        <span className="nav-icon" aria-hidden="true">◫</span> {t('nav.gaps')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'watch' ? 'selected' : ''}`}
        aria-current={route.view === 'watch' ? 'page' : undefined}
        onClick={() => go({ view: 'watch' })}
      >
        <span className="nav-icon" aria-hidden="true">◉</span> {t('nav.watch')}
      </button>
      <button
        type="button"
        className={`nav-row ${selectedId === null ? 'selected' : ''}`}
        aria-current={selectedId === null ? 'page' : undefined}
        onClick={() => onSelect(null)}
      >
        <span className="nav-icon" aria-hidden="true">★</span> {t('nav.saved')}
      </button>

      <button
        type="button"
        className="sidebar-section as-button"
        aria-expanded={showMoreTools}
        onClick={toggleMoreTools}
      >
        <span>
          <span className="dir-flip" aria-hidden="true">{showMoreTools ? '▾' : '▸'}</span> {t('nav.moreTools')}
        </span>
      </button>
      {showMoreTools && (
        <div className="sidebar-more-tools">
          <button
            type="button"
            className={`nav-row ${route.view === 'trends' ? 'selected' : ''}`}
            aria-current={route.view === 'trends' ? 'page' : undefined}
            onClick={() => go({ view: 'trends' })}
          >
            <span className="nav-icon" aria-hidden="true">↗</span> {t('nav.trends')}
          </button>
          <button
            type="button"
            className={`nav-row ${route.view === 'prices' ? 'selected' : ''}`}
            aria-current={route.view === 'prices' ? 'page' : undefined}
            onClick={() => go({ view: 'prices' })}
          >
            <span className="nav-icon" aria-hidden="true">◎</span> {t('nav.prices')}
          </button>
          <button
            type="button"
            className={`nav-row ${route.view === 'inside' ? 'selected' : ''}`}
            aria-current={route.view === 'inside' ? 'page' : undefined}
            onClick={() => go({ view: 'inside' })}
          >
            <span className="nav-icon" aria-hidden="true">❖</span> {t('nav.inside')}
          </button>
        </div>
      )}

      <div className="sidebar-section">
        <button
          type="button"
          className="sidebar-folders-toggle"
          aria-expanded={showFolders}
          onClick={() => setShowFolders((v) => !v)}
        >
          <span className="dir-flip" aria-hidden="true">{showFolders ? '▾' : '▸'}</span> {t('nav.folders', { count: active.length })}
        </button>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => {
            setShowFolders(true);
            setDraft({ kind: 'new', parentId: null });
          }}
        >
          {t('common.new')}
        </button>
      </div>
      {(showFolders || draft?.kind === 'new') && (
        <ul className="tree">
          {renderTree(null, 0, active)}
          {draft?.kind === 'new' && draft.parentId === null && (
            <li>
              <InlineName initial="" depth={0} onDone={submitDraft} />
            </li>
          )}
        </ul>
      )}

      {archived.length > 0 && (
        <>
          <button type="button" className="sidebar-section as-button" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
            <span>
              <span className="dir-flip" aria-hidden="true">{showArchived ? '▾' : '▸'}</span> {t('common.archived', { count: archived.length })}
            </span>
          </button>
          {showArchived && (
            <ul className="tree archived">
              {archived.map((folder) => (
                <li key={folder.id}>
                  <div className={`folder-row ${selectedId === folder.id ? 'selected' : ''}`}>
                    <button
                      type="button"
                      className="folder-name"
                      aria-current={selectedId === folder.id ? 'page' : undefined}
                      onClick={() => onSelect(folder.id)}
                    >
                      {folder.name}
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => act(() => api.updateFolder(folder.id, { archived: false }))}
                    >
                      {t('common.restore')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <button
        type="button"
        className={`nav-row guide-link ${route.view === 'guide' ? 'selected' : ''}`}
        aria-current={route.view === 'guide' ? 'page' : undefined}
        onClick={() => go({ view: 'guide' })}
      >
        <span className="nav-icon" aria-hidden="true">?</span> {t('nav.guide')}
      </button>
      <button
        type="button"
        className={`nav-row ${route.view === 'settings' ? 'selected' : ''}`}
        aria-current={route.view === 'settings' ? 'page' : undefined}
        onClick={() => go({ view: 'settings' })}
      >
        <span className="nav-icon" aria-hidden="true">⚙</span> {t('nav.settings')}
      </button>
      <BackupAlert onOpen={() => go({ view: 'settings', section: 'data' })} />
    </aside>
    </>
  );
}

function InlineName({ initial, depth, onDone }: { initial: string; depth: number; onDone: (name: string) => void }) {
  const { bi } = useI18n();
  const [value, setValue] = useState(initial);
  // Enter, Escape and blur can all fire for one edit; only the first counts.
  const finished = useRef(false);
  const finish = (name: string) => {
    if (finished.current) return;
    finished.current = true;
    onDone(name);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    finish(value);
  };
  return (
    <form onSubmit={submit} style={{ paddingInlineStart: 8 + depth * 14 + 18 }} className="inline-name">
      <input
        autoFocus
        value={value}
        placeholder={bi('Folder name', 'اسم المجلد')}
        maxLength={100}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') finish('');
        }}
      />
    </form>
  );
}

function FolderMenu(props: {
  folder: Folder;
  onNewSub: () => void;
  onRename: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { bi } = useI18n();
  const [open, setOpen] = useState(false);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="menu" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button type="button" className="menu-trigger" aria-label={bi(`Actions for ${props.folder.name}`, `إجراءات ${props.folder.name}`)} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        ⋯
      </button>
      {open && (
        <div className="menu-list" role="menu">
          <button type="button" role="menuitem" onClick={pick(props.onNewSub)}>
            {bi('New sub-folder', 'مجلد فرعي جديد')}
          </button>
          <button type="button" role="menuitem" onClick={pick(props.onRename)}>
            {bi('Rename', 'إعادة تسمية')}
          </button>
          <button type="button" role="menuitem" onClick={pick(props.onArchive)}>
            {bi('Archive', 'أرشفة')}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={pick(props.onDelete)}>
            {bi('Delete', 'حذف')}
          </button>
        </div>
      )}
    </div>
  );
}

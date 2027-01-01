import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { GuidedTour } from './GuidedTour.tsx';
import { Sidebar } from './Sidebar.tsx';
import { BrandMark } from './BrandMark.tsx';
import { useI18n } from './i18n.tsx';
import { SearchView } from './SearchView.tsx';
import { navigate, useRoute } from './route.ts';
import type { Folder } from '../shared/types.ts';

const SavedView = lazy(() => import('./SavedView.tsx').then((m) => ({ default: m.SavedView })));
const SettingsView = lazy(() => import('./SettingsView.tsx').then((m) => ({ default: m.SettingsView })));
const ShopView = lazy(() => import('./ShopView.tsx').then((m) => ({ default: m.ShopView })));
const WatchView = lazy(() => import('./WatchView.tsx').then((m) => ({ default: m.WatchView })));
const CompareView = lazy(() => import('./CompareView.tsx').then((m) => ({ default: m.CompareView })));
const TrendsView = lazy(() => import('./TrendsView.tsx').then((m) => ({ default: m.TrendsView })));
const DiscoverView = lazy(() => import('./DiscoverView.tsx').then((m) => ({ default: m.DiscoverView })));
const CustomerWordsView = lazy(() => import('./CustomerWordsView.tsx').then((m) => ({ default: m.CustomerWordsView })));
const LibraryView = lazy(() => import('./LibraryView.tsx').then((m) => ({ default: m.LibraryView })));
const PriceMapView = lazy(() => import('./PriceMapView.tsx').then((m) => ({ default: m.PriceMapView })));
const ProductToolsView = lazy(() => import('./ProductToolsView.tsx').then((m) => ({ default: m.ProductToolsView })));
const GapsView = lazy(() => import('./GapsView.tsx').then((m) => ({ default: m.GapsView })));
const InsideView = lazy(() => import('./InsideView.tsx').then((m) => ({ default: m.InsideView })));
const TeardownView = lazy(() => import('./TeardownView.tsx').then((m) => ({ default: m.TeardownView })));
const PlaybookView = lazy(() => import('./PlaybookView.tsx').then((m) => ({ default: m.PlaybookView })));
const GuideView = lazy(() => import('./GuideView.tsx').then((m) => ({ default: m.GuideView })));

const TOUR_DONE_KEY = 'research-desk:tour-done';
const SIDEBAR_COLLAPSED_KEY = 'research-desk:sidebar-collapsed';

export function App() {
  const { t, bi } = useI18n();
  const route = useRoute();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourDone, setTourDone] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(TOUR_DONE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const reopenSidebarBtnRef = useRef<HTMLButtonElement>(null);
  const collapseSidebarBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    setNavOpen(false);
    setPaletteOpen(false);
    if (route.view !== 'search') setTourOpen(false);
  }, [route]);

  const toggleDesktopSidebar = useCallback(() => {
    const nextCollapsed = !sidebarCollapsed;
    setSidebarCollapsed(nextCollapsed);
    requestAnimationFrame(() => {
      if (nextCollapsed) reopenSidebarBtnRef.current?.focus();
      else collapseSidebarBtnRef.current?.focus();
    });
  }, [sidebarCollapsed]);

  const startTour = useCallback(() => {
    setNavOpen(false);
    setPaletteOpen(false);
    setSidebarCollapsed(false);
    if (route.view !== 'search') navigate({ view: 'search' });
    setTourOpen(true);
  }, [route.view]);

  const closeTour = useCallback((completed: boolean) => {
    setTourOpen(false);
    if (completed) {
      setTourDone(true);
      try {
        localStorage.setItem(TOUR_DONE_KEY, '1');
      } catch {
        // Ignore storage errors in restricted contexts.
      }
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement && document.activeElement.closest('#app-sidebar')) {
          menuBtnRef.current?.focus();
        }
        setNavOpen(false);
        setTourOpen(false);
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openPalette = useCallback(() => {
    setNavOpen(false);
    setTourOpen(false);
    setPaletteOpen(true);
  }, []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 900px)');
    const onMq = () => {
      if (!mq.matches) setNavOpen(false);
    };
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, []);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNavOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  const loadFolders = useCallback(() => {
    api
      .folders()
      .then((list) => {
        setFolders(list);
        setFoldersLoaded(true);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(loadFolders, [loadFolders]);

  // A deleted folder's page falls back to All saved (even when the last folder is removed).
  useEffect(() => {
    if (route.view === 'saved' && route.folderId !== null && foldersLoaded && !folders.some((f) => f.id === route.folderId)) {
      navigate({ view: 'saved', folderId: null });
    }
  }, [route, folders, foldersLoaded]);

  return (
    <div className={`layout ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <div className="mobile-topbar">
        <div className="mobile-topbar-start">
          <button
            ref={menuBtnRef}
            type="button"
            className="btn ghost small mobile-menu-btn"
            aria-expanded={navOpen}
            aria-controls="app-sidebar"
            aria-label={navOpen ? t('sidebar.closeMenu') : t('sidebar.openMenu')}
            onClick={() => setNavOpen((v) => !v)}
          >
            <span aria-hidden="true">☰</span>
            <span className="mobile-menu-label">{t('sidebar.menu')}</span>
          </button>
          <a className="mobile-brand" href="#/search" aria-label={t('sidebar.home')} title={t('sidebar.home')}>
            <BrandMark size={18} className="brand-mark" />
            <span>BrandPilot</span>
          </a>
        </div>
        <div className="mobile-topbar-actions">
          <button
            type="button"
            className="btn ghost small mobile-icon-btn"
            data-tour="mobile-jump"
            onClick={openPalette}
            aria-label={t('sidebar.quickJumpHint')}
            title={t('sidebar.quickJumpHint')}
          >
            <span aria-hidden="true">⌕</span>
            <span className="mobile-jump-label">{t('sidebar.quickJumpShort')}</span>
          </button>
          <button
            type="button"
            className="btn ghost small"
            data-tour="mobile-playbook"
            onClick={() => navigate({ view: 'playbook' })}
          >
            {t('sidebar.playbookShort')}
          </button>
        </div>
      </div>
      <Sidebar
        folders={folders}
        route={route}
        open={navOpen}
        desktopCollapsed={sidebarCollapsed}
        collapseBtnRef={collapseSidebarBtnRef}
        onToggleDesktopCollapse={toggleDesktopSidebar}
        onOpenPalette={openPalette}
        onClose={() => {
          setNavOpen(false);
          menuBtnRef.current?.focus();
        }}
        onChanged={loadFolders}
        onError={setError}
      />
      <div className="content">
        {sidebarCollapsed && (
          <div className="sidebar-reopen-bar">
            <a className="sidebar-reopen-brand" href="#/search" aria-label={t('sidebar.home')} title={t('sidebar.home')}>
              <BrandMark size={18} className="brand-mark" />
              <span>BrandPilot</span>
            </a>
            <button
              ref={reopenSidebarBtnRef}
              type="button"
              className="btn ghost small"
              aria-expanded={false}
              aria-controls="app-sidebar"
              aria-label={t('sidebar.show')}
              title={t('sidebar.show')}
              onClick={toggleDesktopSidebar}
            >
              <span className="dir-flip" aria-hidden="true">»</span>
            </button>
            <div className="sidebar-reopen-actions">
              <button type="button" className="btn ghost small" onClick={openPalette}>
                ⌕ {t('sidebar.quickJumpHint')}
              </button>
            </div>
          </div>
        )}
        {error && (
          <div className="alert shell-alert" role="alert">
            {error}
            <button type="button" className="btn ghost small" onClick={() => setError(null)}>
              {t('common.dismiss')}
            </button>
          </div>
        )}
        <Suspense fallback={<main className="main"><p className="muted">{bi('Loading…', 'جارٍ التحميل…')}</p></main>}>
          {route.view === 'search' && (
            <SearchView
              onStartTour={startTour}
              tourDone={tourDone}
              suppressAutoFocus={tourOpen || paletteOpen}
            />
          )}
          {route.view === 'shops' && <LibraryView />}
          {route.view === 'prices' && <PriceMapView />}
          {route.view === 'tools' && <ProductToolsView initialTab={route.tab} />}
          {route.view === 'gaps' && <GapsView />}
          {route.view === 'inside' && <InsideView />}
          {route.view === 'teardown' && <TeardownView key={route.id} id={route.id} />}
          {route.view === 'discover' && <DiscoverView />}
          {route.view === 'watch' && <WatchView />}
          {route.view === 'compare' && <CompareView />}
          {route.view === 'trends' && <TrendsView />}
          {route.view === 'words' && <CustomerWordsView />}
          {route.view === 'playbook' && <PlaybookView initialTab={route.tab} />}
          {route.view === 'guide' && <GuideView onStartTour={startTour} />}
          {route.view === 'settings' && <SettingsView section={route.section} onStartTour={startTour} />}
          {route.view === 'shop' && (
            <ShopView key={route.domain} domain={route.domain} folders={folders} onFoldersChanged={loadFolders} />
          )}
          {route.view === 'saved' && (
            <SavedView folderId={route.folderId} folders={folders} onFoldersChanged={loadFolders} />
          )}
        </Suspense>
      </div>
      <CommandPalette open={paletteOpen} onClose={closePalette} onStartTour={startTour} />
      <GuidedTour open={tourOpen && route.view === 'search'} onClose={closeTour} />
    </div>
  );
}

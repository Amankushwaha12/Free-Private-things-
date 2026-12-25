import {Suspense, lazy, useEffect, useMemo, useState} from 'react';
import {CategoryView} from './components/CategoryView';
import {CommandPalette} from './components/CommandPalette';
import {Header} from './components/Header';
import {HomeView} from './components/HomeView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ActiveToolContext, CATEGORY_THEMES} from './lib/categoryTheme';
import {LEGAL_COPYRIGHT_OWNER} from './lib/legalNotices';
import {
  getRouteFromLocation,
  navigateToCategoryPath,
  navigateToToolPath,
  subscribeToAppRoute,
  type AppRoute,
} from './lib/router';
import {syncRouteSeo} from './lib/seo';
import {
  applyThemeAndPattern,
  loadSavedPattern,
  loadSavedTheme,
  type PatternId,
  type ThemeId,
} from './lib/themes';
import {registerOfflineServiceWorker} from './lib/usePWAInstall';
import {getCategoryById, getToolById} from './tools/registry';
import type {ToolCategory} from './types/tool';

const LegalModal = lazy(() =>
  import('./components/LegalModal').then((m) => ({default: m.LegalModal})),
);

export default function App() {
  const [themeId, setThemeId] = useState<ThemeId>(() => loadSavedTheme());
  const [patternId, setPatternId] = useState<PatternId>(() =>
    loadSavedPattern(),
  );

  const [homeCategoryFilter, setHomeCategoryFilter] = useState<
    ToolCategory | 'all'
  >('all');
  const [route, setRoute] = useState<AppRoute>(() => getRouteFromLocation());
  const [legalOpen, setLegalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    registerOfflineServiceWorker();
  }, []);

  useEffect(() => {
    applyThemeAndPattern(themeId, patternId);
  }, [themeId, patternId]);

  useEffect(() => {
    return subscribeToAppRoute((nextRoute) => {
      setRoute(nextRoute);
      window.scrollTo({top: 0, behavior: 'auto'});
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openTool = (toolId: string) => {
    setRoute({kind: 'tool', toolId});
    navigateToToolPath(toolId);
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const openCategoryPage = (category: ToolCategory) => {
    setRoute({kind: 'category', category});
    navigateToCategoryPath(category);
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const goHome = () => {
    setHomeCategoryFilter('all');
    setRoute({kind: 'home'});
    navigateToToolPath(null);
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const activeToolId = route.kind === 'tool' ? route.toolId : null;
  const activeCategoryPage = route.kind === 'category' ? route.category : null;

  const activeTool = getToolById(activeToolId) ?? null;
  const activeCategoryMeta = getCategoryById(activeCategoryPage) ?? null;
  const ToolComponent = activeTool?.component ?? null;

  useEffect(() => {
    syncRouteSeo(activeTool, activeCategoryMeta);
  }, [activeTool, activeCategoryMeta]);

  const activeContext = useMemo(
    () => ({
      tool: activeTool,
      theme: activeTool
        ? CATEGORY_THEMES[activeTool.category]
        : activeCategoryPage
          ? CATEGORY_THEMES[activeCategoryPage]
          : CATEGORY_THEMES.organize,
    }),
    [activeTool, activeCategoryPage],
  );

  const isToolActive = Boolean(ToolComponent && activeTool);

  return (
    <div
      className={`relative text-[var(--text-primary)] transition-colors duration-150 ${
        isToolActive ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Subtle royalty-free procedural geometric background pattern */}
      <div
        aria-hidden="true"
        className="pagely-pattern-layer"
        data-pattern={patternId}
      />

      <div
        className={`relative z-10 flex flex-col ${
          isToolActive ? 'h-full min-h-0 overflow-hidden' : 'min-h-screen'
        }`}
      >
        <Header
          themeId={themeId}
          patternId={patternId}
          onSelectTheme={setThemeId}
          onSelectPattern={setPatternId}
          activeCategory={homeCategoryFilter}
          activeCategoryPage={activeCategoryPage}
          activeToolId={activeToolId}
          activeToolCategory={activeTool?.category ?? null}
          onOpenCategoryPage={openCategoryPage}
          onOpenTool={openTool}
          onGoHome={goHome}
        />

        <div
          className={
            isToolActive
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'flex-1'
          }
        >
          <ActiveToolContext.Provider value={activeContext}>
            {ToolComponent && activeTool ? (
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center p-8 text-sm font-medium text-[var(--text-muted)]">
                    Loading {activeTool.name}...
                  </div>
                }
              >
                <ToolComponent key={activeTool.id} onBack={goHome} />
              </Suspense>
            ) : activeCategoryPage ? (
              <CategoryView
                key={`cat-page-${activeCategoryPage}`}
                category={activeCategoryPage}
                onOpenTool={openTool}
                onOpenCategoryPage={openCategoryPage}
                onGoHome={goHome}
              />
            ) : (
              <HomeView
                activeCategory={homeCategoryFilter}
                onSelectCategory={setHomeCategoryFilter}
                onOpenTool={openTool}
                onOpenCommandPalette={() => setPaletteOpen(true)}
              />
            )}
          </ActiveToolContext.Provider>
        </div>

        {/* Persistent offline privacy & legal compliance footer (shown on Home & Category Hub pages) */}
        {!isToolActive && (
          <footer className="mt-12 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-xs">
            <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--text-muted)] sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium text-[var(--text-secondary)]">
                  &copy; {new Date().getFullYear()} Lobaverse
                </span>
                <span aria-hidden="true">&middot;</span>
                <span>100% offline in your browser · Zero uploads · Zero tracking</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <PWAInstallButton variant="footer" />
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="font-semibold text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[#2563EB] hover:underline dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  Quick Jump (Ctrl+K)
                </button>
                <a
                  href="https://lobaverse.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#2563EB] underline-offset-4 transition-colors hover:underline dark:text-[#60A5FA]"
                >
                  Visit Lobaverse
                </a>
                <button
                  type="button"
                  onClick={() => setLegalOpen(true)}
                  className="font-semibold text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[#2563EB] hover:underline dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  Legal &amp; Open Source Licences
                </button>
              </div>
            </div>
          </footer>
        )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        activeToolId={activeToolId}
        themeId={themeId}
        patternId={patternId}
        onOpenTool={openTool}
        onGoHome={goHome}
        onSelectTheme={setThemeId}
        onSelectPattern={setPatternId}
      />

      <OfflineIndicator />

      {legalOpen && (
        <Suspense fallback={null}>
          <LegalModal open={legalOpen} onClose={() => setLegalOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

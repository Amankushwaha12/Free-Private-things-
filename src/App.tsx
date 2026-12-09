import {useEffect, useMemo, useState} from 'react';
import {Header} from './components/Header';
import {HomeView} from './components/HomeView';
import {LegalModal} from './components/LegalModal';
import {ActiveToolContext, CATEGORY_THEMES} from './lib/categoryTheme';
import {LEGAL_COPYRIGHT_OWNER} from './lib/legalNotices';
import {
  getToolIdFromLocation,
  navigateToToolPath,
  subscribeToRouteChange,
} from './lib/router';
import {syncRouteSeo} from './lib/seo';
import {getToolById} from './tools/registry';
import type {ToolCategory} from './types/tool';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('folio-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage access restrictions on file:// or private browsing
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [activeCategory, setActiveCategory] = useState<ToolCategory | 'all'>('all');
  const [activeToolId, setActiveToolId] = useState<string | null>(() =>
    getToolIdFromLocation(),
  );
  const [legalOpen, setLegalOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      // Only stores light/dark preference — never stores any file content or metadata
      window.localStorage.setItem('folio-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  useEffect(() => {
    return subscribeToRouteChange((toolId) => {
      setActiveToolId(toolId);
      window.scrollTo({top: 0, behavior: 'auto'});
    });
  }, []);

  const openTool = (toolId: string) => {
    setActiveToolId(toolId);
    navigateToToolPath(toolId);
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const goHome = () => {
    setActiveToolId(null);
    navigateToToolPath(null);
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const selectCategory = (cat: ToolCategory | 'all') => {
    setActiveCategory(cat);
    if (activeToolId) {
      goHome();
    }
  };

  const activeTool = getToolById(activeToolId) ?? null;
  const ToolComponent = activeTool?.component ?? null;

  useEffect(() => {
    syncRouteSeo(activeTool);
  }, [activeTool]);

  const activeContext = useMemo(
    () => ({
      tool: activeTool,
      theme: activeTool
        ? CATEGORY_THEMES[activeTool.category]
        : CATEGORY_THEMES.organize,
    }),
    [activeTool],
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-150">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        activeCategory={activeCategory}
        activeToolId={activeToolId}
        activeToolCategory={activeTool?.category ?? null}
        onSelectCategory={selectCategory}
        onGoHome={goHome}
      />

      <div className="flex-1">
        <ActiveToolContext.Provider value={activeContext}>
          {ToolComponent && activeTool ? (
            <ToolComponent key={activeTool.id} onBack={goHome} />
          ) : (
            <HomeView
              activeCategory={activeCategory}
              onSelectCategory={selectCategory}
              onOpenTool={openTool}
            />
          )}
        </ActiveToolContext.Provider>
      </div>

      {/* Persistent offline privacy & legal compliance footer */}
      <footer className="mt-12 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--text-muted)] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-[var(--text-secondary)]">
              &copy; {new Date().getFullYear()} {LEGAL_COPYRIGHT_OWNER}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>100% offline in your browser · Zero uploads · Zero tracking</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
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

      <LegalModal open={legalOpen} onClose={() => setLegalOpen(false)} />
    </div>
  );
}

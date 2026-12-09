import {useEffect, useMemo, useState} from 'react';
import {Header} from './components/Header';
import {HomeView} from './components/HomeView';
import {ActiveToolContext, CATEGORY_THEMES} from './lib/categoryTheme';
import {getToolById} from './tools/registry';
import type {ToolCategory} from './types/tool';

function parseHashToolId(): string | null {
  const hash = window.location.hash;
  if (hash.startsWith('#tool/')) {
    const id = hash.slice(6).trim();
    return getToolById(id) ? id : null;
  }
  return null;
}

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
    parseHashToolId(),
  );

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
    const onHashChange = () => {
      setActiveToolId(parseHashToolId());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openTool = (toolId: string) => {
    setActiveToolId(toolId);
    try {
      window.location.hash = `tool/${toolId}`;
    } catch {
      // Ignore
    }
    window.scrollTo({top: 0, behavior: 'auto'});
  };

  const goHome = () => {
    setActiveToolId(null);
    try {
      window.location.hash = '';
    } catch {
      // Ignore
    }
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
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-150">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        activeCategory={activeCategory}
        activeToolId={activeToolId}
        activeToolCategory={activeTool?.category ?? null}
        onSelectCategory={selectCategory}
        onGoHome={goHome}
      />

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
  );
}

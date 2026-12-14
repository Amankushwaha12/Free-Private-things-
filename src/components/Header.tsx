import {
  ArrowRight,
  ChevronDown,
  LayoutGrid,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {MouseEvent as ReactMouseEvent} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {getCategoryPath, getToolPath} from '../lib/router';
import type {PatternId, ThemeId} from '../lib/themes';
import {CATEGORIES, TOOL_REGISTRY} from '../tools/registry';
import type {ToolCategory, ToolDefinition} from '../types/tool';
import {ThemeMenu} from './ThemeMenu';

interface HeaderProps {
  themeId: ThemeId;
  patternId: PatternId;
  onSelectTheme: (id: ThemeId) => void;
  onSelectPattern: (id: PatternId) => void;
  activeCategory: ToolCategory | 'all';
  activeCategoryPage: ToolCategory | null;
  activeToolId: string | null;
  activeToolCategory?: ToolCategory | null;
  onOpenCategoryPage: (cat: ToolCategory) => void;
  onOpenTool: (toolId: string) => void;
  onGoHome: () => void;
}

export function Header({
  themeId,
  patternId,
  onSelectTheme,
  onSelectPattern,
  activeCategory,
  activeCategoryPage,
  activeToolId,
  activeToolCategory,
  onOpenCategoryPage,
  onOpenTool,
  onGoHome,
}: HeaderProps) {
  const [hoveredCat, setHoveredCat] = useState<ToolCategory | 'all' | null>(null);
  const [pinnedCat, setPinnedCat] = useState<ToolCategory | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const openPanelCat = pinnedCat ?? hoveredCat;

  const toolsByCategory = useMemo(() => {
    const map = new Map<ToolCategory, ToolDefinition[]>();
    for (const cat of CATEGORIES) {
      map.set(
        cat.id,
        TOOL_REGISTRY.filter((t) => t.category === cat.id),
      );
    }
    return map;
  }, []);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleHoverClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setHoveredCat(null);
    }, 150);
  };

  const closeAllMenus = () => {
    clearCloseTimer();
    setHoveredCat(null);
    setPinnedCat(null);
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setPinnedCat(null);
        setHoveredCat(null);
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedCat(null);
        setHoveredCat(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearCloseTimer();
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleNavEnter = (cat: ToolCategory | 'all') => {
    clearCloseTimer();
    setHoveredCat(cat);
    // If another category was pinned by click, smoothly follow hover to the new item
    if (pinnedCat && pinnedCat !== cat) {
      setPinnedCat(null);
    }
  };

  const handleAllToolsClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    closeAllMenus();
    onGoHome();
  };

  const handleNavClick = (
    e: ReactMouseEvent<HTMLAnchorElement>,
    cat: ToolCategory,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    clearCloseTimer();

    // First click opens & pins the feature dropdown panel;
    // Clicking a second time (click twice) opens that category's dedicated page!
    if (pinnedCat === cat) {
      closeAllMenus();
      onOpenCategoryPage(cat);
    } else {
      setPinnedCat(cat);
      setHoveredCat(null);
    }
  };

  const handlePanelToolClick = (
    e: ReactMouseEvent<HTMLAnchorElement>,
    toolId: string,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    closeAllMenus();
    onOpenTool(toolId);
  };

  const handlePanelCategoryLinkClick = (
    e: ReactMouseEvent<HTMLAnchorElement>,
    cat: ToolCategory,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    closeAllMenus();
    onOpenCategoryPage(cat);
  };

  const isOnHome = !activeToolId && !activeCategoryPage;
  const activePanelMeta =
    openPanelCat && openPanelCat !== 'all'
      ? CATEGORIES.find((c) => c.id === openPanelCat) ?? null
      : null;
  const activePanelTools =
    openPanelCat && openPanelCat !== 'all'
      ? toolsByCategory.get(openPanelCat) ?? []
      : [];
  const activePanelTheme =
    openPanelCat && openPanelCat !== 'all'
      ? CATEGORY_THEMES[openPanelCat]
      : null;

  return (
    <header
      ref={headerRef}
      onMouseLeave={scheduleHoverClose}
      onMouseEnter={clearCloseTimer}
      className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-sm"
    >
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line LOBA VERSE | QUICKPDFTOOLS brand lockup */}
        <a
          href="/"
          onClick={handleAllToolsClick}
          className="group inline-flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Loba Verse QuickPDFTools home"
        >
          <span className="inline-flex items-baseline gap-1.5 text-[15px] uppercase tracking-[0.22em] text-[var(--text-primary)] transition-colors group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA]">
            <span className="font-bold">LOBA</span>
            <span className="font-normal opacity-90">VERSE</span>
          </span>
          <span
            aria-hidden="true"
            className="h-4 w-px bg-[var(--border-strong)]"
          />
          <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--text-secondary)]">
            QuickPDFTools
          </span>
        </a>

        {/* Zone 2: All Tools landing return + 5 hoverable / click-twice category links */}
        <nav
          aria-label="Tool categories"
          className="hidden md:flex items-center gap-1 lg:gap-1.5 text-sm font-medium"
        >
          <a
            href="/"
            onMouseEnter={() => handleNavEnter('all')}
            onFocus={() => handleNavEnter('all')}
            onClick={handleAllToolsClick}
            aria-expanded={openPanelCat === 'all'}
            aria-haspopup="true"
            title={`Click to return to the All Tools landing page, or hover to browse all ${TOOL_REGISTRY.length} tools`}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openPanelCat === 'all'
                ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold dark:bg-[#172554] dark:text-[#93C5FD]'
                : isOnHome && activeCategory === 'all'
                  ? 'text-[#1D4ED8] font-semibold dark:text-[#93C5FD]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>All Tools</span>
            {isOnHome && activeCategory === 'all' && openPanelCat !== 'all' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-3 -bottom-[11px] h-0.5 bg-[#2563EB] dark:bg-[#60A5FA]"
              />
            )}
          </a>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px bg-[var(--border-subtle)]"
          />

          {CATEGORIES.map((item) => {
            const theme = CATEGORY_THEMES[item.id];
            const isPanelOpen = openPanelCat === item.id;
            const isPinned = pinnedCat === item.id;
            const isCurrentRoute = activeToolId
              ? activeToolCategory === item.id
              : activeCategoryPage === item.id || activeCategory === item.id;

            return (
              <a
                key={item.id}
                href={getCategoryPath(item.id)}
                onMouseEnter={() => handleNavEnter(item.id)}
                onFocus={() => handleNavEnter(item.id)}
                onClick={(e) => handleNavClick(e, item.id)}
                aria-expanded={isPanelOpen}
                aria-haspopup="true"
                title={
                  isPinned
                    ? `Click again to open the ${item.label} page`
                    : `Hover or click to browse ${item.label} tools; click twice to open the ${item.label} page`
                }
                className={`relative inline-flex items-center gap-1 rounded-lg px-2.5 lg:px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isPanelOpen
                    ? `${theme.softBg} ${theme.text} font-semibold`
                    : isCurrentRoute
                      ? `${theme.text} font-semibold`
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{item.label}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-70 transition-transform duration-150 ${
                    isPanelOpen ? 'rotate-180 opacity-100' : ''
                  }`}
                  aria-hidden="true"
                />
                {isCurrentRoute && !isPanelOpen && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-3 -bottom-[11px] h-0.5 ${theme.navBar}`}
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Mobile tools trigger + Appearance / Theme menu trigger */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label="Browse all PDF tools"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            )}
            <span>All Tools</span>
          </button>

          <ThemeMenu
            themeId={themeId}
            patternId={patternId}
            onSelectTheme={onSelectTheme}
            onSelectPattern={onSelectPattern}
          />
        </div>
      </div>

      {/* Desktop Hover Overview Panel for "All Tools" (all tools across 5 columns) */}
      {openPanelCat === 'all' && (
        <div
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleHoverClose}
          className="hidden md:block absolute inset-x-0 top-full z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/98 shadow-2xl backdrop-blur-md"
        >
          <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-6 lg:px-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-baseline gap-2.5">
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  All Offline PDF Tools
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  ({TOOL_REGISTRY.length} tools · 100% in-browser)
                </span>
              </div>
              <a
                href="/"
                onClick={handleAllToolsClick}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                <span>Go to landing page</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-5 lg:grid-cols-5">
              {CATEGORIES.map((cat) => {
                const theme = CATEGORY_THEMES[cat.id];
                const tools = toolsByCategory.get(cat.id) ?? [];
                return (
                  <div key={`mega-all-${cat.id}`} className="min-w-0">
                    <a
                      href={getCategoryPath(cat.id)}
                      onClick={(e) => handlePanelCategoryLinkClick(e, cat.id)}
                      className={`mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:underline ${theme.text}`}
                    >
                      <span>{cat.label}</span>
                      <span className="font-mono text-[10px] opacity-75">
                        ({tools.length})
                      </span>
                    </a>
                    <ul className="space-y-1">
                      {tools.map((tool) => {
                        const Icon = tool.icon;
                        const isActiveTool = activeToolId === tool.id;
                        return (
                          <li key={`mega-all-tool-${tool.id}`}>
                            <a
                              href={getToolPath(tool.id)}
                              onClick={(e) => handlePanelToolClick(e, tool.id)}
                              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                                isActiveTool
                                  ? `${theme.softBg} ${theme.text} font-semibold`
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Icon
                                className={`h-3.5 w-3.5 shrink-0 ${theme.text}`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{tool.name}</span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Desktop Hover / Single-Click Feature Mega-Panel for a Category */}
      {openPanelCat &&
        openPanelCat !== 'all' &&
        activePanelMeta &&
        activePanelTheme && (
        <div
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleHoverClose}
          className="hidden md:block absolute inset-x-0 top-full z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/98 shadow-2xl backdrop-blur-md"
        >
          <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-6 lg:px-8">
            {/* Panel header row */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-baseline gap-2.5">
                <span className={`text-sm font-bold ${activePanelTheme.text}`}>
                  {activePanelMeta.label} Tools
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  ({activePanelTools.length})
                </span>
                <span className="hidden text-xs text-[var(--text-secondary)] lg:inline">
                  — {activePanelMeta.description}
                </span>
              </div>

              <a
                href={getCategoryPath(activePanelMeta.id)}
                onClick={(e) => handlePanelCategoryLinkClick(e, activePanelMeta.id)}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors hover:underline ${activePanelTheme.text}`}
              >
                <span>Open {activePanelMeta.label} page</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            {/* Tool grid inside hover panel */}
            <div
              className={`grid gap-2.5 ${
                activePanelTools.length >= 6
                  ? 'grid-cols-2 lg:grid-cols-4'
                  : activePanelTools.length >= 4
                    ? 'grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-3'
              }`}
            >
              {activePanelTools.map((tool) => {
                const Icon = tool.icon;
                const isActiveTool = activeToolId === tool.id;
                return (
                  <a
                    key={`nav-tool-${tool.id}`}
                    href={getToolPath(tool.id)}
                    onClick={(e) => handlePanelToolClick(e, tool.id)}
                    className={`group flex items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isActiveTool
                        ? `${activePanelTheme.softBg} ${activePanelTheme.softBorder}`
                        : `border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 hover:bg-[var(--bg-surface)] ${activePanelTheme.hoverBorder}`
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${activePanelTheme.iconBox}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                          {tool.name}
                        </span>
                        <ArrowRight
                          className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 ${activePanelTheme.text}`}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]">
                        {tool.shortDescription}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>

            {/* Helpful interaction footer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
              <span>
                {pinnedCat === openPanelCat
                  ? `Panel pinned — click "${activePanelMeta.label}" once more to open the full ${activePanelMeta.label} page.`
                  : `Click any tool to start immediately, or click "${activePanelMeta.label}" twice to open its category page.`}
              </span>
              <a
                href="/"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  closeAllMenus();
                  onGoHome();
                }}
                className="font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
              >
                View all {TOOL_REGISTRY.length} tools
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Full Feature List Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden max-h-[78vh] overflow-y-auto border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 shadow-xl">
          <a
            href="/"
            onClick={handleAllToolsClick}
            className="mb-4 flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-xs font-bold text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>All Tools — Landing Page ({TOOL_REGISTRY.length})</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          </a>

          <div className="space-y-5">
            {CATEGORIES.map((cat) => {
              const theme = CATEGORY_THEMES[cat.id];
              const tools = toolsByCategory.get(cat.id) ?? [];
              return (
                <div key={`mob-${cat.id}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <span className={`text-xs font-bold uppercase tracking-wider ${theme.text}`}>
                      {cat.label} ({tools.length})
                    </span>
                    <a
                      href={getCategoryPath(cat.id)}
                      onClick={(e) => handlePanelCategoryLinkClick(e, cat.id)}
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${theme.text}`}
                    >
                      <span>Open page</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {tools.map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <a
                          key={`mob-tool-${tool.id}`}
                          href={getToolPath(tool.id)}
                          onClick={(e) => handlePanelToolClick(e, tool.id)}
                          className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
                        >
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${theme.text}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{tool.name}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}

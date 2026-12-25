import {
  ArrowRight,
  Command,
  FileUp,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent, MouseEvent} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {setPendingHandoff} from '../lib/fileHandoff';
import {formatBytes} from '../lib/formatHelpers';
import {getToolPath} from '../lib/router';
import {CATEGORIES, TOOL_REGISTRY} from '../tools/registry';
import type {ToolCategory, ToolDefinition} from '../types/tool';
import {LobaverseIntro} from './LobaverseIntro';
import {PWAInstallButton} from './PWAInstallButton';

interface HomeViewProps {
  activeCategory: ToolCategory | 'all';
  onSelectCategory: (cat: ToolCategory | 'all') => void;
  onOpenTool: (toolId: string) => void;
  onOpenCommandPalette: () => void;
}

const QUICK_DROP_TOOL_IDS = [
  'compress',
  'merge',
  'split',
  'sign',
  'edit-pdf',
  'redact',
  'flatten',
  'grayscale',
  'resize',
] as const;

export function HomeView({
  activeCategory,
  onSelectCategory,
  onOpenTool,
  onOpenCommandPalette,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const quickFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOL_REGISTRY.filter((tool) => {
      const catMatch =
        activeCategory === 'all' || tool.category === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.shortDescription.toLowerCase().includes(q) ||
        tool.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [query, activeCategory]);

  const popularTools = useMemo(
    () => TOOL_REGISTRY.filter((t) => t.popular),
    [],
  );

  const quickDropTools = useMemo(
    () =>
      QUICK_DROP_TOOL_IDS.map((id) =>
        TOOL_REGISTRY.find((t) => t.id === id),
      ).filter((t): t is ToolDefinition => Boolean(t)),
    [],
  );

  const grouped = useMemo(() => {
    const map = new Map<ToolCategory, ToolDefinition[]>();
    for (const cat of CATEGORIES) {
      const list = filteredTools.filter((t) => t.category === cat.id);
      if (list.length > 0) {
        map.set(cat.id, list);
      }
    }
    return map;
  }, [filteredTools]);

  const showQuickStart = activeCategory === 'all' && !query.trim();

  const handleIncomingHomeFiles = (files: File[]) => {
    const pdfs = files.filter(
      (f) =>
        f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfs.length === 0) {
      setDropError('Please drop a PDF file (.pdf). For images, open JPG to PDF.');
      return;
    }
    setDropError(null);
    if (pdfs.length >= 2) {
      // Multiple PDFs dropped at once -> jump straight into Merge PDF!
      setPendingHandoff(pdfs, 'merge');
      onOpenTool('merge');
      return;
    }
    setDroppedFiles(pdfs);
  };

  const handleHeroDragOver = (e: DragEvent<HTMLElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setDraggingOver(true);
    }
  };

  const handleHeroDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDraggingOver(false);
    }
  };

  const handleHeroDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      handleIncomingHomeFiles(files);
    }
  };

  const handleQuickInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) handleIncomingHomeFiles(files);
    e.target.value = '';
  };

  const handleLaunchWithDroppedFile = (toolId: string) => {
    if (droppedFiles.length > 0) {
      setPendingHandoff(droppedFiles, toolId);
      setDroppedFiles([]);
    }
    onOpenTool(toolId);
  };

  const handleToolLinkClick = (
    e: MouseEvent<HTMLAnchorElement>,
    toolId: string,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (droppedFiles.length > 0) {
      setPendingHandoff(droppedFiles, toolId);
      setDroppedFiles([]);
    }
    onOpenTool(toolId);
  };

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Clean Hero, Universal Drop Target & Search */}
      <section
        onDragOver={handleHeroDragOver}
        onDragLeave={handleHeroDragLeave}
        onDrop={handleHeroDrop}
        className={`mb-10 rounded-2xl border p-6 sm:p-8 transition-colors ${
          draggingOver
            ? 'border-[#2563EB] bg-[#EFF6FF] dark:border-[#60A5FA] dark:bg-[#172554]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
        }`}
      >
        <input
          ref={quickFileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          onChange={handleQuickInputChange}
          className="sr-only"
          aria-label="Choose a PDF file to start immediately"
        />

        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#059669] dark:text-[#34D399]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Offline &amp; private: no uploads</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('lobaverse-intro')
                    ?.scrollIntoView({behavior: 'smooth'})
                }
                className="inline-flex items-center gap-1.5 text-[#2563EB] underline-offset-4 hover:underline dark:text-[#60A5FA] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Crafted by Lobaverse</span>
              </button>
              <PWAInstallButton variant="inline" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl [text-wrap:balance]">
              {draggingOver
                ? 'Drop your PDF here to pick a tool'
                : 'What would you like to do with your PDF?'}
            </h1>
            <p className="mt-2.5 text-base text-[var(--text-secondary)]">
              Pick a color-coded tool below, or{' '}
              <button
                type="button"
                onClick={() => quickFileInputRef.current?.click()}
                className="font-semibold text-[#2563EB] underline-offset-4 hover:underline dark:text-[#60A5FA] cursor-pointer"
              >
                drop a PDF right here
              </button>{' '}
              to jump straight into any workflow.
            </p>
          </div>

          <div className="w-full lg:w-96">
            <label htmlFor="tool-search" className="sr-only">
              Find a PDF tool
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                id="tool-search"
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a tool (e.g. compress, merge, sign)..."
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] pl-10 pr-20 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  title="Open quick command palette (Ctrl+K or Cmd+K)"
                  className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Command className="h-3 w-3" aria-hidden="true" />
                  <span>K</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Universal Drop-on-Home Quick Action Strip */}
        {dropError && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B] dark:border-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
          >
            <span>{dropError}</span>
            <button
              type="button"
              onClick={() => setDropError(null)}
              aria-label="Dismiss drop error"
              className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {droppedFiles.length > 0 && (
          <div className="mt-5 rounded-xl border border-[#93C5FD] bg-[#EFF6FF] p-4 dark:border-[#1E40AF] dark:bg-[#172554]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileUp
                  className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]"
                  aria-hidden="true"
                />
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                  Ready to open:{' '}
                  <span className="font-mono font-semibold">
                    {droppedFiles[0].name}
                  </span>{' '}
                  <span className="font-mono font-normal tabular-nums text-[var(--text-secondary)]">
                    ({formatBytes(droppedFiles[0].size)})
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDroppedFiles([])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Choose a tool below (or click any tool card on the page) to open
              this PDF pre-loaded:
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {quickDropTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={`quick-${tool.id}`}
                    type="button"
                    onClick={() => handleLaunchWithDroppedFile(tool.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[#2563EB] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#93C5FD] cursor-pointer"
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tool.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Color-coded Category Filter Buttons */}
        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={activeCategory === 'all'}
            onClick={() => onSelectCategory('all')}
            className={`h-10 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'all'
                ? 'bg-[#0F172A] text-white dark:bg-[#F8FAFC] dark:text-[#0F172A]'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            All tools ({TOOL_REGISTRY.length})
          </button>
          {CATEGORIES.map((cat) => {
            const theme = CATEGORY_THEMES[cat.id];
            const count = TOOL_REGISTRY.filter(
              (t) => t.category === cat.id,
            ).length;
            const selected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => onSelectCategory(cat.id)}
                className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? `${theme.solidBg} border-transparent`
                    : `${theme.softBg} ${theme.softBorder} ${theme.text} hover:brightness-95 dark:hover:brightness-115`
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Start: Most Common Tasks */}
      {showQuickStart && (
        <section aria-labelledby="quick-start-heading" className="mb-12">
          <div className="mb-4">
            <h2
              id="quick-start-heading"
              className="text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              Most popular tasks
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Jump straight into the everyday tools people use most.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {popularTools.map((tool) => {
              const Icon = tool.icon;
              const theme = CATEGORY_THEMES[tool.category];
              return (
                <a
                  key={`pop-${tool.id}`}
                  href={getToolPath(tool.id)}
                  onClick={(e) => handleToolLinkClick(e, tool.id)}
                  className={`group flex items-center gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${theme.hoverBorder}`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${theme.iconBox}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {tool.name}
                      </h3>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${theme.text}`}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {tool.shortDescription}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Color-Coded Tool Groups */}
      {grouped.size === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-12 text-center">
          <p className="text-base font-semibold text-[var(--text-primary)]">
            No tools match &ldquo;{query}&rdquo;
          </p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Try typing a simple word like compress, merge, split, flatten,
            grayscale, resize, or sign.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onSelectCategory('all');
            }}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            Show all {TOOL_REGISTRY.length} tools
          </button>
        </div>
      ) : (
        <div className="space-y-12">
          {CATEGORIES.map((cat) => {
            const tools = grouped.get(cat.id);
            if (!tools) return null;
            const theme = CATEGORY_THEMES[cat.id];
            return (
              <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <h2
                      id={`cat-${cat.id}`}
                      className={`text-lg font-bold tracking-tight ${theme.text}`}
                    >
                      {cat.label}
                    </h2>
                    <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                      {cat.description}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {tools.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <a
                        key={tool.id}
                        href={getToolPath(tool.id)}
                        onClick={(e) => handleToolLinkClick(e, tool.id)}
                        className={`group flex flex-col items-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${theme.hoverBorder}`}
                      >
                        <div
                          className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${theme.iconBox}`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">
                          {tool.name}
                        </h3>
                        <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {tool.shortDescription}
                        </p>
                        <span
                          className={`mt-4 inline-flex items-center gap-1 text-xs font-semibold ${theme.text}`}
                        >
                          <span>Open tool</span>
                          <ArrowRight
                            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </a>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <LobaverseIntro onOpenTool={onOpenTool} />
    </main>
  );
}

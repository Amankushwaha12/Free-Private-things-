import {ArrowRight, Search, ShieldCheck, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {CATEGORIES, TOOL_REGISTRY} from '../tools/registry';
import type {ToolCategory, ToolDefinition} from '../types/tool';

interface HomeViewProps {
  activeCategory: ToolCategory | 'all';
  onSelectCategory: (cat: ToolCategory | 'all') => void;
  onOpenTool: (toolId: string) => void;
}

export function HomeView({
  activeCategory,
  onSelectCategory,
  onOpenTool,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Simple, welcoming Hero & Search */}
      <section className="mb-10 border-b border-[#E4E7EC] pb-8 dark:border-[#1F2937]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Offline &amp; private: no uploads</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-[#F3F4F6] [text-wrap:balance]">
              What would you like to do with your PDF?
            </h1>
            <p className="mt-2.5 text-base text-[#526071] dark:text-[#9CA3AF]">
              Pick a color-coded tool below. Every tool follows three simple steps:
              pick your file, adjust options, and download.
            </p>
          </div>

          <div className="w-full lg:w-96">
            <label htmlFor="tool-search" className="sr-only">
              Find a PDF tool
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="tool-search"
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a tool (e.g. merge, sign, crop)..."
                className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] pl-10 pr-9 text-sm text-[#111827] placeholder:text-[#64748B] transition-colors focus:border-[#2563EB] dark:border-[#253143] dark:bg-[#131A26] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280] dark:focus:border-[#60A5FA]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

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
                ? 'bg-[#111827] text-white dark:bg-[#F3F4F6] dark:text-[#0B0F17]'
                : 'bg-[#FFFFFF] text-[#526071] border border-[#E4E7EC] hover:text-[#111827] dark:bg-[#131A26] dark:text-[#9CA3AF] dark:border-[#1F2937] dark:hover:text-[#F3F4F6]'
            }`}
          >
            All tools ({TOOL_REGISTRY.length})
          </button>
          {CATEGORIES.map((cat) => {
            const theme = CATEGORY_THEMES[cat.id];
            const count = TOOL_REGISTRY.filter((t) => t.category === cat.id).length;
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
                    : `${theme.softBg} ${theme.softBorder} ${theme.text} hover:brightness-95 dark:hover:brightness-110`
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono text-[11px] opacity-80">({count})</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Start: Most Common Tasks */}
      {showQuickStart && (
        <section aria-labelledby="quick-start-heading" className="mb-12">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <div>
              <h2
                id="quick-start-heading"
                className="text-base font-bold tracking-tight text-[#111827] dark:text-[#F3F4F6]"
              >
                Most popular tasks
              </h2>
              <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">
                The fastest way to jump into everyday PDF jobs.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {popularTools.map((tool) => {
              const Icon = tool.icon;
              const theme = CATEGORY_THEMES[tool.category];
              return (
                <button
                  key={`pop-${tool.id}`}
                  type="button"
                  onClick={() => onOpenTool(tool.id)}
                  className={`group flex items-center gap-4 rounded-xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${theme.softBg} ${theme.softBorder} ${theme.hoverBorder}`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${theme.iconBox}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6]">
                        {tool.name}
                      </h3>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${theme.text}`}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#526071] dark:text-[#CBD5E1]">
                      {tool.shortDescription}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Color-Coded Tool Groups */}
      {grouped.size === 0 ? (
        <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-12 text-center dark:border-[#1F2937] dark:bg-[#131A26]">
          <p className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
            No tools match &ldquo;{query}&rdquo;
          </p>
          <p className="mt-1 text-sm text-[#526071] dark:text-[#9CA3AF]">
            Try typing a simple word like merge, split, rotate, photo, sign, black out, or compare.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onSelectCategory('all');
            }}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            Show all 20 tools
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
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[#E4E7EC] pb-3 dark:border-[#1F2937]">
                  <div>
                    <h2
                      id={`cat-${cat.id}`}
                      className={`text-lg font-bold tracking-tight ${theme.text}`}
                    >
                      {cat.label}
                    </h2>
                    <p className="mt-0.5 text-sm text-[#526071] dark:text-[#9CA3AF]">
                      {cat.description}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#64748B] dark:text-[#9CA3AF]">
                    {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {tools.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => onOpenTool(tool.id)}
                        className={`group flex flex-col items-start rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 text-left transition-all duration-150 hover:-translate-y-0.5 dark:border-[#1F2937] dark:bg-[#131A26] cursor-pointer ${theme.hoverBorder}`}
                      >
                        <div
                          className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${theme.iconBox}`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <h3 className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6]">
                          {tool.name}
                        </h3>
                        <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#526071] dark:text-[#9CA3AF]">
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
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Quiet privacy footer */}
      <footer className="mt-16 border-t border-[#E4E7EC] pt-6 text-xs text-[#64748B] dark:border-[#1F2937] dark:text-[#6B7280]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Folio PDF Toolkit · Works completely offline on your device</span>
          <span>Zero uploads · Zero tracking · Files stay in your browser</span>
        </div>
      </footer>
    </main>
  );
}

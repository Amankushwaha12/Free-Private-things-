import {ArrowRight, Home, Palette, Search, Sparkles, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {PATTERNS, THEMES, type PatternId, type ThemeId} from '../lib/themes';
import {CATEGORIES, TOOL_REGISTRY} from '../tools/registry';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeToolId: string | null;
  themeId: ThemeId;
  patternId: PatternId;
  onOpenTool: (toolId: string) => void;
  onGoHome: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onSelectPattern: (patternId: PatternId) => void;
}

type PaletteItem =
  | {
      key: string;
      group: 'Navigation' | 'PDF Tools' | 'Themes' | 'Background Patterns';
      label: string;
      subtitle: string;
      kind: 'home';
      onSelect: () => void;
    }
  | {
      key: string;
      group: 'PDF Tools';
      label: string;
      subtitle: string;
      kind: 'tool';
      toolId: string;
      category: keyof typeof CATEGORY_THEMES;
      isActive: boolean;
      onSelect: () => void;
    }
  | {
      key: string;
      group: 'Themes';
      label: string;
      subtitle: string;
      kind: 'theme';
      swatch: string;
      isActive: boolean;
      onSelect: () => void;
    }
  | {
      key: string;
      group: 'Background Patterns';
      label: string;
      subtitle: string;
      kind: 'pattern';
      isActive: boolean;
      onSelect: () => void;
    };

const CATEGORY_LABEL_MAP = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c.label]),
);

export function CommandPalette({
  open,
  onClose,
  activeToolId,
  themeId,
  patternId,
  onOpenTool,
  onGoHome,
  onSelectTheme,
  onSelectPattern,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const results: PaletteItem[] = [];

    if (
      activeToolId &&
      (!q || 'home all tools dashboard'.includes(q))
    ) {
      results.push({
        key: 'nav-home',
        group: 'Navigation',
        label: 'All PDF Tools',
        subtitle: 'Return to QuickPDFTools home screen',
        kind: 'home',
        onSelect: () => {
          onGoHome();
          onClose();
        },
      });
    }

    for (const tool of TOOL_REGISTRY) {
      const catLabel = CATEGORY_LABEL_MAP[tool.category] ?? tool.category;
      const haystack = `${tool.name} ${tool.shortDescription} ${catLabel} ${tool.keywords.join(' ')}`.toLowerCase();
      if (!q || haystack.includes(q)) {
        results.push({
          key: `tool-${tool.id}`,
          group: 'PDF Tools',
          label: tool.name,
          subtitle: tool.shortDescription,
          kind: 'tool',
          toolId: tool.id,
          category: tool.category,
          isActive: activeToolId === tool.id,
          onSelect: () => {
            onOpenTool(tool.id);
            onClose();
          },
        });
      }
    }

    // Show themes when searching (or at the bottom when query is empty)
    for (const t of THEMES) {
      const haystack = `theme ${t.name} ${t.id} ${t.polarity} dark light color`.toLowerCase();
      if (!q || haystack.includes(q)) {
        results.push({
          key: `theme-${t.id}`,
          group: 'Themes',
          label: `${t.name} theme`,
          subtitle: `${t.polarity === 'dark' ? 'Dark' : 'Light'} appearance`,
          kind: 'theme',
          swatch: t.themeColor,
          isActive: themeId === t.id,
          onSelect: () => {
            onSelectTheme(t.id);
            onClose();
          },
        });
      }
    }

    // Include patterns when user explicitly types a query matching them
    if (q) {
      for (const p of PATTERNS) {
        const haystack = `pattern background ${p.name} ${p.description} ${p.id}`.toLowerCase();
        if (haystack.includes(q)) {
          results.push({
            key: `pattern-${p.id}`,
            group: 'Background Patterns',
            label: `${p.name} background`,
            subtitle: p.description,
            kind: 'pattern',
            isActive: patternId === p.id,
            onSelect: () => {
              onSelectPattern(p.id);
              onClose();
            },
          });
        }
      }
    }

    return results;
  }, [
    query,
    activeToolId,
    themeId,
    patternId,
    onOpenTool,
    onGoHome,
    onSelectTheme,
    onSelectPattern,
    onClose,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev + 1) % items.length,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length,
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, selectedIndex, onClose]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-palette-index="${selectedIndex}"]`,
    );
    el?.scrollIntoView({block: 'nearest'});
  }, [open, selectedIndex]);

  if (!open) return null;

  const toolMap = new Map(TOOL_REGISTRY.map((t) => [t.id, t]));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[10vh] backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Search header */}
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any of 28 PDF tools, themes, or patterns..."
            aria-label="Search tools and commands"
            className="h-8 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <kbd className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-muted)] sm:inline-block">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div
          ref={listRef}
          className="max-h-[58vh] overflow-y-auto p-2"
          role="listbox"
        >
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              No tools or settings match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item, index) => {
              const showGroupHeader =
                index === 0 || items[index - 1].group !== item.group;
              const isSelected = index === selectedIndex;

              let iconNode = null;
              if (item.kind === 'home') {
                iconNode = (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    <Home className="h-4 w-4" aria-hidden="true" />
                  </span>
                );
              } else if (item.kind === 'tool') {
                const toolDef = toolMap.get(item.toolId);
                const ToolIcon = toolDef?.icon;
                const catTheme = CATEGORY_THEMES[item.category];
                iconNode = (
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${catTheme.softBg} ${catTheme.softBorder} ${catTheme.text}`}
                  >
                    {ToolIcon && (
                      <ToolIcon className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                );
              } else if (item.kind === 'theme') {
                iconNode = (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    <span
                      className="h-4 w-4 rounded-full border border-black/15"
                      style={{backgroundColor: item.swatch}}
                    />
                  </span>
                );
              } else {
                iconNode = (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                );
              }

              return (
                <div key={item.key}>
                  {showGroupHeader && (
                    <div className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] first:pt-1">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-palette-index={index}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={item.onSelect}
                    className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60'
                    }`}
                  >
                    {iconNode}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        {'isActive' in item && item.isActive && (
                          <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {item.subtitle}
                      </p>
                    </div>
                    {isSelected && (
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer keyboard legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono font-semibold text-[var(--text-secondary)]">
                ↑↓
              </kbd>{' '}
              navigate
            </span>
            <span>
              <kbd className="font-mono font-semibold text-[var(--text-secondary)]">
                ↵
              </kbd>{' '}
              open
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <Palette className="h-3 w-3" aria-hidden="true" />
            Type a theme or pattern name to switch
          </span>
        </div>
      </div>
    </div>
  );
}

import {Moon, Sun} from 'lucide-react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import type {ToolCategory} from '../types/tool';

interface HeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  activeCategory: ToolCategory | 'all';
  activeToolId: string | null;
  activeToolCategory?: ToolCategory | null;
  onSelectCategory: (cat: ToolCategory | 'all') => void;
  onGoHome: () => void;
}

const NAV_ITEMS: Array<{id: ToolCategory; label: string}> = [
  {id: 'organize', label: 'Organize'},
  {id: 'convert', label: 'Convert'},
  {id: 'edit', label: 'Edit'},
  {id: 'security', label: 'Security'},
  {id: 'utilities', label: 'Utilities'},
];

export function Header({
  darkMode,
  onToggleDarkMode,
  activeCategory,
  activeToolId,
  activeToolCategory,
  onSelectCategory,
  onGoHome,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line LOBA VERSE | PAGELY brand lockup */}
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
              return;
            }
            e.preventDefault();
            onGoHome();
          }}
          className="group inline-flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Loba Verse Pagely home"
        >
          <span className="inline-flex items-baseline gap-1.5 text-[15px] uppercase tracking-[0.22em] text-[var(--text-primary)] transition-colors group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA]">
            <span className="font-bold">LOBA</span>
            <span className="font-normal opacity-90">VERSE</span>
          </span>
          <span
            aria-hidden="true"
            className="h-4 w-px bg-[var(--border-strong)]"
          />
          <span className="text-[11px] font-medium uppercase tracking-[0.24em] text-[var(--text-secondary)]">
            PAGELY
          </span>
        </a>

        {/* Zone 2: 5 concise single-line color-guided category links */}
        <nav
          aria-label="Tool categories"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const theme = CATEGORY_THEMES[item.id];
            const isActive = activeToolId
              ? activeToolCategory === item.id
              : activeCategory === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectCategory(item.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? `${theme.text} font-semibold`
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-[17px] h-0.5 ${theme.navBar}`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single clear Theme toggle button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>Dark mode</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

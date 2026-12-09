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
    <header className="sticky top-0 z-30 border-b border-[#E4E7EC] bg-[#FFFFFF]/95 backdrop-blur-sm dark:border-[#1F2937] dark:bg-[#0B0F17]/95">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="text-lg font-bold tracking-tight text-[#111827] transition-colors hover:text-[#2563EB] dark:text-[#F3F4F6] dark:hover:text-[#60A5FA] whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Folio home"
        >
          Folio
        </button>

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
                    : 'text-[#526071] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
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

        {/* Zone 3: Single utility action (Theme toggle) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 text-xs font-medium text-[#111827] transition-colors hover:bg-[#ECEFF3] dark:border-[#1F2937] dark:bg-[#131A26] dark:text-[#F3F4F6] dark:hover:bg-[#1C2536] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

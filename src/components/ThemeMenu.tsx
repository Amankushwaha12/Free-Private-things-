import {Check, ChevronDown, Palette, RotateCcw} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  getThemeDefinition,
  PATTERNS,
  THEMES,
  type PatternId,
  type ThemeId,
} from '../lib/themes';

interface ThemeMenuProps {
  themeId: ThemeId;
  patternId: PatternId;
  onSelectTheme: (id: ThemeId) => void;
  onSelectPattern: (id: PatternId) => void;
}

export function ThemeMenu({
  themeId,
  patternId,
  onSelectTheme,
  onSelectPattern,
}: ThemeMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const activeTheme = getThemeDefinition(themeId);
  const lightThemes = THEMES.filter((t) => t.polarity === 'light');
  const darkThemes = THEMES.filter((t) => t.polarity === 'dark');

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const isDefault = themeId === 'daylight' && patternId === 'dots';

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Appearance settings: ${activeTheme.name} theme`}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Palette
          className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]"
          aria-hidden="true"
        />
        <span>{activeTheme.name}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Theme and background pattern"
          className="absolute right-0 mt-2 w-[316px] sm:w-[356px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[0_18px_48px_rgba(15,23,42,0.16)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.55)] z-50"
        >
          {/* Header */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[var(--text-primary)]">
                Workspace appearance
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Pick a color palette and subtle backdrop
              </p>
            </div>
            {!isDefault && (
              <button
                type="button"
                onClick={() => {
                  onSelectTheme('daylight');
                  onSelectPattern('dots');
                }}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Color Themes */}
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                Light themes
              </p>
              <div className="grid grid-cols-3 gap-2">
                {lightThemes.map((t) => {
                  const selected = themeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectTheme(t.id)}
                      className={`group flex flex-col items-start rounded-xl border p-2 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/30 dark:border-[#60A5FA] dark:bg-[#172554]/50 dark:ring-[#60A5FA]/30'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div
                        data-theme={t.id}
                        className="relative mb-1.5 flex h-9 w-full items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                      >
                        <div className="h-5 w-11 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xs">
                          <div className="mx-1.5 mt-1.5 h-1 w-4 rounded-full bg-[var(--focus-ring)]" />
                          <div className="mx-1.5 mt-1 h-0.5 w-6 rounded-full bg-[var(--text-primary)] opacity-35" />
                        </div>
                        {selected && (
                          <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] text-white">
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <span className="w-full truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {t.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                Dark themes
              </p>
              <div className="grid grid-cols-3 gap-2">
                {darkThemes.map((t) => {
                  const selected = themeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectTheme(t.id)}
                      className={`group flex flex-col items-start rounded-xl border p-2 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/30 dark:border-[#60A5FA] dark:bg-[#172554]/50 dark:ring-[#60A5FA]/30'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div
                        data-theme={t.id}
                        className="relative mb-1.5 flex h-9 w-full items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                      >
                        <div className="h-5 w-11 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                          <div className="mx-1.5 mt-1.5 h-1 w-4 rounded-full bg-[var(--focus-ring)]" />
                          <div className="mx-1.5 mt-1 h-0.5 w-6 rounded-full bg-[var(--text-primary)] opacity-40" />
                        </div>
                        {selected && (
                          <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#3B82F6] text-white">
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <span className="w-full truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {t.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <hr className="my-3.5 border-[var(--border-subtle)]" />

          {/* Background Patterns */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Background pattern
              </p>
              <span className="text-[10px] text-[var(--text-muted)]">
                Royalty-free SVG/CSS
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PATTERNS.map((p) => {
                const selected = patternId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    title={`${p.name} — ${p.description}`}
                    onClick={() => onSelectPattern(p.id)}
                    className={`flex flex-col items-center rounded-xl border p-1.5 text-center transition-all cursor-pointer ${
                      selected
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/30 dark:border-[#60A5FA] dark:bg-[#172554]/50 dark:ring-[#60A5FA]/30'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div
                      className="relative mb-1 h-9 w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                    >
                      <div
                        aria-hidden="true"
                        className="pagely-pattern-swatch"
                        data-pattern={p.id}
                      />
                      {selected && (
                        <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#2563EB] text-white dark:bg-[#3B82F6]">
                          <Check className="h-2 w-2" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <span className="w-full truncate text-[10px] font-semibold text-[var(--text-primary)]">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-3 text-[10px] leading-relaxed text-[var(--text-muted)]">
            All patterns are original royalty-free geometric tiles rendered
            locally with zero external assets.
          </p>
        </div>
      )}
    </div>
  );
}

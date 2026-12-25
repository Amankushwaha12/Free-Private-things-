import {
  ArrowLeft,
  ArrowRight,
  FileUp,
  ShieldCheck,
  X,
} from 'lucide-react';
import {useMemo, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent, MouseEvent} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {setPendingHandoff} from '../lib/fileHandoff';
import {formatBytes} from '../lib/formatHelpers';
import {getCategoryPath, getToolPath} from '../lib/router';
import {CATEGORIES, TOOL_REGISTRY} from '../tools/registry';
import type {ToolCategory, WorkspaceLayout} from '../types/tool';

interface CategoryViewProps {
  category: ToolCategory;
  onOpenTool: (toolId: string) => void;
  onOpenCategoryPage: (cat: ToolCategory) => void;
  onGoHome: () => void;
}

const LAYOUT_LABELS: Record<WorkspaceLayout, string> = {
  studio: 'Canvas Studio',
  compare: 'Side-by-Side Diff',
  organizer: 'Page Grid Workbench',
  utility: 'Fast Processor',
};

export function CategoryView({
  category,
  onOpenTool,
  onOpenCategoryPage,
  onGoHome,
}: CategoryViewProps) {
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const meta = useMemo(
    () => CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0],
    [category],
  );
  const theme = CATEGORY_THEMES[category];
  const tools = useMemo(
    () => TOOL_REGISTRY.filter((t) => t.category === category),
    [category],
  );

  const handleIncomingFiles = (files: File[]) => {
    const pdfs = files.filter(
      (f) =>
        f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfs.length === 0) {
      setDropError('Please drop a PDF file (.pdf) to open inside these tools.');
      return;
    }
    setDropError(null);
    if (pdfs.length >= 2 && category === 'organize') {
      setPendingHandoff(pdfs, 'merge');
      onOpenTool('merge');
      return;
    }
    setDroppedFiles(pdfs);
  };

  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setDraggingOver(true);
    }
  };

  const onDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDraggingOver(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) handleIncomingFiles(files);
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) handleIncomingFiles(files);
    e.target.value = '';
  };

  const handleToolClick = (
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
      {/* Category Hub Hero & Scoped Drop Target */}
      <section
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`mb-8 rounded-2xl border p-6 sm:p-8 transition-colors ${
          draggingOver
            ? `${theme.dropZoneDrag}`
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple={category === 'organize'}
          onChange={onInputChange}
          className="sr-only"
          aria-label={`Choose a PDF to use with ${meta.label} tools`}
        />

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              onGoHome();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to all {TOOL_REGISTRY.length} tools</span>
          </a>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>100% offline in your browser</span>
          </span>
        </div>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-baseline gap-2.5">
              <h1 className={`text-3xl font-bold tracking-tight sm:text-4xl ${theme.text}`}>
                {meta.label} PDF Tools
              </h1>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-muted)]">
                ({tools.length})
              </span>
            </div>
            <p className="mt-2 text-base text-[var(--text-secondary)]">
              {meta.description}
            </p>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${theme.solidBg}`}
          >
            <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Drop or choose a PDF first</span>
          </button>
        </div>

        {dropError && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B] dark:border-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
          >
            <span>{dropError}</span>
            <button
              type="button"
              onClick={() => setDropError(null)}
              aria-label="Dismiss error"
              className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {droppedFiles.length > 0 && (
          <div className={`mt-5 rounded-xl border p-4 ${theme.softBg} ${theme.softBorder}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                Loaded for {meta.label}:{' '}
                <span className="font-mono">{droppedFiles[0].name}</span>{' '}
                <span className="font-mono font-normal tabular-nums text-[var(--text-secondary)]">
                  ({formatBytes(droppedFiles[0].size)})
                </span>
              </p>
              <button
                type="button"
                onClick={() => setDroppedFiles([])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Click any tool card below to open this PDF pre-loaded right away.
            </p>
          </div>
        )}

        {/* Quick switch to other category pages */}
        <div className="mt-6 flex items-center gap-2 overflow-x-auto border-t border-[var(--border-subtle)] pt-4 pb-1">
          {CATEGORIES.map((cat) => {
            const cTheme = CATEGORY_THEMES[cat.id];
            const isActive = cat.id === category;
            const count = TOOL_REGISTRY.filter((t) => t.category === cat.id).length;
            return (
              <a
                key={`cat-switch-${cat.id}`}
                href={getCategoryPath(cat.id)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  onOpenCategoryPage(cat.id);
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? `${cTheme.solidBg} border-transparent`
                    : `${cTheme.softBg} ${cTheme.softBorder} ${cTheme.text} hover:brightness-95 dark:hover:brightness-115`
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({count})
                </span>
              </a>
            );
          })}
        </div>
      </section>

      {/* Spacious Dedicated Tool Cards for This Category */}
      <section aria-label={`${meta.label} tools list`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <a
                key={`cat-page-${tool.id}`}
                href={getToolPath(tool.id)}
                onClick={(e) => handleToolClick(e, tool.id)}
                className={`group flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${theme.hoverBorder}`}
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${theme.iconBox}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                    {LAYOUT_LABELS[tool.workspaceLayout]}
                  </span>
                </div>

                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {tool.name}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {tool.shortDescription}
                </p>

                {/* Clear 3-step workflow preview */}
                <ol className="mt-4 flex-1 space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
                  {tool.steps.map((s, idx) => (
                    <li key={s} className="flex items-center gap-2">
                      <span className={`font-mono font-bold ${theme.text}`}>
                        {idx + 1}.
                      </span>
                      <span className="truncate text-[var(--text-secondary)]">
                        {s}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className={`mt-4 inline-flex items-center gap-1.5 text-xs font-semibold ${theme.text}`}>
                  <span>
                    {droppedFiles.length > 0
                      ? `Open PDF in ${tool.name}`
                      : `Open ${tool.name}`}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </main>
  );
}

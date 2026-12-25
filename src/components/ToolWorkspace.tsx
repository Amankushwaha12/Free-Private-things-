import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Maximize2,
  Minimize2,
  RefreshCw,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {MouseEvent, ReactNode} from 'react';
import {
  useActiveToolTheme,
  WorkspaceDoneContext,
} from '../lib/categoryTheme';
import {formatBytes} from '../lib/formatHelpers';
import {
  getCategoryPath,
  getToolPath,
  navigateToCategoryPath,
  navigateToToolPath,
} from '../lib/router';
import {TOOL_REGISTRY} from '../tools/registry';
import type {PdfDocumentMeta, WorkspaceLayout} from '../types/tool';
import {ToolGuideDrawer} from './ToolGuideDrawer';

interface ToolWorkspaceProps {
  title: string;
  description: string;
  onBack: () => void;
  error?: string | null;
  onDismissError?: () => void;
  pdfMeta?: PdfDocumentMeta | null;
  onResetFile?: () => void;
  step?: 1 | 2 | 3;
  hideStepper?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}

const LAYOUT_META: Record<
  WorkspaceLayout,
  {label: string; maxWidth: string; supportsFocus: boolean}
> = {
  studio: {
    label: 'Canvas Studio',
    maxWidth: 'max-w-[1540px]',
    supportsFocus: true,
  },
  compare: {
    label: 'Diff Workbench',
    maxWidth: 'max-w-[1540px]',
    supportsFocus: true,
  },
  organizer: {
    label: 'Page Workbench',
    maxWidth: 'max-w-[1440px]',
    supportsFocus: false,
  },
  utility: {
    label: 'Focused Tool',
    maxWidth: 'max-w-[1180px]',
    supportsFocus: false,
  },
};

export function ToolWorkspace({
  title,
  description,
  onBack,
  error,
  onDismissError,
  pdfMeta,
  onResetFile,
  step,
  hideStepper = false,
  actions,
  children,
}: ToolWorkspaceProps) {
  const {tool, theme} = useActiveToolTheme();
  const [resultShown, setResultShown] = useState(false);
  const [focusWide, setFocusWide] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [pageInfoOpen, setPageInfoOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);
  const pageInfoRef = useRef<HTMLDivElement>(null);

  const layout: WorkspaceLayout = tool?.workspaceLayout ?? 'utility';
  const layoutConfig = LAYOUT_META[layout];

  const activeStep: 1 | 2 | 3 =
    step ?? (resultShown ? 3 : pdfMeta ? 2 : 1);

  const steps = tool?.steps ?? [
    'Pick your file',
    'Adjust options',
    'Download result',
  ];
  const ToolIcon = tool?.icon;

  const siblingTools = useMemo(() => {
    if (!tool) return [];
    return TOOL_REGISTRY.filter((t) => t.category === tool.category);
  }, [tool]);

  useEffect(() => {
    const onPointerDown = (e: globalThis.MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
      if (
        pageInfoRef.current &&
        !pageInfoRef.current.contains(e.target as Node)
      ) {
        setPageInfoOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setPageInfoOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const innerMaxWidth =
    focusWide && layoutConfig.supportsFocus
      ? 'max-w-none'
      : layoutConfig.maxWidth;

  const handleCategoryLink = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!tool) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    navigateToCategoryPath(tool.category);
  };

  const handleSiblingClick = (
    e: MouseEvent<HTMLAnchorElement>,
    targetId: string,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    setSwitcherOpen(false);
    if (targetId !== tool?.id) {
      navigateToToolPath(targetId);
    }
  };

  // Center calm single-step DropZone or ResultPanel vertically in the locked viewport
  const shouldVerticallyCenter =
    !pdfMeta && !hideStepper && activeStep === 1 && layout !== 'compare';

  return (
    <WorkspaceDoneContext.Provider value={setResultShown}>
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        {/* ============================================================
            SLIM PINNED WORKSPACE BAR (~52px) — Never scrolls out of view
           ============================================================ */}
        <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 backdrop-blur-xs">
          <div
            className={`mx-auto flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 ${innerMaxWidth}`}
          >
            {/* Left: Back + Icon + Title + Category + Inline Loaded PDF Chip */}
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onBack}
                title="Back to All Tools"
                aria-label="Back to All Tools"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              {ToolIcon && (
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${theme.softBg} ${theme.softBorder} ${theme.text}`}
                >
                  <ToolIcon className="h-4 w-4" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                    {title}
                  </h1>
                  {tool && (
                    <a
                      href={getCategoryPath(tool.category)}
                      onClick={handleCategoryLink}
                      className={`hidden sm:inline text-xs font-semibold hover:underline whitespace-nowrap ${theme.text}`}
                    >
                      · {theme.name}
                    </a>
                  )}
                  <span className="hidden lg:inline font-mono text-[11px] text-[var(--text-muted)]">
                    ({layoutConfig.label})
                  </span>
                </div>
                {!pdfMeta && (
                  <p className="hidden sm:block truncate text-[11px] text-[var(--text-secondary)] max-w-[460px]">
                    {tool?.shortDescription ?? description}
                  </p>
                )}
              </div>

              {/* Compact Inline Loaded PDF Info Chip + Popover (replaces separate PdfInfoStrip row) */}
              {pdfMeta && (
                <div ref={pageInfoRef} className="relative ml-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPageInfoOpen((v) => !v)}
                    aria-expanded={pageInfoOpen}
                    title="Click to inspect page sizes"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <FileText
                      className={`h-3.5 w-3.5 shrink-0 ${theme.text}`}
                      aria-hidden="true"
                    />
                    <span className="max-w-[130px] sm:max-w-[180px] truncate font-medium">
                      {pdfMeta.fileName}
                    </span>
                    <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {pdfMeta.pageCount}p · {formatBytes(pdfMeta.fileSize)}
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 text-[var(--text-muted)] transition-transform ${
                        pageInfoOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {onResetFile && (
                    <button
                      type="button"
                      onClick={onResetFile}
                      title="Use another PDF file"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">Change</span>
                    </button>
                  )}

                  {/* Page sizes popover */}
                  {pageInfoOpen && (
                    <div className="absolute left-0 top-full z-40 mt-2 w-80 sm:w-96 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xl">
                      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                        <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                          {pdfMeta.fileName}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                          {pdfMeta.pageCount} pages · {formatBytes(pdfMeta.fileSize)}
                        </span>
                      </div>
                      <div className="max-h-52 overflow-y-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                              <th className="pb-1 font-medium">Page</th>
                              <th className="pb-1 font-medium">Format</th>
                              <th className="pb-1 font-medium text-right">mm</th>
                              <th className="pb-1 font-medium text-right">Orient.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                            {pdfMeta.pages.slice(0, 60).map((p) => (
                              <tr key={p.pageNumber}>
                                <td className="py-1 text-[var(--text-primary)]">
                                  {p.pageNumber}
                                </td>
                                <td className="py-1 font-sans text-[var(--text-secondary)]">
                                  {p.standardSize}
                                </td>
                                <td className="py-1 text-right text-[var(--text-primary)]">
                                  {p.widthMm}×{p.heightMm}
                                </td>
                                <td className="py-1 text-right font-sans text-[var(--text-secondary)]">
                                  {p.orientation}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Inline Compact Step Progress + Switcher + Clean Guide Button + Wide Toggle */}
            <div className="flex items-center gap-2">
              {!hideStepper && (
                <ol
                  aria-label="Steps"
                  className="hidden xl:flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-2.5 py-1 text-[11px]"
                >
                  {steps.map((label, idx) => {
                    const n = (idx + 1) as 1 | 2 | 3;
                    const done =
                      n < activeStep || (activeStep === 3 && n === 3);
                    const current = n === activeStep && activeStep !== 3;
                    return (
                      <li key={label} className="flex items-center gap-1.5">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            done
                              ? 'bg-[#16A34A] text-white'
                              : current
                                ? theme.solidBg
                                : 'bg-[var(--bg-hover)] text-[var(--text-muted)]'
                          }`}
                        >
                          {done ? (
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : (
                            n
                          )}
                        </span>
                        <span
                          className={
                            current
                              ? `font-semibold ${theme.text}`
                              : done
                                ? 'font-medium text-[var(--text-secondary)]'
                                : 'text-[var(--text-muted)]'
                          }
                        >
                          {label}
                        </span>
                        {idx < steps.length - 1 && (
                          <ChevronRight
                            className="h-3 w-3 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}

              {/* Compact Sibling Tool Switcher Dropdown (saves vertical space) */}
              {siblingTools.length > 1 && tool && (
                <div ref={switcherRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setSwitcherOpen((v) => !v)}
                    aria-expanded={switcherOpen}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span className="hidden sm:inline">{theme.name}</span>
                    <span className="sm:hidden">Tools</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        switcherOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {switcherOpen && (
                    <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-2xl">
                      <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Switch {theme.name} tool
                      </div>
                      {siblingTools.map((sib) => {
                        const SibIcon = sib.icon;
                        const isCurrent = sib.id === tool.id;
                        return (
                          <a
                            key={`ws-sib-${sib.id}`}
                            href={getToolPath(sib.id)}
                            onClick={(e) => handleSiblingClick(e, sib.id)}
                            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                              isCurrent
                                ? `${theme.softBg} ${theme.text}`
                                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <SibIcon
                              className={`h-3.5 w-3.5 shrink-0 ${theme.text}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{sib.name}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Clean On-Demand Guidance Trigger (zero scrolling needed for steps, tips, FAQs) */}
              {tool && (
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={guideOpen}
                  title="Open quick guide, tips, and FAQs"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${theme.softBg} ${theme.softBorder} ${theme.text} hover:brightness-95 dark:hover:brightness-115`}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Guide</span>
                </button>
              )}

              {layoutConfig.supportsFocus && (
                <button
                  type="button"
                  onClick={() => setFocusWide((v) => !v)}
                  title={
                    focusWide
                      ? 'Return to standard workspace width'
                      : 'Expand workspace to full screen width'
                  }
                  className="hidden lg:inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {focusWide ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Standard</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Wide</span>
                    </>
                  )}
                </button>
              )}

              {actions}
            </div>
          </div>
        </div>

        {/* ============================================================
            NON-SCROLLING OUTER WORKSPACE VIEWPORT
            Internal pane smoothly scrolls only if multi-page data overflows
           ============================================================ */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div
            className={`mx-auto flex min-h-full flex-col px-4 py-4 sm:px-6 sm:py-5 ${innerMaxWidth} ${
              shouldVerticallyCenter ? 'justify-center' : ''
            }`}
          >
            {/* Clear inline error alert */}
            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    aria-label="Dismiss error"
                    className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* Main Tool Body — centered nicely on Step 1 for Studio & Utility tools */}
            <div
              className={
                shouldVerticallyCenter
                  ? 'mx-auto w-full max-w-[920px]'
                  : 'w-full'
              }
            >
              {children}
            </div>
          </div>
        </div>
      </div>

      {/* Clean Slide-Over Guide & Help Drawer (steps, tips, FAQs, related tools) */}
      {tool && (
        <ToolGuideDrawer
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          tool={tool}
          activeStep={activeStep}
        />
      )}
    </WorkspaceDoneContext.Provider>
  );
}

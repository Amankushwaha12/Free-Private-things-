import {
  AlertCircle,
  ArrowLeft,
  Check,
  Lightbulb,
  ShieldCheck,
  X,
} from 'lucide-react';
import {useState} from 'react';
import type {ReactNode} from 'react';
import {
  useActiveToolTheme,
  WorkspaceDoneContext,
} from '../lib/categoryTheme';
import {PdfInfoStrip} from './PdfInfoStrip';
import type {PdfDocumentMeta} from '../types/tool';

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

  const activeStep: 1 | 2 | 3 =
    step ?? (resultShown ? 3 : pdfMeta ? 2 : 1);

  const steps = tool?.steps ?? [
    'Pick your file',
    'Adjust options',
    'Download result',
  ];
  const ToolIcon = tool?.icon;

  return (
    <WorkspaceDoneContext.Provider value={setResultShown}>
      <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Top bar: Back button, colored icon + title, offline badge */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onBack}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${theme.text} hover:underline`}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to all tools</span>
            </button>

            <div className="flex items-start gap-3.5">
              {ToolIcon && (
                <div
                  className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${theme.softBg} ${theme.softBorder} ${theme.text}`}
                >
                  <ToolIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                    {title}
                  </h1>
                  <span className={`text-xs font-semibold ${theme.text}`}>
                    · {theme.name}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                  {tool?.shortDescription ?? description}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Offline &amp; private: no uploads</span>
            </div>
            {actions}
          </div>
        </div>

        {/* Visual 3-step color-guided progress bar */}
        {!hideStepper && (
          <nav
            aria-label="Steps"
            className="mb-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {steps.map((label, index) => {
              const stepNum = (index + 1) as 1 | 2 | 3;
              const isCompleted =
                stepNum < activeStep || (activeStep === 3 && stepNum === 3);
              const isCurrent = stepNum === activeStep && activeStep !== 3;

              return (
                <div
                  key={label}
                  aria-current={stepNum === activeStep ? 'step' : undefined}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                    isCompleted
                      ? 'border-[#86EFAC] bg-[#F0FDF4] dark:border-[#166534] dark:bg-[#052E16]'
                      : isCurrent
                        ? `${theme.softBorder} ${theme.softBg}`
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-75'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                      isCompleted
                        ? 'bg-[#16A34A] text-white'
                        : isCurrent
                          ? theme.solidBg
                          : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      stepNum
                    )}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-[11px] font-medium ${
                        isCompleted
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : isCurrent
                            ? theme.text
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      Step {stepNum}
                      {isCompleted ? ' · Done' : isCurrent ? ' · Now' : ''}
                    </p>
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {label}
                    </p>
                  </div>
                </div>
              );
            })}
          </nav>
        )}

        {/* Friendly contextual tip when editing/configuring (Step 2) */}
        {!hideStepper && activeStep === 2 && tool?.tip && (
          <div
            className={`mb-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${theme.softBg} ${theme.softBorder}`}
          >
            <Lightbulb
              className={`mt-0.5 h-4 w-4 shrink-0 ${theme.text}`}
              aria-hidden="true"
            />
            <p className="leading-relaxed text-[var(--text-primary)]">
              <strong className={`font-semibold ${theme.text}`}>Tip:</strong>{' '}
              {tool.tip}
            </p>
          </div>
        )}

        {/* Clear error alert */}
        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-sm text-[#991B1B] dark:border-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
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

        {/* Loaded PDF quick info panel */}
        {pdfMeta && (
          <div className="mb-6">
            <PdfInfoStrip meta={pdfMeta} onReplace={onResetFile} />
          </div>
        )}

        {children}
      </div>
    </WorkspaceDoneContext.Provider>
  );
}

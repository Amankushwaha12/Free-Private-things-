import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Lightbulb,
  ShieldCheck,
  X,
} from 'lucide-react';
import {useEffect} from 'react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {getToolPath, navigateToToolPath} from '../lib/router';
import {getToolFaqs} from '../lib/toolFaqs';
import {TOOL_REGISTRY} from '../tools/registry';
import type {ToolDefinition} from '../types/tool';

interface ToolGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  tool: ToolDefinition;
  activeStep: 1 | 2 | 3;
}

export function ToolGuideDrawer({
  open,
  onClose,
  tool,
  activeStep,
}: ToolGuideDrawerProps) {
  const theme = CATEGORY_THEMES[tool.category];
  const ToolIcon = tool.icon;
  const faqs = getToolFaqs(tool);

  const sameCategory = TOOL_REGISTRY.filter(
    (t) => t.id !== tool.id && t.category === tool.category,
  );
  const others = TOOL_REGISTRY.filter(
    (t) => t.id !== tool.id && t.category !== tool.category && t.popular,
  );
  const related = [...sameCategory, ...others].slice(0, 4);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tool-guide-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${theme.softBg} ${theme.softBorder} ${theme.text}`}
            >
              <ToolIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                <span>Quick Guide</span>
              </div>
              <h2
                id="tool-guide-drawer-title"
                className="truncate text-sm font-bold text-[var(--text-primary)]"
              >
                {tool.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body (clean internal scroll if needed, never scrolls the main workspace) */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6 overscroll-contain">
          {/* Summary */}
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {tool.shortDescription}
          </p>

          {/* 3-Step Workflow */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              How it works
            </h3>
            <ol className="mt-2.5 space-y-2">
              {tool.steps.map((stepText, idx) => {
                const stepNum = (idx + 1) as 1 | 2 | 3;
                const isDone =
                  stepNum < activeStep || (activeStep === 3 && stepNum === 3);
                const isCurrent = stepNum === activeStep && activeStep !== 3;
                return (
                  <li
                    key={stepText}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${
                      isDone
                        ? 'border-[#86EFAC] bg-[#F0FDF4] dark:border-[#166534] dark:bg-[#052E16]'
                        : isCurrent
                          ? `${theme.softBorder} ${theme.softBg}`
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        isDone
                          ? 'bg-[#16A34A] text-white'
                          : isCurrent
                            ? theme.solidBg
                            : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        stepNum
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {stepText}
                      </p>
                    </div>
                    {isCurrent && (
                      <span className={`text-[11px] font-semibold ${theme.text}`}>
                        Current
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Pro Tip */}
          {tool.tip && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs ${theme.softBg} ${theme.softBorder}`}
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

          {/* Tool FAQs */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Common questions
            </h3>
            <div className="mt-2.5 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40">
              {faqs.map((faq) => (
                <details key={faq.question} className="group px-3.5 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                    <span>{faq.question}</span>
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          {/* Related Tools */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Related offline tools
            </h3>
            <div className="mt-2.5 space-y-2">
              {related.map((rel) => {
                const Icon = rel.icon;
                const catTheme = CATEGORY_THEMES[rel.category];
                return (
                  <a
                    key={`guide-rel-${rel.id}`}
                    href={getToolPath(rel.id)}
                    onClick={(e) => {
                      if (
                        e.metaKey ||
                        e.ctrlKey ||
                        e.shiftKey ||
                        e.altKey ||
                        e.button !== 0
                      ) {
                        return;
                      }
                      e.preventDefault();
                      onClose();
                      navigateToToolPath(rel.id);
                    }}
                    className="group flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${catTheme.softBg} ${catTheme.softBorder} ${catTheme.text}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {rel.name}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {rel.shortDescription}
                      </p>
                    </div>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* Drawer Footer Privacy Guarantee */}
        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-5 py-3 text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>100% offline in your browser · Zero uploads · Zero tracking</span>
        </div>
      </aside>
    </div>
  );
}

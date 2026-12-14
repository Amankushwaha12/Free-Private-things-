import {ArrowRight, ChevronDown} from 'lucide-react';
import {CATEGORY_THEMES} from '../lib/categoryTheme';
import {getToolPath, navigateToToolPath} from '../lib/router';
import {getToolFaqs} from '../lib/toolFaqs';
import {TOOL_REGISTRY} from '../tools/registry';
import type {ToolDefinition} from '../types/tool';

interface ToolSeoSectionProps {
  tool: ToolDefinition;
}

export function ToolSeoSection({tool}: ToolSeoSectionProps) {
  const faqs = getToolFaqs(tool);

  // Pick up to 4 related tools: prioritize same category, then popular tools
  const sameCategory = TOOL_REGISTRY.filter(
    (t) => t.id !== tool.id && t.category === tool.category,
  );
  const others = TOOL_REGISTRY.filter(
    (t) => t.id !== tool.id && t.category !== tool.category && t.popular,
  );
  const related = [...sameCategory, ...others].slice(0, 4);

  return (
    <section
      aria-labelledby="tool-guide-heading"
      className="mt-12 space-y-8 border-t border-[var(--border-subtle)] pt-8"
    >
      {/* 3-Step Offline How-To */}
      <div>
        <h2
          id="tool-guide-heading"
          className="text-base font-bold tracking-tight text-[var(--text-primary)]"
        >
          How to use {tool.name} offline
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          {tool.shortDescription} Everything runs locally in your browser with
          zero file uploads.
        </p>

        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {tool.steps.map((stepText, idx) => (
            <li
              key={stepText}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <span className="font-mono text-xs font-bold text-[#2563EB] dark:text-[#60A5FA]">
                0{idx + 1}
              </span>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {stepText}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Tool-specific FAQs */}
      <div>
        <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
          Frequently asked questions
        </h2>
        <div className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {faqs.map((faq) => (
            <details key={faq.question} className="group px-4 py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                <span>{faq.question}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-2 pr-6 text-xs leading-relaxed text-[var(--text-secondary)]">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </div>

      {/* Related offline tools (crawlable clean URLs) */}
      <div>
        <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
          Related offline PDF tools
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {related.map((rel) => {
            const Icon = rel.icon;
            const catTheme = CATEGORY_THEMES[rel.category];
            return (
              <a
                key={rel.id}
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
                  navigateToToolPath(rel.id);
                }}
                className="group flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:border-[var(--border-strong)]"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${catTheme.softBg} ${catTheme.softBorder} ${catTheme.text}`}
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
    </section>
  );
}

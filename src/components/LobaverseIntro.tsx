import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Cpu,
  Globe,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import {getToolPath} from '../lib/router';

interface LobaverseIntroProps {
  onOpenTool: (toolId: string) => void;
}

const STUDIO_PILLARS = [
  {
    icon: Cpu,
    title: 'Local-first speed',
    description:
      'Every Lobaverse utility runs directly on your device engine — instant results with zero server queues.',
  },
  {
    icon: Lock,
    title: 'Privacy by architecture',
    description:
      'Your sensitive documents never leave your browser. No cloud storage, no accounts, and zero file telemetry.',
  },
  {
    icon: Globe,
    title: 'Crafted for the open web',
    description:
      'Clean interfaces built to run smoothly across desktop, mobile, and offline workspaces without paywall clutter.',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Are my PDF files ever uploaded to a server?',
    a: 'Never. QuickPDFTools processes every document locally inside your browser using embedded PDF engines. A strict Content Security Policy blocks remote network connections, keeping your files strictly on your device.',
  },
  {
    q: 'Why did Lobaverse build QuickPDFTools as a free offline PDF toolkit?',
    a: 'Most online PDF tools upload private contracts, receipts, and IDs to remote servers behind slow queues or subscriptions. Lobaverse built QuickPDFTools to show that everyday productivity software can be fast, private, and completely browser-native.',
  },
  {
    q: 'Do clean links like /merge and /sign work directly on desktop and mobile?',
    a: 'Yes. Every tool has its own clean, bookmarkable URL with no hash fragments, works across modern Chrome, Edge, Firefox, and Safari, and handles large PDFs without freezing your screen.',
  },
] as const;

export function LobaverseIntro({onOpenTool}: LobaverseIntroProps) {
  return (
    <div className="mt-16 space-y-10">
      {/* Lobaverse Studio Introduction & Landing Page Promotion */}
      <section
        id="lobaverse-intro"
        aria-labelledby="lobaverse-heading"
        className="overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_8px_30px_rgba(37,99,235,0.06)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.3)]"
      >
        <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-center lg:p-10">
          {/* Brand story & promotion copy */}
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Crafted by Lobaverse</span>
            </div>

            <h2
              id="lobaverse-heading"
              className="mt-3 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl [text-wrap:balance]"
            >
              Meet Lobaverse — privacy-first tools built for speed and clarity.
            </h2>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              QuickPDFTools is a flagship release from{' '}
              <strong className="font-semibold text-[var(--text-primary)]">
                Lobaverse
              </strong>
              , an independent software studio crafting lightweight,
              browser-native apps that keep your data on your own device. Explore
              our landing page to discover upcoming offline utilities, design
              systems, and developer tools.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="https://lobaverse.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(37,99,235,0.26)] transition-colors hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                <span>Explore Lobaverse</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>

              <a
                href={getToolPath('merge')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  onOpenTool('merge');
                }}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <Layers className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>Try Merge PDF</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* 3 clean studio pillars */}
          <div className="space-y-3 lg:col-span-5">
            {STUDIO_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#1E40AF] dark:bg-[#172554] dark:text-[#93C5FD]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      {pillar.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Search-friendly FAQ section */}
      <section aria-labelledby="faq-heading" className="space-y-3">
        <h2
          id="faq-heading"
          className="text-base font-bold tracking-tight text-[var(--text-primary)]"
        >
          Frequently asked questions
        </h2>
        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {FAQ_ITEMS.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]">
                <span>{item.q}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="px-5 pb-4 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  Hash,
  Layers,
  Layers2,
  PenTool,
  RotateCcw,
  ShieldAlert,
  Stamp,
} from 'lucide-react';
import {useContext, useEffect} from 'react';
import {useActiveToolTheme, WorkspaceDoneContext} from '../lib/categoryTheme';
import {setPendingHandoff} from '../lib/fileHandoff';
import {downloadBlob, formatBytes} from '../lib/formatHelpers';
import {getToolPath, navigateToToolPath} from '../lib/router';
import type {OutputFile} from '../types/tool';

interface ResultPanelProps {
  result: OutputFile;
  onProcessAnother: () => void;
  onBack: () => void;
}

const HANDOFF_TARGETS = [
  {id: 'compress', label: 'Compress PDF', icon: FileArchive},
  {id: 'sign', label: 'Sign PDF', icon: PenTool},
  {id: 'watermark', label: 'Watermark', icon: Stamp},
  {id: 'page-numbers', label: 'Page numbers', icon: Hash},
  {id: 'flatten', label: 'Flatten PDF', icon: Layers2},
  {id: 'redact', label: 'Redact PDF', icon: ShieldAlert},
  {id: 'merge', label: 'Merge with more', icon: Layers},
] as const;

export function ResultPanel({
  result,
  onProcessAnother,
  onBack,
}: ResultPanelProps) {
  const setDone = useContext(WorkspaceDoneContext);
  const {tool: activeTool} = useActiveToolTheme();

  useEffect(() => {
    setDone(true);
    return () => setDone(false);
  }, [setDone]);

  const isPdfOutput =
    result.mimeType === 'application/pdf' ||
    result.fileName.toLowerCase().endsWith('.pdf');

  const nextTools = HANDOFF_TARGETS.filter(
    (t) => t.id !== activeTool?.id,
  ).slice(0, 5);

  const handleContinueWith = (targetId: string) => {
    const file = new File([result.blob], result.fileName, {
      type: 'application/pdf',
    });
    setPendingHandoff([file], targetId);
    navigateToToolPath(targetId);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-6 sm:p-8 dark:border-[#166534] dark:bg-[#052E16]">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#16A34A] text-white">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[#14532D] dark:text-[#86EFAC]">
                All done! Your file is ready.
              </h2>
              <p
                className="mt-1 truncate font-mono text-xs tabular-nums text-[#166534] dark:text-[#BBF7D0]"
                title={result.fileName}
              >
                {result.fileName} · {formatBytes(result.size)}
              </p>
              {result.summary && (
                <p className="mt-1 text-xs text-[#166534] dark:text-[#A7F3D0]">
                  {result.summary}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => downloadBlob(result.blob, result.fileName)}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#15803D] dark:bg-[#22C55E] dark:text-[#052E16] dark:hover:bg-[#4ADE80] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download file</span>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#BBF7D0] pt-5 dark:border-[#166534]">
          <button
            type="button"
            onClick={onProcessAnother}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#86EFAC] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[#14532D] transition-colors hover:bg-[#DCFCE7] dark:border-[#166534] dark:text-[#86EFAC] dark:hover:bg-[#14532D] whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Process another file</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium text-[#166534] transition-colors hover:bg-[#DCFCE7] dark:text-[#86EFAC] dark:hover:bg-[#14532D] whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to all tools</span>
          </button>
        </div>
      </div>

      {/* Universal Tool-to-Tool Handoff */}
      {isPdfOutput && (
        <section
          aria-label="Continue with another tool"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              Continue editing this PDF with another tool
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Transfers directly in memory — no re-upload needed
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {nextTools.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.id}
                  href={getToolPath(item.id)}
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
                    handleContinueWith(item.id);
                  }}
                  className="group flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-left transition-colors hover:border-[#2563EB] hover:bg-[var(--bg-hover)] dark:hover:border-[#60A5FA] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {item.label}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA]"
                    aria-hidden="true"
                  />
                </a>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

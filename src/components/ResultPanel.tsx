import {ArrowLeft, CheckCircle2, Download, RotateCcw} from 'lucide-react';
import {useContext, useEffect} from 'react';
import {WorkspaceDoneContext} from '../lib/categoryTheme';
import {downloadBlob, formatBytes} from '../lib/pdfUtils';
import type {OutputFile} from '../types/tool';

interface ResultPanelProps {
  result: OutputFile;
  onProcessAnother: () => void;
  onBack: () => void;
}

export function ResultPanel({
  result,
  onProcessAnother,
  onBack,
}: ResultPanelProps) {
  const setDone = useContext(WorkspaceDoneContext);

  useEffect(() => {
    setDone(true);
    return () => setDone(false);
  }, [setDone]);

  return (
    <div className="rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-6 sm:p-8 dark:border-[#166534] dark:bg-[#052E16]/35">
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
              className="mt-1 truncate font-mono text-xs text-[#166534] dark:text-[#BBF7D0]"
              title={result.fileName}
            >
              {result.fileName} · {formatBytes(result.size)}
            </p>
            {result.summary && (
              <p className="mt-1 text-xs text-[#166534]/90 dark:text-[#A7F3D0]">
                {result.summary}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => downloadBlob(result.blob, result.fileName)}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#15803D] dark:bg-[#22C55E] dark:text-[#052E16] dark:hover:bg-[#16A34A] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download file</span>
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#BBF7D0] pt-5 dark:border-[#166534]/70">
        <button
          type="button"
          onClick={onProcessAnother}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#86EFAC] bg-[#FFFFFF] px-4 text-sm font-semibold text-[#14532D] transition-colors hover:bg-[#DCFCE7] dark:border-[#166534] dark:bg-[#0B0F17] dark:text-[#86EFAC] dark:hover:bg-[#14532D]/50 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Process another file</span>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium text-[#166534] transition-colors hover:bg-[#DCFCE7] dark:text-[#86EFAC] dark:hover:bg-[#14532D]/40 whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to all tools</span>
        </button>
      </div>
    </div>
  );
}

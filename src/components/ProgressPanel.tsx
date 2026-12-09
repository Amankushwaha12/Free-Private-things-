import {X} from 'lucide-react';
import {useActiveToolTheme} from '../lib/categoryTheme';
import type {ProgressState} from '../types/tool';

interface ProgressPanelProps {
  progress: ProgressState;
  onCancel?: () => void;
}

export function ProgressPanel({progress, onCancel}: ProgressPanelProps) {
  const {theme} = useActiveToolTheme();
  if (!progress.active) return null;

  const pct = Math.min(100, Math.max(0, Math.round(progress.percent)));

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border p-5 ${theme.softBg} ${theme.softBorder}`}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {progress.label || 'Working on your file...'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={`font-mono text-sm font-bold tabular-nums ${theme.text}`}>
            {pct}%
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E7EC] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#526071] transition-colors hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#253143] dark:bg-[#131A26] dark:text-[#9CA3AF] dark:hover:border-[#F87171] dark:hover:text-[#F87171] whitespace-nowrap cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-[#0B0F17]/70"
      >
        <div
          className={`h-full rounded-full transition-all duration-150 ${theme.progressFill}`}
          style={{width: `${pct}%`}}
        />
      </div>
    </div>
  );
}

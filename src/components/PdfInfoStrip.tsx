import {ChevronDown, ChevronUp, FileText} from 'lucide-react';
import {useState} from 'react';
import {useActiveToolTheme} from '../lib/categoryTheme';
import {formatBytes} from '../lib/formatHelpers';
import type {PdfDocumentMeta} from '../types/tool';

interface PdfInfoStripProps {
  meta: PdfDocumentMeta;
  onReplace?: () => void;
}

/**
 * Utility #20: Compact page count, file size, and page size dimensions info panel
 * displayed for any loaded PDF across tools.
 */
export function PdfInfoStrip({meta, onReplace}: PdfInfoStripProps) {
  const [expanded, setExpanded] = useState(false);
  const {theme} = useActiveToolTheme();

  const first = meta.pages[0];
  const uniqueSizes = Array.from(
    new Set(
      meta.pages.map(
        (p) => `${p.standardSize} (${p.widthMm} × ${p.heightMm} mm)`,
      ),
    ),
  );
  const sizeSummary =
    uniqueSizes.length === 1 && first
      ? `${first.standardSize} · ${first.widthMm} × ${first.heightMm} mm`
      : `Mixed (${uniqueSizes.length} sizes)`;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${theme.softBg} ${theme.softBorder} ${theme.text}`}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p
              className="truncate text-sm font-semibold text-[var(--text-primary)]"
              title={meta.fileName}
            >
              {meta.fileName}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
              <span>
                {meta.pageCount} {meta.pageCount === 1 ? 'page' : 'pages'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(meta.fileSize)}</span>
              <span aria-hidden="true">·</span>
              <span>{sizeSummary}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            aria-expanded={expanded}
          >
            <span>Page sizes</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          {onReplace && (
            <button
              type="button"
              onClick={onReplace}
              className="inline-flex h-8 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            >
              Use another file
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[var(--border-subtle)] px-4 py-3">
          <div className="max-h-48 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="pb-1.5 font-medium">Page</th>
                  <th className="pb-1.5 font-medium">Format</th>
                  <th className="pb-1.5 font-medium text-right">Size (mm)</th>
                  <th className="pb-1.5 font-medium text-right">Size (pt)</th>
                  <th className="pb-1.5 font-medium text-right">Orientation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                {meta.pages.slice(0, 100).map((p) => (
                  <tr key={p.pageNumber}>
                    <td className="py-1.5 text-[var(--text-primary)]">
                      {p.pageNumber}
                    </td>
                    <td className="py-1.5 font-sans text-[var(--text-secondary)]">
                      {p.standardSize}
                    </td>
                    <td className="py-1.5 text-right text-[var(--text-primary)]">
                      {p.widthMm} × {p.heightMm}
                    </td>
                    <td className="py-1.5 text-right text-[var(--text-secondary)]">
                      {p.widthPt} × {p.heightPt}
                    </td>
                    <td className="py-1.5 text-right font-sans text-[var(--text-secondary)]">
                      {p.orientation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {meta.pages.length > 100 && (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Showing first 100 of {meta.pages.length} pages. Open PDF size &amp; info for all pages.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

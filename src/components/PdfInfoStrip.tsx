import {ChevronDown, ChevronUp, FileText} from 'lucide-react';
import {useState} from 'react';
import {useActiveToolTheme} from '../lib/categoryTheme';
import {formatBytes} from '../lib/pdfUtils';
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
    <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] dark:border-[#1F2937] dark:bg-[#131A26]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${theme.softBg} ${theme.softBorder} ${theme.text}`}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p
              className="truncate text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]"
              title={meta.fileName}
            >
              {meta.fileName}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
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
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E7EC] px-2.5 text-xs font-medium text-[#526071] transition-colors hover:bg-[#F8F9FA] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:bg-[#1C2536] dark:hover:text-[#F3F4F6] whitespace-nowrap cursor-pointer"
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
              className="inline-flex h-8 items-center rounded-lg border border-[#E4E7EC] px-2.5 text-xs font-medium text-[#526071] transition-colors hover:bg-[#F8F9FA] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:bg-[#1C2536] dark:hover:text-[#F3F4F6] whitespace-nowrap cursor-pointer"
            >
              Use another file
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[#E4E7EC] px-4 py-3 dark:border-[#1F2937]">
          <div className="max-h-48 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7EC] text-[#526071] dark:border-[#1F2937] dark:text-[#9CA3AF]">
                  <th className="pb-1.5 font-medium">Page</th>
                  <th className="pb-1.5 font-medium">Format</th>
                  <th className="pb-1.5 font-medium text-right">Size (mm)</th>
                  <th className="pb-1.5 font-medium text-right">Size (pt)</th>
                  <th className="pb-1.5 font-medium text-right">Orientation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-mono tabular-nums dark:divide-[#1C2536]">
                {meta.pages.slice(0, 100).map((p) => (
                  <tr key={p.pageNumber}>
                    <td className="py-1.5 text-[#111827] dark:text-[#F3F4F6]">
                      {p.pageNumber}
                    </td>
                    <td className="py-1.5 font-sans text-[#526071] dark:text-[#9CA3AF]">
                      {p.standardSize}
                    </td>
                    <td className="py-1.5 text-right text-[#111827] dark:text-[#F3F4F6]">
                      {p.widthMm} × {p.heightMm}
                    </td>
                    <td className="py-1.5 text-right text-[#526071] dark:text-[#9CA3AF]">
                      {p.widthPt} × {p.heightPt}
                    </td>
                    <td className="py-1.5 text-right font-sans text-[#526071] dark:text-[#9CA3AF]">
                      {p.orientation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {meta.pages.length > 100 && (
              <p className="mt-2 text-xs text-[#526071] dark:text-[#9CA3AF]">
                Showing first 100 of {meta.pages.length} pages. Open PDF size &amp; info for all pages.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

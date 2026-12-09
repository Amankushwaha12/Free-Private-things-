import {RotateCcw} from 'lucide-react';
import {DropZone} from '../../components/DropZone';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {formatBytes} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

export function InspectTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();

  const meta = pdf.meta;
  const portraits = meta?.pages.filter((p) => p.orientation === 'Portrait').length ?? 0;
  const landscapes = meta?.pages.filter((p) => p.orientation === 'Landscape').length ?? 0;
  const uniqueSizes = meta
    ? Array.from(
        new Set(
          meta.pages.map(
            (p) => `${p.standardSize} (${p.widthMm} × ${p.heightMm} mm)`,
          ),
        ),
      )
    : [];

  return (
    <ToolWorkspace
      title="PDF size & info"
      description="Inspect page count, file size, PDF version, metadata summary, and exact millimeter/inch/point dimensions for every page."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      step={meta ? 3 : 1}
    >
      {!meta ? (
        <DropZone
          label={pdf.loading ? 'Inspecting PDF...' : 'Select a PDF to inspect'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
              <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">Page count</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {meta.pageCount}
              </p>
              <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF]">
                {portraits} portrait · {landscapes} landscape
              </p>
            </div>
            <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
              <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">File size</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatBytes(meta.fileSize)}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                {meta.fileSize.toLocaleString()} bytes
              </p>
            </div>
            <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
              <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">Page sizes</p>
              <p className="mt-1 text-lg font-bold text-[#111827] dark:text-[#F3F4F6]">
                {uniqueSizes.length === 1
                  ? meta.pages[0].standardSize
                  : `${uniqueSizes.length} formats`}
              </p>
              <p className="mt-1 truncate font-mono text-xs text-[#526071] dark:text-[#9CA3AF]">
                {uniqueSizes[0] ?? '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
              <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">Specification</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                PDF {meta.pdfVersion}
              </p>
              <p className="mt-1 truncate text-xs text-[#526071] dark:text-[#9CA3AF]">
                {meta.fileName}
              </p>
            </div>
          </div>

          {/* Per-page dimensions table */}
          <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] px-5 py-3.5 dark:border-[#1F2937]">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Per-page dimensions ({meta.pages.length} pages)
              </h2>
              <button
                type="button"
                onClick={pdf.reset}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E7EC] px-3 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Process another file</span>
              </button>
            </div>
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#F8F9FA] text-[#526071] dark:bg-[#0B0F17] dark:text-[#9CA3AF]">
                  <tr className="border-b border-[#E4E7EC] dark:border-[#1F2937]">
                    <th className="px-5 py-2.5 font-semibold">Page</th>
                    <th className="px-4 py-2.5 font-semibold">Standard</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Width × Height (mm)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Width × Height (in)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Points (pt)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Orientation</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Rotation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-mono tabular-nums dark:divide-[#1C2536]">
                  {meta.pages.map((p) => (
                    <tr key={p.pageNumber} className="hover:bg-[#F8F9FA] dark:hover:bg-[#172033]">
                      <td className="px-5 py-2 font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {p.pageNumber}
                      </td>
                      <td className="px-4 py-2 font-sans text-[#526071] dark:text-[#9CA3AF]">
                        {p.standardSize}
                      </td>
                      <td className="px-4 py-2 text-right text-[#111827] dark:text-[#F3F4F6]">
                        {p.widthMm} × {p.heightMm}
                      </td>
                      <td className="px-4 py-2 text-right text-[#526071] dark:text-[#9CA3AF]">
                        {(p.widthPt / 72).toFixed(2)} × {(p.heightPt / 72).toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right text-[#526071] dark:text-[#9CA3AF]">
                        {p.widthPt} × {p.heightPt}
                      </td>
                      <td className="px-4 py-2 text-right font-sans text-[#526071] dark:text-[#9CA3AF]">
                        {p.orientation}
                      </td>
                      <td className="px-5 py-2 text-right text-[#526071] dark:text-[#9CA3AF]">
                        {p.rotation}°
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </ToolWorkspace>
  );
}

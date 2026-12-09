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
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-secondary)]">Page count</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {meta.pageCount}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {portraits} portrait · {landscapes} landscape
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-secondary)]">File size</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {formatBytes(meta.fileSize)}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {meta.fileSize.toLocaleString()} bytes
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-secondary)]">Page sizes</p>
              <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                {uniqueSizes.length === 1
                  ? meta.pages[0].standardSize
                  : `${uniqueSizes.length} formats`}
              </p>
              <p className="mt-1 truncate font-mono text-xs text-[var(--text-secondary)]">
                {uniqueSizes[0] ?? '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-secondary)]">Specification</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                PDF {meta.pdfVersion}
              </p>
              <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                {meta.fileName}
              </p>
            </div>
          </div>

          {/* Per-page dimensions table */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Per-page dimensions ({meta.pages.length} pages)
              </h2>
              <button
                type="button"
                onClick={pdf.reset}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Process another file</span>
              </button>
            </div>
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="px-5 py-2.5 font-semibold">Page</th>
                    <th className="px-4 py-2.5 font-semibold">Standard</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Width × Height (mm)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Width × Height (in)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Points (pt)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Orientation</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Rotation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                  {meta.pages.map((p) => (
                    <tr key={p.pageNumber} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-5 py-2 font-semibold text-[var(--text-primary)]">
                        {p.pageNumber}
                      </td>
                      <td className="px-4 py-2 font-sans text-[var(--text-secondary)]">
                        {p.standardSize}
                      </td>
                      <td className="px-4 py-2 text-right text-[var(--text-primary)]">
                        {p.widthMm} × {p.heightMm}
                      </td>
                      <td className="px-4 py-2 text-right text-[var(--text-secondary)]">
                        {(p.widthPt / 72).toFixed(2)} × {(p.heightPt / 72).toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right text-[var(--text-secondary)]">
                        {p.widthPt} × {p.heightPt}
                      </td>
                      <td className="px-4 py-2 text-right font-sans text-[var(--text-secondary)]">
                        {p.orientation}
                      </td>
                      <td className="px-5 py-2 text-right text-[var(--text-secondary)]">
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

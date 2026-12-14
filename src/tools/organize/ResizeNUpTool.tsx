import {Maximize2} from 'lucide-react';
import {PDFDocument, rgb} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type LayoutMode = 'resize' | 'nup';
type PaperId = 'a4' | 'letter' | 'legal' | 'a3' | 'a5';
type OrientationMode = 'auto' | 'portrait' | 'landscape';

const PAPER_SIZES: Record<PaperId, {label: string; w: number; h: number}> = {
  a4: {label: 'A4 (210 × 297 mm)', w: 595.28, h: 841.89},
  letter: {label: 'US Letter (8.5 × 11 in)', w: 612, h: 792},
  legal: {label: 'US Legal (8.5 × 14 in)', w: 612, h: 1008},
  a3: {label: 'A3 (297 × 420 mm)', w: 841.89, h: 1190.55},
  a5: {label: 'A5 (148 × 210 mm)', w: 419.53, h: 595.28},
};

export function ResizeNUpTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('resize');
  const [paper, setPaper] = useState<PaperId>('a4');
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [marginPt, setMarginPt] = useState<number>(18);
  const [pagesPerSheet, setPagesPerSheet] = useState<2 | 4>(2);
  const [drawBorders, setDrawBorders] = useState<boolean>(true);

  const handleProcess = async () => {
    if (!pdf.file || !pdf.meta) return;
    const file = pdf.file;
    const total = pdf.meta.pageCount;
    const baseSize = PAPER_SIZES[paper];

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading source PDF...');
      const srcLib = await loadPdfLibDocument(file);
      const srcPages = srcLib.getPages();
      const outDoc = await PDFDocument.create();

      if (layoutMode === 'resize') {
        for (let i = 0; i < srcPages.length; i++) {
          checkAborted(signal);
          const sp = srcPages[i];
          const {width: sw, height: sh} = sp.getSize();
          const isLandscapeSrc = sw > sh;

          let targetW = baseSize.w;
          let targetH = baseSize.h;
          if (
            orientation === 'landscape' ||
            (orientation === 'auto' && isLandscapeSrc)
          ) {
            targetW = baseSize.h;
            targetH = baseSize.w;
          }

          const embedded = await outDoc.embedPage(sp);
          const outPage = outDoc.addPage([targetW, targetH]);
          const availW = Math.max(10, targetW - marginPt * 2);
          const availH = Math.max(10, targetH - marginPt * 2);
          const scale = Math.min(availW / sw, availH / sh);
          const drawW = sw * scale;
          const drawH = sh * scale;

          outPage.drawPage(embedded, {
            x: (targetW - drawW) / 2,
            y: (targetH - drawH) / 2,
            width: drawW,
            height: drawH,
          });

          if (i % 5 === 0) {
            update(
              15 + Math.round(((i + 1) / total) * 78),
              `Resizing page ${i + 1} of ${total}...`,
            );
            await yieldToMain();
          }
        }

        checkAborted(signal);
        update(95, 'Saving resized PDF...');
        const bytes = await outDoc.save({useObjectStreams: true});
        const blob = pdfBytesToBlob(bytes);
        return {
          blob,
          fileName: withFileSuffix(file.name, `_${paper}`, '.pdf'),
          mimeType: 'application/pdf',
          size: blob.size,
          summary: `Standardized all ${total} ${total === 1 ? 'page' : 'pages'} to ${baseSize.label} with crisp vector scaling.`,
        };
      }

      // N-Up Sheet Layout (2-up landscape or 4-up 2x2 portrait/landscape)
      const cols = 2;
      const rows = pagesPerSheet === 2 ? 1 : 2;
      const sheetW = pagesPerSheet === 2 ? baseSize.h : baseSize.w;
      const sheetH = pagesPerSheet === 2 ? baseSize.w : baseSize.h;
      const gap = 14;
      const cellW = (sheetW - marginPt * 2 - gap * (cols - 1)) / cols;
      const cellH = (sheetH - marginPt * 2 - gap * (rows - 1)) / rows;

      const totalSheets = Math.ceil(srcPages.length / pagesPerSheet);

      for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx++) {
        checkAborted(signal);
        const outPage = outDoc.addPage([sheetW, sheetH]);

        for (let slot = 0; slot < pagesPerSheet; slot++) {
          const srcIdx = sheetIdx * pagesPerSheet + slot;
          if (srcIdx >= srcPages.length) break;

          const sp = srcPages[srcIdx];
          const {width: sw, height: sh} = sp.getSize();
          const embedded = await outDoc.embedPage(sp);

          const col = slot % cols;
          const row = Math.floor(slot / cols);
          const cellX = marginPt + col * (cellW + gap);
          // PDF coordinates start from bottom-left
          const cellY = sheetH - marginPt - (row + 1) * cellH - row * gap;

          const scale = Math.min(cellW / sw, cellH / sh);
          const drawW = sw * scale;
          const drawH = sh * scale;
          const x = cellX + (cellW - drawW) / 2;
          const y = cellY + (cellH - drawH) / 2;

          outPage.drawPage(embedded, {x, y, width: drawW, height: drawH});

          if (drawBorders) {
            outPage.drawRectangle({
              x,
              y,
              width: drawW,
              height: drawH,
              borderColor: rgb(0.75, 0.78, 0.84),
              borderWidth: 0.6,
            });
          }
        }

        update(
          15 + Math.round(((sheetIdx + 1) / totalSheets) * 78),
          `Building sheet ${sheetIdx + 1} of ${totalSheets}...`,
        );
        await yieldToMain();
      }

      checkAborted(signal);
      update(95, 'Saving N-Up PDF...');
      const bytes = await outDoc.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, `_${pagesPerSheet}up`, '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Combined ${total} ${total === 1 ? 'page' : 'pages'} into ${totalSheets} ${pagesPerSheet}-up ${baseSize.label.split(' ')[0]} ${totalSheets === 1 ? 'sheet' : 'sheets'}.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Resize & N-Up PDF"
      description="Standardize mixed pages to uniform A4 or US Letter, or combine 2 or 4 pages per sheet for clean print handouts."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={pdf.reset}
    >
      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={pdf.reset}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={
            pdf.loading ? 'Reading PDF...' : 'Select a PDF to resize or arrange'
          }
          disabled={pdf.loading}
          onFiles={(files) => {
            if (files[0]) void pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
                  Source page 1 ({pdf.meta.pages[0]?.standardSize ?? 'Custom'} ·{' '}
                  {pdf.meta.pages[0]?.orientation ?? 'Portrait'})
                </p>
                <div className="flex justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={220} />
                </div>
                <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
                  Uses crisp vector embedding — text stays 100% sharp and
                  selectable.
                </p>
              </div>
            </div>

            {/* Controls */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
                {/* Mode switcher */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => setLayoutMode('resize')}
                    className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      layoutMode === 'resize'
                        ? 'bg-[var(--bg-surface)] text-[#1D4ED8] shadow-xs dark:text-[#93C5FD]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Standardize Page Size
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('nup')}
                    className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      layoutMode === 'nup'
                        ? 'bg-[var(--bg-surface)] text-[#1D4ED8] shadow-xs dark:text-[#93C5FD]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Multiple Pages per Sheet (N-Up)
                  </button>
                </div>

                {/* Paper size */}
                <div className="mt-5">
                  <label
                    htmlFor="paper-size-select"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Target paper size
                  </label>
                  <select
                    id="paper-size-select"
                    value={paper}
                    onChange={(e) => setPaper(e.target.value as PaperId)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-sm font-medium text-[var(--text-primary)]"
                  >
                    {(Object.keys(PAPER_SIZES) as PaperId[]).map((key) => (
                      <option key={key} value={key}>
                        {PAPER_SIZES[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                {layoutMode === 'resize' ? (
                  <div className="mt-5">
                    <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                      Orientation
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          {id: 'auto', label: 'Match original'},
                          {id: 'portrait', label: 'Portrait'},
                          {id: 'landscape', label: 'Landscape'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOrientation(opt.id)}
                          className={`h-10 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            orientation === opt.id
                              ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 space-y-4">
                    <div>
                      <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                        Pages per sheet
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {([2, 4] as const).map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setPagesPerSheet(count)}
                            className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                              pagesPerSheet === count
                                ? 'border-[#2563EB] bg-[#EFF6FF] dark:border-[#60A5FA] dark:bg-[#172554]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <p className="text-sm font-bold text-[var(--text-primary)]">
                              {count}-Up Layout
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              {count === 2
                                ? '2 pages side-by-side (Landscape)'
                                : '4 pages in a 2×2 grid (Portrait)'}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={drawBorders}
                        onChange={(e) => setDrawBorders(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#2563EB]"
                      />
                      <span>Draw subtle page frame borders</span>
                    </label>
                  </div>
                )}

                {/* Margin slider */}
                <label className="mt-5 block text-xs">
                  <div className="mb-1.5 flex justify-between font-semibold text-[var(--text-secondary)]">
                    <span>Outer margin</span>
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">
                      {marginPt} pt
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={54}
                    step={6}
                    value={marginPt}
                    onChange={(e) => setMarginPt(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </label>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={() => void handleProcess()}
                  className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] cursor-pointer"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {layoutMode === 'resize'
                      ? `Resize all pages to ${PAPER_SIZES[paper].label.split(' ')[0]}`
                      : `Create ${pagesPerSheet}-Up PDF`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}

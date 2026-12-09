import {ChevronLeft, ChevronRight, Crop} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {PointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface NormBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_BOX: NormBox = {x: 0.08, y: 0.08, w: 0.84, h: 0.84};

export function CropTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [pageNum, setPageNum] = useState(1);
  const [applyScope, setApplyScope] = useState<'all' | 'current'>('all');
  const [box, setBox] = useState<NormBox>(DEFAULT_BOX);
  const [dragMode, setDragMode] = useState<
    null | 'draw' | 'move' | 'nw' | 'ne' | 'sw' | 'se'
  >(null);
  const dragOriginRef = useRef<{
    px: number;
    py: number;
    startBox: NormBox;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pdf.doc) return;
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdf.doc!.getPage(pageNum);
        const vp = page.getViewport({scale: 1});
        const scale = Math.min(1.6, 720 / Math.max(1, vp.width));
        page.cleanup();
        if (!cancelled) {
          await renderPdfPageToCanvas(pdf.doc!, pageNum, canvas, scale);
        }
      } catch {
        // Ignore rapid page changes
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, pageNum]);

  const getPointerNorm = (e: PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const beginDrag = (
    mode: 'draw' | 'move' | 'nw' | 'ne' | 'sw' | 'se',
    e: PointerEvent,
  ) => {
    e.stopPropagation();
    const p = getPointerNorm(e);
    setDragMode(mode);
    dragOriginRef.current = {px: p.x, py: p.y, startBox: {...box}};
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onStagePointerMove = (e: PointerEvent) => {
    if (!dragMode || !dragOriginRef.current || !stageRef.current) return;
    const p = getPointerNorm(e);
    const {px, py, startBox} = dragOriginRef.current;
    const dx = p.x - px;
    const dy = p.y - py;
    const minSize = 0.06;

    if (dragMode === 'draw') {
      setBox({
        x: Math.min(px, p.x),
        y: Math.min(py, p.y),
        w: Math.max(minSize, Math.abs(p.x - px)),
        h: Math.max(minSize, Math.abs(p.y - py)),
      });
    } else if (dragMode === 'move') {
      const nx = Math.min(1 - startBox.w, Math.max(0, startBox.x + dx));
      const ny = Math.min(1 - startBox.h, Math.max(0, startBox.y + dy));
      setBox({...startBox, x: nx, y: ny});
    } else if (dragMode === 'se') {
      setBox({
        ...startBox,
        w: Math.max(minSize, Math.min(1 - startBox.x, startBox.w + dx)),
        h: Math.max(minSize, Math.min(1 - startBox.y, startBox.h + dy)),
      });
    } else if (dragMode === 'nw') {
      const right = startBox.x + startBox.w;
      const bottom = startBox.y + startBox.h;
      const nx = Math.min(right - minSize, Math.max(0, startBox.x + dx));
      const ny = Math.min(bottom - minSize, Math.max(0, startBox.y + dy));
      setBox({x: nx, y: ny, w: right - nx, h: bottom - ny});
    } else if (dragMode === 'ne') {
      const bottom = startBox.y + startBox.h;
      const ny = Math.min(bottom - minSize, Math.max(0, startBox.y + dy));
      setBox({
        x: startBox.x,
        y: ny,
        w: Math.max(minSize, Math.min(1 - startBox.x, startBox.w + dx)),
        h: bottom - ny,
      });
    } else if (dragMode === 'sw') {
      const right = startBox.x + startBox.w;
      const nx = Math.min(right - minSize, Math.max(0, startBox.x + dx));
      setBox({
        x: nx,
        y: startBox.y,
        w: right - nx,
        h: Math.max(minSize, Math.min(1 - startBox.y, startBox.h + dy)),
      });
    }
  };

  const endDrag = () => {
    setDragMode(null);
    dragOriginRef.current = null;
  };

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
    const file = pdf.file;
    const targetIndices =
      applyScope === 'current'
        ? [pageNum - 1]
        : Array.from({length: pdf.meta.pageCount}, (_, i) => i);

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading PDF...');
      const doc = await loadPdfLibDocument(file);
      const pages = doc.getPages();

      for (let i = 0; i < targetIndices.length; i++) {
        checkAborted(signal);
        const page = pages[targetIndices[i]];
        const media = page.getMediaBox();
        const cropX = media.x + box.x * media.width;
        const cropW = Math.max(10, box.w * media.width);
        const cropH = Math.max(10, box.h * media.height);
        // PDF origin is bottom-left while screen preview is top-left
        const cropY = media.y + (1 - box.y - box.h) * media.height;

        page.setCropBox(cropX, cropY, cropW, cropH);
        page.setMediaBox(cropX, cropY, cropW, cropH);

        if (i % 15 === 0) {
          update(
            15 + Math.round(((i + 1) / targetIndices.length) * 76),
            `Cropping page ${i + 1} of ${targetIndices.length}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving cropped PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_cropped', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Cropped ${targetIndices.length} ${targetIndices.length === 1 ? 'page' : 'pages'} while preserving original vector quality.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const currentPageInfo = pdf.meta?.pages[pageNum - 1];
  const cropWmm = currentPageInfo ? Math.round(currentPageInfo.widthMm * box.w) : 0;
  const cropHmm = currentPageInfo ? Math.round(currentPageInfo.heightMm * box.h) : 0;

  return (
    <ToolWorkspace
      title="Crop PDF"
      description="Draw or adjust a crop box on any page preview and apply it to the current page or the entire document."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to crop'}
          disabled={pdf.loading}
          onFiles={(files) => {
            setPageNum(1);
            setBox(DEFAULT_BOX);
            if (files[0]) pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Interactive page crop stage */}
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pageNum <= 1}
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xs tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      Page {pageNum} / {pdf.meta.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={pageNum >= pdf.meta.pageCount}
                      onClick={() => setPageNum((p) => Math.min(pdf.meta!.pageCount, p + 1))}
                      aria-label="Next page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setBox({x: 0, y: 0, w: 1, h: 1})}
                    className="h-8 rounded-lg border border-[#E4E7EC] px-2.5 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                  >
                    Reset to full page
                  </button>
                </div>

                <div className="flex justify-center overflow-auto rounded-lg bg-[#E2E8F0]/60 p-4 dark:bg-[#0B0F17]">
                  <div
                    ref={stageRef}
                    onPointerDown={(e) => beginDrag('draw', e)}
                    onPointerMove={onStagePointerMove}
                    onPointerUp={endDrag}
                    className="relative inline-block cursor-crosshair select-none touch-none shadow-sm"
                  >
                    <canvas
                      ref={canvasRef}
                      className="block max-h-[600px] max-w-full"
                    />
                    {/* Shaded outside regions */}
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 bg-black/45"
                      style={{height: `${box.y * 100}%`}}
                    />
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/45"
                      style={{height: `${Math.max(0, (1 - box.y - box.h) * 100)}%`}}
                    />
                    <div
                      className="pointer-events-none absolute left-0 bg-black/45"
                      style={{
                        top: `${box.y * 100}%`,
                        height: `${box.h * 100}%`,
                        width: `${box.x * 100}%`,
                      }}
                    />
                    <div
                      className="pointer-events-none absolute right-0 bg-black/45"
                      style={{
                        top: `${box.y * 100}%`,
                        height: `${box.h * 100}%`,
                        width: `${Math.max(0, (1 - box.x - box.w) * 100)}%`,
                      }}
                    />

                    {/* Active crop box */}
                    <div
                      onPointerDown={(e) => beginDrag('move', e)}
                      onPointerMove={onStagePointerMove}
                      onPointerUp={endDrag}
                      className="absolute border-2 border-[#254EDB] cursor-move"
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.w * 100}%`,
                        height: `${box.h * 100}%`,
                      }}
                    >
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          onPointerDown={(e) => beginDrag(corner, e)}
                          onPointerMove={onStagePointerMove}
                          onPointerUp={endDrag}
                          className={`absolute h-3.5 w-3.5 rounded-xs border border-white bg-[#254EDB] ${
                            corner === 'nw'
                              ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                              : corner === 'ne'
                                ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                                : corner === 'sw'
                                  ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                                  : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Crop options */}
            <aside className="lg:col-span-4">
              <div className="sticky top-20 space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Crop dimensions
                </h2>
                <dl className="space-y-2 border-b border-[#E4E7EC] pb-4 text-xs dark:border-[#1F2937]">
                  <div className="flex justify-between">
                    <dt className="text-[#526071] dark:text-[#9CA3AF]">Result size</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {cropWmm} × {cropHmm} mm
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#526071] dark:text-[#9CA3AF]">Margins trimmed</dt>
                    <dd className="font-mono tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                      T {Math.round(box.y * 100)}% · B {Math.round((1 - box.y - box.h) * 100)}% · L{' '}
                      {Math.round(box.x * 100)}% · R {Math.round((1 - box.x - box.w) * 100)}%
                    </dd>
                  </div>
                </dl>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Apply crop to
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setApplyScope('current')}
                      className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                        applyScope === 'current'
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                          : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Page {pageNum} only
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyScope('all')}
                      className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                        applyScope === 'all'
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                          : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                      }`}
                    >
                      All {pdf.meta.pageCount} pages
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleApply}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Crop className="h-4 w-4" aria-hidden="true" />
                  <span>Crop PDF</span>
                </button>
              </div>
            </aside>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}

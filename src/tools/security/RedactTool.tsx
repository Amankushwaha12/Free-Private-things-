import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import type {PointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {canvasToBytes} from '../../lib/canvasHelpers';
import {pdfjsLib, renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface RedactBox {
  id: string;
  page: number; // 1-based
  x: number; // normalized 0..1 from top-left
  y: number;
  w: number;
  h: number;
  source: 'manual' | 'search';
  label?: string;
}

export function RedactTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [pageNum, setPageNum] = useState(1);
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const [dpi, setDpi] = useState<150 | 200 | 300>(200);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drawRef = useRef<{id: string; sx: number; sy: number} | null>(null);

  useEffect(() => {
    if (!pdf.doc) return;
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdf.doc!.getPage(pageNum);
        const vp = page.getViewport({scale: 1});
        const scale = Math.min(1.5, 740 / Math.max(1, vp.width));
        page.cleanup();
        if (!cancelled) {
          await renderPdfPageToCanvas(pdf.doc!, pageNum, canvas, scale);
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, pageNum]);

  const getNormPos = (e: PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onStageDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    const pt = getNormPos(e);
    const id = `red-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setBoxes((prev) => [
      ...prev,
      {
        id,
        page: pageNum,
        x: pt.x,
        y: pt.y,
        w: 0.01,
        h: 0.01,
        source: 'manual',
      },
    ]);
    drawRef.current = {id, sx: pt.x, sy: pt.y};
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onStageMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drawRef.current;
    if (!d || !stageRef.current) return;
    const pt = getNormPos(e);
    setBoxes((prev) =>
      prev.map((b) =>
        b.id === d.id
          ? {
              ...b,
              x: Math.min(d.sx, pt.x),
              y: Math.min(d.sy, pt.y),
              w: Math.max(0.01, Math.abs(pt.x - d.sx)),
              h: Math.max(0.01, Math.abs(pt.y - d.sy)),
            }
          : b,
      ),
    );
  };

  const onStageUp = () => {
    const d = drawRef.current;
    drawRef.current = null;
    if (!d) return;
    // Remove tiny accidental clicks
    setBoxes((prev) =>
      prev.filter((b) => b.id !== d.id || (b.w > 0.012 && b.h > 0.01)),
    );
  };

  const handleSearchAndBox = async () => {
    if (!pdf.doc || !searchTerm.trim()) return;
    setSearching(true);
    setSearchStatus(null);
    pdf.setError(null);

    try {
      const needle = caseSensitive ? searchTerm : searchTerm.toLowerCase();
      const foundBoxes: RedactBox[] = [];
      let matchedPages = 0;

      for (let p = 1; p <= pdf.doc.numPages; p++) {
        const page = await pdf.doc.getPage(p);
        const vp = page.getViewport({scale: 1});
        const tc = await page.getTextContent();
        let pageHadMatch = false;

        for (const item of tc.items) {
          if (!('str' in item) || !item.str) continue;
          const hay = caseSensitive ? item.str : item.str.toLowerCase();
          let startIndex = 0;
          while (startIndex <= hay.length) {
            const idx = hay.indexOf(needle, startIndex);
            if (idx === -1) break;
            pageHadMatch = true;

            // Transform text item origin into viewport (top-left) coordinates
            const tx = pdfjsLib.Util.transform(vp.transform, item.transform);
            const itemHeight = Math.max(8, Math.hypot(tx[2], tx[3]));
            const totalW = Math.max(8, item.width * vp.scale);
            const charRatioStart = idx / Math.max(1, item.str.length);
            const charRatioLen = needle.length / Math.max(1, item.str.length);

            const boxX = tx[4] + totalW * charRatioStart - 2;
            const boxW = totalW * charRatioLen + 4;
            const boxY = tx[5] - itemHeight * 0.92;
            const boxH = itemHeight * 1.18;

            foundBoxes.push({
              id: `search-${p}-${foundBoxes.length}-${Date.now()}`,
              page: p,
              x: Math.max(0, Math.min(1, boxX / vp.width)),
              y: Math.max(0, Math.min(1, boxY / vp.height)),
              w: Math.max(0.015, Math.min(1, boxW / vp.width)),
              h: Math.max(0.012, Math.min(1, boxH / vp.height)),
              source: 'search',
              label: searchTerm,
            });

            startIndex = idx + Math.max(1, needle.length);
          }
        }
        if (pageHadMatch) matchedPages++;
        page.cleanup();
        await yieldToMain();
      }

      if (foundBoxes.length === 0) {
        setSearchStatus(`No text matches found for "${searchTerm}".`);
      } else {
        setBoxes((prev) => [...prev, ...foundBoxes]);
        setSearchStatus(
          `Auto-boxed ${foundBoxes.length} ${foundBoxes.length === 1 ? 'match' : 'matches'} across ${matchedPages} ${matchedPages === 1 ? 'page' : 'pages'}.`,
        );
        // Jump to the first matched page if not currently there
        if (!foundBoxes.some((b) => b.page === pageNum)) {
          setPageNum(foundBoxes[0].page);
        }
      }
    } catch {
      pdf.setError('Failed to search text in this PDF.');
    } finally {
      setSearching(false);
    }
  };

  const handleApplyRedaction = async () => {
    if (!pdf.file || !pdf.doc || !pdf.meta) return;
    if (boxes.length === 0) {
      pdf.setError('Draw at least one redaction box or search text to auto-box matches.');
      return;
    }

    const file = pdf.file;
    const jsDoc = pdf.doc;
    const totalPages = pdf.meta.pageCount;
    const byPage = new Map<number, RedactBox[]>();
    for (const b of boxes) {
      const list = byPage.get(b.page) ?? [];
      list.push(b);
      byPage.set(b.page, list);
    }

    const res = await pdf.startTask(async (signal, update) => {
      update(5, 'Loading source PDF...');
      const srcLibDoc = await loadPdfLibDocument(file);
      const outDoc = await PDFDocument.create();
      const renderScale = dpi / 72;
      const offscreen = document.createElement('canvas');

      try {
        for (let p = 1; p <= totalPages; p++) {
          checkAborted(signal);
          const pageBoxes = byPage.get(p);

          if (!pageBoxes || pageBoxes.length === 0) {
            // Copy untouched pages verbatim to preserve original vector quality
            const [copied] = await outDoc.copyPages(srcLibDoc, [p - 1]);
            outDoc.addPage(copied);
          } else {
            update(
              8 + Math.round((p / totalPages) * 82),
              `Permanently rasterizing & redacting page ${p} of ${totalPages}...`,
            );
            // Render full page at chosen DPI
            const {width, height} = await renderPdfPageToCanvas(
              jsDoc,
              p,
              offscreen,
              renderScale,
            );
            const ctx = offscreen.getContext('2d');
            if (!ctx) throw new Error('Canvas context unavailable.');

            // Burn opaque black rectangles directly into the raster pixels
            ctx.fillStyle = '#000000';
            for (const b of pageBoxes) {
              const rx = Math.floor(b.x * width);
              const ry = Math.floor(b.y * height);
              const rw = Math.ceil(b.w * width);
              const rh = Math.ceil(b.h * height);
              ctx.fillRect(rx, ry, rw, rh);
            }

            const pngBytes = await canvasToBytes(offscreen, 'image/png');
            const embeddedImg = await outDoc.embedPng(pngBytes);

            // Match the original page viewport size in PDF points
            const jsPage = await jsDoc.getPage(p);
            const origVp = jsPage.getViewport({scale: 1});
            jsPage.cleanup();

            const newPage = outDoc.addPage([origVp.width, origVp.height]);
            newPage.drawImage(embeddedImg, {
              x: 0,
              y: 0,
              width: origVp.width,
              height: origVp.height,
            });
          }
          await yieldToMain();
        }
      } finally {
        offscreen.width = 0;
        offscreen.height = 0;
      }

      checkAborted(signal);
      update(94, 'Saving redacted PDF...');
      const bytes = await outDoc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_redacted', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Permanently redacted ${boxes.length} areas across ${byPage.size} ${byPage.size === 1 ? 'page' : 'pages'} (affected pages rasterized at ${dpi} DPI; underlying text removed).`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const pageBoxes = boxes.filter((b) => b.page === pageNum);
  const affectedPageCount = new Set(boxes.map((b) => b.page)).size;

  return (
    <ToolWorkspace
      title="Redact PDF"
      description="Draw black redaction boxes or search text to auto-box matches. Permanently destroys underlying content by rasterizing affected pages."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={() => {
        setBoxes([]);
        setSearchStatus(null);
        setPageNum(1);
        pdf.reset();
      }}
    >
      <p
        role="note"
        className="mb-5 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
      >
        <Info className="h-3.5 w-3.5 shrink-0 text-[#BE123C] dark:text-[#FDA4AF]" aria-hidden="true" />
        <span>
          Redactions are rasterised locally. Always inspect your exported PDF before sharing sensitive documents.
        </span>
      </p>

      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={() => {
            setBoxes([]);
            setSearchStatus(null);
            pdf.reset();
          }}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to redact'}
          disabled={pdf.loading}
          onFiles={(files) => {
            setBoxes([]);
            setSearchStatus(null);
            setPageNum(1);
            if (files[0]) pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-5">
          {/* Mandatory irreversible rasterization warning */}
          <div
            role="note"
            className="flex items-start gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3.5 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#451A03] dark:text-[#FCD34D]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <strong className="font-semibold">
                Important: Redacted pages become flat images.
              </strong>{' '}
              To guarantee sensitive text cannot be selected, copied, or recovered from the PDF structure, pages containing redaction boxes are permanently rasterized into images with black boxes burned into the pixels. Pages without redactions remain untouched vectors.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Page canvas */}
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Click and drag across sensitive content to draw redaction boxes
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pageNum <= 1}
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xs tabular-nums">
                      Page {pageNum} / {pdf.meta.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={pageNum >= pdf.meta.pageCount}
                      onClick={() =>
                        setPageNum((p) => Math.min(pdf.meta!.pageCount, p + 1))
                      }
                      aria-label="Next page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-center overflow-auto rounded-lg bg-[var(--bg-stage)] p-3">
                  <div
                    ref={stageRef}
                    onPointerDown={onStageDown}
                    onPointerMove={onStageMove}
                    onPointerUp={onStageUp}
                    className="relative inline-block cursor-crosshair select-none touch-none shadow-sm"
                  >
                    <canvas ref={canvasRef} className="block max-w-full" />
                    {pageBoxes.map((b) => (
                      <div
                        key={b.id}
                        onPointerDown={(e) => e.stopPropagation()}
                        className="group absolute border border-[#DC2626] bg-black/85"
                        style={{
                          left: `${b.x * 100}%`,
                          top: `${b.y * 100}%`,
                          width: `${b.w * 100}%`,
                          height: `${b.h * 100}%`,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setBoxes((prev) => prev.filter((item) => item.id !== b.id))
                          }
                          aria-label="Remove redaction box"
                          className="absolute -right-2 -top-2 hidden h-5 w-5 items-center justify-center rounded-full bg-[#DC2626] text-white group-hover:flex cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Search & Apply sidebar */}
            <aside className="lg:col-span-4">
              <div className="sticky top-20 space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Search &amp; auto-box text
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Find every occurrence across all pages and automatically place redaction boxes.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearchAndBox()}
                      placeholder="SSN, email, name..."
                      aria-label="Search text to redact"
                      className="h-9 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      disabled={searching || !searchTerm.trim()}
                      onClick={handleSearchAndBox}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0F172A] px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#F8FAFC] dark:text-[#0F172A] cursor-pointer"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Find</span>
                    </button>
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={caseSensitive}
                      onChange={(e) => setCaseSensitive(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#254EDB]"
                    />
                    <span>Case sensitive</span>
                  </label>
                  {searchStatus && (
                    <p className="mt-2 text-xs font-medium text-[#254EDB] dark:text-[#6B8CFF]">
                      {searchStatus}
                    </p>
                  )}
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-4">
                  <label className="block text-xs font-semibold text-[var(--text-primary)]">
                    Rasterization quality (affected pages)
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {([150, 200, 300] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDpi(d)}
                        className={`h-8 rounded-lg border font-mono text-xs font-semibold cursor-pointer ${
 dpi === d
 ?'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#60A5FA] dark:text-[#6B8CFF]'
 :'border-[var(--border-subtle)] text-[var(--text-secondary)]'
 }`}
                      >
                        {d} DPI
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Marked redactions
                    </span>
                    {boxes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBoxes([])}
                        className="text-[var(--text-secondary)] hover:text-[#DC2626] cursor-pointer"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  <p className="mt-1 font-mono tabular-nums text-[var(--text-secondary)]">
                    {boxes.length} {boxes.length === 1 ? 'box' : 'boxes'} across {affectedPageCount}{' '}
                    {affectedPageCount === 1 ? 'page' : 'pages'} ({pageBoxes.length} on current page)
                  </p>
                </div>

                <button
                  type="button"
                  disabled={boxes.length === 0 || pdf.progress.active}
                  onClick={handleApplyRedaction}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-40 cursor-pointer"
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>Permanently redact PDF</span>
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

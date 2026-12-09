import {diffLines, diffWords} from 'diff';
import type {Change} from 'diff';
import {ChevronLeft, ChevronRight, GitCompare} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {computeVisualPixelDiff} from '../../lib/canvasHelpers';
import {
  destroyPdfJsDocument,
  friendlyPdfError,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
} from '../../lib/pdfjs';
import type {PDFDocumentProxy} from '../../lib/pdfjs';
import {formatBytes} from '../../lib/pdfUtils';
import type {ToolProps} from '../../types/tool';

interface LoadedSide {
  file: File;
  doc: PDFDocumentProxy;
  pageCount: number;
}

async function extractPageText(doc: PDFDocumentProxy, pageNum: number): Promise<string> {
  if (pageNum > doc.numPages) return '';
  const page = await doc.getPage(pageNum);
  const tc = await page.getTextContent();
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;
  for (const item of tc.items) {
    if (!('str' in item)) continue;
    const y = item.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = item.str;
    } else {
      currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + item.str;
    }
    lastY = y;
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  page.cleanup();
  return lines.join('\n');
}

export function CompareTool({onBack}: ToolProps) {
  const [sideA, setSideA] = useState<LoadedSide | null>(null);
  const [sideB, setSideB] = useState<LoadedSide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'text' | 'visual'>('text');
  const [pageNum, setPageNum] = useState(1);
  const [textDiffGranularity, setTextDiffGranularity] = useState<'words' | 'lines'>('words');
  const [textChanges, setTextChanges] = useState<Change[]>([]);
  const [textStats, setTextStats] = useState({added: 0, removed: 0});
  const [sensitivity, setSensitivity] = useState(24);
  const [pixelStats, setPixelStats] = useState<{
    diffPercent: number;
    changedPixels: number;
  } | null>(null);

  const canvasARef = useRef<HTMLCanvasElement>(null);
  const canvasBRef = useRef<HTMLCanvasElement>(null);
  const canvasDiffRef = useRef<HTMLCanvasElement>(null);

  const sideARef = useRef<LoadedSide | null>(null);
  const sideBRef = useRef<LoadedSide | null>(null);

  useEffect(() => {
    sideARef.current = sideA;
  }, [sideA]);

  useEffect(() => {
    sideBRef.current = sideB;
  }, [sideB]);

  useEffect(() => {
    return () => {
      if (sideARef.current) destroyPdfJsDocument(sideARef.current.doc);
      if (sideBRef.current) destroyPdfJsDocument(sideBRef.current.doc);
    };
  }, []);

  const loadSide = async (which: 'A' | 'B', files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(null);
    try {
      const doc = await loadPdfJsDocument(f);
      const loaded: LoadedSide = {file: f, doc, pageCount: doc.numPages};
      if (which === 'A') {
        if (sideA) await destroyPdfJsDocument(sideA.doc);
        setSideA(loaded);
      } else {
        if (sideB) await destroyPdfJsDocument(sideB.doc);
        setSideB(loaded);
      }
      setPageNum(1);
    } catch (err) {
      setError(friendlyPdfError(err));
    }
  };

  const resetAll = async () => {
    if (sideA) await destroyPdfJsDocument(sideA.doc);
    if (sideB) await destroyPdfJsDocument(sideB.doc);
    setSideA(null);
    setSideB(null);
    setTextChanges([]);
    setPixelStats(null);
    setError(null);
  };

  // Compute text diff for current page
  useEffect(() => {
    if (!sideA || !sideB || tab !== 'text') return;
    let cancelled = false;
    (async () => {
      try {
        const [txtA, txtB] = await Promise.all([
          extractPageText(sideA.doc, pageNum),
          extractPageText(sideB.doc, pageNum),
        ]);
        if (cancelled) return;
        const changes =
          textDiffGranularity === 'words'
            ? diffWords(txtA, txtB)
            : diffLines(txtA, txtB);
        let added = 0;
        let removed = 0;
        for (const ch of changes) {
          const count = ch.value.trim() ? ch.value.trim().split(/\s+/).length : 0;
          if (ch.added) added += count;
          else if (ch.removed) removed += count;
        }
        setTextChanges(changes);
        setTextStats({added, removed});
      } catch (err) {
        if (!cancelled) setError(friendlyPdfError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sideA, sideB, pageNum, tab, textDiffGranularity]);

  // Compute visual pixel diff for current page
  useEffect(() => {
    if (!sideA || !sideB || tab !== 'visual') return;
    let cancelled = false;
    (async () => {
      const cA = canvasARef.current;
      const cB = canvasBRef.current;
      const cDiff = canvasDiffRef.current;
      if (!cA || !cB || !cDiff) return;

      try {
        const scale = 1.25;
        if (pageNum <= sideA.pageCount) {
          await renderPdfPageToCanvas(sideA.doc, pageNum, cA, scale);
        } else {
          cA.width = 400;
          cA.height = 560;
          const ctx = cA.getContext('2d')!;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, cA.width, cA.height);
        }

        if (pageNum <= sideB.pageCount) {
          await renderPdfPageToCanvas(sideB.doc, pageNum, cB, scale);
        } else {
          cB.width = cA.width;
          cB.height = cA.height;
          const ctx = cB.getContext('2d')!;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, cB.width, cB.height);
        }

        if (cancelled) return;
        const stats = computeVisualPixelDiff(cA, cB, cDiff, sensitivity);
        setPixelStats({
          diffPercent: stats.diffPercent,
          changedPixels: stats.changedPixels,
        });
      } catch (err) {
        if (!cancelled) setError(friendlyPdfError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sideA, sideB, pageNum, tab, sensitivity]);

  const maxPages = Math.max(sideA?.pageCount ?? 0, sideB?.pageCount ?? 0);

  return (
    <ToolWorkspace
      title="Compare PDF"
      description="Compare two PDF documents side-by-side with highlighted text diffs and per-page visual pixel-difference overlays."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={sideA && sideB ? 3 : sideA || sideB ? 2 : 1}
    >
      <div className="space-y-6">
        {/* Dual file pickers */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Document A (Original)
              </span>
              {sideA && (
                <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                  {sideA.pageCount}p · {formatBytes(sideA.file.size)}
                </span>
              )}
            </div>
            {sideA ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 py-2.5 dark:border-[#253143] dark:bg-[#0B0F17]">
                <span className="truncate text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {sideA.file.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    destroyPdfJsDocument(sideA.doc);
                    setSideA(null);
                  }}
                  className="text-xs font-medium text-[#254EDB] hover:underline dark:text-[#6B8CFF] cursor-pointer shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <DropZone
                compact
                label="Select Original PDF (A)"
                hint="Drop or click to load first document"
                onFiles={(f) => loadSide('A', f)}
              />
            )}
          </div>

          <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Document B (Modified)
              </span>
              {sideB && (
                <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                  {sideB.pageCount}p · {formatBytes(sideB.file.size)}
                </span>
              )}
            </div>
            {sideB ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 py-2.5 dark:border-[#253143] dark:bg-[#0B0F17]">
                <span className="truncate text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {sideB.file.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    destroyPdfJsDocument(sideB.doc);
                    setSideB(null);
                  }}
                  className="text-xs font-medium text-[#254EDB] hover:underline dark:text-[#6B8CFF] cursor-pointer shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <DropZone
                compact
                label="Select Modified PDF (B)"
                hint="Drop or click to load second document"
                onFiles={(f) => loadSide('B', f)}
              />
            )}
          </div>
        </div>

        {/* Comparison workspace */}
        {sideA && sideB && (
          <div className="space-y-4">
            {/* Controls bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-3.5 dark:border-[#1F2937] dark:bg-[#131A26]">
              <div className="inline-flex rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-0.5 dark:border-[#253143] dark:bg-[#0B0F17]">
                <button
                  type="button"
                  onClick={() => setTab('text')}
                  className={`h-8 rounded-md px-3.5 text-xs font-semibold cursor-pointer ${
                    tab === 'text'
                      ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                      : 'text-[#526071] dark:text-[#9CA3AF]'
                  }`}
                >
                  Text Diff
                </button>
                <button
                  type="button"
                  onClick={() => setTab('visual')}
                  className={`h-8 rounded-md px-3.5 text-xs font-semibold cursor-pointer ${
                    tab === 'visual'
                      ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                      : 'text-[#526071] dark:text-[#9CA3AF]'
                  }`}
                >
                  Visual Pixel Diff
                </button>
              </div>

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
                  Page {pageNum} / {maxPages}
                </span>
                <button
                  type="button"
                  disabled={pageNum >= maxPages}
                  onClick={() => setPageNum((p) => Math.min(maxPages, p + 1))}
                  aria-label="Next page"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={resetAll}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E7EC] px-3 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Process another pair</span>
              </button>
            </div>

            {tab === 'text' ? (
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] px-4 py-3 dark:border-[#1F2937]">
                  <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="text-[#15803D] dark:text-[#4ADE80]">
                      +{textStats.added} words added
                    </span>
                    <span className="text-[#DC2626] dark:text-[#F87171]">
                      −{textStats.removed} words removed
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTextDiffGranularity('words')}
                      className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                        textDiffGranularity === 'words'
                          ? 'bg-[#254EDB] text-white'
                          : 'text-[#526071] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Word diff
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextDiffGranularity('lines')}
                      className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                        textDiffGranularity === 'lines'
                          ? 'bg-[#254EDB] text-white'
                          : 'text-[#526071] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Line diff
                    </button>
                  </div>
                </div>
                <div className="max-h-[540px] overflow-y-auto p-5 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {textChanges.length === 0 ? (
                    <p className="text-[#526071] dark:text-[#9CA3AF]">
                      No selectable text found on page {pageNum}. Switch to Visual Pixel Diff to compare scanned or graphical pages.
                    </p>
                  ) : (
                    textChanges.map((part, idx) => (
                      <span
                        key={idx}
                        className={
                          part.added
                            ? 'rounded bg-[#DCFCE7] px-0.5 text-[#14532D] dark:bg-[#14532D]/60 dark:text-[#86EFAC]'
                            : part.removed
                              ? 'rounded bg-[#FEE2E2] px-0.5 text-[#991B1B] line-through dark:bg-[#7F1D1D]/60 dark:text-[#FCA5A5]'
                              : 'text-[#111827] dark:text-[#E5E7EB]'
                        }
                      >
                        {part.value}
                      </span>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] px-4 py-3 text-xs dark:border-[#1F2937] dark:bg-[#131A26]">
                  <div className="flex flex-wrap items-center gap-4">
                    {pixelStats && (
                      <span className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {pixelStats.diffPercent}% pixels changed ({pixelStats.changedPixels.toLocaleString()} px)
                      </span>
                    )}
                    <span className="text-[#DC2626] dark:text-[#F87171]">
                      Red: added in B
                    </span>
                    <span className="text-[#254EDB] dark:text-[#6B8CFF]">
                      Blue: removed from A
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="diff-sens" className="text-[#526071] dark:text-[#9CA3AF]">
                      Tolerance
                    </label>
                    <input
                      id="diff-sens"
                      type="range"
                      min={5}
                      max={80}
                      value={sensitivity}
                      onChange={(e) => setSensitivity(Number(e.target.value))}
                      className="w-28 accent-[#254EDB]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-3 dark:border-[#1F2937] dark:bg-[#131A26]">
                    <p className="mb-2 text-xs font-semibold text-[#526071] dark:text-[#9CA3AF]">
                      Document A · Page {pageNum}
                    </p>
                    <canvas
                      ref={canvasARef}
                      className="w-full rounded border border-[#E4E7EC] bg-white dark:border-[#253143]"
                    />
                  </div>
                  <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-3 dark:border-[#1F2937] dark:bg-[#131A26]">
                    <p className="mb-2 text-xs font-semibold text-[#526071] dark:text-[#9CA3AF]">
                      Document B · Page {pageNum}
                    </p>
                    <canvas
                      ref={canvasBRef}
                      className="w-full rounded border border-[#E4E7EC] bg-white dark:border-[#253143]"
                    />
                  </div>
                  <div className="rounded-xl border border-[#254EDB]/40 bg-[#FFFFFF] p-3 dark:border-[#6B8CFF]/40 dark:bg-[#131A26]">
                    <p className="mb-2 text-xs font-semibold text-[#254EDB] dark:text-[#6B8CFF]">
                      Visual Pixel-Diff Overlay
                    </p>
                    <canvas
                      ref={canvasDiffRef}
                      className="w-full rounded border border-[#E4E7EC] bg-white dark:border-[#253143]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </ToolWorkspace>
  );
}

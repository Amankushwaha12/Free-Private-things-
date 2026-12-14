import {ScrollText} from 'lucide-react';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {canvasToBlob} from '../../lib/canvasHelpers';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  parsePageRange,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

export function PdfToLongImageTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [rangeText, setRangeText] = useState('');
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [scale, setScale] = useState<1 | 1.5 | 2>(1.5);
  const [gapPx, setGapPx] = useState<number>(12);
  const [showDivider, setShowDivider] = useState<boolean>(true);
  const [bgColor, setBgColor] = useState<string>('#F1F5F9');

  const handleStitch = async () => {
    if (!pdf.file || !pdf.doc || !pdf.meta) return;
    const total = pdf.meta.pageCount;
    let pageNums: number[];
    if (rangeText.trim()) {
      const parsed = parsePageRange(rangeText, total);
      if (parsed.error || parsed.pages.length === 0) {
        pdf.setError(
          parsed.error ?? `Please enter valid page numbers between 1 and ${total}.`,
        );
        return;
      }
      pageNums = parsed.pages;
    } else {
      pageNums = Array.from({length: total}, (_, i) => i + 1);
    }

    const srcDoc = pdf.doc;
    const file = pdf.file;

    await pdf.startTask(async (signal, update) => {
      update(5, `Rendering ${pageNums.length} pages...`);
      const renderedCanvases: HTMLCanvasElement[] = [];

      let maxW = 0;
      let totalH = 0;

      for (let i = 0; i < pageNums.length; i++) {
        checkAborted(signal);
        const pageNum = pageNums[i];
        const c = document.createElement('canvas');
        await renderPdfPageToCanvas(srcDoc, pageNum, c, scale);
        renderedCanvases.push(c);
        maxW = Math.max(maxW, c.width);
        totalH += c.height;
        update(
          Math.round(((i + 1) / pageNums.length) * 70),
          `Rendered page ${pageNum} (${i + 1}/${pageNums.length})...`,
        );
        await yieldToMain();
      }

      const padding = gapPx;
      const outW = maxW + padding * 2;
      const outH =
        totalH + padding * 2 + Math.max(0, renderedCanvases.length - 1) * gapPx;

      // Guard browser canvas height limit (~16,384px safely)
      const MAX_DIM = 16000;
      const shrink = outH > MAX_DIM ? MAX_DIM / outH : 1;

      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = Math.max(1, Math.round(outW * shrink));
      finalCanvas.height = Math.max(1, Math.round(outH * shrink));
      const ctx = finalCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);

      let cursorY = padding * shrink;
      renderedCanvases.forEach((c, idx) => {
        const dw = Math.round(c.width * shrink);
        const dh = Math.round(c.height * shrink);
        const dx = Math.round((finalCanvas.width - dw) / 2);
        ctx.drawImage(c, dx, Math.round(cursorY), dw, dh);

        if (showDivider && idx < renderedCanvases.length - 1) {
          ctx.strokeStyle = 'rgba(15,23,42,0.14)';
          ctx.lineWidth = Math.max(1, Math.round(shrink));
          const lineY = Math.round(cursorY + dh + (gapPx * shrink) / 2);
          ctx.beginPath();
          ctx.moveTo(dx, lineY);
          ctx.lineTo(dx + dw, lineY);
          ctx.stroke();
        }

        cursorY += dh + gapPx * shrink;
        c.width = 0;
        c.height = 0;
      });

      update(88, `Encoding long ${format.toUpperCase()} image...`);
      const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(finalCanvas, mimeType, 0.9);
      const finalW = finalCanvas.width;
      const finalH = finalCanvas.height;
      finalCanvas.width = 0;
      finalCanvas.height = 0;

      const ext = format === 'png' ? 'png' : 'jpg';
      return {
        blob,
        fileName: withFileSuffix(file.name, 'long-image', ext),
        mimeType,
        size: blob.size,
        summary: `${pageNums.length} ${pageNums.length === 1 ? 'page' : 'pages'} stitched vertically (${finalW} × ${finalH} px)`,
      };
    });
  };

  return (
    <ToolWorkspace
      title="PDF to Long Image"
      description="Stitch multiple PDF pages into one continuous vertical PNG or JPG image."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={pdf.reset}
    >
      {pdf.progress.active ? (
        <div className="mx-auto max-w-xl">
          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      ) : pdf.result ? (
        <div className="mx-auto max-w-3xl">
          <ResultPanel
            result={pdf.result}
            onProcessAnother={pdf.reset}
            onBack={onBack}
          />
        </div>
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label="Pick a PDF to stitch into one long image"
          hint="Great for sharing multi-page PDFs on chat apps or mobile as a single scrollable PNG/JPG"
          onFiles={(files) => files[0] && void pdf.loadFile(files[0])}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px] lg:h-[calc(100dvh-146px)] min-h-0">
          {/* LEFT: Vertical Stitch Preview Strip */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs">
              <span className="font-bold text-[var(--text-primary)]">
                Vertical stitch preview
              </span>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {pdf.meta.pageCount}{' '}
                {pdf.meta.pageCount === 1 ? 'page' : 'pages'}
              </span>
            </div>
            <div
              style={{backgroundColor: bgColor}}
              className="flex-1 overflow-y-auto p-5 overscroll-contain"
            >
              <div
                className="mx-auto flex max-w-[360px] flex-col items-center"
                style={{gap: `${gapPx}px`}}
              >
                {Array.from(
                  {length: Math.min(pdf.meta.pageCount, 12)},
                  (_, i) => i + 1,
                ).map((p) => (
                  <div
                    key={p}
                    className="w-full overflow-hidden rounded-md border border-black/10 bg-white shadow-xs"
                  >
                    <PdfThumbnail doc={pdf.doc!} pageNumber={p} width={340} />
                  </div>
                ))}
                {pdf.meta.pageCount > 12 && (
                  <p className="rounded-lg bg-black/70 px-3 py-1.5 text-xs font-semibold text-white">
                    + {pdf.meta.pageCount - 12} more pages included in export
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Export Settings */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-4 overscroll-contain">
              <div>
                <label
                  htmlFor="long-img-range"
                  className="text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Pages to stitch (blank = all {pdf.meta.pageCount})
                </label>
                <input
                  id="long-img-range"
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder={`e.g. 1-${Math.min(5, pdf.meta.pageCount)}`}
                  className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Image format
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {(['png', 'jpeg'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormat(fmt)}
                      className={`h-8 rounded-lg border text-xs font-semibold uppercase cursor-pointer ${
                        format === fmt
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {fmt === 'jpeg' ? 'JPG (Smaller)' : 'PNG (Sharp)'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Resolution quality
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {v: 1, label: '1× Web'},
                      {v: 1.5, label: '1.5× Crisp'},
                      {v: 2, label: '2× HD'},
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setScale(opt.v)}
                      className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                        scale === opt.v
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[var(--text-secondary)]">
                    Gap between pages
                  </span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    {gapPx} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={28}
                  step={4}
                  value={gapPx}
                  onChange={(e) => setGapPx(Number(e.target.value))}
                  className="mt-1 w-full accent-[#059669]"
                />
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Seam background
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  {['#FFFFFF', '#F1F5F9', '#0F172A'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBgColor(hex)}
                      style={{backgroundColor: hex}}
                      aria-label={`Background ${hex}`}
                      className={`h-7 w-7 rounded-full border cursor-pointer ${
                        bgColor === hex
                          ? 'scale-110 border-[#059669] ring-2 ring-[#059669]/40'
                          : 'border-black/20'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <span>Subtle divider between pages</span>
                <input
                  type="checkbox"
                  checked={showDivider}
                  onChange={(e) => setShowDivider(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#059669]"
                />
              </label>
            </div>

            <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5">
              <button
                type="button"
                onClick={() => void handleStitch()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#34D399] cursor-pointer"
              >
                <ScrollText className="h-4 w-4" aria-hidden="true" />
                <span>Create Long Image</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ToolWorkspace>
  );
}

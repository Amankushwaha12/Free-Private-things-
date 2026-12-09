import {Image as ImageIcon} from 'lucide-react';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {canvasToBytes} from '../../lib/canvasHelpers';
import {pdfjsLib, renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  buildZipBlob,
  checkAborted,
  parsePageRange,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type ConvertMode = 'pages' | 'embedded';
type OutputFormat = 'jpeg' | 'png';

export function PdfToJpgTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [mode, setMode] = useState<ConvertMode>('pages');
  const [format, setFormat] = useState<OutputFormat>('jpeg');
  const [dpi, setDpi] = useState<72 | 150 | 300>(150);
  const [quality, setQuality] = useState(90);
  const [pageRange, setPageRange] = useState('');

  const handleConvert = async () => {
    if (!pdf.doc || !pdf.file || !pdf.meta) return;

    const parsed = parsePageRange(pageRange, pdf.meta.pageCount, {
      allowEmptyAsAll: true,
    });
    if (parsed.error) {
      pdf.setError(parsed.error);
      return;
    }
    const targetPages = parsed.pages;
    if (targetPages.length === 0) {
      pdf.setError('No pages selected.');
      return;
    }

    const doc = pdf.doc;
    const file = pdf.file;
    const baseName = file.name.replace(/\.pdf$/i, '');
    const ext = format === 'jpeg' ? 'jpg' : 'png';
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';

    const res = await pdf.startTask(async (signal, update) => {
      const entries: Array<{name: string; data: Uint8Array}> = [];

      if (mode === 'pages') {
        const scale = dpi / 72;
        const canvas = document.createElement('canvas');

        try {
          for (let i = 0; i < targetPages.length; i++) {
            checkAborted(signal);
            const pageNum = targetPages[i];
            update(
              Math.round(((i + 1) / targetPages.length) * 84) + 2,
              `Rendering page ${pageNum} (${i + 1}/${targetPages.length}) at ${dpi} DPI...`,
            );
            await renderPdfPageToCanvas(doc, pageNum, canvas, scale);
            const bytes = await canvasToBytes(canvas, mime, quality / 100);
            entries.push({
              name: `${baseName}_page_${String(pageNum).padStart(3, '0')}.${ext}`,
              data: bytes,
            });
            await yieldToMain();
          }
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      } else {
        // Extract embedded raster images via pdf.js operator list
        const ops = pdfjsLib.OPS;
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d');
        if (!tempCtx) throw new Error('Canvas context unavailable.');

        let imgIndex = 0;
        try {
          for (let i = 0; i < targetPages.length; i++) {
            checkAborted(signal);
            const pageNum = targetPages[i];
            update(
              Math.round(((i + 1) / targetPages.length) * 84) + 2,
              `Scanning page ${pageNum} for embedded images...`,
            );
            const page = await doc.getPage(pageNum);
            // Render at tiny scale first so pdf.js populates page.objs image bitmaps
            const tinyCanvas = document.createElement('canvas');
            const tinyVp = page.getViewport({scale: 0.25});
            tinyCanvas.width = Math.max(1, Math.floor(tinyVp.width));
            tinyCanvas.height = Math.max(1, Math.floor(tinyVp.height));
            const tinyCtx = tinyCanvas.getContext('2d');
            if (tinyCtx) {
              await page.render({canvasContext: tinyCtx, viewport: tinyVp}).promise;
            }
            tinyCanvas.width = 0;
            tinyCanvas.height = 0;

            const opList = await page.getOperatorList();
            const seenNames = new Set<string>();

            for (let j = 0; j < opList.fnArray.length; j++) {
              const fn = opList.fnArray[j];
              if (
                fn === ops.paintImageXObject ||
                fn === ops.paintImageXObjectRepeat ||
                fn === ops.paintInlineImageXObject
              ) {
                const arg = opList.argsArray[j]?.[0];
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                let imgObj: any = null;

                if (typeof arg === 'string') {
                  if (seenNames.has(arg)) continue;
                  seenNames.add(arg);
                  try {
                    imgObj = page.objs.has(arg)
                      ? page.objs.get(arg)
                      : page.commonObjs.has(arg)
                        ? page.commonObjs.get(arg)
                        : null;
                  } catch {
                    imgObj = null;
                  }
                } else if (arg && typeof arg === 'object' && arg.width && arg.height) {
                  imgObj = arg;
                }

                if (!imgObj || !imgObj.width || !imgObj.height) continue;

                tempCanvas.width = imgObj.width;
                tempCanvas.height = imgObj.height;
                tempCtx.clearRect(0, 0, imgObj.width, imgObj.height);

                if (imgObj.bitmap) {
                  tempCtx.drawImage(imgObj.bitmap, 0, 0);
                } else if (imgObj.data) {
                  const pixels = imgObj.width * imgObj.height;
                  const rgba = new Uint8ClampedArray(pixels * 4);
                  const src: Uint8ClampedArray | Uint8Array = imgObj.data;
                  if (src.length === pixels * 4) {
                    rgba.set(src);
                  } else if (src.length === pixels * 3) {
                    for (let p = 0, s = 0, d = 0; p < pixels; p++, s += 3, d += 4) {
                      rgba[d] = src[s];
                      rgba[d + 1] = src[s + 1];
                      rgba[d + 2] = src[s + 2];
                      rgba[d + 3] = 255;
                    }
                  } else if (src.length === pixels) {
                    for (let p = 0, d = 0; p < pixels; p++, d += 4) {
                      rgba[d] = src[p];
                      rgba[d + 1] = src[p];
                      rgba[d + 2] = src[p];
                      rgba[d + 3] = 255;
                    }
                  } else {
                    continue;
                  }
                  tempCtx.putImageData(
                    new ImageData(rgba, imgObj.width, imgObj.height),
                    0,
                    0,
                  );
                } else {
                  continue;
                }

                imgIndex++;
                const bytes = await canvasToBytes(tempCanvas, mime, quality / 100);
                entries.push({
                  name: `${baseName}_p${pageNum}_img${String(imgIndex).padStart(2, '0')}.${ext}`,
                  data: bytes,
                });
              }
            }
            page.cleanup();
            await yieldToMain();
          }
        } finally {
          tempCanvas.width = 0;
          tempCanvas.height = 0;
        }

        if (entries.length === 0) {
          throw new Error(
            'No embedded raster images were found in the selected pages. Switch to "Render pages as images" to export vector/text pages.',
          );
        }
      }

      checkAborted(signal);
      if (entries.length === 1) {
        const single = entries[0];
        const copy = new Uint8Array(single.data.byteLength);
        copy.set(single.data);
        const blob = new Blob([copy.buffer], {type: mime});
        return {
          blob,
          fileName: single.name,
          mimeType: mime,
          size: blob.size,
          summary:
            mode === 'pages'
              ? `Rendered 1 page as ${ext.toUpperCase()} at ${dpi} DPI.`
              : `Extracted 1 embedded ${ext.toUpperCase()} image.`,
        };
      }

      update(88, 'Creating ZIP archive...');
      const zipBlob = await buildZipBlob(entries, (pct) => {
        update(88 + Math.round(pct * 0.12), 'Creating ZIP archive...');
      });
      return {
        blob: zipBlob,
        fileName: withFileSuffix(
          file.name,
          mode === 'pages' ? `_images_${dpi}dpi` : '_embedded_images',
          '.zip',
        ),
        mimeType: 'application/zip',
        size: zipBlob.size,
        summary:
          mode === 'pages'
            ? `Exported ${entries.length} pages as ${ext.toUpperCase()} at ${dpi} DPI.`
            : `Extracted ${entries.length} embedded images into a ZIP archive.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="PDF to JPG"
      description="Render PDF pages to crisp JPG or PNG images at 72, 150, or 300 DPI, or extract embedded images directly."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to export images from'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <p className="mb-3 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Document preview ({pdf.meta.pageCount} pages)
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from(
                    {length: Math.min(pdf.meta.pageCount, 24)},
                    (_, i) => i + 1,
                  ).map((pageNum) => (
                    <div
                      key={pageNum}
                      className="rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-2 dark:border-[#253143] dark:bg-[#0B0F17]"
                    >
                      <PdfThumbnail doc={pdf.doc!} pageNumber={pageNum} width={140} />
                      <p className="mt-1.5 text-center font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                        Page {pageNum}
                      </p>
                    </div>
                  ))}
                </div>
                {pdf.meta.pageCount > 24 && (
                  <p className="mt-3 text-xs text-[#526071] dark:text-[#9CA3AF]">
                    Showing first 24 thumbnails. All {pdf.meta.pageCount} pages will be processed unless restricted by page range.
                  </p>
                )}
              </div>
            </div>

            <aside className="lg:col-span-4">
              <div className="sticky top-20 space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Export mode
                  </label>
                  <div className="mt-2 grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('pages')}
                      className={`rounded-lg border p-2.5 text-left cursor-pointer ${
                        mode === 'pages'
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.06] dark:border-[#6B8CFF] dark:bg-[#4F75FF]/10'
                          : 'border-[#E4E7EC] dark:border-[#253143]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Render pages as images
                      </p>
                      <p className="mt-0.5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                        Convert each page to JPG or PNG
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('embedded')}
                      className={`rounded-lg border p-2.5 text-left cursor-pointer ${
                        mode === 'embedded'
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.06] dark:border-[#6B8CFF] dark:bg-[#4F75FF]/10'
                          : 'border-[#E4E7EC] dark:border-[#253143]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Extract embedded images
                      </p>
                      <p className="mt-0.5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                        Pull original raster photos inside the PDF
                      </p>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Image format
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(['jpeg', 'png'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormat(fmt)}
                        className={`h-9 rounded-lg border text-xs font-semibold uppercase cursor-pointer ${
                          format === fmt
                            ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {fmt === 'jpeg' ? 'JPG' : 'PNG'}
                      </button>
                    ))}
                  </div>
                </div>

                {mode === 'pages' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Resolution (DPI)
                    </label>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {([72, 150, 300] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDpi(d)}
                          className={`h-9 rounded-lg border font-mono text-xs font-semibold cursor-pointer ${
                            dpi === d
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                              : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {d} DPI
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {format === 'jpeg' && (
                  <div>
                    <div className="flex justify-between text-xs">
                      <label htmlFor="jpg-quality" className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        JPG quality
                      </label>
                      <span className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {quality}%
                      </span>
                    </div>
                    <input
                      id="jpg-quality"
                      type="range"
                      min={50}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#254EDB]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="pdf2jpg-range"
                    className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                  >
                    Page range (optional)
                  </label>
                  <input
                    id="pdf2jpg-range"
                    type="text"
                    value={pageRange}
                    onChange={(e) => setPageRange(e.target.value)}
                    placeholder={`All (1-${pdf.meta.pageCount})`}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                  />
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleConvert}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {mode === 'pages' ? `Export as ${format === 'jpeg' ? 'JPG' : 'PNG'}` : 'Extract images'}
                  </span>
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

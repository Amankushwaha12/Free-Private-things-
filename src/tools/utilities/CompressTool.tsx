import {FileArchive, SlidersHorizontal} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  formatBytes,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type CompressionPreset = 'lossless' | 'balanced' | 'maximum' | 'custom';

interface PresetInfo {
  id: Exclude<CompressionPreset, 'custom'>;
  title: string;
  subtitle: string;
  dpi?: number;
  quality?: number;
  note: string;
}

const PRESETS: PresetInfo[] = [
  {
    id: 'lossless',
    title: 'Lossless Cleanup',
    subtitle: 'Keeps vector text & sharp zoom',
    note: 'Rebuilds object streams and removes unused PDF bloat without re-rasterizing pages.',
  },
  {
    id: 'balanced',
    title: 'Balanced (Recommended)',
    subtitle: '130 DPI · 72% JPEG quality',
    dpi: 130,
    quality: 0.72,
    note: 'Ideal for scanned documents, slide decks, and image-heavy PDFs.',
  },
  {
    id: 'maximum',
    title: 'Maximum Shrink',
    subtitle: '96 DPI · 54% JPEG quality',
    dpi: 96,
    quality: 0.54,
    note: 'Smallest possible file size for strict email or portal upload limits.',
  },
];

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode compressed page image.'));
          return;
        }
        blob
          .arrayBuffer()
          .then((buf) => resolve(new Uint8Array(buf)))
          .catch(reject);
      },
      'image/jpeg',
      quality,
    );
  });
}

export function CompressTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [customDpi, setCustomDpi] = useState(120);
  const [customQuality, setCustomQuality] = useState(68);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [grayscale, setGrayscale] = useState(false);

  const handleCompress = async () => {
    if (!pdf.file || !pdf.doc || !pdf.meta) return;
    const file = pdf.file;
    const srcDoc = pdf.doc;
    const total = pdf.meta.pageCount;
    const originalSize = file.size;

    const res = await pdf.startTask(async (signal, update) => {
      let bytes: Uint8Array;

      if (preset === 'lossless') {
        update(20, 'Optimizing PDF object structure...');
        const libDoc = await loadPdfLibDocument(file);
        checkAborted(signal);
        if (stripMetadata) {
          libDoc.setTitle('');
          libDoc.setAuthor('');
          libDoc.setSubject('');
          libDoc.setKeywords([]);
          libDoc.setProducer('');
          libDoc.setCreator('');
        }
        update(70, 'Compressing object streams...');
        bytes = await libDoc.save({
          useObjectStreams: true,
          objectsPerTick: 100,
        });
      } else {
        const chosen = PRESETS.find((p) => p.id === preset);
        const dpi = preset === 'custom' ? customDpi : (chosen?.dpi ?? 130);
        const quality =
          preset === 'custom' ? customQuality / 100 : (chosen?.quality ?? 0.72);
        const scale = dpi / 72;

        const outDoc = await PDFDocument.create();
        const canvas = document.createElement('canvas');

        for (let i = 1; i <= total; i++) {
          checkAborted(signal);
          update(
            Math.round(((i - 1) / total) * 88) + 5,
            `Compressing page ${i} of ${total} (${dpi} DPI)...`,
          );

          const page = await srcDoc.getPage(i);
          const origViewport = page.getViewport({scale: 1});
          page.cleanup();

          await renderPdfPageToCanvas(srcDoc, i, canvas, scale);

          if (grayscale) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const d = imgData.data;
              for (let p = 0; p < d.length; p += 4) {
                const lum = Math.round(
                  0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2],
                );
                d[p] = lum;
                d[p + 1] = lum;
                d[p + 2] = lum;
              }
              ctx.putImageData(imgData, 0, 0);
            }
          }

          const jpegBytes = await canvasToJpegBytes(canvas, quality);
          const embedded = await outDoc.embedJpg(jpegBytes);
          const outPage = outDoc.addPage([
            origViewport.width,
            origViewport.height,
          ]);
          outPage.drawImage(embedded, {
            x: 0,
            y: 0,
            width: origViewport.width,
            height: origViewport.height,
          });
          await yieldToMain();
        }

        canvas.width = 0;
        canvas.height = 0;

        checkAborted(signal);
        update(95, 'Finalizing compressed PDF...');
        bytes = await outDoc.save({useObjectStreams: true});
      }

      const blob = pdfBytesToBlob(bytes);
      const diff = originalSize - blob.size;
      const pct = originalSize > 0 ? Math.round((diff / originalSize) * 100) : 0;

      const summary =
        diff > 0
          ? `Reduced from ${formatBytes(originalSize)} to ${formatBytes(blob.size)} (${pct}% smaller across ${total} ${total === 1 ? 'page' : 'pages'}).`
          : `Output is ${formatBytes(blob.size)} (original was ${formatBytes(originalSize)} — this PDF is already highly compact; try Maximum Shrink for smaller output).`;

      return {
        blob,
        fileName: withFileSuffix(file.name, '_compressed', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Compress PDF"
      description="Shrink PDF file sizes locally in your browser with lossless structure optimization or balanced image downsampling."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to compress'}
          disabled={pdf.loading}
          onFiles={(files) => {
            if (files[0]) void pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left preview & compression details */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
                  Document preview (Page 1 of {pdf.meta.pageCount})
                </p>
                <div className="flex justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={220} />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Current file size
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[var(--text-primary)]">
                    {formatBytes(pdf.meta.fileSize)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right compression controls */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Choose compression level
                </h2>

                <div className="mt-3 space-y-2.5">
                  {PRESETS.map((item) => {
                    const active = preset === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setPreset(item.id)}
                        className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#7C3AED] bg-[#F5F3FF] dark:border-[#A78BFA] dark:bg-[#2E1065]/60'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {item.note}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[#6D28D9] dark:text-[#DDD6FE] whitespace-nowrap shrink-0">
                          {item.subtitle}
                        </span>
                      </button>
                    );
                  })}

                  {/* Custom slider option */}
                  <button
                    type="button"
                    onClick={() => setPreset('custom')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      preset === 'custom'
                        ? 'border-[#7C3AED] bg-[#F5F3FF] dark:border-[#A78BFA] dark:bg-[#2E1065]/60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <SlidersHorizontal
                        className="h-4 w-4 text-[#6D28D9] dark:text-[#DDD6FE]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-sm font-bold text-[var(--text-primary)]">
                          Custom DPI &amp; Quality
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Fine-tune resolution and JPEG compression manually
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#6D28D9] dark:text-[#DDD6FE] tabular-nums">
                      {customDpi} DPI · {customQuality}%
                    </span>
                  </button>
                </div>

                {preset === 'custom' && (
                  <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:grid-cols-2">
                    <label className="block text-xs">
                      <div className="mb-1.5 flex justify-between font-semibold text-[var(--text-primary)]">
                        <span>Resolution (DPI)</span>
                        <span className="font-mono tabular-nums">
                          {customDpi} DPI
                        </span>
                      </div>
                      <input
                        type="range"
                        min={72}
                        max={220}
                        step={6}
                        value={customDpi}
                        onChange={(e) => setCustomDpi(Number(e.target.value))}
                        className="w-full accent-[#7C3AED]"
                      />
                    </label>
                    <label className="block text-xs">
                      <div className="mb-1.5 flex justify-between font-semibold text-[var(--text-primary)]">
                        <span>Image quality</span>
                        <span className="font-mono tabular-nums">
                          {customQuality}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={92}
                        step={2}
                        value={customQuality}
                        onChange={(e) =>
                          setCustomQuality(Number(e.target.value))
                        }
                        className="w-full accent-[#7C3AED]"
                      />
                    </label>
                  </div>
                )}

                {/* Additional toggles */}
                <div className="mt-4 flex flex-wrap gap-4 border-t border-[var(--border-subtle)] pt-4">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripMetadata}
                      onChange={(e) => setStripMetadata(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#7C3AED]"
                    />
                    <span>Strip hidden document metadata</span>
                  </label>

                  {preset !== 'lossless' && (
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={grayscale}
                        onChange={(e) => setGrayscale(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#7C3AED]"
                      />
                      <span>Convert to grayscale for extra savings</span>
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={() => void handleCompress()}
                  className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#6D28D9] disabled:opacity-40 dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] cursor-pointer"
                >
                  <FileArchive className="h-4 w-4" aria-hidden="true" />
                  <span>Compress PDF</span>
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

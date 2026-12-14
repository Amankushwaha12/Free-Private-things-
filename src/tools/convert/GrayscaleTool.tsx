import {Contrast} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type ToneMode = 'grayscale' | 'crisp-bw' | 'high-contrast';

function applyMonochromeFilter(
  canvas: HTMLCanvasElement,
  mode: ToneMode,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (mode === 'high-contrast') {
      lum = (lum - 128) * 1.45 + 128;
      lum = Math.max(0, Math.min(255, lum));
    } else if (mode === 'crisp-bw') {
      // Soft threshold keeps anti-aliased edges readable while whitening gray backgrounds
      if (lum > 210) lum = 255;
      else if (lum < 85) lum = 0;
      else lum = ((lum - 85) / (210 - 85)) * 255;
    }
    const v = Math.round(lum);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
}

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode grayscale page.'));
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

export function GrayscaleTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [toneMode, setToneMode] = useState<ToneMode>('grayscale');
  const [dpi, setDpi] = useState<150 | 200 | 300>(150);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const renderPreview = async () => {
      if (!pdf.doc || !previewCanvasRef.current) return;
      try {
        await renderPdfPageToCanvas(pdf.doc, 1, previewCanvasRef.current, 0.65);
        if (!cancelled && previewCanvasRef.current) {
          applyMonochromeFilter(previewCanvasRef.current, toneMode);
        }
      } catch {
        // Ignore preview cancellation
      }
    };
    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, toneMode]);

  const handleConvert = async () => {
    if (!pdf.file || !pdf.doc || !pdf.meta) return;
    const file = pdf.file;
    const srcDoc = pdf.doc;
    const total = pdf.meta.pageCount;

    const res = await pdf.startTask(async (signal, update) => {
      const outDoc = await PDFDocument.create();
      const canvas = document.createElement('canvas');
      const scale = dpi / 72;

      for (let i = 1; i <= total; i++) {
        checkAborted(signal);
        update(
          Math.round(((i - 1) / total) * 88) + 5,
          `Converting page ${i} of ${total} to grayscale...`,
        );

        const page = await srcDoc.getPage(i);
        const origViewport = page.getViewport({scale: 1});
        page.cleanup();

        await renderPdfPageToCanvas(srcDoc, i, canvas, scale);
        applyMonochromeFilter(canvas, toneMode);
        const jpgBytes = await canvasToJpegBytes(canvas, 0.86);
        const embedded = await outDoc.embedJpg(jpgBytes);

        const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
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
      update(95, 'Saving print-friendly PDF...');
      const bytes = await outDoc.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_grayscale', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Converted ${total} ${total === 1 ? 'page' : 'pages'} using ${
          toneMode === 'crisp-bw'
            ? 'Print-Saver B&W'
            : toneMode === 'high-contrast'
              ? 'High-Contrast Grayscale'
              : 'Standard Grayscale'
        } at ${dpi} DPI.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Grayscale PDF"
      description="Convert color PDFs into clean black-and-white or ink-saving print sheets locally in your browser."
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
            pdf.loading ? 'Reading PDF...' : 'Select a color PDF to convert'
          }
          disabled={pdf.loading}
          onFiles={(files) => {
            if (files[0]) void pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Live monochrome preview */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
                  Live monochrome preview (Page 1)
                </p>
                <div className="flex justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-stage)] p-4">
                  <canvas
                    ref={previewCanvasRef}
                    className="max-h-[420px] w-auto rounded shadow-md"
                  />
                </div>
              </div>
            </div>

            {/* Settings */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Grayscale style
                </h2>
                <div className="mt-3 space-y-2.5">
                  {(
                    [
                      {
                        id: 'grayscale',
                        title: 'Standard Grayscale',
                        desc: 'Smooth tonal shades — preserves photos, charts, and subtle shading.',
                      },
                      {
                        id: 'high-contrast',
                        title: 'High Contrast',
                        desc: 'Darkens faded text and sharpens scanned handouts.',
                      },
                      {
                        id: 'crisp-bw',
                        title: 'Print-Saver B&W',
                        desc: 'Whitens tinted page backgrounds to save printer toner and ink.',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setToneMode(opt.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                        toneMode === opt.id
                          ? 'border-[#059669] bg-[#ECFDF5] dark:border-[#34D399] dark:bg-[#064E3B]/60'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {opt.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                    Print resolution
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {([150, 200, 300] as const).map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setDpi(val)}
                        className={`h-10 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                          dpi === val
                            ? 'border-[#059669] bg-[#059669] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#022C22]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        }`}
                      >
                        {val} DPI
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={() => void handleConvert()}
                  className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-40 dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#059669] cursor-pointer"
                >
                  <Contrast className="h-4 w-4" aria-hidden="true" />
                  <span>Convert to Grayscale</span>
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

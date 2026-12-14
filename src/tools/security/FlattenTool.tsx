import {Layers2, ShieldCheck} from 'lucide-react';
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
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type FlattenMode = 'forms' | 'visual';

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode flattened page image.'));
        return;
      }
      blob
        .arrayBuffer()
        .then((buf) => resolve(new Uint8Array(buf)))
        .catch(reject);
    }, 'image/png');
  });
}

export function FlattenTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [mode, setMode] = useState<FlattenMode>('forms');
  const [dpi, setDpi] = useState<150 | 200 | 300>(200);

  const handleFlatten = async () => {
    if (!pdf.file || !pdf.doc || !pdf.meta) return;
    const file = pdf.file;
    const srcDoc = pdf.doc;
    const total = pdf.meta.pageCount;

    const res = await pdf.startTask(async (signal, update) => {
      if (mode === 'forms') {
        update(25, 'Loading PDF form fields...');
        const libDoc = await loadPdfLibDocument(file);
        checkAborted(signal);

        const form = libDoc.getForm();
        const fieldCount = form.getFields().length;
        update(60, `Flattening ${fieldCount} form field(s)...`);
        if (fieldCount > 0) {
          form.flatten();
        }
        checkAborted(signal);
        update(90, 'Saving flattened PDF...');
        const bytes = await libDoc.save({useObjectStreams: true});
        const blob = pdfBytesToBlob(bytes);
        return {
          blob,
          fileName: withFileSuffix(file.name, '_flattened', '.pdf'),
          mimeType: 'application/pdf',
          size: blob.size,
          summary:
            fieldCount > 0
              ? `Locked ${fieldCount} interactive form ${fieldCount === 1 ? 'field' : 'fields'} into static vector pages.`
              : 'No editable AcroForm fields were detected; saved a clean copy. Use Full Visual Flatten to lock annotations and layers.',
        };
      }

      // Full Visual Flatten (Rasterize every page cleanly so annotations/signatures cannot be lifted)
      const outDoc = await PDFDocument.create();
      const canvas = document.createElement('canvas');
      const scale = dpi / 72;

      for (let i = 1; i <= total; i++) {
        checkAborted(signal);
        update(
          Math.round(((i - 1) / total) * 88) + 5,
          `Flattening page ${i} of ${total} at ${dpi} DPI...`,
        );

        const page = await srcDoc.getPage(i);
        const origViewport = page.getViewport({scale: 1});
        page.cleanup();

        await renderPdfPageToCanvas(srcDoc, i, canvas, scale);
        const pngBytes = await canvasToPngBytes(canvas);
        const embedded = await outDoc.embedPng(pngBytes);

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
      update(95, 'Saving locked PDF...');
      const bytes = await outDoc.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_flattened', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Flattened all ${total} ${total === 1 ? 'page' : 'pages'} at ${dpi} DPI into non-editable static sheets.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Flatten PDF"
      description="Permanently lock interactive form fields, signatures, and annotations so recipients cannot edit or move them."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to flatten'}
          disabled={pdf.loading}
          onFiles={(files) => {
            if (files[0]) void pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
                  Preview (Page 1 of {pdf.meta.pageCount})
                </p>
                <div className="flex justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={220} />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Flattening method
                </h2>

                <div className="mt-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('forms')}
                    className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      mode === 'forms'
                        ? 'border-[#E11D48] bg-[#FFF1F2] dark:border-[#FB7185] dark:bg-[#4C0519]/60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Flatten Form Fields (Vector)
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      Merges interactive text boxes, checkboxes, and dropdowns
                      directly into the page while keeping crisp searchable text.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('visual')}
                    className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      mode === 'visual'
                        ? 'border-[#E11D48] bg-[#FFF1F2] dark:border-[#FB7185] dark:bg-[#4C0519]/60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Full Visual Flatten (Lock Everything)
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      Renders every page into a single flat layer so signatures,
                      stamps, highlights, and comments can never be selected or
                      removed.
                    </p>
                  </button>
                </div>

                {mode === 'visual' && (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                      Output resolution
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {([150, 200, 300] as const).map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setDpi(val)}
                          className={`h-10 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                            dpi === val
                              ? 'border-[#E11D48] bg-[#E11D48] text-white dark:border-[#F43F5E] dark:bg-[#F43F5E]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          }`}
                        >
                          {val} DPI
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="mt-4 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#34D399]"
                    aria-hidden="true"
                  />
                  <span>
                    Flattening runs 100% locally — your document never leaves
                    this device.
                  </span>
                </p>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={() => void handleFlatten()}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E11D48] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] disabled:opacity-40 dark:bg-[#F43F5E] dark:hover:bg-[#E11D48] cursor-pointer"
                >
                  <Layers2 className="h-4 w-4" aria-hidden="true" />
                  <span>Flatten PDF</span>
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

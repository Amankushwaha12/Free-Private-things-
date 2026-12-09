import {Check, FileOutput} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  formatPagesToRange,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

export function ExtractTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [rangeInput, setRangeInput] = useState('');

  const handleLoad = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setSelected(new Set());
    setRangeInput('');
    await pdf.loadFile(f);
  };

  const togglePage = (pageNum: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      setRangeInput(formatPagesToRange(Array.from(next)));
      return next;
    });
  };

  const handleRangeChange = (value: string) => {
    setRangeInput(value);
    if (!pdf.meta) return;
    const parsed = parsePageRange(value, pdf.meta.pageCount);
    if (!parsed.error) {
      setSelected(new Set(parsed.pages));
    }
  };

  const selectPreset = (kind: 'all' | 'none' | 'odd' | 'even') => {
    if (!pdf.meta) return;
    const pages: number[] = [];
    for (let i = 1; i <= pdf.meta.pageCount; i++) {
      if (kind === 'all') pages.push(i);
      else if (kind === 'odd' && i % 2 === 1) pages.push(i);
      else if (kind === 'even' && i % 2 === 0) pages.push(i);
    }
    setSelected(new Set(pages));
    setRangeInput(formatPagesToRange(pages));
  };

  const handleExtract = async () => {
    if (!pdf.file || !pdf.meta) return;
    const parsed = parsePageRange(rangeInput, pdf.meta.pageCount, {
      preserveOrder: true,
    });
    if (parsed.error) {
      pdf.setError(parsed.error);
      return;
    }
    if (parsed.pages.length === 0) {
      pdf.setError('Select at least one page or enter a page range to extract.');
      return;
    }

    const file = pdf.file;
    const pagesToExtract = parsed.pages;

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading source PDF...');
      const srcDoc = await loadPdfLibDocument(file);
      checkAborted(signal);

      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(
        srcDoc,
        pagesToExtract.map((p) => p - 1),
      );

      for (let i = 0; i < copied.length; i++) {
        checkAborted(signal);
        outDoc.addPage(copied[i]);
        if (i % 10 === 0) {
          update(
            15 + Math.round(((i + 1) / copied.length) * 75),
            `Extracting page ${i + 1} of ${copied.length}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving extracted PDF...');
      const bytes = await outDoc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_extracted', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Extracted ${pagesToExtract.length} ${pagesToExtract.length === 1 ? 'page' : 'pages'} (${formatPagesToRange(pagesToExtract)}).`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Extract pages"
      description="Pick specific pages via thumbnail selection or range notation (e.g. 1-3, 7, 10-) into a new PDF."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to extract pages from'}
          disabled={pdf.loading}
          onFiles={handleLoad}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Click pages to extract ({selected.size} selected)
                  </p>
                  <div className="flex items-center gap-1.5">
                    {(['all', 'odd', 'even', 'none'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => selectPreset(preset)}
                        className="rounded-md border border-[#E4E7EC] px-2.5 py-1 text-xs font-medium capitalize text-[#526071] hover:bg-[#F8F9FA] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:bg-[#1C2536] cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({length: pdf.meta.pageCount}, (_, i) => i + 1).map(
                    (pageNum) => {
                      const isSel = selected.has(pageNum);
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => togglePage(pageNum)}
                          aria-pressed={isSel}
                          className={`relative rounded-lg border-2 p-2 text-left transition-colors cursor-pointer ${
                            isSel
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.06] dark:border-[#6B8CFF] dark:bg-[#4F75FF]/15'
                              : 'border-[#E4E7EC] bg-[#F8F9FA] hover:border-[#94A3B8] dark:border-[#253143] dark:bg-[#0B0F17]'
                          }`}
                        >
                          <PdfThumbnail doc={pdf.doc!} pageNumber={pageNum} width={140} />
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="font-mono text-xs tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                              Page {pageNum}
                            </span>
                            {isSel && (
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#254EDB] text-white dark:bg-[#4F75FF]">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>

            <aside className="lg:col-span-4">
              <div className="sticky top-20 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <label
                  htmlFor="extract-range-input"
                  className="block text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]"
                >
                  Page range
                </label>
                <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF]">
                  Supports ranges and open bounds, e.g.{' '}
                  <code className="font-mono text-[#111827] dark:text-[#F3F4F6]">
                    1-3, 7, 10-
                  </code>
                </p>
                <input
                  id="extract-range-input"
                  type="text"
                  value={rangeInput}
                  onChange={(e) => handleRangeChange(e.target.value)}
                  placeholder={`1-${Math.min(3, pdf.meta.pageCount)}`}
                  className="mt-3 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 font-mono text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
                <button
                  type="button"
                  disabled={!rangeInput.trim() || pdf.progress.active}
                  onClick={handleExtract}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer disabled:cursor-not-allowed"
                >
                  <FileOutput className="h-4 w-4" aria-hidden="true" />
                  <span>Extract {selected.size || ''} pages</span>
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

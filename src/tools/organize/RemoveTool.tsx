import {Trash2} from 'lucide-react';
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

export function RemoveTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [toRemove, setToRemove] = useState<Set<number>>(new Set());
  const [rangeInput, setRangeInput] = useState('');

  const handleLoad = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setToRemove(new Set());
    setRangeInput('');
    await pdf.loadFile(f);
  };

  const toggleRemove = (pageNum: number) => {
    setToRemove((prev) => {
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
      setToRemove(new Set(parsed.pages));
    }
  };

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
    const parsed = parsePageRange(rangeInput, pdf.meta.pageCount);
    if (parsed.error) {
      pdf.setError(parsed.error);
      return;
    }
    const removeSet = new Set(parsed.pages);
    if (removeSet.size === 0) {
      pdf.setError('Select at least one page to remove.');
      return;
    }
    const keepPages: number[] = [];
    for (let i = 1; i <= pdf.meta.pageCount; i++) {
      if (!removeSet.has(i)) keepPages.push(i);
    }
    if (keepPages.length === 0) {
      pdf.setError('You cannot remove all pages from a PDF. Leave at least one page.');
      return;
    }

    const file = pdf.file;
    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading source PDF...');
      const srcDoc = await loadPdfLibDocument(file);
      checkAborted(signal);

      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(
        srcDoc,
        keepPages.map((p) => p - 1),
      );
      for (let i = 0; i < copied.length; i++) {
        checkAborted(signal);
        outDoc.addPage(copied[i]);
        if (i % 10 === 0) {
          update(
            15 + Math.round(((i + 1) / copied.length) * 75),
            `Keeping page ${i + 1} of ${copied.length}...`,
          );
          await yieldToMain();
        }
      }
      checkAborted(signal);
      update(94, 'Saving PDF...');
      const bytes = await outDoc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_removed', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Removed ${removeSet.size} ${removeSet.size === 1 ? 'page' : 'pages'}; ${keepPages.length} pages remaining.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const remainingCount = (pdf.meta?.pageCount ?? 0) - toRemove.size;

  return (
    <ToolWorkspace
      title="Remove pages"
      description="Click thumbnails or enter page numbers to permanently strip unwanted pages from a PDF."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to remove pages from'}
          disabled={pdf.loading}
          onFiles={handleLoad}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Click pages to mark for removal ({toRemove.size} marked)
                  </p>
                  {toRemove.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setToRemove(new Set());
                        setRangeInput('');
                      }}
                      className="text-xs font-medium text-[#526071] hover:text-[#111827] dark:text-[#9CA3AF] cursor-pointer"
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({length: pdf.meta.pageCount}, (_, i) => i + 1).map(
                    (pageNum) => {
                      const marked = toRemove.has(pageNum);
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => toggleRemove(pageNum)}
                          aria-pressed={marked}
                          className={`relative rounded-lg border-2 p-2 text-left transition-all cursor-pointer ${
                            marked
                              ? 'border-[#DC2626] bg-[#FEF2F2] opacity-70 dark:border-[#F87171] dark:bg-[#450A0A]/30'
                              : 'border-[#E4E7EC] bg-[#F8F9FA] hover:border-[#94A3B8] dark:border-[#253143] dark:bg-[#0B0F17]'
                          }`}
                        >
                          <PdfThumbnail doc={pdf.doc!} pageNumber={pageNum} width={140} />
                          <div className="mt-1.5 flex items-center justify-between">
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                marked
                                  ? 'line-through text-[#DC2626] dark:text-[#F87171]'
                                  : 'text-[#111827] dark:text-[#F3F4F6]'
                              }`}
                            >
                              Page {pageNum}
                            </span>
                            {marked && (
                              <span className="text-[11px] font-semibold text-[#DC2626] dark:text-[#F87171]">
                                Remove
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
                  htmlFor="remove-range-input"
                  className="block text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]"
                >
                  Pages to remove
                </label>
                <input
                  id="remove-range-input"
                  type="text"
                  value={rangeInput}
                  onChange={(e) => handleRangeChange(e.target.value)}
                  placeholder="e.g. 2, 4-6"
                  className="mt-2 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 font-mono text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
                <dl className="mt-4 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[#526071] dark:text-[#9CA3AF]">Removing</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
                      {toRemove.size}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#526071] dark:text-[#9CA3AF]">Remaining</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {Math.max(0, remainingCount)}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={
                    toRemove.size === 0 ||
                    remainingCount <= 0 ||
                    pdf.progress.active
                  }
                  onClick={handleApply}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Remove selected pages</span>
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

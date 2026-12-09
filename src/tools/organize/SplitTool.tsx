import {Plus, Scissors, Trash2} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  buildZipBlob,
  checkAborted,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type SplitMode = 'ranges' | 'everyN' | 'eachPage';

interface RangeEntry {
  id: string;
  value: string;
}

export function SplitTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [mode, setMode] = useState<SplitMode>('ranges');
  const [ranges, setRanges] = useState<RangeEntry[]>([
    {id: 'r1', value: '1-1'},
  ]);
  const [everyN, setEveryN] = useState(2);

  const handleLoad = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    await pdf.loadFile(f);
  };

  const addRangeRow = () => {
    const max = pdf.meta?.pageCount ?? 1;
    setRanges((prev) => [
      ...prev,
      {id: `r-${Date.now()}-${prev.length}`, value: `1-${max}`},
    ]);
  };

  const handleSplit = async () => {
    if (!pdf.file || !pdf.meta) return;
    const maxPages = pdf.meta.pageCount;

    // Build list of chunks (each chunk is a list of 1-based page numbers)
    const chunks: Array<{label: string; pages: number[]}> = [];

    if (mode === 'eachPage') {
      for (let p = 1; p <= maxPages; p++) {
        chunks.push({label: `page_${String(p).padStart(3, '0')}`, pages: [p]});
      }
    } else if (mode === 'everyN') {
      const step = Math.max(1, Math.floor(everyN));
      let idx = 1;
      for (let start = 1; start <= maxPages; start += step) {
        const end = Math.min(maxPages, start + step - 1);
        const pages: number[] = [];
        for (let p = start; p <= end; p++) pages.push(p);
        chunks.push({label: `part_${idx}_p${start}-${end}`, pages});
        idx++;
      }
    } else {
      for (let i = 0; i < ranges.length; i++) {
        const parsed = parsePageRange(ranges[i].value, maxPages, {
          preserveOrder: true,
        });
        if (parsed.error) {
          pdf.setError(`Range ${i + 1}: ${parsed.error}`);
          return;
        }
        if (parsed.pages.length === 0) {
          pdf.setError(`Range ${i + 1} is empty.`);
          return;
        }
        chunks.push({label: `part_${i + 1}`, pages: parsed.pages});
      }
    }

    if (chunks.length === 0) {
      pdf.setError('No output parts specified.');
      return;
    }

    const file = pdf.file;
    const res = await pdf.startTask(async (signal, update) => {
      update(5, 'Loading PDF document...');
      const srcDoc = await loadPdfLibDocument(file);
      const baseName = file.name.replace(/\.pdf$/i, '');

      if (chunks.length === 1) {
        checkAborted(signal);
        update(45, 'Creating split PDF...');
        const outDoc = await PDFDocument.create();
        const copied = await outDoc.copyPages(
          srcDoc,
          chunks[0].pages.map((p) => p - 1),
        );
        copied.forEach((p) => outDoc.addPage(p));
        const bytes = await outDoc.save();
        const blob = pdfBytesToBlob(bytes);
        return {
          blob,
          fileName: withFileSuffix(file.name, '_split', '.pdf'),
          mimeType: 'application/pdf',
          size: blob.size,
          summary: `Created 1 PDF containing ${chunks[0].pages.length} pages.`,
        };
      }

      const zipEntries: Array<{name: string; data: Uint8Array}> = [];
      for (let i = 0; i < chunks.length; i++) {
        checkAborted(signal);
        const chunk = chunks[i];
        update(
          Math.round(((i + 1) / chunks.length) * 80) + 5,
          `Creating file ${i + 1} of ${chunks.length}...`,
        );
        const outDoc = await PDFDocument.create();
        const copied = await outDoc.copyPages(
          srcDoc,
          chunk.pages.map((p) => p - 1),
        );
        copied.forEach((p) => outDoc.addPage(p));
        const bytes = await outDoc.save();
        zipEntries.push({
          name: `${baseName}_${chunk.label}.pdf`,
          data: bytes,
        });
        await yieldToMain();
      }

      checkAborted(signal);
      update(88, 'Compressing ZIP archive...');
      const zipBlob = await buildZipBlob(zipEntries, (pct) => {
        update(88 + Math.round(pct * 0.12), 'Compressing ZIP archive...');
      });

      return {
        blob: zipBlob,
        fileName: withFileSuffix(file.name, '_split', '.zip'),
        mimeType: 'application/zip',
        size: zipBlob.size,
        summary: `Split into ${chunks.length} separate PDF files inside a ZIP archive.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Split PDF"
      description="Divide a PDF by custom page ranges, every N pages, or into one file per page."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to split'}
          disabled={pdf.loading}
          onFiles={handleLoad}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Preview grid */}
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Page overview ({pdf.meta.pageCount} pages)
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({length: pdf.meta.pageCount}, (_, i) => i + 1).map(
                    (pageNum) => (
                      <div
                        key={pageNum}
                        className="rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-2 dark:border-[#253143] dark:bg-[#0B0F17]"
                      >
                        <PdfThumbnail doc={pdf.doc!} pageNumber={pageNum} width={140} />
                        <p className="mt-1.5 text-center font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                          Page {pageNum}
                        </p>
                      </div>
                    ),
                  )}
                </div>
              </div>
            </div>

            {/* Split options */}
            <aside className="lg:col-span-4">
              <div className="sticky top-20 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Split mode
                </h2>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  {(
                    [
                      {
                        id: 'ranges',
                        title: 'By page ranges',
                        desc: 'Create one PDF per range you define',
                      },
                      {
                        id: 'everyN',
                        title: 'Every N pages',
                        desc: 'Fixed-size sequential chunks',
                      },
                      {
                        id: 'eachPage',
                        title: 'Every page separate',
                        desc: `${pdf.meta.pageCount} individual PDFs in a ZIP`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        mode === opt.id
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.06] dark:border-[#6B8CFF] dark:bg-[#4F75FF]/10'
                          : 'border-[#E4E7EC] hover:border-[#CBD5E1] dark:border-[#253143] dark:hover:border-[#374151]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {opt.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>

                {mode === 'ranges' && (
                  <div className="mt-4 space-y-2.5 border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
                        Output ranges
                      </span>
                      <button
                        type="button"
                        onClick={addRangeRow}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#254EDB] hover:underline dark:text-[#6B8CFF] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add range</span>
                      </button>
                    </div>
                    {ranges.map((r, idx) => (
                      <div key={r.id} className="flex items-center gap-2">
                        <span className="w-12 font-mono text-xs text-[#526071] dark:text-[#9CA3AF]">
                          Part {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={r.value}
                          onChange={(e) =>
                            setRanges((prev) =>
                              prev.map((item) =>
                                item.id === r.id
                                  ? {...item, value: e.target.value}
                                  : item,
                              ),
                            )
                          }
                          placeholder={`e.g. 1-${Math.min(3, pdf.meta!.pageCount)}`}
                          aria-label={`Range for part ${idx + 1}`}
                          className="h-9 flex-1 rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                        />
                        {ranges.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRanges((prev) => prev.filter((item) => item.id !== r.id))
                            }
                            aria-label={`Remove part ${idx + 1}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] hover:text-[#DC2626] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {mode === 'everyN' && (
                  <div className="mt-4 border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                    <label
                      htmlFor="every-n-input"
                      className="block text-xs font-medium text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Pages per file
                    </label>
                    <input
                      id="every-n-input"
                      type="number"
                      min={1}
                      max={pdf.meta.pageCount}
                      value={everyN}
                      onChange={(e) => setEveryN(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 font-mono text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                    <p className="mt-1.5 font-mono text-xs text-[#526071] dark:text-[#9CA3AF]">
                      Produces {Math.ceil(pdf.meta.pageCount / Math.max(1, everyN))} PDF files
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleSplit}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer"
                >
                  <Scissors className="h-4 w-4" aria-hidden="true" />
                  <span>Split PDF</span>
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

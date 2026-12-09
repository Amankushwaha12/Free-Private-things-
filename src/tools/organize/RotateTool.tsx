import {RotateCw} from 'lucide-react';
import {degrees} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type TargetScope = 'all' | 'selected' | 'odd' | 'even';

export function RotateTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [angle, setAngle] = useState<90 | 180 | 270>(90);
  const [scope, setScope] = useState<TargetScope>('all');
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());

  const pageWillRotate = (pageNum: number): boolean => {
    if (scope === 'all') return true;
    if (scope === 'odd') return pageNum % 2 === 1;
    if (scope === 'even') return pageNum % 2 === 0;
    return selectedPages.has(pageNum);
  };

  const togglePage = (pageNum: number) => {
    if (scope !== 'selected') setScope('selected');
    setSelectedPages((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      return next;
    });
  };

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
    if (scope === 'selected' && selectedPages.size === 0) {
      pdf.setError('Click at least one page thumbnail to rotate, or choose All / Odd / Even.');
      return;
    }

    const file = pdf.file;
    const total = pdf.meta.pageCount;

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading PDF...');
      const doc = await loadPdfLibDocument(file);
      const pages = doc.getPages();
      let rotatedCount = 0;

      for (let i = 0; i < pages.length; i++) {
        checkAborted(signal);
        const pageNum = i + 1;
        if (pageWillRotate(pageNum)) {
          const cur = pages[i].getRotation().angle;
          pages[i].setRotation(degrees((cur + angle) % 360));
          rotatedCount++;
        }
        if (i % 15 === 0) {
          update(
            15 + Math.round(((i + 1) / total) * 75),
            `Updating page ${i + 1} of ${total}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving rotated PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_rotated', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Rotated ${rotatedCount} ${rotatedCount === 1 ? 'page' : 'pages'} by ${angle}° clockwise.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Rotate PDF"
      description="Rotate all pages, odd/even pages, or selected thumbnails by 90°, 180°, or 270° with zero quality loss."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to rotate'}
          disabled={pdf.loading}
          onFiles={(files) => {
            setSelectedPages(new Set());
            if (files[0]) pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <p className="mb-3 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Live rotation preview (click any page to toggle custom selection)
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({length: pdf.meta.pageCount}, (_, i) => i + 1).map(
                    (pageNum) => {
                      const active = pageWillRotate(pageNum);
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => togglePage(pageNum)}
                          className={`rounded-lg border-2 p-2 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.05] dark:border-[#6B8CFF] dark:bg-[#4F75FF]/10'
                              : 'border-[#E4E7EC] bg-[#F8F9FA] dark:border-[#253143] dark:bg-[#0B0F17]'
                          }`}
                        >
                          <PdfThumbnail
                            doc={pdf.doc!}
                            pageNumber={pageNum}
                            rotation={active ? angle : 0}
                            width={140}
                          />
                          <div className="mt-1.5 flex items-center justify-between font-mono text-xs tabular-nums">
                            <span className="text-[#111827] dark:text-[#F3F4F6]">
                              Page {pageNum}
                            </span>
                            {active && (
                              <span className="text-[#254EDB] dark:text-[#6B8CFF]">
                                +{angle}°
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
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Rotation angle
                </h2>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {([90, 180, 270] as const).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => setAngle(deg)}
                      className={`h-10 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        angle === deg
                          ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                          : 'border-[#E4E7EC] bg-[#F8F9FA] text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {deg}° CW
                    </button>
                  ))}
                </div>

                <h2 className="mt-5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Apply to pages
                </h2>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {(
                    [
                      {id: 'all', label: 'All pages'},
                      {id: 'selected', label: `Selected (${selectedPages.size})`},
                      {id: 'odd', label: 'Odd pages'},
                      {id: 'even', label: 'Even pages'},
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScope(opt.id)}
                      className={`h-9 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                        scope === opt.id
                          ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                          : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleApply}
                  className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer"
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                  <span>Apply rotation</span>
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

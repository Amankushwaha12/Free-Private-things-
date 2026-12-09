import {Hash} from 'lucide-react';
import {StandardFonts} from 'pdf-lib';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  hexToPdfRgb,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type AnchorPos =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

type NumberFormat = 'n' | 'page-n-of-total' | 'n-slash-total' | 'dash-n-dash';

const ANCHORS: Array<{id: AnchorPos; label: string}> = [
  {id: 'top-left', label: 'Top Left'},
  {id: 'top-center', label: 'Top Center'},
  {id: 'top-right', label: 'Top Right'},
  {id: 'bottom-left', label: 'Bottom Left'},
  {id: 'bottom-center', label: 'Bottom Center'},
  {id: 'bottom-right', label: 'Bottom Right'},
];

export function PageNumbersTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [anchor, setAnchor] = useState<AnchorPos>('bottom-center');
  const [format, setFormat] = useState<NumberFormat>('page-n-of-total');
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(11);
  const [margin, setMargin] = useState(28);
  const [color, setColor] = useState('#374151');
  const [pageRange, setPageRange] = useState('');

  const formatLabel = (num: number, total: number) => {
    switch (format) {
      case 'n':
        return `${num}`;
      case 'page-n-of-total':
        return `Page ${num} of ${total}`;
      case 'n-slash-total':
        return `${num} / ${total}`;
      case 'dash-n-dash':
        return `— ${num} —`;
    }
  };

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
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

    const file = pdf.file;
    const totalNumbered = startNumber + targetPages.length - 1;

    const res = await pdf.startTask(async (signal, update) => {
      update(8, 'Loading PDF...');
      const doc = await loadPdfLibDocument(file);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pdfColor = hexToPdfRgb(color);
      const pages = doc.getPages();

      for (let i = 0; i < targetPages.length; i++) {
        checkAborted(signal);
        const pageIndex = targetPages[i] - 1;
        const page = pages[pageIndex];
        const {width, height} = page.getSize();
        const text = formatLabel(startNumber + i, totalNumbered);
        const textWidth = font.widthOfTextAtSize(text, fontSize);

        let x = margin;
        if (anchor.endsWith('center')) x = (width - textWidth) / 2;
        else if (anchor.endsWith('right')) x = Math.max(margin, width - textWidth - margin);

        const y = anchor.startsWith('top')
          ? Math.max(margin, height - margin - fontSize)
          : margin;

        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          color: pdfColor,
        });

        if (i % 15 === 0) {
          update(
            12 + Math.round(((i + 1) / targetPages.length) * 80),
            `Numbering page ${i + 1} of ${targetPages.length}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving numbered PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_numbered', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Added page numbers to ${targetPages.length} pages starting at ${startNumber}.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const sampleText = formatLabel(
    startNumber,
    startNumber + Math.max(0, (pdf.meta?.pageCount ?? 1) - 1),
  );

  const previewPosClass: Record<AnchorPos, string> = {
    'top-left': 'top-3 left-3',
    'top-center': 'top-3 left-1/2 -translate-x-1/2',
    'top-right': 'top-3 right-3',
    'bottom-left': 'bottom-3 left-3',
    'bottom-center': 'bottom-3 left-1/2 -translate-x-1/2',
    'bottom-right': 'bottom-3 right-3',
  };

  return (
    <ToolWorkspace
      title="Add page numbers"
      description="Stamp clean vector page numbers onto any corner or header/footer center with custom numbering and page ranges."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to number'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Live placement preview */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <p className="mb-3 text-xs font-semibold text-[#526071] dark:text-[#9CA3AF]">
                  Position preview (Page 1)
                </p>
                <div className="relative mx-auto max-w-[380px] overflow-hidden rounded-lg border border-[#E4E7EC] bg-white shadow-xs dark:border-[#253143]">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={380} />
                  <div
                    className={`pointer-events-none absolute rounded bg-white/85 px-2 py-0.5 font-sans font-medium shadow-xs ${previewPosClass[anchor]}`}
                    style={{color, fontSize: Math.max(10, Math.min(20, fontSize))}}
                  >
                    {sampleText}
                  </div>
                </div>
              </div>
            </div>

            {/* Options */}
            <aside className="lg:col-span-5">
              <div className="space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Position (6 anchors)
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {ANCHORS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAnchor(a.id)}
                        className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                          anchor === a.id
                            ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pn-format"
                    className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                  >
                    Number format
                  </label>
                  <select
                    id="pn-format"
                    value={format}
                    onChange={(e) => setFormat(e.target.value as NumberFormat)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                  >
                    <option value="n">1</option>
                    <option value="page-n-of-total">Page 1 of N</option>
                    <option value="n-slash-total">1 / N</option>
                    <option value="dash-n-dash">— 1 —</option>
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="pn-start"
                      className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Start #
                    </label>
                    <input
                      id="pn-start"
                      type="number"
                      min={0}
                      value={startNumber}
                      onChange={(e) => setStartNumber(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pn-size"
                      className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Font (pt)
                    </label>
                    <input
                      id="pn-size"
                      type="number"
                      min={6}
                      max={48}
                      value={fontSize}
                      onChange={(e) => setFontSize(Math.max(6, Math.min(48, Number(e.target.value) || 11)))}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pn-margin"
                      className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Margin (pt)
                    </label>
                    <input
                      id="pn-margin"
                      type="number"
                      min={8}
                      max={144}
                      value={margin}
                      onChange={(e) => setMargin(Math.max(8, Math.min(144, Number(e.target.value) || 28)))}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pn-color"
                      className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Text color
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id="pn-color"
                        type="color"
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        className="h-9 w-10 cursor-pointer rounded border border-[#CBD5E1] bg-transparent p-0.5 dark:border-[#253143]"
                      />
                      <span className="font-mono text-xs uppercase text-[#526071] dark:text-[#9CA3AF]">
                        {color}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="pn-range"
                      className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                    >
                      Page range
                    </label>
                    <input
                      id="pn-range"
                      type="text"
                      value={pageRange}
                      onChange={(e) => setPageRange(e.target.value)}
                      placeholder={`All (1-${pdf.meta.pageCount})`}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleApply}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Hash className="h-4 w-4" aria-hidden="true" />
                  <span>Add page numbers</span>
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

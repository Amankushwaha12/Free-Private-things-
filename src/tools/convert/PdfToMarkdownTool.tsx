import {Check, Copy, Download, FileCode2} from 'lucide-react';
import {useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import type {PDFDocumentProxy} from '../../lib/pdfjs';
import {
  checkAborted,
  downloadBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface TextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  bold: boolean;
}

interface TextLine {
  y: number;
  fontSize: number;
  bold: boolean;
  runs: TextRun[];
  text: string;
}

function buildPageLines(runs: TextRun[]): TextLine[] {
  if (runs.length === 0) return [];
  const sorted = [...runs].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > Math.max(a.fontSize, b.fontSize) * 0.45) return dy;
    return a.x - b.x;
  });

  const lines: TextLine[] = [];
  for (const run of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - run.y) <= Math.max(last.fontSize, run.fontSize) * 0.5) {
      last.runs.push(run);
      last.fontSize = Math.max(last.fontSize, run.fontSize);
      last.bold = last.bold && run.bold;
    } else {
      lines.push({
        y: run.y,
        fontSize: run.fontSize,
        bold: run.bold,
        runs: [run],
        text: '',
      });
    }
  }

  for (const line of lines) {
    line.runs.sort((a, b) => a.x - b.x);
    let out = '';
    for (let i = 0; i < line.runs.length; i++) {
      const r = line.runs[i];
      if (i > 0) {
        const prev = line.runs[i - 1];
        const gap = r.x - (prev.x + prev.width);
        if (gap > r.fontSize * 0.18 && !out.endsWith(' ') && !r.str.startsWith(' ')) {
          out += ' ';
        }
      }
      out += r.str;
    }
    line.text = out.replace(/\s+/g, ' ').trim();
  }

  return lines.filter((l) => l.text.length > 0);
}

function splitLineIntoTableCells(line: TextLine): string[] {
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < line.runs.length; i++) {
    const r = line.runs[i];
    if (i > 0) {
      const prev = line.runs[i - 1];
      const gap = r.x - (prev.x + prev.width);
      if (gap > Math.max(14, line.fontSize * 1.4)) {
        cells.push(current.trim());
        current = r.str;
        continue;
      } else if (gap > r.fontSize * 0.18 && !current.endsWith(' ')) {
        current += ' ';
      }
    }
    current += r.str;
  }
  if (current.trim()) cells.push(current.trim());
  return cells;
}

async function extractDocumentContent(
  doc: PDFDocumentProxy,
  includePageSeparators: boolean,
  signal: AbortSignal,
  update: (pct: number, label: string) => void,
): Promise<{markdown: string; plainText: string; wordCount: number}> {
  const allPageLines: TextLine[][] = [];
  const sizeHistogram = new Map<number, number>();

  for (let p = 1; p <= doc.numPages; p++) {
    checkAborted(signal);
    update(
      Math.round((p / doc.numPages) * 80) + 5,
      `Extracting text from page ${p} of ${doc.numPages}...`,
    );
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const runs: TextRun[] = [];

    for (const item of tc.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const t = item.transform;
      const fontSize = Math.max(6, Math.round(Math.hypot(t[0], t[1]) * 10) / 10);
      const fontName = ('fontName' in item ? String(item.fontName) : '').toLowerCase();
      runs.push({
        str: item.str,
        x: t[4],
        y: t[5],
        width: item.width || item.str.length * fontSize * 0.5,
        fontSize,
        bold: fontName.includes('bold') || fontName.includes('black'),
      });
      const bucket = Math.round(fontSize);
      sizeHistogram.set(bucket, (sizeHistogram.get(bucket) ?? 0) + item.str.length);
    }
    page.cleanup();
    allPageLines.push(buildPageLines(runs));
    await yieldToMain();
  }

  // Determine modal body font size
  let bodySize = 11;
  let maxChars = 0;
  for (const [size, count] of sizeHistogram.entries()) {
    if (count > maxChars) {
      maxChars = count;
      bodySize = size;
    }
  }

  const mdBlocks: string[] = [];
  const txtBlocks: string[] = [];

  for (let pIdx = 0; pIdx < allPageLines.length; pIdx++) {
    const lines = allPageLines[pIdx];
    if (includePageSeparators && pIdx > 0) {
      mdBlocks.push(`\n---\n<!-- Page ${pIdx + 1} -->\n`);
      txtBlocks.push(`\n--- Page ${pIdx + 1} ---\n`);
    }

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      txtBlocks.push(line.text);

      // Heuristic table detection: 2+ consecutive lines with >= 2 widely separated columns
      const cells = splitLineIntoTableCells(line);
      if (cells.length >= 2) {
        const tableRows: string[][] = [cells];
        let j = i + 1;
        while (j < lines.length) {
          const nextCells = splitLineIntoTableCells(lines[j]);
          if (nextCells.length >= 2 && Math.abs(nextCells.length - cells.length) <= 1) {
            tableRows.push(nextCells);
            txtBlocks.push(lines[j].text);
            j++;
          } else {
            break;
          }
        }
        if (tableRows.length >= 2) {
          const cols = Math.max(...tableRows.map((r) => r.length));
          const padRow = (r: string[]) =>
            `| ${Array.from({length: cols}, (_, c) => (r[c] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`;
          const sep = `| ${Array.from({length: cols}, () => '---').join(' | ')} |`;
          mdBlocks.push(
            [padRow(tableRows[0]), sep, ...tableRows.slice(1).map(padRow)].join('\n'),
          );
          i = j;
          continue;
        }
      }

      // Headings by relative font size
      const ratio = line.fontSize / Math.max(1, bodySize);
      if (ratio >= 1.55 && line.text.length <= 140) {
        mdBlocks.push(`# ${line.text}`);
      } else if (ratio >= 1.28 && line.text.length <= 140) {
        mdBlocks.push(`## ${line.text}`);
      } else if ((ratio >= 1.12 || (line.bold && line.text.length <= 90)) && line.text.length <= 120) {
        mdBlocks.push(`### ${line.text}`);
      } else if (/^[•◦▪▸‣\-–—*]\s+/.test(line.text)) {
        mdBlocks.push(`- ${line.text.replace(/^[•◦▪▸‣\-–—*]\s+/, '')}`);
      } else if (/^\d+[.)]\s+/.test(line.text)) {
        mdBlocks.push(line.text.replace(/^(\d+)[.)]\s+/, '$1. '));
      } else {
        mdBlocks.push(line.text);
      }
      i++;
    }
  }

  const markdown = mdBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  const plainText = txtBlocks.join('\n').trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return {markdown, plainText, wordCount};
}

export function PdfToMarkdownTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [format, setFormat] = useState<'markdown' | 'text'>('markdown');
  const [pageSeparators, setPageSeparators] = useState(true);
  const [extracted, setExtracted] = useState<{
    markdown: string;
    plainText: string;
    wordCount: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleLoad = async (files: File[]) => {
    setExtracted(null);
    if (files[0]) await pdf.loadFile(files[0]);
  };

  const handleExtract = async () => {
    if (!pdf.doc) return;
    const doc = pdf.doc;
    const res = await pdf.startTask(async (signal, update) => {
      return extractDocumentContent(doc, pageSeparators, signal, update);
    });
    if (res) {
      if (!res.plainText) {
        pdf.setError(
          'No selectable text was found in this PDF (it may contain only scanned images).',
        );
      }
      setExtracted(res);
    }
  };

  const activeContent = extracted
    ? format === 'markdown'
      ? extracted.markdown
      : extracted.plainText
    : '';

  const handleCopy = async () => {
    if (!activeContent) return;
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pdf.setError('Clipboard access was denied by your browser.');
    }
  };

  const handleDownload = () => {
    if (!activeContent || !pdf.file) return;
    const isMd = format === 'markdown';
    const blob = new Blob([activeContent], {
      type: isMd ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const name = withFileSuffix(pdf.file.name, '_extracted', isMd ? '.md' : '.txt');
    downloadBlob(blob, name);
  };

  return (
    <ToolWorkspace
      title="PDF to Text"
      description="Extract structured Markdown (headings by font size, lists, and tables) or clean plain text from any text-based PDF."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      step={extracted ? 3 : pdf.meta ? 2 : 1}
      onResetFile={() => {
        setExtracted(null);
        pdf.reset();
      }}
    >
      {!pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to extract text'}
          disabled={pdf.loading}
          onFiles={handleLoad}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-0.5 dark:border-[#253143] dark:bg-[#0B0F17]">
                <button
                  type="button"
                  onClick={() => setFormat('markdown')}
                  className={`h-8 rounded-md px-3 text-xs font-semibold cursor-pointer ${
                    format === 'markdown'
                      ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                      : 'text-[#526071] dark:text-[#9CA3AF]'
                  }`}
                >
                  Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('text')}
                  className={`h-8 rounded-md px-3 text-xs font-semibold cursor-pointer ${
                    format === 'text'
                      ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                      : 'text-[#526071] dark:text-[#9CA3AF]'
                  }`}
                >
                  Plain Text (.txt)
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#526071] dark:text-[#9CA3AF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageSeparators}
                  onChange={(e) => setPageSeparators(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#254EDB]"
                />
                <span>Include page dividers</span>
              </label>
            </div>

            <button
              type="button"
              disabled={pdf.progress.active}
              onClick={handleExtract}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#254EDB] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
            >
              <FileCode2 className="h-4 w-4" aria-hidden="true" />
              <span>{extracted ? 'Re-extract text' : 'Extract text'}</span>
            </button>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />

          {extracted && (
            <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] dark:border-[#1F2937] dark:bg-[#131A26]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] px-4 py-3 dark:border-[#1F2937]">
                <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                  {extracted.wordCount.toLocaleString()} words · {activeContent.length.toLocaleString()} characters
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E7EC] px-3 text-xs font-medium text-[#111827] hover:bg-[#F8F9FA] dark:border-[#253143] dark:text-[#F3F4F6] dark:hover:bg-[#1C2536] cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#254EDB] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] dark:bg-[#4F75FF] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download {format === 'markdown' ? '.md' : '.txt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExtracted(null);
                      pdf.reset();
                    }}
                    className="inline-flex h-8 items-center rounded-lg border border-[#E4E7EC] px-3 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                  >
                    Process another file
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                value={activeContent}
                aria-label="Extracted text output"
                className="h-[460px] w-full resize-y bg-transparent p-4 font-mono text-xs leading-relaxed text-[#111827] focus:outline-none dark:text-[#E5E7EB]"
              />
            </div>
          )}
        </div>
      )}
    </ToolWorkspace>
  );
}

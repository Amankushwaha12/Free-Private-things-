import {FileSpreadsheet, FileUp} from 'lucide-react';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import {useMemo, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {pdfBytesToBlob} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

type PageSizeChoice = 'a4' | 'letter';
type OrientationChoice = 'landscape' | 'portrait';
type HeaderTheme = 'emerald' | 'blue' | 'slate';

const HEADER_COLORS: Record<
  HeaderTheme,
  {label: string; hex: string; rgb: [number, number, number]}
> = {
  emerald: {label: 'Emerald', hex: '#059669', rgb: [0.02, 0.59, 0.41]},
  blue: {label: 'Cobalt', hex: '#2563EB', rgb: [0.15, 0.39, 0.92]},
  slate: {label: 'Slate', hex: '#1E293B', rgb: [0.12, 0.16, 0.23]},
};

const SAMPLE_CSVS: Array<{label: string; title: string; csv: string}> = [
  {
    label: 'Expense Sheet',
    title: 'Monthly Expense Summary',
    csv: `Date,Category,Description,Status,Amount
2026-12-01,Software,Design & Productivity Suite,Paid,$49.00
2026-12-03,Travel,Client Visit Train Pass,Paid,$84.50
2026-12-06,Office,Printing Paper & Toner,Approved,$62.20
2026-12-09,Hardware,USB-C Backup Drive,Paid,$119.00
2026-12-11,Hosting,Static Domain Renewal,Pending,$18.00`,
  },
  {
    label: 'Team Schedule',
    title: 'Sprint Release Checklist',
    csv: `Task,Owner,Priority,Target Date,Progress
PDF Collage Styles,Design,High,Dec 12,Complete
Convert Tools Expansion,Engineering,High,Dec 12,Complete
Offline PWA QA Check,QA,Medium,Dec 14,In Progress
Documentation Refresh,Product,Low,Dec 15,Planned`,
  },
];

function sanitizeAscii(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Auto-detect tab-separated vs comma-separated
  const firstLine = normalized.split('\n')[0] ?? '';
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"' && normalized[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell.trim());
  rows.push(row);

  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  return rows.map((r) =>
    Array.from({length: maxCols}, (_, idx) => r[idx] ?? ''),
  );
}

export function CsvToPdfTool({onBack}: ToolProps) {
  const [csvText, setCsvText] = useState<string>(SAMPLE_CSVS[0].csv);
  const [reportTitle, setReportTitle] = useState<string>(SAMPLE_CSVS[0].title);
  const [pageSize, setPageSize] = useState<PageSizeChoice>('a4');
  const [orientation, setOrientation] = useState<OrientationChoice>('landscape');
  const [headerTheme, setHeaderTheme] = useState<HeaderTheme>('emerald');
  const [zebraRows, setZebraRows] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(() => parseCsvRows(csvText), [csvText]);
  const headerRow = rows[0] ?? [];
  const dataRows = rows.slice(1);

  const handleLoadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const txt = await file.text();
      setCsvText(txt);
      setReportTitle(file.name.replace(/\.[^.]+$/, '') || 'Table Report');
      setError(null);
      setResult(null);
    } catch {
      setError('Could not read the selected CSV file.');
    }
  };

  const handleExportPdf = async () => {
    if (rows.length === 0 || headerRow.length === 0) {
      setError('Please paste CSV data or load a .csv file first.');
      return;
    }
    setError(null);
    setProgress({active: true, percent: 30, label: 'Building PDF table...'});

    try {
      const pdfDoc = await PDFDocument.create();
      const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const base =
        pageSize === 'letter' ? {w: 612, h: 792} : {w: 595.28, h: 841.89};
      const pageW = orientation === 'landscape' ? base.h : base.w;
      const pageH = orientation === 'landscape' ? base.w : base.h;
      const margin = 40;
      const tableW = pageW - margin * 2;
      const colCount = headerRow.length;

      // Weight column widths proportionally to average content length (bounded)
      const colWeights = Array.from({length: colCount}, (_, c) => {
        let maxLen = Math.max(6, (headerRow[c] ?? '').length);
        for (const r of dataRows.slice(0, 40)) {
          maxLen = Math.max(maxLen, (r[c] ?? '').length);
        }
        return Math.min(34, maxLen);
      });
      const totalWeight = colWeights.reduce((a, b) => a + b, 0) || 1;
      const colWidths = colWeights.map((w) => (w / totalWeight) * tableW);

      const rowH = 22;
      const headerH = 26;
      const [hr, hg, hb] = HEADER_COLORS[headerTheme].rgb;

      const truncateCell = (
        text: string,
        maxPx: number,
        font: typeof regular,
        size: number,
      ) => {
        const clean = sanitizeAscii(text);
        if (font.widthOfTextAtSize(clean, size) <= maxPx) return clean;
        let out = clean;
        while (
          out.length > 1 &&
          font.widthOfTextAtSize(`${out}...`, size) > maxPx
        ) {
          out = out.slice(0, -1);
        }
        return `${out}...`;
      };

      let page = pdfDoc.addPage([pageW, pageH]);
      let y = pageH - margin;

      const drawTitleAndHeader = (isFirstPage: boolean) => {
        if (isFirstPage && reportTitle.trim()) {
          page.drawText(sanitizeAscii(reportTitle.trim()), {
            x: margin,
            y: y - 16,
            size: 16,
            font: bold,
            color: rgb(0.06, 0.09, 0.16),
          });
          y -= 30;
        }
        // Header bar
        page.drawRectangle({
          x: margin,
          y: y - headerH,
          width: tableW,
          height: headerH,
          color: rgb(hr, hg, hb),
        });
        let cx = margin;
        for (let c = 0; c < colCount; c++) {
          const text = truncateCell(
            headerRow[c] ?? '',
            colWidths[c] - 12,
            bold,
            9.5,
          );
          page.drawText(text, {
            x: cx + 6,
            y: y - headerH + 8,
            size: 9.5,
            font: bold,
            color: rgb(1, 1, 1),
          });
          cx += colWidths[c];
        }
        y -= headerH;
      };

      drawTitleAndHeader(true);

      dataRows.forEach((row, rIdx) => {
        if (y - rowH < margin + 18) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - margin;
          drawTitleAndHeader(false);
        }

        if (zebraRows && rIdx % 2 === 1) {
          page.drawRectangle({
            x: margin,
            y: y - rowH,
            width: tableW,
            height: rowH,
            color: rgb(0.96, 0.97, 0.99),
          });
        }

        page.drawLine({
          start: {x: margin, y: y - rowH},
          end: {x: margin + tableW, y: y - rowH},
          thickness: 0.5,
          color: rgb(0.88, 0.91, 0.94),
        });

        let cx = margin;
        for (let c = 0; c < colCount; c++) {
          const text = truncateCell(
            row[c] ?? '',
            colWidths[c] - 12,
            regular,
            9,
          );
          page.drawText(text, {
            x: cx + 6,
            y: y - rowH + 7,
            size: 9,
            font: regular,
            color: rgb(0.12, 0.16, 0.23),
          });
          cx += colWidths[c];
        }
        y -= rowH;
      });

      const pages = pdfDoc.getPages();
      pages.forEach((p, idx) => {
        const footer = `Page ${idx + 1} of ${pages.length} · ${dataRows.length} rows`;
        p.drawText(footer, {
          x: margin,
          y: margin * 0.45,
          size: 8.5,
          font: regular,
          color: rgb(0.45, 0.5, 0.56),
        });
      });

      const bytes = await pdfDoc.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(bytes);
      const safeName =
        reportTitle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'table-report';

      setResult({
        blob,
        fileName: `${safeName}.pdf`,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `${dataRows.length} rows × ${colCount} columns · ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} (${orientation})`,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not generate PDF table.',
      );
    } finally {
      setProgress({active: false, percent: 0, label: ''});
    }
  };

  return (
    <ToolWorkspace
      title="CSV / Table to PDF"
      description="Turn CSV or tab-separated spreadsheets into clean, printable vector PDF tables."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={result ? 3 : rows.length > 0 ? 2 : 1}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
        onChange={(e) => void handleLoadFile(e)}
        className="sr-only"
        aria-label="Load CSV file"
      />

      {progress.active ? (
        <div className="mx-auto max-w-xl">
          <ProgressPanel progress={progress} />
        </div>
      ) : result ? (
        <div className="mx-auto max-w-3xl">
          <ResultPanel
            result={result}
            onProcessAnother={() => setResult(null)}
            onBack={onBack}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px] lg:h-[calc(100dvh-146px)] min-h-0">
          {/* LEFT: CSV Input + Live Styled Table Preview */}
          <div className="flex flex-col min-h-0 gap-3">
            <div className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden h-[36%] min-h-[150px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#059669] px-2.5 text-xs font-semibold text-white hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load .csv</span>
                  </button>
                  {SAMPLE_CSVS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setCsvText(sample.csv);
                        setReportTitle(sample.title);
                      }}
                      className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {dataRows.length} rows · {headerRow.length} cols
                </span>
              </div>
              <textarea
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Paste CSV or spreadsheet rows here..."
                className="flex-1 w-full resize-none bg-transparent p-3 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
              />
            </div>

            {/* Live Styled Table Preview */}
            <div className="flex-1 min-h-0 overflow-auto rounded-2xl border border-[var(--border-subtle)] bg-white p-4 text-[#0F172A] shadow-xs overscroll-contain">
              {reportTitle.trim() && (
                <h2 className="mb-3 text-base font-bold text-[#0F172A]">
                  {reportTitle.trim()}
                </h2>
              )}
              {headerRow.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Paste CSV rows above or load a .csv file to preview the PDF table.
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr
                      style={{backgroundColor: HEADER_COLORS[headerTheme].hex}}
                      className="text-white"
                    >
                      {headerRow.map((cell, idx) => (
                        <th key={idx} className="px-2.5 py-2 font-semibold">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dataRows.slice(0, 50).map((r, rIdx) => (
                      <tr
                        key={rIdx}
                        className={`border-b border-slate-200 ${
                          zebraRows && rIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
                        }`}
                      >
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 text-slate-700">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* RIGHT: Table Export Controls */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-4 overscroll-contain">
              <div>
                <label
                  htmlFor="csv-report-title"
                  className="text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Report heading
                </label>
                <input
                  id="csv-report-title"
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Page orientation
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {(['landscape', 'portrait'] as const).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => setOrientation(ori)}
                      className={`h-8 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                        orientation === ori
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Paper size
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {(['a4', 'letter'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPageSize(sz)}
                      className={`h-8 rounded-lg border text-xs font-semibold uppercase cursor-pointer ${
                        pageSize === sz
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Header accent
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(Object.keys(HEADER_COLORS) as HeaderTheme[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setHeaderTheme(key)}
                      className={`flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        headerTheme === key
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{backgroundColor: HEADER_COLORS[key].hex}}
                      />
                      <span>{HEADER_COLORS[key].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <span>Alternating row shading</span>
                <input
                  type="checkbox"
                  checked={zebraRows}
                  onChange={(e) => setZebraRows(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#059669]"
                />
              </label>
            </div>

            <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5">
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#34D399] cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Convert Table to PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ToolWorkspace>
  );
}

import {FileType2, FileUp, Trash2} from 'lucide-react';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import type {PDFFont} from 'pdf-lib';
import {useMemo, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {pdfBytesToBlob} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

type FontChoice = 'sans' | 'serif' | 'mono';
type PageSizeChoice = 'a4' | 'letter';
type MarginChoice = 'narrow' | 'normal' | 'wide';

const PAGE_DIMS: Record<PageSizeChoice, {w: number; h: number}> = {
  a4: {w: 595.28, h: 841.89},
  letter: {w: 612, h: 792},
};

const MARGINS: Record<MarginChoice, number> = {
  narrow: 36,
  normal: 54,
  wide: 72,
};

const TEMPLATES: Array<{label: string; title: string; body: string}> = [
  {
    label: 'Meeting Notes',
    title: 'Project Sync Notes',
    body: `# Project Sync Notes

Date: Today
Prepared with PDF by Lobaverse (100% Offline)

## Key Decisions
- Finalized release checklist for Q4 launch
- Agreed on privacy-first local processing for all user files
- Scheduled design review for Thursday afternoon

## Action Items
1. Share finalized PDF brief with stakeholders
2. Confirm print margins for A4 handouts
3. Archive signed documents locally

> Note: Every document generated here stays strictly on your device.`,
  },
  {
    label: 'Formal Letter',
    title: 'Cover Letter',
    body: `# Cover Letter

Dear Hiring Team,

I am writing to share my application and portfolio for your review. Over the past several years, I have focused on building fast, reliable, user-friendly software products.

## Highlights
- Shipped privacy-first web utilities used daily across desktop and mobile
- Led end-to-end UX simplification to make complex tools effortless
- Collaborated closely across design, engineering, and product teams

Thank you for your time and consideration.

Sincerely,
Alex Morgan`,
  },
];

function sanitizeForWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\t/g, '  ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = sanitizeForWinAnsi(text);
  if (!safe.trim()) return [''];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break super-long single tokens cleanly
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, fontSize) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'h3' | 'bullet' | 'quote' | 'hr' | 'p' | 'blank';
  text: string;
}

function parseMarkdownLines(raw: string): ParsedBlock[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push({kind: 'blank', text: ''});
    } else if (/^---+$/.test(trimmed)) {
      blocks.push({kind: 'hr', text: ''});
    } else if (trimmed.startsWith('### ')) {
      blocks.push({kind: 'h3', text: trimmed.slice(4)});
    } else if (trimmed.startsWith('## ')) {
      blocks.push({kind: 'h2', text: trimmed.slice(3)});
    } else if (trimmed.startsWith('# ')) {
      blocks.push({kind: 'h1', text: trimmed.slice(2)});
    } else if (/^[-*]\s+/.test(trimmed)) {
      blocks.push({kind: 'bullet', text: trimmed.replace(/^[-*]\s+/, '')});
    } else if (trimmed.startsWith('> ')) {
      blocks.push({kind: 'quote', text: trimmed.slice(2)});
    } else {
      blocks.push({
        kind: 'p',
        text: trimmed.replace(/\*\*(.*?)\*\*/g, '$1').replace(/`(.*?)`/g, '$1'),
      });
    }
  }
  return blocks;
}

export function TextToPdfTool({onBack}: ToolProps) {
  const [content, setContent] = useState<string>(TEMPLATES[0].body);
  const [fileName, setFileName] = useState<string>('document');
  const [fontChoice, setFontChoice] = useState<FontChoice>('sans');
  const [pageSize, setPageSize] = useState<PageSizeChoice>('a4');
  const [marginChoice, setMarginChoice] = useState<MarginChoice>('normal');
  const [fontSize, setFontSize] = useState<10 | 11 | 12>(11);
  const [pageNumbers, setPageNumbers] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedPreview = useMemo(() => parseMarkdownLines(content), [content]);
  const wordCount = useMemo(
    () => (content.trim() ? content.trim().split(/\s+/).length : 0),
    [content],
  );

  const handleLoadTextFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const txt = await file.text();
      setContent(txt);
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'document');
      setError(null);
      setResult(null);
    } catch {
      setError('Could not read the selected text or Markdown file.');
    }
  };

  const handleCreatePdf = async () => {
    if (!content.trim()) {
      setError('Please enter some text or load a .txt / .md file first.');
      return;
    }
    setError(null);
    setProgress({active: true, percent: 25, label: 'Formatting vector text...'});

    try {
      const pdfDoc = await PDFDocument.create();
      const regularFont = await pdfDoc.embedFont(
        fontChoice === 'serif'
          ? StandardFonts.TimesRoman
          : fontChoice === 'mono'
            ? StandardFonts.Courier
            : StandardFonts.Helvetica,
      );
      const boldFont = await pdfDoc.embedFont(
        fontChoice === 'serif'
          ? StandardFonts.TimesRomanBold
          : fontChoice === 'mono'
            ? StandardFonts.CourierBold
            : StandardFonts.HelveticaBold,
      );
      const italicFont = await pdfDoc.embedFont(
        fontChoice === 'serif'
          ? StandardFonts.TimesRomanItalic
          : fontChoice === 'mono'
            ? StandardFonts.CourierOblique
            : StandardFonts.HelveticaOblique,
      );

      const {w: pageW, h: pageH} = PAGE_DIMS[pageSize];
      const margin = MARGINS[marginChoice];
      const maxW = pageW - margin * 2;
      const bottomLimit = margin + (pageNumbers ? 20 : 0);

      let page = pdfDoc.addPage([pageW, pageH]);
      let y = pageH - margin;

      const ensureSpace = (needed: number) => {
        if (y - needed < bottomLimit) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
      };

      const blocks = parseMarkdownLines(content);
      for (const block of blocks) {
        if (block.kind === 'blank') {
          y -= fontSize * 0.65;
          continue;
        }
        if (block.kind === 'hr') {
          ensureSpace(16);
          y -= 6;
          page.drawLine({
            start: {x: margin, y},
            end: {x: pageW - margin, y},
            thickness: 0.75,
            color: rgb(0.8, 0.84, 0.88),
          });
          y -= 10;
          continue;
        }

        const isHeading =
          block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3';
        const size =
          block.kind === 'h1'
            ? fontSize + 9
            : block.kind === 'h2'
              ? fontSize + 5
              : block.kind === 'h3'
                ? fontSize + 2
                : fontSize;
        const lineHeight = size * 1.42;
        const font = isHeading
          ? boldFont
          : block.kind === 'quote'
            ? italicFont
            : regularFont;
        const indent =
          block.kind === 'bullet' ? 14 : block.kind === 'quote' ? 16 : 0;

        if (isHeading && y < pageH - margin - 4) {
          y -= block.kind === 'h1' ? 10 : 7;
        }

        const wrapped = wrapTextLines(block.text, font, size, maxW - indent);
        ensureSpace(wrapped.length * lineHeight);

        if (block.kind === 'quote') {
          const quoteHeight = wrapped.length * lineHeight;
          page.drawRectangle({
            x: margin + 2,
            y: y - quoteHeight + 4,
            width: 2.5,
            height: quoteHeight - 2,
            color: rgb(0.15, 0.39, 0.92),
          });
        }

        wrapped.forEach((line, idx) => {
          ensureSpace(lineHeight);
          if (block.kind === 'bullet' && idx === 0) {
            page.drawCircle({
              x: margin + 5,
              y: y - size * 0.55,
              size: 2,
              color: rgb(0.06, 0.09, 0.16),
            });
          }
          page.drawText(line, {
            x: margin + indent,
            y: y - size,
            size,
            font,
            color:
              block.kind === 'quote'
                ? rgb(0.28, 0.33, 0.41)
                : rgb(0.06, 0.09, 0.16),
          });
          y -= lineHeight;
        });

        y -= isHeading ? 4 : 3;
      }

      if (pageNumbers) {
        const allPages = pdfDoc.getPages();
        const total = allPages.length;
        allPages.forEach((p, idx) => {
          const label = `Page ${idx + 1} of ${total}`;
          const tw = regularFont.widthOfTextAtSize(label, 9);
          p.drawText(label, {
            x: (pageW - tw) / 2,
            y: margin * 0.55,
            size: 9,
            font: regularFont,
            color: rgb(0.45, 0.5, 0.56),
          });
        });
      }

      setProgress({active: true, percent: 90, label: 'Saving PDF...'});
      const bytes = await pdfDoc.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(bytes);
      const cleanName =
        fileName
          .trim()
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'document';

      setResult({
        blob,
        fileName: `${cleanName}.pdf`,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `${pdfDoc.getPageCount()} ${pdfDoc.getPageCount() === 1 ? 'page' : 'pages'} · ${wordCount} words · Selectable vector text`,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not build PDF from text.',
      );
    } finally {
      setProgress({active: false, percent: 0, label: ''});
    }
  };

  return (
    <ToolWorkspace
      title="Text & Markdown to PDF"
      description="Write, paste, or load .txt / .md notes and export a clean, paginated vector PDF."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={result ? 3 : content.trim() ? 2 : 1}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        onChange={(e) => void handleLoadTextFile(e)}
        className="sr-only"
        aria-label="Load text or Markdown file"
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr_290px] lg:h-[calc(100dvh-146px)] min-h-0">
          {/* LEFT: Markdown / Plain Text Editor */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#059669] px-2.5 text-xs font-semibold text-white hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Load .txt / .md</span>
                </button>
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setContent(tpl.body);
                      setFileName(tpl.title.toLowerCase().replace(/\s+/g, '-'));
                    }}
                    className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setContent('')}
                title="Clear editor"
                aria-label="Clear editor"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="# Document Title&#10;&#10;Start typing or paste Markdown / plain text here..."
              className="flex-1 min-h-[260px] w-full resize-none bg-transparent p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-3.5 py-2 text-[11px] text-[var(--text-muted)]">
              <span>Supports # headings, - bullets, &gt; quotes, --- rules</span>
              <span className="font-mono tabular-nums">{wordCount} words</span>
            </div>
          </div>

          {/* CENTER: Live Paper Preview */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-4 overflow-y-auto overscroll-contain">
            <div
              className={`mx-auto w-full max-w-[540px] flex-1 rounded-xl border border-black/10 bg-white p-7 text-[#0F172A] shadow-md ${
                fontChoice === 'serif'
                  ? 'font-serif'
                  : fontChoice === 'mono'
                    ? 'font-mono'
                    : 'font-sans'
              }`}
              style={{fontSize: `${fontSize + 1}px`}}
            >
              {parsedPreview.length === 0 || !content.trim() ? (
                <p className="text-xs text-slate-400">
                  Live PDF page preview appears here as you type...
                </p>
              ) : (
                <div className="space-y-2">
                  {parsedPreview.map((b, idx) => {
                    if (b.kind === 'blank') return <div key={idx} className="h-2" />;
                    if (b.kind === 'hr')
                      return <hr key={idx} className="border-slate-200 my-2" />;
                    if (b.kind === 'h1')
                      return (
                        <h1 key={idx} className="text-xl font-bold leading-snug">
                          {b.text}
                        </h1>
                      );
                    if (b.kind === 'h2')
                      return (
                        <h2 key={idx} className="pt-1 text-base font-bold leading-snug">
                          {b.text}
                        </h2>
                      );
                    if (b.kind === 'h3')
                      return (
                        <h3 key={idx} className="text-sm font-bold leading-snug">
                          {b.text}
                        </h3>
                      );
                    if (b.kind === 'bullet')
                      return (
                        <div key={idx} className="flex gap-2 pl-2 text-xs leading-relaxed">
                          <span>•</span>
                          <span>{b.text}</span>
                        </div>
                      );
                    if (b.kind === 'quote')
                      return (
                        <blockquote
                          key={idx}
                          className="border-l-2 border-[#2563EB] pl-3 text-xs italic text-slate-600"
                        >
                          {b.text}
                        </blockquote>
                      );
                    return (
                      <p key={idx} className="text-xs leading-relaxed">
                        {b.text}
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Document Format Controls */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-4 overscroll-contain">
              <div>
                <label
                  htmlFor="txt-pdf-name"
                  className="text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Output filename
                </label>
                <input
                  id="txt-pdf-name"
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Typography
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {id: 'sans', label: 'Sans'},
                      {id: 'serif', label: 'Serif'},
                      {id: 'mono', label: 'Mono'},
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFontChoice(f.id)}
                      className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                        fontChoice === f.id
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Page size
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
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
                    Text size
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {([10, 11, 12] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setFontSize(sz)}
                        className={`h-8 rounded-lg border font-mono text-xs font-semibold cursor-pointer ${
                          fontSize === sz
                            ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Page margins
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(['narrow', 'normal', 'wide'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarginChoice(m)}
                      className={`h-8 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                        marginChoice === m
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <span>Add page numbers in footer</span>
                <input
                  type="checkbox"
                  checked={pageNumbers}
                  onChange={(e) => setPageNumbers(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#059669]"
                />
              </label>
            </div>

            <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5">
              <button
                type="button"
                onClick={() => void handleCreatePdf()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#34D399] cursor-pointer"
              >
                <FileType2 className="h-4 w-4" aria-hidden="true" />
                <span>Create PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ToolWorkspace>
  );
}

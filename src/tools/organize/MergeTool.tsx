import {ArrowDown, ArrowUp, GripVertical, Layers, Plus, Trash2} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  destroyPdfJsDocument,
  friendlyPdfError,
  loadPdfJsDocument,
} from '../../lib/pdfjs';
import type {PDFDocumentProxy} from '../../lib/pdfjs';
import {
  checkAborted,
  formatBytes,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

interface MergeItem {
  id: string;
  file: File;
  doc: PDFDocumentProxy;
  pageCount: number;
  range: string;
}

export function MergeTool({onBack}: ToolProps) {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<MergeItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const item of itemsRef.current) {
        destroyPdfJsDocument(item.doc);
      }
    };
  }, []);

  const addFiles = async (files: File[]) => {
    setError(null);
    setResult(null);
    const added: MergeItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const doc = await loadPdfJsDocument(file);
        added.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          doc,
          pageCount: doc.numPages,
          range: '',
        });
      } catch (err) {
        errors.push(`${file.name}: ${friendlyPdfError(err)}`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) destroyPdfJsDocument(target.doc);
      return prev.filter((i) => i.id !== id);
    });
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const updateRange = (id: string, range: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? {...it, range} : it)));
  };

  const resetAll = () => {
    abortRef.current?.abort();
    for (const item of items) {
      destroyPdfJsDocument(item.doc);
    }
    setItems([]);
    setResult(null);
    setError(null);
    setProgress({active: false, percent: 0, label: ''});
  };

  const handleMerge = async () => {
    if (items.length < 2) {
      setError('Add at least two PDF files to merge.');
      return;
    }

    // Validate all page ranges up front
    const plans: Array<{item: MergeItem; pages: number[]}> = [];
    for (const item of items) {
      const parsed = parsePageRange(item.range, item.pageCount, {
        preserveOrder: true,
        allowEmptyAsAll: true,
      });
      if (parsed.error) {
        setError(`Invalid range for "${item.file.name}": ${parsed.error}`);
        return;
      }
      if (parsed.pages.length === 0) {
        setError(`No pages selected for "${item.file.name}".`);
        return;
      }
      plans.push({item, pages: parsed.pages});
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({active: true, percent: 2, label: 'Preparing merged document...'});

    try {
      const mergedPdf = await PDFDocument.create();
      const totalPages = plans.reduce((acc, p) => acc + p.pages.length, 0);
      let processedPages = 0;

      for (let i = 0; i < plans.length; i++) {
        checkAborted(controller.signal);
        const {item, pages} = plans[i];
        setProgress({
          active: true,
          percent: Math.round((processedPages / Math.max(1, totalPages)) * 88) + 2,
          label: `Reading ${item.file.name} (${i + 1}/${plans.length})...`,
        });

        const srcDoc = await loadPdfLibDocument(item.file);
        const indices = pages.map((p) => p - 1);
        const copied = await mergedPdf.copyPages(srcDoc, indices);

        for (const page of copied) {
          checkAborted(controller.signal);
          mergedPdf.addPage(page);
          processedPages++;
          if (processedPages % 8 === 0) {
            setProgress({
              active: true,
              percent:
                Math.round((processedPages / Math.max(1, totalPages)) * 88) + 2,
              label: `Merging page ${processedPages} of ${totalPages}...`,
            });
            await yieldToMain();
          }
        }
        await yieldToMain();
      }

      checkAborted(controller.signal);
      setProgress({active: true, percent: 94, label: 'Finalizing PDF...'});
      await yieldToMain();

      const bytes = await mergedPdf.save();
      const blob = pdfBytesToBlob(bytes);
      const fileName = withFileSuffix(items[0].file.name, '_merged', '.pdf');

      setResult({
        blob,
        fileName,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Combined ${items.length} PDF files (${totalPages} total pages).`,
      });
      setProgress({active: false, percent: 100, label: ''});
    } catch (err) {
      setProgress({active: false, percent: 0, label: ''});
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Merge cancelled.');
      } else {
        setError(friendlyPdfError(err));
      }
    } finally {
      abortRef.current = null;
    }
  };

  const totalSize = items.reduce((s, it) => s + it.file.size, 0);
  const totalPages = items.reduce((s, it) => s + it.pageCount, 0);

  return (
    <ToolWorkspace
      title="Merge PDF"
      description="Combine multiple PDFs into one document. Drag files to reorder and optionally set a page range per file."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={result ? 3 : items.length > 0 ? 2 : 1}
    >
      {result ? (
        <ResultPanel
          result={result}
          onProcessAnother={resetAll}
          onBack={onBack}
        />
      ) : (
        <div className="space-y-6">
          {items.length === 0 ? (
            <DropZone
              multiple
              label="Select PDF files to merge"
              hint="Choose two or more PDF files. You can reorder them and pick specific page ranges next."
              onFiles={addFiles}
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* File list */}
              <div className="space-y-3 lg:col-span-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Files to merge ({items.length})
                  </h2>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="text-xs font-medium text-[#526071] hover:text-[#DC2626] dark:text-[#9CA3AF] dark:hover:text-[#F87171] cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                <ul className="space-y-2.5">
                  {items.map((item, idx) => (
                    <li
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOverIndex(idx);
                      }}
                      onDragLeave={() => setOverIndex(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveItem(dragIndex, idx);
                        }
                        setDragIndex(null);
                        setOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setOverIndex(null);
                      }}
                      className={`flex flex-col gap-3 rounded-xl border bg-[#FFFFFF] p-3.5 transition-colors sm:flex-row sm:items-center dark:bg-[#131A26] ${
                        overIndex === idx
                          ? 'border-[#254EDB] bg-[#F8FAFF] dark:border-[#6B8CFF] dark:bg-[#172033]'
                          : 'border-[#E4E7EC] dark:border-[#1F2937]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className="cursor-grab text-[#94A3B8] active:cursor-grabbing"
                          aria-hidden="true"
                        >
                          <GripVertical className="h-4 w-4" />
                        </div>
                        <div className="w-12 shrink-0">
                          <PdfThumbnail doc={item.doc} pageNumber={1} width={56} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="truncate text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]"
                            title={item.file.name}
                          >
                            {idx + 1}. {item.file.name}
                          </p>
                          <p className="mt-0.5 font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                            {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                            {formatBytes(item.file.size)}
                          </p>
                          <div className="mt-2 flex items-center gap-2">
                            <label
                              htmlFor={`range-${item.id}`}
                              className="text-xs text-[#526071] dark:text-[#9CA3AF] whitespace-nowrap"
                            >
                              Pages:
                            </label>
                            <input
                              id={`range-${item.id}`}
                              type="text"
                              value={item.range}
                              onChange={(e) => updateRange(item.id, e.target.value)}
                              placeholder={`All (1-${item.pageCount})`}
                              className="h-8 w-full max-w-[200px] rounded-md border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] placeholder:text-[#94A3B8] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label={`Move ${item.file.name} up`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] hover:bg-[#F8F9FA] disabled:opacity-30 dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:bg-[#1C2536] cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx + 1)}
                          disabled={idx === items.length - 1}
                          aria-label={`Move ${item.file.name} down`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] hover:bg-[#F8F9FA] disabled:opacity-30 dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:bg-[#1C2536] cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:border-[#F87171] dark:hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <DropZone
                  multiple
                  compact
                  label="Add more PDF files"
                  hint="Drop additional PDFs here to append to the merge queue."
                  onFiles={addFiles}
                />
              </div>

              {/* Action sidebar */}
              <aside className="lg:col-span-4">
                <div className="sticky top-20 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Merge summary
                  </h2>
                  <dl className="mt-4 space-y-2.5 border-b border-[#E4E7EC] pb-4 text-xs dark:border-[#1F2937]">
                    <div className="flex justify-between">
                      <dt className="text-[#526071] dark:text-[#9CA3AF]">Documents</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {items.length}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526071] dark:text-[#9CA3AF]">Source pages</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {totalPages}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526071] dark:text-[#9CA3AF]">Combined size</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {formatBytes(totalSize)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-xs leading-relaxed text-[#526071] dark:text-[#9CA3AF]">
                    Leave a file&apos;s page range blank to include all pages, or enter ranges like{' '}
                    <code className="font-mono text-[#111827] dark:text-[#F3F4F6]">1-3, 7, 10-</code>.
                  </p>

                  <div className="mt-5 space-y-3">
                    <button
                      type="button"
                      disabled={items.length < 2 || progress.active}
                      onClick={handleMerge}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Layers className="h-4 w-4" aria-hidden="true" />
                      <span>Merge {items.length} PDFs</span>
                    </button>
                    {items.length < 2 && (
                      <p className="flex items-center justify-center gap-1 text-xs text-[#526071] dark:text-[#9CA3AF]">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add at least one more PDF</span>
                      </p>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          )}

          <ProgressPanel
            progress={progress}
            onCancel={() => abortRef.current?.abort()}
          />
        </div>
      )}
    </ToolWorkspace>
  );
}

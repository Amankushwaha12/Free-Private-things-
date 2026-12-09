import {ArrowDown, ArrowUp, FileImage, GripVertical, Trash2} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {convertImageFileForPdf} from '../../lib/canvasHelpers';
import {
  checkAborted,
  formatBytes,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

interface ImageItem {
  id: string;
  file: File;
  previewUrl: string;
}

type PageSizeOption = 'a4' | 'letter' | 'fit';
type OrientationOption = 'auto' | 'portrait' | 'landscape';
type MarginOption = 'none' | 'small' | 'medium';

const PAGE_SIZES = {
  a4: {w: 595.28, h: 841.89},
  letter: {w: 612, h: 792},
};

export function JpgToPdfTool({onBack}: ToolProps) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeOption>('a4');
  const [orientation, setOrientation] = useState<OrientationOption>('auto');
  const [margin, setMargin] = useState<MarginOption>('small');
  const [compress, setCompress] = useState(false);
  const [quality, setQuality] = useState(82);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<ImageItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const it of itemsRef.current) {
        URL.revokeObjectURL(it.previewUrl);
      }
    };
  }, []);

  const addImages = (files: File[]) => {
    setError(null);
    setResult(null);
    const valid: ImageItem[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      if (
        file.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name)
      ) {
        valid.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          previewUrl: URL.createObjectURL(file),
        });
      } else {
        rejected.push(file.name);
      }
    }

    if (valid.length > 0) setItems((prev) => [...prev, ...valid]);
    if (rejected.length > 0) {
      setError(`Unsupported image format skipped: ${rejected.join(', ')}`);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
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

  const resetAll = () => {
    abortRef.current?.abort();
    for (const it of items) URL.revokeObjectURL(it.previewUrl);
    setItems([]);
    setResult(null);
    setError(null);
    setProgress({active: false, percent: 0, label: ''});
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({active: true, percent: 2, label: 'Creating PDF...'});

    try {
      const pdfDoc = await PDFDocument.create();
      const marginPt = margin === 'none' ? 0 : margin === 'small' ? 24 : 48;

      for (let i = 0; i < items.length; i++) {
        checkAborted(controller.signal);
        const item = items[i];
        setProgress({
          active: true,
          percent: Math.round(((i + 1) / items.length) * 86) + 4,
          label: `Embedding image ${i + 1} of ${items.length}...`,
        });

        let embedded;
        const isNativeJpg =
          !compress &&
          (item.file.type === 'image/jpeg' || /\.jpe?g$/i.test(item.file.name));
        const isNativePng =
          !compress &&
          (item.file.type === 'image/png' || /\.png$/i.test(item.file.name));

        if (isNativeJpg) {
          const raw = new Uint8Array(await item.file.arrayBuffer());
          embedded = await pdfDoc.embedJpg(raw);
        } else if (isNativePng) {
          const raw = new Uint8Array(await item.file.arrayBuffer());
          embedded = await pdfDoc.embedPng(raw);
        } else {
          const converted = await convertImageFileForPdf(item.file, {
            format: compress ? 'jpeg' : 'png',
            quality: quality / 100,
            maxDimension: compress ? 2400 : undefined,
          });
          embedded =
            converted.format === 'jpeg'
              ? await pdfDoc.embedJpg(converted.bytes)
              : await pdfDoc.embedPng(converted.bytes);
        }

        const imgW = embedded.width;
        const imgH = embedded.height;

        let pw: number;
        let ph: number;
        if (pageSize === 'fit') {
          pw = imgW + marginPt * 2;
          ph = imgH + marginPt * 2;
        } else {
          const base = PAGE_SIZES[pageSize];
          const wantsLandscape =
            orientation === 'landscape' ||
            (orientation === 'auto' && imgW > imgH);
          pw = wantsLandscape ? base.h : base.w;
          ph = wantsLandscape ? base.w : base.h;
        }

        const page = pdfDoc.addPage([pw, ph]);
        const availW = Math.max(10, pw - marginPt * 2);
        const availH = Math.max(10, ph - marginPt * 2);
        const scale = Math.min(availW / imgW, availH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;

        page.drawImage(embedded, {
          x: (pw - drawW) / 2,
          y: (ph - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        await yieldToMain();
      }

      checkAborted(controller.signal);
      setProgress({active: true, percent: 94, label: 'Saving PDF...'});
      const bytes = await pdfDoc.save();
      const blob = pdfBytesToBlob(bytes);
      const fileName = withFileSuffix(items[0].file.name, '_images', '.pdf');

      setResult({
        blob,
        fileName,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Converted ${items.length} ${items.length === 1 ? 'image' : 'images'} into a ${items.length}-page PDF.`,
      });
      setProgress({active: false, percent: 100, label: ''});
    } catch (err) {
      setProgress({active: false, percent: 0, label: ''});
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Conversion cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to convert images to PDF.');
      }
    } finally {
      abortRef.current = null;
    }
  };

  return (
    <ToolWorkspace
      title="JPG to PDF"
      description="Turn JPG, PNG, WebP, BMP, or GIF images into a clean PDF with custom page sizes, orientation, margins, and optional compression."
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
              accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
              label="Select images to convert to PDF"
              hint="Supports JPG, PNG, WebP, BMP, and GIF. You can reorder images before creating the PDF."
              onFiles={addImages}
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Images ({items.length}) — drag to reorder
                  </p>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="text-xs font-medium text-[#526071] hover:text-[#DC2626] dark:text-[#9CA3AF] cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                <ul className="space-y-2.5">
                  {items.map((item, idx) => (
                    <li
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragIdx !== null && dragIdx !== idx) {
                          moveItem(dragIdx, idx);
                        }
                        setDragIdx(null);
                      }}
                      className="flex items-center gap-3 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-3 dark:border-[#1F2937] dark:bg-[#131A26]"
                    >
                      <GripVertical
                        className="h-4 w-4 shrink-0 cursor-grab text-[#94A3B8]"
                        aria-hidden="true"
                      />
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-14 w-14 shrink-0 rounded border border-[#E4E7EC] object-cover dark:border-[#253143]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {idx + 1}. {item.file.name}
                        </p>
                        <p className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                          {formatBytes(item.file.size)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label={`Move ${item.file.name} up`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] disabled:opacity-30 dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx + 1)}
                          disabled={idx === items.length - 1}
                          aria-label={`Move ${item.file.name} down`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] disabled:opacity-30 dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] text-[#526071] hover:text-[#DC2626] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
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
                  accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
                  label="Add more images"
                  hint="Append additional images to this PDF."
                  onFiles={addImages}
                />
              </div>

              <aside className="lg:col-span-4">
                <div className="sticky top-20 space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Page size
                    </label>
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(
                        [
                          {id: 'a4', label: 'A4'},
                          {id: 'letter', label: 'Letter'},
                          {id: 'fit', label: 'Fit image'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPageSize(opt.id)}
                          className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                            pageSize === opt.id
                              ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                              : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {pageSize !== 'fit' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Orientation
                      </label>
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {(
                          [
                            {id: 'auto', label: 'Auto'},
                            {id: 'portrait', label: 'Portrait'},
                            {id: 'landscape', label: 'Landscape'},
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setOrientation(opt.id)}
                            className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                              orientation === opt.id
                                ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                                : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Margin
                    </label>
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(
                        [
                          {id: 'none', label: 'None'},
                          {id: 'small', label: 'Small'},
                          {id: 'medium', label: 'Medium'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMargin(opt.id)}
                          className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                            margin === opt.id
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                              : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#111827] dark:text-[#F3F4F6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={compress}
                        onChange={(e) => setCompress(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#254EDB]"
                      />
                      <span>Compress images (re-encode as JPEG)</span>
                    </label>
                    {compress && (
                      <div className="mt-3">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#526071] dark:text-[#9CA3AF]">
                            JPEG quality
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                            {quality}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={40}
                          max={95}
                          value={quality}
                          onChange={(e) => setQuality(Number(e.target.value))}
                          className="mt-1.5 w-full accent-[#254EDB]"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={items.length === 0 || progress.active}
                    onClick={handleConvert}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer"
                  >
                    <FileImage className="h-4 w-4" aria-hidden="true" />
                    <span>Create PDF</span>
                  </button>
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

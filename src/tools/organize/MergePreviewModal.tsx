import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import type {PDFDocumentProxy} from '../../lib/pdfjs';
import {formatBytes} from '../../lib/pdfUtils';

interface MergePreviewModalProps {
  fileName: string;
  fileSize: number;
  pageCount: number;
  doc: PDFDocumentProxy;
  rotation: number;
  onRotate: () => void;
  onClose: () => void;
}

export function MergePreviewModal({
  fileName,
  fileSize,
  pageCount,
  doc,
  rotation,
  onRotate,
  onClose,
}: MergePreviewModalProps) {
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [rendering, setRendering] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        setPageNum((p) => Math.max(1, p - 1));
      } else if (e.key === 'ArrowRight') {
        setPageNum((p) => Math.min(pageCount, p + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, pageCount]);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderPdfPageToCanvas(doc, pageNum, canvas, scale, rotation)
      .then(() => {
        if (!cancelled) setRendering(false);
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, pageNum, scale, rotation]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="merge-preview-title"
              className="truncate text-sm font-bold text-[var(--text-primary)]"
              title={fileName}
            >
              {fileName}
            </h2>
            <p className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {pageCount} {pageCount === 1 ? 'page' : 'pages'} ·{' '}
              {formatBytes(fileSize)}
              {rotation !== 0 ? ` · Rotated ${rotation}°` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRotate}
              aria-label="Rotate file 90 degrees clockwise"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rotate 90°</span>
            </button>
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.6, +(s - 0.2).toFixed(1)))}
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="w-11 text-center font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(2.2, +(s + 0.2).toFixed(1)))}
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Canvas viewport */}
        <div className="relative flex flex-1 items-center justify-center overflow-auto bg-[var(--bg-stage)] p-6">
          {rendering && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-72 w-52 animate-pulse rounded-lg bg-[var(--bg-surface)]/80 shadow-sm" />
            </div>
          )}
          <canvas
            ref={canvasRef}
            className={`max-w-none rounded bg-white shadow-md transition-opacity duration-150 ${
              rendering ? 'opacity-40' : 'opacity-100'
            }`}
          />
        </div>

        {/* Page navigation footer */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3">
          <p className="hidden text-xs text-[var(--text-muted)] sm:block">
            Tip: Use Left / Right arrow keys to flip pages
          </p>
          <div className="mx-auto flex items-center gap-2 sm:mx-0">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <span className="px-2 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
              Page {pageNum} of {pageCount}
            </span>
            <button
              type="button"
              disabled={pageNum >= pageCount}
              onClick={() => setPageNum((p) => Math.min(pageCount, p + 1))}
              aria-label="Next page"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

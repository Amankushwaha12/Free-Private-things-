import {useEffect, useRef, useState} from 'react';
import type {PDFDocumentProxy} from '../lib/pdfjs';

interface PdfThumbnailProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width?: number;
  rotation?: number;
  className?: string;
}

/**
 * Lazily renders a PDF page thumbnail via IntersectionObserver and releases
 * the canvas backing store on unmount to keep memory low on large documents.
 */
export function PdfThumbnail({
  doc,
  pageNumber,
  width = 160,
  rotation = 0,
  className = '',
}: PdfThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      {rootMargin: '220px'},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: {cancel: () => void; promise: Promise<void>} | null = null;

    async function render() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) {
          page.cleanup();
          return;
        }
        const totalRotation = ((page.rotate ?? 0) + rotation) % 360;
        const baseViewport = page.getViewport({scale: 1, rotation: totalRotation});
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = (width / Math.max(1, baseViewport.width)) * dpr;
        const viewport = page.getViewport({scale, rotation: totalRotation});

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        const ctx = canvas.getContext('2d', {alpha: false});
        if (!ctx) {
          page.cleanup();
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({canvasContext: ctx, viewport});
        await renderTask.promise;
        page.cleanup();
        if (!cancelled) {
          setRendered(true);
        }
      } catch {
        // Ignore cancelled renders on rapid unmount/reorder
      }
    }

    render();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore
      }
    };
  }, [doc, pageNumber, width, rotation, visible]);

  useEffect(() => {
    return () => {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center justify-center overflow-hidden rounded bg-[var(--bg-stage)] ${className}`}
      style={{minHeight: Math.round(width * 1.25)}}
    >
      <canvas
        ref={canvasRef}
        className={`block max-h-full max-w-full object-contain shadow-xs transition-opacity duration-150 ${
          rendered ? 'opacity-100' : 'opacity-0'
        }`}
        style={{width: '100%', height: 'auto'}}
      />
      {!rendered && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bg-hover)]/70 p-4 animate-pulse"
        >
          <div className="h-2 w-2/3 rounded bg-[var(--border-strong)]/60" />
          <div className="h-2 w-1/2 rounded bg-[var(--border-strong)]/40" />
          <div className="h-2 w-3/5 rounded bg-[var(--border-strong)]/40" />
        </div>
      )}
    </div>
  );
}

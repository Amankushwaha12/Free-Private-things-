import JSZip from 'jszip';
import {PDFDocument, rgb} from 'pdf-lib';
import {friendlyPdfError} from './pdfjs';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function withFileSuffix(
  originalName: string,
  suffix: string,
  newExt?: string,
): string {
  const lastDot = originalName.lastIndexOf('.');
  const base = lastDot > 0 ? originalName.slice(0, lastDot) : originalName;
  const ext = newExt ?? (lastDot > 0 ? originalName.slice(lastDot) : '.pdf');
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  return `${base}${suffix}${cleanExt}`;
}

/**
 * Triggers a browser download using a Blob URL and revokes it cleanly afterward.
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke asynchronously after download handoff so Safari/Firefox never cancel early
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

/**
 * Creates a ZIP Blob from named binary or text entries without any network usage.
 */
export async function buildZipBlob(
  entries: Array<{name: string; data: Uint8Array | Blob | string}>,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(entry.name, entry.data);
  }
  return zip.generateAsync(
    {type: 'blob', compression: 'DEFLATE', compressionOptions: {level: 5}},
    (meta) => {
      if (onProgress) onProgress(Math.round(meta.percent));
    },
  );
}

/**
 * Parses a human-friendly page range string such as "1-3, 7, 10-" or "-4, 8-6"
 * into sorted, unique 1-based page numbers bounded by [1, maxPage].
 * If preserveOrder is true, duplicates/order from the string are kept (useful for Extract/Merge).
 */
export function parsePageRange(
  input: string,
  maxPage: number,
  options: {preserveOrder?: boolean; allowEmptyAsAll?: boolean} = {},
): {pages: number[]; error: string | null} {
  const trimmed = input.trim();
  if (!trimmed) {
    if (options.allowEmptyAsAll) {
      return {
        pages: Array.from({length: maxPage}, (_, i) => i + 1),
        error: null,
      };
    }
    return {pages: [], error: null};
  }

  const result: number[] = [];
  const seen = new Set<number>();
  const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const segs = part.split('-').map((s) => s.trim());
      if (segs.length !== 2) {
        return {pages: [], error: `Invalid range segment "${part}".`};
      }
      const start = segs[0] === '' ? 1 : Number(segs[0]);
      const end = segs[1] === '' ? maxPage : Number(segs[1]);
      if (!Number.isInteger(start) || !Number.isInteger(end)) {
        return {pages: [], error: `Invalid numbers in range "${part}".`};
      }
      if (start < 1 || end < 1 || start > maxPage || end > maxPage) {
        return {
          pages: [],
          error: `Page numbers in "${part}" must be between 1 and ${maxPage}.`,
        };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (options.preserveOrder || !seen.has(p)) {
          result.push(p);
          seen.add(p);
        }
      }
    } else {
      const page = Number(part);
      if (!Number.isInteger(page) || page < 1 || page > maxPage) {
        return {
          pages: [],
          error: `Page "${part}" is out of bounds (1–${maxPage}).`,
        };
      }
      if (options.preserveOrder || !seen.has(page)) {
        result.push(page);
        seen.add(page);
      }
    }
  }

  if (!options.preserveOrder) {
    result.sort((a, b) => a - b);
  }
  return {pages: result, error: null};
}

/**
 * Converts a sorted array of 1-based page numbers back into compact range notation, e.g. "1-3, 7, 10".
 */
export function formatPagesToRange(pages: number[]): string {
  if (pages.length === 0) return '';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(', ');
}

/**
 * Yields control back to the browser event loop so progress UI & Cancel stay responsive
 * when processing large (~200 MB) PDFs.
 */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Operation cancelled by user.', 'AbortError');
  }
}

export async function loadPdfLibDocument(
  file: File | Uint8Array,
): Promise<PDFDocument> {
  const bytes =
    file instanceof File ? new Uint8Array(await file.arrayBuffer()) : file;
  try {
    return await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }
}

export function hexToPdfRgb(hex: string) {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  );
}

export function pdfBytesToBlob(bytes: Uint8Array): Blob {
  // Create a clean ArrayBuffer slice to satisfy strict TypeScript BlobPart typing
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], {type: 'application/pdf'});
}

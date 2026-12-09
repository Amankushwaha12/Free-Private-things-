import * as pdfjsLib from 'pdfjs-dist';
import type {PDFDocumentProxy} from 'pdfjs-dist';
// Bundle pdf.js worker source directly as a raw string so we can instantiate
// a Blob URL worker that works offline and from file:// with zero network calls.
import pdfWorkerRaw from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import type {PdfDocumentMeta, PdfPageInfo} from '../types/tool';

let workerInitialized = false;
let workerBlobUrl: string | null = null;

export function initPdfJsWorker(): void {
  if (workerInitialized) return;
  try {
    const blob = new Blob([pdfWorkerRaw], {type: 'text/javascript'});
    workerBlobUrl = URL.createObjectURL(blob);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerBlobUrl;
    workerInitialized = true;
  } catch {
    // Fallback: pdf.js will run in main-thread fake-worker mode if Blob Worker fails
    workerInitialized = true;
  }
}

initPdfJsWorker();

export {pdfjsLib};
export type {PDFDocumentProxy};

/**
 * Translates low-level pdf.js and pdf-lib errors into clear, human-readable messages.
 */
export function friendlyPdfError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const name = err instanceof Error ? err.name : '';
  const combined = `${name} ${msg}`.toLowerCase();

  if (
    combined.includes('password') ||
    combined.includes('encrypted') ||
    combined.includes('need a password')
  ) {
    return 'This PDF is password-protected or encrypted. Password unlocking is not supported in this version.';
  }
  if (
    combined.includes('invalid pdf') ||
    combined.includes('no pdf header') ||
    combined.includes('failed to parse') ||
    combined.includes('corrupt') ||
    combined.includes('unexpected end') ||
    combined.includes('formaterror')
  ) {
    return 'This file appears to be corrupted or is not a valid PDF document.';
  }
  if (combined.includes('abort') || combined.includes('cancel')) {
    return 'Operation cancelled.';
  }
  if (msg.trim().length > 0) {
    return `Unable to process PDF: ${msg}`;
  }
  return 'Unable to read this file. Please ensure it is a valid, unencrypted PDF.';
}

/**
 * Loads a File or Uint8Array into a pdf.js PDFDocumentProxy with strict offline options
 * (no worker fetch, no remote CMap or standard font URLs, no eval).
 */
export async function loadPdfJsDocument(
  source: File | Uint8Array | ArrayBuffer,
): Promise<PDFDocumentProxy> {
  initPdfJsWorker();
  let bytes: Uint8Array;
  if (source instanceof File) {
    bytes = new Uint8Array(await source.arrayBuffer());
  } else if (source instanceof ArrayBuffer) {
    bytes = new Uint8Array(source.slice(0));
  } else {
    // Copy slice because pdf.js transfers the buffer to its Web Worker
    bytes = source.slice(0);
  }

  if (bytes.byteLength === 0) {
    throw new Error('The selected file is empty (0 bytes).');
  }

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes,
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });
    const doc = await loadingTask.promise;
    return doc;
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }
}

export async function destroyPdfJsDocument(
  doc: PDFDocumentProxy | null | undefined,
): Promise<void> {
  if (!doc) return;
  try {
    await doc.destroy();
  } catch {
    // Already destroyed
  }
}

function detectStandardSize(wMm: number, hMm: number): string {
  const min = Math.min(wMm, hMm);
  const max = Math.max(wMm, hMm);
  const near = (a: number, b: number) => Math.abs(a - b) <= 3;

  if (near(min, 210) && near(max, 297)) return 'A4';
  if (near(min, 215.9) && near(max, 279.4)) return 'US Letter';
  if (near(min, 215.9) && near(max, 355.6)) return 'US Legal';
  if (near(min, 297) && near(max, 420)) return 'A3';
  if (near(min, 148) && near(max, 210)) return 'A5';
  if (near(min, 176) && near(max, 250)) return 'B5';
  if (near(min, 279.4) && near(max, 431.8)) return 'Tabloid';
  return 'Custom';
}

export async function inspectPdfDocument(
  file: File,
  existingDoc?: PDFDocumentProxy,
): Promise<PdfDocumentMeta> {
  const shouldDestroy = !existingDoc;
  const doc = existingDoc ?? (await loadPdfJsDocument(file));

  try {
    const pages: PdfPageInfo[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({scale: 1});
      const widthPt = Math.round(viewport.width * 10) / 10;
      const heightPt = Math.round(viewport.height * 10) / 10;
      const widthMm = Math.round((widthPt * 25.4) / 72);
      const heightMm = Math.round((heightPt * 25.4) / 72);
      const orientation =
        Math.abs(widthPt - heightPt) < 1
          ? 'Square'
          : widthPt > heightPt
            ? 'Landscape'
            : 'Portrait';
      pages.push({
        pageNumber: i,
        widthPt,
        heightPt,
        widthMm,
        heightMm,
        rotation: page.rotate ?? 0,
        orientation,
        standardSize: detectStandardSize(widthMm, heightMm),
      });
      page.cleanup();
    }

    let info: Record<string, unknown> = {};
    try {
      const meta = await doc.getMetadata();
      info = (meta?.info as Record<string, unknown>) ?? {};
    } catch {
      info = {};
    }

    const str = (v: unknown) => (typeof v === 'string' ? v : '');

    return {
      fileName: file.name,
      fileSize: file.size,
      pageCount: doc.numPages,
      pages,
      title: str(info.Title),
      author: str(info.Author),
      subject: str(info.Subject),
      keywords: str(info.Keywords),
      creator: str(info.Creator),
      producer: str(info.Producer),
      pdfVersion: str(info.PDFFormatVersion) || '1.7',
    };
  } finally {
    if (shouldDestroy) {
      await destroyPdfJsDocument(doc);
    }
  }
}

/**
 * Renders a single PDF page onto a target HTMLCanvasElement at the desired scale.
 */
export async function renderPdfPageToCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotation = 0,
): Promise<{width: number; height: number}> {
  const page = await doc.getPage(pageNumber);
  const rotation = ((page.rotate ?? 0) + extraRotation) % 360;
  const viewport = page.getViewport({scale, rotation});
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) {
    page.cleanup();
    throw new Error('Could not acquire 2D canvas context.');
  }
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
  });
  await renderTask.promise;
  page.cleanup();
  return {width: canvas.width, height: canvas.height};
}

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  degrees,
} from 'pdf-lib';
import {initPdfJsWorker, pdfjsLib, renderPdfPageToCanvas} from './pdfjs';
import type {PDFDocumentProxy} from './pdfjs';
import {checkAborted, yieldToMain} from './pdfUtils';

export type MergeValidationKind =
  | 'non-pdf'
  | 'password'
  | 'wrong-password'
  | 'corrupted'
  | 'empty'
  | 'limit'
  | 'unknown';

export interface MergeValidationIssue {
  id: string;
  fileName: string;
  file?: File;
  kind: MergeValidationKind;
  message: string;
  fix: string;
}

export interface SavedMergeItemMeta {
  name: string;
  size: number;
  pageCount: number;
  range: string;
  rotation: number;
}

export interface SavedMergeSession {
  savedAt: number;
  items: SavedMergeItemMeta[];
  outputName: string;
  addBookmarks: boolean;
  optimizeSize: boolean;
}

const SESSION_STORAGE_KEY = 'folio-merge-session-v1';

/**
 * Persists lightweight file metadata (names, order, page ranges, rotations, options)
 * in localStorage so a page refresh does not lose the arrangement.
 * NEVER stores file bytes or document contents.
 */
export function saveMergeSessionMeta(session: SavedMergeSession): void {
  try {
    if (session.items.length === 0) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or file:// restrictions
  }
}

export function loadMergeSessionMeta(): SavedMergeSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedMergeSession>;
    if (!Array.isArray(parsed.items) || parsed.items.length === 0) return null;
    const items: SavedMergeItemMeta[] = parsed.items
      .filter(
        (it): it is SavedMergeItemMeta =>
          Boolean(it) &&
          typeof it.name === 'string' &&
          typeof it.size === 'number' &&
          typeof it.pageCount === 'number',
      )
      .map((it) => ({
        name: it.name,
        size: it.size,
        pageCount: it.pageCount,
        range: typeof it.range === 'string' ? it.range : '',
        rotation:
          typeof it.rotation === 'number' ? ((it.rotation % 360) + 360) % 360 : 0,
      }));
    if (items.length === 0) return null;
    return {
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      items,
      outputName: typeof parsed.outputName === 'string' ? parsed.outputName : '',
      addBookmarks: Boolean(parsed.addBookmarks),
      optimizeSize: Boolean(parsed.optimizeSize),
    };
  } catch {
    return null;
  }
}

export function clearMergeSessionMeta(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Checks whether a File looks like a PDF (by extension or MIME type, then %PDF- header).
 */
export async function loadPdfForMerge(
  file: File,
  password?: string,
  onProgress?: (percent: number) => void,
): Promise<
  | {ok: true; doc: PDFDocumentProxy; wasEncrypted: boolean}
  | {ok: false; issue: MergeValidationIssue}
> {
  const makeId = () =>
    `err-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const lowerName = file.name.toLowerCase();
  const looksPdf =
    lowerName.endsWith('.pdf') ||
    file.type === 'application/pdf' ||
    file.type === 'application/x-pdf';

  if (file.size === 0) {
    return {
      ok: false,
      issue: {
        id: makeId(),
        fileName: file.name,
        kind: 'empty',
        message: 'This file is empty (0 bytes).',
        fix: 'Choose a valid PDF file that contains at least one page.',
      },
    };
  }

  onProgress?.(15);
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  onProgress?.(40);

  // Verify %PDF- magic header within the first 1024 bytes (per PDF spec)
  const headerSlice = bytes.subarray(0, Math.min(1024, bytes.length));
  let headerText = '';
  for (let i = 0; i < headerSlice.length; i++) {
    headerText += String.fromCharCode(headerSlice[i]);
  }
  const hasPdfHeader = headerText.includes('%PDF-');

  if (!hasPdfHeader) {
    return {
      ok: false,
      issue: {
        id: makeId(),
        fileName: file.name,
        kind: looksPdf ? 'corrupted' : 'non-pdf',
        message: looksPdf
          ? 'This PDF file appears to be corrupted or incomplete.'
          : 'Only PDF files can be merged.',
        fix: looksPdf
          ? 'Try re-exporting or re-downloading the PDF, then add it again.'
          : 'Select a .pdf file, or convert images first using JPG to PDF.',
      },
    };
  }

  initPdfJsWorker();
  try {
    const task = pdfjsLib.getDocument({
      data: bytes.slice(0),
      password,
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });
    task.onProgress = (p: {loaded: number; total: number}) => {
      if (p.total > 0) {
        onProgress?.(40 + Math.min(55, Math.round((p.loaded / p.total) * 55)));
      }
    };
    const doc = await task.promise;
    onProgress?.(100);
    return {ok: true, doc, wasEncrypted: Boolean(password)};
  } catch (err: unknown) {
    const errObj = err as {name?: string; code?: number; message?: string} | null;
    const errName = errObj?.name ?? '';
    const errCode = errObj?.code;
    const errMsg = (errObj?.message ?? String(err ?? '')).toLowerCase();

    if (
      errName === 'PasswordException' ||
      errMsg.includes('password') ||
      errMsg.includes('encrypted')
    ) {
      const isIncorrect =
        errCode === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD ||
        Boolean(password);
      return {
        ok: false,
        issue: {
          id: makeId(),
          fileName: file.name,
          file,
          kind: isIncorrect ? 'wrong-password' : 'password',
          message: isIncorrect
            ? 'Incorrect password for this protected PDF.'
            : 'This file is password-protected. Enter password to continue.',
          fix: 'Enter the document password below to unlock and add it locally.',
        },
      };
    }

    return {
      ok: false,
      issue: {
        id: makeId(),
        fileName: file.name,
        kind: 'corrupted',
        message: 'This file appears to be corrupted or cannot be parsed.',
        fix: 'Verify the file opens in a PDF viewer or re-save it as a fresh PDF.',
      },
    };
  }
}

/**
 * Adds top-level PDF Outline bookmarks (one per merged source file) so desktop
 * and browser PDF viewers display clickable navigation links for each document.
 */
export function addPdfOutlines(
  doc: PDFDocument,
  entries: Array<{title: string; pageIndex: number}>,
): void {
  if (entries.length === 0) return;
  const pages = doc.getPages();
  const context = doc.context;

  const validEntries = entries.filter(
    (e) => e.pageIndex >= 0 && e.pageIndex < pages.length,
  );
  if (validEntries.length === 0) return;

  const outlinesRef = context.nextRef();
  const itemRefs = validEntries.map(() => context.nextRef());

  validEntries.forEach((entry, idx) => {
    const pageRef = pages[entry.pageIndex].ref;
    const dest = PDFArray.withContext(context);
    dest.push(pageRef);
    dest.push(PDFName.of('Fit'));

    const itemDict = PDFDict.withContext(context);
    itemDict.set(PDFName.of('Title'), PDFHexString.fromText(entry.title));
    itemDict.set(PDFName.of('Parent'), outlinesRef);
    itemDict.set(PDFName.of('Dest'), dest);
    if (idx > 0) {
      itemDict.set(PDFName.of('Prev'), itemRefs[idx - 1]);
    }
    if (idx < itemRefs.length - 1) {
      itemDict.set(PDFName.of('Next'), itemRefs[idx + 1]);
    }
    context.assign(itemRefs[idx], itemDict);
  });

  const outlinesDict = PDFDict.withContext(context);
  outlinesDict.set(PDFName.of('Type'), PDFName.of('Outlines'));
  outlinesDict.set(PDFName.of('First'), itemRefs[0]);
  outlinesDict.set(PDFName.of('Last'), itemRefs[itemRefs.length - 1]);
  outlinesDict.set(PDFName.of('Count'), PDFNumber.of(itemRefs.length));
  context.assign(outlinesRef, outlinesDict);

  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

/**
 * Fallback helper for user-password-protected PDFs unlocked via pdf.js:
 * renders the requested pages locally at crisp print-ready scale and embeds them
 * into the merged PDFDocument when pdf-lib cannot decrypt the source stream directly.
 */
export async function appendUnlockedPagesViaRaster(
  mergedPdf: PDFDocument,
  pdfJsDoc: PDFDocumentProxy,
  pageNumbers: number[],
  extraRotation: number,
  signal: AbortSignal,
  onPageDone: () => void,
): Promise<void> {
  const canvas = document.createElement('canvas');
  for (const pageNum of pageNumbers) {
    checkAborted(signal);
    const pdfPage = await pdfJsDoc.getPage(pageNum);
    const baseViewport = pdfPage.getViewport({
      scale: 1,
      rotation: ((pdfPage.rotate ?? 0) + extraRotation) % 360,
    });
    const ptW = baseViewport.width;
    const ptH = baseViewport.height;
    pdfPage.cleanup();

    // Render at ~150 DPI (scale 2.0) for crisp legibility while keeping memory bounded
    await renderPdfPageToCanvas(pdfJsDoc, pageNum, canvas, 2, extraRotation);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (!blob) throw new Error('Failed to render unlocked PDF page.');
    const imgBytes = new Uint8Array(await blob.arrayBuffer());
    const embedded = await mergedPdf.embedJpg(imgBytes);
    const outPage = mergedPdf.addPage([ptW, ptH]);
    outPage.drawImage(embedded, {x: 0, y: 0, width: ptW, height: ptH});
    onPageDone();
    await yieldToMain();
  }
  canvas.width = 1;
  canvas.height = 1;
}

/**
 * Applies an additional clockwise rotation (0/90/180/270) on top of a pdf-lib page's existing rotation.
 */
export function applyAdditionalRotation(
  page: ReturnType<PDFDocument['addPage']>,
  extraRotation: number,
): void {
  const normalized = ((extraRotation % 360) + 360) % 360;
  if (normalized === 0) return;
  const current = page.getRotation().angle ?? 0;
  page.setRotation(degrees((current + normalized) % 360));
}

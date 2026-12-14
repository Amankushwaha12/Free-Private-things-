import {useCallback, useEffect, useRef, useState} from 'react';
import {consumePendingHandoff} from './fileHandoff';
import {
  destroyPdfJsDocument,
  friendlyPdfError,
  inspectPdfDocument,
  loadPdfJsDocument,
} from './pdfjs';
import type {PDFDocumentProxy} from './pdfjs';
import type {OutputFile, PdfDocumentMeta, ProgressState} from '../types/tool';

export function useSinglePdf() {
  const [file, setFile] = useState<File | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [meta, setMeta] = useState<PdfDocumentMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cleanupDoc = useCallback(async () => {
    const current = docRef.current;
    docRef.current = null;
    setDoc(null);
    if (current) {
      await destroyPdfJsDocument(current);
    }
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (docRef.current) {
        destroyPdfJsDocument(docRef.current);
        docRef.current = null;
      }
    };
  }, []);

  const loadFile = useCallback(
    async (selectedFile: File) => {
      abortRef.current?.abort();
      setError(null);
      setResult(null);
      setLoading(true);
      await cleanupDoc();

      try {
        const loadedDoc = await loadPdfJsDocument(selectedFile);
        const inspected = await inspectPdfDocument(selectedFile, loadedDoc);
        docRef.current = loadedDoc;
        setFile(selectedFile);
        setDoc(loadedDoc);
        setMeta(inspected);
      } catch (err) {
        setFile(null);
        setMeta(null);
        setError(friendlyPdfError(err));
      } finally {
        setLoading(false);
      }
    },
    [cleanupDoc],
  );

  // Automatically pick up a PDF handed off from Home drop or another tool's "Continue with..."
  useEffect(() => {
    const handedOff = consumePendingHandoff();
    if (handedOff && handedOff[0]) {
      void loadFile(handedOff[0]);
    }
  }, [loadFile]);

  const reset = useCallback(async () => {
    abortRef.current?.abort();
    setFile(null);
    setMeta(null);
    setError(null);
    setResult(null);
    setProgress({active: false, percent: 0, label: ''});
    await cleanupDoc();
  }, [cleanupDoc]);

  const startTask = useCallback(
    async <T,>(
      runner: (
        signal: AbortSignal,
        updateProgress: (percent: number, label: string) => void,
      ) => Promise<T>,
    ): Promise<T | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setProgress({active: true, percent: 0, label: 'Starting...'});

      try {
        const value = await runner(controller.signal, (percent, label) => {
          if (!controller.signal.aborted) {
            setProgress({active: true, percent, label});
          }
        });
        setProgress({active: false, percent: 100, label: ''});
        return value;
      } catch (err) {
        setProgress({active: false, percent: 0, label: ''});
        if (err instanceof DOMException && err.name === 'AbortError') {
          setError('Operation cancelled.');
        } else {
          setError(friendlyPdfError(err));
        }
        return null;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [],
  );

  const cancelTask = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return {
    file,
    doc,
    meta,
    loading,
    error,
    setError,
    result,
    setResult,
    progress,
    loadFile,
    reset,
    startTask,
    cancelTask,
  };
}

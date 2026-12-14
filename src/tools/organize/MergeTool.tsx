import {
  AlertCircle,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Eye,
  FileArchive,
  FilePlus2,
  FolderOpen,
  GripVertical,
  Hash,
  Infinity as InfinityIcon,
  Layers,
  LayoutGrid,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scissors,
  ShieldAlert,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent, KeyboardEvent as ReactKeyboardEvent} from 'react';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  addPdfOutlines,
  appendUnlockedPagesViaRaster,
  applyAdditionalRotation,
  clearMergeSessionMeta,
  loadMergeSessionMeta,
  loadPdfForMerge,
  saveMergeSessionMeta,
} from '../../lib/mergeHelpers';
import type {MergeValidationIssue, SavedMergeSession} from '../../lib/mergeHelpers';
import {destroyPdfJsDocument, friendlyPdfError} from '../../lib/pdfjs';
import type {PDFDocumentProxy} from '../../lib/pdfjs';
import {
  checkAborted,
  downloadBlob,
  formatBytes,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {consumePendingHandoff, setPendingHandoff} from '../../lib/fileHandoff';
import {getToolPath, navigateToToolPath} from '../../lib/router';
import type {ToolProps} from '../../types/tool';
import {MergePreviewModal} from './MergePreviewModal';

interface MergeItem {
  id: string;
  file: File;
  doc: PDFDocumentProxy;
  pageCount: number;
  range: string;
  rotation: number;
  wasEncrypted: boolean;
}

interface LoadingEntry {
  id: string;
  fileName: string;
  fileSize: number;
  percent: number;
}

interface MergeResult {
  blob: Blob;
  fileName: string;
  size: number;
  pageCount: number;
  fileCount: number;
  hasBookmarks: boolean;
  optimized: boolean;
}

interface UndoSnapshot {
  message: string;
  previousItems: MergeItem[];
  discardedDocs: PDFDocumentProxy[];
}

const RELATED_TOOLS = [
  {
    id: 'compress',
    name: 'Compress PDF',
    hint: 'Reduce merged file size',
    icon: FileArchive,
  },
  {
    id: 'split',
    name: 'Split PDF',
    hint: 'Separate into smaller files',
    icon: Scissors,
  },
  {
    id: 'page-numbers',
    name: 'Add page numbers',
    hint: 'Number every page cleanly',
    icon: Hash,
  },
  {
    id: 'organize',
    name: 'Organize PDF',
    hint: 'Reorder or duplicate pages',
    icon: LayoutGrid,
  },
  {
    id: 'redact',
    name: 'Redact PDF',
    hint: 'Black out private info',
    icon: ShieldAlert,
  },
  {
    id: 'sign',
    name: 'Sign PDF',
    hint: 'Place a visual signature',
    icon: PenTool,
  },
] as const;

/**
 * Calm layered stacked-PDF illustration with gently floating royal-blue upload badge.
 * Scales smoothly to 1.05 on drag-over. Zero external assets or network requests.
 */
function StackedPdfIllustration({dragging}: {dragging: boolean}) {
  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto mb-6 flex h-24 w-28 items-center justify-center transition-transform duration-200 ${
        dragging ? 'scale-105' : 'scale-100'
      }`}
    >
      {/* Back-left fanned page */}
      <div className="absolute h-[76px] w-[58px] -translate-x-5 translate-y-1 -rotate-12 rounded-xl border border-[#CBD5E1] bg-[var(--bg-surface)] shadow-xs dark:border-[#334155]" />

      {/* Back-right fanned page */}
      <div className="absolute h-[76px] w-[58px] translate-x-5 translate-y-1 rotate-12 rounded-xl border border-[#CBD5E1] bg-[var(--bg-surface)] shadow-xs dark:border-[#334155]" />

      {/* Front primary PDF card */}
      <div className="relative z-10 flex h-[84px] w-[66px] flex-col justify-between rounded-xl border border-[#BFDBFE] bg-[var(--bg-surface)] p-2.5 shadow-[0_8px_20px_rgba(37,99,235,0.12)] dark:border-[#2563EB]/60 dark:shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
        <div className="flex items-center justify-between">
          <span className="inline-block rounded bg-[#EFF6FF] px-1 py-0.5 font-mono text-[8px] font-bold tracking-wider text-[#2563EB] dark:bg-[#172554] dark:text-[#93C5FD]">
            PDF
          </span>
          <span className="h-1.5 w-1.5 rounded-full bg-[#BFDBFE] dark:bg-[#1E40AF]" />
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] dark:bg-[#334155]" />
          <div className="h-1.5 w-4/5 rounded-full bg-[#E2E8F0] dark:bg-[#334155]" />
          <div className="h-1.5 w-3/5 rounded-full bg-[#EFF6FF] dark:bg-[#1E3A8A]" />
        </div>
      </div>

      {/* Floating royal-blue upload badge (3s gentle vertical float loop) */}
      <div className="animate-folio-float absolute -right-1 -top-1 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-[0_6px_16px_rgba(37,99,235,0.38)] ring-4 ring-[var(--bg-surface)]">
        <Upload className="h-4 w-4" />
      </div>
    </div>
  );
}

export function MergeTool({onBack}: ToolProps) {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [loadingEntries, setLoadingEntries] = useState<LoadingEntry[]>([]);
  const [issues, setIssues] = useState<MergeValidationIssue[]>([]);
  const [passwordDrafts, setPasswordDrafts] = useState<Record<string, string>>({});
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  // Active working step (completed steps are clickable to return without losing work)
  const [viewStep, setViewStep] = useState<1 | 2 | 3>(1);

  // Merge options
  const [outputName, setOutputName] = useState('');
  const [outputNameEdited, setOutputNameEdited] = useState(false);
  const [addBookmarks, setAddBookmarks] = useState(true);
  const [optimizeSize, setOptimizeSize] = useState(false);
  const [sortAsc, setSortAsc] = useState(true);

  // Selection, preview, drag states
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [isMainDragOver, setIsMainDragOver] = useState(false);
  const [isAddTileDragOver, setIsAddTileDragOver] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  // Step 3 states
  const [processing, setProcessing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [result, setResult] = useState<MergeResult | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);

  // Metadata-only autosave restore (NEVER stores file contents)
  const [restoredSession, setRestoredSession] = useState<SavedMergeSession | null>(
    () => loadMergeSessionMeta(),
  );

  // Undo toast & live screen-reader announcements
  const [undoToast, setUndoToast] = useState<UndoSnapshot | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<MergeItem[]>([]);
  const undoTimerRef = useRef<number | null>(null);
  const pendingDiscardRef = useRef<PDFDocumentProxy[]>([]);

  const announce = useCallback((msg: string) => {
    setAnnouncement('');
    window.requestAnimationFrame(() => setAnnouncement(msg));
  }, []);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Free all pdf.js documents on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      const activeDocs = new Set(itemsRef.current.map((it) => it.doc));
      for (const d of activeDocs) destroyPdfJsDocument(d);
      for (const d of pendingDiscardRef.current) {
        if (!activeDocs.has(d)) destroyPdfJsDocument(d);
      }
    };
  }, []);

  // Auto-populate output name from first file until user edits it
  useEffect(() => {
    if (items.length > 0 && !outputNameEdited) {
      setOutputName(withFileSuffix(items[0].file.name, '_merged', '.pdf'));
    } else if (items.length === 0 && !outputNameEdited) {
      setOutputName('');
    }
  }, [items, outputNameEdited]);

  // Autosave session metadata locally (names, order, ranges, rotations, options ONLY)
  useEffect(() => {
    if (items.length === 0) return;
    saveMergeSessionMeta({
      savedAt: Date.now(),
      items: items.map((it) => ({
        name: it.file.name,
        size: it.file.size,
        pageCount: it.pageCount,
        range: it.range,
        rotation: it.rotation,
      })),
      outputName,
      addBookmarks,
      optimizeSize,
    });
  }, [items, outputName, addBookmarks, optimizeSize]);

  const flushUndoDocs = useCallback((docs: PDFDocumentProxy[]) => {
    const active = new Set(itemsRef.current.map((i) => i.doc));
    for (const d of docs) {
      if (!active.has(d)) destroyPdfJsDocument(d);
    }
  }, []);

  const pushUndo = useCallback(
    (
      message: string,
      previousItems: MergeItem[],
      discardedDocs: PDFDocumentProxy[] = [],
    ) => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (pendingDiscardRef.current.length > 0) {
        flushUndoDocs(pendingDiscardRef.current);
      }
      pendingDiscardRef.current = discardedDocs;
      setUndoToast({message, previousItems, discardedDocs});
      undoTimerRef.current = window.setTimeout(() => {
        flushUndoDocs(pendingDiscardRef.current);
        pendingDiscardRef.current = [];
        setUndoToast(null);
      }, 6500);
    },
    [flushUndoDocs],
  );

  const handleUndo = useCallback(() => {
    if (!undoToast) return;
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingDiscardRef.current = [];
    const restored = undoToast.previousItems;
    setItems(restored);
    setViewStep(restored.length > 0 ? 2 : 1);
    setUndoToast(null);
    announce(`Undone: ${undoToast.message}`);
  }, [undoToast, announce]);

  const addFiles = useCallback(
    async (incoming: File[]) => {
      if (incoming.length === 0) return;
      setMergeError(null);
      setResult(null);
      setPasteHint(null);

      const loaders: LoadingEntry[] = incoming.map((file, i) => ({
        id: `load-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        fileSize: file.size,
        percent: 5,
      }));
      setLoadingEntries((prev) => [...prev, ...loaders]);

      const added: MergeItem[] = [];
      const newIssues: MergeValidationIssue[] = [];
      const savedSnap = restoredSession;

      for (let i = 0; i < incoming.length; i++) {
        const file = incoming[i];
        const loaderId = loaders[i].id;

        const loaded = await loadPdfForMerge(file, undefined, (pct) => {
          setLoadingEntries((prev) =>
            prev.map((l) => (l.id === loaderId ? {...l, percent: pct} : l)),
          );
        });

        setLoadingEntries((prev) => prev.filter((l) => l.id !== loaderId));

        if (loaded.ok) {
          const savedMatch = savedSnap?.items.find(
            (s) => s.name === file.name && s.pageCount === loaded.doc.numPages,
          );
          added.push({
            id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file,
            doc: loaded.doc,
            pageCount: loaded.doc.numPages,
            range: savedMatch?.range ?? '',
            rotation: savedMatch?.rotation ?? 0,
            wasEncrypted: loaded.wasEncrypted,
          });
        } else {
          newIssues.push(loaded.issue);
        }
        await yieldToMain();
      }

      if (added.length > 0) {
        setItems((prev) => {
          const combined = [...prev, ...added];
          if (prev.length === 0 && savedSnap && savedSnap.items.length > 0) {
            const orderMap = new Map(
              savedSnap.items.map((s, idx) => [s.name, idx]),
            );
            combined.sort((a, b) => {
              const ia = orderMap.has(a.file.name)
                ? orderMap.get(a.file.name)!
                : Number.MAX_SAFE_INTEGER;
              const ib = orderMap.has(b.file.name)
                ? orderMap.get(b.file.name)!
                : Number.MAX_SAFE_INTEGER;
              return ia - ib;
            });
            if (savedSnap.outputName) {
              setOutputName(savedSnap.outputName);
              setOutputNameEdited(true);
            }
            setAddBookmarks(savedSnap.addBookmarks);
            setOptimizeSize(savedSnap.optimizeSize);
            setRestoredSession(null);
          }
          return combined;
        });
        setViewStep(2);
        announce(
          `Added ${added.length} PDF ${added.length === 1 ? 'file' : 'files'}.`,
        );
      }

      if (newIssues.length > 0) {
        setIssues((prev) => [...newIssues, ...prev]);
        announce(
          `${newIssues.length} file issue${newIssues.length === 1 ? '' : 's'} detected.`,
        );
      }
    },
    [restoredSession, announce],
  );

  // Explicit "Paste from clipboard" button handler
  const handleClipboardButton = async () => {
    setPasteHint(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const clipItems = await navigator.clipboard.read();
        const found: File[] = [];
        for (const clipItem of clipItems) {
          for (const type of clipItem.types) {
            if (type === 'application/pdf' || type === 'application/x-pdf') {
              const blob = await clipItem.getType(type);
              found.push(
                new File([blob], `pasted-${found.length + 1}.pdf`, {
                  type: 'application/pdf',
                }),
              );
            }
          }
        }
        if (found.length > 0) {
          await addFiles(found);
          return;
        }
      }
    } catch {
      // Browser blocked async clipboard.read(); fall back to Ctrl+V paste prompt
    }
    setPasteHint(
      'Press Ctrl+V (or Cmd+V on Mac) anywhere on this page to paste copied PDF files.',
    );
  };

  // Unlock password-protected PDF inline
  const handleUnlockIssue = async (issue: MergeValidationIssue) => {
    if (!issue.file) return;
    const pwd = passwordDrafts[issue.id] ?? '';
    if (!pwd.trim()) return;

    setUnlockingId(issue.id);
    const loaded = await loadPdfForMerge(issue.file, pwd);
    setUnlockingId(null);

    if (loaded.ok) {
      const newItem: MergeItem = {
        id: `${issue.file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: issue.file,
        doc: loaded.doc,
        pageCount: loaded.doc.numPages,
        range: '',
        rotation: 0,
        wasEncrypted: true,
      };
      setItems((prev) => [...prev, newItem]);
      setIssues((prev) => prev.filter((it) => it.id !== issue.id));
      setPasswordDrafts((prev) => {
        const next = {...prev};
        delete next[issue.id];
        return next;
      });
      setViewStep(2);
      announce(`Unlocked and added ${issue.file.name}.`);
    } else {
      setIssues((prev) =>
        prev.map((it) =>
          it.id === issue.id
            ? {
                ...it,
                kind: 'wrong-password',
                message: 'Incorrect password. Please try again.',
              }
            : it,
        ),
      );
    }
  };

  // Pick up any PDFs handed off from Home drop or another tool
  useEffect(() => {
    const handedOff = consumePendingHandoff('merge');
    if (handedOff && handedOff.length > 0) {
      void addFiles(handedOff);
    }
  }, [addFiles]);

  // Global clipboard paste support (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (processing) return;

      const files: File[] = [];
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        files.push(...Array.from(e.clipboardData.files));
      } else if (e.clipboardData?.items) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.kind === 'file') {
            const f = item.getAsFile();
            if (f) files.push(f);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles, processing]);

  const removeItem = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (!target) return;
      const previous = [...itemsRef.current];
      const next = previous.filter((i) => i.id !== id);
      setItems(next);
      if (selectedId === id) setSelectedId(null);
      if (previewId === id) setPreviewId(null);
      if (next.length === 0) {
        clearMergeSessionMeta();
        setViewStep(1);
      }
      pushUndo(`Removed "${target.file.name}"`, previous, [target.doc]);
      announce(`Removed ${target.file.name}. Press Undo to restore.`);
    },
    [selectedId, previewId, pushUndo, announce],
  );

  const moveItem = useCallback(
    (from: number, to: number) => {
      const current = itemsRef.current;
      if (to < 0 || to >= current.length || from === to) return;
      const previous = [...current];
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setItems(next);
      pushUndo(`Reordered "${moved.file.name}"`, previous);
      announce(
        `Moved ${moved.file.name} to position ${to + 1} of ${next.length}.`,
      );
    },
    [pushUndo, announce],
  );

  const handleSortByName = () => {
    if (items.length < 2) return;
    const previous = [...items];
    const nextAsc = sortAsc;
    const sorted = [...items].sort((a, b) =>
      nextAsc
        ? a.file.name.localeCompare(b.file.name, undefined, {numeric: true})
        : b.file.name.localeCompare(a.file.name, undefined, {numeric: true}),
    );
    setSortAsc(!nextAsc);
    setItems(sorted);
    pushUndo(`Sorted files ${nextAsc ? 'A–Z' : 'Z–A'}`, previous);
    announce(`Sorted ${sorted.length} files ${nextAsc ? 'A to Z' : 'Z to A'}.`);
  };

  const handleReverseOrder = () => {
    if (items.length < 2) return;
    const previous = [...items];
    const reversed = [...items].reverse();
    setItems(reversed);
    pushUndo('Reversed file order', previous);
    announce('Reversed file order.');
  };

  const handleClearAll = () => {
    if (items.length === 0) return;
    const previous = [...items];
    setItems([]);
    setSelectedId(null);
    setPreviewId(null);
    setResult(null);
    setMergeError(null);
    setViewStep(1);
    clearMergeSessionMeta();
    pushUndo(
      `Cleared ${previous.length} ${previous.length === 1 ? 'file' : 'files'}`,
      previous,
      previous.map((it) => it.doc),
    );
    announce(`Cleared all ${previous.length} files.`);
  };

  const handleStartOver = () => {
    abortRef.current?.abort();
    for (const it of items) destroyPdfJsDocument(it.doc);
    setItems([]);
    setIssues([]);
    setResult(null);
    setMergeError(null);
    setSelectedId(null);
    setPreviewId(null);
    setOutputName('');
    setOutputNameEdited(false);
    setViewStep(1);
    setUndoToast(null);
    clearMergeSessionMeta();
    setRestoredSession(null);
  };

  const updateRange = (id: string, range: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? {...it, range} : it)));
  };

  const rotateItem = (id: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextRot = (it.rotation + 90) % 360;
        announce(`Rotated ${it.file.name} to ${nextRot} degrees.`);
        return {...it, rotation: nextRot};
      }),
    );
  };

  // Validate per-file page ranges & live totals
  const rangeEvaluations = useMemo(() => {
    const map = new Map<string, {pages: number[]; error: string | null}>();
    for (const item of items) {
      map.set(
        item.id,
        parsePageRange(item.range, item.pageCount, {
          preserveOrder: true,
          allowEmptyAsAll: true,
        }),
      );
    }
    return map;
  }, [items]);

  const hasInvalidRange = useMemo(() => {
    for (const ev of rangeEvaluations.values()) {
      if (ev.error || ev.pages.length === 0) return true;
    }
    return false;
  }, [rangeEvaluations]);

  const summary = useMemo(() => {
    let selectedPages = 0;
    let estimatedBytes = 0;
    for (const item of items) {
      const ev = rangeEvaluations.get(item.id);
      const count = ev && !ev.error ? ev.pages.length : item.pageCount;
      selectedPages += count;
      const ratio = item.pageCount > 0 ? count / item.pageCount : 1;
      estimatedBytes += Math.round(item.file.size * ratio);
    }
    if (optimizeSize && estimatedBytes > 0) {
      estimatedBytes = Math.round(estimatedBytes * 0.92);
    }
    return {
      fileCount: items.length,
      totalPages: selectedPages,
      estimatedBytes,
    };
  }, [items, rangeEvaluations, optimizeSize]);

  const canMerge =
    items.length >= 2 &&
    !hasInvalidRange &&
    !processing &&
    loadingEntries.length === 0;

  const handleMerge = useCallback(async () => {
    if (itemsRef.current.length < 2) return;

    const currentItems = itemsRef.current;
    const plans: Array<{item: MergeItem; pages: number[]}> = [];
    for (const item of currentItems) {
      const parsed = parsePageRange(item.range, item.pageCount, {
        preserveOrder: true,
        allowEmptyAsAll: true,
      });
      if (parsed.error) {
        setMergeError(
          `Invalid page range for "${item.file.name}": ${parsed.error}`,
        );
        setViewStep(2);
        return;
      }
      if (parsed.pages.length === 0) {
        setMergeError(`No pages selected for "${item.file.name}".`);
        setViewStep(2);
        return;
      }
      plans.push({item, pages: parsed.pages});
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setViewStep(3);
    setResult(null);
    setMergeError(null);
    setProcessing(true);
    setProgressPercent(2);
    setProgressLabel(`Preparing ${plans.length} PDF files...`);
    announce(`Merging ${plans.length} PDF files.`);

    try {
      const mergedPdf = await PDFDocument.create();
      const totalPages = plans.reduce((acc, p) => acc + p.pages.length, 0);
      let processedPages = 0;
      const bookmarkEntries: Array<{title: string; pageIndex: number}> = [];

      for (let i = 0; i < plans.length; i++) {
        checkAborted(controller.signal);
        const {item, pages} = plans[i];
        const fileStartPageIndex = mergedPdf.getPageCount();
        bookmarkEntries.push({
          title: item.file.name.replace(/\.pdf$/i, ''),
          pageIndex: fileStartPageIndex,
        });

        setProgressPercent(
          Math.min(
            90,
            Math.round((processedPages / Math.max(1, totalPages)) * 86) + 4,
          ),
        );
        setProgressLabel(
          `Merging file ${i + 1} of ${plans.length}: ${item.file.name}`,
        );
        await yieldToMain();

        const rawBytes = new Uint8Array(await item.file.arrayBuffer());
        let usedRasterFallback = false;

        if (item.wasEncrypted) {
          try {
            const srcDoc = await PDFDocument.load(rawBytes, {
              ignoreEncryption: true,
              updateMetadata: false,
            });
            const indices = pages.map((p) => p - 1);
            const copied = await mergedPdf.copyPages(srcDoc, indices);
            for (const page of copied) {
              checkAborted(controller.signal);
              const addedPage = mergedPdf.addPage(page);
              applyAdditionalRotation(addedPage, item.rotation);
              processedPages++;
              if (processedPages % 8 === 0) {
                setProgressPercent(
                  Math.min(
                    90,
                    Math.round((processedPages / Math.max(1, totalPages)) * 86) +
                      4,
                  ),
                );
                await yieldToMain();
              }
            }
          } catch {
            usedRasterFallback = true;
          }
        } else {
          const srcDoc = await PDFDocument.load(rawBytes, {
            ignoreEncryption: false,
            updateMetadata: false,
          });
          const indices = pages.map((p) => p - 1);
          const copied = await mergedPdf.copyPages(srcDoc, indices);
          for (const page of copied) {
            checkAborted(controller.signal);
            const addedPage = mergedPdf.addPage(page);
            applyAdditionalRotation(addedPage, item.rotation);
            processedPages++;
            if (processedPages % 8 === 0) {
              setProgressPercent(
                Math.min(
                  90,
                  Math.round((processedPages / Math.max(1, totalPages)) * 86) +
                    4,
                ),
              );
              await yieldToMain();
            }
          }
        }

        if (usedRasterFallback) {
          await appendUnlockedPagesViaRaster(
            mergedPdf,
            item.doc,
            pages,
            item.rotation,
            controller.signal,
            () => {
              processedPages++;
              setProgressPercent(
                Math.min(
                  90,
                  Math.round((processedPages / Math.max(1, totalPages)) * 86) +
                    4,
                ),
              );
            },
          );
        }

        await yieldToMain();
      }

      checkAborted(controller.signal);
      if (addBookmarks) {
        setProgressPercent(92);
        setProgressLabel('Adding bookmarks for each file...');
        addPdfOutlines(mergedPdf, bookmarkEntries);
        await yieldToMain();
      }

      if (optimizeSize) {
        mergedPdf.setProducer('');
        mergedPdf.setCreator('');
      }

      setProgressPercent(95);
      setProgressLabel(
        optimizeSize
          ? 'Optimizing and saving PDF...'
          : 'Finalizing merged PDF...',
      );
      await yieldToMain();

      const bytes = await mergedPdf.save({
        useObjectStreams: optimizeSize,
        objectsPerTick: 50,
      });
      checkAborted(controller.signal);

      const blob = pdfBytesToBlob(bytes);
      const rawName = (
        outputName.trim() ||
        withFileSuffix(currentItems[0].file.name, '_merged', '.pdf')
      ).replace(/[\\/:*?"<>|]+/g, '_');
      const finalFileName = rawName.toLowerCase().endsWith('.pdf')
        ? rawName
        : `${rawName}.pdf`;

      setResult({
        blob,
        fileName: finalFileName,
        size: blob.size,
        pageCount: mergedPdf.getPageCount(),
        fileCount: currentItems.length,
        hasBookmarks: addBookmarks,
        optimized: optimizeSize,
      });
      setProcessing(false);
      setProgressPercent(100);
      setProgressLabel('');
      announce(
        `Merge complete. ${finalFileName} is ready to download (${mergedPdf.getPageCount()} pages).`,
      );
    } catch (err) {
      setProcessing(false);
      setProgressPercent(0);
      setProgressLabel('');
      if (err instanceof DOMException && err.name === 'AbortError') {
        setViewStep(2);
        announce('Merge cancelled. Your files are still ready.');
      } else {
        const msg = friendlyPdfError(err);
        setMergeError(msg);
        announce(`Merge failed: ${msg}`);
      }
    } finally {
      abortRef.current = null;
    }
  }, [addBookmarks, optimizeSize, outputName, announce]);

  // Global keyboard shortcuts: Ctrl+O add files, Delete remove selected, Enter merge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (previewId) return;
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!processing) fileInputRef.current?.click();
        return;
      }

      if (inInput) return;

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        viewStep === 2 &&
        selectedId &&
        !processing
      ) {
        e.preventDefault();
        removeItem(selectedId);
        return;
      }

      if (
        e.key === 'Enter' &&
        viewStep === 2 &&
        canMerge &&
        document.activeElement?.tagName !== 'BUTTON'
      ) {
        e.preventDefault();
        void handleMerge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    previewId,
    processing,
    viewStep,
    selectedId,
    removeItem,
    canMerge,
    handleMerge,
  ]);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (list && list.length > 0) {
      void addFiles(Array.from(list));
    }
    e.target.value = '';
  };

  // Drag handlers for Step 1 DropZone
  const onMainDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!processing) setIsMainDragOver(true);
  };
  const onMainDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsMainDragOver(false);
    }
  };
  const onMainDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsMainDragOver(false);
    if (processing) return;
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) void addFiles(dropped);
  };

  // Grid drag-to-reorder handlers
  const onCardDragOver = (e: DragEvent<HTMLLIElement>, idx: number) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== idx) {
      setOverIndex(idx);
    }
  };

  const onCardDrop = (e: DragEvent<HTMLLIElement>, idx: number) => {
    e.preventDefault();
    if (dragIndex === null && e.dataTransfer.files.length > 0) {
      void addFiles(Array.from(e.dataTransfer.files));
      setOverIndex(null);
      return;
    }
    if (dragIndex !== null && dragIndex !== idx) {
      moveItem(dragIndex, idx);
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  const onHandleKeyDown = (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && idx > 0) {
      e.preventDefault();
      moveItem(idx, idx - 1);
    } else if (
      (e.key === 'ArrowRight' || e.key === 'ArrowDown') &&
      idx < items.length - 1
    ) {
      e.preventDefault();
      moveItem(idx, idx + 1);
    }
  };

  const navigateToTool = (toolId: string) => {
    navigateToToolPath(toolId);
  };

  const previewItem = previewId
    ? items.find((i) => i.id === previewId) ?? null
    : null;

  const steps: Array<{
    num: 1 | 2 | 3;
    label: string;
    helper: string;
    completed: boolean;
    clickable: boolean;
  }> = [
    {
      num: 1,
      label: 'Add files',
      helper:
        items.length > 0
          ? `${items.length} ${items.length === 1 ? 'PDF' : 'PDFs'} selected`
          : 'Pick 2 or more PDFs',
      completed: items.length > 0 && viewStep > 1,
      clickable: !processing && viewStep > 1,
    },
    {
      num: 2,
      label: 'Arrange',
      helper:
        items.length > 0
          ? `${summary.totalPages} ${summary.totalPages === 1 ? 'page' : 'pages'} ready`
          : 'Reorder, ranges & options',
      completed: Boolean(result) && viewStep === 3,
      clickable: !processing && items.length > 0 && viewStep !== 2,
    },
    {
      num: 3,
      label: 'Download',
      helper: result ? `${formatBytes(result.size)} ready` : 'Save combined PDF',
      completed: Boolean(result) && viewStep === 3,
      clickable: !processing && Boolean(result) && viewStep !== 3,
    },
  ];

  const handleStepClick = (num: 1 | 2 | 3) => {
    if (processing) return;
    if (num === 1) {
      setViewStep(1);
    } else if (num === 2 && items.length > 0) {
      setMergeError(null);
      setViewStep(2);
    } else if (num === 3 && result) {
      setViewStep(3);
    }
  };

  const progressTrackPercent =
    viewStep === 1 ? 0 : viewStep === 2 ? 50 : 100;
  const mobileStepLabel = steps[viewStep - 1]?.label ?? 'Add files';

  return (
    <ToolWorkspace
      title="Merge PDF"
      description="Combine multiple PDFs into one document. Drag files to reorder and optionally set a page range per file."
      onBack={onBack}
      hideStepper
    >
      {/* Shared hidden file input (Ctrl+O, DropZone, and "+ Add more files") */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Choose PDF files to merge"
      />

      {/* Screen-reader live region */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>

      {/* ================================================================= */}
      {/* 1) SLIM CONNECTED PROGRESS STEPPER                                */}
      {/* ================================================================= */}
      <nav aria-label="Merge PDF steps" className="mb-8">
        {/* Desktop connected stepper */}
        <div className="mx-auto hidden max-w-2xl sm:block">
          <div className="relative">
            {/* Base connecting rail */}
            <div
              aria-hidden="true"
              className="absolute left-[16.66%] right-[16.66%] top-4 h-[2px] rounded-full bg-[var(--border-subtle)]"
            />
            {/* Royal-blue filled progress rail */}
            <div
              aria-hidden="true"
              className="absolute left-[16.66%] top-4 h-[2px] rounded-full bg-[#2563EB] transition-all duration-300 dark:bg-[#3B82F6]"
              style={{
                width: `calc(${progressTrackPercent}% * 0.6666)`,
              }}
            />

            <ol className="relative grid grid-cols-3 gap-4">
              {steps.map((s) => {
                const isCurrent = viewStep === s.num && !(s.num === 3 && result);
                const isCompleted = s.completed;
                const StepNode = s.clickable ? 'button' : 'div';
                return (
                  <li key={s.num} className="flex flex-col items-center text-center">
                    <StepNode
                      {...(s.clickable
                        ? {
                            type: 'button' as const,
                            onClick: () => handleStepClick(s.num),
                          }
                        : {})}
                      aria-current={viewStep === s.num ? 'step' : undefined}
                      className={`group flex flex-col items-center focus-visible:outline-none ${
                        s.clickable ? 'cursor-pointer' : ''
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs font-bold transition-all duration-200 ${
                          isCompleted
                            ? 'bg-[#2563EB] text-white shadow-xs group-hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:group-hover:bg-[#2563EB]'
                            : isCurrent
                              ? 'border-2 border-[#2563EB] bg-[var(--bg-surface)] text-[#2563EB] ring-4 ring-[#2563EB]/15 dark:border-[#60A5FA] dark:text-[#60A5FA] dark:ring-[#60A5FA]/20'
                              : 'border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          s.num
                        )}
                      </span>
                      <span
                        className={`mt-2.5 text-xs transition-colors ${
                          isCurrent
                            ? 'font-bold text-[var(--text-primary)]'
                            : isCompleted
                              ? 'font-semibold text-[#2563EB] group-hover:underline dark:text-[#93C5FD]'
                              : 'font-medium text-[var(--text-muted)]'
                        }`}
                      >
                        {s.label}
                      </span>
                      <span
                        className={`mt-0.5 text-[11px] ${
                          isCurrent
                            ? 'text-[var(--text-secondary)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {s.helper}
                      </span>
                    </StepNode>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* Mobile compact progress bar */}
        <div className="sm:hidden">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Step {viewStep} of 3{' '}
              <span className="font-normal text-[var(--text-secondary)]">
                · {mobileStepLabel}
              </span>
            </span>
            {viewStep > 1 && !processing && (
              <button
                type="button"
                onClick={() => handleStepClick((viewStep - 1) as 1 | 2)}
                className="font-semibold text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
              >
                Back
              </button>
            )}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300 dark:bg-[#3B82F6]"
              style={{
                width: `${viewStep === 1 ? 33 : viewStep === 2 ? 66 : 100}%`,
              }}
            />
          </div>
        </div>
      </nav>

      {/* ================================================================= */}
      {/* INLINE DISMISSIBLE ERROR BANNER (non-PDF, corrupt, encrypted)     */}
      {/* ================================================================= */}
      {issues.length > 0 && (
        <div
          role="alert"
          aria-label="File validation issues"
          className="mb-6 space-y-2.5"
        >
          {issues.map((issue) => {
            const isPassword =
              issue.kind === 'password' || issue.kind === 'wrong-password';
            return (
              <div
                key={issue.id}
                className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-xs text-[#991B1B] dark:border-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    {isPassword ? (
                      <Lock
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626] dark:text-[#FCA5A5]"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626] dark:text-[#FCA5A5]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">
                        <span className="font-mono">{issue.fileName}</span> —{' '}
                        {issue.message}
                      </p>
                      <p className="opacity-90">{issue.fix}</p>

                      {isPassword && issue.file ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleUnlockIssue(issue);
                          }}
                          className="mt-2.5 flex flex-wrap items-center gap-2"
                        >
                          <label htmlFor={`pwd-${issue.id}`} className="sr-only">
                            Password for {issue.fileName}
                          </label>
                          <input
                            id={`pwd-${issue.id}`}
                            type="password"
                            value={passwordDrafts[issue.id] ?? ''}
                            onChange={(e) =>
                              setPasswordDrafts((prev) => ({
                                ...prev,
                                [issue.id]: e.target.value,
                              }))
                            }
                            placeholder="Enter PDF password..."
                            className="h-8 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                          />
                          <button
                            type="submit"
                            disabled={
                              unlockingId === issue.id ||
                              !(passwordDrafts[issue.id] ?? '').trim()
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                          >
                            {unlockingId === issue.id
                              ? 'Unlocking...'
                              : 'Unlock & add'}
                          </button>
                        </form>
                      ) : (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {issue.kind === 'non-pdf' && (
                            <button
                              type="button"
                              onClick={() => navigateToTool('jpg-to-pdf')}
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[#991B1B] shadow-xs transition-colors hover:bg-[#FEE2E2] dark:text-[#FECACA] dark:hover:bg-[#7F1D1D] cursor-pointer"
                            >
                              <span>Convert images in JPG to PDF</span>
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#FCA5A5] px-2.5 text-[11px] font-semibold transition-colors hover:bg-[#FEE2E2] dark:border-[#991B1B] dark:hover:bg-[#7F1D1D]/50 cursor-pointer"
                          >
                            <span>Choose another PDF</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setIssues((prev) =>
                        prev.filter((it) => it.id !== issue.id),
                      )
                    }
                    aria-label={`Dismiss error for ${issue.fileName}`}
                    className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* PER-FILE LOADING PROGRESS (keeps UI fluid on large files)         */}
      {/* ================================================================= */}
      {loadingEntries.length > 0 && (
        <div
          aria-live="polite"
          className="mb-6 space-y-2.5 rounded-2xl border border-[#BFDBFE] bg-[#F5F8FF] p-4 dark:border-[#1E40AF] dark:bg-[#172554]"
        >
          <p className="text-xs font-semibold text-[#1D4ED8] dark:text-[#93C5FD]">
            Preparing {loadingEntries.length}{' '}
            {loadingEntries.length === 1 ? 'file' : 'files'} locally...
          </p>
          {loadingEntries.map((entry) => (
            <div key={entry.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {entry.fileName}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {formatBytes(entry.fileSize)} · {entry.percent}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all duration-150 dark:bg-[#3B82F6]"
                  style={{width: `${entry.percent}%`}}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* 2) STEP 1: CALM, ALIVE EMPTY DROPZONE                             */}
      {/* ================================================================= */}
      {viewStep === 1 && (
        <div className="mx-auto max-w-3xl space-y-4">
          {/* Return banner if user clicked back to Step 1 while files exist */}
          {items.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BFDBFE] bg-[#F5F8FF] px-4 py-3 dark:border-[#1E40AF] dark:bg-[#172554]">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                You have{' '}
                <strong className="font-semibold">
                  {items.length} {items.length === 1 ? 'PDF' : 'PDFs'}
                </strong>{' '}
                ready to arrange. Drop more below or jump back.
              </p>
              <button
                type="button"
                onClick={() => setViewStep(2)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
              >
                <span>Back to arrange</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Restored metadata-only session banner */}
          {items.length === 0 && restoredSession && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[var(--bg-surface)] px-4 py-3 text-xs dark:border-[var(--border-subtle)]">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[var(--text-primary)]">
                  Previous list remembered ({restoredSession.items.length}{' '}
                  {restoredSession.items.length === 1 ? 'file' : 'files'})
                </p>
                <p className="mt-0.5 truncate text-[var(--text-secondary)]">
                  Re-select{' '}
                  <span className="font-mono text-[11px] text-[var(--text-primary)]">
                    {restoredSession.items
                      .slice(0, 3)
                      .map((it) => it.name)
                      .join(', ')}
                  </span>{' '}
                  to restore your previous order and page ranges.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <span>Re-select</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearMergeSessionMeta();
                    setRestoredSession(null);
                  }}
                  aria-label="Dismiss saved list"
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Elevated soft-depth container card */}
          <div className="rounded-[20px] border border-[#E2E8F0] bg-[var(--bg-surface)] p-4 shadow-[0_8px_30px_rgba(37,99,235,0.06)] sm:p-6 lg:p-7 dark:border-[var(--border-subtle)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
            <div
              role="button"
              tabIndex={0}
              aria-label="Drop your PDFs here or choose files from your device"
              onClick={() => !processing && fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (!processing && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={onMainDragOver}
              onDragLeave={onMainDragLeave}
              onDrop={onMainDrop}
              className={`group flex min-h-[250px] flex-col items-center justify-center rounded-2xl border-2 px-6 py-6 text-center transition-all duration-200 cursor-pointer select-none ${
                isMainDragOver
                  ? 'border-solid border-[#2563EB] bg-gradient-to-b from-[#EBF2FF] to-[#F5F8FF] ring-4 ring-[#2563EB]/15 dark:border-[#60A5FA] dark:from-[#1E3A8A]/70 dark:to-[#172554] dark:ring-[#60A5FA]/20'
                  : 'border-dotted border-[#BFDBFE] bg-gradient-to-b from-[#F5F8FF] to-white hover:border-[#60A5FA] dark:border-[#1E40AF] dark:from-[#172554]/50 dark:to-[var(--bg-surface)] dark:hover:border-[#3B82F6]'
              }`}
            >
              <StackedPdfIllustration dragging={isMainDragOver} />

              <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {isMainDragOver
                  ? 'Release to add files'
                  : 'Drop your PDFs here'}
              </h2>

              <p className="mt-2 max-w-sm text-sm text-[var(--text-secondary)]">
                {isMainDragOver
                  ? 'Your files stay strictly on this device.'
                  : 'or choose files from your device. Merge as many as you like.'}
              </p>

              {/* Single clear primary CTA (48px height) + calm secondary text link */}
              <div className="mt-6 flex flex-col items-center gap-3">
                <span className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)] transition-all duration-150 group-hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:group-hover:bg-[#2563EB]">
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  <span>Choose PDF files</span>
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleClipboardButton();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[#2563EB] hover:underline dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Paste from clipboard</span>
                </button>

                {pasteHint && (
                  <p className="mt-1 text-xs text-[#2563EB] dark:text-[#93C5FD]">
                    {pasteHint}
                  </p>
                )}
              </div>
            </div>

            {/* Thin, calm row of 3 trust items below the dropzone */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-2.5 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-2">
                <Lock
                  className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]"
                  aria-hidden="true"
                />
                <span>Never uploaded</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <WifiOff
                  className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]"
                  aria-hidden="true"
                />
                <span>Works offline</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <InfinityIcon
                  className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]"
                  aria-hidden="true"
                />
                <span>No file limit</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 3) STEP 2: ARRANGE (68% / 32% TWO-COLUMN DESKTOP LAYOUT)          */}
      {/* ================================================================= */}
      {viewStep === 2 && (
        <div className="grid grid-cols-1 gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_328px] lg:items-start lg:gap-8 lg:pb-0 xl:grid-cols-[minmax(0,1fr)_356px]">
          {/* LEFT (~68%): File header + responsive 3/2/1 thumbnail card grid */}
          <div className="space-y-4">
            {/* Calm header row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  {summary.fileCount}{' '}
                  {summary.fileCount === 1 ? 'file' : 'files'} ·{' '}
                  {summary.totalPages}{' '}
                  {summary.totalPages === 1 ? 'page' : 'pages'}
                </h2>
                <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
                  Drag cards to reorder
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={items.length < 2}
                  onClick={handleSortByName}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sort {sortAsc ? 'A-Z' : 'Z-A'}</span>
                </button>
                <button
                  type="button"
                  disabled={items.length < 2}
                  onClick={handleReverseOrder}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reverse</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:bg-[#450A0A] dark:hover:text-[#FCA5A5] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear all</span>
                </button>
              </div>
            </div>

            {/* Responsive file card grid: 3 desktop, 2 tablet, 1 mobile */}
            <ul
              aria-label="PDF files in merge order"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {items.map((item, idx) => {
                const evalRes = rangeEvaluations.get(item.id);
                const rangeErr = evalRes?.error ?? null;
                const activeCount =
                  evalRes && !rangeErr ? evalRes.pages.length : item.pageCount;
                const isSelected = selectedId === item.id;
                const isDragging = dragIndex === idx;
                const isOver = overIndex === idx && dragIndex !== idx;

                return (
                  <li
                    key={item.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', item.id);
                    }}
                    onDragOver={(e) => onCardDragOver(e, idx)}
                    onDragLeave={() => {
                      if (overIndex === idx) setOverIndex(null);
                    }}
                    onDrop={(e) => onCardDrop(e, idx)}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setOverIndex(null);
                    }}
                    onClick={() => setSelectedId(item.id)}
                    className={`group flex flex-col overflow-hidden rounded-2xl border bg-[var(--bg-surface)] transition-all duration-150 ${
                      isDragging
                        ? 'scale-[0.98] border-[#2563EB] opacity-50'
                        : isOver
                          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30 shadow-[0_8px_24px_rgba(37,99,235,0.14)] dark:border-[#60A5FA]'
                          : isSelected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-[0_6px_20px_rgba(37,99,235,0.08)] dark:border-[#60A5FA]'
                            : 'border-[#E2E8F0] shadow-[0_4px_16px_rgba(15,23,42,0.04)] hover:border-[#CBD5E1] hover:shadow-[0_8px_24px_rgba(37,99,235,0.08)] dark:border-[var(--border-subtle)] dark:hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {/* Large first-page thumbnail area */}
                    <div className="relative flex items-center justify-center bg-[var(--bg-stage)] px-5 pb-4 pt-11">
                      {/* Top-left order number + drag handle */}
                      <div className="absolute left-2.5 top-2.5 z-10 flex items-center gap-1">
                        <button
                          type="button"
                          onKeyDown={(e) => onHandleKeyDown(e, idx)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Reorder ${item.file.name}, position ${idx + 1} of ${items.length}. Use arrow keys or drag.`}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-2 font-mono text-[11px] font-bold tabular-nums text-[var(--text-primary)] shadow-xs backdrop-blur-xs transition-colors hover:border-[#2563EB] cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical
                            className="h-3.5 w-3.5 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                          <span>{idx + 1}</span>
                        </button>
                        {item.rotation !== 0 && (
                          <span className="rounded-md bg-[#2563EB] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                            {item.rotation}°
                          </span>
                        )}
                      </div>

                      {/* Top-right action icons: Preview, Rotate, Remove */}
                      <div
                        className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewId(item.id)}
                          aria-label={`Preview ${item.file.name}`}
                          title="Preview"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-secondary)] shadow-xs backdrop-blur-xs transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotateItem(item.id)}
                          aria-label={`Rotate ${item.file.name} 90 degrees clockwise`}
                          title="Rotate 90°"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-secondary)] shadow-xs backdrop-blur-xs transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          title="Remove"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-secondary)] shadow-xs backdrop-blur-xs transition-colors hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:border-[#F87171] dark:hover:bg-[#450A0A] dark:hover:text-[#FCA5A5] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {/* Large first-page thumbnail (click to preview) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewId(item.id);
                        }}
                        aria-label={`Open full preview of ${item.file.name}`}
                        className="w-[140px] overflow-hidden rounded-lg bg-white shadow-[0_4px_14px_rgba(15,23,42,0.12)] transition-transform duration-150 group-hover:scale-[1.02] cursor-pointer"
                      >
                        <PdfThumbnail
                          doc={item.doc}
                          pageNumber={1}
                          width={160}
                          rotation={item.rotation}
                        />
                      </button>
                    </div>

                    {/* Card details & per-file page range */}
                    <div
                      className="flex flex-1 flex-col justify-between gap-3 p-3.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p
                            className="truncate text-xs font-bold text-[var(--text-primary)]"
                            title={item.file.name}
                          >
                            {item.file.name}
                          </p>
                          {item.wasEncrypted && (
                            <Lock
                              className="h-3 w-3 shrink-0 text-[#059669] dark:text-[#34D399]"
                              aria-label="Unlocked PDF"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {item.range.trim() && !rangeErr
                            ? `${activeCount} of ${item.pageCount} pages`
                            : `${item.pageCount} ${item.pageCount === 1 ? 'page' : 'pages'}`}{' '}
                          · {formatBytes(item.file.size)}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor={`merge-range-${item.id}`}
                            className="sr-only"
                          >
                            Page range for {item.file.name}
                          </label>
                          <input
                            id={`merge-range-${item.id}`}
                            type="text"
                            value={item.range}
                            onChange={(e) => updateRange(item.id, e.target.value)}
                            placeholder={`All pages (1-${item.pageCount})`}
                            aria-invalid={Boolean(rangeErr)}
                            aria-describedby={
                              rangeErr ? `range-err-${item.id}` : undefined
                            }
                            className={`h-8 min-w-0 flex-1 rounded-lg border px-2.5 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                              rangeErr
                                ? 'border-[#DC2626] bg-[#FEF2F2] dark:border-[#F87171] dark:bg-[#450A0A]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] focus:border-[#2563EB] dark:focus:border-[#60A5FA]'
                            }`}
                          />

                          {/* Accessible reorder step buttons */}
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItem(idx, idx - 1)}
                              aria-label={`Move ${item.file.name} earlier`}
                              title="Move earlier"
                              className="flex h-8 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === items.length - 1}
                              onClick={() => moveItem(idx, idx + 1)}
                              aria-label={`Move ${item.file.name} later`}
                              title="Move later"
                              className="flex h-8 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {rangeErr && (
                          <p
                            id={`range-err-${item.id}`}
                            className="text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5]"
                          >
                            {rangeErr}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}

              {/* Matching "+ Add more files" tile at the end of the grid */}
              <li>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Add more PDF files"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsAddTileDragOver(true);
                  }}
                  onDragLeave={() => setIsAddTileDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsAddTileDragOver(false);
                    const dropped = Array.from(e.dataTransfer.files ?? []);
                    if (dropped.length > 0) void addFiles(dropped);
                  }}
                  className={`flex h-full min-h-[260px] flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dotted p-6 text-center transition-all cursor-pointer select-none ${
                    isAddTileDragOver
                      ? 'border-solid border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] ring-4 ring-[#2563EB]/15 dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#93C5FD]'
                      : 'border-[#CBD5E1] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:border-[#2563EB] hover:bg-[#F5F8FF] hover:text-[#1D4ED8] dark:border-[var(--border-strong)] dark:hover:border-[#60A5FA] dark:hover:bg-[#172554]/50 dark:hover:text-[#93C5FD]'
                  }`}
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB] dark:border-[#1E40AF] dark:bg-[#172554] dark:text-[#93C5FD]">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold">
                    {isAddTileDragOver ? 'Release to add' : 'Add more files'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Click, drop, or press Ctrl+O
                  </span>
                </div>
              </li>
            </ul>
          </div>

          {/* RIGHT (~32%): Calm sticky summary & merge options panel */}
          <aside>
            <div className="sticky top-20 space-y-6 rounded-[20px] border border-[#E2E8F0] bg-[var(--bg-surface)] p-6 shadow-[0_8px_30px_rgba(37,99,235,0.06)] dark:border-[var(--border-subtle)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Summary
                </h2>
                <dl className="mt-4 space-y-2.5 border-b border-[var(--border-subtle)] pb-5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--text-secondary)]">Total files</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {summary.fileCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--text-secondary)]">Total pages</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {summary.totalPages}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--text-secondary)]">
                      Estimated size
                    </dt>
                    <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      ~{formatBytes(summary.estimatedBytes)}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Clean options */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="merge-output-name"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Output file name
                  </label>
                  <input
                    id="merge-output-name"
                    type="text"
                    value={outputName}
                    onChange={(e) => {
                      setOutputName(e.target.value);
                      setOutputNameEdited(true);
                    }}
                    placeholder="merged.pdf"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
                  />
                </div>

                {/* Toggle: Bookmarks */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      id="opt-bookmarks-label"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <Bookmark
                        className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]"
                        aria-hidden="true"
                      />
                      <span>Add bookmarks for each file</span>
                    </span>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Quick jump links in the PDF sidebar.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={addBookmarks}
                    aria-labelledby="opt-bookmarks-label"
                    onClick={() => setAddBookmarks((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      addBookmarks
                        ? 'bg-[#2563EB] dark:bg-[#3B82F6]'
                        : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        addBookmarks ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Toggle: Optimize */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      id="opt-optimize-label"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <Sparkles
                        className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]"
                        aria-hidden="true"
                      />
                      <span>Optimize file size</span>
                    </span>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Lossless PDF object compression.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={optimizeSize}
                    aria-labelledby="opt-optimize-label"
                    onClick={() => setOptimizeSize((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      optimizeSize
                        ? 'bg-[#2563EB] dark:bg-[#3B82F6]'
                        : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        optimizeSize ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Single primary action button (desktop) */}
              <div className="hidden space-y-2.5 lg:block">
                <button
                  type="button"
                  disabled={!canMerge}
                  onClick={() => void handleMerge()}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8] disabled:opacity-45 disabled:shadow-none dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] cursor-pointer disabled:cursor-not-allowed"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                  <span>Merge PDF</span>
                </button>

                {items.length < 2 && (
                  <p className="text-center text-xs text-[var(--text-secondary)]">
                    Add at least 2 files to merge
                  </p>
                )}
                {hasInvalidRange && items.length >= 2 && (
                  <p className="text-center text-xs font-medium text-[#DC2626] dark:text-[#FCA5A5]">
                    Fix invalid page ranges to continue
                  </p>
                )}
              </div>

              {/* Quiet privacy line */}
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Lock
                  className="h-3 w-3 text-[#059669] dark:text-[#34D399]"
                  aria-hidden="true"
                />
                <span>Merged locally in your browser</span>
              </p>
            </div>
          </aside>

          {/* MOBILE STICKY BOTTOM BAR */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-4 py-3 backdrop-blur-md lg:hidden">
            <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {summary.fileCount} {summary.fileCount === 1 ? 'file' : 'files'} ·{' '}
                  {summary.totalPages} {summary.totalPages === 1 ? 'page' : 'pages'}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {items.length < 2
                    ? 'Add at least 2 files'
                    : hasInvalidRange
                      ? 'Fix page range error'
                      : `Est. ~${formatBytes(summary.estimatedBytes)}`}
                </p>
              </div>
              <button
                type="button"
                disabled={!canMerge}
                onClick={() => void handleMerge()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-45 dark:bg-[#3B82F6] cursor-pointer disabled:cursor-not-allowed"
              >
                <Layers className="h-4 w-4" aria-hidden="true" />
                <span>Merge PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 4) STEP 3: PROCESSING, SUCCESS, OR ERROR                          */}
      {/* ================================================================= */}
      {viewStep === 3 && (
        <div className="mx-auto max-w-3xl">
          {/* PROCESSING STATE */}
          {processing && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[20px] border border-[#E2E8F0] bg-[var(--bg-surface)] p-6 shadow-[0_8px_30px_rgba(37,99,235,0.06)] sm:p-12 dark:border-[var(--border-subtle)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.3)]"
            >
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                    Merging locally
                  </p>
                  <h2 className="mt-1.5 truncate text-lg font-bold text-[var(--text-primary)]">
                    {progressLabel || 'Combining PDF files...'}
                  </h2>
                </div>
                <span className="font-mono text-3xl font-bold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                  {progressPercent}%
                </span>
              </div>

              <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all duration-150 dark:bg-[#3B82F6]"
                  style={{
                    width: `${Math.max(4, Math.min(100, progressPercent))}%`,
                  }}
                />
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Lock
                    className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]"
                    aria-hidden="true"
                  />
                  <span>Running on your device. Nothing is uploaded.</span>
                </p>

                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          {/* ERROR STATE (preserves files & order) */}
          {!processing && mergeError && (
            <div
              role="alert"
              className="rounded-[20px] border border-[#FECACA] bg-[var(--bg-surface)] p-6 shadow-[0_8px_30px_rgba(220,38,38,0.06)] sm:p-10 dark:border-[#991B1B]"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#DC2626] dark:bg-[#450A0A] dark:text-[#FCA5A5]">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    We couldn&apos;t finish merging your PDFs
                  </h2>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                    {mergeError}
                  </p>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    Your {items.length} files, order, and page ranges are still
                    intact.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleMerge()}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#3B82F6] cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Try again</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMergeError(null);
                    setViewStep(2);
                  }}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to arrange</span>
                </button>
              </div>
            </div>
          )}

          {/* SUCCESS STATE */}
          {!processing && result && (
            <div className="space-y-6">
              <div className="rounded-[20px] border border-[#E2E8F0] bg-[var(--bg-surface)] p-6 text-center shadow-[0_8px_30px_rgba(37,99,235,0.06)] sm:p-12 dark:border-[var(--border-subtle)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
                <div className="animate-check-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669] ring-8 ring-[#ECFDF5]/60 dark:bg-[#064E3B] dark:text-[#34D399] dark:ring-[#064E3B]/40">
                  <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                </div>

                <h2 className="mt-5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Your merged PDF is ready
                </h2>
                <p
                  className="mx-auto mt-1.5 max-w-md truncate font-mono text-xs text-[var(--text-secondary)]"
                  title={result.fileName}
                >
                  {result.fileName} · {formatBytes(result.size)} ·{' '}
                  {result.pageCount}{' '}
                  {result.pageCount === 1 ? 'page' : 'pages'}
                  {result.hasBookmarks ? ' · Bookmarks' : ''}
                  {result.optimized ? ' · Optimized' : ''}
                </p>

                <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => downloadBlob(result.blob, result.fileName)}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-7 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(5,150,105,0.28)] transition-colors hover:bg-[#047857] sm:w-auto dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#34D399] cursor-pointer"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download PDF</span>
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewStep(2)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB] underline-offset-4 hover:underline dark:text-[#60A5FA] cursor-pointer"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Merge more files</span>
                  </button>
                  <span aria-hidden="true" className="text-[var(--border-strong)]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={handleStartOver}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Start over</span>
                  </button>
                </div>
              </div>

              {/* Continue with... related tools */}
              <section
                aria-labelledby="continue-with-heading"
                className="rounded-[20px] border border-[#E2E8F0] bg-[var(--bg-surface)] p-5 dark:border-[var(--border-subtle)]"
              >
                <h3
                  id="continue-with-heading"
                  className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Continue with...
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {RELATED_TOOLS.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <a
                        key={tool.id}
                        href={getToolPath(tool.id)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                            return;
                          }
                          e.preventDefault();
                          if (result) {
                            const outFile = new File(
                              [result.blob],
                              result.fileName,
                              {type: 'application/pdf'},
                            );
                            setPendingHandoff([outFile], tool.id);
                          }
                          navigateToTool(tool.id);
                        }}
                        className="group flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-left transition-all hover:border-[#2563EB] hover:bg-[var(--bg-hover)] dark:hover:border-[#60A5FA] cursor-pointer"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB] transition-colors group-hover:bg-[#2563EB] group-hover:text-white dark:bg-[#172554] dark:text-[#93C5FD]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {tool.name}
                          </p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            {tool.hint}
                          </p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* UNDO TOAST                                                        */}
      {/* ================================================================= */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[#0F172A] px-4 py-2.5 text-xs text-white shadow-xl lg:bottom-6 dark:bg-[#F8FAFC] dark:text-[#0F172A]"
        >
          <span className="max-w-[240px] truncate font-medium sm:max-w-xs">
            {undoToast.message}
          </span>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
              flushUndoDocs(pendingDiscardRef.current);
              pendingDiscardRef.current = [];
              setUndoToast(null);
            }}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* OFFLINE PDF PREVIEW MODAL                                         */}
      {/* ================================================================= */}
      {previewItem && (
        <MergePreviewModal
          fileName={previewItem.file.name}
          fileSize={previewItem.file.size}
          pageCount={previewItem.pageCount}
          doc={previewItem.doc}
          rotation={previewItem.rotation}
          onRotate={() => rotateItem(previewItem.id)}
          onClose={() => setPreviewId(null)}
        />
      )}
    </ToolWorkspace>
  );
}

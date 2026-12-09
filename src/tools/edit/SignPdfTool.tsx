import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  PenTool,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {ChangeEvent, PointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  dataUrlToBytes,
  removeWhiteBackground,
  renderTypedSignature,
  trimTransparentCanvas,
} from '../../lib/canvasHelpers';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  aspect: number; // h / w
}

interface PlacedSignature {
  id: string;
  sigId: string;
  dataUrl: string;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  pageScope: 'current' | 'all' | 'range';
  pageNumber: number;
  rangeText: string;
}

// Session-only in-memory signature store (never persisted to localStorage or disk)
let sessionSignatureMemory: SavedSignature[] = [];

const TYPED_FONTS = [
  {id: 'Caveat', label: 'Caveat', className: 'font-sig-caveat'},
  {id: 'Dancing Script', label: 'Dancing Script', className: 'font-sig-dancing'},
  {id: 'Sacramento', label: 'Sacramento', className: 'font-sig-sacramento'},
];

export function SignPdfTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [pageNum, setPageNum] = useState(1);
  const [signatures, setSignatures] = useState<SavedSignature[]>(
    () => sessionSignatureMemory,
  );
  const [placements, setPlacements] = useState<PlacedSignature[]>([]);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(
    null,
  );

  // Signature creator tabs
  const [creatorTab, setCreatorTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#111827');
  const [typedName, setTypedName] = useState('');
  const [typedFont, setTypedFont] = useState(TYPED_FONTS[0].id);
  const [stripWhiteBg, setStripWhiteBg] = useState(true);

  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    kind: 'move' | 'resize';
    id: string;
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    ow: number;
    oh: number;
  } | null>(null);

  useEffect(() => {
    sessionSignatureMemory = signatures;
  }, [signatures]);

  useEffect(() => {
    if (!pdf.doc) return;
    let cancelled = false;
    (async () => {
      const canvas = pageCanvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdf.doc!.getPage(pageNum);
        const vp = page.getViewport({scale: 1});
        const scale = Math.min(1.5, 720 / Math.max(1, vp.width));
        page.cleanup();
        if (!cancelled) {
          await renderPdfPageToCanvas(pdf.doc!, pageNum, canvas, scale);
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, pageNum]);

  const clearDrawPad = () => {
    const c = drawCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    hasDrawnRef.current = false;
  };

  const getPadCoords = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = drawCanvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const onPadDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = drawCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    isDrawingRef.current = true;
    hasDrawnRef.current = true;
    const pt = getPadCoords(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    c.setPointerCapture(e.pointerId);
  };

  const onPadMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !drawCanvasRef.current) return;
    const ctx = drawCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPadCoords(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const onPadUp = () => {
    isDrawingRef.current = false;
  };

  const saveSignatureFromDataUrl = (dataUrl: string, label: string) => {
    const img = new Image();
    img.onload = () => {
      const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
      const sig: SavedSignature = {
        id: `sig-${Date.now()}`,
        label,
        dataUrl,
        aspect: Math.min(1, Math.max(0.18, aspect)),
      };
      setSignatures((prev) => [sig, ...prev]);
      placeSignatureOnPage(sig);
    };
    img.src = dataUrl;
  };

  const handleCreateDrawn = () => {
    const c = drawCanvasRef.current;
    if (!c || !hasDrawnRef.current) {
      pdf.setError('Draw your signature on the pad first.');
      return;
    }
    const trimmed = trimTransparentCanvas(c);
    const dataUrl = trimmed.toDataURL('image/png');
    trimmed.width = 0;
    trimmed.height = 0;
    clearDrawPad();
    saveSignatureFromDataUrl(dataUrl, 'Drawn signature');
  };

  const handleCreateTyped = async () => {
    if (!typedName.trim()) {
      pdf.setError('Type your name to generate a signature.');
      return;
    }
    const dataUrl = await renderTypedSignature(
      typedName.trim(),
      typedFont,
      inkColor,
    );
    saveSignatureFromDataUrl(dataUrl, typedName.trim());
  };

  const handleUploadSig = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (stripWhiteBg) {
        const dataUrl = await removeWhiteBackground(f);
        saveSignatureFromDataUrl(dataUrl, f.name);
      } else {
        const reader = new FileReader();
        const url = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(f);
        });
        saveSignatureFromDataUrl(url, f.name);
      }
    } catch {
      pdf.setError('Could not load signature image.');
    }
  };

  const placeSignatureOnPage = (sig: SavedSignature) => {
    const w = 0.28;
    const h = Math.min(0.22, w * sig.aspect * 0.72);
    const id = `placed-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setPlacements((prev) => [
      ...prev,
      {
        id,
        sigId: sig.id,
        dataUrl: sig.dataUrl,
        x: 0.36,
        y: 0.72,
        w,
        h,
        pageScope: 'current',
        pageNumber: pageNum,
        rangeText: `${pageNum}`,
      },
    ]);
    setSelectedPlacementId(id);
  };

  const getNormStage = (e: PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const beginDrag = (
    kind: 'move' | 'resize',
    p: PlacedSignature,
    e: PointerEvent,
  ) => {
    e.stopPropagation();
    setSelectedPlacementId(p.id);
    const pt = getNormStage(e);
    dragRef.current = {
      kind,
      id: p.id,
      sx: pt.x,
      sy: pt.y,
      ox: p.x,
      oy: p.y,
      ow: p.w,
      oh: p.h,
    };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const onStageMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d || !stageRef.current) return;
    const pt = getNormStage(e);
    setPlacements((prev) =>
      prev.map((item) => {
        if (item.id !== d.id) return item;
        if (d.kind === 'move') {
          return {
            ...item,
            x: Math.min(1 - item.w, Math.max(0, d.ox + (pt.x - d.sx))),
            y: Math.min(1 - item.h, Math.max(0, d.oy + (pt.y - d.sy))),
          };
        }
        return {
          ...item,
          w: Math.max(0.06, Math.min(1 - d.ox, d.ow + (pt.x - d.sx))),
          h: Math.max(0.03, Math.min(1 - d.oy, d.oh + (pt.y - d.sy))),
        };
      }),
    );
  };

  const onStageUp = () => {
    dragRef.current = null;
  };

  const selectedPlacement =
    placements.find((p) => p.id === selectedPlacementId) ?? null;

  const visibleOnCurrentPage = placements.filter((pl) => {
    if (pl.pageScope === 'all') return true;
    if (pl.pageScope === 'current') return pl.pageNumber === pageNum;
    if (!pdf.meta) return false;
    const parsed = parsePageRange(pl.rangeText, pdf.meta.pageCount);
    return !parsed.error && parsed.pages.includes(pageNum);
  });

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
    if (placements.length === 0) {
      pdf.setError('Place at least one signature on the document first.');
      return;
    }

    const file = pdf.file;
    const maxPages = pdf.meta.pageCount;
    const allPlacements = [...placements];

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading PDF...');
      const doc = await loadPdfLibDocument(file);
      const pages = doc.getPages();

      const imgCache = new Map<string, Awaited<ReturnType<typeof doc.embedPng>>>();

      for (let i = 0; i < allPlacements.length; i++) {
        checkAborted(signal);
        const pl = allPlacements[i];
        let targetPages: number[] = [];
        if (pl.pageScope === 'current') {
          targetPages = [pl.pageNumber];
        } else if (pl.pageScope === 'all') {
          targetPages = Array.from({length: maxPages}, (_, k) => k + 1);
        } else {
          const parsed = parsePageRange(pl.rangeText, maxPages);
          if (parsed.error) throw new Error(`Signature page range: ${parsed.error}`);
          targetPages = parsed.pages;
        }

        let embedded = imgCache.get(pl.dataUrl);
        if (!embedded) {
          const bytes = dataUrlToBytes(pl.dataUrl);
          embedded = await doc.embedPng(bytes);
          imgCache.set(pl.dataUrl, embedded);
        }

        for (const pNum of targetPages) {
          const page = pages[pNum - 1];
          if (!page) continue;
          const {width: pw, height: ph} = page.getSize();
          page.drawImage(embedded, {
            x: pl.x * pw,
            y: ph - (pl.y + pl.h) * ph,
            width: pl.w * pw,
            height: pl.h * ph,
          });
        }
        update(
          20 + Math.round(((i + 1) / allPlacements.length) * 70),
          `Applying signature ${i + 1} of ${allPlacements.length}...`,
        );
        await yieldToMain();
      }

      checkAborted(signal);
      update(94, 'Saving signed PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_signed', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Applied ${allPlacements.length} signature ${allPlacements.length === 1 ? 'placement' : 'placements'}.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Sign PDF"
      description="Draw, type with bundled handwriting fonts, or upload a signature, then drag and resize it onto any pages. Saved in memory for this session only."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={() => {
        setPlacements([]);
        setSelectedPlacementId(null);
        pdf.reset();
      }}
    >
      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={() => {
            setPlacements([]);
            setSelectedPlacementId(null);
            pdf.reset();
          }}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to sign'}
          disabled={pdf.loading}
          onFiles={(files) => {
            setPlacements([]);
            setPageNum(1);
            if (files[0]) pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Page placement stage */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#526071] dark:text-[#9CA3AF]">
                    Drag signature to position · Drag corner handle to resize
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pageNum <= 1}
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xs tabular-nums">
                      Page {pageNum} / {pdf.meta.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={pageNum >= pdf.meta.pageCount}
                      onClick={() =>
                        setPageNum((p) => Math.min(pdf.meta!.pageCount, p + 1))
                      }
                      aria-label="Next page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-center overflow-auto rounded-lg bg-[#E2E8F0]/60 p-3 dark:bg-[#0B0F17]">
                  <div
                    ref={stageRef}
                    onPointerMove={onStageMove}
                    onPointerUp={onStageUp}
                    onPointerDown={() => setSelectedPlacementId(null)}
                    className="relative inline-block select-none touch-none shadow-sm"
                  >
                    <canvas ref={pageCanvasRef} className="block max-w-full" />
                    {visibleOnCurrentPage.map((pl) => {
                      const isSel = pl.id === selectedPlacementId;
                      return (
                        <div
                          key={pl.id}
                          onPointerDown={(e) => beginDrag('move', pl, e)}
                          className={`absolute cursor-move ${
                            isSel
                              ? 'ring-2 ring-[#254EDB]'
                              : 'ring-1 ring-[#254EDB]/40'
                          }`}
                          style={{
                            left: `${pl.x * 100}%`,
                            top: `${pl.y * 100}%`,
                            width: `${pl.w * 100}%`,
                            height: `${pl.h * 100}%`,
                          }}
                        >
                          <img
                            src={pl.dataUrl}
                            alt="Placed signature"
                            draggable={false}
                            className="h-full w-full object-contain"
                          />
                          {isSel && (
                            <div
                              onPointerDown={(e) => beginDrag('resize', pl, e)}
                              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border border-white bg-[#254EDB]"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Signature creator & session library */}
            <aside className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Create signature
                </h2>
                <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-1 dark:border-[#253143] dark:bg-[#0B0F17]">
                  {(['draw', 'type', 'upload'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCreatorTab(t)}
                      className={`h-8 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                        creatorTab === t
                          ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                          : 'text-[#526071] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* Ink colors */}
                {creatorTab !== 'upload' && (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="text-xs text-[#526071] dark:text-[#9CA3AF]">
                      Ink:
                    </span>
                    {[
                      {hex: '#111827', name: 'Black'},
                      {hex: '#1D4ED8', name: 'Blue'},
                      {hex: '#B91C1C', name: 'Red'},
                    ].map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        aria-label={`${c.name} ink`}
                        onClick={() => setInkColor(c.hex)}
                        className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                          inkColor === c.hex
                            ? 'border-[#254EDB] scale-110'
                            : 'border-transparent'
                        }`}
                        style={{backgroundColor: c.hex}}
                      />
                    ))}
                  </div>
                )}

                {creatorTab === 'draw' && (
                  <div className="mt-3 space-y-2.5">
                    <div className="overflow-hidden rounded-lg border border-[#CBD5E1] bg-white dark:border-[#253143]">
                      <canvas
                        ref={drawCanvasRef}
                        width={600}
                        height={200}
                        onPointerDown={onPadDown}
                        onPointerMove={onPadMove}
                        onPointerUp={onPadUp}
                        className="h-32 w-full cursor-crosshair touch-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={clearDrawPad}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E7EC] px-2.5 text-xs text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        <span>Clear</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateDrawn}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#111827] px-3 text-xs font-semibold text-white dark:bg-[#F3F4F6] dark:text-[#0B0F17] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Use drawn signature</span>
                      </button>
                    </div>
                  </div>
                )}

                {creatorTab === 'type' && (
                  <div className="mt-3 space-y-3">
                    <input
                      type="text"
                      value={typedName}
                      onChange={(e) => setTypedName(e.target.value)}
                      placeholder="Type your full name"
                      aria-label="Signature text"
                      className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                    <div className="space-y-1.5">
                      {TYPED_FONTS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTypedFont(f.id)}
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left cursor-pointer ${
                            typedFont === f.id
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.06] dark:border-[#6B8CFF]'
                              : 'border-[#E4E7EC] dark:border-[#253143]'
                          }`}
                        >
                          <span
                            className={`text-2xl ${f.className}`}
                            style={{color: inkColor}}
                          >
                            {typedName || 'Alex Rivera'}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            {f.label}
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateTyped}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#111827] text-xs font-semibold text-white dark:bg-[#F3F4F6] dark:text-[#0B0F17] cursor-pointer"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      <span>Place typed signature</span>
                    </button>
                  </div>
                )}

                {creatorTab === 'upload' && (
                  <div className="mt-3 space-y-3">
                    <label className="flex items-center gap-2 text-xs text-[#526071] dark:text-[#9CA3AF] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={stripWhiteBg}
                        onChange={(e) => setStripWhiteBg(e.target.checked)}
                        className="h-4 w-4 accent-[#254EDB]"
                      />
                      <span>Remove white paper background automatically</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8F9FA] text-xs font-semibold text-[#111827] hover:border-[#254EDB] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6] cursor-pointer"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Upload signature image</span>
                    </button>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadSig}
                      className="sr-only"
                    />
                  </div>
                )}

                {/* Session-only saved signatures */}
                {signatures.length > 0 && (
                  <div className="mt-4 border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                    <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Session signatures (memory only)
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {signatures.map((sig) => (
                        <button
                          key={sig.id}
                          type="button"
                          onClick={() => placeSignatureOnPage(sig)}
                          className="flex h-14 items-center justify-center rounded-lg border border-[#E4E7EC] bg-white p-2 hover:border-[#254EDB] dark:border-[#253143] cursor-pointer"
                          title={`Click to place "${sig.label}"`}
                        >
                          <img
                            src={sig.dataUrl}
                            alt={sig.label}
                            className="max-h-full max-w-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Selected placement options & Save */}
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                {selectedPlacement ? (
                  <div className="mb-4 space-y-3 border-b border-[#E4E7EC] pb-4 dark:border-[#1F2937]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Selected placement
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlacements((prev) =>
                            prev.filter((p) => p.id !== selectedPlacement.id),
                          );
                          setSelectedPlacementId(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-[#DC2626] hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          {id: 'current', label: `Page ${selectedPlacement.pageNumber}`},
                          {id: 'all', label: 'All pages'},
                          {id: 'range', label: 'Range'},
                        ] as const
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() =>
                            setPlacements((prev) =>
                              prev.map((p) =>
                                p.id === selectedPlacement.id
                                  ? {...p, pageScope: sc.id}
                                  : p,
                              ),
                            )
                          }
                          className={`h-8 rounded-lg border text-xs font-medium cursor-pointer ${
                            selectedPlacement.pageScope === sc.id
                              ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                              : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                    {selectedPlacement.pageScope === 'range' && (
                      <input
                        type="text"
                        value={selectedPlacement.rangeText}
                        onChange={(e) =>
                          setPlacements((prev) =>
                            prev.map((p) =>
                              p.id === selectedPlacement.id
                                ? {...p, rangeText: e.target.value}
                                : p,
                            ),
                          )
                        }
                        placeholder={`e.g. 1, ${pdf.meta.pageCount}`}
                        className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                      />
                    )}
                  </div>
                ) : (
                  <p className="mb-4 text-xs text-[#526071] dark:text-[#9CA3AF]">
                    {placements.length === 0
                      ? 'Create or click a signature above to place it onto the page.'
                      : `${placements.length} signature ${placements.length === 1 ? 'placement' : 'placements'} ready.`}
                  </p>
                )}

                <button
                  type="button"
                  disabled={placements.length === 0 || pdf.progress.active}
                  onClick={handleApply}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save signed PDF</span>
                </button>
              </div>
            </aside>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}

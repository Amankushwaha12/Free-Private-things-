import {
  ChevronLeft,
  ChevronRight,
  Circle,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  Pencil,
  Save,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import {StandardFonts} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import type {ChangeEvent, PointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {convertImageFileForPdf} from '../../lib/canvasHelpers';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  hexToPdfRgb,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type EditorMode =
  | 'select'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'highlight'
  | 'draw';

type FontFamily = 'Helvetica' | 'TimesRoman' | 'Courier';

interface EditObject {
  id: string;
  page: number; // 1-based
  type: 'text' | 'image' | 'rect' | 'ellipse' | 'line' | 'highlight' | 'draw';
  // Normalized coordinates (0..1) relative to page width/height from top-left
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  fillColor?: string;
  strokeWidth: number;
  opacity: number;
  text?: string;
  fontSize?: number; // in PDF pt
  fontFamily?: FontFamily;
  imageUrl?: string;
  imageBytes?: Uint8Array;
  imageFormat?: 'png' | 'jpeg';
  // For line / freehand
  points?: Array<{x: number; y: number}>;
}

export function EditPdfTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [pageNum, setPageNum] = useState(1);
  const [mode, setMode] = useState<EditorMode>('select');
  const [objects, setObjects] = useState<EditObject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Active style defaults
  const [color, setColor] = useState('#111827');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [fontSize, setFontSize] = useState(16);
  const [fontFamily, setFontFamily] = useState<FontFamily>('Helvetica');
  const [highlightColor, setHighlightColor] = useState('#FDE047');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const [stageSize, setStageSize] = useState({w: 600, h: 800});

  const dragStateRef = useRef<{
    kind: 'create' | 'move' | 'resize' | 'draw';
    objId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      for (const o of objects) {
        if (o.imageUrl) URL.revokeObjectURL(o.imageUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pdf.doc) return;
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdf.doc!.getPage(pageNum);
        const vp = page.getViewport({scale: 1});
        const scale = Math.min(1.5, 760 / Math.max(1, vp.width));
        page.cleanup();
        if (!cancelled) {
          const rendered = await renderPdfPageToCanvas(
            pdf.doc!,
            pageNum,
            canvas,
            scale,
          );
          setStageSize({w: rendered.width, h: rendered.height});
        }
      } catch {
        // Ignore rapid navigation
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, pageNum]);

  const pageObjects = objects.filter((o) => o.page === pageNum);
  const selectedObj = objects.find((o) => o.id === selectedId) ?? null;

  const updateObj = (id: string, patch: Partial<EditObject>) => {
    setObjects((prev) => prev.map((o) => (o.id === id ? {...o, ...patch} : o)));
  };

  const deleteObj = (id: string) => {
    setObjects((prev) => {
      const target = prev.find((o) => o.id === id);
      if (target?.imageUrl) URL.revokeObjectURL(target.imageUrl);
      return prev.filter((o) => o.id !== id);
    });
    if (selectedId === id) setSelectedId(null);
  };

  const getNormPos = (e: PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const converted = await convertImageFileForPdf(f, {
        format: f.type === 'image/png' ? 'png' : 'jpeg',
        quality: 0.92,
      });
      const copy = new Uint8Array(converted.bytes.byteLength);
      copy.set(converted.bytes);
      const url = URL.createObjectURL(
        new Blob([copy.buffer], {
          type: converted.format === 'png' ? 'image/png' : 'image/jpeg',
        }),
      );
      const aspect = converted.height / Math.max(1, converted.width);
      const w = 0.28;
      const h = Math.min(0.4, w * aspect * (stageSize.w / Math.max(1, stageSize.h)));
      const id = `img-${Date.now()}`;
      setObjects((prev) => [
        ...prev,
        {
          id,
          page: pageNum,
          type: 'image',
          x: 0.35,
          y: 0.35,
          w,
          h,
          color: '#000000',
          strokeWidth: 0,
          opacity: 1,
          imageUrl: url,
          imageBytes: converted.bytes,
          imageFormat: converted.format,
        },
      ]);
      setSelectedId(id);
      setMode('select');
    } catch {
      pdf.setError('Could not load that image file.');
    }
  };

  const onStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    const p = getNormPos(e);

    if (mode === 'select') {
      setSelectedId(null);
      return;
    }

    const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    if (mode === 'text') {
      const newObj: EditObject = {
        id,
        page: pageNum,
        type: 'text',
        x: Math.min(0.75, p.x),
        y: Math.min(0.92, p.y),
        w: 0.24,
        h: 0.05,
        color,
        strokeWidth: 0,
        opacity: 1,
        text: 'Edit text here',
        fontSize,
        fontFamily,
      };
      setObjects((prev) => [...prev, newObj]);
      setSelectedId(id);
      setMode('select');
      return;
    }

    if (mode === 'draw') {
      const newObj: EditObject = {
        id,
        page: pageNum,
        type: 'draw',
        x: p.x,
        y: p.y,
        w: 0.01,
        h: 0.01,
        color,
        strokeWidth,
        opacity: 1,
        points: [{x: p.x, y: p.y}],
      };
      setObjects((prev) => [...prev, newObj]);
      setSelectedId(id);
      dragStateRef.current = {
        kind: 'draw',
        objId: id,
        startX: p.x,
        startY: p.y,
        origX: p.x,
        origY: p.y,
        origW: 0,
        origH: 0,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Rect, ellipse, line, highlight
    const newObj: EditObject = {
      id,
      page: pageNum,
      type: mode,
      x: p.x,
      y: p.y,
      w: 0.01,
      h: 0.01,
      color: mode === 'highlight' ? highlightColor : color,
      strokeWidth,
      opacity: mode === 'highlight' ? 0.38 : 1,
      points: mode === 'line' ? [{x: p.x, y: p.y}, {x: p.x, y: p.y}] : undefined,
    };
    setObjects((prev) => [...prev, newObj]);
    setSelectedId(id);
    dragStateRef.current = {
      kind: 'create',
      objId: id,
      startX: p.x,
      startY: p.y,
      origX: p.x,
      origY: p.y,
      origW: 0,
      origH: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !stageRef.current) return;
    const p = getNormPos(e);

    setObjects((prev) =>
      prev.map((o) => {
        if (o.id !== drag.objId) return o;
        if (drag.kind === 'draw') {
          const pts = [...(o.points ?? []), {x: p.x, y: p.y}];
          const xs = pts.map((pt) => pt.x);
          const ys = pts.map((pt) => pt.y);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          return {
            ...o,
            x: minX,
            y: minY,
            w: Math.max(0.01, Math.max(...xs) - minX),
            h: Math.max(0.01, Math.max(...ys) - minY),
            points: pts,
          };
        }
        if (drag.kind === 'create') {
          if (o.type === 'line') {
            return {
              ...o,
              x: Math.min(drag.startX, p.x),
              y: Math.min(drag.startY, p.y),
              w: Math.max(0.01, Math.abs(p.x - drag.startX)),
              h: Math.max(0.01, Math.abs(p.y - drag.startY)),
              points: [
                {x: drag.startX, y: drag.startY},
                {x: p.x, y: p.y},
              ],
            };
          }
          return {
            ...o,
            x: Math.min(drag.startX, p.x),
            y: Math.min(drag.startY, p.y),
            w: Math.max(0.02, Math.abs(p.x - drag.startX)),
            h: Math.max(0.02, Math.abs(p.y - drag.startY)),
          };
        }
        if (drag.kind === 'move') {
          const dx = p.x - drag.startX;
          const dy = p.y - drag.startY;
          const nx = Math.min(1 - o.w, Math.max(0, drag.origX + dx));
          const ny = Math.min(1 - o.h, Math.max(0, drag.origY + dy));
          const actualDx = nx - o.x;
          const actualDy = ny - o.y;
          return {
            ...o,
            x: nx,
            y: ny,
            points: o.points?.map((pt) => ({
              x: pt.x + actualDx,
              y: pt.y + actualDy,
            })),
          };
        }
        if (drag.kind === 'resize') {
          const nw = Math.max(0.03, Math.min(1 - drag.origX, drag.origW + (p.x - drag.startX)));
          const nh = Math.max(0.02, Math.min(1 - drag.origY, drag.origH + (p.y - drag.startY)));
          return {...o, w: nw, h: nh};
        }
        return o;
      }),
    );
  };

  const onStagePointerUp = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (drag && drag.kind === 'create') {
      setMode('select');
    }
  };

  const startMoveObject = (e: PointerEvent, obj: EditObject) => {
    if (mode !== 'select') return;
    e.stopPropagation();
    setSelectedId(obj.id);
    const p = getNormPos(e);
    dragStateRef.current = {
      kind: 'move',
      objId: obj.id,
      startX: p.x,
      startY: p.y,
      origX: obj.x,
      origY: obj.y,
      origW: obj.w,
      origH: obj.h,
    };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const startResizeObject = (e: PointerEvent, obj: EditObject) => {
    e.stopPropagation();
    const p = getNormPos(e);
    dragStateRef.current = {
      kind: 'resize',
      objId: obj.id,
      startX: p.x,
      startY: p.y,
      origX: obj.x,
      origY: obj.y,
      origW: obj.w,
      origH: obj.h,
    };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const handleSave = async () => {
    if (!pdf.file || !pdf.meta) return;
    if (objects.length === 0) {
      pdf.setError('Add at least one annotation, text block, shape, or image before saving.');
      return;
    }

    const file = pdf.file;
    const allObjects = [...objects];

    const res = await pdf.startTask(async (signal, update) => {
      update(10, 'Loading original PDF...');
      const doc = await loadPdfLibDocument(file);
      const fonts = {
        Helvetica: await doc.embedFont(StandardFonts.Helvetica),
        TimesRoman: await doc.embedFont(StandardFonts.TimesRoman),
        Courier: await doc.embedFont(StandardFonts.Courier),
      };
      const pages = doc.getPages();

      for (let i = 0; i < allObjects.length; i++) {
        checkAborted(signal);
        const obj = allObjects[i];
        const page = pages[obj.page - 1];
        if (!page) continue;

        const {width: pw, height: ph} = page.getSize();
        const pdfColor = hexToPdfRgb(obj.color);
        const px = obj.x * pw;
        const bw = obj.w * pw;
        const bh = obj.h * ph;
        // Convert top-left screen Y to bottom-left PDF Y
        const pyBottom = ph - (obj.y + obj.h) * ph;
        const pyTop = ph - obj.y * ph;

        if (obj.type === 'text' && obj.text) {
          const size = obj.fontSize ?? 16;
          const font = fonts[obj.fontFamily ?? 'Helvetica'];
          const lines = obj.text.split('\n');
          lines.forEach((line, idx) => {
            page.drawText(line, {
              x: px,
              y: pyTop - size * (idx + 1),
              size,
              font,
              color: pdfColor,
              opacity: obj.opacity,
            });
          });
        } else if (obj.type === 'image' && obj.imageBytes) {
          const img =
            obj.imageFormat === 'png'
              ? await doc.embedPng(obj.imageBytes)
              : await doc.embedJpg(obj.imageBytes);
          page.drawImage(img, {
            x: px,
            y: pyBottom,
            width: bw,
            height: bh,
            opacity: obj.opacity,
          });
        } else if (obj.type === 'rect') {
          page.drawRectangle({
            x: px,
            y: pyBottom,
            width: bw,
            height: bh,
            borderColor: pdfColor,
            borderWidth: obj.strokeWidth,
            opacity: obj.opacity,
          });
        } else if (obj.type === 'highlight') {
          page.drawRectangle({
            x: px,
            y: pyBottom,
            width: bw,
            height: bh,
            color: pdfColor,
            opacity: obj.opacity,
          });
        } else if (obj.type === 'ellipse') {
          page.drawEllipse({
            x: px + bw / 2,
            y: pyBottom + bh / 2,
            xScale: bw / 2,
            yScale: bh / 2,
            borderColor: pdfColor,
            borderWidth: obj.strokeWidth,
            opacity: obj.opacity,
          });
        } else if (obj.type === 'line' && obj.points && obj.points.length >= 2) {
          const [a, b] = obj.points;
          page.drawLine({
            start: {x: a.x * pw, y: ph - a.y * ph},
            end: {x: b.x * pw, y: ph - b.y * ph},
            thickness: obj.strokeWidth,
            color: pdfColor,
            opacity: obj.opacity,
          });
        } else if (obj.type === 'draw' && obj.points && obj.points.length >= 2) {
          for (let j = 1; j < obj.points.length; j++) {
            const a = obj.points[j - 1];
            const b = obj.points[j];
            page.drawLine({
              start: {x: a.x * pw, y: ph - a.y * ph},
              end: {x: b.x * pw, y: ph - b.y * ph},
              thickness: obj.strokeWidth,
              color: pdfColor,
              opacity: obj.opacity,
            });
          }
        }

        if (i % 5 === 0) {
          update(
            15 + Math.round(((i + 1) / allObjects.length) * 75),
            `Embedding object ${i + 1} of ${allObjects.length}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving edited PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_edited', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Embedded ${allObjects.length} edit ${allObjects.length === 1 ? 'object' : 'objects'} directly into the PDF.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const TOOLBAR_ITEMS: Array<{id: EditorMode; label: string; icon: typeof MousePointer2}> = [
    {id: 'select', label: 'Select', icon: MousePointer2},
    {id: 'text', label: 'Text', icon: Type},
    {id: 'rect', label: 'Rectangle', icon: Square},
    {id: 'ellipse', label: 'Ellipse', icon: Circle},
    {id: 'line', label: 'Line', icon: Minus},
    {id: 'highlight', label: 'Highlight', icon: Highlighter},
    {id: 'draw', label: 'Freehand', icon: Pencil},
  ];

  return (
    <ToolWorkspace
      title="Edit PDF"
      description="Add text, images, shapes, highlights, and freehand drawings directly onto PDF pages, then embed them as native PDF content."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={() => {
        setObjects([]);
        setSelectedId(null);
        setPageNum(1);
        pdf.reset();
      }}
    >
      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={() => {
            setObjects([]);
            setSelectedId(null);
            pdf.reset();
          }}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to edit'}
          disabled={pdf.loading}
          onFiles={(files) => {
            setObjects([]);
            setSelectedId(null);
            setPageNum(1);
            if (files[0]) pdf.loadFile(files[0]);
          }}
        />
      ) : (
        <div className="space-y-5">
          {/* Drawing toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-3 dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="flex flex-wrap items-center gap-1.5">
              {TOOLBAR_ITEMS.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMode(t.id)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                      mode === t.id
                        ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                        : 'border-[#E4E7EC] text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E7EC] px-3 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Image</span>
              </button>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => {
                  setPageNum((p) => Math.max(1, p - 1));
                  setSelectedId(null);
                }}
                aria-label="Previous page"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono text-xs tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                Page {pageNum} / {pdf.meta.pageCount}
              </span>
              <button
                type="button"
                disabled={pageNum >= pdf.meta.pageCount}
                onClick={() => {
                  setPageNum((p) => Math.min(pdf.meta!.pageCount, p + 1));
                  setSelectedId(null);
                }}
                aria-label="Next page"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Canvas workspace */}
            <div className="lg:col-span-8">
              <div className="flex justify-center overflow-auto rounded-xl border border-[#E4E7EC] bg-[#E2E8F0]/60 p-4 dark:border-[#1F2937] dark:bg-[#0B0F17]">
                <div
                  ref={stageRef}
                  onPointerDown={onStagePointerDown}
                  onPointerMove={onStagePointerMove}
                  onPointerUp={onStagePointerUp}
                  className={`relative inline-block select-none touch-none shadow-sm ${
                    mode === 'select' ? 'cursor-default' : 'cursor-crosshair'
                  }`}
                >
                  <canvas ref={canvasRef} className="block max-w-full" />

                  {/* SVG overlay for lines and freehand strokes */}
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {pageObjects
                      .filter((o) => o.type === 'line' || o.type === 'draw')
                      .map((o) => {
                        const pts = (o.points ?? [])
                          .map((pt) => `${pt.x * 1000},${pt.y * 1000}`)
                          .join(' ');
                        return (
                          <polyline
                            key={o.id}
                            points={pts}
                            fill="none"
                            stroke={o.color}
                            strokeWidth={o.strokeWidth * 2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={o.opacity}
                          />
                        );
                      })}
                  </svg>

                  {/* Interactive object overlays */}
                  {pageObjects.map((o) => {
                    const isSel = o.id === selectedId;
                    return (
                      <div
                        key={o.id}
                        onPointerDown={(e) => startMoveObject(e, o)}
                        className={`absolute ${
                          mode === 'select' ? 'cursor-move' : 'pointer-events-none'
                        } ${
                          isSel
                            ? 'ring-2 ring-[#254EDB] ring-offset-1'
                            : 'hover:ring-1 hover:ring-[#254EDB]/50'
                        }`}
                        style={{
                          left: `${o.x * 100}%`,
                          top: `${o.y * 100}%`,
                          width: `${o.w * 100}%`,
                          height: `${o.h * 100}%`,
                        }}
                      >
                        {o.type === 'text' && (
                          <div
                            className="h-full w-full whitespace-pre-wrap leading-tight"
                            style={{
                              color: o.color,
                              fontSize: `${Math.max(10, Math.round((o.fontSize ?? 16) * (stageSize.w / 595)))}px`,
                              fontFamily:
                                o.fontFamily === 'TimesRoman'
                                  ? 'Georgia, serif'
                                  : o.fontFamily === 'Courier'
                                    ? 'var(--font-mono)'
                                    : 'var(--font-sans)',
                            }}
                          >
                            {o.text}
                          </div>
                        )}
                        {o.type === 'image' && o.imageUrl && (
                          <img
                            src={o.imageUrl}
                            alt="Added graphic"
                            draggable={false}
                            className="h-full w-full object-fill"
                          />
                        )}
                        {o.type === 'rect' && (
                          <div
                            className="h-full w-full"
                            style={{
                              border: `${o.strokeWidth}px solid ${o.color}`,
                              opacity: o.opacity,
                            }}
                          />
                        )}
                        {o.type === 'highlight' && (
                          <div
                            className="h-full w-full"
                            style={{
                              backgroundColor: o.color,
                              opacity: o.opacity,
                            }}
                          />
                        )}
                        {o.type === 'ellipse' && (
                          <div
                            className="h-full w-full rounded-full"
                            style={{
                              border: `${o.strokeWidth}px solid ${o.color}`,
                              opacity: o.opacity,
                            }}
                          />
                        )}

                        {isSel && o.type !== 'draw' && o.type !== 'line' && (
                          <div
                            onPointerDown={(e) => startResizeObject(e, o)}
                            className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border border-white bg-[#254EDB]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Properties & Save sidebar */}
            <aside className="lg:col-span-4">
              <div className="sticky top-20 space-y-5 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                {selectedObj ? (
                  <div className="space-y-3 border-b border-[#E4E7EC] pb-4 dark:border-[#1F2937]">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-[#526071] dark:text-[#9CA3AF]">
                        Selected {selectedObj.type}
                      </h2>
                      <button
                        type="button"
                        onClick={() => deleteObj(selectedObj.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] hover:underline dark:text-[#F87171] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>

                    {selectedObj.type === 'text' && (
                      <>
                        <textarea
                          rows={3}
                          value={selectedObj.text ?? ''}
                          onChange={(e) =>
                            updateObj(selectedObj.id, {text: e.target.value})
                          }
                          aria-label="Annotation text"
                          className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] p-2.5 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={selectedObj.fontFamily ?? 'Helvetica'}
                            onChange={(e) =>
                              updateObj(selectedObj.id, {
                                fontFamily: e.target.value as FontFamily,
                              })
                            }
                            aria-label="Font family"
                            className="h-9 rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                          >
                            <option value="Helvetica">Helvetica (Sans)</option>
                            <option value="TimesRoman">Times (Serif)</option>
                            <option value="Courier">Courier (Mono)</option>
                          </select>
                          <input
                            type="number"
                            min={8}
                            max={96}
                            value={selectedObj.fontSize ?? 16}
                            onChange={(e) =>
                              updateObj(selectedObj.id, {
                                fontSize: Math.max(8, Number(e.target.value) || 16),
                              })
                            }
                            aria-label="Font size in points"
                            className="h-9 rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                          />
                        </div>
                      </>
                    )}

                    {selectedObj.type !== 'image' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-[#526071] dark:text-[#9CA3AF]">
                            Color
                          </label>
                          <input
                            type="color"
                            value={selectedObj.color}
                            onChange={(e) =>
                              updateObj(selectedObj.id, {color: e.target.value})
                            }
                            className="mt-1 h-9 w-full cursor-pointer rounded border border-[#CBD5E1] bg-transparent p-0.5 dark:border-[#253143]"
                          />
                        </div>
                        {selectedObj.type !== 'text' && selectedObj.type !== 'highlight' && (
                          <div>
                            <label className="block text-xs text-[#526071] dark:text-[#9CA3AF]">
                              Stroke ({selectedObj.strokeWidth}pt)
                            </label>
                            <input
                              type="range"
                              min={1}
                              max={12}
                              value={selectedObj.strokeWidth}
                              onChange={(e) =>
                                updateObj(selectedObj.id, {
                                  strokeWidth: Number(e.target.value),
                                })
                              }
                              className="mt-2.5 w-full accent-[#254EDB]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 border-b border-[#E4E7EC] pb-4 dark:border-[#1F2937]">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-[#526071] dark:text-[#9CA3AF]">
                      Tool defaults
                    </h2>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#526071] dark:text-[#9CA3AF]">
                          Ink color
                        </label>
                        <input
                          type="color"
                          value={mode === 'highlight' ? highlightColor : color}
                          onChange={(e) =>
                            mode === 'highlight'
                              ? setHighlightColor(e.target.value)
                              : setColor(e.target.value)
                          }
                          className="mt-1 h-9 w-full cursor-pointer rounded border border-[#CBD5E1] bg-transparent p-0.5 dark:border-[#253143]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#526071] dark:text-[#9CA3AF]">
                          Stroke / Size
                        </label>
                        {mode === 'text' ? (
                          <input
                            type="number"
                            min={8}
                            max={96}
                            value={fontSize}
                            onChange={(e) => setFontSize(Number(e.target.value) || 16)}
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                          />
                        ) : (
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={strokeWidth}
                            onChange={(e) => setStrokeWidth(Number(e.target.value) || 2)}
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                          />
                        )}
                      </div>
                    </div>
                    {mode === 'text' && (
                      <select
                        value={fontFamily}
                        onChange={(e) => setFontFamily(e.target.value as FontFamily)}
                        className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                      >
                        <option value="Helvetica">Helvetica (Sans)</option>
                        <option value="TimesRoman">Times (Serif)</option>
                        <option value="Courier">Courier (Mono)</option>
                      </select>
                    )}
                    <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">
                      Pick a tool above, then click or drag on the page. Switch to Select to move, resize, or edit any item.
                    </p>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Objects added ({objects.length})
                    </span>
                    {objects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setObjects([]);
                          setSelectedId(null);
                        }}
                        className="text-[#526071] hover:text-[#DC2626] dark:text-[#9CA3AF] cursor-pointer"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={objects.length === 0 || pdf.progress.active}
                  onClick={handleSave}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save edited PDF</span>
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

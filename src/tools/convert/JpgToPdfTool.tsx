import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crop,
  Eye,
  FileImage,
  GripVertical,
  ImagePlus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {PDFDocument, rgb} from 'pdf-lib';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, PointerEvent as ReactPointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {canvasToBytes, loadImageFromFile} from '../../lib/canvasHelpers';
import {
  checkAborted,
  formatBytes,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

interface CropRect {
  x: number; // 0..1 normalized in rotated image space
  y: number;
  w: number;
  h: number;
}

interface ImageItem {
  id: string;
  file: File;
  previewUrl: string;
  rotation: number; // 0 | 90 | 180 | 270
  naturalWidth: number;
  naturalHeight: number;
  crop: CropRect | null;
}

type PageSizeOption = 'a4' | 'letter' | 'legal' | 'a5' | 'square' | 'fit';
type OrientationOption = 'portrait' | 'landscape' | 'auto';
type FitModeOption = 'contain' | 'cover';
type FilterOption =
  | 'original'
  | 'scan'
  | 'bw'
  | 'grayscale'
  | 'enhance'
  | 'warm'
  | 'sepia'
  | 'invert';
type MaxResOption = 'original' | '2400' | '1600';
type CropAspectPreset = 'free' | '1:1' | '4:3' | '3:4' | 'a4' | '16:9';
type DragHandle =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'e'
  | 'w';

const FULL_CROP: CropRect = {x: 0, y: 0, w: 1, h: 1};

const PAGE_SIZES: Record<
  Exclude<PageSizeOption, 'fit'>,
  {label: string; w: number; h: number}
> = {
  a4: {label: 'A4', w: 595.28, h: 841.89},
  letter: {label: 'Letter', w: 612, h: 792},
  legal: {label: 'Legal', w: 612, h: 1008},
  a5: {label: 'A5', w: 419.53, h: 595.28},
  square: {label: 'Square', w: 595.28, h: 595.28},
};

const FILTERS: Array<{id: FilterOption; label: string; cssPreview: string}> = [
  {id: 'original', label: 'Original', cssPreview: 'none'},
  {
    id: 'scan',
    label: 'Clean Scan',
    cssPreview: 'grayscale(1) contrast(1.45) brightness(1.12)',
  },
  {
    id: 'bw',
    label: 'Crisp B&W',
    cssPreview: 'grayscale(1) contrast(2.6) brightness(1.12)',
  },
  {
    id: 'grayscale',
    label: 'Grayscale',
    cssPreview: 'grayscale(1) contrast(1.08)',
  },
  {
    id: 'enhance',
    label: 'Enhance',
    cssPreview: 'contrast(1.18) brightness(1.08) saturate(1.14)',
  },
  {
    id: 'warm',
    label: 'Warm',
    cssPreview: 'sepia(0.24) brightness(1.04) saturate(1.14)',
  },
  {id: 'sepia', label: 'Sepia', cssPreview: 'sepia(0.85) contrast(1.04)'},
  {id: 'invert', label: 'Invert', cssPreview: 'invert(1)'},
];

const BG_PRESETS = [
  {hex: '#FFFFFF', label: 'White'},
  {hex: '#FAF7F0', label: 'Ivory'},
  {hex: '#F1F5F9', label: 'Soft Gray'},
  {hex: '#0F172A', label: 'Dark'},
];

const MARGIN_PRESETS = [
  {label: 'None', pt: 0},
  {label: 'Small', pt: 24},
  {label: 'Medium', pt: 48},
  {label: 'Large', pt: 72},
];

const CROP_PRESETS: Array<{
  id: CropAspectPreset;
  label: string;
  ratio: number | null;
}> = [
  {id: 'free', label: 'Free', ratio: null},
  {id: '1:1', label: '1:1', ratio: 1},
  {id: '4:3', label: '4:3', ratio: 4 / 3},
  {id: '3:4', label: '3:4', ratio: 3 / 4},
  {id: 'a4', label: 'A4', ratio: 595.28 / 841.89},
  {id: '16:9', label: '16:9', ratio: 16 / 9},
];

function ptToMm(pt: number): number {
  return Math.round((pt * 25.4) / 72);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function hexToRgb01(hex: string): {r: number; g: number; b: number} {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, 'f');
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return {r: 1, g: 1, b: 1};
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function normalizeRotation(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function isFullCrop(crop: CropRect | null): boolean {
  if (!crop) return true;
  return crop.x < 0.005 && crop.y < 0.005 && crop.w > 0.99 && crop.h > 0.99;
}

/**
 * Rotates a normalized crop rectangle in [0..1]×[0..1] by multiples of 90° clockwise
 * so rotating a cropped photo preserves the exact cropped region.
 */
function rotateCropRect(crop: CropRect | null, deltaDeg: number): CropRect | null {
  if (!crop) return null;
  const steps = normalizeRotation(deltaDeg) / 90;
  let r: CropRect = {...crop};
  for (let i = 0; i < steps; i++) {
    r = {
      x: clamp(1 - (r.y + r.h), 0, 1),
      y: clamp(r.x, 0, 1),
      w: clamp(r.h, 0.02, 1),
      h: clamp(r.w, 0.02, 1),
    };
  }
  return r;
}

function buildCssFilter(
  filter: FilterOption,
  brightness: number,
  contrast: number,
): string {
  const parts: string[] = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  switch (filter) {
    case 'grayscale':
      parts.push('grayscale(1)');
      break;
    case 'enhance':
      parts.push('contrast(1.18) brightness(1.08) saturate(1.14)');
      break;
    case 'warm':
      parts.push('sepia(0.24) brightness(1.04) saturate(1.14)');
      break;
    case 'sepia':
      parts.push('sepia(0.85) contrast(1.04)');
      break;
    case 'invert':
      parts.push('invert(1)');
      break;
    case 'scan':
      parts.push('grayscale(1) contrast(1.45) brightness(1.12)');
      break;
    case 'bw':
      parts.push('grayscale(1) contrast(2.6) brightness(1.12)');
      break;
    default:
      break;
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function applyPixelFilter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  filter: FilterOption,
  brightness: number,
  contrast: number,
) {
  if (filter !== 'scan' && filter !== 'bw') return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const bFactor = brightness / 100;
  const cFactor = contrast / 100;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * bFactor;
    let g = d[i + 1] * bFactor;
    let b = d[i + 2] * bFactor;
    r = (r - 128) * cFactor + 128;
    g = (g - 128) * cFactor + 128;
    b = (b - 128) * cFactor + 128;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (filter === 'scan') {
      const stretched = ((lum - 24) / (215 - 24)) * 255;
      const v = Math.min(255, Math.max(0, Math.round(stretched)));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    } else {
      const v = lum > 158 ? 255 : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders an image with rotation, filter, brightness/contrast, optional user crop,
 * and optional cover-crop into a canvas matching live preview and exported PDF 1:1.
 */
async function renderProcessedCanvas(
  file: File,
  opts: {
    rotation: number;
    filter: FilterOption;
    brightness: number;
    contrast: number;
    crop?: CropRect | null;
    maxDimension?: number;
    fillWhite?: boolean;
    cropAspect?: number;
  },
): Promise<HTMLCanvasElement> {
  const img = await loadImageFromFile(file);
  const rot = normalizeRotation(opts.rotation);
  const swapped = rot === 90 || rot === 270;
  const srcW = img.naturalWidth || 1;
  const srcH = img.naturalHeight || 1;

  let rotW = swapped ? srcH : srcW;
  let rotH = swapped ? srcW : srcH;

  if (opts.maxDimension && Math.max(rotW, rotH) > opts.maxDimension) {
    const ratio = opts.maxDimension / Math.max(rotW, rotH);
    rotW = Math.max(1, Math.round(rotW * ratio));
    rotH = Math.max(1, Math.round(rotH * ratio));
  }

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = rotW;
  baseCanvas.height = rotH;
  const bCtx = baseCanvas.getContext('2d');
  if (!bCtx) throw new Error('Canvas 2D context unavailable.');

  if (opts.fillWhite) {
    bCtx.fillStyle = '#FFFFFF';
    bCtx.fillRect(0, 0, rotW, rotH);
  }

  if (opts.filter !== 'scan' && opts.filter !== 'bw') {
    bCtx.filter = buildCssFilter(opts.filter, opts.brightness, opts.contrast);
  }

  bCtx.save();
  bCtx.translate(rotW / 2, rotH / 2);
  bCtx.rotate((rot * Math.PI) / 180);
  const drawW = swapped ? rotH : rotW;
  const drawH = swapped ? rotW : rotH;
  bCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  bCtx.restore();

  bCtx.filter = 'none';
  if (opts.filter === 'scan' || opts.filter === 'bw') {
    applyPixelFilter(
      bCtx,
      rotW,
      rotH,
      opts.filter,
      opts.brightness,
      opts.contrast,
    );
  }

  // Compute combined normalized crop (user crop + optional Fill & Crop aspect)
  let c = opts.crop && !isFullCrop(opts.crop) ? {...opts.crop} : {...FULL_CROP};
  if (opts.cropAspect && opts.cropAspect > 0) {
    const croppedRatio = (rotW * c.w) / (rotH * c.h);
    if (croppedRatio > opts.cropAspect) {
      const nw = c.w * (opts.cropAspect / croppedRatio);
      c = {...c, x: c.x + (c.w - nw) / 2, w: nw};
    } else {
      const nh = c.h * (croppedRatio / opts.cropAspect);
      c = {...c, y: c.y + (c.h - nh) / 2, h: nh};
    }
  }

  if (isFullCrop(c)) {
    return baseCanvas;
  }

  const sx = Math.max(0, Math.round(c.x * rotW));
  const sy = Math.max(0, Math.round(c.y * rotH));
  const sw = Math.max(1, Math.min(rotW - sx, Math.round(c.w * rotW)));
  const sh = Math.max(1, Math.min(rotH - sy, Math.round(c.h * rotH)));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cCtx = cropCanvas.getContext('2d');
  if (!cCtx) return baseCanvas;
  if (opts.fillWhite) {
    cCtx.fillStyle = '#FFFFFF';
    cCtx.fillRect(0, 0, sw, sh);
  }
  cCtx.drawImage(baseCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  baseCanvas.width = 0;
  baseCanvas.height = 0;
  return cropCanvas;
}

function getEffectiveDimensions(
  item: ImageItem,
  cropOverride?: CropRect | null,
): {rotW: number; rotH: number; effW: number; effH: number; crop: CropRect} {
  const rot = normalizeRotation(item.rotation);
  const baseW = item.naturalWidth || 800;
  const baseH = item.naturalHeight || 1000;
  const rotW = rot === 90 || rot === 270 ? baseH : baseW;
  const rotH = rot === 90 || rot === 270 ? baseW : baseH;
  const crop = cropOverride ?? item.crop ?? FULL_CROP;
  return {
    rotW,
    rotH,
    effW: Math.max(1, rotW * crop.w),
    effH: Math.max(1, rotH * crop.h),
    crop,
  };
}

function getEffectivePageSize(
  effW: number,
  effH: number,
  pageSize: PageSizeOption,
  orientation: OrientationOption,
  marginPt: number,
): {pw: number; ph: number; label: string} {
  if (pageSize === 'fit') {
    return {
      pw: Math.max(72, effW + marginPt * 2),
      ph: Math.max(72, effH + marginPt * 2),
      label: 'Fit image',
    };
  }

  const base = PAGE_SIZES[pageSize];
  const wantsLandscape =
    pageSize !== 'square' &&
    (orientation === 'landscape' ||
      (orientation === 'auto' && effW > effH));

  const pw = wantsLandscape ? base.h : base.w;
  const ph = wantsLandscape ? base.w : base.h;
  const oriLabel =
    pageSize === 'square'
      ? 'Square'
      : wantsLandscape
        ? 'Landscape'
        : 'Portrait';
  return {pw, ph, label: `${base.label} · ${oriLabel}`};
}

interface PdfPagePreviewProps {
  srcUrl: string;
  fallbackRotation?: number;
  fallbackFilter?: string;
  effW: number;
  effH: number;
  crop: CropRect;
  pageInfo: {pw: number; ph: number};
  marginPt: number;
  bgColor: string;
  fitMode: FitModeOption;
  pageSize: PageSizeOption;
  showMarginGuide: boolean;
  compareOriginal?: boolean;
  compact?: boolean;
}

/**
 * Reusable exact-ratio PDF output page preview used both in the big stage
 * and as the small always-visible mini preview inside the editing panel.
 */
function PdfPagePreviewSheet({
  srcUrl,
  fallbackRotation = 0,
  fallbackFilter = 'none',
  effW,
  effH,
  crop,
  pageInfo,
  marginPt,
  bgColor,
  fitMode,
  pageSize,
  showMarginGuide,
  compareOriginal = false,
  compact = false,
}: PdfPagePreviewProps) {
  const marginPctX = (marginPt / pageInfo.pw) * 100;
  const marginPctY = (marginPt / pageInfo.ph) * 100;
  const availW = Math.max(10, pageInfo.pw - marginPt * 2);
  const availH = Math.max(10, pageInfo.ph - marginPt * 2);
  const availRatio = availW / availH;

  // Apply cover crop ratio on top of user crop when Fill & Crop mode is active
  let viewCrop: CropRect = crop;
  if (!compareOriginal && fitMode === 'cover' && pageSize !== 'fit') {
    const srcRatio = effW / effH;
    if (srcRatio > availRatio) {
      const nw = crop.w * (availRatio / srcRatio);
      viewCrop = {...crop, x: crop.x + (crop.w - nw) / 2, w: nw};
    } else {
      const nh = crop.h * (srcRatio / availRatio);
      viewCrop = {...crop, y: crop.y + (crop.h - nh) / 2, h: nh};
    }
  }

  const finalRatio =
    !compareOriginal && fitMode === 'cover' && pageSize !== 'fit'
      ? availRatio
      : effW / effH;

  const boxWidthPct =
    compareOriginal || fitMode === 'cover' || pageSize === 'fit'
      ? 100
      : finalRatio > availRatio
        ? 100
        : (finalRatio / availRatio) * 100;
  const boxHeightPct =
    compareOriginal || fitMode === 'cover' || pageSize === 'fit'
      ? 100
      : finalRatio > availRatio
        ? (availRatio / finalRatio) * 100
        : 100;

  return (
    <div
      className={`relative max-h-full max-w-full ring-1 ring-black/10 transition-all duration-100 ${
        compact
          ? 'shadow-[0_6px_18px_rgba(15,23,42,0.16)]'
          : 'shadow-[0_14px_40px_rgba(15,23,42,0.18)]'
      }`}
      style={{
        aspectRatio: `${pageInfo.pw} / ${pageInfo.ph}`,
        height: pageInfo.ph >= pageInfo.pw ? '100%' : 'auto',
        width: pageInfo.pw > pageInfo.ph ? '100%' : 'auto',
        backgroundColor: compareOriginal ? '#FFFFFF' : bgColor,
      }}
    >
      <div
        className={`absolute flex items-center justify-center overflow-hidden ${
          showMarginGuide && marginPt > 0 && !compareOriginal
            ? 'outline outline-1 outline-dashed outline-[#2563EB]/35'
            : ''
        }`}
        style={{
          left: `${marginPctX}%`,
          right: `${marginPctX}%`,
          top: `${marginPctY}%`,
          bottom: `${marginPctY}%`,
        }}
      >
        {compareOriginal ? (
          <img
            src={srcUrl}
            alt="Original image"
            className="h-full w-full object-contain"
          />
        ) : (
          <div
            className="relative overflow-hidden"
            style={{
              width: `${boxWidthPct}%`,
              height: `${boxHeightPct}%`,
            }}
          >
            <img
              src={srcUrl}
              alt="Processed PDF preview"
              draggable={false}
              style={{
                position: 'absolute',
                maxWidth: 'none',
                maxHeight: 'none',
                width: `${100 / Math.max(0.01, viewCrop.w)}%`,
                height: `${100 / Math.max(0.01, viewCrop.h)}%`,
                left: `${-(viewCrop.x / Math.max(0.01, viewCrop.w)) * 100}%`,
                top: `${-(viewCrop.y / Math.max(0.01, viewCrop.h)) * 100}%`,
                transform: fallbackRotation
                  ? `rotate(${fallbackRotation}deg)`
                  : undefined,
                filter: fallbackFilter !== 'none' ? fallbackFilter : undefined,
              }}
            />
          </div>
        )}
      </div>

      {compareOriginal && !compact && (
        <span className="absolute left-2 top-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
          Original (before)
        </span>
      )}
    </div>
  );
}

export function JpgToPdfTool({onBack}: ToolProps) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  // Core controls (Portrait assumed by default)
  const [filter, setFilter] = useState<FilterOption>('original');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Advanced options (defaulting cleanly to A4 Portrait)
  const [pageSize, setPageSize] = useState<PageSizeOption>('a4');
  const [orientation, setOrientation] = useState<OrientationOption>('portrait');
  const [fitMode, setFitMode] = useState<FitModeOption>('contain');
  const [marginPt, setMarginPt] = useState<number>(24);
  const [bgColor, setBgColor] = useState<string>('#FFFFFF');
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [compress, setCompress] = useState(false);
  const [quality, setQuality] = useState(85);
  const [maxRes, setMaxRes] = useState<MaxResOption>('original');
  const [customFileName, setCustomFileName] = useState('');
  const [showMarginGuide, setShowMarginGuide] = useState(true);

  // Live preview & interactive Crop state
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [basePreviewUrl, setBasePreviewUrl] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [draftCrop, setDraftCrop] = useState<CropRect>(FULL_CROP);
  const [cropPreset, setCropPreset] = useState<CropAspectPreset>('free');

  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const cropDragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startRect: CropRect;
    boxW: number;
    boxH: number;
  } | null>(null);

  // Drag reorder & export state
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<ImageItem[]>([]);
  const addInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (items.length === 0) {
      setActiveIndex(0);
      setIsCropping(false);
    } else if (activeIndex >= items.length) {
      setActiveIndex(items.length - 1);
    }
  }, [items.length, activeIndex]);

  const activeItem = items[activeIndex] ?? null;

  // Generate pixel-accurate uncropped base preview for active page (rotated + filtered)
  useEffect(() => {
    if (!activeItem) {
      setBasePreviewUrl(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const canvas = await renderProcessedCanvas(activeItem.file, {
            rotation: activeItem.rotation,
            filter,
            brightness,
            contrast,
            maxDimension: 1000,
            fillWhite: filter === 'scan' || filter === 'bw',
          });
          if (cancelled) {
            canvas.width = 0;
            canvas.height = 0;
            return;
          }
          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          canvas.width = 0;
          canvas.height = 0;
          if (!cancelled) setBasePreviewUrl(dataUrl);
        } catch {
          if (!cancelled) setBasePreviewUrl(null);
        }
      })();
    }, 50);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeItem?.id, activeItem?.file, activeItem?.rotation, filter, brightness, contrast]);

  // Live dims & page info reflecting draft crop while cropping
  const activeDims = useMemo(() => {
    if (!activeItem) return null;
    return getEffectiveDimensions(
      activeItem,
      isCropping ? draftCrop : activeItem.crop,
    );
  }, [activeItem, isCropping, draftCrop]);

  const activePageInfo = useMemo(() => {
    if (!activeDims) return null;
    return getEffectivePageSize(
      activeDims.effW,
      activeDims.effH,
      pageSize,
      orientation,
      marginPt,
    );
  }, [activeDims, pageSize, orientation, marginPt]);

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
        const previewUrl = URL.createObjectURL(file);
        const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        valid.push({
          id,
          file,
          previewUrl,
          rotation: 0,
          naturalWidth: 1000,
          naturalHeight: 1333,
          crop: null,
        });

        const probe = new Image();
        probe.onload = () => {
          setItems((prev) =>
            prev.map((it) =>
              it.id === id
                ? {
                    ...it,
                    naturalWidth: probe.naturalWidth || it.naturalWidth,
                    naturalHeight: probe.naturalHeight || it.naturalHeight,
                  }
                : it,
            ),
          );
        };
        probe.src = previewUrl;
      } else {
        rejected.push(file.name);
      }
    }

    if (valid.length > 0) {
      setItems((prev) => {
        const next = [...prev, ...valid];
        if (prev.length === 0) setActiveIndex(0);
        return next;
      });
    }
    if (rejected.length > 0) {
      setError(`Unsupported image format skipped: ${rejected.join(', ')}`);
    }
  };

  const handleAddInput = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) addImages(files);
    e.target.value = '';
  };

  const selectPage = (idx: number) => {
    if (idx === activeIndex) return;
    setIsCropping(false);
    setActiveIndex(idx);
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
    if (activeIndex === from) setActiveIndex(to);
  };

  const rotateItem = (id: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              rotation: normalizeRotation(it.rotation + delta),
              crop: rotateCropRect(it.crop, delta),
            }
          : it,
      ),
    );
    if (isCropping && activeItem?.id === id) {
      const nextDraft = rotateCropRect(draftCrop, delta);
      if (nextDraft) setDraftCrop(nextDraft);
    }
  };

  const setItemRotationExact = (id: string, targetDeg: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const delta = normalizeRotation(targetDeg - it.rotation);
        return {
          ...it,
          rotation: normalizeRotation(targetDeg),
          crop: rotateCropRect(it.crop, delta),
        };
      }),
    );
    if (isCropping && activeItem?.id === id) {
      const delta = normalizeRotation(targetDeg - activeItem.rotation);
      const nextDraft = rotateCropRect(draftCrop, delta);
      if (nextDraft) setDraftCrop(nextDraft);
    }
  };

  const rotateAll = (delta: number) => {
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        rotation: normalizeRotation(it.rotation + delta),
        crop: rotateCropRect(it.crop, delta),
      })),
    );
    if (isCropping) {
      const nextDraft = rotateCropRect(draftCrop, delta);
      if (nextDraft) setDraftCrop(nextDraft);
    }
  };

  const resetAllRotations = () => {
    setItems((prev) =>
      prev.map((it) => {
        const delta = normalizeRotation(0 - it.rotation);
        return {
          ...it,
          rotation: 0,
          crop: rotateCropRect(it.crop, delta),
        };
      }),
    );
  };

  // Interactive crop helpers
  const openCropMode = (idx?: number) => {
    const targetIdx = idx ?? activeIndex;
    const target = items[targetIdx];
    if (!target) return;
    setActiveIndex(targetIdx);
    setCompareOriginal(false);
    setDraftCrop(target.crop ? {...target.crop} : {...FULL_CROP});
    setCropPreset('free');
    setIsCropping(true);
  };

  const applyAspectPreset = (presetId: CropAspectPreset) => {
    setCropPreset(presetId);
    const meta = CROP_PRESETS.find((p) => p.id === presetId);
    if (!activeItem || !meta || !meta.ratio) return;
    const {rotW, rotH} = getEffectiveDimensions(activeItem, FULL_CROP);
    const imgRatio = rotW / rotH;
    let w = 1;
    let h = 1;
    if (meta.ratio > imgRatio) {
      h = imgRatio / meta.ratio;
    } else {
      w = meta.ratio / imgRatio;
    }
    setDraftCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  const saveDraftCrop = () => {
    if (!activeItem) return;
    const cleaned = isFullCrop(draftCrop) ? null : {...draftCrop};
    setItems((prev) =>
      prev.map((it) => (it.id === activeItem.id ? {...it, crop: cleaned} : it)),
    );
    setIsCropping(false);
  };

  const resetActiveCrop = () => {
    setDraftCrop({...FULL_CROP});
    setCropPreset('free');
    if (activeItem) {
      setItems((prev) =>
        prev.map((it) => (it.id === activeItem.id ? {...it, crop: null} : it)),
      );
    }
  };

  const startCropDrag = (
    e: ReactPointerEvent<HTMLElement>,
    handle: DragHandle,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const box = cropBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    cropDragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startRect: {...draftCrop},
      boxW: rect.width,
      boxH: rect.height,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const moveCropDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / drag.boxW;
    const dy = (e.clientY - drag.startY) / drag.boxH;
    const minSize = 0.08;
    let {x, y, w, h} = drag.startRect;

    if (drag.handle === 'move') {
      x = clamp(x + dx, 0, 1 - w);
      y = clamp(y + dy, 0, 1 - h);
    } else {
      const hasW = drag.handle.includes('w');
      const hasE = drag.handle.includes('e');
      const hasN = drag.handle.includes('n');
      const hasS = drag.handle.includes('s');

      if (hasW) {
        const right = x + w;
        const nx = clamp(x + dx, 0, right - minSize);
        w = right - nx;
        x = nx;
      }
      if (hasE) {
        w = clamp(w + dx, minSize, 1 - x);
      }
      if (hasN) {
        const bottom = y + h;
        const ny = clamp(y + dy, 0, bottom - minSize);
        h = bottom - ny;
        y = ny;
      }
      if (hasS) {
        h = clamp(h + dy, minSize, 1 - y);
      }
      setCropPreset('free');
    }

    setDraftCrop({x, y, w, h});
  };

  const endCropDrag = () => {
    cropDragRef.current = null;
  };

  const resetAll = () => {
    abortRef.current?.abort();
    for (const it of items) URL.revokeObjectURL(it.previewUrl);
    setItems([]);
    setActiveIndex(0);
    setIsCropping(false);
    setResult(null);
    setError(null);
    setBasePreviewUrl(null);
    setProgress({active: false, percent: 0, label: ''});
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({active: true, percent: 3, label: 'Creating PDF...'});

    try {
      const pdfDoc = await PDFDocument.create();
      const maxDimNum =
        maxRes === 'original' ? undefined : Number.parseInt(maxRes, 10);
      const bgRgb = hexToRgb01(bgColor);

      for (let i = 0; i < items.length; i++) {
        checkAborted(controller.signal);
        const item = items[i];
        setProgress({
          active: true,
          percent: Math.round(((i + 1) / items.length) * 86) + 4,
          label: `Processing image ${i + 1} of ${items.length}...`,
        });

        const rot = normalizeRotation(item.rotation);
        const appliedCrop =
          isCropping && activeItem?.id === item.id ? draftCrop : item.crop;
        const dims = getEffectiveDimensions(item, appliedCrop);
        const pageInfo = getEffectivePageSize(
          dims.effW,
          dims.effH,
          pageSize,
          orientation,
          marginPt,
        );
        const pw = pageInfo.pw;
        const ph = pageInfo.ph;
        const availW = Math.max(10, pw - marginPt * 2);
        const availH = Math.max(10, ph - marginPt * 2);
        const cropAspect =
          fitMode === 'cover' && pageSize !== 'fit' ? availW / availH : undefined;
        const hasCrop = !isFullCrop(appliedCrop);
        const needsPixelWork =
          filter !== 'original' ||
          brightness !== 100 ||
          contrast !== 100 ||
          compress ||
          maxDimNum !== undefined ||
          hasCrop ||
          rot !== 0 ||
          cropAspect !== undefined;

        let embedded;
        const isNativeJpg =
          !needsPixelWork &&
          (item.file.type === 'image/jpeg' || /\.jpe?g$/i.test(item.file.name));
        const isNativePng =
          !needsPixelWork &&
          (item.file.type === 'image/png' || /\.png$/i.test(item.file.name));

        if (isNativeJpg) {
          const raw = new Uint8Array(await item.file.arrayBuffer());
          embedded = await pdfDoc.embedJpg(raw);
        } else if (isNativePng) {
          const raw = new Uint8Array(await item.file.arrayBuffer());
          embedded = await pdfDoc.embedPng(raw);
        } else {
          const canvas = await renderProcessedCanvas(item.file, {
            rotation: rot,
            filter,
            brightness,
            contrast,
            crop: appliedCrop,
            maxDimension: maxDimNum ?? (compress ? 2400 : undefined),
            fillWhite: compress || filter === 'scan' || filter === 'bw',
            cropAspect,
          });
          const outMime =
            compress || filter === 'scan' || filter === 'bw'
              ? 'image/jpeg'
              : item.file.type === 'image/png' && bgColor === '#FFFFFF'
                ? 'image/png'
                : 'image/jpeg';
          const bytes = await canvasToBytes(
            canvas,
            outMime,
            outMime === 'image/jpeg' ? quality / 100 : 1,
          );
          canvas.width = 0;
          canvas.height = 0;
          embedded =
            outMime === 'image/jpeg'
              ? await pdfDoc.embedJpg(bytes)
              : await pdfDoc.embedPng(bytes);
        }

        const page = pdfDoc.addPage([pw, ph]);
        if (bgColor.toUpperCase() !== '#FFFFFF') {
          page.drawRectangle({
            x: 0,
            y: 0,
            width: pw,
            height: ph,
            color: rgb(bgRgb.r, bgRgb.g, bgRgb.b),
          });
        }

        if (fitMode === 'cover' && pageSize !== 'fit') {
          page.drawImage(embedded, {
            x: marginPt,
            y: marginPt,
            width: availW,
            height: availH,
          });
        } else {
          const scale = Math.min(
            availW / embedded.width,
            availH / embedded.height,
          );
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          page.drawImage(embedded, {
            x: (pw - drawW) / 2,
            y: (ph - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }

        await yieldToMain();
      }

      checkAborted(controller.signal);
      setProgress({active: true, percent: 94, label: 'Saving PDF...'});
      const bytes = await pdfDoc.save();
      const blob = pdfBytesToBlob(bytes);
      const trimmedName = customFileName.trim();
      const fileName = trimmedName
        ? trimmedName.toLowerCase().endsWith('.pdf')
          ? trimmedName
          : `${trimmedName}.pdf`
        : withFileSuffix(items[0].file.name, '_images', '.pdf');

      const activeFilterLabel =
        FILTERS.find((f) => f.id === filter)?.label ?? 'Original';
      const pageSummary =
        pageSize === 'fit'
          ? 'Fit image'
          : `${PAGE_SIZES[pageSize].label} ${
              pageSize === 'square'
                ? ''
                : orientation === 'auto'
                  ? 'Auto'
                  : orientation === 'landscape'
                    ? 'Landscape'
                    : 'Portrait'
            }`.trim();

      setResult({
        blob,
        fileName,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Converted ${items.length} ${items.length === 1 ? 'image' : 'images'} into a ${items.length}-page ${pageSummary} PDF (${activeFilterLabel}).`,
      });
      setProgress({active: false, percent: 100, label: ''});
    } catch (err) {
      setProgress({active: false, percent: 0, label: ''});
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Conversion cancelled.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to convert images to PDF.',
        );
      }
    } finally {
      abortRef.current = null;
    }
  };

  const activeFilterMeta = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  const hasAnyRotation = items.some((it) => it.rotation !== 0);
  const currentCssFilter = buildCssFilter(filter, brightness, contrast);
  const activeIsCropped = activeItem ? !isFullCrop(activeItem.crop) : false;

  return (
    <ToolWorkspace
      title="JPG to PDF"
      description="Convert images to PDF with a live output preview, interactive crop, conversion filters, rotation controls, and Portrait-first defaults."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={result ? 3 : items.length > 0 ? 2 : 1}
    >
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
        onChange={handleAddInput}
        className="hidden"
      />

      {progress.active ? (
        <div className="mx-auto max-w-xl">
          <ProgressPanel
            progress={progress}
            onCancel={() => abortRef.current?.abort()}
          />
        </div>
      ) : result ? (
        <div className="mx-auto max-w-3xl">
          <ResultPanel
            result={result}
            onProcessAnother={resetAll}
            onBack={onBack}
          />
        </div>
      ) : items.length === 0 ? (
        <DropZone
          multiple
          accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
          label="Select images to convert to PDF"
          hint="Supports JPG, PNG, WebP, BMP, and GIF. Crop, rotate, apply filters, preview live, and export as Portrait PDF."
          onFiles={addImages}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[204px_1fr_328px] xl:grid-cols-[220px_1fr_344px] lg:h-[calc(100dvh-146px)] min-h-0">
          {/* LEFT: Compact Page Queue / Filmstrip */}
          <aside className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden max-h-[210px] lg:max-h-none">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                Pages ({items.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => addInputRef.current?.click()}
                  title="Add more images"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <ImagePlus className="h-3 w-3" aria-hidden="true" />
                  Add
                </button>
                <button
                  type="button"
                  onClick={resetAll}
                  title="Clear all images"
                  className="inline-flex h-7 items-center rounded-md px-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[#DC2626] cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <ul className="flex-1 overflow-y-auto p-2 space-y-1.5 overscroll-contain">
              {items.map((item, idx) => {
                const isSelected = idx === activeIndex;
                const itemCropped = !isFullCrop(item.crop);
                return (
                  <li
                    key={item.id}
                    draggable
                    onClick={() => selectPage(idx)}
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveItem(dragIdx, idx);
                      }
                      setDragIdx(null);
                    }}
                    className={`group flex items-center gap-2 rounded-xl border p-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:border-[#60A5FA] dark:bg-[#172554]/50'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <GripVertical
                      className="h-3.5 w-3.5 shrink-0 cursor-grab text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <div className="relative h-12 w-10 shrink-0 overflow-hidden rounded border border-black/10 bg-white flex items-center justify-center">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        style={{
                          transform: `rotate(${item.rotation}deg)`,
                          filter: currentCssFilter,
                        }}
                        className="max-h-full max-w-full object-contain transition-transform duration-150"
                      />
                      <span className="absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[9px] font-bold text-white leading-tight">
                        {idx + 1}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {item.file.name}
                      </p>
                      <p className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                        {formatBytes(item.file.size)}
                        {item.rotation !== 0 ? ` · ${item.rotation}°` : ''}
                        {itemCropped ? ' · Crop' : ''}
                      </p>
                      <div className="mt-1 flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveItem(idx, idx - 1);
                          }}
                          disabled={idx === 0}
                          aria-label={`Move ${item.file.name} up`}
                          className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveItem(idx, idx + 1);
                          }}
                          disabled={idx === items.length - 1}
                          aria-label={`Move ${item.file.name} down`}
                          className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCropMode(idx);
                          }}
                          aria-label={`Crop ${item.file.name}`}
                          title="Crop image"
                          className={`flex h-5 w-5 items-center justify-center rounded cursor-pointer ${
                            itemCropped
                              ? 'text-[#2563EB] bg-[#DBEAFE] dark:bg-[#1E3A8A]/60 dark:text-[#93C5FD]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[#2563EB]'
                          }`}
                        >
                          <Crop className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            rotateItem(item.id, 90);
                          }}
                          aria-label={`Rotate ${item.file.name} right`}
                          title="Rotate 90° right"
                          className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[#2563EB] cursor-pointer"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItem(item.id);
                          }}
                          aria-label={`Remove ${item.file.name}`}
                          className="ml-auto flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[#FEE2E2] hover:text-[#DC2626] dark:hover:bg-[#7F1D1D]/40 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* CENTER: Live PDF Preview Stage OR Interactive Crop Editor */}
          <section className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {/* Stage Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectPage(Math.max(0, activeIndex - 1))}
                  disabled={activeIndex === 0}
                  aria-label="Previous page"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  Page {activeIndex + 1} of {items.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    selectPage(Math.min(items.length - 1, activeIndex + 1))
                  }
                  disabled={activeIndex === items.length - 1}
                  aria-label="Next page"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {isCropping ? (
                <div className="flex flex-wrap items-center gap-1">
                  {CROP_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyAspectPreset(p.id)}
                      className={`h-7 rounded-md border px-2 text-[11px] font-semibold cursor-pointer ${
                        cropPreset === p.id
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              ) : (
                activePageInfo && (
                  <span className="hidden sm:inline-block font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    Output: {activePageInfo.label} · {ptToMm(activePageInfo.pw)}{' '}
                    × {ptToMm(activePageInfo.ph)} mm
                  </span>
                )
              )}

              {!isCropping ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openCropMode()}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      activeIsCropped
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554]/60 dark:text-[#93C5FD]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeIsCropped ? 'Edit Crop' : 'Crop'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareOriginal((v) => !v)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      compareOriginal
                        ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#78350F]/50 dark:text-[#FDE68A]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title="Toggle between original photo and processed PDF page preview"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {compareOriginal ? 'Original' : 'Compare'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsCropping(false)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveDraftCrop}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    Apply Crop
                  </button>
                </div>
              )}
            </div>

            {/* Stage Body */}
            <div className="flex-1 min-h-[290px] lg:min-h-0 flex items-center justify-center overflow-hidden bg-[var(--bg-subtle)] p-4 sm:p-6 select-none">
              {activeItem && activeDims && activePageInfo && (
                isCropping ? (
                  /* Interactive Crop Box on the rotated + filtered image */
                  <div
                    ref={cropBoxRef}
                    onPointerMove={moveCropDrag}
                    onPointerUp={endCropDrag}
                    onPointerCancel={endCropDrag}
                    className="relative max-h-full max-w-full overflow-hidden rounded shadow-lg ring-1 ring-black/15 touch-none"
                    style={{
                      aspectRatio: `${activeDims.rotW} / ${activeDims.rotH}`,
                      height:
                        activeDims.rotH >= activeDims.rotW ? '100%' : 'auto',
                      width:
                        activeDims.rotW > activeDims.rotH ? '100%' : 'auto',
                    }}
                  >
                    <img
                      src={basePreviewUrl ?? activeItem.previewUrl}
                      alt={`Crop ${activeItem.file.name}`}
                      draggable={false}
                      style={
                        basePreviewUrl
                          ? undefined
                          : {
                              transform: `rotate(${activeItem.rotation}deg)`,
                              filter: currentCssFilter,
                            }
                      }
                      className="h-full w-full object-contain pointer-events-none"
                    />

                    {/* Darkened outer crop mask using box-shadow */}
                    <div
                      onPointerDown={(e) => startCropDrag(e, 'move')}
                      style={{
                        left: `${draftCrop.x * 100}%`,
                        top: `${draftCrop.y * 100}%`,
                        width: `${draftCrop.w * 100}%`,
                        height: `${draftCrop.h * 100}%`,
                        boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.58)',
                      }}
                      className="absolute cursor-move border-2 border-white"
                    >
                      {/* Rule-of-thirds grid */}
                      <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                        {Array.from({length: 9}).map((_, idx) => (
                          <div
                            key={idx}
                            className="border border-white/30"
                          />
                        ))}
                      </div>

                      {/* Corner handles */}
                      {(
                        [
                          {h: 'nw', cls: '-left-2 -top-2 cursor-nwse-resize'},
                          {h: 'ne', cls: '-right-2 -top-2 cursor-nesw-resize'},
                          {h: 'sw', cls: '-left-2 -bottom-2 cursor-nesw-resize'},
                          {h: 'se', cls: '-right-2 -bottom-2 cursor-nwse-resize'},
                        ] as const
                      ).map(({h, cls}) => (
                        <button
                          key={h}
                          type="button"
                          aria-label={`Resize crop ${h}`}
                          onPointerDown={(e) => startCropDrag(e, h)}
                          className={`absolute h-4 w-4 rounded-sm border-2 border-[#2563EB] bg-white shadow ${cls}`}
                        />
                      ))}

                      {/* Edge handles */}
                      {(
                        [
                          {
                            h: 'n',
                            cls: 'left-1/2 -top-1.5 -translate-x-1/2 h-3 w-7 cursor-ns-resize',
                          },
                          {
                            h: 's',
                            cls: 'left-1/2 -bottom-1.5 -translate-x-1/2 h-3 w-7 cursor-ns-resize',
                          },
                          {
                            h: 'w',
                            cls: '-left-1.5 top-1/2 -translate-y-1/2 w-3 h-7 cursor-ew-resize',
                          },
                          {
                            h: 'e',
                            cls: '-right-1.5 top-1/2 -translate-y-1/2 w-3 h-7 cursor-ew-resize',
                          },
                        ] as const
                      ).map(({h, cls}) => (
                        <button
                          key={h}
                          type="button"
                          aria-label={`Resize crop ${h}`}
                          onPointerDown={(e) => startCropDrag(e, h)}
                          className={`absolute rounded-full border border-[#2563EB] bg-white shadow ${cls}`}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <PdfPagePreviewSheet
                    srcUrl={
                      compareOriginal
                        ? activeItem.previewUrl
                        : (basePreviewUrl ?? activeItem.previewUrl)
                    }
                    fallbackRotation={
                      compareOriginal || basePreviewUrl
                        ? 0
                        : activeItem.rotation
                    }
                    fallbackFilter={
                      compareOriginal || basePreviewUrl
                        ? 'none'
                        : currentCssFilter
                    }
                    effW={activeDims.effW}
                    effH={activeDims.effH}
                    crop={activeDims.crop}
                    pageInfo={activePageInfo}
                    marginPt={marginPt}
                    bgColor={bgColor}
                    fitMode={fitMode}
                    pageSize={pageSize}
                    showMarginGuide={showMarginGuide}
                    compareOriginal={compareOriginal}
                  />
                )
              )}
            </div>

            {/* Stage Bottom Quick Bar */}
            {activeItem && activeDims && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3.5 py-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => rotateItem(activeItem.id, -90)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    -90°
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateItem(activeItem.id, 90)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <RotateCw className="h-3 w-3" aria-hidden="true" />
                    +90°
                  </button>
                  {isCropping ? (
                    <button
                      type="button"
                      onClick={resetActiveCrop}
                      className="inline-flex h-7 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Reset crop
                    </button>
                  ) : (
                    activeIsCropped && (
                      <button
                        type="button"
                        onClick={resetActiveCrop}
                        className="inline-flex h-7 items-center rounded-md px-2 font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA] cursor-pointer"
                      >
                        Reset crop
                      </button>
                    )
                  )}
                </div>

                <div className="flex items-center gap-3 text-[var(--text-muted)]">
                  {isCropping ? (
                    <span className="font-mono tabular-nums text-[var(--text-primary)] font-semibold">
                      Crop: {Math.round(draftCrop.w * 100)}% ×{' '}
                      {Math.round(draftCrop.h * 100)}%
                    </span>
                  ) : (
                    <span>
                      Filter:{' '}
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {activeFilterMeta.label}
                      </strong>
                    </span>
                  )}
                  <span className="hidden sm:inline font-mono tabular-nums">
                    {Math.round(activeDims.effW)} × {Math.round(activeDims.effH)}{' '}
                    px
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* RIGHT: Editing Controls Inspector with Always-Visible Mini Output Preview */}
          <aside className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {/* Pinned Small Live Output Preview right inside the Editing Area */}
            {activeItem && activeDims && activePageInfo && (
              <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-3 py-2.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold text-[var(--text-primary)]">
                    Output preview (Page {activeIndex + 1})
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {activePageInfo.label}
                  </span>
                </div>
                <div className="flex h-[126px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
                  <PdfPagePreviewSheet
                    srcUrl={basePreviewUrl ?? activeItem.previewUrl}
                    fallbackRotation={basePreviewUrl ? 0 : activeItem.rotation}
                    fallbackFilter={basePreviewUrl ? 'none' : currentCssFilter}
                    effW={activeDims.effW}
                    effH={activeDims.effH}
                    crop={activeDims.crop}
                    pageInfo={activePageInfo}
                    marginPt={marginPt}
                    bgColor={bgColor}
                    fitMode={fitMode}
                    pageSize={pageSize}
                    showMarginGuide={showMarginGuide}
                    compact
                  />
                </div>
              </div>
            )}

            {/* Scrollable Editing Controls */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4 overscroll-contain">
              {/* 1. Quick Crop & Rotation Row */}
              {activeItem && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Crop &amp; rotate
                    </span>
                    {(hasAnyRotation || activeIsCropped) && (
                      <button
                        type="button"
                        onClick={() => {
                          resetAllRotations();
                          resetActiveCrop();
                        }}
                        className="text-[11px] font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA] cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        isCropping ? saveDraftCrop() : openCropMode()
                      }
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        isCropping
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : activeIsCropped
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554]/60 dark:text-[#93C5FD]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {isCropping ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Apply crop
                        </>
                      ) : (
                        <>
                          <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                          {activeIsCropped ? 'Edit crop' : 'Crop image'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareOriginal((v) => !v)}
                      disabled={isCropping}
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold disabled:opacity-40 cursor-pointer ${
                        compareOriginal
                          ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#78350F]/50 dark:text-[#FDE68A]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      {compareOriginal ? 'Before' : 'Before / After'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setItemRotationExact(activeItem.id, deg)}
                        className={`h-8 rounded-lg border text-xs font-semibold tabular-nums cursor-pointer ${
                          activeItem.rotation === deg
                            ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => rotateAll(-90)}
                      className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      All -90°
                    </button>
                    <button
                      type="button"
                      onClick={() => rotateAll(90)}
                      className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3" aria-hidden="true" />
                      All +90°
                    </button>
                  </div>
                </div>
              )}

              {/* 2. Conversion Filters */}
              <div className="border-t border-[var(--border-subtle)] pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Conversion filter
                  </span>
                  {filter !== 'original' && (
                    <button
                      type="button"
                      onClick={() => setFilter('original')}
                      className="text-[11px] font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA] cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {FILTERS.map((f) => {
                    const active = filter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilter(f.id)}
                        className={`flex flex-col items-center gap-1 rounded-lg border p-1 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:border-[#60A5FA] dark:bg-[#172554]/60'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="h-8 w-full overflow-hidden rounded bg-[var(--bg-subtle)]">
                          {activeItem && (
                            <img
                              src={activeItem.previewUrl}
                              alt=""
                              aria-hidden="true"
                              style={{filter: f.cssPreview}}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <span
                          className={`truncate w-full text-center text-[10px] font-semibold ${
                            active
                              ? 'text-[#1D4ED8] dark:text-[#93C5FD]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {f.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Portrait default note + Collapsible Advanced Options */}
              <div className="border-t border-[var(--border-subtle)] pt-3.5">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  aria-expanded={showAdvanced}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2.5 text-left transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block text-xs font-bold text-[var(--text-primary)]">
                        Advanced options
                      </span>
                      <span className="block text-[10px] text-[var(--text-muted)]">
                        {pageSize === 'fit'
                          ? 'Fit image'
                          : `${PAGE_SIZES[pageSize].label} · ${
                              pageSize === 'square'
                                ? 'Square'
                                : orientation === 'portrait'
                                  ? 'Portrait default'
                                  : orientation === 'landscape'
                                    ? 'Landscape'
                                    : 'Auto'
                            }`}{' '}
                        · {marginPt}pt margin
                      </span>
                    </span>
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 p-3">
                    {/* Orientation */}
                    {pageSize !== 'fit' && pageSize !== 'square' && (
                      <div>
                        <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                          Orientation
                        </span>
                        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                          {(
                            [
                              {id: 'portrait', label: 'Portrait'},
                              {id: 'landscape', label: 'Landscape'},
                              {id: 'auto', label: 'Auto'},
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setOrientation(opt.id)}
                              className={`h-8 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                orientation === opt.id
                                  ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Page Size */}
                    <div>
                      <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Page size
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {(
                          [
                            {id: 'a4', label: 'A4'},
                            {id: 'letter', label: 'Letter'},
                            {id: 'legal', label: 'Legal'},
                            {id: 'a5', label: 'A5'},
                            {id: 'square', label: 'Square'},
                            {id: 'fit', label: 'Fit image'},
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPageSize(opt.id)}
                            className={`h-8 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              pageSize === opt.id
                                ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#93C5FD]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Image Fit Mode */}
                    {pageSize !== 'fit' && (
                      <div>
                        <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                          Image fit
                        </span>
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                          {(
                            [
                              {id: 'contain', label: 'Contain (no crop)'},
                              {id: 'cover', label: 'Fill & Crop'},
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setFitMode(opt.id)}
                              className={`h-8 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                fitMode === opt.id
                                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#93C5FD]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Margin */}
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          Margin
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {marginPt} pt
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-4 gap-1">
                        {MARGIN_PRESETS.map((m) => (
                          <button
                            key={m.label}
                            type="button"
                            onClick={() => setMarginPt(m.pt)}
                            className={`h-7 rounded-md border text-[10px] font-semibold cursor-pointer ${
                              marginPt === m.pt
                                ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#93C5FD]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={96}
                        step={4}
                        value={marginPt}
                        onChange={(e) => setMarginPt(Number(e.target.value))}
                        className="mt-2 w-full accent-[#2563EB]"
                      />
                      <label className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showMarginGuide}
                          onChange={(e) => setShowMarginGuide(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                        />
                        Show margin guide in preview
                      </label>
                    </div>

                    {/* Page Background */}
                    <div>
                      <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Page background
                      </span>
                      <div className="mt-1.5 flex items-center gap-2">
                        {BG_PRESETS.map((p) => (
                          <button
                            key={p.hex}
                            type="button"
                            onClick={() => setBgColor(p.hex)}
                            title={p.label}
                            aria-label={`Background ${p.label}`}
                            style={{backgroundColor: p.hex}}
                            className={`h-7 w-7 rounded-full border transition-transform cursor-pointer ${
                              bgColor.toUpperCase() === p.hex
                                ? 'scale-110 ring-2 ring-[#2563EB] border-white'
                                : 'border-black/20'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                          aria-label="Custom background color"
                          className="h-7 w-9 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0"
                        />
                      </div>
                    </div>

                    {/* Fine-tune Brightness & Contrast */}
                    <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Fine-tune tone
                        </span>
                        {(brightness !== 100 || contrast !== 100) && (
                          <button
                            type="button"
                            onClick={() => {
                              setBrightness(100);
                              setContrast(100);
                            }}
                            className="text-[10px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px]">
                          <span className="text-[var(--text-muted)]">
                            Brightness
                          </span>
                          <span className="font-mono tabular-nums text-[var(--text-primary)]">
                            {brightness}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={150}
                          value={brightness}
                          onChange={(e) => setBrightness(Number(e.target.value))}
                          className="mt-1 w-full accent-[#2563EB]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px]">
                          <span className="text-[var(--text-muted)]">
                            Contrast
                          </span>
                          <span className="font-mono tabular-nums text-[var(--text-primary)]">
                            {contrast}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={160}
                          value={contrast}
                          onChange={(e) => setContrast(Number(e.target.value))}
                          className="mt-1 w-full accent-[#2563EB]"
                        />
                      </div>
                    </div>

                    {/* Compression & Resolution */}
                    <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                      <label className="flex items-center gap-2 text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={compress}
                          onChange={(e) => setCompress(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-[#2563EB]"
                        />
                        <span>Compress images (JPEG)</span>
                      </label>
                      {compress && (
                        <div>
                          <div className="flex justify-between text-[10px]">
                            <span className="text-[var(--text-muted)]">
                              JPEG quality
                            </span>
                            <span className="font-mono tabular-nums text-[var(--text-primary)]">
                              {quality}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={40}
                            max={95}
                            value={quality}
                            onChange={(e) => setQuality(Number(e.target.value))}
                            className="mt-1 w-full accent-[#2563EB]"
                          />
                        </div>
                      )}
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">
                          Max resolution
                        </span>
                        <div className="mt-1 grid grid-cols-3 gap-1">
                          {(
                            [
                              {id: 'original', label: 'Original'},
                              {id: '2400', label: 'Print'},
                              {id: '1600', label: 'Web'},
                            ] as const
                          ).map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setMaxRes(r.id)}
                              className={`h-7 rounded-md border text-[10px] font-semibold cursor-pointer ${
                                maxRes === r.id
                                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#93C5FD]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Custom File Name */}
                    <div className="border-t border-[var(--border-subtle)] pt-3">
                      <label
                        htmlFor="jpg-pdf-filename"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                      >
                        Output file name (optional)
                      </label>
                      <input
                        id="jpg-pdf-filename"
                        type="text"
                        value={customFileName}
                        onChange={(e) => setCustomFileName(e.target.value)}
                        placeholder={
                          items[0]
                            ? withFileSuffix(
                                items[0].file.name,
                                '_images',
                                '.pdf',
                              )
                            : 'images.pdf'
                        }
                        className="mt-1 h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Export Footer */}
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <button
                type="button"
                disabled={items.length === 0 || progress.active}
                onClick={handleConvert}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#1D4ED8] disabled:opacity-40 cursor-pointer"
              >
                <FileImage className="h-4 w-4" aria-hidden="true" />
                <span>Create {items.length}-page PDF</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </ToolWorkspace>
  );
}

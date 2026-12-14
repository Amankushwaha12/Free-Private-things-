import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  LayoutPanelLeft,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  canvasToBlob,
  canvasToBytes,
  loadImageFromFile,
} from '../../lib/canvasHelpers';
import {
  checkAborted,
  downloadBlob,
  pdfBytesToBlob,
  yieldToMain,
} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

interface CollagePhoto {
  id: string;
  file: File;
  previewUrl: string;
  rotation: number; // 0 | 90 | 180 | 270
  naturalWidth: number;
  naturalHeight: number;
}

interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CollageTemplate {
  id: string;
  label: string;
  slots: SlotRect[];
}

type CollageStyleId =
  | 'clean'
  | 'polaroid'
  | 'scrapbook'
  | 'gallery'
  | 'filmstrip'
  | 'editorial';

type PhotoFilterId = 'none' | 'warm' | 'bw' | 'vintage' | 'vivid';

interface CollageStylePreset {
  id: CollageStyleId;
  label: string;
  description: string;
  bgColor: string;
  gapPt: number;
  marginPt: number;
  radiusPt: number;
  borderPt: number;
  shadow: boolean;
  tilt: boolean;
  polaroidChin: boolean;
  filmSprockets: boolean;
}

const COLLAGE_STYLES: CollageStylePreset[] = [
  {
    id: 'clean',
    label: 'Clean Grid',
    description: 'Modern rounded cards',
    bgColor: '#FFFFFF',
    gapPt: 10,
    marginPt: 24,
    radiusPt: 8,
    borderPt: 0,
    shadow: false,
    tilt: false,
    polaroidChin: false,
    filmSprockets: false,
  },
  {
    id: 'polaroid',
    label: 'Polaroid',
    description: 'Classic instant prints',
    bgColor: '#F1F5F9',
    gapPt: 18,
    marginPt: 28,
    radiusPt: 2,
    borderPt: 8,
    shadow: true,
    tilt: true,
    polaroidChin: true,
    filmSprockets: false,
  },
  {
    id: 'scrapbook',
    label: 'Scrapbook',
    description: 'Warm tilted paper frames',
    bgColor: '#FAF7F2',
    gapPt: 16,
    marginPt: 28,
    radiusPt: 4,
    borderPt: 6,
    shadow: true,
    tilt: true,
    polaroidChin: false,
    filmSprockets: false,
  },
  {
    id: 'gallery',
    label: 'Gallery Mat',
    description: 'Museum framed border',
    bgColor: '#FFFFFF',
    gapPt: 16,
    marginPt: 36,
    radiusPt: 0,
    borderPt: 5,
    shadow: false,
    tilt: false,
    polaroidChin: false,
    filmSprockets: false,
  },
  {
    id: 'filmstrip',
    label: 'Filmstrip',
    description: 'Dark cinema roll',
    bgColor: '#09090B',
    gapPt: 12,
    marginPt: 32,
    radiusPt: 2,
    borderPt: 3,
    shadow: false,
    tilt: false,
    polaroidChin: false,
    filmSprockets: true,
  },
  {
    id: 'editorial',
    label: 'Magazine',
    description: 'Bold full-bleed spread',
    bgColor: '#FFFFFF',
    gapPt: 4,
    marginPt: 12,
    radiusPt: 0,
    borderPt: 0,
    shadow: false,
    tilt: false,
    polaroidChin: false,
    filmSprockets: false,
  },
];

const PHOTO_FILTERS: Array<{
  id: PhotoFilterId;
  label: string;
  css: string;
}> = [
  {id: 'none', label: 'Original', css: 'none'},
  {id: 'warm', label: 'Warm', css: 'sepia(0.22) saturate(1.18) brightness(1.03)'},
  {id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.12)'},
  {id: 'vintage', label: 'Vintage', css: 'sepia(0.38) contrast(0.95) brightness(1.04)'},
  {id: 'vivid', label: 'Vivid', css: 'saturate(1.32) contrast(1.08)'},
];

const COLLAGE_TEMPLATES: CollageTemplate[] = [
  {
    id: '2-horiz',
    label: '2 Side',
    slots: [
      {x: 0, y: 0, w: 0.5, h: 1},
      {x: 0.5, y: 0, w: 0.5, h: 1},
    ],
  },
  {
    id: '2-vert',
    label: '2 Stack',
    slots: [
      {x: 0, y: 0, w: 1, h: 0.5},
      {x: 0, y: 0.5, w: 1, h: 0.5},
    ],
  },
  {
    id: '3-top',
    label: '3 Hero Top',
    slots: [
      {x: 0, y: 0, w: 1, h: 0.56},
      {x: 0, y: 0.56, w: 0.5, h: 0.44},
      {x: 0.5, y: 0.56, w: 0.5, h: 0.44},
    ],
  },
  {
    id: '3-left',
    label: '3 Hero Left',
    slots: [
      {x: 0, y: 0, w: 0.56, h: 1},
      {x: 0.56, y: 0, w: 0.44, h: 0.5},
      {x: 0.56, y: 0.5, w: 0.44, h: 0.5},
    ],
  },
  {
    id: '4-grid',
    label: '2×2 Grid',
    slots: [
      {x: 0, y: 0, w: 0.5, h: 0.5},
      {x: 0.5, y: 0, w: 0.5, h: 0.5},
      {x: 0, y: 0.5, w: 0.5, h: 0.5},
      {x: 0.5, y: 0.5, w: 0.5, h: 0.5},
    ],
  },
  {
    id: '4-mosaic',
    label: '4 Mosaic',
    slots: [
      {x: 0, y: 0, w: 0.62, h: 0.58},
      {x: 0.62, y: 0, w: 0.38, h: 0.58},
      {x: 0, y: 0.58, w: 0.38, h: 0.42},
      {x: 0.38, y: 0.58, w: 0.62, h: 0.42},
    ],
  },
  {
    id: '4-strips',
    label: '4 Strips',
    slots: [
      {x: 0, y: 0, w: 0.25, h: 1},
      {x: 0.25, y: 0, w: 0.25, h: 1},
      {x: 0.5, y: 0, w: 0.25, h: 1},
      {x: 0.75, y: 0, w: 0.25, h: 1},
    ],
  },
  {
    id: '5-feature',
    label: '5 Feature',
    slots: [
      {x: 0, y: 0, w: 1, h: 0.44},
      {x: 0, y: 0.44, w: 0.5, h: 0.28},
      {x: 0.5, y: 0.44, w: 0.5, h: 0.28},
      {x: 0, y: 0.72, w: 0.5, h: 0.28},
      {x: 0.5, y: 0.72, w: 0.5, h: 0.28},
    ],
  },
  {
    id: '6-grid',
    label: '2×3 Sheet',
    slots: [
      {x: 0, y: 0, w: 0.5, h: 1 / 3},
      {x: 0.5, y: 0, w: 0.5, h: 1 / 3},
      {x: 0, y: 1 / 3, w: 0.5, h: 1 / 3},
      {x: 0.5, y: 1 / 3, w: 0.5, h: 1 / 3},
      {x: 0, y: 2 / 3, w: 0.5, h: 1 / 3},
      {x: 0.5, y: 2 / 3, w: 0.5, h: 1 / 3},
    ],
  },
  {
    id: '9-grid',
    label: '3×3 Sheet',
    slots: Array.from({length: 9}, (_, idx) => ({
      x: (idx % 3) / 3,
      y: Math.floor(idx / 3) / 3,
      w: 1 / 3,
      h: 1 / 3,
    })),
  },
];

type PageSizeId = 'a4' | 'letter' | 'square';
type OrientationId = 'portrait' | 'landscape';
type FitMode = 'cover' | 'contain';

const PAGE_POINTS: Record<PageSizeId, {w: number; h: number; label: string}> = {
  a4: {w: 595.28, h: 841.89, label: 'A4'},
  letter: {w: 612, h: 792, label: 'Letter'},
  square: {w: 612, h: 612, label: 'Square'},
};

const BG_SWATCHES = [
  {hex: '#FFFFFF', label: 'White'},
  {hex: '#FAF7F2', label: 'Warm Cream'},
  {hex: '#F1F5F9', label: 'Soft Slate'},
  {hex: '#1E293B', label: 'Midnight'},
  {hex: '#09090B', label: 'Jet Black'},
];

const TILT_PATTERN_DEG = [-2.2, 1.9, 1.6, -2.0, -1.4, 2.3, 1.5, -1.8, 2.1];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(Math.max(0, r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getPageDimensionsPt(
  pageSize: PageSizeId,
  orientation: OrientationId,
): {w: number; h: number} {
  const base = PAGE_POINTS[pageSize];
  if (pageSize === 'square') return {w: base.w, h: base.h};
  return orientation === 'landscape'
    ? {w: base.h, h: base.w}
    : {w: base.w, h: base.h};
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

async function renderCollagePageToCanvas(options: {
  photos: CollagePhoto[];
  template: CollageTemplate;
  stylePreset: CollageStylePreset;
  photoFilterCss: string;
  pageWidthPt: number;
  pageHeightPt: number;
  dpi: number;
  marginPt: number;
  gapPt: number;
  radiusPt: number;
  borderPt: number;
  enableShadow: boolean;
  enableTilt: boolean;
  bgColor: string;
  fitMode: FitMode;
  titleText: string;
  showCaptions: boolean;
  pageIndex: number;
}): Promise<HTMLCanvasElement> {
  const {
    photos,
    template,
    stylePreset,
    photoFilterCss,
    pageWidthPt,
    pageHeightPt,
    dpi,
    marginPt,
    gapPt,
    radiusPt,
    borderPt,
    enableShadow,
    enableTilt,
    bgColor,
    fitMode,
    titleText,
    showCaptions,
    pageIndex,
  } = options;

  const scale = dpi / 72;
  const widthPx = Math.max(1, Math.round(pageWidthPt * scale));
  const heightPx = Math.max(1, Math.round(pageHeightPt * scale));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, widthPx, heightPx);

  const isDarkBg = bgColor === '#1E293B' || bgColor === '#09090B';
  const textColor = isDarkBg ? '#F8FAFC' : '#0F172A';
  const mutedTextColor = isDarkBg ? '#CBD5E1' : '#475569';
  const cellBgColor = isDarkBg ? '#0F172A' : '#F8FAFC';

  // Filmstrip decorative sprocket holes on left & right margins
  if (stylePreset.filmSprockets) {
    const holeW = Math.round(8 * scale);
    const holeH = Math.round(12 * scale);
    const step = Math.round(24 * scale);
    const leftX = Math.round(8 * scale);
    const rightX = widthPx - leftX - holeW;
    ctx.fillStyle = '#27272A';
    for (let y = Math.round(16 * scale); y < heightPx - holeH; y += step) {
      drawRoundedRectPath(ctx, leftX, y, holeW, holeH, Math.round(2 * scale));
      ctx.fill();
      drawRoundedRectPath(ctx, rightX, y, holeW, holeH, Math.round(2 * scale));
      ctx.fill();
    }
  }

  const marginPx = marginPt * scale;
  const gapPx = gapPt * scale;
  const radiusPx = radiusPt * scale;
  const borderPx = borderPt * scale;

  let topOffsetPx = marginPx;
  const trimmedTitle = titleText.trim();
  if (trimmedTitle && pageIndex === 0) {
    const titleSizePx = Math.round(20 * scale);
    ctx.font = `700 ${titleSizePx}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(trimmedTitle, widthPx / 2, topOffsetPx, widthPx - marginPx * 2);
    topOffsetPx += titleSizePx + Math.round(14 * scale);
  }

  const areaX = marginPx;
  const areaY = topOffsetPx;
  const areaW = Math.max(10, widthPx - marginPx * 2);
  const areaH = Math.max(10, heightPx - topOffsetPx - marginPx);

  for (let i = 0; i < template.slots.length; i++) {
    const photo = photos[i];
    if (!photo) continue;

    const slot = template.slots[i];
    const halfGap = gapPx / 2;
    const leftInset = slot.x > 0.001 ? halfGap : 0;
    const rightInset = slot.x + slot.w < 0.999 ? halfGap : 0;
    const topInset = slot.y > 0.001 ? halfGap : 0;
    const bottomInset = slot.y + slot.h < 0.999 ? halfGap : 0;

    const rawCellX = areaX + slot.x * areaW + leftInset;
    const rawCellY = areaY + slot.y * areaH + topInset;
    const rawCellW = Math.max(16, slot.w * areaW - leftInset - rightInset);
    const rawCellH = Math.max(16, slot.h * areaH - topInset - bottomInset);

    // Slight shrink when tilted so rotated card corners stay clean inside slot
    const tiltDeg = enableTilt
      ? TILT_PATTERN_DEG[i % TILT_PATTERN_DEG.length]
      : 0;
    const cardScale = enableTilt ? 0.94 : 1;
    const cardW = rawCellW * cardScale;
    const cardH = rawCellH * cardScale;
    const cardCx = rawCellX + rawCellW / 2;
    const cardCy = rawCellY + rawCellH / 2;

    const polaroidExtraBottom = stylePreset.polaroidChin
      ? Math.max(Math.round(20 * scale), Math.round(cardH * 0.14))
      : 0;
    const captionH =
      showCaptions && !stylePreset.polaroidChin ? Math.round(18 * scale) : 0;

    const img = await loadImageFromFile(photo.file);
    const rotRad = ((photo.rotation % 360) * Math.PI) / 180;
    const isRotated90 = photo.rotation % 180 !== 0;
    const effW = isRotated90 ? img.naturalHeight : img.naturalWidth;
    const effH = isRotated90 ? img.naturalWidth : img.naturalHeight;

    ctx.save();
    ctx.translate(cardCx, cardCy);
    if (tiltDeg !== 0) {
      ctx.rotate((tiltDeg * Math.PI) / 180);
    }

    const x0 = -cardW / 2;
    const y0 = -cardH / 2;

    // Optional soft drop shadow under the card
    if (enableShadow) {
      ctx.save();
      ctx.shadowColor = isDarkBg
        ? 'rgba(0,0,0,0.55)'
        : 'rgba(15,23,42,0.18)';
      ctx.shadowBlur = Math.round(14 * scale);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(5 * scale);
      ctx.fillStyle =
        borderPx > 0 || stylePreset.polaroidChin
          ? stylePreset.id === 'filmstrip'
            ? '#18181B'
            : '#FFFFFF'
          : cellBgColor;
      drawRoundedRectPath(ctx, x0, y0, cardW, cardH, radiusPx);
      ctx.fill();
      ctx.restore();
    }

    // Frame background (for Polaroid, Scrapbook, Gallery Mat, Filmstrip, or custom border)
    const hasFrame = borderPx > 0 || stylePreset.polaroidChin;
    if (hasFrame) {
      ctx.fillStyle =
        stylePreset.id === 'filmstrip' ? '#18181B' : '#FFFFFF';
      drawRoundedRectPath(ctx, x0, y0, cardW, cardH, radiusPx);
      ctx.fill();

      if (stylePreset.id === 'gallery' || (stylePreset.id === 'polaroid' && !isDarkBg)) {
        ctx.strokeStyle = 'rgba(15,23,42,0.12)';
        ctx.lineWidth = Math.max(1, Math.round(0.8 * scale));
        ctx.stroke();
      }
    }

    const innerX = x0 + borderPx;
    const innerY = y0 + borderPx;
    const innerW = Math.max(8, cardW - borderPx * 2);
    const innerH = Math.max(
      8,
      cardH - borderPx * 2 - polaroidExtraBottom - captionH,
    );
    const innerRadius = Math.max(0, radiusPx - borderPx * 0.4);

    ctx.save();
    drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, innerRadius);
    ctx.clip();

    ctx.fillStyle = cellBgColor;
    ctx.fillRect(innerX, innerY, innerW, innerH);

    const drawRatio =
      fitMode === 'cover'
        ? Math.max(innerW / Math.max(1, effW), innerH / Math.max(1, effH))
        : Math.min(innerW / Math.max(1, effW), innerH / Math.max(1, effH));

    const drawW = img.naturalWidth * drawRatio;
    const drawH = img.naturalHeight * drawRatio;

    ctx.translate(innerX + innerW / 2, innerY + innerH / 2);
    ctx.rotate(rotRad);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (photoFilterCss !== 'none' && 'filter' in ctx) {
      ctx.filter = photoFilterCss;
    }
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // Captions (either in Polaroid bottom chin or below the photo)
    if (showCaptions) {
      const capSize = Math.max(9, Math.round(9.5 * scale));
      ctx.font = stylePreset.polaroidChin
        ? `600 ${Math.round(10.5 * scale)}px "Caveat", cursive, system-ui, sans-serif`
        : `500 ${capSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = stylePreset.polaroidChin ? '#334155' : mutedTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const capY = stylePreset.polaroidChin
        ? innerY + innerH + (polaroidExtraBottom + borderPx) / 2
        : innerY + innerH + captionH / 2;
      ctx.fillText(stripExtension(photo.file.name), 0, capY, innerW - 6);
    }

    ctx.restore();
  }

  return canvas;
}

export function CollageToPdfTool({onBack}: ToolProps) {
  const [photos, setPhotos] = useState<CollagePhoto[]>([]);
  const [styleId, setStyleId] = useState<CollageStyleId>('clean');
  const [filterId, setFilterId] = useState<PhotoFilterId>('none');
  const [templateId, setTemplateId] = useState<string>('4-grid');
  const [pageSize, setPageSize] = useState<PageSizeId>('a4');
  const [orientation, setOrientation] = useState<OrientationId>('portrait');
  const [fitMode, setFitMode] = useState<FitMode>('cover');
  const [gapPt, setGapPt] = useState<number>(10);
  const [marginPt, setMarginPt] = useState<number>(24);
  const [radiusPt, setRadiusPt] = useState<number>(8);
  const [borderPt, setBorderPt] = useState<number>(0);
  const [enableShadow, setEnableShadow] = useState<boolean>(false);
  const [enableTilt, setEnableTilt] = useState<boolean>(false);
  const [bgColor, setBgColor] = useState<string>('#FFFFFF');
  const [titleText, setTitleText] = useState<string>('');
  const [showCaptions, setShowCaptions] = useState<boolean>(false);
  const [dpi, setDpi] = useState<150 | 300>(150);
  const [inspectorTab, setInspectorTab] = useState<'style' | 'layout' | 'page'>(
    'style',
  );
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [dragGlobalIdx, setDragGlobalIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });

  const addInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<CollagePhoto[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  const stylePreset = useMemo(
    () =>
      COLLAGE_STYLES.find((s) => s.id === styleId) ?? COLLAGE_STYLES[0],
    [styleId],
  );

  const activeFilter = useMemo(
    () => PHOTO_FILTERS.find((f) => f.id === filterId) ?? PHOTO_FILTERS[0],
    [filterId],
  );

  const applyStylePreset = (preset: CollageStylePreset) => {
    setStyleId(preset.id);
    setBgColor(preset.bgColor);
    setGapPt(preset.gapPt);
    setMarginPt(preset.marginPt);
    setRadiusPt(preset.radiusPt);
    setBorderPt(preset.borderPt);
    setEnableShadow(preset.shadow);
    setEnableTilt(preset.tilt);
    if (preset.polaroidChin) {
      setShowCaptions(true);
    }
  };

  const template = useMemo(
    () =>
      COLLAGE_TEMPLATES.find((t) => t.id === templateId) ??
      COLLAGE_TEMPLATES[4],
    [templateId],
  );

  const slotsPerPage = template.slots.length;
  const totalPages = Math.max(1, Math.ceil(photos.length / slotsPerPage));

  useEffect(() => {
    if (currentPage >= totalPages) {
      setCurrentPage(Math.max(0, totalPages - 1));
    }
  }, [currentPage, totalPages]);

  const pageDims = useMemo(
    () => getPageDimensionsPt(pageSize, orientation),
    [pageSize, orientation],
  );

  const addPhotos = useCallback(async (files: File[]) => {
    setError(null);
    setResult(null);
    const added: CollagePhoto[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      const isImg =
        file.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name);
      if (!isImg) {
        rejected.push(file.name);
        continue;
      }
      try {
        const img = await loadImageFromFile(file);
        added.push({
          id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          rotation: 0,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
        });
      } catch {
        rejected.push(file.name);
      }
    }

    if (added.length > 0) {
      setPhotos((prev) => {
        const next = [...prev, ...added];
        if (prev.length === 0) {
          if (next.length === 2) setTemplateId('2-horiz');
          else if (next.length === 3) setTemplateId('3-top');
          else if (next.length === 4) setTemplateId('4-grid');
          else if (next.length === 5) setTemplateId('5-feature');
          else if (next.length === 6) setTemplateId('6-grid');
          else if (next.length >= 7) setTemplateId('9-grid');
        }
        return next;
      });
    }

    if (rejected.length > 0) {
      setError(`Skipped unsupported files: ${rejected.join(', ')}`);
    }
  }, []);

  const handleAddInput = (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) void addPhotos(list);
    e.target.value = '';
  };

  const rotatePhoto = (globalIdx: number) => {
    setPhotos((prev) =>
      prev.map((p, i) =>
        i === globalIdx ? {...p, rotation: (p.rotation + 90) % 360} : p,
      ),
    );
  };

  const removePhoto = (globalIdx: number) => {
    setPhotos((prev) => {
      const target = prev[globalIdx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== globalIdx);
    });
  };

  const swapPhotos = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= photos.length ||
      toIdx >= photos.length
    ) {
      return;
    }
    setPhotos((prev) => {
      const next = [...prev];
      const temp = next[fromIdx];
      next[fromIdx] = next[toIdx];
      next[toIdx] = temp;
      return next;
    });
  };

  const shufflePhotos = () => {
    if (photos.length < 2) return;
    setPhotos((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
  };

  const resetAll = () => {
    abortRef.current?.abort();
    for (const p of photos) URL.revokeObjectURL(p.previewUrl);
    setPhotos([]);
    setResult(null);
    setError(null);
    setCurrentPage(0);
    setProgress({active: false, percent: 0, label: ''});
  };

  const handleSaveCurrentPng = async () => {
    const startIdx = currentPage * slotsPerPage;
    const pagePhotos = photos.slice(startIdx, startIdx + slotsPerPage);
    if (pagePhotos.length === 0) return;

    setError(null);
    try {
      const canvas = await renderCollagePageToCanvas({
        photos: pagePhotos,
        template,
        stylePreset,
        photoFilterCss: activeFilter.css,
        pageWidthPt: pageDims.w,
        pageHeightPt: pageDims.h,
        dpi,
        marginPt,
        gapPt,
        radiusPt,
        borderPt,
        enableShadow,
        enableTilt,
        bgColor,
        fitMode,
        titleText,
        showCaptions,
        pageIndex: currentPage,
      });
      const blob = await canvasToBlob(canvas, 'image/png', 0.95);
      canvas.width = 0;
      canvas.height = 0;
      downloadBlob(blob, `photo-collage-page-${currentPage + 1}.png`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not export collage PNG.',
      );
    }
  };

  const handleCreatePdf = async () => {
    if (photos.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setResult(null);
    setProgress({
      active: true,
      percent: 5,
      label: 'Preparing collage pages...',
    });

    try {
      const outPdf = await PDFDocument.create();

      for (let p = 0; p < totalPages; p++) {
        checkAborted(controller.signal);
        setProgress({
          active: true,
          percent: Math.round(((p + 0.3) / totalPages) * 88),
          label: `Rendering ${stylePreset.label} page ${p + 1} of ${totalPages}...`,
        });

        const pagePhotos = photos.slice(
          p * slotsPerPage,
          (p + 1) * slotsPerPage,
        );
        const canvas = await renderCollagePageToCanvas({
          photos: pagePhotos,
          template,
          stylePreset,
          photoFilterCss: activeFilter.css,
          pageWidthPt: pageDims.w,
          pageHeightPt: pageDims.h,
          dpi,
          marginPt,
          gapPt,
          radiusPt,
          borderPt,
          enableShadow,
          enableTilt,
          bgColor,
          fitMode,
          titleText,
          showCaptions,
          pageIndex: p,
        });

        checkAborted(controller.signal);
        const jpgBytes = await canvasToBytes(canvas, 'image/jpeg', 0.92);
        canvas.width = 0;
        canvas.height = 0;

        const embedded = await outPdf.embedJpg(jpgBytes);
        const page = outPdf.addPage([pageDims.w, pageDims.h]);
        page.drawImage(embedded, {
          x: 0,
          y: 0,
          width: pageDims.w,
          height: pageDims.h,
        });

        await yieldToMain();
      }

      setProgress({active: true, percent: 94, label: 'Saving collage PDF...'});
      const pdfBytes = await outPdf.save({useObjectStreams: true});
      const blob = pdfBytesToBlob(pdfBytes);

      const safeTitle = titleText
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const fileName = `${safeTitle || `photo-collage-${stylePreset.id}`}.pdf`;

      setResult({
        blob,
        fileName,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} · ${stylePreset.label} style · ${totalPages} ${totalPages === 1 ? 'page' : 'pages'} (${PAGE_POINTS[pageSize].label}, ${dpi} DPI)`,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not generate the collage PDF.',
        );
      }
    } finally {
      setProgress({active: false, percent: 0, label: ''});
      abortRef.current = null;
    }
  };

  const pageStartIdx = currentPage * slotsPerPage;
  const isDarkBg = bgColor === '#1E293B' || bgColor === '#09090B';
  const aspectRatio = pageDims.w / pageDims.h;
  const activeStep: 1 | 2 | 3 = result ? 3 : photos.length > 0 ? 2 : 1;

  return (
    <ToolWorkspace
      title="Photo Collage to PDF"
      description="Create styled Polaroid, Scrapbook, Filmstrip, or Grid photo collages and export to PDF."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={activeStep}
      actions={
        photos.length > 0 && !result ? (
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        ) : undefined
      }
    >
      <input
        ref={addInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleAddInput}
        className="sr-only"
        aria-label="Add photos to collage"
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
      ) : photos.length === 0 ? (
        <DropZone
          accept="image/*"
          multiple
          label="Pick photos for your collage"
          hint="Select 2 or more JPG, PNG, or WebP photos — then pick Polaroid, Scrapbook, Filmstrip, or Grid styles"
          onFiles={(files) => void addPhotos(files)}
        />
      ) : (
        /* Interactive Split Collage Studio — fits cleanly inside locked viewport */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_350px] lg:h-[calc(100dvh-146px)] min-h-0">
          {/* LEFT: Live Interactive Collage Sheet Preview */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            {/* Stage toolbar */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#059669] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add photos</span>
                </button>
                <button
                  type="button"
                  onClick={shufflePhotos}
                  disabled={photos.length < 2}
                  title="Shuffle photo order"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-45 cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {photos.length} {photos.length === 1 ? 'photo' : 'photos'} ·{' '}
                  {stylePreset.label}
                </span>
              </div>

              {/* Multi-page pagination */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                  disabled={currentPage === 0}
                  aria-label="Previous collage page"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)] px-1">
                  Page {currentPage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages - 1, p + 1))
                  }
                  disabled={currentPage >= totalPages - 1}
                  aria-label="Next collage page"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Live Proportioned Collage Canvas Frame */}
            <div className="flex flex-1 min-h-[340px] items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-subtle)]/80 p-3">
              <div
                style={{
                  aspectRatio: `${aspectRatio}`,
                  backgroundColor: bgColor,
                  padding: `${Math.round(marginPt * 0.45)}px`,
                }}
                className="relative flex h-full max-h-full max-w-full flex-col rounded-lg border border-black/10 shadow-xl transition-all overflow-hidden"
              >
                {/* Decorative filmstrip sprocket bars in live preview */}
                {stylePreset.filmSprockets && (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-2 left-1.5 flex w-2 flex-col justify-between opacity-75"
                    >
                      {Array.from({length: 12}).map((_, idx) => (
                        <span
                          key={idx}
                          className="h-2.5 w-full rounded-[1px] bg-zinc-700"
                        />
                      ))}
                    </div>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-2 right-1.5 flex w-2 flex-col justify-between opacity-75"
                    >
                      {Array.from({length: 12}).map((_, idx) => (
                        <span
                          key={idx}
                          className="h-2.5 w-full rounded-[1px] bg-zinc-700"
                        />
                      ))}
                    </div>
                  </>
                )}

                {titleText.trim() && currentPage === 0 && (
                  <p
                    className={`mb-2 truncate text-center text-sm font-bold ${
                      isDarkBg ? 'text-white' : 'text-[#0F172A]'
                    }`}
                  >
                    {titleText.trim()}
                  </p>
                )}

                <div className="relative flex-1 w-full">
                  {template.slots.map((slot, slotIdx) => {
                    const globalIdx = pageStartIdx + slotIdx;
                    const photo = photos[globalIdx];
                    const halfGap = Math.round(gapPt * 0.45) / 2;
                    const tiltDeg = enableTilt
                      ? TILT_PATTERN_DEG[slotIdx % TILT_PATTERN_DEG.length]
                      : 0;
                    const framePad = Math.round(borderPt * 0.55);

                    const style: React.CSSProperties = {
                      left: `${slot.x * 100}%`,
                      top: `${slot.y * 100}%`,
                      width: `${slot.w * 100}%`,
                      height: `${slot.h * 100}%`,
                      paddingLeft: slot.x > 0.001 ? `${halfGap}px` : 0,
                      paddingRight:
                        slot.x + slot.w < 0.999 ? `${halfGap}px` : 0,
                      paddingTop: slot.y > 0.001 ? `${halfGap}px` : 0,
                      paddingBottom:
                        slot.y + slot.h < 0.999 ? `${halfGap}px` : 0,
                    };

                    return (
                      <div
                        key={`slot-${slotIdx}`}
                        style={style}
                        onDragOver={(e: DragEvent<HTMLDivElement>) => {
                          if (photo) e.preventDefault();
                        }}
                        onDrop={(e: DragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          if (dragGlobalIdx !== null && photo) {
                            swapPhotos(dragGlobalIdx, globalIdx);
                          }
                          setDragGlobalIdx(null);
                        }}
                        className="absolute"
                      >
                        {photo ? (
                          <div
                            draggable
                            onDragStart={() => setDragGlobalIdx(globalIdx)}
                            onDragEnd={() => setDragGlobalIdx(null)}
                            style={{
                              transform: enableTilt
                                ? `scale(0.94) rotate(${tiltDeg}deg)`
                                : undefined,
                              padding:
                                framePad > 0 || stylePreset.polaroidChin
                                  ? `${framePad}px ${framePad}px ${
                                      stylePreset.polaroidChin
                                        ? Math.max(framePad + 14, 18)
                                        : framePad
                                    }px ${framePad}px`
                                  : undefined,
                              borderRadius: `${Math.round(radiusPt * 0.6)}px`,
                              backgroundColor:
                                framePad > 0 || stylePreset.polaroidChin
                                  ? stylePreset.id === 'filmstrip'
                                    ? '#18181B'
                                    : '#FFFFFF'
                                  : undefined,
                            }}
                            className={`group relative flex h-full w-full flex-col transition-all cursor-grab active:cursor-grabbing ${
                              enableShadow ? 'shadow-md' : ''
                            } ${
                              stylePreset.id === 'gallery' ||
                              (stylePreset.id === 'polaroid' && !isDarkBg)
                                ? 'ring-1 ring-slate-900/10'
                                : ''
                            }`}
                          >
                            <div
                              style={{
                                borderRadius: `${Math.max(
                                  0,
                                  Math.round((radiusPt - borderPt * 0.4) * 0.6),
                                )}px`,
                              }}
                              className={`relative flex-1 overflow-hidden ${
                                isDarkBg ? 'bg-[#0F172A]' : 'bg-[#F1F5F9]'
                              }`}
                            >
                              <img
                                src={photo.previewUrl}
                                alt={photo.file.name}
                                draggable={false}
                                style={{
                                  transform: photo.rotation
                                    ? `rotate(${photo.rotation}deg)`
                                    : undefined,
                                  filter:
                                    activeFilter.css !== 'none'
                                      ? activeFilter.css
                                      : undefined,
                                }}
                                className={`h-full w-full transition-transform ${
                                  fitMode === 'cover'
                                    ? 'object-cover'
                                    : 'object-contain'
                                }`}
                              />

                              {/* Hover slot actions */}
                              <div className="absolute right-1.5 top-1.5 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => rotatePhoto(globalIdx)}
                                  title="Rotate 90°"
                                  aria-label={`Rotate ${photo.file.name}`}
                                  className="flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white hover:bg-black cursor-pointer"
                                >
                                  <RotateCw
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removePhoto(globalIdx)}
                                  title="Remove photo"
                                  aria-label={`Remove ${photo.file.name}`}
                                  className="flex h-6 w-6 items-center justify-center rounded-md bg-[#DC2626]/90 text-white hover:bg-[#B91C1C] cursor-pointer"
                                >
                                  <Trash2
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>

                            {showCaptions && (
                              <p
                                className={`truncate text-center ${
                                  stylePreset.polaroidChin
                                    ? 'absolute inset-x-1 bottom-1 text-[10px] font-semibold text-slate-700 font-sig-caveat'
                                    : `mt-0.5 text-[10px] ${
                                        isDarkBg
                                          ? 'text-slate-300'
                                          : 'text-slate-600'
                                      }`
                                }`}
                              >
                                {stripExtension(photo.file.name)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addInputRef.current?.click()}
                            style={{
                              borderRadius: `${Math.round(radiusPt * 0.6)}px`,
                            }}
                            className={`flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed text-[11px] font-medium transition-colors cursor-pointer ${
                              isDarkBg
                                ? 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                                : 'border-slate-300 text-slate-400 hover:border-[#059669] hover:text-[#059669]'
                            }`}
                          >
                            <ImagePlus className="h-4 w-4" aria-hidden="true" />
                            <span>Add photo</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
              Drag any photo onto another slot to swap · Hover a photo to rotate
              or remove
            </p>
          </div>

          {/* RIGHT: Tabbed Collage Style & Layout Inspector Sidebar */}
          <div className="flex flex-col min-h-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {/* Clean 3-tab inspector header */}
            <div className="grid shrink-0 grid-cols-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-1.5 gap-1">
              {(
                [
                  {id: 'style', label: 'Collage Style'},
                  {id: 'layout', label: 'Grid & Frame'},
                  {id: 'page', label: 'Page & Export'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    inspectorTab === tab.id
                      ? 'bg-[var(--bg-surface)] text-[#047857] shadow-xs dark:text-[#6EE7B7]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 overscroll-contain">
              {inspectorTab === 'style' && (
                <>
                  {/* 6 One-Click Collage Style Presets */}
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                      <Sparkles
                        className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]"
                        aria-hidden="true"
                      />
                      <span>Collage style presets</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {COLLAGE_STYLES.map((preset) => {
                        const active = preset.id === styleId;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyStylePreset(preset)}
                            className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#059669] bg-[#ECFDF5] dark:border-[#34D399] dark:bg-[#064E3B]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <p
                              className={`text-xs font-bold ${
                                active
                                  ? 'text-[#047857] dark:text-[#6EE7B7]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {preset.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {preset.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Photo Color Filters */}
                  <div>
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Photo color filter
                    </span>
                    <div className="mt-2 grid grid-cols-5 gap-1">
                      {PHOTO_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFilterId(f.id)}
                          className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                            filterId === f.id
                              ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Creative Effects Toggles */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
                    <label className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                      <span>Organic photo tilt</span>
                      <input
                        type="checkbox"
                        checked={enableTilt}
                        onChange={(e) => setEnableTilt(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#059669]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                      <span>Soft drop shadow</span>
                      <input
                        type="checkbox"
                        checked={enableShadow}
                        onChange={(e) => setEnableShadow(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#059669]"
                      />
                    </label>
                    <div>
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-[var(--text-secondary)]">
                          Photo frame border
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {borderPt} pt
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={14}
                        step={1}
                        value={borderPt}
                        onChange={(e) => setBorderPt(Number(e.target.value))}
                        className="mt-1 w-full accent-[#059669]"
                      />
                    </div>
                  </div>

                  {/* Background Color */}
                  <div>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Page background
                    </span>
                    <div className="mt-1.5 flex items-center gap-2">
                      {BG_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.label}
                          aria-label={`${sw.label} background`}
                          onClick={() => setBgColor(sw.hex)}
                          style={{backgroundColor: sw.hex}}
                          className={`h-7 w-7 rounded-full border transition-transform cursor-pointer ${
                            bgColor === sw.hex
                              ? 'scale-110 border-[#059669] ring-2 ring-[#059669]/40'
                              : 'border-black/20 hover:scale-105'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {inspectorTab === 'layout' && (
                <>
                  {/* 10 Visual Grid Templates */}
                  <div>
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Grid template ({COLLAGE_TEMPLATES.length})
                    </span>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {COLLAGE_TEMPLATES.map((tpl) => {
                        const active = tpl.id === template.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setTemplateId(tpl.id)}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-center transition-colors cursor-pointer ${
                              active
                                ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <svg
                              viewBox="0 0 36 44"
                              className="h-7 w-6"
                              aria-hidden="true"
                            >
                              {tpl.slots.map((s, idx) => (
                                <rect
                                  key={idx}
                                  x={s.x * 34 + 1.5}
                                  y={s.y * 42 + 1.5}
                                  width={Math.max(2, s.w * 34 - 2)}
                                  height={Math.max(2, s.h * 42 - 2)}
                                  rx="1.5"
                                  fill="currentColor"
                                  fillOpacity={active ? '0.85' : '0.45'}
                                />
                              ))}
                            </svg>
                            <span className="text-[9px] font-semibold leading-none truncate w-full">
                              {tpl.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Photo Fit Mode */}
                  <div>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Photo framing
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFitMode('cover')}
                        className={`h-8 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          fitMode === 'cover'
                            ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        Fill frame (crop)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFitMode('contain')}
                        className={`h-8 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          fitMode === 'contain'
                            ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        Fit whole photo
                      </button>
                    </div>
                  </div>

                  {/* Spacing, Margins & Corners */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
                    <div>
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-[var(--text-secondary)]">
                          Photo gap
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {gapPt} pt
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={28}
                        step={2}
                        value={gapPt}
                        onChange={(e) => setGapPt(Number(e.target.value))}
                        className="mt-1 w-full accent-[#059669]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-[var(--text-secondary)]">
                          Page margin
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {marginPt} pt
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={4}
                        value={marginPt}
                        onChange={(e) => setMarginPt(Number(e.target.value))}
                        className="mt-1 w-full accent-[#059669]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-[var(--text-secondary)]">
                          Corner rounding
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {radiusPt} pt
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={2}
                        value={radiusPt}
                        onChange={(e) => setRadiusPt(Number(e.target.value))}
                        className="mt-1 w-full accent-[#059669]"
                      />
                    </div>
                  </div>
                </>
              )}

              {inspectorTab === 'page' && (
                <>
                  {/* Page Size & Orientation */}
                  <div className="space-y-3">
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Page size
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {(['a4', 'letter', 'square'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setPageSize(sz)}
                            className={`h-8 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              pageSize === sz
                                ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {PAGE_POINTS[sz].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Orientation
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {(['portrait', 'landscape'] as const).map((ori) => (
                          <button
                            key={ori}
                            type="button"
                            disabled={pageSize === 'square'}
                            onClick={() => setOrientation(ori)}
                            className={`h-8 rounded-lg border text-xs font-semibold capitalize transition-colors disabled:opacity-40 cursor-pointer ${
                              orientation === ori && pageSize !== 'square'
                                ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {ori}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Optional Title, Captions & Print DPI */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="collage-title"
                        className="text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        Optional heading (page 1)
                      </label>
                      <input
                        id="collage-title"
                        type="text"
                        value={titleText}
                        onChange={(e) => setTitleText(e.target.value)}
                        placeholder="e.g. Summer Trip 2026"
                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>

                    <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <span>Show photo filenames as captions</span>
                      <input
                        type="checkbox"
                        checked={showCaptions}
                        onChange={(e) => setShowCaptions(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#059669]"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Print quality
                      </span>
                      <div className="inline-flex gap-1">
                        {([150, 300] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDpi(d)}
                            className={`h-7 rounded-md border px-2 font-mono text-[11px] font-semibold cursor-pointer ${
                              dpi === d
                                ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#6EE7B7]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {d} DPI
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Pinned Export Actions Footer inside Inspector */}
            <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5">
              <button
                type="button"
                onClick={() => void handleCreatePdf()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022C22] dark:hover:bg-[#34D399] cursor-pointer"
              >
                <LayoutPanelLeft className="h-4 w-4" aria-hidden="true" />
                <span>Create Collage PDF</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveCurrentPng()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save page {currentPage + 1} as PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ToolWorkspace>
  );
}

/**
 * Pure client-side canvas & binary image utilities.
 * Never calls fetch() on data: URLs so strict `connect-src 'none'` CSP is always respected.
 */

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode canvas image.'));
      },
      mimeType,
      quality,
    );
  });
}

export async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.92,
): Promise<Uint8Array> {
  const blob = await canvasToBlob(canvas, mimeType, quality);
  return new Uint8Array(await blob.arrayBuffer());
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function loadImageFromFile(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image data.'));
    img.src = dataUrl;
  });
}

/**
 * Converts any browser-supported image file (JPG, PNG, WebP, BMP, GIF) to clean JPEG or PNG bytes
 * suitable for embedding in pdf-lib.
 */
export async function convertImageFileForPdf(
  file: File,
  options: {format?: 'jpeg' | 'png'; quality?: number; maxDimension?: number} = {},
): Promise<{bytes: Uint8Array; format: 'jpeg' | 'png'; width: number; height: number}> {
  const format = options.format ?? (file.type === 'image/png' ? 'png' : 'jpeg');
  const quality = options.quality ?? 0.9;
  const img = await loadImageFromFile(file);

  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (options.maxDimension && Math.max(width, height) > options.maxDimension) {
    const ratio = options.maxDimension / Math.max(width, height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  if (format === 'jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const bytes = await canvasToBytes(
    canvas,
    format === 'png' ? 'image/png' : 'image/jpeg',
    quality,
  );
  canvas.width = 0;
  canvas.height = 0;
  return {bytes, format, width, height};
}

/**
 * Applies Original, Grayscale, or high-contrast B&W document scan filter to an image.
 */
export async function processScanImage(
  sourceDataUrl: string,
  filter: 'original' | 'grayscale' | 'bw',
  crop?: {x: number; y: number; w: number; h: number}, // normalized 0..1
): Promise<{dataUrl: string; bytes: Uint8Array; width: number; height: number}> {
  const img = await loadImageFromDataUrl(sourceDataUrl);
  const sx = crop ? Math.round(crop.x * img.naturalWidth) : 0;
  const sy = crop ? Math.round(crop.y * img.naturalHeight) : 0;
  const sw = crop ? Math.max(10, Math.round(crop.w * img.naturalWidth)) : img.naturalWidth;
  const sh = crop ? Math.max(10, Math.round(crop.h * img.naturalHeight)) : img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  if (filter !== 'original') {
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (filter === 'grayscale') {
        // Slight contrast boost for clean document look
        const boosted = Math.min(255, Math.max(0, (lum - 128) * 1.15 + 132));
        d[i] = boosted;
        d[i + 1] = boosted;
        d[i + 2] = boosted;
      } else {
        // Adaptive-style crisp black & white threshold
        const v = lum > 158 ? 255 : 0;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const bytes = await canvasToBytes(canvas, 'image/jpeg', 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return {dataUrl, bytes, width: sw, height: sh};
}

/**
 * Renders typed signature text using locally bundled handwriting fonts into a transparent PNG data URL.
 */
export async function renderTypedSignature(
  text: string,
  fontFamily: string,
  color: string,
): Promise<string> {
  if (document.fonts) {
    await document.fonts.ready;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 260;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const fontSize = 112;
  ctx.font = `600 ${fontSize}px "${fontFamily}", cursive`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Auto-scale down if text is long
  const measured = ctx.measureText(text);
  const maxWidth = canvas.width - 80;
  if (measured.width > maxWidth && measured.width > 0) {
    const scaledSize = Math.max(36, Math.floor(fontSize * (maxWidth / measured.width)));
    ctx.font = `600 ${scaledSize}px "${fontFamily}", cursive`;
  }

  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const trimmed = trimTransparentCanvas(canvas);
  const url = trimmed.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  trimmed.width = 0;
  trimmed.height = 0;
  return url;
}

/**
 * Removes near-white background from an uploaded signature photo/scan.
 */
export async function removeWhiteBackground(
  file: File,
  threshold = 232,
): Promise<string> {
  const img = await loadImageFromFile(file);
  const canvas = document.createElement('canvas');
  const maxW = 900;
  const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] >= threshold && d[i + 1] >= threshold && d[i + 2] >= threshold) {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const trimmed = trimTransparentCanvas(canvas);
  const url = trimmed.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  trimmed.width = 0;
  trimmed.height = 0;
  return url;
}

export function trimTransparentCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;
  const {width, height} = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  let top = height;
  let bottom = 0;
  let left = width;
  let right = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 10) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
        found = true;
      }
    }
  }

  if (!found) {
    const empty = document.createElement('canvas');
    empty.width = width;
    empty.height = height;
    return empty;
  }

  const pad = 12;
  const sx = Math.max(0, left - pad);
  const sy = Math.max(0, top - pad);
  const sw = Math.min(width - sx, right - left + 1 + pad * 2);
  const sh = Math.min(height - sy, bottom - top + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = Math.max(1, sw);
  out.height = Math.max(1, sh);
  const octx = out.getContext('2d');
  if (octx) {
    octx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return out;
}

/**
 * Computes a visual pixel-by-pixel difference between two page canvases.
 * Returns diff canvas data URL and percentage of pixels that changed.
 */
export function computeVisualPixelDiff(
  canvasA: HTMLCanvasElement,
  canvasB: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  sensitivity = 24,
): {diffPercent: number; changedPixels: number; totalPixels: number} {
  const width = Math.max(canvasA.width, canvasB.width);
  const height = Math.max(canvasA.height, canvasB.height);
  targetCanvas.width = width;
  targetCanvas.height = height;

  const normA = document.createElement('canvas');
  normA.width = width;
  normA.height = height;
  const ctxA = normA.getContext('2d')!;
  ctxA.fillStyle = '#FFFFFF';
  ctxA.fillRect(0, 0, width, height);
  ctxA.drawImage(canvasA, 0, 0);

  const normB = document.createElement('canvas');
  normB.width = width;
  normB.height = height;
  const ctxB = normB.getContext('2d')!;
  ctxB.fillStyle = '#FFFFFF';
  ctxB.fillRect(0, 0, width, height);
  ctxB.drawImage(canvasB, 0, 0);

  const dataA = ctxA.getImageData(0, 0, width, height).data;
  const dataB = ctxB.getImageData(0, 0, width, height).data;

  const outCtx = targetCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(width, height);
  const out = outImg.data;

  let changed = 0;
  const total = width * height;

  for (let i = 0; i < dataA.length; i += 4) {
    const dr = Math.abs(dataA[i] - dataB[i]);
    const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
    const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
    const diff = dr + dg + db;

    if (diff > sensitivity) {
      changed++;
      // Distinct color coding: darker in B (added ink) -> vivid crimson; darker in A (removed ink) -> cobalt blue
      const lumA = dataA[i] + dataA[i + 1] + dataA[i + 2];
      const lumB = dataB[i] + dataB[i + 1] + dataB[i + 2];
      if (lumB < lumA) {
        out[i] = 220;
        out[i + 1] = 38;
        out[i + 2] = 38;
        out[i + 3] = 255;
      } else {
        out[i] = 37;
        out[i + 1] = 78;
        out[i + 2] = 219;
        out[i + 3] = 255;
      }
    } else {
      // Softened grayscale context of unchanged pixels
      const gray = Math.round(
        0.299 * dataB[i] + 0.587 * dataB[i + 1] + 0.114 * dataB[i + 2],
      );
      const faded = Math.min(255, Math.round(gray * 0.3 + 178));
      out[i] = faded;
      out[i + 1] = faded;
      out[i + 2] = faded;
      out[i + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  normA.width = 0;
  normA.height = 0;
  normB.width = 0;
  normB.height = 0;

  return {
    diffPercent: total > 0 ? Math.round((changed / total) * 10000) / 100 : 0,
    changedPixels: changed,
    totalPixels: total,
  };
}

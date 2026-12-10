/**
 * Client-side High-Resolution Document Scanner Filter
 * Converts dim/shadowed phone photos into crisp PDF-style white-paper scanned pages.
 */

export type ScanFilterMode = 'document' | 'color' | 'original';

export interface ScannedPageOutput {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  scanMode: ScanFilterMode;
}

const MAX_SCAN_DIMENSION = 2200; // High-resolution legible handwriting scan
const MAX_TARGET_BYTES = 1_100_000; // Keep per-page upload fast over mobile data

function estimateDataUrlBytes(dataUrl: string): number {
  const b64Len = dataUrl.split(',')[1]?.length || 0;
  return Math.round((b64Len * 3) / 4);
}

/**
 * Estimates smooth local background paper brightness across the image so hand/lamp
 * shadows and yellow notebook casts are cleanly normalized without clipping ink.
 */
function buildIlluminationMap(
  sourceCanvas: HTMLCanvasElement,
  w: number,
  h: number
): Uint8ClampedArray | null {
  const gridW = Math.max(24, Math.round(w / 18));
  const gridH = Math.max(24, Math.round(h / 18));

  const small = document.createElement('canvas');
  small.width = gridW;
  small.height = gridH;
  const sCtx = small.getContext('2d');
  if (!sCtx) return null;

  sCtx.filter = 'blur(3px)';
  sCtx.drawImage(sourceCanvas, 0, 0, gridW, gridH);
  sCtx.filter = 'none';

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d');
  if (!bgCtx) return null;
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.imageSmoothingQuality = 'high';
  bgCtx.drawImage(small, 0, 0, w, h);

  return bgCtx.getImageData(0, 0, w, h).data;
}

function applyDocumentScanEnhancement(
  canvas: HTMLCanvasElement,
  mode: ScanFilterMode
): void {
  if (mode === 'original') return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;
  const bg = buildIlluminationMap(canvas, w, h);

  if (mode === 'document') {
    // High-contrast crisp white-paper B&W PDF scan look
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      let norm = lum;
      if (bg) {
        const bgLum = 0.299 * bg[i] + 0.587 * bg[i + 1] + 0.114 * bg[i + 2];
        // Normalize against local paper brightness (clip dark shadows smoothly)
        const refBg = Math.max(55, bgLum);
        norm = Math.min(255, ((lum + 10) / (refBg + 10)) * 238);
      }

      // Smooth adaptive document tone curve: white paper >= 198 -> 255, ink <= 118 -> dark
      let out: number;
      if (norm >= 196) {
        out = 255;
      } else if (norm <= 112) {
        out = Math.max(12, Math.round(norm * 0.42));
      } else {
        const t = (norm - 112) / (196 - 112);
        // Subtle S-curve preserving anti-aliased pen strokes
        const s = t * t * (3 - 2 * t);
        out = Math.round(47 + s * (255 - 47));
      }

      px[i] = out;
      px[i + 1] = out;
      px[i + 2] = out;
    }
  } else if (mode === 'color') {
    // Magic Color scan: remove shadows & brighten paper while keeping blue/red/black ink color
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];

      let nr = r;
      let ng = g;
      let nb = b;
      if (bg) {
        const bgR = Math.max(55, bg[i]);
        const bgG = Math.max(55, bg[i + 1]);
        const bgB = Math.max(55, bg[i + 2]);
        nr = Math.min(255, (r / bgR) * 244);
        ng = Math.min(255, (g / bgG) * 244);
        nb = Math.min(255, (b / bgB) * 244);
      }

      // Contrast boost & bright white floor
      const avg = (nr + ng + nb) / 3;
      if (avg > 218) {
        const boost = Math.min(255, avg + (avg - 218) * 1.1);
        const factor = boost / Math.max(1, avg);
        nr = Math.min(255, nr * factor);
        ng = Math.min(255, ng * factor);
        nb = Math.min(255, nb * factor);
      } else if (avg < 145) {
        nr = Math.max(0, nr * 0.84);
        ng = Math.max(0, ng * 0.84);
        nb = Math.max(0, nb * 0.84);
      }

      px[i] = Math.round(nr);
      px[i + 1] = Math.round(ng);
      px[i + 2] = Math.round(nb);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function encodeCanvasCompactJpeg(canvas: HTMLCanvasElement, scanMode: ScanFilterMode): ScannedPageOutput {
  let quality = scanMode === 'document' ? 0.88 : 0.86;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let sizeBytes = estimateDataUrlBytes(dataUrl);

  while (sizeBytes > MAX_TARGET_BYTES && quality > 0.66) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    sizeBytes = estimateDataUrlBytes(dataUrl);
  }

  return {
    dataUrl,
    sizeBytes,
    width: canvas.width,
    height: canvas.height,
    scanMode,
  };
}

/**
 * Captures and enhances an active video frame or HTMLImageElement into a high-resolution PDF-style scan.
 */
export function scanDrawableToDocument(
  source: HTMLImageElement | HTMLVideoElement,
  naturalW: number,
  naturalH: number,
  scanMode: ScanFilterMode = 'document'
): ScannedPageOutput {
  const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  applyDocumentScanEnhancement(canvas, scanMode);
  return encodeCanvasCompactJpeg(canvas, scanMode);
}

/**
 * Processes an uploaded image File into a high-resolution scanned JPEG page.
 */
export async function scanImageFileToDocument(
  file: File,
  scanMode: ScanFilterMode = 'document'
): Promise<ScannedPageOutput> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = bitmapUrl;
    });
    return scanDrawableToDocument(img, img.naturalWidth || img.width, img.naturalHeight || img.height, scanMode);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Rotates a captured JPEG dataUrl clockwise by 90 degrees cleanly.
 */
export async function rotateDataUrl90(dataUrl: string): Promise<{ dataUrl: string; sizeBytes: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load page for rotation.'));
    el.src = dataUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.translate(h / 2, w / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);

  const nextUrl = canvas.toDataURL('image/jpeg', 0.88);
  return {
    dataUrl: nextUrl,
    sizeBytes: estimateDataUrlBytes(nextUrl),
  };
}

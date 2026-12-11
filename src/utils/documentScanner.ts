/**
 * Client-side High-Resolution Document Scanner Filter
 * Converts dim/shadowed phone photos into crisp PDF-style white-paper scanned pages.
 */

export type ScanFilterMode = 'color' | 'original';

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

  // Magic Color scan: remove shadows & brighten paper while keeping blue/red/black ink color
  if (mode === 'color') {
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
  let quality = 0.86;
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
 * Captures and enhances an HTMLImageElement into a high-resolution scanned copy.
 */
export function scanDrawableToDocument(
  source: HTMLImageElement,
  naturalW: number,
  naturalH: number,
  scanMode: ScanFilterMode = 'color'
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
  scanMode: ScanFilterMode = 'color'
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
export async function rotateDataUrl90(dataUrl: string): Promise<{ dataUrl: string; sizeBytes: number; width: number; height: number }> {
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
    width: h,
    height: w,
  };
}

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export async function fileToPreviewDataUrl(file: File, maxDim = 1800): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = bitmapUrl;
    });
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), width: w, height: h };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function cropAndScanDataUrl(
  sourceDataUrl: string,
  crop: NormalizedCropRect,
  scanMode: ScanFilterMode = 'color'
): Promise<ScannedPageOutput> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image for cropping.'));
    el.src = sourceDataUrl;
  });

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x * natW)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y * natH)));
  const sw = Math.max(16, Math.min(natW - sx, Math.round(crop.w * natW)));
  const sh = Math.max(16, Math.min(natH - sy, Math.round(crop.h * natH)));

  const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  applyDocumentScanEnhancement(canvas, scanMode);
  return encodeCanvasCompactJpeg(canvas, scanMode);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Combines 1 or more JPEG scanned pages into a single valid PDF File using native DCTDecode streams.
 */
export function buildPdfFromJpegPages(
  pages: Array<{ dataUrl: string; width: number; height: number }>,
  fileName = 'answer_sheet.pdf'
): File {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 = free object
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageObjIds: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(3 + i * 3);
  }

  // Object 1: Catalog
  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages
  offsets.push(bytePos);
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  // Objects 3..N: Page, Content, Image XObject
  pages.forEach((p, idx) => {
    const jpegBytes = dataUrlToUint8Array(p.dataUrl);
    const pageW = 595.28; // A4 width in pt
    const pageH = Math.max(100, Math.round(((p.height || 1400) / Math.max(1, p.width || 1000)) * pageW * 100) / 100);
    const pageId = 3 + idx * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;

    offsets.push(bytePos);
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    const streamCmd = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets.push(bytePos);
    pushStr(`${contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`);

    offsets.push(bytePos);
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = bytePos;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjects; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  return new File([blob], fileName, { type: 'application/pdf' });
}

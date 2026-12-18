import type { ImageQualityMode } from '../types';

export const IMAGE_QUALITY_PRESETS: Record<
  ImageQualityMode,
  { maxSidePx: number; quality: number }
> = {
  economy: { maxSidePx: 1024, quality: 0.75 },
  high: { maxSidePx: 1440, quality: 0.75 },
};

export const DEFAULT_DOCUMENT_MAX_SIDE_PX = 1152;
export const DEFAULT_DOCUMENT_JPEG_QUALITY = 0.75;

export function resolveImageQualityPreset(mode?: ImageQualityMode): {
  maxSidePx: number;
  quality: number;
} {
  if (mode === 'high') return IMAGE_QUALITY_PRESETS.high;
  return IMAGE_QUALITY_PRESETS.economy;
}

export interface OptimizedJpegResult {
  base64Data: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  sizeKb: number;
  dataUrl: string;
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`No se pudo cargar la imagen "${file.name}".`));
    };
    img.src = url;
  });
}

/**
 * Optimizes any photo/image via an offscreen <canvas> for low-token, high-legibility Gemini OCR:
 * - Caps the LONGEST side (width or height, respecting portrait/vertical orientation)
 *   at `maxSide` (default 1152px, or 1024px Economy / 1440px High from user Settings)
 * - Applies a document legibility filter `grayscale(100%) contrast(115%)` to strip colored
 *   paper shadows and sharpen handwriting ink at smaller resolutions
 * - Exports lightweight `image/jpeg` at quality 0.75 and reports compressed `sizeKb`
 */
export async function optimizeJpegForGemini(
  file: File,
  options: {
    maxSide?: number;
    maxWidth?: number;
    quality?: number;
    enhanceDocument?: boolean;
    qualityMode?: ImageQualityMode;
  } = {}
): Promise<OptimizedJpegResult> {
  const preset = options.qualityMode ? resolveImageQualityPreset(options.qualityMode) : null;
  const maxSide =
    options.maxSide ??
    options.maxWidth ??
    preset?.maxSidePx ??
    DEFAULT_DOCUMENT_MAX_SIDE_PX;
  const quality = options.quality ?? preset?.quality ?? DEFAULT_DOCUMENT_JPEG_QUALITY;
  const enhanceDocument = options.enhanceDocument !== false;

  const img = await loadHtmlImage(file);
  const naturalW = Math.max(1, img.naturalWidth || img.width);
  const naturalH = Math.max(1, img.naturalHeight || img.height);

  // Cap the longest dimension while strictly preserving original aspect ratio and portrait orientation
  const longestSide = Math.max(naturalW, naturalH);
  const scale = longestSide > maxSide ? maxSide / longestSide : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for JPEG optimization.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  if (enhanceDocument && 'filter' in ctx) {
    ctx.filter = 'grayscale(100%) contrast(115%)';
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);
  if ('filter' in ctx) {
    ctx.filter = 'none';
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const approxBytes = Math.round((base64Data.length * 3) / 4);

  // Release canvas memory immediately
  canvas.width = 0;
  canvas.height = 0;

  return {
    base64Data,
    mimeType: 'image/jpeg',
    width: targetW,
    height: targetH,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    dataUrl,
  };
}

/**
 * Optimizes a captured <canvas> (e.g., from live getUserMedia video frame) directly using
 * the exact same compression and document legibility rules as `optimizeJpegForGemini`:
 * - Caps the longest side (1024px Economy / 1440px High / 1152px default)
 * - Applies `grayscale(100%) contrast(115%)` for clean handwriting OCR
 * - Exports lightweight `image/jpeg` at quality 0.75
 */
export function optimizeCanvasForGemini(
  sourceCanvas: HTMLCanvasElement,
  options: {
    maxSide?: number;
    maxWidth?: number;
    quality?: number;
    enhanceDocument?: boolean;
    qualityMode?: ImageQualityMode;
  } = {}
): OptimizedJpegResult {
  const preset = options.qualityMode ? resolveImageQualityPreset(options.qualityMode) : null;
  const maxSide =
    options.maxSide ??
    options.maxWidth ??
    preset?.maxSidePx ??
    DEFAULT_DOCUMENT_MAX_SIDE_PX;
  const quality = options.quality ?? preset?.quality ?? DEFAULT_DOCUMENT_JPEG_QUALITY;
  const enhanceDocument = options.enhanceDocument !== false;

  const naturalW = Math.max(1, sourceCanvas.width);
  const naturalH = Math.max(1, sourceCanvas.height);

  const longestSide = Math.max(naturalW, naturalH);
  const scale = longestSide > maxSide ? maxSide / longestSide : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetW;
  outCanvas.height = targetH;

  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for camera capture optimization.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  if (enhanceDocument && 'filter' in ctx) {
    ctx.filter = 'grayscale(100%) contrast(115%)';
  }
  ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
  if ('filter' in ctx) {
    ctx.filter = 'none';
  }

  const dataUrl = outCanvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const approxBytes = Math.round((base64Data.length * 3) / 4);

  outCanvas.width = 0;
  outCanvas.height = 0;

  return {
    base64Data,
    mimeType: 'image/jpeg',
    width: targetW,
    height: targetH,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    dataUrl,
  };
}

/**
 * Converts a JPEG dataUrl into a standard browser File object so captured camera frames
 * integrate seamlessly with existing upload, IndexedDB storage, and batch pipelines.
 */
export function jpegDataUrlToFile(dataUrl: string, fileName: string): File {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}

/**
 * Generates an archival compressed JPEG via <canvas> (longest side capped, grayscale + contrast,
 * JPEG quality 0.75) kept in local IndexedDB (`EbaluazioaLH6_DB`).
 */
export async function optimizeImageForStorage(
  file: File,
  options: {
    maxSide?: number;
    maxWidth?: number;
    quality?: number;
    enhanceDocument?: boolean;
    qualityMode?: ImageQualityMode;
  } = {}
): Promise<{ dataUrl: string; sizeKb: number }> {
  const res = await optimizeJpegForGemini(file, {
    maxSide: options.maxSide,
    maxWidth: options.maxWidth,
    quality: options.quality ?? DEFAULT_DOCUMENT_JPEG_QUALITY,
    enhanceDocument: options.enhanceDocument ?? true,
    qualityMode: options.qualityMode,
  });
  return {
    dataUrl: res.dataUrl,
    sizeKb: res.sizeKb,
  };
}

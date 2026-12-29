export const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB source file cap
export const MAX_DATA_URL_LENGTH = 360_000; // ~265 KB binary, well within 1 MiB Firestore doc cap
const MAX_DIMENSION = 960;

const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export interface CompressedUploadResult {
  dataUrl: string;
  sizeKB: number;
  width: number;
  height: number;
}

function loadImageElement(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).then((bitmap) => ({
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    }));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () =>
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file. Try a JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

export async function compressDeviceImage(
  file: File,
  maxDataUrlLength: number = MAX_DATA_URL_LENGTH
): Promise<CompressedUploadResult> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error('Please choose a JPG, PNG, WebP, or AVIF image from your device.');
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Selected image is larger than 12 MB. Please pick a smaller photo.');
  }

  const loaded = await loadImageElement(file);
  try {
    let targetW = loaded.width;
    let targetH = loaded.height;
    const longestSide = Math.max(targetW, targetH);
    const maxDim = maxDataUrlLength < MAX_DATA_URL_LENGTH ? 720 : MAX_DIMENSION;
    if (longestSide > maxDim) {
      const scale = maxDim / longestSide;
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is not supported in this browser.');
    }

    const encodeAt = (w: number, h: number, mime: 'image/webp' | 'image/jpeg', q: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(loaded.source, 0, 0, w, h);
      return canvas.toDataURL(mime, q);
    };

    const candidates: Array<{ scale: number; quality: number }> = [
      { scale: 1, quality: 0.82 },
      { scale: 1, quality: 0.72 },
      { scale: 0.85, quality: 0.68 },
      { scale: 0.7, quality: 0.62 },
      { scale: 0.55, quality: 0.56 },
      { scale: 0.45, quality: 0.5 },
    ];

    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const step of candidates) {
        const w = Math.max(1, Math.round(targetW * step.scale));
        const h = Math.max(1, Math.round(targetH * step.scale));
        const dataUrl = encodeAt(w, h, mime, step.quality);
        if (
          dataUrl.startsWith(`data:${mime};base64,`) &&
          dataUrl.length <= maxDataUrlLength
        ) {
          const approxBytes = Math.round((dataUrl.length * 3) / 4);
          return {
            dataUrl,
            sizeKB: Math.max(1, Math.round(approxBytes / 1024)),
            width: w,
            height: h,
          };
        }
      }
    }

    throw new Error(
      'This image is too detailed to optimize safely. Please try a simpler photo or paste a hosted HTTPS image link.'
    );
  } finally {
    loaded.cleanup();
  }
}

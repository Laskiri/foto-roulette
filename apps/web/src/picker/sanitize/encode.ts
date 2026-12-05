import type { PhotoMimeType } from '@foto-roulette/shared';
import type { ImageSize } from './resize';

export const OUTPUT_MIME_TYPE = 'image/jpeg' satisfies PhotoMimeType;
export const JPEG_QUALITY = 0.82;

interface Surface {
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  toJpeg: () => Promise<Blob>;
  release: () => void;
}

/**
 * Draws the image onto a fresh canvas of the given size and encodes it as JPEG. Only pixels reach
 * the canvas, so the result carries none of the original file's metadata.
 */
export async function encodeJpeg(source: CanvasImageSource, size: ImageSize): Promise<Blob> {
  const surface = createOffscreenSurface(size) ?? createElementSurface(size);
  try {
    const { context } = surface;
    // JPEG has no alpha channel; without a backdrop, transparent areas would turn black.
    context.fillStyle = 'white';
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, size.width, size.height);
    const blob = await surface.toJpeg();
    if (blob.type !== OUTPUT_MIME_TYPE || blob.size === 0) {
      throw new Error('The canvas did not produce a JPEG');
    }
    return blob;
  } finally {
    surface.release();
  }
}

function createOffscreenSurface({ width, height }: ImageSize): Surface | null {
  if (typeof OffscreenCanvas !== 'function') return null;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  return {
    context,
    toJpeg: () => canvas.convertToBlob({ type: OUTPUT_MIME_TYPE, quality: JPEG_QUALITY }),
    release: () => releaseCanvas(canvas),
  };
}

function createElementSurface({ width, height }: ImageSize): Surface {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas context available');
  return {
    context,
    toJpeg: () =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))),
          OUTPUT_MIME_TYPE,
          JPEG_QUALITY,
        );
      }),
    release: () => releaseCanvas(canvas),
  };
}

/** Shrinking a canvas frees its backing store without waiting for garbage collection. */
function releaseCanvas(canvas: HTMLCanvasElement | OffscreenCanvas): void {
  canvas.width = 0;
  canvas.height = 0;
}

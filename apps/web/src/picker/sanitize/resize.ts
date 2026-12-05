/** Longest side of a sanitized photo, in pixels. */
export const MAX_IMAGE_SIDE = 1280;

export interface ImageSize {
  width: number;
  height: number;
}

/**
 * Scales a size so its longest side is at most `maxSide`, keeping the aspect ratio. Never upscales.
 * Both sides of the result are whole pixels and at least 1.
 */
export function computeTargetSize(source: ImageSize, maxSide: number = MAX_IMAGE_SIDE): ImageSize {
  const { width, height } = source;
  if (![width, height, maxSide].every((value) => Number.isFinite(value) && value > 0)) {
    throw new RangeError(`Invalid image size ${width}x${height} (max side ${maxSide})`);
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

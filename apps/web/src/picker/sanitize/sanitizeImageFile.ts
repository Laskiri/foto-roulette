import { MAX_PHOTO_BYTES } from '@foto-roulette/shared';
import { decodeImage, type DecodedImage } from './decode';
import { encodeJpegWithin } from './encode';
import { createLimiter } from './limit';
import { computeTargetSize } from './resize';

/** Upper bound on images held decoded in memory at once, across all callers. */
export const MAX_CONCURRENT_DECODES = 3;

/** How far the longest side shrinks when no JPEG quality gets the output under the size limit. */
const DOWNSCALE_FACTOR = 0.8;
const MAX_DOWNSCALES = 2;

export type SanitizeFailureReason =
  /** The file is truncated, corrupted or in a format the browser cannot decode. */
  | 'decode_failed'
  /** The image decoded, but could not be redrawn and encoded as JPEG. */
  | 'encode_failed'
  /** No quality or reduced size brought the JPEG within `MAX_PHOTO_BYTES`. */
  | 'too_large';

export interface SanitizedImage {
  ok: true;
  /** A re-encoded JPEG without metadata. This, never the original file, is what gets uploaded. */
  blob: Blob;
  width: number;
  height: number;
}

export interface SanitizeFailure {
  ok: false;
  reason: SanitizeFailureReason;
}

export type SanitizeResult = SanitizedImage | SanitizeFailure;

const limit = createLimiter(MAX_CONCURRENT_DECODES);

/**
 * Turns a photo from the device into an upload-safe JPEG: orientation applied, longest side at most
 * 1280 px, at most `MAX_PHOTO_BYTES`, all metadata dropped. Never rejects; bad files resolve to a
 * {@link SanitizeFailure}.
 */
export function sanitizeImageFile(file: File): Promise<SanitizeResult> {
  return limit(() => sanitize(file));
}

async function sanitize(file: File): Promise<SanitizeResult> {
  let image: DecodedImage;
  try {
    image = await decodeImage(file);
  } catch {
    return { ok: false, reason: 'decode_failed' };
  }
  try {
    // An image without intrinsic dimensions has no pixels we can use.
    if (image.width <= 0 || image.height <= 0) return { ok: false, reason: 'decode_failed' };
    const target = computeTargetSize(image);
    const longestSide = Math.max(target.width, target.height);
    for (let downscales = 0; downscales <= MAX_DOWNSCALES; downscales += 1) {
      // Always derived from the original dimensions, so rounding does not accumulate.
      const size = computeTargetSize(image, longestSide * DOWNSCALE_FACTOR ** downscales);
      const blob = await encodeJpegWithin(image.source, size, MAX_PHOTO_BYTES);
      if (blob) return { ok: true, blob, ...size };
    }
    return { ok: false, reason: 'too_large' };
  } catch {
    return { ok: false, reason: 'encode_failed' };
  } finally {
    image.release();
  }
}

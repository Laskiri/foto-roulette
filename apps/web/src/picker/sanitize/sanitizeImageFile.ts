import { decodeImage, type DecodedImage } from './decode';
import { encodeJpeg } from './encode';
import { createLimiter } from './limit';
import { computeTargetSize } from './resize';

/** Upper bound on images held decoded in memory at once, across all callers. */
export const MAX_CONCURRENT_DECODES = 3;

export type SanitizeFailureReason =
  /** The file is corrupted or in a format the browser cannot decode. */
  | 'decode_failed'
  /** The image decoded, but could not be redrawn and encoded as JPEG. */
  | 'encode_failed';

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
 * 1280 px, all metadata dropped. Never rejects; bad files resolve to a {@link SanitizeFailure}.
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
    const size = computeTargetSize(image);
    const blob = await encodeJpeg(image.source, size);
    return { ok: true, blob, ...size };
  } catch {
    return { ok: false, reason: 'encode_failed' };
  } finally {
    image.release();
  }
}

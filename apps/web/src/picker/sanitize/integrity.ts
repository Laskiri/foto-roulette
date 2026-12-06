// Cheap structural checks for truncated files. Browsers happily decode part of a cut-off image and
// leave the rest blank, so the decoders alone cannot be trusted to reject one.

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50]; // "WEBP", after the RIFF length
const PNG_END_TYPE = [0x49, 0x45, 0x4e, 0x44]; // "IEND"

const MARKER = 0xff;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;

/**
 * Returns `false` for a JPEG, PNG or WebP file that is visibly cut off. Formats are told apart by
 * their magic bytes; any other format passes and is left for the decoders to judge.
 */
export function isStructurallyComplete(bytes: Uint8Array): boolean {
  if (matches(bytes, 0, JPEG_MAGIC)) return isCompleteJpeg(bytes);
  if (matches(bytes, 0, PNG_MAGIC)) return isCompletePng(bytes);
  if (matches(bytes, 0, RIFF_MAGIC) && matches(bytes, 8, WEBP_MAGIC)) return isCompleteWebp(bytes);
  return true;
}

function matches(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((byte, index) => bytes[offset + index] === byte);
}

/**
 * Requires an end-of-image marker after the start of the image data. The last one in the file
 * counts, because some cameras append data after it. Header segments are skipped by their length,
 * so the marker that closes an embedded EXIF thumbnail does not count.
 */
function isCompleteJpeg(bytes: Uint8Array): boolean {
  const scan = findStartOfScan(bytes);
  if (scan === null) return false;
  for (let i = bytes.length - 2; i > scan; i -= 1) {
    if (bytes[i] === MARKER && bytes[i + 1] === END_OF_IMAGE) return true;
  }
  return false;
}

/** Offset of the first start-of-scan marker, or `null` if the header ends before one. */
function findStartOfScan(bytes: Uint8Array): number | null {
  let offset = 2; // past the start-of-image marker
  while (offset + 1 < bytes.length) {
    const code = bytes[offset + 1] ?? 0;
    // Like the decoders, tolerate stray and fill bytes between segments.
    if (bytes[offset] !== MARKER || code === MARKER) {
      offset += 1;
    } else if (code === START_OF_SCAN) {
      return offset;
    } else if (code <= 0x01 || (code >= 0xd0 && code <= 0xd9)) {
      offset += 2; // markers without a payload
    } else {
      // The two length bytes count themselves, but not the marker.
      const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
      offset += 2 + length;
    }
  }
  return null;
}

/** Walks the chunks and requires a whole `IEND` chunk. */
function isCompletePng(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = PNG_MAGIC.length;
  // A chunk is a 4-byte length, a 4-byte type, the data and a 4-byte checksum.
  while (offset + 12 <= bytes.length) {
    const end = offset + 12 + view.getUint32(offset);
    if (matches(bytes, offset + 4, PNG_END_TYPE)) return end <= bytes.length;
    offset = end;
  }
  return false;
}

/** The RIFF header states how many bytes follow its first eight. */
function isCompleteWebp(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(4, true) + 8 === bytes.length;
}

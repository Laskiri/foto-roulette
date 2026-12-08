import type { PhotoMimeType } from '@foto-roulette/shared';

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const RIFF_MAGIC = Buffer.from('RIFF', 'ascii');
const WEBP_MAGIC = Buffer.from('WEBP', 'ascii');

function hasBytesAt(data: Buffer, offset: number, bytes: Buffer): boolean {
  return data.subarray(offset, offset + bytes.length).equals(bytes);
}

/** The image type according to the magic bytes, or `null` if it is neither JPEG nor WebP. */
export function detectImageType(data: Buffer): PhotoMimeType | null {
  if (hasBytesAt(data, 0, JPEG_MAGIC)) return 'image/jpeg';
  // RIFF, four bytes of chunk size, then WEBP.
  if (hasBytesAt(data, 0, RIFF_MAGIC) && hasBytesAt(data, 8, WEBP_MAGIC)) return 'image/webp';
  return null;
}

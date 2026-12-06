import { describe, expect, it } from 'vitest';
import { isStructurallyComplete } from './integrity';
import { ascii, jpegBytes, pngBytes, webpBytes } from './testFakes';

const cut = (bytes: Uint8Array, length: number) => bytes.slice(0, length);

describe('isStructurallyComplete', () => {
  describe('JPEG', () => {
    it('accepts a complete file', () => {
      expect(isStructurallyComplete(jpegBytes())).toBe(true);
    });

    it('accepts data appended after the end-of-image marker', () => {
      const bytes = Uint8Array.of(...jpegBytes(), ...ascii('camera trailer'), 0, 0);

      expect(isStructurallyComplete(bytes)).toBe(true);
    });

    it('accepts stray and fill bytes between header segments', () => {
      const [soi, rest] = [jpegBytes().slice(0, 2), jpegBytes().slice(2)];

      expect(isStructurallyComplete(Uint8Array.of(...soi, 0x00, 0xff, ...rest))).toBe(true);
    });

    it('steps over header markers that have no payload', () => {
      const [soi, rest] = [jpegBytes().slice(0, 2), jpegBytes().slice(2)];

      expect(isStructurallyComplete(Uint8Array.of(...soi, 0xff, 0x01, ...rest))).toBe(true);
    });

    it.each([1, 2, 5])('rejects a file missing its last %i bytes', (missing) => {
      expect(isStructurallyComplete(cut(jpegBytes(), jpegBytes().length - missing))).toBe(false);
    });

    it.each([3, 6, 12])('rejects a file cut off in its header, after %i bytes', (length) => {
      expect(isStructurallyComplete(cut(jpegBytes(), length))).toBe(false);
    });

    it('is not fooled by the end marker of an embedded thumbnail', () => {
      const withThumbnail = jpegBytes({ thumbnail: true });

      expect(isStructurallyComplete(withThumbnail)).toBe(true);
      expect(isStructurallyComplete(cut(withThumbnail, withThumbnail.length - 2))).toBe(false);
    });

    it('rejects an end marker with no image data before it', () => {
      expect(isStructurallyComplete(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9))).toBe(false);
    });
  });

  describe('PNG', () => {
    it('accepts a complete file, also with trailing data', () => {
      expect(isStructurallyComplete(pngBytes())).toBe(true);
      expect(isStructurallyComplete(Uint8Array.of(...pngBytes(), 1, 2, 3))).toBe(true);
    });

    it.each([1, 12, 20])('rejects a file missing its last %i bytes', (missing) => {
      expect(isStructurallyComplete(cut(pngBytes(), pngBytes().length - missing))).toBe(false);
    });

    it('does not mistake IEND inside chunk data for the end chunk', () => {
      const bytes = pngBytes('....IEND....');

      expect(isStructurallyComplete(cut(bytes, bytes.length - 12))).toBe(false);
    });
  });

  describe('WebP', () => {
    it('accepts a file matching its RIFF length', () => {
      expect(isStructurallyComplete(webpBytes())).toBe(true);
    });

    it.each([-1, -6, 1])('rejects a file whose size is off by %i bytes', (difference) => {
      const bytes = new Uint8Array(webpBytes().length + difference);
      bytes.set(webpBytes().slice(0, bytes.length));

      expect(isStructurallyComplete(bytes)).toBe(false);
    });
  });

  it.each([
    ['an empty file', new Uint8Array()],
    ['HEIC', Uint8Array.of(0, 0, 0, 24, ...ascii('ftypheic'))],
    ['another RIFF format', ascii('RIFF\u0000\u0000\u0000\u0000WAVE')],
    ['text', ascii('not an image')],
  ])('leaves %s to the decoders', (_label, bytes) => {
    expect(isStructurallyComplete(bytes)).toBe(true);
  });
});

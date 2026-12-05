import { MAX_PHOTO_BYTES } from '@foto-roulette/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeImageFile } from './sanitizeImageFile';
import { sanitizeMany } from './sanitizeMany';
import { fakeBitmap, fakeContext, jpegBlob, photoFile, stubOffscreenCanvas } from './testFakes';

/** Fakes `<img>`: setting `src` loads or fails asynchronously, like a real element. */
function stubImage(outcome: 'load' | 'error', width = 0, height = 0) {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = width;
    naturalHeight = height;
    set src(_url: string) {
      queueMicrotask(() => (outcome === 'load' ? this.onload?.() : this.onerror?.()));
    }
    removeAttribute() {}
  }
  vi.stubGlobal('Image', FakeImage);
}

const createObjectURL = vi.fn(() => 'blob:photo');
const revokeObjectURL = vi.fn();

beforeEach(() => {
  // jsdom implements neither of these.
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('sanitizeImageFile', () => {
  it('decodes with orientation applied, resizes and re-encodes as JPEG', async () => {
    const bitmap = fakeBitmap(4032, 3024);
    const decode = vi.fn(() => Promise.resolve(bitmap));
    vi.stubGlobal('createImageBitmap', decode);
    const { context, convertToBlob, canvases } = stubOffscreenCanvas();
    const file = photoFile();

    const result = await sanitizeImageFile(file);

    expect(result).toMatchObject({ ok: true, width: 1280, height: 960 });
    expect(result.ok && result.blob.type).toBe('image/jpeg');
    expect(result.ok && result.blob).not.toBe(file);
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1280, 960);
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/jpeg', quality: 0.82 });
    expect(canvases[0]?.initialSize).toEqual([1280, 960]);
    expect(canvases[0]).toMatchObject({ width: 0, height: 0 });
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['OffscreenCanvas is missing', () => vi.stubGlobal('OffscreenCanvas', undefined)],
    ['OffscreenCanvas has no 2D context', () => stubOffscreenCanvas({ hasContext: false })],
  ])('uses a canvas element when %s', async (_label, arrange) => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve(fakeBitmap(600, 800)));
    arrange();
    const context = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback) => callback(jpegBlob()));

    const result = await sanitizeImageFile(photoFile());

    expect(result).toMatchObject({ ok: true, width: 600, height: 800 });
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82);
    expect(context.drawImage).toHaveBeenCalledOnce();
  });

  describe('size limit', () => {
    /** Makes the first `oversized` encodes exceed the limit; later ones fit it exactly. */
    function arrange(oversized: number, width = 4032, height = 3024) {
      const bitmap = fakeBitmap(width, height);
      vi.stubGlobal('createImageBitmap', () => Promise.resolve(bitmap));
      const canvas = stubOffscreenCanvas();
      let encodes = 0;
      canvas.convertToBlob.mockImplementation(() => {
        encodes += 1;
        return Promise.resolve(jpegBlob(MAX_PHOTO_BYTES + (encodes <= oversized ? 1 : 0)));
      });
      const qualities = () => canvas.convertToBlob.mock.calls.map(([options]) => options?.quality);
      const sizes = () => canvas.canvases.map(({ initialSize }) => initialSize);
      return { ...canvas, bitmap, qualities, sizes };
    }

    const ladder = [0.82, 0.72, 0.62];
    const allQualities = [...ladder, ...ladder, ...ladder];
    const allSizes: [number, number][] = [
      [1280, 960],
      [1024, 768],
      [819, 614],
    ];

    it.each([
      ['fits exactly at q0.82', 0, 1280, 960],
      ['needs q0.72', 1, 1280, 960],
      ['needs q0.62', 2, 1280, 960],
      ['needs one downscale', 3, 1024, 768],
      ['needs one downscale and q0.72', 4, 1024, 768],
      ['needs two downscales', 6, 819, 614],
      ['only fits on the last attempt', 8, 819, 614],
    ])('returns the first output that %s', async (_label, oversized, width, height) => {
      const { qualities, sizes, canvases, context, bitmap } = arrange(oversized);

      const result = await sanitizeImageFile(photoFile());

      expect(result).toMatchObject({ ok: true, width, height });
      expect(result.ok && result.blob.size).toBe(MAX_PHOTO_BYTES);
      expect(qualities()).toEqual(allQualities.slice(0, oversized + 1));
      expect(sizes()).toEqual(allSizes.slice(0, Math.floor(oversized / 3) + 1));
      expect(context.drawImage).toHaveBeenLastCalledWith(bitmap, 0, 0, width, height);
      expect(canvases.every((canvas) => canvas.width === 0)).toBe(true);
      expect(bitmap.close).toHaveBeenCalledOnce();
    });

    it('shrinks a small image relative to its own size', async () => {
      const { sizes } = arrange(6, 600, 800);

      await expect(sanitizeImageFile(photoFile())).resolves.toMatchObject({
        ok: true,
        width: 384,
        height: 512,
      });
      expect(sizes()).toEqual([
        [600, 800],
        [480, 640],
        [384, 512],
      ]);
    });

    it('fails as too_large after the last attempt, and counts as a skipped file', async () => {
      const { qualities, sizes, canvases, bitmap } = arrange(Number.POSITIVE_INFINITY);
      const onProgress = vi.fn();

      await expect(sanitizeMany([photoFile()], { onProgress })).resolves.toEqual([
        { ok: false, reason: 'too_large' },
      ]);
      expect(onProgress).toHaveBeenCalledWith({ completed: 1, failed: 1, total: 1 });
      expect(qualities()).toEqual(allQualities);
      expect(sizes()).toEqual(allSizes);
      expect(canvases.every((canvas) => canvas.width === 0)).toBe(true);
      expect(bitmap.close).toHaveBeenCalledOnce();
    });
  });

  describe('<img> fallback', () => {
    it.each([
      ['createImageBitmap is missing', undefined],
      ['createImageBitmap rejects', () => Promise.reject(new Error('unsupported'))],
    ])('is used when %s, and revokes the object URL', async (_label, createBitmap) => {
      vi.stubGlobal('createImageBitmap', createBitmap);
      stubImage('load', 3024, 4032);
      const { context } = stubOffscreenCanvas();
      const file = photoFile();

      const result = await sanitizeImageFile(file);

      expect(result).toMatchObject({ ok: true, width: 960, height: 1280 });
      expect(context.drawImage).toHaveBeenCalledOnce();
      expect(createObjectURL).toHaveBeenCalledWith(file);
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:photo');
    });

    it('revokes the object URL when drawing fails', async () => {
      vi.stubGlobal('createImageBitmap', undefined);
      stubImage('load', 100, 100);
      stubOffscreenCanvas().context.drawImage.mockImplementation(() => {
        throw new Error('draw failed');
      });

      await expect(sanitizeImageFile(photoFile())).resolves.toEqual({
        ok: false,
        reason: 'encode_failed',
      });
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:photo');
    });
  });

  describe('failures', () => {
    it('reports a file neither decoder can read', async () => {
      vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('corrupt')));
      stubImage('error');

      await expect(sanitizeImageFile(photoFile())).resolves.toEqual({
        ok: false,
        reason: 'decode_failed',
      });
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:photo');
    });

    it('reports an image without dimensions', async () => {
      const bitmap = fakeBitmap(0, 0);
      vi.stubGlobal('createImageBitmap', () => Promise.resolve(bitmap));

      await expect(sanitizeImageFile(photoFile())).resolves.toEqual({
        ok: false,
        reason: 'decode_failed',
      });
      expect(bitmap.close).toHaveBeenCalledOnce();
    });

    it.each([
      ['encoding rejects', () => Promise.reject(new Error('out of memory'))],
      ['the output is not a JPEG', () => Promise.resolve(new Blob(['x'], { type: 'image/png' }))],
      ['the output is empty', () => Promise.resolve(new Blob([], { type: 'image/jpeg' }))],
    ])('reports when %s, and still releases everything', async (_label, encode) => {
      const bitmap = fakeBitmap(100, 100);
      vi.stubGlobal('createImageBitmap', () => Promise.resolve(bitmap));
      const { convertToBlob, canvases } = stubOffscreenCanvas();
      convertToBlob.mockImplementation(encode);

      await expect(sanitizeImageFile(photoFile())).resolves.toEqual({
        ok: false,
        reason: 'encode_failed',
      });
      expect(bitmap.close).toHaveBeenCalledOnce();
      expect(canvases[0]).toMatchObject({ width: 0, height: 0 });
    });

    it('reports when no canvas context exists at all', async () => {
      vi.stubGlobal('createImageBitmap', () => Promise.resolve(fakeBitmap(100, 100)));
      vi.stubGlobal('OffscreenCanvas', undefined);
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

      await expect(sanitizeImageFile(photoFile())).resolves.toEqual({
        ok: false,
        reason: 'encode_failed',
      });
    });
  });
});

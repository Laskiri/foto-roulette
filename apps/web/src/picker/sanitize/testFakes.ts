// Stand-ins for the browser image APIs, which jsdom lacks. Imported by tests only.
import { vi } from 'vitest';

export interface FakeBitmap {
  width: number;
  height: number;
  close: ReturnType<typeof vi.fn>;
}

export function fakeBitmap(width: number, height: number): FakeBitmap {
  return { width, height, close: vi.fn() };
}

export function fakeContext() {
  return { fillStyle: '', imageSmoothingQuality: 'low', fillRect: vi.fn(), drawImage: vi.fn() };
}

export const jpegBlob = (bytes = 4) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });

/** Installs a fake `OffscreenCanvas` and returns what it records. */
export function stubOffscreenCanvas({ hasContext = true } = {}) {
  const context = fakeContext();
  const convertToBlob = vi.fn<(options?: ImageEncodeOptions) => Promise<Blob>>(() =>
    Promise.resolve(jpegBlob()),
  );
  const canvases: FakeOffscreenCanvas[] = [];

  class FakeOffscreenCanvas {
    readonly initialSize: [number, number];
    constructor(
      public width: number,
      public height: number,
    ) {
      this.initialSize = [width, height];
      canvases.push(this);
    }
    getContext() {
      return hasContext ? context : null;
    }
    convertToBlob = convertToBlob;
  }

  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  return { context, convertToBlob, canvases };
}

export const photoFile = (name = 'photo.jpg', bytes: BlobPart = 'bytes') =>
  new File([bytes], name, { type: 'image/jpeg' });

export const ascii = (text: string) => new TextEncoder().encode(text);

// The byte fixtures below are structurally valid skeletons, not decodable images.

/** A JPEG segment: marker, length (counting itself) and payload. */
function segment(marker: number, payload: ArrayLike<number>): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...Array.from(payload)];
}

export function jpegBytes({ thumbnail = false } = {}): Uint8Array<ArrayBuffer> {
  // An EXIF thumbnail is a whole JPEG, end marker included, inside an APP1 segment.
  const exif = thumbnail ? segment(0xe1, [...ascii('Exif'), 0xff, 0xd8, 0xff, 0xd9]) : [];
  return Uint8Array.of(
    ...[0xff, 0xd8],
    ...segment(0xe0, ascii('JFIF')),
    ...exif,
    ...segment(0xda, [1, 2, 3]),
    ...[0x12, 0xff, 0x00, 0x34, 0x56],
    ...[0xff, 0xd9],
  );
}

/** A PNG chunk with a dummy checksum. */
function chunk(type: string, data: ArrayLike<number>): number[] {
  const length = data.length;
  return [0, 0, length >> 8, length & 0xff, ...ascii(type), ...Array.from(data), 0, 0, 0, 0];
}

export function pngBytes(data = 'pixels'): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', new Uint8Array(13)),
    ...chunk('IDAT', ascii(data)),
    ...chunk('IEND', []),
  );
}

export function webpBytes(): Uint8Array<ArrayBuffer> {
  const body = ascii('WEBPVP8 pixels');
  return Uint8Array.of(...ascii('RIFF'), body.length, 0, 0, 0, ...body);
}

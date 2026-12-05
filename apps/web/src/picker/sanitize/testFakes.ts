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

export const photoFile = (name = 'photo.jpg') => new File(['bytes'], name, { type: 'image/jpeg' });

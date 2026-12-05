import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeImageFile } from './sanitizeImageFile';
import { sanitizeMany, type SanitizeProgress } from './sanitizeMany';
import { fakeBitmap, photoFile, stubOffscreenCanvas } from './testFakes';

let inFlight = 0;
let peak = 0;

/**
 * Fakes a decoder that takes a while. A file named `<width>-<delay>` decodes to that width after
 * that many milliseconds; `bad-<delay>` fails.
 */
function slowDecode(file: File) {
  const [width, delay] = file.name.split('-');
  inFlight += 1;
  peak = Math.max(peak, inFlight);
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      inFlight -= 1;
      if (width === 'bad') reject(new Error('corrupt'));
      else resolve(fakeBitmap(Number(width), 10));
    }, Number(delay));
  });
}

/** Ten files with uneven delays, so they finish out of order. */
const batch = () =>
  Array.from({ length: 10 }, (_, i) => photoFile(`${100 + i}-${((i * 7) % 5) * 10 + 5}`));

async function run<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return promise;
}

beforeEach(() => {
  vi.useFakeTimers();
  inFlight = 0;
  peak = 0;
  vi.stubGlobal('createImageBitmap', slowDecode);
  // The <img> fallback fails too, so `bad` files are failures.
  vi.stubGlobal(
    'Image',
    class {
      onerror: (() => void) | null = null;
      set src(_url: string) {
        queueMicrotask(() => this.onerror?.());
      }
      removeAttribute() {}
    },
  );
  Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => {} });
  stubOffscreenCanvas();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('sanitizeMany', () => {
  it('never decodes more than 3 files at once', async () => {
    const results = await run(sanitizeMany(batch()));

    expect(results).toHaveLength(10);
    expect(peak).toBe(3);
  });

  it('honours a lower concurrency and caps a higher one', async () => {
    await run(sanitizeMany(batch(), { concurrency: 2 }));
    expect(peak).toBe(2);

    peak = 0;
    await run(sanitizeMany(batch(), { concurrency: 8 }));
    expect(peak).toBe(3);
  });

  it('shares the cap between overlapping batches and single calls', async () => {
    const all = Promise.all([
      sanitizeMany(batch()),
      sanitizeMany(batch()),
      sanitizeImageFile(photoFile('50-1')),
    ]);

    const [first, second, single] = await run(all);

    expect(peak).toBe(3);
    expect([...first, ...second, single].every((result) => result.ok)).toBe(true);
  });

  it('returns results in input order', async () => {
    const results = await run(sanitizeMany(batch()));

    expect(results.map((result) => result.ok && result.width)).toEqual(
      Array.from({ length: 10 }, (_, i) => 100 + i),
    );
  });

  it('keeps going past bad files and reports progress after each file', async () => {
    const progress: SanitizeProgress[] = [];
    const files = ['100-30', 'bad-5', '102-10', 'bad-1', '104-5'].map(photoFile);

    const results = await run(sanitizeMany(files, { onProgress: (p) => progress.push(p) }));

    expect(results.map((result) => result.ok)).toEqual([true, false, true, false, true]);
    expect(progress.map((p) => p.completed)).toEqual([1, 2, 3, 4, 5]);
    expect(progress.at(-1)).toEqual({ completed: 5, failed: 2, total: 5 });
  });

  it('resolves an empty batch without progress', async () => {
    const onProgress = vi.fn();

    await expect(sanitizeMany([], { onProgress })).resolves.toEqual([]);
    expect(onProgress).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects a concurrency of %s', async (concurrency) => {
    await expect(sanitizeMany(batch(), { concurrency })).rejects.toThrow(RangeError);
  });
});

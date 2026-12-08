import piexif from 'piexifjs';
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_SIDE, sanitizeImageFile } from './index';
import fixtureUrl from './fixtures/exif-gps-orientation-6.jpg?url';
import pngFixtureUrl from './fixtures/split-halves-1600x1200.png?url';

// Real-browser checks of sanitizeImageFile(): Chromium decodes the fixture, and the bytes of the
// result are inspected directly.

const SOI = [0xff, 0xd8, 0xff];
const APP1 = 0xe1;
const SOF0 = 0xc0;
const SOS = 0xda;
const EXIF_ASCII = [0x45, 0x78, 0x69, 0x66]; // "Exif"
const ORIENTATION_TAG = 274;
const EXPECTED_ORIENTATION = 6;

type Rgb = [red: number, green: number, blue: number];
const RED: Rgb = [214, 40, 40]; // #d62828, as drawn by the fixture generator
const BLUE: Rgb = [29, 78, 216]; // #1d4ed8
const WHITE: Rgb = [255, 255, 255];

/** JPEG is lossy, so each channel may differ from the drawn colour by this much. */
const COLOUR_TOLERANCE = 40;

function expectColour(actual: Rgb, expected: Rgb): void {
  const difference = Math.max(
    ...actual.map((value, index) => Math.abs(value - (expected[index] ?? 0))),
  );
  expect(difference, `colour ${actual.join(',')} is not ${expected.join(',')}`).toBeLessThanOrEqual(
    COLOUR_TOLERANCE,
  );
}

/** Decodes a blob and returns the colour of one pixel. */
async function pixelAt(blob: Blob, x: number, y: number): Promise<Rgb> {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas context');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const [red = 0, green = 0, blueValue = 0] = context.getImageData(x, y, 1, 1).data;
  return [red, green, blueValue];
}

async function loadBytes(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Fixture not served: ${response.status} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

function toDataUrl(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function indexOfSequence(bytes: Uint8Array, sequence: number[]): number {
  for (let index = 0; index + sequence.length <= bytes.length; index++) {
    if (sequence.every((value, offset) => bytes[index + offset] === value)) return index;
  }
  return -1;
}

/** Reads height and width from the SOF0 segment, i.e. the pixel grid as stored in the file. */
function frameDimensions(bytes: Uint8Array): [height: number, width: number] {
  let position = 2;
  while (position + 4 <= bytes.length && bytes[position] === 0xff) {
    const code = bytes[position + 1] ?? 0;
    if (code === SOF0) {
      const height = ((bytes[position + 5] ?? 0) << 8) | (bytes[position + 6] ?? 0);
      const width = ((bytes[position + 7] ?? 0) << 8) | (bytes[position + 8] ?? 0);
      return [height, width];
    }
    if (code === SOS) break;
    position += 2 + (((bytes[position + 2] ?? 0) << 8) | (bytes[position + 3] ?? 0));
  }
  throw new Error('No SOF0 segment in fixture');
}

/** Lists the marker codes that appear before the start-of-scan segment. */
function markerCodesBeforeScan(bytes: Uint8Array): number[] {
  const codes: number[] = [];
  let position = 2;
  while (position + 4 <= bytes.length && bytes[position] === 0xff) {
    const code = bytes[position + 1] ?? 0;
    codes.push(code);
    if (code === SOS) break;
    const length = ((bytes[position + 2] ?? 0) << 8) | (bytes[position + 3] ?? 0);
    position += 2 + length;
  }
  return codes;
}

describe('EXIF/GPS fixture', () => {
  it('contains an APP1/Exif segment with GPS data and orientation 6', async () => {
    const bytes = await loadBytes(fixtureUrl);

    expect(startsWith(bytes, SOI)).toBe(true);
    expect(markerCodesBeforeScan(bytes)).toContain(APP1);
    expect(indexOfSequence(bytes, EXIF_ASCII)).toBeGreaterThan(0);

    const exif = piexif.load(toDataUrl(bytes));
    expect(exif['0th']?.[ORIENTATION_TAG]).toBe(EXPECTED_ORIENTATION);
    expect(exif.GPS?.[piexif.GPSIFD.GPSLatitude]).toBeDefined();
    expect(exif.GPS?.[piexif.GPSIFD.GPSLongitude]).toBeDefined();
  });

  it('is stored landscape in the JPEG frame and displayed portrait by the browser', async () => {
    const bytes = await loadBytes(fixtureUrl);
    const file = new File([bytes], 'exif-gps-orientation-6.jpg', { type: 'image/jpeg' });

    const [frameHeight, frameWidth] = frameDimensions(bytes);
    expect([frameWidth, frameHeight]).toEqual([1600, 1200]);

    const displayed = await createImageBitmap(file, { imageOrientation: 'from-image' });
    expect([displayed.width, displayed.height]).toEqual([1200, 1600]);
    displayed.close();
  });
});

describe('sanitizeImageFile() in Chromium', () => {
  it('strips the EXIF/GPS metadata, caps the longest side and applies the orientation', async () => {
    const bytes = await loadBytes(fixtureUrl);
    const file = new File([bytes], 'exif-gps-orientation-6.jpg', { type: 'image/jpeg' });

    const result = await sanitizeImageFile(file);
    if (!result.ok) throw new Error(`sanitizeImageFile failed: ${result.reason}`);

    expect(result.blob.type).toBe('image/jpeg');
    const output = new Uint8Array(await result.blob.arrayBuffer());

    expect(startsWith(output, SOI)).toBe(true);
    expect(markerCodesBeforeScan(output)).not.toContain(APP1);
    expect(indexOfSequence(output, EXIF_ASCII)).toBe(-1);

    expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(MAX_IMAGE_SIDE);
    // Stored 1600x1200 with orientation 6 is displayed 1200x1600, scaled to 960x1280.
    expect([result.width, result.height]).toEqual([960, 1280]);
    expect(result.width).toBeLessThan(result.height);

    // The output must be a decodable JPEG whose pixels match the reported size.
    const decoded = await createImageBitmap(result.blob);
    expect([decoded.width, decoded.height]).toEqual([result.width, result.height]);
    decoded.close();

    // Size alone cannot tell a correct orientation from a 180 degree turn, so sample the colours.
    // Displayed after orientation 6: red on top, blue below, white in the top-right corner.
    const { width, height } = result;
    const top = await pixelAt(result.blob, Math.round(width / 2), Math.round(height / 4));
    const bottom = await pixelAt(result.blob, Math.round(width / 2), Math.round((height * 3) / 4));
    const corner = await pixelAt(result.blob, width - 16, 16);
    expectColour(top, RED);
    expectColour(bottom, BLUE);
    expectColour(corner, WHITE);
  });
});

describe('sanitizeImageFile() rejects truncated files', () => {
  it('returns decode_failed for a JPEG cut in half', async () => {
    const bytes = await loadBytes(fixtureUrl);
    const file = new File([bytes.slice(0, bytes.length / 2)], 'truncated.jpg', {
      type: 'image/jpeg',
    });
    expect(await sanitizeImageFile(file)).toEqual({ ok: false, reason: 'decode_failed' });
  });

  it('returns decode_failed for a PNG cut in half', async () => {
    const bytes = await loadBytes(pngFixtureUrl);
    const file = new File([bytes.slice(0, bytes.length / 2)], 'truncated.png', {
      type: 'image/png',
    });
    expect(await sanitizeImageFile(file)).toEqual({ ok: false, reason: 'decode_failed' });
  });

  it('accepts a complete PNG of the same picture', async () => {
    const bytes = await loadBytes(pngFixtureUrl);
    const file = new File([bytes], 'split-halves.png', { type: 'image/png' });
    const result = await sanitizeImageFile(file);
    expect(result.ok).toBe(true);
  });

  it('accepts a JPEG with bytes after its end-of-image marker, and still orients it', async () => {
    const bytes = await loadBytes(fixtureUrl);
    const trailing = new Uint8Array(bytes.length + 64);
    trailing.set(bytes);
    trailing.fill(0x42, bytes.length);
    const file = new File([trailing], 'trailing.jpg', { type: 'image/jpeg' });

    const result = await sanitizeImageFile(file);
    if (!result.ok) throw new Error(`sanitizeImageFile failed: ${result.reason}`);
    expect([result.width, result.height]).toEqual([960, 1280]);
  });
});

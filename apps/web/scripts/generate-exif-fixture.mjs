// Regenerates the EXIF/GPS test fixture used by the browser tests.
//
// The base image is drawn and JPEG-encoded by Chromium (the same engine the tests run in), then
// piexifjs writes an APP1/Exif segment with an orientation tag (6 = rotate 90 CW to display) and a
// GPS IFD. The coordinates are synthetic. Run with `npm run fixture:exif -w @foto-roulette/web`.

/* global document, process */
import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { chromium } from 'playwright';
import piexif from 'piexifjs';

const FIXTURES = new URL('../src/picker/sanitize/fixtures/', import.meta.url);
const OUTPUT = fileURLToPath(new URL('exif-gps-orientation-6.jpg', FIXTURES));
// The same picture as a PNG without metadata, for the truncated-PNG browser test.
const PNG_OUTPUT = fileURLToPath(new URL('split-halves-1600x1200.png', FIXTURES));

// Stored landscape (1600x1200). With orientation 6 it is displayed portrait (1200x1600).
const STORED_WIDTH = 1600;
const STORED_HEIGHT = 1200;

const browser = await chromium.launch();
let baseDataUrl;
let basePngDataUrl;
try {
  const page = await browser.newPage();
  ({ jpeg: baseDataUrl, png: basePngDataUrl } = await page.evaluate(
    ([width, height]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No 2D canvas context');
      // Left half red, right half blue, with a diagonal stripe so orientation is visible.
      context.fillStyle = '#d62828';
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = '#1d4ed8';
      context.fillRect(width / 2, 0, width / 2, height);
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(160, 0);
      context.lineTo(0, 160);
      context.fill();
      return {
        jpeg: canvas.toDataURL('image/jpeg', 0.9),
        png: canvas.toDataURL('image/png'),
      };
    },
    [STORED_WIDTH, STORED_HEIGHT],
  ));
} finally {
  await browser.close();
}

const exif = {
  '0th': {
    [piexif.ImageIFD.Make]: 'FotoRoulette',
    [piexif.ImageIFD.Model]: 'Fixture',
    [piexif.ImageIFD.Orientation]: 6,
    [piexif.ImageIFD.DateTime]: '2026:01:01 12:00:00',
  },
  Exif: {
    [piexif.ExifIFD.DateTimeOriginal]: '2026:01:01 12:00:00',
  },
  GPS: {
    [piexif.GPSIFD.GPSLatitudeRef]: 'N',
    [piexif.GPSIFD.GPSLatitude]: [
      [55, 1],
      [40, 1],
      [3000, 100],
    ],
    [piexif.GPSIFD.GPSLongitudeRef]: 'E',
    [piexif.GPSIFD.GPSLongitude]: [
      [12, 1],
      [34, 1],
      [5000, 100],
    ],
    [piexif.GPSIFD.GPSAltitudeRef]: 0,
    [piexif.GPSIFD.GPSAltitude]: [10, 1],
  },
  thumbnail: null,
};

const withExif = piexif.insert(piexif.dump(exif), baseDataUrl);
const base64 = withExif.slice(withExif.indexOf(',') + 1);
await writeFile(OUTPUT, Buffer.from(base64, 'base64'));
await writeFile(PNG_OUTPUT, Buffer.from(basePngDataUrl.split(',')[1], 'base64'));
process.stdout.write(`Wrote ${OUTPUT} and ${PNG_OUTPUT}\n`);

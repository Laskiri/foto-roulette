import type { ImageSize } from './resize';

/** A decoded image with its EXIF orientation already applied. */
export interface DecodedImage extends ImageSize {
  source: CanvasImageSource;
  /** Frees the decoded pixels. Must be called exactly once. */
  release: () => void;
}

/** Decodes with `createImageBitmap`, falling back to an `<img>` element. Rejects if both fail. */
export async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Some browsers reject formats or options here that an <img> element still handles.
    }
  }
  return decodeWithImageElement(file);
}

function decodeWithImageElement(file: Blob): Promise<DecodedImage> {
  const url = URL.createObjectURL(file);
  return new Promise<DecodedImage>((resolve, reject) => {
    const image = new Image();
    const release = () => {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
    image.onload = () => {
      // Browsers apply EXIF orientation to <img> by default, including the natural dimensions.
      resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight, release });
    };
    image.onerror = () => {
      release();
      reject(new Error('The image could not be decoded'));
    };
    image.src = url;
  });
}

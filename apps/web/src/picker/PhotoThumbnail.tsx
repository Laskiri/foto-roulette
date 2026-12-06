import { useEffect, useRef } from 'react';

/** Shows a sanitized photo. Its object URL lives exactly as long as the thumbnail shows that blob. */
export function PhotoThumbnail({ blob, alt }: { blob: Blob; alt: string }) {
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const element = image.current;
    const url = URL.createObjectURL(blob);
    if (element) element.src = url;
    return () => {
      element?.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  return <img ref={image} className="fr-picker__image" alt={alt} decoding="async" />;
}

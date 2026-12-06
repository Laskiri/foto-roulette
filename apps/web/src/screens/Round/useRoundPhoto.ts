import { useEffect, useRef, useState } from 'react';

export type PhotoStatus = 'loading' | 'ready' | 'failed';

/**
 * Tracks the `<img>` that gets `ref`: `ready` once it is decoded and can be painted at once. Give
 * the element `key={attempt}`, so that `retry` fetches the photo again with a fresh one.
 */
export function useRoundPhoto() {
  const ref = useRef<HTMLImageElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<PhotoStatus>('loading');

  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    let current = true;
    // Started inside the chain, so that a throwing `decode` also ends up as `failed`.
    void Promise.resolve()
      .then(() => image.decode())
      .then(
        () => current && setStatus('ready'),
        () => current && setStatus('failed'),
      );
    return () => {
      current = false;
    };
  }, [attempt]);

  function retry(): void {
    setStatus('loading');
    setAttempt((previous) => previous + 1);
  }

  return { ref, attempt, status, retry };
}

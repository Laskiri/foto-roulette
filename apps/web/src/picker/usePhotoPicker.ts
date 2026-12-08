import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  initialPickerState,
  isPending,
  isReady,
  pickerReducer,
  type PickerAction,
  type PickerConfig,
} from './pickerState';
import { MAX_CONCURRENT_DECODES, sanitizeMany, type SanitizeProgress } from './sanitize';

/** A drawn photo that is safe to upload. */
export interface PickedPhoto {
  /** Stable for as long as the photo stays in the play set. */
  id: number;
  /** The sanitized JPEG, never the original file. */
  blob: Blob;
  width: number;
  height: number;
  /** True for at most one photo of the selection, and only in plant mode. */
  planted: boolean;
}

export interface PickerSelection {
  /** The drawn photos that have been sanitized, in grid order. */
  photos: readonly PickedPhoto[];
  /** True while drawn photos are still being sanitized. */
  processing: boolean;
}

/**
 * Runs the picker state and sanitizes drawn photos. The reducer is applied here rather than through
 * `useReducer`, so the injected RNG is consumed exactly once per action, also in Strict Mode.
 */
export function usePhotoPicker(
  config: PickerConfig,
  onChange: (selection: PickerSelection) => void,
) {
  const [state, setState] = useState(initialPickerState);
  const [progress, setProgress] = useState<SanitizeProgress | null>(null);
  const stateRef = useRef(initialPickerState);
  const latest = useRef({ config, onChange });
  const busy = useRef(false);
  const mounted = useRef(true);

  useLayoutEffect(() => {
    latest.current = { config, onChange };
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const apply = useCallback((action: PickerAction) => {
    const previous = stateRef.current;
    const next = pickerReducer(previous, action, latest.current.config);
    if (next === previous) return;
    stateRef.current = next;
    setState(next);

    const photos = next.drawn.filter(isReady);
    const processing = next.drawn.some(isPending);
    const before = previous.drawn.filter(isReady);
    const samePhotos =
      photos.length === before.length && photos.every((photo, i) => photo === before[i]);
    const samePlant = next.plantedId === previous.plantedId;
    if (samePhotos && samePlant && processing === previous.drawn.some(isPending)) return;
    latest.current.onChange({
      photos: photos.map(({ id, blob, width, height }) => ({
        id,
        blob,
        width,
        height,
        planted: latest.current.config.settings.plantMode && id === next.plantedId,
      })),
      processing,
    });
  }, []);

  /** Sanitizes pending photos, one batch at a time, until none are left. */
  const processPending = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const report = (next: SanitizeProgress | null) => {
      if (mounted.current) setProgress(next);
    };
    try {
      let pending = stateRef.current.drawn.filter(isPending);
      while (mounted.current && pending.length > 0) {
        report({ completed: 0, failed: 0, total: pending.length });
        const results = await sanitizeMany(
          pending.map((photo) => photo.file),
          { concurrency: MAX_CONCURRENT_DECODES, onProgress: report },
        );
        if (!mounted.current) break;
        const batch = pending;
        apply({
          type: 'sanitized',
          outcomes: results.flatMap((result, i) => {
            const photo = batch[i];
            return photo ? [{ id: photo.id, result }] : [];
          }),
        });
        pending = stateRef.current.drawn.filter(isPending);
      }
    } finally {
      busy.current = false;
      report(null);
    }
  }, [apply]);

  const dispatch = useCallback(
    (action: PickerAction) => {
      apply(action);
      void processPending();
    },
    [apply, processPending],
  );

  return { state, progress, dispatch };
}

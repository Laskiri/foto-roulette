import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { OwnPhoto } from '@foto-roulette/shared';
import type { PickerSelection } from '../usePhotoPicker';
import { ServerPool, type PoolPhoto, type UploadFailure, type UploadProgress } from './serverPool';
import type { UploadErrorCode, UploadTransport } from './transport';

export type UploadPhase =
  | { name: 'editing' }
  | { name: 'uploading'; progress: UploadProgress | null }
  | { name: 'failed'; failures: readonly UploadFailure[]; uploaded: number }
  | { name: 'ready'; uploaded: number };

export interface PhotoUploadOptions {
  transport: UploadTransport;
  onReady: (ready: boolean) => void;
  minPhotos: number;
  plantMode: boolean;
  /** The player's own photos on the server (`RoomSnapshot.you.photos`), if the screen has them. */
  serverPhotos?: readonly OwnPhoto[] | undefined;
}

/** Drives the upload of the picker's selection and the ready state that follows it. */
export function usePhotoUpload(options: PhotoUploadOptions) {
  const [selection, setSelection] = useState<PickerSelection>({ photos: [], processing: false });
  const [phase, setPhase] = useState<UploadPhase>({ name: 'editing' });
  const [deleteError, setDeleteError] = useState<UploadErrorCode | null>(null);
  const [pool] = useState(() => new ServerPool());
  const latest = useRef(options);
  const photos = useRef<PickerSelection['photos']>([]);
  const busy = useRef(false);
  const mounted = useRef(true);

  useLayoutEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** The selection as it should be on the server. */
  const desired = (): PoolPhoto[] =>
    photos.current.map(({ id, blob, planted }) => ({
      id,
      blob,
      planted: latest.current.plantMode && planted,
    }));

  const selectionChanged = useCallback(
    (next: PickerSelection) => {
      photos.current = next.photos;
      setSelection(next);
      // Failures describe the previous selection.
      setPhase((current) => (current.name === 'failed' ? { name: 'editing' } : current));
      void pool.removeDropped(next.photos, latest.current.transport).then((error) => {
        if (error !== null && mounted.current) setDeleteError(error);
      });
    },
    [pool],
  );

  // Deletes server photos the pool does not know about, such as the copy a retried upload leaves
  // behind when its first response was lost. Runs when the list changes and when an upload ends.
  const serverPhotos = options.serverPhotos;
  useEffect(() => {
    if (!serverPhotos || phase.name === 'uploading' || busy.current) return;
    void pool.reconcile(serverPhotos, latest.current.transport).then((error) => {
      if (error !== null && mounted.current) setDeleteError(error);
    });
  }, [serverPhotos, phase.name, pool]);

  const becomeReady = (uploaded: number) => {
    setPhase({ name: 'ready', uploaded });
    latest.current.onReady(true);
  };

  const upload = async () => {
    if (busy.current) return;
    busy.current = true;
    setDeleteError(null);
    setPhase({ name: 'uploading', progress: null });
    const batch = desired();
    const result = await pool.sync(batch, {
      transport: latest.current.transport,
      onProgress: (progress) => {
        if (mounted.current) setPhase({ name: 'uploading', progress });
      },
      isCancelled: () => !mounted.current,
    });
    busy.current = false;
    if (!mounted.current) return;
    const uploaded = pool.countStored(batch);
    if (result.deleteError !== null) {
      setDeleteError(result.deleteError);
      setPhase({ name: 'editing' });
    } else if (result.failures.length > 0) {
      setPhase({ name: 'failed', failures: result.failures, uploaded });
    } else {
      becomeReady(uploaded);
    }
  };

  /** Goes on without the photos that failed. */
  const continueAnyway = () => {
    if (phase.name !== 'failed' || phase.uploaded < latest.current.minPhotos) return;
    becomeReady(phase.uploaded);
  };

  /** Reopens the pool before the host starts. */
  const edit = () => {
    if (phase.name !== 'ready') return;
    setPhase({ name: 'editing' });
    latest.current.onReady(false);
  };

  return { selection, phase, deleteError, selectionChanged, upload, continueAnyway, edit };
}

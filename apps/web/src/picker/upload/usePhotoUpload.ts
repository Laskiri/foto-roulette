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

/** Which delete failed, as each has its own Danish text. */
export type DeleteFailureKind = 'dropped' | 'stray' | 'planted';
export interface DeleteFailure {
  kind: DeleteFailureKind;
  code: UploadErrorCode;
}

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
  const [phase, setPhaseState] = useState<UploadPhase>({ name: 'editing' });
  const [deleteError, setDeleteError] = useState<DeleteFailure | null>(null);
  const [pool] = useState(() => new ServerPool());
  const latest = useRef(options);
  const photos = useRef<PickerSelection['photos']>([]);
  const busy = useRef(false);
  const phaseRef = useRef<UploadPhase>({ name: 'editing' });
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

  const setPhase = useCallback((next: UploadPhase | ((current: UploadPhase) => UploadPhase)) => {
    phaseRef.current = typeof next === 'function' ? next(phaseRef.current) : next;
    setPhaseState(phaseRef.current);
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
        if (error !== null && mounted.current) setDeleteError({ kind: 'dropped', code: error });
      });
    },
    [pool, setPhase],
  );

  /**
   * Deletes the server photos the pool does not know about (see `ServerPool.reconcile`). The server
   * marks a player as not ready after every delete, so when this happens while the player is ready,
   * ready is sent again.
   */
  const reconcile = async () => {
    const { serverPhotos } = latest.current;
    if (!serverPhotos) return;
    const { error, deleted } = await pool.reconcile(serverPhotos, latest.current.transport);
    if (!mounted.current) return;
    // `wrong_phase` means the game has started, where the photos no longer matter.
    if (error !== null && error !== 'wrong_phase') setDeleteError({ kind: 'stray', code: error });
    if (deleted > 0 && phaseRef.current.name === 'ready') latest.current.onReady(true);
  };

  // Runs when the server's list changes and when an upload round ends. A late list can still hold a
  // stray, because the server sends it after the response that created the copy.
  const serverPhotos = options.serverPhotos;
  useEffect(() => {
    if (!serverPhotos || phase.name === 'uploading' || busy.current) return;
    void reconcile();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `reconcile` only reads refs and `pool`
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
    // Strays of an earlier round first, so that they do not count towards the photo limit.
    await reconcile();
    const result = await pool.sync(batch, {
      transport: latest.current.transport,
      onProgress: (progress) => {
        if (mounted.current) setPhase({ name: 'uploading', progress });
      },
      isCancelled: () => !mounted.current,
    });
    // The copies this round left behind, if the server already lists them, before ready is sent.
    if (result.failures.length === 0 && result.deleteError === null) await reconcile();
    busy.current = false;
    if (!mounted.current) return;
    const uploaded = pool.countStored(batch);
    if (result.deleteError !== null) {
      setDeleteError({ kind: 'planted', code: result.deleteError });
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

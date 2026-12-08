import type { OwnPhoto } from '@foto-roulette/shared';
import { PhotoPicker } from './PhotoPicker';
import './PhotoPicker.css';
import { PhotoThumbnail } from './PhotoThumbnail';
import { resolveConfig, type PickerLimits, type PickerSettings, type Rng } from './pickerState';
import { UPLOAD_ERROR_MESSAGES, uploadCopy as copy } from './upload/messages';
import type { UploadTransport } from './upload/transport';
import { usePhotoUpload } from './upload/usePhotoUpload';

export interface PhotoSubmissionProps {
  /** Where the photos go, normally `createFetchTransport` with the player's session. */
  transport: UploadTransport;
  /**
   * Where ready is sent: `true` once the photos are uploaded, `false` when the player reopens the
   * pool. The screen that mounts this (#39) sends the WS `ready` event with this value.
   */
  onReady: (ready: boolean) => void;
  /**
   * The player's own photos as the server lists them (`RoomSnapshot.you.photos`). Photos listed
   * here that this component did not upload successfully, such as the stray copy of a retried
   * upload, are deleted. The screen that mounts this (#39) passes it from the room snapshot.
   *
   * Nothing is deleted until this instance has uploaded something itself, so mounting it after a
   * reload, or hidden in the middle of a game (where deletes would fail with `wrong_phase`), never
   * touches the photos already on the server.
   */
  serverPhotos?: readonly OwnPhoto[];
  settings?: Partial<PickerSettings>;
  limits?: Partial<PickerLimits>;
  rng?: Rng;
}

/**
 * The whole photo selection: picker, upload and ready state. The picker stays mounted in every state
 * and knows what is on the server, so hide this component rather than unmounting it.
 *
 * The component keeps its state for as long as it is mounted. `host_play_again` wipes the player's
 * photos on the server (`you.photos` becomes empty) and resets their ready flag, but this component
 * cannot see that, so the screen that mounts it (#39) must remount it, for example with a new `key`,
 * whenever the room returns to the lobby.
 */
export function PhotoSubmission({
  transport,
  onReady,
  serverPhotos,
  settings,
  limits,
  rng,
}: PhotoSubmissionProps) {
  const config = resolveConfig(limits, settings);
  const { minPhotos } = config.limits;
  const { selection, phase, deleteError, selectionChanged, upload, continueAnyway, edit } =
    usePhotoUpload({
      transport,
      onReady,
      minPhotos,
      plantMode: config.settings.plantMode,
      serverPhotos,
    });

  const uploading = phase.name === 'uploading';
  const ready = phase.name === 'ready';
  const canUpload = !selection.processing && selection.photos.length >= minPhotos;

  return (
    <div className="fr-picker">
      <div hidden={ready}>
        <PhotoPicker
          onChange={selectionChanged}
          disabled={uploading || ready}
          {...(settings && { settings })}
          {...(limits && { limits })}
          {...(rng && { rng })}
        />
      </div>

      {deleteError !== null && (
        <p role="alert" className="fr-picker__error">
          {copy.deleteFailed[deleteError.kind](UPLOAD_ERROR_MESSAGES[deleteError.code])}
        </p>
      )}

      {phase.name === 'editing' && (
        <button
          type="button"
          className="fr-picker__button fr-picker__button--ready"
          disabled={!canUpload}
          onClick={() => void upload()}
        >
          {copy.ready}
        </button>
      )}

      {phase.name === 'uploading' && (
        <div className="fr-picker__progress">
          <p aria-live="polite">
            {phase.progress
              ? copy.uploading(phase.progress.completed, phase.progress.total)
              : copy.preparing}
          </p>
          {phase.progress && (
            <progress value={phase.progress.completed} max={Math.max(phase.progress.total, 1)} />
          )}
        </div>
      )}

      {phase.name === 'failed' && (
        <div className="fr-picker__failures">
          <div role="alert">
            <strong>{copy.failedTitle(phase.failures.length)}</strong>
            <ul>
              {phase.failures.map(({ id, code }) => {
                const index = selection.photos.findIndex((photo) => photo.id === id);
                const photo = selection.photos[index];
                if (!photo) return null;
                return (
                  <li key={id}>
                    <PhotoThumbnail blob={photo.blob} alt={copy.failedThumbnail(index + 1)} />
                    <span>{copy.failure(index + 1, UPLOAD_ERROR_MESSAGES[code])}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          {phase.uploaded < minPhotos && <p>{copy.tooFewUploaded(phase.uploaded, minPhotos)}</p>}
          <div className="fr-picker__actions">
            <button type="button" className="fr-picker__button" onClick={() => void upload()}>
              {copy.retry}
            </button>
            {phase.uploaded >= minPhotos && (
              <button
                type="button"
                className="fr-picker__button fr-picker__button--ready"
                onClick={continueAnyway}
              >
                {copy.continueWith(phase.uploaded)}
              </button>
            )}
          </div>
        </div>
      )}

      {phase.name === 'ready' && (
        <div className="fr-picker__done">
          <h2 className="fr-picker__title">{copy.doneTitle}</h2>
          <p>{copy.doneText(phase.uploaded)}</p>
          <button type="button" className="fr-picker__button" onClick={edit}>
            {copy.edit}
          </button>
        </div>
      )}
    </div>
  );
}

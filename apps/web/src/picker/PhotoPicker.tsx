import { useRef, type ChangeEvent } from 'react';
import { pickerCopy as copy } from './copy';
import './PhotoPicker.css';
import { PhotoThumbnail } from './PhotoThumbnail';
import {
  acceptedCount,
  isBatchExhausted,
  isPending,
  isReady,
  redrawSize,
  resolveConfig,
  type PickerLimits,
  type PickerSettings,
  type Rng,
} from './pickerState';
import { skippedFilesMessage } from './sanitize';
import { usePhotoPicker, type PickerSelection } from './usePhotoPicker';

export interface PhotoPickerProps {
  /** Called whenever the set of drawn, sanitized photos or the processing flag changes. */
  onChange: (selection: PickerSelection) => void;
  settings?: Partial<PickerSettings>;
  limits?: Partial<PickerLimits>;
  /** Freezes the picker, for example while the photos are being uploaded. */
  disabled?: boolean;
  rng?: Rng;
}

/**
 * Lets a player pick a batch from the camera roll, draws a random play set from it and lets the
 * player veto photos. Only drawn photos are ever decoded.
 */
export function PhotoPicker({
  onChange,
  settings,
  limits,
  disabled = false,
  rng,
}: PhotoPickerProps) {
  const config = resolveConfig(limits, settings, rng);
  const { maxPick, minPhotos, recommendedPhotos, maxPhotos } = config.limits;
  const { state, progress, dispatch } = usePhotoPicker(config, onChange);
  const input = useRef<HTMLInputElement>(null);

  const hasBatch = acceptedCount(state) > 0;
  const batchFull = acceptedCount(state) >= maxPick;
  const processing = state.drawn.some(isPending);
  const { plantMode } = config.settings;
  const locked = disabled || processing;
  const readyCount = state.drawn.filter(isReady).length;
  const exhausted = isBatchExhausted(state);
  const missing = config.settings.playSetSize - state.drawn.length;
  const shortfall = state.replacementCapHit && !processing && !exhausted && missing > 0;

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Clearing the input releases its file list and lets the same photos be picked again.
    event.target.value = '';
    // The picker may have been frozen while the native file dialog was open.
    if (locked || batchFull) return;
    dispatch({ type: 'add', files });
  };
  const openFileDialog = () => input.current?.click();

  return (
    <section className="fr-picker">
      <h2 className="fr-picker__title">{copy.title}</h2>
      <p className="fr-picker__muted">{copy.intro(config.settings.playSetSize, maxPick)}</p>
      <p className="fr-picker__privacy">{copy.privacy}</p>

      <input
        ref={input}
        type="file"
        multiple
        accept="image/*"
        hidden
        disabled={locked || batchFull}
        onChange={addFiles}
        data-testid="photo-input"
      />
      <div className="fr-picker__actions">
        <button
          type="button"
          className="fr-picker__button fr-picker__button--pick"
          disabled={locked || batchFull}
          onClick={openFileDialog}
        >
          {hasBatch ? copy.addMore : copy.pick}
        </button>
        {hasBatch && (
          <button
            type="button"
            className="fr-picker__button fr-picker__button--redraw"
            disabled={locked || exhausted}
            onClick={() => dispatch({ type: 'redraw' })}
          >
            {copy.redraw(redrawSize(state, config))}
          </button>
        )}
      </div>

      <div role="status" className="fr-picker__notices">
        {state.overLimit > 0 && <p>{copy.overLimit(state.overLimit, maxPick)}</p>}
        {state.duplicates > 0 && <p>{copy.duplicates(state.duplicates)}</p>}
        {state.skipped > 0 && <p>{skippedFilesMessage(state.skipped)}</p>}
        {shortfall && <p>{copy.shortfall(missing)}</p>}
        {exhausted && (
          <p>
            {copy.exhausted}
            {!batchFull && ` ${copy.exhaustedAddMore}`}
          </p>
        )}
      </div>

      {state.drawn.length > 0 && (
        <>
          <p className="fr-picker__muted">{copy.vetoHint}</p>
          {plantMode && <p className="fr-picker__muted">{copy.plantHint}</p>}
          <ul className="fr-picker__grid">
            {state.drawn.map((photo, index) => (
              <li key={photo.id} className="fr-picker__tile">
                {photo.status === 'ready' ? (
                  <>
                    <PhotoThumbnail blob={photo.blob} alt={copy.photo(index + 1)} />
                    <button
                      type="button"
                      className="fr-picker__veto"
                      aria-label={copy.veto(index + 1)}
                      disabled={disabled}
                      onClick={() => dispatch({ type: 'veto', id: photo.id })}
                    >
                      ✕
                    </button>
                    {plantMode && (
                      <button
                        type="button"
                        className="fr-picker__plant"
                        aria-label={
                          state.plantedId === photo.id
                            ? copy.plantedPhoto(index + 1)
                            : copy.plantPhoto(index + 1)
                        }
                        aria-pressed={state.plantedId === photo.id}
                        disabled={disabled}
                        onClick={() => dispatch({ type: 'plant', id: photo.id })}
                      >
                        {state.plantedId === photo.id ? copy.planted : copy.plant}
                      </button>
                    )}
                  </>
                ) : (
                  <span
                    className="fr-picker__placeholder"
                    role="img"
                    aria-label={copy.pendingPhoto(index + 1)}
                  >
                    ⏳
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {processing && progress && (
        <div className="fr-picker__progress">
          <p aria-live="polite">{copy.progress(progress.completed, progress.total)}</p>
          <progress value={progress.completed} max={progress.total} />
        </div>
      )}

      <div className="fr-picker__counter">
        <strong>{copy.count(readyCount)}</strong>
        <span className="fr-picker__muted">
          {copy.range(minPhotos, recommendedPhotos, maxPhotos)}
        </span>
        {hasBatch && !processing && readyCount < minPhotos && (
          <span className="fr-picker__warning">{copy.tooFew(minPhotos - readyCount)}</span>
        )}
      </div>
    </section>
  );
}

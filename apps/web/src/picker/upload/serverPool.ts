// Keeps the player's photos on the server in step with the selection in the picker.
import type { OwnPhoto } from '@foto-roulette/shared';
import { createLimiter } from '../sanitize/limit';
import type { PickedPhoto } from '../usePhotoPicker';
import { UploadError, type UploadErrorCode, type UploadTransport } from './transport';

export const UPLOAD_CONCURRENCY = 3;
/** A failed request is repeated this many times. */
const RETRIES = 1;

export type PoolPhoto = Pick<PickedPhoto, 'id' | 'blob' | 'planted'>;

export interface UploadProgress {
  /** Uploads finished so far, including failed ones. */
  completed: number;
  total: number;
}

export interface UploadFailure {
  /** The picker's id of the photo. */
  id: number;
  code: UploadErrorCode;
}

export interface SyncResult {
  /** Set when a stale photo could not be deleted. Nothing is uploaded in that case. */
  deleteError: UploadErrorCode | null;
  failures: readonly UploadFailure[];
}

export interface SyncOptions {
  transport: UploadTransport;
  onProgress?: (progress: UploadProgress) => void;
  /** Once true, no further requests are started. */
  isCancelled?: () => boolean;
}

const errorCode = (error: unknown): UploadErrorCode =>
  error instanceof UploadError ? error.code : 'network';

async function withRetry<T>(request: () => Promise<T>, isCancelled: () => boolean): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (attempt >= RETRIES || isCancelled()) throw error;
    }
  }
}

const never = () => false;

/**
 * Remembers which picked photos are on the server. Photo ids of the picker are never reused, so an
 * id identifies one blob for good.
 *
 * CONTRACT-GAP: uploads carry no idempotency key and there is no endpoint listing the player's
 * photos. If the response to a successful upload is lost, the retry stores a second copy that this
 * client cannot know about, and so cannot delete.
 */
export class ServerPool {
  readonly #stored = new Map<number, OwnPhoto>();
  readonly #deleting = new Map<number, Promise<UploadErrorCode | null>>();

  readonly #deleteLimit = createLimiter(UPLOAD_CONCURRENCY);

  /** How many of `photos` are on the server. */
  countStored(photos: readonly PoolPhoto[]): number {
    return photos.filter((photo) => this.#stored.has(photo.id)).length;
  }

  /**
   * Deletes the stored photos that are no longer selected, so that a vetoed photo does not stay on
   * the server. Returns the first error, or `null`.
   */
  removeDropped(
    photos: readonly PoolPhoto[],
    transport: UploadTransport,
  ): Promise<UploadErrorCode | null> {
    const selected = new Set(photos.map((photo) => photo.id));
    return this.#remove(
      [...this.#stored.keys()].filter((id) => !selected.has(id)),
      transport,
    );
  }

  /** Makes the server hold exactly `photos`: deletes what is stale, then uploads what is missing. */
  async sync(
    photos: readonly PoolPhoto[],
    { transport, onProgress, isCancelled = never }: SyncOptions,
  ): Promise<SyncResult> {
    const wanted = new Map(photos.map((photo) => [photo.id, photo.planted]));
    // CONTRACT-GAP: the planted flag of an uploaded photo cannot be changed, so a photo whose flag
    // changed is deleted and uploaded again.
    const stale = [...this.#stored].filter(([id, stored]) => wanted.get(id) !== stored.planted);
    const deleteError = await this.#remove(
      stale.map(([id]) => id),
      transport,
    );
    if (deleteError !== null || isCancelled()) return { deleteError, failures: [] };

    const missing = photos.filter((photo) => !this.#stored.has(photo.id));
    const failures: UploadFailure[] = [];
    const limit = createLimiter(UPLOAD_CONCURRENCY);
    let completed = 0;
    onProgress?.({ completed, total: missing.length });
    await Promise.all(
      missing.map(({ id, blob, planted }) =>
        limit(async () => {
          if (isCancelled()) return;
          try {
            const response = await withRetry(
              () => transport.upload(blob, { planted }),
              isCancelled,
            );
            this.#stored.set(id, response.photo);
          } catch (error) {
            failures.push({ id, code: errorCode(error) });
          }
          completed += 1;
          onProgress?.({ completed, total: missing.length });
        }),
      ),
    );
    return { deleteError: null, failures: failures.toSorted((a, b) => a.id - b.id) };
  }

  async #remove(
    ids: readonly number[],
    transport: UploadTransport,
  ): Promise<UploadErrorCode | null> {
    const errors = await Promise.all(
      ids.map((id) => {
        // A delete already under way is joined rather than sent twice.
        let pending = this.#deleting.get(id);
        if (!pending) {
          pending = this.#deleteLimit(() => this.#delete(id, transport)).finally(() => {
            this.#deleting.delete(id);
          });
          this.#deleting.set(id, pending);
        }
        return pending;
      }),
    );
    return errors.find((error) => error !== null) ?? null;
  }

  async #delete(id: number, transport: UploadTransport): Promise<UploadErrorCode | null> {
    const stored = this.#stored.get(id);
    if (!stored) return null;
    try {
      await withRetry(() => transport.delete(stored.photoId), never);
    } catch (error) {
      const code = errorCode(error);
      // Already gone is as good as deleted.
      if (code !== 'photo_not_found') return code;
    }
    this.#stored.delete(id);
    return null;
  }
}

// RAM-only photo storage. Photo bytes live in Buffers held here and are never written to disk.
import { randomBytes } from 'node:crypto';
import {
  MAX_UPLOAD_PHOTOS,
  type PhotoId,
  type PhotoMimeType,
  type PlayerId,
  type RoomCode,
} from '@foto-roulette/shared';

export interface StoredPhoto {
  readonly photoId: PhotoId;
  readonly ownerId: PlayerId;
  readonly mimeType: PhotoMimeType;
  readonly planted: boolean;
  readonly data: Buffer;
}

export type NewPhoto = Pick<StoredPhoto, 'mimeType' | 'planted' | 'data'>;

export interface PhotoStoreStats {
  rooms: number;
  photos: number;
  bytes: number;
}

/** A slot held for an upload in progress, so that concurrent uploads cannot exceed the limit. */
export interface UploadReservation {
  /** Aborted when the room or the player is deleted while the upload is in progress. */
  readonly signal: AbortSignal;
  /** Stores the photo and frees the slot. `null` if the reservation was cancelled or released. */
  commit(photo: NewPhoto): StoredPhoto | null;
  /** Frees the slot without storing anything. Safe to call more than once. */
  release(): void;
}

interface PendingUpload {
  code: RoomCode;
  playerId: PlayerId;
  abort: AbortController;
}

/** The code of the room that was dropped, or `null` when everything was. */
export type WipeListener = (code: RoomCode | null) => void;

/** The photos of one room, in upload order. */
class RoomMediaStore {
  readonly photos = new Map<PhotoId, StoredPhoto>();

  listByOwner(playerId: PlayerId): StoredPhoto[] {
    return [...this.photos.values()].filter((photo) => photo.ownerId === playerId);
  }
}

export class PhotoStore {
  readonly #rooms = new Map<RoomCode, RoomMediaStore>();
  readonly #pending = new Set<PendingUpload>();
  readonly #wipeListeners: WipeListener[] = [];

  /** Calls `listener` whenever a whole room, or everything, is dropped. */
  onWipe(listener: WipeListener): void {
    this.#wipeListeners.push(listener);
  }

  /**
   * `null` if the player's stored and in-progress uploads already fill the limit.
   *
   * A player has at most one planted photo: committing a planted photo moves the flag to it, and
   * the earlier one stays as an ordinary photo.
   */
  reserveUpload(code: RoomCode, playerId: PlayerId): UploadReservation | null {
    let used = this.countPlayerPhotos(code, playerId);
    for (const upload of this.#pending) {
      if (upload.code === code && upload.playerId === playerId) used += 1;
    }
    if (used >= MAX_UPLOAD_PHOTOS) return null;

    const upload: PendingUpload = { code, playerId, abort: new AbortController() };
    this.#pending.add(upload);

    return {
      signal: upload.abort.signal,
      commit: (photo) =>
        this.#pending.delete(upload) ? this.#insert(code, playerId, photo) : null,
      release: () => {
        this.#pending.delete(upload);
      },
    };
  }

  getPhoto(code: RoomCode, photoId: PhotoId): StoredPhoto | null {
    return this.#rooms.get(code)?.photos.get(photoId) ?? null;
  }

  listPlayerPhotos(code: RoomCode, playerId: PlayerId): StoredPhoto[] {
    return this.#rooms.get(code)?.listByOwner(playerId) ?? [];
  }

  countPlayerPhotos(code: RoomCode, playerId: PlayerId): number {
    return this.listPlayerPhotos(code, playerId).length;
  }

  deletePhoto(code: RoomCode, photoId: PhotoId): boolean {
    const room = this.#rooms.get(code);
    if (!room?.photos.delete(photoId)) return false;
    if (room.photos.size === 0) this.#rooms.delete(code);
    return true;
  }

  /** Drops every photo of the room and cancels its uploads in progress. */
  deleteRoom(code: RoomCode): void {
    this.#cancelUploads((upload) => upload.code === code);
    this.#rooms.delete(code);
    this.#notifyWipe(code);
  }

  /** Drops every photo of the player and cancels their uploads in progress. */
  deletePlayer(code: RoomCode, playerId: PlayerId): void {
    this.#cancelUploads((upload) => upload.code === code && upload.playerId === playerId);
    for (const photo of this.listPlayerPhotos(code, playerId)) {
      this.deletePhoto(code, photo.photoId);
    }
  }

  /** Drops everything. */
  clear(): void {
    this.#cancelUploads(() => true);
    this.#rooms.clear();
    this.#notifyWipe(null);
  }

  stats(): PhotoStoreStats {
    const stats: PhotoStoreStats = { rooms: this.#rooms.size, photos: 0, bytes: 0 };
    for (const room of this.#rooms.values()) {
      for (const photo of room.photos.values()) {
        stats.photos += 1;
        stats.bytes += photo.data.length;
      }
    }
    return stats;
  }

  #insert(code: RoomCode, playerId: PlayerId, photo: NewPhoto): StoredPhoto {
    let room = this.#rooms.get(code);
    if (!room) {
      room = new RoomMediaStore();
      this.#rooms.set(code, room);
    }
    if (photo.planted) {
      for (const other of room.listByOwner(playerId)) {
        // Replacing the entry of an existing key keeps the upload order.
        if (other.planted) room.photos.set(other.photoId, { ...other, planted: false });
      }
    }
    const stored: StoredPhoto = {
      ...photo,
      photoId: randomBytes(16).toString('base64url'),
      ownerId: playerId,
    };
    room.photos.set(stored.photoId, stored);
    return stored;
  }

  #notifyWipe(code: RoomCode | null): void {
    for (const listener of this.#wipeListeners) listener(code);
  }

  #cancelUploads(matches: (upload: PendingUpload) => boolean): void {
    for (const upload of this.#pending) {
      if (!matches(upload)) continue;
      this.#pending.delete(upload);
      upload.abort.abort();
    }
  }
}

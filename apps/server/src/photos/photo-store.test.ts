import { MAX_UPLOAD_PHOTOS } from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import { PhotoStore, type NewPhoto } from './photo-store.js';

const ROOM = 'ABCD';
const OTHER_ROOM = 'WXYZ';

const photo = (size = 10): NewPhoto => ({
  mimeType: 'image/jpeg',
  planted: false,
  data: Buffer.alloc(size),
});

function add(store: PhotoStore, code: string, playerId: string, size?: number) {
  const stored = store.reserveUpload(code, playerId)?.commit(photo(size));
  if (!stored) throw new Error('upload was refused');
  return stored;
}

describe('PhotoStore', () => {
  it('returns stored photos by id and by player, in upload order', () => {
    const store = new PhotoStore();
    const first = add(store, ROOM, 'anna');
    const second = add(store, ROOM, 'anna');
    add(store, ROOM, 'bo');

    expect(store.getPhoto(ROOM, first.photoId)).toBe(first);
    expect(store.getPhoto(OTHER_ROOM, first.photoId)).toBeNull();
    expect(store.listPlayerPhotos(ROOM, 'anna')).toEqual([first, second]);
    expect(store.listPlayerPhotos(OTHER_ROOM, 'anna')).toEqual([]);
  });

  it('counts rooms, photos and bytes', () => {
    const store = new PhotoStore();
    add(store, ROOM, 'anna', 100);
    add(store, OTHER_ROOM, 'bo', 50);

    expect(store.stats()).toEqual({ rooms: 2, photos: 2, bytes: 150 });
  });

  it('leaves no entry behind when the last photo of a room is deleted', () => {
    const store = new PhotoStore();
    const stored = add(store, ROOM, 'anna');

    expect(store.deletePhoto(ROOM, stored.photoId)).toBe(true);
    expect(store.deletePhoto(ROOM, stored.photoId)).toBe(false);
    expect(store.stats()).toEqual({ rooms: 0, photos: 0, bytes: 0 });
  });

  it('drops one room completely and leaves the others', () => {
    const store = new PhotoStore();
    add(store, ROOM, 'anna');
    add(store, ROOM, 'bo');
    add(store, OTHER_ROOM, 'carl', 7);

    store.deleteRoom(ROOM);

    expect(store.stats()).toEqual({ rooms: 1, photos: 1, bytes: 7 });
  });

  it('drops the photos of one player', () => {
    const store = new PhotoStore();
    add(store, ROOM, 'anna');
    add(store, ROOM, 'anna');
    add(store, ROOM, 'bo', 7);

    store.deletePlayer(ROOM, 'anna');
    expect(store.stats()).toEqual({ rooms: 1, photos: 1, bytes: 7 });

    store.deletePlayer(ROOM, 'bo');
    expect(store.stats()).toEqual({ rooms: 0, photos: 0, bytes: 0 });
  });

  it('moves the planted flag to the latest planted photo of the player', () => {
    const store = new PhotoStore();
    const plant = (playerId: string) =>
      store.reserveUpload(ROOM, playerId)?.commit({ ...photo(), planted: true });
    const first = plant('anna');
    const other = plant('bo');
    const ordinary = add(store, ROOM, 'anna');

    const second = plant('anna');

    expect(store.listPlayerPhotos(ROOM, 'anna').map((p) => [p.photoId, p.planted])).toEqual([
      [first?.photoId, false],
      [ordinary.photoId, false],
      [second?.photoId, true],
    ]);
    expect(store.getPhoto(ROOM, other?.photoId ?? '')?.planted).toBe(true);
  });

  it('counts uploads in progress towards the limit', () => {
    const store = new PhotoStore();
    const reservations = Array.from({ length: MAX_UPLOAD_PHOTOS }, () =>
      store.reserveUpload(ROOM, 'anna'),
    );

    expect(store.reserveUpload(ROOM, 'anna')).toBeNull();
    expect(store.reserveUpload(ROOM, 'bo')).not.toBeNull();

    reservations[0]?.release();
    expect(store.reserveUpload(ROOM, 'anna')).not.toBeNull();
  });

  it.each([
    ['room', (store: PhotoStore) => store.deleteRoom(ROOM)],
    ['player', (store: PhotoStore) => store.deletePlayer(ROOM, 'anna')],
    ['whole store', (store: PhotoStore) => store.clear()],
  ])('cancels uploads in progress when the %s is deleted', (_name, wipe) => {
    const store = new PhotoStore();
    const reservation = store.reserveUpload(ROOM, 'anna');

    wipe(store);

    expect(reservation?.signal.aborted).toBe(true);
    expect(reservation?.commit(photo())).toBeNull();
    expect(store.stats()).toEqual({ rooms: 0, photos: 0, bytes: 0 });
  });
});

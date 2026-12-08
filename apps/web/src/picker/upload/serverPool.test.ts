import { describe, expect, it } from 'vitest';
import { ServerPool, UPLOAD_CONCURRENCY, type PoolPhoto } from './serverPool';
import { createMockTransport } from './testTransport';
import { UploadError } from './transport';

function setup() {
  const mock = createMockTransport();
  const photo = (id: number, planted = false): PoolPhoto => {
    const blob = new Blob([String(id)]);
    mock.names.set(blob, `photo-${id}`);
    return { id, blob, planted };
  };
  const photos = Array.from({ length: 8 }, (_, i) => photo(i + 1));
  const pool = new ServerPool();
  const sync = (selection: readonly PoolPhoto[]) =>
    pool.sync(selection, { transport: mock.transport });
  const serverNames = () => [...mock.server.values()].map((entry) => entry.name).toSorted();
  return { ...mock, pool, photos, sync, serverNames };
}

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe('ServerPool', () => {
  it('never has more than three uploads in flight', async () => {
    const { upload, store, photos, pool, transport } = setup();
    const waiting: (() => void)[] = [];
    let active = 0;
    let peak = 0;
    upload.mockImplementation((blob, { planted }) => {
      active += 1;
      peak = Math.max(peak, active);
      return new Promise((resolve) => {
        waiting.push(() => {
          active -= 1;
          resolve(store(blob, planted));
        });
      });
    });
    const progress: number[] = [];

    const done = pool.sync(photos, {
      transport,
      onProgress: ({ completed }) => progress.push(completed),
    });
    await tick();
    expect(upload).toHaveBeenCalledTimes(UPLOAD_CONCURRENCY);
    while (waiting.length > 0) {
      waiting.shift()?.();
      await tick();
    }

    expect(await done).toEqual({ deleteError: null, failures: [] });
    expect(peak).toBe(3);
    expect(upload).toHaveBeenCalledTimes(8);
    expect(progress).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('retries a failed upload once', async () => {
    const { upload, photos, sync, pool } = setup();
    upload.mockRejectedValueOnce(new UploadError('upload_aborted'));

    const result = await sync(photos);

    expect(result.failures).toEqual([]);
    expect(upload).toHaveBeenCalledTimes(9);
    expect(pool.countStored(photos)).toBe(8);
  });

  it('gives up after the second failure and reports the code', async () => {
    const { upload, store, photos, sync, pool } = setup();
    upload.mockImplementation((blob, { planted }) =>
      blob === photos[1]?.blob
        ? Promise.reject(new UploadError('photo_too_large'))
        : Promise.resolve(store(blob, planted)),
    );

    const result = await sync(photos);

    expect(result.failures).toEqual([{ id: 2, code: 'photo_too_large' }]);
    expect(upload.mock.calls.filter(([blob]) => blob === photos[1]?.blob)).toHaveLength(2);
    expect(pool.countStored(photos)).toBe(7);
  });

  it('reports an unexpected rejection as a network failure', async () => {
    const { upload, photos, sync } = setup();
    upload.mockRejectedValue(new Error('boom'));

    const result = await sync(photos.slice(0, 1));

    expect(result.failures).toEqual([{ id: 1, code: 'network' }]);
  });

  it('only deletes what was dropped and only uploads what is new', async () => {
    const { upload, remove, photos, sync, serverNames } = setup();
    await sync(photos.slice(0, 6));
    upload.mockClear();

    await sync(photos.slice(2));

    expect(remove).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls.map(([blob]) => blob)).toEqual([photos[6]?.blob, photos[7]?.blob]);
    expect(serverNames()).toEqual(['3', '4', '5', '6', '7', '8'].map((id) => `photo-${id}`));
  });

  it('uploads a photo again when its planted flag changes', async () => {
    const { upload, remove, photos, sync, server } = setup();
    const planted = (id: number) => photos.map((p) => ({ ...p, planted: p.id === id }));
    await sync(planted(1));
    upload.mockClear();

    await sync(planted(2));

    expect(remove).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(2);
    expect([...server.values()].filter((entry) => entry.planted)).toEqual([
      { name: 'photo-2', planted: true },
    ]);
  });

  it('uploads nothing while a stale photo cannot be deleted', async () => {
    const { upload, remove, photos, sync } = setup();
    await sync(photos.slice(0, 5));
    upload.mockClear();
    remove.mockRejectedValue(new UploadError('internal_error'));

    const result = await sync(photos.slice(1));

    expect(result.deleteError).toBe('internal_error');
    expect(remove).toHaveBeenCalledTimes(2);
    expect(upload).not.toHaveBeenCalled();
  });

  it('treats an already deleted photo as deleted', async () => {
    const { remove, photos, sync } = setup();
    await sync(photos.slice(0, 5));
    remove.mockRejectedValue(new UploadError('photo_not_found'));

    expect((await sync(photos.slice(1, 5))).deleteError).toBeNull();
    remove.mockClear();
    await sync(photos.slice(1, 5));
    expect(remove).not.toHaveBeenCalled();
  });

  it('sends one delete when the same photo is removed twice at once', async () => {
    const { remove, photos, sync, pool, transport } = setup();
    await sync(photos.slice(0, 5));

    await Promise.all([
      pool.removeDropped(photos.slice(1, 5), transport),
      sync(photos.slice(1, 5)),
    ]);

    expect(remove).toHaveBeenCalledOnce();
  });

  it('starts no further uploads once cancelled', async () => {
    const { upload, photos, pool, transport } = setup();
    let cancelled = false;
    upload.mockImplementation(() => {
      cancelled = true;
      return Promise.reject(new UploadError('network'));
    });

    await pool.sync(photos, { transport, isCancelled: () => cancelled });

    expect(upload).toHaveBeenCalledOnce();
  });

  describe('reconcile', () => {
    it('deletes server photos the pool does not know about and keeps the rest', async () => {
      const { photos, pool, sync, store, remove, server, transport } = setup();
      await sync(photos.slice(0, 2));
      const stray = store(new Blob(['stray']), false).photo;

      const { error, deleted } = await pool.reconcile(
        [...[...server].map(([photoId, e]) => ({ photoId, planted: e.planted }))],
        transport,
      );

      expect(error).toBeNull();
      expect(deleted).toBe(1);
      expect(remove.mock.calls.map(([id]) => id)).toEqual([stray.photoId]);
      expect(server.size).toBe(2);
    });

    it('deletes the copy a retry leaves behind when the first response was lost', async () => {
      const { upload, store, photos, pool, transport, server } = setup();
      upload.mockImplementationOnce((blob, { planted }) => {
        store(blob, planted);
        return Promise.reject(new UploadError('network'));
      });

      await pool.sync(photos.slice(0, 1), { transport });
      expect(server.size).toBe(2);
      await pool.reconcile(
        [...server].map(([photoId, e]) => ({ photoId, planted: e.planted })),
        transport,
      );

      expect(server.size).toBe(1);
    });

    it('does not retry a photo that is already gone and reports other errors', async () => {
      const { remove, pool, transport, sync } = setup();
      await sync([]);
      remove.mockImplementation((photoId) =>
        Promise.reject(new UploadError(photoId === 'a' ? 'photo_not_found' : 'internal_error')),
      );

      expect(await pool.reconcile([{ photoId: 'a', planted: false }], transport)).toEqual({
        error: null,
        deleted: 0,
      });
      expect(remove).toHaveBeenCalledTimes(1);
      expect((await pool.reconcile([{ photoId: 'b', planted: false }], transport)).error).toBe(
        'internal_error',
      );
    });

    it('deletes nothing before the pool has synced, as after a reload', async () => {
      const { remove, pool, transport } = setup();

      const result = await pool.reconcile([{ photoId: 'old', planted: false }], transport);

      expect(result).toEqual({ error: null, deleted: 0 });
      expect(remove).not.toHaveBeenCalled();
    });

    it('waits for a stray delete under way before it uploads', async () => {
      const { remove, upload, photos, pool, transport, sync } = setup();
      await sync([]);
      let finish = () => {};
      remove.mockImplementation(
        (photoId) =>
          new Promise((resolve) => {
            finish = () => resolve({ deletedPhotoId: photoId, photoCount: 0 });
          }),
      );
      const reconciling = pool.reconcile([{ photoId: 'stray', planted: false }], transport);
      await tick();

      const syncing = sync(photos.slice(0, 2));
      await tick();
      expect(upload).not.toHaveBeenCalled();
      finish();
      await Promise.all([reconciling, syncing]);

      expect(upload).toHaveBeenCalledTimes(2);
    });
  });
});

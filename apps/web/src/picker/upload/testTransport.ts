// A mock upload transport for tests: records every call and keeps the "server" photos.
import type { PhotoId, PhotoUploadResponse } from '@foto-roulette/shared';
import { vi } from 'vitest';
import type { UploadTransport } from './transport';

export interface ServerEntry {
  name: string;
  planted: boolean;
}

export function createMockTransport() {
  const server = new Map<PhotoId, ServerEntry>();
  const names = new Map<Blob, string>();
  let nextId = 1;

  const store = (blob: Blob, planted: boolean): PhotoUploadResponse => {
    const photoId = `p${nextId++}`;
    server.set(photoId, { name: names.get(blob) ?? '?', planted });
    return { photo: { photoId, planted }, photoCount: server.size };
  };

  const upload = vi.fn<UploadTransport['upload']>((blob, { planted }) =>
    Promise.resolve(store(blob, planted)),
  );
  const remove = vi.fn<UploadTransport['delete']>((photoId) => {
    server.delete(photoId);
    return Promise.resolve({ deletedPhotoId: photoId, photoCount: server.size });
  });

  return { transport: { upload, delete: remove }, upload, remove, server, names, store };
}

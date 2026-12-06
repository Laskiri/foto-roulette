import {
  HttpErrorResponseSchema,
  PHOTO_CACHE_CONTROL,
  PhotoFetchResponseHeadersSchema,
  type PhotoMimeType,
  type RoomCode,
  type RoomPhase,
} from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { PhotoStore, type StoredPhoto } from './photo-store.js';
import type { RoomAccess } from './room-access.js';
import { RoundTokenRegistry, type RoundTokenState } from './round-token-registry.js';
import { photoRoutes } from './routes.js';
import { photoServingRoutes } from './serve-routes.js';

const ROOM = 'ABCD';
const OTHER_ROOM = 'WXYZ';

class FakeRoomAccess implements RoomAccess {
  readonly rooms = new Map<RoomCode, RoomPhase>([
    [ROOM, 'ROUND_ACTIVE'],
    [OTHER_ROOM, 'ROUND_ACTIVE'],
  ]);
  readonly listeners = new Set<(code: RoomCode) => void>();

  authenticatePlayer() {
    return null;
  }

  setPlayerPhotos() {}

  onPlayerRemoved() {
    return () => {};
  }

  getRoomPhase(code: RoomCode) {
    return this.rooms.get(code) ?? null;
  }

  onRoomDeleted(listener: (code: RoomCode) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  deleteRoom(code: RoomCode) {
    this.rooms.delete(code);
    for (const listener of this.listeners) listener(code);
  }
}

let app: FastifyInstance;
let access: FakeRoomAccess;
let store: PhotoStore;
let tokens: RoundTokenRegistry;
let logs: string[];

beforeEach(async () => {
  access = new FakeRoomAccess();
  store = new PhotoStore();
  tokens = new RoundTokenRegistry(store);
  logs = [];
  app = Fastify({
    logger: {
      level: 'info',
      stream: {
        write: (line: string) => {
          logs.push(line);
        },
      },
    },
  });
  await app.register(photoRoutes, { roomAccess: access, store });
  await app.register(photoServingRoutes, { roomAccess: access, store, tokens });
});

afterEach(async () => {
  await app.close();
});

function addPhoto(mimeType: PhotoMimeType = 'image/jpeg', code: RoomCode = ROOM): StoredPhoto {
  const data = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x80, 0xfe]);
  const photo = store.reserveUpload(code, 'anna')?.commit({ mimeType, planted: false, data });
  if (!photo) throw new Error('Could not store the photo');
  return photo;
}

function issue(state: RoundTokenState, photo = addPhoto(), roundIndex = 0): string {
  const token = tokens.issue(ROOM, photo.photoId, roundIndex);
  tokens.setServable(ROOM, roundIndex, state);
  return token;
}

const fetchPhoto = (token: string, code: string = ROOM, method: 'GET' | 'HEAD' = 'GET') =>
  app.inject({ method, url: `/api/rooms/${code}/photo/${token}` });

type Response = Awaited<ReturnType<typeof fetchPhoto>>;

function expectPrivacyHeaders(response: Response) {
  expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  expect(response.headers['pragma']).toBe('no-cache');
  expect(response.headers['x-content-type-options']).toBe('nosniff');
}

function expectFailure(response: Response, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(HttpErrorResponseSchema.parse(response.json()).error.code).toBe(code);
  expectPrivacyHeaders(response);
}

describe('GET /api/rooms/:code/photo/:roundToken', () => {
  it.each(['active', 'revealed', 'replay'] as const)('serves a token that is %s', async (state) => {
    const photo = addPhoto();
    const response = await fetchPhoto(issue(state, photo));

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.equals(photo.data)).toBe(true);
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.headers['content-length']).toBe(String(photo.data.length));
    expect(PhotoFetchResponseHeadersSchema.safeParse(response.headers).success).toBe(true);
    expectPrivacyHeaders(response);
  });

  it('serves a WebP with its own content type', async () => {
    const response = await fetchPhoto(issue('active', addPhoto('image/webp')));

    expect(response.headers['content-type']).toBe('image/webp');
    expect(PhotoFetchResponseHeadersSchema.safeParse(response.headers).success).toBe(true);
  });

  it('refuses a hidden token until it is released', async () => {
    const photo = addPhoto();
    const token = tokens.issue(ROOM, photo.photoId, 0);

    expectFailure(await fetchPhoto(token), 403, 'forbidden');

    tokens.setServable(ROOM, 0, 'active');
    expect((await fetchPhoto(token)).statusCode).toBe(200);
  });

  it('keeps a future round hidden while the current one is served', async () => {
    const current = issue('active', addPhoto(), 0);
    const future = tokens.issue(ROOM, addPhoto().photoId, 1);

    expect((await fetchPhoto(current)).statusCode).toBe(200);
    expectFailure(await fetchPhoto(future), 403, 'forbidden');
  });

  it.each(['A'.repeat(22), 'short', 'not.a.token.at.all.......'])(
    'answers 404 to the unknown token %s',
    async (token) => {
      issue('active');

      expectFailure(await fetchPhoto(token), 404, 'photo_not_found');
    },
  );

  it('does not serve a photo by its photo id', async () => {
    const photo = addPhoto();
    issue('active', photo);

    expectFailure(await fetchPhoto(photo.photoId), 404, 'photo_not_found');
  });

  it('answers 404 to a revoked token', async () => {
    const token = issue('replay');

    tokens.revokeRoom(ROOM);

    expectFailure(await fetchPhoto(token), 404, 'photo_not_found');
  });

  it.each(['hidden', 'active'] as const)(
    'answers 404 to a %s token used with another room',
    async (state) => {
      expectFailure(await fetchPhoto(issue(state), OTHER_ROOM), 404, 'photo_not_found');
    },
  );

  it.each(['QQQQ', 'abcd', 'toolong'])('answers 404 for the room %s', async (code) => {
    expectFailure(await fetchPhoto(issue('active'), code), 404, 'room_not_found');
  });

  it('answers 404 for a room in ROOM_DELETED', async () => {
    const token = issue('active');
    access.rooms.set(ROOM, 'ROOM_DELETED');

    expectFailure(await fetchPhoto(token), 404, 'room_not_found');
  });

  it('answers 404 after the room is deleted and forgets its tokens', async () => {
    const token = issue('active');

    access.deleteRoom(ROOM);

    expectFailure(await fetchPhoto(token), 404, 'room_not_found');
    expect(tokens.lookup(token)).toBeNull();
    // A new room that happens to get the same code does not revive the token.
    access.rooms.set(ROOM, 'LOBBY');
    expectFailure(await fetchPhoto(token), 404, 'photo_not_found');
  });

  it('answers 404 when the photo of a token is gone', async () => {
    const photo = addPhoto();
    const token = issue('active', photo);

    store.deletePhoto(ROOM, photo.photoId);

    expectFailure(await fetchPhoto(token), 404, 'photo_not_found');
  });

  it('applies the same rules and headers to HEAD', async () => {
    const response = await fetchPhoto(issue('active'), ROOM, 'HEAD');
    expect(response.statusCode).toBe(200);
    expectPrivacyHeaders(response);

    tokens.setServable(ROOM, 0, 'hidden');
    const token = tokens.issue(ROOM, addPhoto().photoId, 1);
    expect((await fetchPhoto(token, ROOM, 'HEAD')).statusCode).toBe(403);
  });

  it('never logs the token', async () => {
    const token = issue('active');
    const hidden = tokens.issue(ROOM, addPhoto().photoId, 1);

    await fetchPhoto(token);
    await fetchPhoto(hidden);
    await fetchPhoto(token, OTHER_ROOM);
    await fetchPhoto(token, ROOM, 'HEAD');
    // Proves that the logger is capturing.
    await app.inject({ method: 'GET', url: '/unrouted-marker' });

    const output = logs.join('');
    expect(output).toContain('unrouted-marker');
    expect(output).not.toContain(token);
    expect(output).not.toContain(hidden);
  });

  it('is registered in the app', async () => {
    const built = await buildApp();

    try {
      const response = await built.inject({ url: `/api/rooms/${ROOM}/photo/${'A'.repeat(22)}` });

      expectFailure(response, 404, 'room_not_found');
    } finally {
      await built.close();
    }
  });
});

import fs from 'node:fs';
import { request as httpRequest, type ClientRequest, type IncomingMessage } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  HttpErrorResponseSchema,
  MAX_PHOTO_BYTES,
  MAX_UPLOAD_PHOTOS,
  PhotoDeleteResponseSchema,
  PhotoUploadResponseSchema,
  PLAYER_TOKEN_HEADER,
  type OwnPhoto,
  type RoomCode,
  type RoomPhase,
} from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoStore } from './photo-store.js';
import type { RoomAccess } from './room-access.js';
import { photoRoutes } from './routes.js';

const ROOM = 'ABCD';
const ANNA = 'anna-token-0123456789';
const BO = 'bo-token-0123456789ab';
const UPLOAD_URL = `/api/rooms/${ROOM}/photos`;
const EMPTY = { rooms: 0, photos: 0, bytes: 0 };

class FakeRoomAccess implements RoomAccess {
  readonly rooms = new Map<RoomCode, RoomPhase>([[ROOM, 'LOBBY']]);
  readonly players = new Map([
    [ANNA, 'anna'],
    [BO, 'bo'],
  ]);
  readonly listeners = new Set<(code: RoomCode) => void>();
  readonly removalListeners = new Set<(code: RoomCode, playerId: string) => void>();
  readonly photos = new Map<string, readonly OwnPhoto[]>();

  authenticatePlayer(code: RoomCode, token: string) {
    const playerId = this.rooms.has(code) ? this.players.get(token) : undefined;
    return playerId ? { playerId } : null;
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

  setPlayerPhotos(_code: RoomCode, playerId: string, photos: readonly OwnPhoto[]) {
    this.photos.set(playerId, photos);
  }

  onPlayerRemoved(listener: (code: RoomCode, playerId: string) => void) {
    this.removalListeners.add(listener);
    return () => {
      this.removalListeners.delete(listener);
    };
  }

  removePlayer(code: RoomCode, playerId: string) {
    for (const listener of this.removalListeners) listener(code, playerId);
  }

  deleteRoom(code: RoomCode) {
    this.rooms.delete(code);
    for (const listener of this.listeners) listener(code);
  }
}

function jpeg(size = 100): Buffer {
  const data = Buffer.alloc(size, 7);
  data.set([0xff, 0xd8, 0xff, 0xe0]);
  return data;
}

function webp(): Buffer {
  return Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

let app: FastifyInstance;
let access: FakeRoomAccess;
let store: PhotoStore;

async function start(uploadTimeoutMs?: number) {
  app = Fastify();
  await app.register(photoRoutes, {
    roomAccess: access,
    store,
    ...(uploadTimeoutMs === undefined ? {} : { uploadTimeoutMs }),
  });
}

beforeEach(async () => {
  access = new FakeRoomAccess();
  store = new PhotoStore();
  await start();
});

afterEach(async () => {
  await app.close();
});

interface UploadOptions {
  body?: Buffer;
  token?: string | null;
  url?: string;
  contentType?: string;
}

function upload({
  body = jpeg(),
  token = ANNA,
  url = UPLOAD_URL,
  contentType,
}: UploadOptions = {}) {
  return app.inject({
    method: 'POST',
    url,
    headers: {
      ...(token === null ? {} : { [PLAYER_TOKEN_HEADER]: token }),
      ...(contentType === undefined ? {} : { 'content-type': contentType }),
    },
    payload: body,
  });
}

async function uploadedId(options?: UploadOptions): Promise<string> {
  return PhotoUploadResponseSchema.parse((await upload(options)).json()).photo.photoId;
}

function remove(photoId: string, token = ANNA) {
  return app.inject({
    method: 'DELETE',
    url: `${UPLOAD_URL}/${photoId}`,
    headers: { [PLAYER_TOKEN_HEADER]: token },
  });
}

function errorCode(body: unknown): string {
  return HttpErrorResponseSchema.parse(body).error.code;
}

describe('POST /api/rooms/:code/photos', () => {
  it.each([
    ['JPEG', jpeg(), 'image/jpeg'],
    ['WebP', webp(), 'image/webp'],
  ])('stores a %s in memory', async (_name, body, mimeType) => {
    const response = await upload({ body });

    expect(response.statusCode).toBe(201);
    const { photo, photoCount } = PhotoUploadResponseSchema.parse(response.json());
    expect(photoCount).toBe(1);
    expect(photo.planted).toBe(false);
    expect(store.getPhoto(ROOM, photo.photoId)).toMatchObject({ ownerId: 'anna', mimeType });
    expect(store.getPhoto(ROOM, photo.photoId)?.data.equals(body)).toBe(true);
  });

  it('marks planted photos, keeping at most one per player', async () => {
    const url = `${UPLOAD_URL}?planted=true`;
    const first = await uploadedId({ url });

    const second = PhotoUploadResponseSchema.parse((await upload({ url })).json());

    expect(second.photo.planted).toBe(true);
    expect(access.photos.get('anna')).toEqual([
      { photoId: first, planted: false },
      { photoId: second.photo.photoId, planted: true },
    ]);
  });

  it('tells the rooms about the player’s photos after each change', async () => {
    const photoId = await uploadedId();
    expect(access.photos.get('anna')).toEqual([{ photoId, planted: false }]);

    await remove(photoId);

    expect(access.photos.get('anna')).toEqual([]);
  });

  it('rejects an unknown query parameter', async () => {
    const response = await upload({ url: `${UPLOAD_URL}?planted=yes` });

    expect(response.statusCode).toBe(400);
    expect(errorCode(response.json())).toBe('invalid_request');
  });

  it.each(['text/plain', 'application/json', 'multipart/form-data', ';;not a type'])(
    'ignores the client Content-Type %s',
    async (contentType) => {
      expect((await upload({ contentType })).statusCode).toBe(201);
    },
  );

  it('accepts exactly the size limit', async () => {
    expect((await upload({ body: jpeg(MAX_PHOTO_BYTES) })).statusCode).toBe(201);
  });

  it('rejects an oversize photo', async () => {
    const response = await upload({ body: jpeg(MAX_PHOTO_BYTES + 1) });

    expect(response.statusCode).toBe(413);
    expect(errorCode(response.json())).toBe('photo_too_large');
    expect(store.stats()).toEqual(EMPTY);
  });

  it.each([
    ['a PNG renamed to .jpg', PNG],
    ['a RIFF file that is not WebP', Buffer.from('RIFF\0\0\0\0WAVEfmt ')],
    ['a truncated JPEG header', Buffer.from([0xff, 0xd8])],
    ['an empty body', Buffer.alloc(0)],
  ])('rejects %s', async (_name, body) => {
    const response = await upload({ body, contentType: 'image/jpeg' });

    expect(response.statusCode).toBe(415);
    expect(errorCode(response.json())).toBe('unsupported_media_type');
    expect(store.stats()).toEqual(EMPTY);
  });

  it(`rejects photo number ${MAX_UPLOAD_PHOTOS + 1} of a player`, async () => {
    for (let i = 0; i < MAX_UPLOAD_PHOTOS; i += 1) {
      expect((await upload()).statusCode).toBe(201);
    }

    const response = await upload();

    expect(response.statusCode).toBe(409);
    expect(errorCode(response.json())).toBe('photo_limit_reached');
    expect(store.stats().photos).toBe(MAX_UPLOAD_PHOTOS);
    expect((await upload({ token: BO })).statusCode).toBe(201);
  });

  it('holds the limit under concurrent uploads', async () => {
    const responses = await Promise.all(
      Array.from({ length: MAX_UPLOAD_PHOTOS + 5 }, () => upload()),
    );

    expect(responses.filter((response) => response.statusCode === 201)).toHaveLength(
      MAX_UPLOAD_PHOTOS,
    );
    expect(store.stats().photos).toBe(MAX_UPLOAD_PHOTOS);
  });

  it.each([
    ['no token', null],
    ['a malformed token', 'short'],
    ['an unknown token', 'unknown-token-0123456'],
  ])('rejects %s', async (_name, token) => {
    const response = await upload({ token });

    expect(response.statusCode).toBe(401);
    expect(errorCode(response.json())).toBe('invalid_token');
    expect(store.stats()).toEqual(EMPTY);
  });

  it.each(['WXYZ', 'nope!'])('rejects the unknown room %s', async (code) => {
    const response = await upload({ url: `/api/rooms/${code}/photos` });

    expect(response.statusCode).toBe(404);
    expect(errorCode(response.json())).toBe('room_not_found');
  });

  it.each<RoomPhase>([
    'ROUND_PREPARE',
    'ROUND_ACTIVE',
    'ROUND_REVEAL',
    'SCOREBOARD',
    'FINAL_RESULTS',
  ])('rejects uploads in %s', async (phase) => {
    access.rooms.set(ROOM, phase);

    const response = await upload();

    expect(response.statusCode).toBe(409);
    expect(errorCode(response.json())).toBe('wrong_phase');
    expect(store.stats()).toEqual(EMPTY);
  });
});

describe('DELETE /api/rooms/:code/photos/:photoId', () => {
  it('deletes the owner’s photo', async () => {
    const photoId = await uploadedId();

    const response = await remove(photoId);

    expect(response.statusCode).toBe(200);
    expect(PhotoDeleteResponseSchema.parse(response.json())).toEqual({
      deletedPhotoId: photoId,
      photoCount: 0,
    });
    expect(store.stats()).toEqual(EMPTY);
  });

  it('refuses to delete another player’s photo', async () => {
    const photoId = await uploadedId();

    const response = await remove(photoId, BO);

    expect(response.statusCode).toBe(403);
    expect(errorCode(response.json())).toBe('forbidden');
    expect(store.stats().photos).toBe(1);
  });

  it('rejects a bad token', async () => {
    const photoId = await uploadedId();

    expect((await remove(photoId, 'unknown-token-0123456')).statusCode).toBe(401);
    expect(store.stats().photos).toBe(1);
  });

  it('rejects deletion outside LOBBY', async () => {
    const photoId = await uploadedId();
    access.rooms.set(ROOM, 'ROUND_ACTIVE');

    const response = await remove(photoId);

    expect(response.statusCode).toBe(409);
    expect(errorCode(response.json())).toBe('wrong_phase');
    expect(store.stats().photos).toBe(1);
  });

  it.each(['missing', 'not%20an%20id'])('answers 404 for the photo id %s', async (photoId) => {
    const response = await remove(photoId);

    expect(response.statusCode).toBe(404);
    expect(errorCode(response.json())).toBe('photo_not_found');
  });
});

describe('room deletion and shutdown', () => {
  it('leaves zero entries when the room is deleted', async () => {
    await upload();
    await upload({ token: BO });

    access.deleteRoom(ROOM);

    expect(store.stats()).toEqual(EMPTY);
  });

  it('leaves zero entries when the only player with photos is removed', async () => {
    await upload();

    access.removePlayer(ROOM, 'anna');

    expect(store.stats()).toEqual(EMPTY);
  });

  it('unsubscribes and drops all photos when the app closes', async () => {
    await upload();

    await app.close();

    expect(access.listeners.size).toBe(0);
    expect(access.removalListeners.size).toBe(0);
    expect(store.stats()).toEqual(EMPTY);
  });
});

describe('streaming uploads over a socket', () => {
  let port: number;

  async function listen() {
    await app.listen({ host: '127.0.0.1', port: 0 });
    const address = app.server.address();
    if (address === null || typeof address === 'string') throw new Error('not listening');
    port = address.port;
  }

  /** A chunked upload (no Content-Length) that the test writes piece by piece. */
  function openUpload(): { req: ClientRequest; response: Promise<[number, unknown]> } {
    const req = httpRequest({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: UPLOAD_URL,
      headers: { [PLAYER_TOKEN_HEADER]: ANNA },
    });
    const response = new Promise<[number, unknown]>((resolve, reject) => {
      req.on('error', reject);
      req.on('response', (res: IncomingMessage) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () => resolve([res.statusCode ?? 0, JSON.parse(text) as unknown]));
      });
    });
    return { req, response };
  }

  /** Resolves when the server holds a slot for an upload in progress. */
  function reserved() {
    const spy = vi.spyOn(store, 'reserveUpload');
    return vi.waitFor(() => expect(spy).toHaveBeenCalled());
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects an oversize body before it has been sent completely', async () => {
    await listen();
    const { req, response } = openUpload();

    req.write(jpeg(MAX_PHOTO_BYTES));
    req.write(Buffer.alloc(64 * 1024));
    // The request is never ended: the answer has to come from the streaming limit.
    const [status, body] = await response;
    req.destroy();

    expect(status).toBe(413);
    expect(errorCode(body)).toBe('photo_too_large');
    expect(store.stats()).toEqual(EMPTY);
  });

  it('cuts off a rejected request that keeps sending its body', async () => {
    await listen();
    const socket = connect(port, '127.0.0.1');
    let received = '';
    socket.setEncoding('utf8').on('data', (chunk: string) => (received += chunk));
    socket.on('error', () => {});
    const closed = new Promise((resolve) => socket.on('close', resolve));

    socket.write(
      `POST ${UPLOAD_URL} HTTP/1.1\r\nHost: test\r\n${PLAYER_TOKEN_HEADER}: unknown-token-0123456\r\n` +
        'Transfer-Encoding: chunked\r\n\r\n',
    );
    const piece = Buffer.alloc(256 * 1024, 1);
    // The answer comes at once; reading it first keeps a later reset from discarding it.
    await vi.waitFor(() => expect(received).toContain('\r\n\r\n'));
    const MAX_CHUNKS = 400;
    let sent = 0;
    while (sent < MAX_CHUNKS && !socket.destroyed) {
      socket.write(`${piece.length.toString(16)}\r\n`);
      socket.write(piece);
      socket.write('\r\n');
      sent += 1;
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await closed;

    expect(received).toContain('HTTP/1.1 401');
    expect(received.toLowerCase()).toContain('connection: close');
    // The server stopped reading long before 100 MB.
    expect(sent).toBeLessThan(MAX_CHUNKS);
    expect(store.stats()).toEqual(EMPTY);
  });

  it('leaves no timer behind when a client disconnects mid-upload', async () => {
    await listen();
    const slot = reserved();
    const { req, response } = openUpload();
    response.catch(() => {});
    req.write(jpeg());
    await slot;

    const timers = vi.spyOn(globalThis, 'setTimeout');
    req.destroy();
    await vi.waitFor(() => expect(store.stats()).toEqual(EMPTY));
    // The request has been answered (or dropped) by now: no 30 s discard timer may be pending.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const discardTimers = timers.mock.calls.filter(([, delay]) => delay === 30_000);
    expect(discardTimers).toEqual([]);
    const started = Date.now();
    await app.close();
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('aborts an upload in progress when the app closes', async () => {
    await listen();
    const slot = reserved();
    const { req, response } = openUpload();
    req.write(jpeg());
    await slot;

    await app.close();
    const [status, body] = await response;
    req.destroy();

    expect(status).toBe(400);
    expect(errorCode(body)).toBe('upload_aborted');
    expect(store.stats()).toEqual(EMPTY);
  });

  it('rejects a declared oversize body from its Content-Length', async () => {
    await listen();
    const { req, response } = openUpload();
    req.setHeader('content-length', MAX_PHOTO_BYTES + 1);

    req.flushHeaders();
    const [status] = await response;
    req.destroy();

    expect(status).toBe(413);
  });

  it.each([
    ['an oversize body', 413, ANNA, MAX_PHOTO_BYTES + 1, 'close'],
    ['a bad token', 401, 'unknown-token-0123456', 1000, 'close'],
  ])(
    'drops the connection of a client that stalls after %s',
    async (_name, status, token, declared, connection) => {
      await app.close();
      await start(50);
      await listen();
      const socket = connect(port, '127.0.0.1');
      let received = '';
      socket.setEncoding('utf8').on('data', (chunk: string) => (received += chunk));
      socket.on('error', () => {});
      const closed = new Promise((resolve) => socket.on('close', resolve));

      // Headers announce a body that never arrives.
      socket.write(
        `POST ${UPLOAD_URL} HTTP/1.1\r\nHost: test\r\n${PLAYER_TOKEN_HEADER}: ${token}\r\n` +
          `Content-Length: ${declared}\r\n\r\n`,
      );
      await closed;

      expect(received).toContain(`HTTP/1.1 ${status}`);
      expect(received.toLowerCase()).toContain(`connection: ${connection}`);
      expect(store.stats()).toEqual(EMPTY);
    },
  );

  it('answers as soon as the room is deleted mid-upload', async () => {
    await listen();
    const slot = reserved();
    const { req, response } = openUpload();
    req.write(jpeg());
    await slot;

    access.deleteRoom(ROOM);
    const [status, body] = await response;
    req.destroy();

    expect(status).toBe(404);
    expect(errorCode(body)).toBe('room_not_found');
    expect(store.stats()).toEqual(EMPTY);
  });

  it('discards an upload when the game starts before the body is complete', async () => {
    await listen();
    const slot = reserved();
    const { req, response } = openUpload();
    req.write(jpeg());
    await slot;

    access.rooms.set(ROOM, 'ROUND_PREPARE');
    req.end();
    const [status, body] = await response;

    expect(status).toBe(409);
    expect(errorCode(body)).toBe('wrong_phase');
    expect(store.stats()).toEqual(EMPTY);
  });

  it('gives up on a stalled upload', async () => {
    await app.close();
    await start(50);
    await listen();
    const { req, response } = openUpload();
    req.write(jpeg());

    const [status, body] = await response;
    req.destroy();

    expect(status).toBe(400);
    expect(errorCode(body)).toBe('upload_aborted');
    expect(store.stats()).toEqual(EMPTY);
  });

  it('frees the slot when the client disconnects mid-upload', async () => {
    await listen();
    const reserve = vi.spyOn(store, 'reserveUpload');
    const { req, response } = openUpload();
    response.catch(() => {});
    req.write(jpeg());
    await vi.waitFor(() => expect(reserve).toHaveBeenCalled());
    const reservation = reserve.mock.results[0];
    if (reservation?.type !== 'return' || !reservation.value) throw new Error('no reservation');
    const release = vi.spyOn(reservation.value, 'release');

    req.destroy();

    await vi.waitFor(() => expect(release).toHaveBeenCalled());
    expect(store.stats()).toEqual(EMPTY);
  });

  it('writes no files while uploading', async () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'foto-roulette-test-'));
    vi.stubEnv('TMPDIR', dir);
    const spies = [
      vi.spyOn(fs, 'open'),
      vi.spyOn(fs, 'openSync'),
      vi.spyOn(fs, 'write'),
      vi.spyOn(fs, 'writeSync'),
      vi.spyOn(fs, 'writeFile'),
      vi.spyOn(fs, 'writeFileSync'),
      vi.spyOn(fs, 'appendFile'),
      vi.spyOn(fs, 'appendFileSync'),
      vi.spyOn(fs, 'createWriteStream'),
      vi.spyOn(fs.promises, 'open'),
      vi.spyOn(fs.promises, 'writeFile'),
      vi.spyOn(fs.promises, 'appendFile'),
    ];
    // Makes the spies visible to `import { writeFile } from 'node:fs'` as well.
    syncBuiltinESMExports();

    try {
      await listen();
      for (const body of [jpeg(MAX_PHOTO_BYTES), webp(), PNG, jpeg(MAX_PHOTO_BYTES + 1)]) {
        const { req, response } = openUpload();
        // Several chunks, so the body really is streamed.
        for (let at = 0; at < body.length; at += 64 * 1024) {
          req.write(body.subarray(at, at + 64 * 1024));
        }
        req.end();
        await response;
      }

      expect(store.stats().photos).toBe(2);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      expect(fs.readdirSync(dir)).toEqual([]);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      syncBuiltinESMExports();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('logging', () => {
  it('keeps player tokens and photo ids out of the info log', async () => {
    const lines: string[] = [];
    await app.close();
    app = Fastify({ logger: { level: 'info', stream: { write: (line) => lines.push(line) } } });
    await app.register(photoRoutes, { roomAccess: access, store });

    const photoId = await uploadedId();
    await remove(photoId, BO);
    await remove(photoId);

    const log = lines.join('');
    expect(log).toContain(UPLOAD_URL);
    expect(log).not.toContain(photoId);
    expect(log).not.toContain(ANNA);
    expect(log).not.toContain(BO);
  });
});

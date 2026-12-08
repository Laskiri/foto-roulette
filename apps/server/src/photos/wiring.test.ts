// The photo API against the real room manager, over a real listener.
import {
  HttpErrorResponseSchema,
  MIN_UPLOAD_PHOTOS,
  PhotoDeleteResponseSchema,
  PhotoUploadResponseSchema,
  PLAYER_TOKEN_HEADER,
  ServerEventSchema,
  type RoomSnapshot,
  type ServerEvent,
} from '@foto-roulette/shared';
import { EventEmitter } from 'node:events';
import { request as httpRequest } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { RoomManager } from '../rooms/index.js';
import { installShutdownHandlers, type ShutdownProcess } from '../shutdown.js';
import { PhotoStore } from './photo-store.js';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const EMPTY = { rooms: 0, photos: 0, bytes: 0 };

let app: FastifyInstance;
let rooms: RoomManager;
let store: PhotoStore;
let origin: string;

beforeEach(async () => {
  rooms = new RoomManager();
  store = new PhotoStore();
  app = await buildApp({ rooms, photos: store });
  origin = await app.listen({ host: '127.0.0.1', port: 0 });
});

afterEach(() => app.close());

async function connect() {
  const socket = new WebSocket(`${origin.replace(/^http/, 'ws')}/ws`);
  const queue: ServerEvent[] = [];
  let wake = () => {};
  socket.addEventListener('message', (message) => {
    queue.push(ServerEventSchema.parse(JSON.parse(String(message.data))));
    wake();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });

  async function next(): Promise<ServerEvent> {
    while (queue.length === 0) await new Promise<void>((resolve) => (wake = resolve));
    return queue.shift() as ServerEvent;
  }

  return {
    socket,
    next,
    send: (message: unknown) => socket.send(JSON.stringify(message)),
    async snapshot(): Promise<RoomSnapshot> {
      const event = await next();
      if (event.type !== 'room_snapshot') throw new Error(`Got ${event.type}`);
      return event.snapshot;
    },
  };
}

async function joined(client: Awaited<ReturnType<typeof connect>>) {
  const event = await client.next();
  if (event.type !== 'room_joined' || event.role !== 'player') throw new Error('Not joined');
  return { code: event.snapshot.roomCode, playerId: event.playerId, token: event.playerToken };
}

async function lobby() {
  const anna = await connect();
  anna.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
  const host = await joined(anna);
  const bo = await connect();
  bo.send({ type: 'join_room', role: 'player', roomCode: host.code, name: 'Bo', emoji: '🐼' });
  const guest = await joined(bo);
  await anna.snapshot();

  const photosUrl = `${origin}/api/rooms/${host.code}/photos`;
  return {
    anna,
    bo,
    host,
    guest,
    upload: (token: string, query = '') =>
      fetch(photosUrl + query, {
        method: 'POST',
        headers: { [PLAYER_TOKEN_HEADER]: token },
        body: JPEG,
      }),
    remove: (token: string, photoId: string) =>
      fetch(`${photosUrl}/${photoId}`, {
        method: 'DELETE',
        headers: { [PLAYER_TOKEN_HEADER]: token },
      }),
  };
}

describe('photos and rooms', () => {
  it('follows a player from joining over uploading and deleting to being kicked', async () => {
    const { anna, bo, host, guest, upload, remove } = await lobby();

    const response = await upload(guest.token);
    expect(response.status).toBe(201);
    const { photo } = PhotoUploadResponseSchema.parse(await response.json());
    const own = await bo.snapshot();
    expect(own.you?.photos).toEqual([photo]);
    const seen = await anna.snapshot();
    expect(seen.players[1]).toMatchObject({ name: 'Bo', photoCount: 1 });
    expect(seen.photoPoolSize).toBe(1);
    expect(seen.you?.photos).toEqual([]);

    const deleted = await remove(guest.token, photo.photoId);
    expect(PhotoDeleteResponseSchema.parse(await deleted.json()).photoCount).toBe(0);
    expect((await bo.snapshot()).you?.photos).toEqual([]);
    expect((await anna.snapshot()).photoPoolSize).toBe(0);

    await upload(guest.token);
    await upload(guest.token);
    await anna.snapshot();
    expect((await anna.snapshot()).players[1]?.photoCount).toBe(2);
    bo.socket.close();
    expect((await anna.snapshot()).players[1]?.connected).toBe(false);

    anna.send({ type: 'host_kick_player', playerId: guest.playerId });

    const after = await anna.snapshot();
    expect(after.players.map((player) => player.id)).toEqual([host.playerId]);
    expect(after.photoPoolSize).toBe(0);
    expect(store.stats()).toEqual(EMPTY);
    const refused = await upload(guest.token);
    expect(refused.status).toBe(401);
    expect(HttpErrorResponseSchema.parse(await refused.json()).error.code).toBe('invalid_token');
  });

  it('un-readies a player whose photos change', async () => {
    const { anna, host, upload, remove } = await lobby();
    anna.send({ type: 'ready', ready: true });
    expect(await anna.next()).toMatchObject({ type: 'error', code: 'not_enough_photos' });

    const ids: string[] = [];
    for (let i = 0; i < MIN_UPLOAD_PHOTOS; i += 1) {
      const response = await upload(host.token);
      ids.push(PhotoUploadResponseSchema.parse(await response.json()).photo.photoId);
      await anna.snapshot();
    }

    anna.send({ type: 'ready', ready: true });
    expect((await anna.snapshot()).players[0]?.photosReady).toBe(true);
    await upload(host.token);
    expect((await anna.snapshot()).players[0]?.photosReady).toBe(false);

    anna.send({ type: 'ready', ready: true });
    await anna.snapshot();
    await remove(host.token, ids[0] ?? '');
    expect((await anna.snapshot()).players[0]).toMatchObject({
      photosReady: false,
      photoCount: MIN_UPLOAD_PHOTOS,
    });
  });

  it('shows the planted flag moving to the latest planted photo', async () => {
    const { anna, host, upload } = await lobby();

    await upload(host.token, '?planted=true');
    await anna.snapshot();
    await upload(host.token, '?planted=true');

    expect((await anna.snapshot()).you?.photos.map((photo) => photo.planted)).toEqual([
      false,
      true,
    ]);
  });

  it('leaves zero entries when the room is deleted', async () => {
    const { host, guest, upload } = await lobby();
    await upload(host.token);
    await upload(guest.token);
    expect(store.stats().photos).toBe(2);

    rooms.deleteRoom(host.code, 'host');

    expect(store.stats()).toEqual(EMPTY);
    expect((await upload(host.token)).status).toBe(404);
  });

  it('answers upload_aborted to an upload in progress when SIGTERM closes the app', async () => {
    const { host } = await (async () => {
      const anna = await connect();
      anna.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
      return { host: await joined(anna) };
    })();
    const proc = new EventEmitter() as EventEmitter & { exit: ReturnType<typeof vi.fn> };
    proc.exit = vi.fn();
    installShutdownHandlers(app, proc as unknown as ShutdownProcess, 5_000);

    const reserved = vi.spyOn(store, 'reserveUpload');
    const { port } = new URL(origin);
    const req = httpRequest({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: `/api/rooms/${host.code}/photos`,
      headers: { [PLAYER_TOKEN_HEADER]: host.token },
    });
    const response = new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      req.on('error', reject);
      req.on('response', (res) => {
        let text = '';
        res.on('data', (chunk: Buffer) => (text += chunk.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) }));
      });
    });
    // The body never ends, so only the shutdown can finish this request.
    req.write(JPEG);
    await vi.waitFor(() => expect(reserved).toHaveBeenCalled());

    proc.emit('SIGTERM');
    const { status, body } = await response;
    req.destroy();

    expect(status).toBe(400);
    expect(HttpErrorResponseSchema.parse(body).error.code).toBe('upload_aborted');
    await vi.waitFor(() => expect(proc.exit).toHaveBeenCalledWith(0));
    expect(store.stats()).toEqual(EMPTY);
  });
});

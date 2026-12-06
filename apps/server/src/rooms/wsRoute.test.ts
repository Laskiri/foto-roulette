import websocket from '@fastify/websocket';
import { ServerEventSchema, type ServerEvent } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { Clock } from './clock.js';
import { RoomManager } from './roomManager.js';
import { roomRoutes, WS_MAX_MESSAGE_BYTES, WS_PATH } from './wsRoute.js';

let app: FastifyInstance;
let url: string;

beforeEach(async () => {
  app = await buildApp();
  url = await listen(app);
});

afterEach(() => app.close());

async function listen(server: FastifyInstance): Promise<string> {
  const address = await server.listen({ host: '127.0.0.1', port: 0 });
  return `${address.replace(/^http/, 'ws')}${WS_PATH}`;
}

async function connect(headers: Record<string, string> = {}) {
  const socket = new WebSocket(url, { headers });
  const queue: ServerEvent[] = [];
  let wake = () => {};
  socket.addEventListener('message', (message) => {
    queue.push(ServerEventSchema.parse(JSON.parse(String(message.data))));
    wake();
  });
  const closed = new Promise<number>((resolve) => {
    socket.addEventListener('close', (event) => resolve(event.code));
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });

  return {
    socket,
    closed,
    send: (message: unknown) => socket.send(JSON.stringify(message)),
    async next(): Promise<ServerEvent> {
      while (queue.length === 0) await new Promise<void>((resolve) => (wake = resolve));
      return queue.shift() as ServerEvent;
    },
  };
}

describe(`WebSocket ${WS_PATH}`, () => {
  it('creates and joins a room and tracks disconnects', async () => {
    const anna = await connect();
    anna.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
    const created = await anna.next();
    if (created.type !== 'room_joined') throw new Error(`Got ${created.type}`);
    const { roomCode } = created.snapshot;

    const bo = await connect();
    bo.send({ type: 'join_room', role: 'player', roomCode, name: 'Bo', emoji: '🐼' });
    expect(await bo.next()).toMatchObject({ type: 'room_joined', role: 'player' });
    expect(await anna.next()).toMatchObject({
      type: 'room_snapshot',
      snapshot: { players: [{ name: 'Anna' }, { name: 'Bo' }] },
    });

    bo.socket.close();
    expect(await anna.next()).toMatchObject({
      type: 'room_snapshot',
      snapshot: { players: [{ connected: true }, { name: 'Bo', connected: false }] },
    });
  });

  it('rejects invalid and binary messages and stays open', async () => {
    const client = await connect();

    client.socket.send('not json');
    expect(await client.next()).toMatchObject({ type: 'error', code: 'invalid_message' });
    client.socket.send(new Uint8Array([1, 2, 3]));
    expect(await client.next()).toMatchObject({ type: 'error', code: 'invalid_message' });
    client.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
    expect(await client.next()).toMatchObject({ type: 'room_joined' });
  });

  it('drops a socket that sends an oversized message', async () => {
    const client = await connect();

    client.socket.send('x'.repeat(WS_MAX_MESSAGE_BYTES + 1));

    expect(await client.closed).toBe(1009);
  });

  it('shuts down with the host still connected, leaving no failover timer behind', async () => {
    let pending = 0;
    const clock: Clock = {
      now: () => Date.now(),
      schedule: () => {
        pending += 1;
        return () => (pending -= 1);
      },
    };
    await app.close();
    app = Fastify();
    await app.register(websocket);
    await app.register(roomRoutes, { rooms: new RoomManager({ clock }) });
    url = await listen(app);
    const client = await connect();
    client.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
    await client.next();

    await app.close();
    await client.closed;

    expect(pending).toBe(0);
  });
});

describe('rate limiting', () => {
  it('limits by CF-Connecting-IP behind a local proxy and keeps the socket open', async () => {
    await app.close();
    app = await buildApp({ rateLimit: { limits: { createPerIp: { max: 1, windowMs: 60_000 } } } });
    url = await listen(app);
    const create = async (ip: string) => {
      const client = await connect({ 'CF-Connecting-IP': ip });
      client.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });
      return { client, reply: await client.next() };
    };

    expect((await create('198.51.100.1')).reply).toMatchObject({ type: 'room_joined' });
    const blocked = await create('198.51.100.1');
    expect(blocked.reply).toMatchObject({ type: 'error', code: 'rate_limited' });
    expect((await create('198.51.100.2')).reply).toMatchObject({ type: 'room_joined' });
    expect(blocked.client.socket.readyState).toBe(WebSocket.OPEN);
  });

  it('cancels the prune timer when the server closes', async () => {
    let pending = 0;
    const clock: Clock = {
      now: () => Date.now(),
      schedule: () => {
        pending += 1;
        return () => (pending -= 1);
      },
    };
    await app.close();
    app = Fastify();
    await app.register(websocket);
    await app.register(roomRoutes, { rooms: new RoomManager(), rateLimit: { clock } });
    await app.ready();
    expect(pending).toBe(1);

    await app.close();

    expect(pending).toBe(0);
  });
});

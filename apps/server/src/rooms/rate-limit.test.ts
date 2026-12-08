import { MAX_PLAYERS, ServerEventSchema, type ServerEvent } from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import type { Clock } from './clock.js';
import { RateLimiter, type RateLimiterOptions } from './rate-limit.js';
import type { Connection } from './room.js';
import { RoomManager } from './roomManager.js';
import { createClientSession } from './session.js';

const MINUTE_MS = 60_000;
const IP = '198.51.100.1';

class FakeClock implements Clock {
  private time = 1_000_000;
  private timers: { at: number; callback: () => void }[] = [];

  now(): number {
    return this.time;
  }

  schedule(callback: () => void, delayMs: number): () => void {
    const timer = { at: this.time + delayMs, callback };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((other) => other !== timer);
    };
  }

  get pending(): number {
    return this.timers.length;
  }

  advance(ms: number): void {
    this.time += ms;
    const due = this.timers.filter((timer) => timer.at <= this.time);
    this.timers = this.timers.filter((timer) => timer.at > this.time);
    for (const timer of due) timer.callback();
  }
}

function setup(options: RateLimiterOptions = {}) {
  const clock = new FakeClock();
  const limiter = new RateLimiter({ clock, ...options });
  // The room manager gets its own clock, so `clock.pending` counts only the limiter's timers.
  const rooms = new RoomManager({ clock: new FakeClock() });
  let names = 0;

  function client(ip = IP) {
    const events: ServerEvent[] = [];
    let closed = false;
    const connection: Connection = {
      send: (event) => events.push(ServerEventSchema.parse(event)),
      close: () => (closed = true),
    };
    const session = createClientSession(
      rooms,
      connection,
      (error) => {
        throw error;
      },
      limiter.forConnection(ip),
    );

    /** Sends one message and returns the error code of the reply, or the reply's type. */
    function send(message: object): string {
      session.receive(JSON.stringify(message));
      const reply = events.at(-1);
      if (!reply) throw new Error('No reply');
      return reply.type === 'error' ? reply.code : reply.type;
    }

    const name = `Player ${(names += 1)}`;
    return {
      events,
      send,
      get closed() {
        return closed;
      },
      create: () => send({ type: 'create_room', name, emoji: '🦊' }),
      join: (roomCode: string) =>
        send({ type: 'join_room', role: 'player', roomCode, name, emoji: '🐼' }),
    };
  }

  /** Creates a room from another address and returns its code. */
  function openRoom(): string {
    const host = client('192.0.2.200');
    host.create();
    const [joined] = host.events;
    if (joined?.type !== 'room_joined') throw new Error('Not created');
    return joined.snapshot.roomCode;
  }

  /** A well-formed code that names no room. */
  function unknownCode(): string {
    return ['ZZZZ', 'YYYY'].find((code) => rooms.getRoomPhase(code) === null) as string;
  }

  return { clock, limiter, client, openRoom, unknownCode };
}

describe('create_room limit', () => {
  it('allows 5 per address per 10 minutes and recovers after the window', () => {
    const { clock, client } = setup();
    for (let i = 0; i < 5; i += 1) expect(client().create()).toBe('room_joined');

    const blocked = client();
    expect(blocked.create()).toBe('rate_limited');
    expect(blocked.events.at(-1)).toEqual({
      type: 'error',
      code: 'rate_limited',
      message: 'Too many attempts, try again later',
    });
    expect(blocked.closed).toBe(false);
    expect(client('198.51.100.2').create()).toBe('room_joined');

    clock.advance(10 * MINUTE_MS - 1);
    expect(blocked.create()).toBe('rate_limited');
    clock.advance(1);
    expect(blocked.create()).toBe('room_joined');
  });

  it('slides: each attempt frees its own slot', () => {
    const { clock, client } = setup();
    client().create();
    clock.advance(5 * MINUTE_MS);
    for (let i = 0; i < 4; i += 1) client().create();

    clock.advance(5 * MINUTE_MS);
    expect(client().create()).toBe('room_joined');
    expect(client().create()).toBe('rate_limited');
  });
});

describe('join_room limits', () => {
  it('lets a full room of players join from one address', () => {
    const { client } = setup();
    const host = client();
    host.create();
    const [joined] = host.events;
    if (joined?.type !== 'room_joined') throw new Error('Not created');
    const { roomCode } = joined.snapshot;

    for (let i = 1; i < MAX_PLAYERS; i += 1) expect(client().join(roomCode)).toBe('room_joined');
    // The next attempt is turned down by the room, not by a limit.
    expect(client().join(roomCode)).toBe('room_full');
  });

  it('allows 60 attempts per address per minute, successful or not', () => {
    const { clock, client, openRoom } = setup();
    const roomCode = openRoom();
    for (let i = 0; i < 15; i += 1) client().join(roomCode);
    for (let i = 15; i < 60; i += 1) expect(client().join(roomCode)).toBe('room_full');

    const blocked = client();
    expect(blocked.join(roomCode)).toBe('rate_limited');
    expect(client('198.51.100.2').join(roomCode)).toBe('room_full');
    clock.advance(MINUTE_MS);
    expect(blocked.join(roomCode)).toBe('room_full');
  });

  it('blocks every join after 20 failed ones in 5 minutes, then recovers', () => {
    const { clock, client, openRoom, unknownCode } = setup();
    const roomCode = openRoom();
    const missing = unknownCode();
    for (let i = 0; i < 20; i += 1) expect(client().join(missing)).toBe('room_not_found');

    const blocked = client();
    expect(blocked.join(missing)).toBe('rate_limited');
    // A correct guess must not get through either.
    expect(blocked.join(roomCode)).toBe('rate_limited');
    expect(client('198.51.100.2').join(roomCode)).toBe('room_joined');
    expect(client().create()).toBe('room_joined');

    clock.advance(5 * MINUTE_MS);
    expect(blocked.join(roomCode)).toBe('room_joined');
  });

  it('counts malformed room codes as failed joins', () => {
    const { client, openRoom } = setup();
    const roomCode = openRoom();
    for (let i = 0; i < 20; i += 1) expect(client().join('0O1I')).toBe('invalid_message');

    expect(client().join('0O1I')).toBe('rate_limited');
    expect(client().join(roomCode)).toBe('rate_limited');
  });

  it('does not count other invalid messages', () => {
    const { client, openRoom } = setup();
    const roomCode = openRoom();
    const sender = client();
    for (let i = 0; i < 30; i += 1) {
      expect(sender.send({ type: 'join_room', role: 'player', roomCode })).toBe('invalid_message');
      expect(sender.send({ type: 'nonsense' })).toBe('invalid_message');
    }

    expect(sender.join(roomCode)).toBe('room_joined');
  });

  it('applies to tv joins too', () => {
    const { client, openRoom } = setup();
    const message = { type: 'join_room', role: 'tv', roomCode: openRoom() };
    const tv = client();
    for (let i = 0; i < 10; i += 1) expect(tv.send(message)).toBe('invalid_message');

    expect(tv.send(message)).toBe('rate_limited');
  });
});

describe('per-connection limit', () => {
  it('allows 10 create or join attempts per minute on one socket', () => {
    const { clock, client, unknownCode } = setup();
    const missing = unknownCode();
    const socket = client();
    for (let i = 0; i < 10; i += 1) expect(socket.join(missing)).toBe('room_not_found');

    expect(socket.join(missing)).toBe('rate_limited');
    expect(socket.create()).toBe('rate_limited');
    expect(client().join(missing)).toBe('room_not_found');

    clock.advance(MINUTE_MS);
    expect(socket.create()).toBe('room_joined');
  });

  it('does not count rejected attempts against the address', () => {
    const { client, unknownCode } = setup();
    const missing = unknownCode();
    const socket = client();
    for (let i = 0; i < 100; i += 1) socket.join(missing);

    // 10 of the 20 allowed failures are left.
    for (let i = 0; i < 10; i += 1) expect(client().join(missing)).toBe('room_not_found');
    expect(client().join(missing)).toBe('rate_limited');
  });
});

describe('configuration and memory', () => {
  it('overrides single rules and keeps the other defaults', () => {
    const { client } = setup({ limits: { createPerIp: { max: 1, windowMs: 1000 } } });

    expect(client().create()).toBe('room_joined');
    expect(client().create()).toBe('rate_limited');
  });

  it('prunes addresses without recent attempts', () => {
    const { clock, limiter, client, unknownCode } = setup();
    client().join(unknownCode());
    client('198.51.100.2').create();
    expect(limiter.trackedKeys).toBe(3);

    clock.advance(MINUTE_MS);
    expect(limiter.trackedKeys).toBe(2); // the join window has passed
    for (let minute = 1; minute < 10; minute += 1) clock.advance(MINUTE_MS);
    expect(limiter.trackedKeys).toBe(0);
  });

  it('caps tracked addresses before their windows expire, evicting the least recent', () => {
    const { limiter, client } = setup({ maxKeys: 3 });

    for (let host = 1; host <= 10; host += 1) client(`198.51.100.${host}`).create();
    expect(limiter.trackedKeys).toBe(3);
  });

  it('refreshes the recency of an address that is seen again', () => {
    const { client } = setup({
      maxKeys: 2,
      limits: { createPerIp: { max: 2, windowMs: 10 * MINUTE_MS } },
    });
    client('198.51.100.1').create();
    client('198.51.100.2').create();
    client('198.51.100.1').create(); // address 1 is now the most recent
    client('198.51.100.3').create(); // evicts address 2

    expect(client('198.51.100.1').create()).toBe('rate_limited'); // still tracked, 2 attempts
  });

  it('rejects everything when a rule allows no attempts', () => {
    const { client } = setup({ limits: { createPerIp: { max: 0, windowMs: MINUTE_MS } } });

    expect(client().create()).toBe('rate_limited');
    expect(client('198.51.100.9').create()).toBe('rate_limited');
  });

  it('keeps one prune timer and cancels it on close', () => {
    const { clock, limiter } = setup();
    expect(clock.pending).toBe(1);
    clock.advance(MINUTE_MS);
    expect(clock.pending).toBe(1);

    limiter.close();

    expect(clock.pending).toBe(0);
  });
});

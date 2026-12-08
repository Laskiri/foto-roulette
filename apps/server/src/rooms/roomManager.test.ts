import {
  AVATAR_EMOJIS,
  DEFAULT_ROOM_SETTINGS,
  MAX_PLAYERS,
  MIN_UPLOAD_PHOTOS,
  PlayerTokenSchema,
  ROOM_CODE_ALPHABET,
  RoomCodeSchema,
  ServerEventSchema,
  type RoomSnapshot,
  type ServerEvent,
} from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import type { Clock } from './clock.js';
import { createRoomCode } from './ids.js';
import type { Connection } from './room.js';
import { RoomManager, type RoomManagerOptions } from './roomManager.js';
import { createClientSession } from './session.js';

const GRACE_MS = 1000;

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

/** Records what the server sends, checking each event against the shared contract. */
class FakeConnection implements Connection {
  readonly events: ServerEvent[] = [];
  closed = false;

  send(event: ServerEvent): void {
    // Equality catches extra fields, which the schema would silently strip.
    expect(ServerEventSchema.parse(event)).toEqual(event);
    this.events.push(event);
  }

  close(): void {
    this.closed = true;
  }

  get last(): ServerEvent {
    const event = this.events.at(-1);
    if (!event) throw new Error('Nothing was sent');
    return event;
  }

  get snapshot(): RoomSnapshot {
    for (const event of [...this.events].reverse()) {
      if (event.type === 'room_snapshot' || event.type === 'room_joined') return event.snapshot;
    }
    throw new Error('No snapshot was sent');
  }

  get errorCode(): string | null {
    return this.last.type === 'error' ? this.last.code : null;
  }
}

function setup(options: RoomManagerOptions = {}) {
  const clock = new FakeClock();
  const internalErrors: unknown[] = [];
  const rooms = new RoomManager({ clock, hostGraceMs: GRACE_MS, ...options });

  function client() {
    const connection = new FakeConnection();
    const session = createClientSession(rooms, connection, (error) => internalErrors.push(error));
    const send = (message: unknown) => session.receive(JSON.stringify(message));
    return { connection, session, send };
  }

  function credentials(connection: FakeConnection) {
    const joined = connection.events.find((event) => event.type === 'room_joined');
    if (joined?.type !== 'room_joined' || joined.role !== 'player') throw new Error('Not joined');
    return {
      code: joined.snapshot.roomCode,
      playerId: joined.playerId,
      token: joined.playerToken,
    };
  }

  function host(name = 'Vært') {
    const created = client();
    created.send({ type: 'create_room', name, emoji: '🦊' });
    return { ...created, ...credentials(created.connection) };
  }

  function join(roomCode: string, name: string) {
    const joining = client();
    joining.send({ type: 'join_room', role: 'player', roomCode, name, emoji: '🦊' });
    return { ...joining, ...credentials(joining.connection) };
  }

  return { clock, rooms, client, host, join, internalErrors };
}

function hostName(snapshot: RoomSnapshot): string | undefined {
  return snapshot.players.find((player) => player.isHost)?.name;
}

describe('room codes', () => {
  it('uses only the unambiguous alphabet', () => {
    const codes = Array.from({ length: 500 }, createRoomCode);

    for (const code of codes) expect(RoomCodeSchema.safeParse(code).success).toBe(true);
    for (const letter of '0O1IL') expect(ROOM_CODE_ALPHABET).not.toContain(letter);
  });

  it('retries until it finds a free code', () => {
    const candidates = ['AAAA', 'AAAA', 'AAAA', 'BBBB'];
    const { host } = setup({ generateCode: () => candidates.shift() ?? 'CCCC' });

    expect(host().code).toBe('AAAA');
    expect(host().code).toBe('BBBB');
  });

  it('gives up when no code is free', () => {
    const { host, client } = setup({ generateCode: () => 'AAAA' });
    host();
    const second = client();

    second.send({ type: 'create_room', name: 'To', emoji: '🦊' });

    expect(second.connection.errorCode).toBe('internal_error');
  });
});

describe('create and join', () => {
  it('creates a lobby with the sender as host and applies the requested settings', () => {
    const { client } = setup();
    const creator = client();

    creator.send({
      type: 'create_room',
      name: ' Anna ',
      emoji: '🐼',
      settings: { roundCount: 20 },
    });

    expect(creator.connection.last).toMatchObject({ type: 'room_joined', role: 'player' });
    expect(creator.connection.snapshot).toMatchObject({
      phase: 'LOBBY',
      settings: { ...DEFAULT_ROOM_SETTINGS, roundCount: 20 },
      players: [{ name: 'Anna', emoji: '🐼', colorIndex: 0, isHost: true, connected: true }],
      hostControls: false,
    });
  });

  it('tells the others about a new player without revealing any token', () => {
    const { host, join } = setup();
    const anna = host('Anna');
    const bo = join(anna.code, 'Bo');

    expect(anna.connection.last.type).toBe('room_snapshot');
    expect(anna.connection.snapshot.you?.playerId).toBe(anna.playerId);
    expect(anna.connection.snapshot.players.map((player) => player.name)).toEqual(['Anna', 'Bo']);
    expect(bo.connection.events).toHaveLength(1);
    expect(PlayerTokenSchema.safeParse(bo.token).success).toBe(true);
    expect(bo.token).not.toBe(anna.token);
    expect(JSON.stringify(anna.connection.events)).not.toContain(bo.token);
    expect(JSON.stringify(bo.connection.events)).not.toContain(anna.token);
  });

  it(`holds ${MAX_PLAYERS} players with unique colours and avatars, and no more`, () => {
    const { host, join, client } = setup();
    const first = host();
    for (let number = 2; number <= MAX_PLAYERS; number += 1) join(first.code, `P${number}`);

    const { players } = first.connection.snapshot;
    expect(players).toHaveLength(MAX_PLAYERS);
    expect(new Set(players.map((player) => player.id)).size).toBe(MAX_PLAYERS);
    expect(new Set(players.map((player) => player.colorIndex)).size).toBe(MAX_PLAYERS);
    expect(new Set(players.map((player) => player.emoji)).size).toBe(MAX_PLAYERS);
    for (const player of players) expect(AVATAR_EMOJIS).toContain(player.emoji);

    const late = client();
    late.send({
      type: 'join_room',
      role: 'player',
      roomCode: first.code,
      name: 'Sen',
      emoji: '🦊',
    });
    expect(late.connection.errorCode).toBe('room_full');
  });

  it.each([
    ['an unknown room', { roomCode: 'ZZZZ', name: 'Bo' }, 'room_not_found'],
    ['a taken name', { roomCode: 'AAAA', name: 'ANNA' }, 'name_taken'],
  ])('rejects joining %s', (_case, fields, code) => {
    const { host, client } = setup({ generateCode: () => 'AAAA' });
    host('Anna');
    const joining = client();

    joining.send({ type: 'join_room', role: 'player', emoji: '🦊', ...fields });

    expect(joining.connection.errorCode).toBe(code);
  });

  it('rejects joining outside the lobby', () => {
    const { rooms, host, client } = setup();
    const anna = host();
    rooms.setRoomPhase(anna.code, 'ROUND_ACTIVE');
    const joining = client();

    joining.send({
      type: 'join_room',
      role: 'player',
      roomCode: anna.code,
      name: 'Bo',
      emoji: '🦊',
    });

    expect(joining.connection.errorCode).toBe('wrong_phase');
  });

  it('allows one seat per socket', () => {
    const { host } = setup();
    const anna = host();

    anna.send({ type: 'create_room', name: 'Igen', emoji: '🦊' });

    expect(anna.connection.errorCode).toBe('already_joined');
  });
});

describe('settings', () => {
  it('lets the host change them in the lobby, keeping omitted fields', () => {
    const { host, join } = setup();
    const anna = host();
    const bo = join(anna.code, 'Bo');

    anna.send({ type: 'update_settings', settings: { answerSeconds: 10 } });
    anna.send({ type: 'update_settings', settings: { plantMode: true } });

    expect(bo.connection.snapshot.settings).toEqual({
      ...DEFAULT_ROOM_SETTINGS,
      answerSeconds: 10,
      plantMode: true,
    });
  });

  it('rejects other players', () => {
    const { host, join } = setup();
    const anna = host();
    const bo = join(anna.code, 'Bo');

    bo.send({ type: 'update_settings', settings: { roundCount: 10 } });

    expect(bo.connection.errorCode).toBe('not_host');
    expect(anna.connection.snapshot.settings.roundCount).toBe(DEFAULT_ROOM_SETTINGS.roundCount);
  });

  it('rejects changes outside the lobby', () => {
    const { rooms, host } = setup();
    const anna = host();
    rooms.setRoomPhase(anna.code, 'SCOREBOARD');

    anna.send({ type: 'update_settings', settings: { roundCount: 10 } });

    expect(anna.connection.errorCode).toBe('wrong_phase');
  });

  it('rejects a socket without a seat', () => {
    const { client } = setup();
    const stranger = client();

    stranger.send({ type: 'update_settings', settings: {} });

    expect(stranger.connection.errorCode).toBe('not_joined');
  });
});

describe('ready', () => {
  const photos = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ photoId: `photo-${index}`, planted: false }));

  it(`needs ${MIN_UPLOAD_PHOTOS} uploaded photos`, () => {
    const { rooms, host } = setup();
    const anna = host('Anna');
    rooms.setPlayerPhotos(anna.code, anna.playerId, photos(MIN_UPLOAD_PHOTOS - 1));

    anna.send({ type: 'ready', ready: true });

    expect(anna.connection.errorCode).toBe('not_enough_photos');
    expect(anna.connection.snapshot.players[0]?.photosReady).toBe(false);
  });

  it('can be set and withdrawn, and everybody is told', () => {
    const { rooms, host, join } = setup();
    const anna = host('Anna');
    const bo = join(anna.code, 'Bo');
    rooms.setPlayerPhotos(anna.code, anna.playerId, photos(MIN_UPLOAD_PHOTOS));

    anna.send({ type: 'ready', ready: true });
    expect(bo.connection.snapshot.players[0]?.photosReady).toBe(true);
    anna.send({ type: 'ready', ready: false });

    expect(bo.connection.snapshot.players[0]?.photosReady).toBe(false);
  });

  it('is withdrawn when the photos change', () => {
    const { rooms, host } = setup();
    const anna = host('Anna');
    rooms.setPlayerPhotos(anna.code, anna.playerId, photos(MIN_UPLOAD_PHOTOS));
    anna.send({ type: 'ready', ready: true });

    rooms.setPlayerPhotos(anna.code, anna.playerId, photos(MIN_UPLOAD_PHOTOS + 1));

    expect(anna.connection.snapshot.players[0]).toMatchObject({
      photosReady: false,
      photoCount: MIN_UPLOAD_PHOTOS + 1,
    });
    expect(anna.connection.snapshot.photoPoolSize).toBe(MIN_UPLOAD_PHOTOS + 1);
    expect(anna.connection.snapshot.you?.photos).toHaveLength(MIN_UPLOAD_PHOTOS + 1);
  });

  it('is only possible in the lobby and with a seat', () => {
    const { rooms, host, client } = setup();
    const anna = host('Anna');
    rooms.setRoomPhase(anna.code, 'ROUND_ACTIVE');
    const stranger = client();

    anna.send({ type: 'ready', ready: false });
    stranger.send({ type: 'ready', ready: false });

    expect(anna.connection.errorCode).toBe('wrong_phase');
    expect(stranger.connection.errorCode).toBe('not_joined');
  });
});

describe('kick', () => {
  function lobby() {
    const context = setup();
    const anna = context.host('Anna');
    const bo = context.join(anna.code, 'Bo');
    const carl = context.join(anna.code, 'Carl');
    const kick = (by: typeof anna, playerId: string) =>
      by.send({ type: 'host_kick_player', playerId });
    return { ...context, anna, bo, carl, kick };
  }

  it('removes a disconnected player, revokes the token and frees the colour', () => {
    const { rooms, anna, bo, carl, kick, join } = lobby();
    const removed: string[] = [];
    rooms.onPlayerRemoved((_code, playerId) => removed.push(playerId));
    bo.session.disconnect();
    expect(carl.connection.snapshot.players[1]).toMatchObject({ name: 'Bo', connected: false });

    kick(anna, bo.playerId);

    expect(carl.connection.snapshot.players.map((player) => player.name)).toEqual(['Anna', 'Carl']);
    expect(rooms.authenticatePlayer(anna.code, bo.token)).toBeNull();
    expect(removed).toEqual([bo.playerId]);
    expect(join(anna.code, 'Dina').connection.snapshot.players.at(-1)?.colorIndex).toBe(1);
  });

  it('rejects kicking a connected player, including the host', () => {
    const { anna, bo, kick } = lobby();

    kick(anna, bo.playerId);
    expect(anna.connection.errorCode).toBe('player_still_connected');
    kick(anna, anna.playerId);
    expect(anna.connection.errorCode).toBe('invalid_message');
  });

  it('never removes the host, not even a disconnected one', () => {
    const { rooms, anna } = lobby();
    anna.session.disconnect();

    expect(() => rooms.kickPlayer(anna.code, anna.playerId, anna.playerId)).toThrow(
      'The host cannot kick themselves',
    );
    expect(rooms.authenticatePlayer(anna.code, anna.token)).not.toBeNull();
  });

  it('rejects other players, unknown targets and other phases', () => {
    const { rooms, anna, bo, carl, kick } = lobby();
    bo.session.disconnect();

    kick(carl, bo.playerId);
    expect(carl.connection.errorCode).toBe('not_host');
    kick(anna, 'nobody');
    expect(anna.connection.errorCode).toBe('player_not_found');
    rooms.setRoomPhase(anna.code, 'ROUND_REVEAL');
    kick(anna, bo.playerId);
    expect(anna.connection.errorCode).toBe('wrong_phase');
  });
});

describe('host failover', () => {
  function lobby() {
    const context = setup();
    const anna = context.host('Anna');
    const bo = context.join(anna.code, 'Bo');
    const carl = context.join(anna.code, 'Carl');
    return { ...context, anna, bo, carl };
  }

  it('moves the host role after the grace period, to the longest-connected player', () => {
    const { clock, rooms, anna, bo, carl } = lobby();
    // Bo joined first but has now been connected for a shorter time than Carl.
    const rejoined = new FakeConnection();
    rooms.disconnectPlayer(anna.code, bo.playerId, bo.connection);
    rooms.connectPlayer(anna.code, bo.playerId, rejoined);

    anna.session.disconnect();
    clock.advance(GRACE_MS - 1);
    expect(hostName(carl.connection.snapshot)).toBe('Anna');
    clock.advance(1);

    expect(hostName(carl.connection.snapshot)).toBe('Carl');
    expect(hostName(rejoined.snapshot)).toBe('Carl');
    carl.send({ type: 'update_settings', settings: { roundCount: 10 } });
    expect(carl.connection.snapshot.settings.roundCount).toBe(10);
  });

  it('keeps a host who returns in time', () => {
    const { clock, rooms, anna, bo } = lobby();
    anna.session.disconnect();
    clock.advance(GRACE_MS - 1);

    rooms.connectPlayer(anna.code, anna.playerId, new FakeConnection());
    clock.advance(GRACE_MS);

    expect(hostName(bo.connection.snapshot)).toBe('Anna');
    expect(clock.pending).toBe(0);
  });

  it('does not restart the grace period when other players come and go', () => {
    const { clock, anna, bo, carl } = lobby();
    anna.session.disconnect();
    clock.advance(GRACE_MS - 1);
    carl.session.disconnect();
    clock.advance(1);

    expect(hostName(bo.connection.snapshot)).toBe('Bo');
  });

  it('moves on again when the new host disappears too', () => {
    const { clock, anna, bo, carl } = lobby();
    anna.session.disconnect();
    clock.advance(GRACE_MS);
    bo.session.disconnect();
    clock.advance(GRACE_MS);

    expect(hostName(carl.connection.snapshot)).toBe('Carl');
  });

  it('waits for somebody to connect when the room is empty', () => {
    const { clock, anna, bo, carl, join } = lobby();
    for (const player of [anna, bo, carl]) player.session.disconnect();
    clock.advance(GRACE_MS);

    const dina = join(anna.code, 'Dina');

    expect(hostName(dina.connection.snapshot)).toBe('Dina');
  });

  it('schedules nothing once closed', () => {
    const { clock, rooms, anna, bo } = lobby();
    anna.session.disconnect();
    rooms.close();
    bo.session.disconnect();

    expect(clock.pending).toBe(0);
  });
});

describe('connections', () => {
  it('replaces an earlier socket, which then loses the seat', () => {
    const { rooms, host } = setup();
    const anna = host();
    const newer = new FakeConnection();

    rooms.connectPlayer(anna.code, anna.playerId, newer);
    expect(anna.connection.closed).toBe(true);
    anna.send({ type: 'update_settings', settings: { roundCount: 10 } });
    expect(anna.connection.errorCode).toBe('not_joined');
    anna.session.disconnect();

    expect(newer.snapshot.players[0]?.connected).toBe(true);
    expect(newer.snapshot.settings.roundCount).toBe(DEFAULT_ROOM_SETTINGS.roundCount);
  });
});

describe('photo store interface', () => {
  it('authenticates a token only in its own room', () => {
    const { rooms, host } = setup();
    const anna = host('Anna');
    const bo = host('Bo');

    expect(rooms.authenticatePlayer(anna.code, anna.token)).toEqual({ playerId: anna.playerId });
    expect(rooms.authenticatePlayer(anna.code, bo.token)).toBeNull();
    expect(rooms.authenticatePlayer('ZZZZ', anna.token)).toBeNull();
  });

  it('reports the phase, or null without a room', () => {
    const { rooms, host } = setup();
    const { code } = host();

    expect(rooms.getRoomPhase(code)).toBe('LOBBY');
    rooms.deleteRoom(code, 'host');
    expect(rooms.getRoomPhase(code)).toBeNull();
  });

  it('announces deletion to listeners and players until unsubscribed', () => {
    const errors: unknown[] = [];
    const { clock, rooms, host, join } = setup({ onListenerError: (error) => errors.push(error) });
    const anna = host('Anna');
    const bo = join(anna.code, 'Bo');
    const other = host('Carl');
    const deleted: string[] = [];
    rooms.onRoomDeleted(() => {
      throw new Error('broken listener');
    });
    const unsubscribe = rooms.onRoomDeleted((code) => deleted.push(code));
    anna.session.disconnect();

    rooms.deleteRoom(anna.code, 'idle');
    rooms.deleteRoom(anna.code, 'idle');
    unsubscribe();
    rooms.deleteRoom(other.code, 'host');

    expect(deleted).toEqual([anna.code]);
    expect(errors).toHaveLength(2);
    expect(bo.connection.last).toEqual({ type: 'room_deleted', reason: 'idle' });
    expect(bo.connection.closed).toBe(true);
    expect(rooms.authenticatePlayer(anna.code, anna.token)).toBeNull();
    expect(clock.pending).toBe(0);
  });
});

describe('invalid events', () => {
  it.each([
    ['text that is not JSON', '{'],
    ['a non-object', '42'],
    ['an unknown type', '{"type":"drop_tables"}'],
    ['a missing field', '{"type":"create_room","name":"Anna"}'],
    ['an unknown key', '{"type":"create_room","name":"Anna","emoji":"🦊","isHost":true}'],
    ['a bad setting', '{"type":"update_settings","settings":{"roundCount":11}}'],
    ['an event of a later task', '{"type":"host_start_game"}'],
  ])('answers %s with the shared error event', (_case, text) => {
    const { client, internalErrors } = setup();
    const sender = client();

    sender.session.receive(text);

    expect(sender.connection.events).toHaveLength(1);
    expect(sender.connection.errorCode).toBe('invalid_message');
    expect(internalErrors).toEqual([]);
  });

  it('reports unexpected failures as internal errors', () => {
    const { client, internalErrors } = setup({
      generateCode: () => {
        throw new Error('boom');
      },
    });
    const sender = client();

    sender.send({ type: 'create_room', name: 'Anna', emoji: '🦊' });

    expect(sender.connection.errorCode).toBe('internal_error');
    expect(internalErrors).toHaveLength(1);
  });
});

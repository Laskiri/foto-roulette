import { timingSafeEqual } from 'node:crypto';
import {
  AVATAR_EMOJIS,
  DEFAULT_ROOM_SETTINGS,
  MAX_PLAYERS,
  MIN_UPLOAD_PHOTOS,
  PLAYER_COLOR_COUNT,
  type AvatarEmoji,
  type ColorIndex,
  type OwnPhoto,
  type PlayerId,
  type PlayerName,
  type PlayerToken,
  type RoomCode,
  type RoomDeletedEvent,
  type RoomPhase,
  type RoomSettings,
  type RoomSettingsPatch,
} from '@foto-roulette/shared';
import type { RoomAccess } from '../photos/room-access.js';
import { systemClock, type Clock } from './clock.js';
import { RoomError } from './errors.js';
import { createPlayerId, createPlayerToken, createRoomCode } from './ids.js';
import type { Connection, Room, RoomPlayer } from './room.js';
import { buildSnapshot } from './snapshot.js';

/** How long the host may be gone before another player takes over. */
export const DEFAULT_HOST_GRACE_MS = 30_000;

const MAX_CODE_ATTEMPTS = 100;

export interface RoomManagerOptions {
  clock?: Clock;
  hostGraceMs?: number;
  /** Source of candidate room codes; taken codes are retried. */
  generateCode?: () => RoomCode;
  /** Receives errors thrown by event listeners. */
  onListenerError?: (error: unknown) => void;
}

export interface PlayerProfile {
  name: PlayerName;
  /** The preferred avatar. Another one is assigned if it is taken in the room. */
  emoji: AvatarEmoji;
}

/** A player's place in a room. */
export interface Seat {
  code: RoomCode;
  playerId: PlayerId;
}

export type RoomDeletedListener = (code: RoomCode) => void;
export type PlayerRemovedListener = (code: RoomCode, playerId: PlayerId) => void;

/**
 * Owns every room. Methods that change a room send the resulting events to its connected players,
 * and throw a `RoomError` when the change is not allowed.
 */
export class RoomManager implements RoomAccess {
  private readonly rooms = new Map<RoomCode, Room>();
  private readonly roomDeletedListeners = new Set<RoomDeletedListener>();
  private readonly playerRemovedListeners = new Set<PlayerRemovedListener>();
  private readonly clock: Clock;
  private readonly hostGraceMs: number;
  private readonly generateCode: () => RoomCode;
  private readonly onListenerError: (error: unknown) => void;
  private connectionCounter = 0;
  private closed = false;

  constructor({
    clock = systemClock,
    hostGraceMs = DEFAULT_HOST_GRACE_MS,
    generateCode = createRoomCode,
    onListenerError = (error) => console.error(error),
  }: RoomManagerOptions = {}) {
    this.clock = clock;
    this.hostGraceMs = hostGraceMs;
    this.generateCode = generateCode;
    this.onListenerError = onListenerError;
  }

  createRoom(
    profile: PlayerProfile,
    connection: Connection,
    settings: RoomSettingsPatch = {},
  ): Seat {
    const code = this.reserveCode();
    const host = this.createPlayer(profile, connection, []);
    const room: Room = {
      code,
      phase: 'LOBBY',
      settings: applySettings(DEFAULT_ROOM_SETTINGS, settings),
      hostId: host.id,
      players: new Map([[host.id, host]]),
      cancelHostFailover: null,
    };
    this.rooms.set(code, room);

    this.sendJoined(room, host);
    return { code, playerId: host.id };
  }

  joinRoom(code: RoomCode, profile: PlayerProfile, connection: Connection): Seat {
    const room = this.requireRoom(code);
    requireLobby(room);
    const players = [...room.players.values()];
    if (players.length >= MAX_PLAYERS) throw new RoomError('room_full', 'The room is full');
    const name = foldName(profile.name);
    if (players.some((player) => foldName(player.name) === name)) {
      throw new RoomError('name_taken', 'Another player already has that name');
    }

    const player = this.createPlayer(profile, connection, players);
    room.players.set(player.id, player);
    this.reconcileHost(room);

    this.sendJoined(room, player);
    this.broadcastSnapshot(room, player.id);
    return { code, playerId: player.id };
  }

  updateSettings(code: RoomCode, actorId: PlayerId, patch: RoomSettingsPatch): void {
    const room = this.requireRoom(code);
    requireHost(room, actorId);
    requireLobby(room);

    room.settings = applySettings(room.settings, patch);
    this.broadcastSnapshot(room);
  }

  /** Marks the player's photo pool as ready, or reopens it. */
  setReady(code: RoomCode, playerId: PlayerId, ready: boolean): void {
    const room = this.requireRoom(code);
    requireLobby(room);
    const player = requirePlayer(room, playerId);
    if (ready && player.photos.length < MIN_UPLOAD_PHOTOS) {
      throw new RoomError('not_enough_photos', `Upload at least ${MIN_UPLOAD_PHOTOS} photos first`);
    }

    player.photosReady = ready;
    this.broadcastSnapshot(room);
  }

  /** Records the player's uploads after a change, which also un-readies them. For the photo API. */
  setPlayerPhotos(code: RoomCode, playerId: PlayerId, photos: readonly OwnPhoto[]): void {
    const room = this.requireRoom(code);
    const player = requirePlayer(room, playerId);

    player.photos = [...photos];
    player.photosReady = false;
    this.broadcastSnapshot(room);
  }

  /** Removes a disconnected player, which also revokes their token. */
  kickPlayer(code: RoomCode, actorId: PlayerId, targetId: PlayerId): void {
    const room = this.requireRoom(code);
    requireHost(room, actorId);
    requireLobby(room);
    const target = requirePlayer(room, targetId);
    // A room must never lose its host this way, not even one who is disconnected.
    if (target.id === room.hostId) {
      throw new RoomError('invalid_message', 'The host cannot kick themselves');
    }
    if (target.connection !== null) {
      throw new RoomError('player_still_connected', 'Only disconnected players can be kicked');
    }

    room.players.delete(target.id);
    this.notify(this.playerRemovedListeners, (listener) => listener(code, target.id));
    this.broadcastSnapshot(room);
  }

  /**
   * Attaches a socket to an existing player, replacing and closing any earlier one. Sends no
   * `room_joined`: that belongs to the reconnect flow (#14).
   */
  connectPlayer(code: RoomCode, playerId: PlayerId, connection: Connection): void {
    const room = this.requireRoom(code);
    const player = requirePlayer(room, playerId);
    const previous = player.connection;
    if (previous === connection) return;

    player.connection = connection;
    player.connectionOrder = this.nextConnectionOrder();
    player.disconnectedAt = null;
    previous?.close();

    this.reconcileHost(room);
    this.broadcastSnapshot(room);
  }

  /** Ignored unless `connection` is still the player's current socket. */
  disconnectPlayer(code: RoomCode, playerId: PlayerId, connection: Connection): void {
    const room = this.rooms.get(code);
    const player = room?.players.get(playerId);
    if (!room || !player || player.connection !== connection) return;

    player.connection = null;
    player.disconnectedAt = this.clock.now();

    this.reconcileHost(room);
    this.broadcastSnapshot(room);
  }

  /** Whether `connection` is the socket that currently speaks for the player. */
  isSeated({ code, playerId }: Seat, connection: Connection): boolean {
    return this.rooms.get(code)?.players.get(playerId)?.connection === connection;
  }

  authenticatePlayer(code: RoomCode, token: PlayerToken): { playerId: PlayerId } | null {
    for (const player of this.rooms.get(code)?.players.values() ?? []) {
      if (isSameSecret(player.token, token)) return { playerId: player.id };
    }
    return null;
  }

  getRoomPhase(code: RoomCode): RoomPhase | null {
    return this.rooms.get(code)?.phase ?? null;
  }

  /** Moves a room to another phase; the caller sends the matching events. For the round engine. */
  setRoomPhase(code: RoomCode, phase: Exclude<RoomPhase, 'ROOM_DELETED'>): void {
    this.requireRoom(code).phase = phase;
  }

  /** Forgets the room, tells its players and closes their sockets. Unknown codes are ignored. */
  deleteRoom(code: RoomCode, reason: RoomDeletedEvent['reason']): void {
    const room = this.rooms.get(code);
    if (!room) return;

    room.cancelHostFailover?.();
    this.rooms.delete(code);
    this.notify(this.roomDeletedListeners, (listener) => listener(code));
    for (const { connection } of room.players.values()) {
      connection?.send({ type: 'room_deleted', reason });
      connection?.close();
    }
  }

  /** Subscribes to room deletion and returns a function that unsubscribes. */
  onRoomDeleted(listener: RoomDeletedListener): () => void {
    this.roomDeletedListeners.add(listener);
    return () => this.roomDeletedListeners.delete(listener);
  }

  /** Subscribes to players leaving a room that lives on (kick) and returns an unsubscribe. */
  onPlayerRemoved(listener: PlayerRemovedListener): () => void {
    this.playerRemovedListeners.add(listener);
    return () => this.playerRemovedListeners.delete(listener);
  }

  /** Cancels all timers and schedules no new ones. Call before shutting the server down. */
  close(): void {
    this.closed = true;
    for (const room of this.rooms.values()) {
      room.cancelHostFailover?.();
      room.cancelHostFailover = null;
    }
  }

  private requireRoom(code: RoomCode): Room {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('room_not_found', 'No room with that code');
    return room;
  }

  private reserveCode(): RoomCode {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = this.generateCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('internal_error', 'Could not find a free room code');
  }

  private createPlayer(
    { name, emoji }: PlayerProfile,
    connection: Connection,
    others: readonly RoomPlayer[],
  ): RoomPlayer {
    return {
      id: createPlayerId(),
      token: createPlayerToken(),
      name,
      emoji: pickEmoji(emoji, others),
      colorIndex: pickColorIndex(others),
      connection,
      connectionOrder: this.nextConnectionOrder(),
      disconnectedAt: null,
      photos: [],
      photosReady: false,
      score: 0,
      streak: 0,
      maxStreak: 0,
    };
  }

  private nextConnectionOrder(): number {
    this.connectionCounter += 1;
    return this.connectionCounter;
  }

  /**
   * Hands the host role to the longest-connected player once the host has been gone for the grace
   * period, or arms a timer for that moment. If nobody is connected then, the role moves as soon as
   * somebody is. Returns whether the host changed.
   */
  private reconcileHost(room: Room): boolean {
    room.cancelHostFailover?.();
    room.cancelHostFailover = null;
    const disconnectedAt = room.players.get(room.hostId)?.disconnectedAt ?? null;
    if (this.closed || disconnectedAt === null) return false;

    const remainingMs = disconnectedAt + this.hostGraceMs - this.clock.now();
    if (remainingMs > 0) {
      room.cancelHostFailover = this.clock.schedule(() => {
        if (this.reconcileHost(room)) this.broadcastSnapshot(room);
      }, remainingMs);
      return false;
    }

    const [successor] = [...room.players.values()]
      .filter((player) => player.connection !== null)
      .sort((a, b) => a.connectionOrder - b.connectionOrder);
    if (!successor) return false;
    room.hostId = successor.id;
    return true;
  }

  private sendJoined(room: Room, player: RoomPlayer): void {
    player.connection?.send({
      type: 'room_joined',
      role: 'player',
      playerId: player.id,
      playerToken: player.token,
      snapshot: buildSnapshot(room, player.id, this.clock.now()),
    });
  }

  private broadcastSnapshot(room: Room, exceptId?: PlayerId): void {
    const serverTs = this.clock.now();
    for (const player of room.players.values()) {
      if (player.id === exceptId) continue;
      player.connection?.send({
        type: 'room_snapshot',
        snapshot: buildSnapshot(room, player.id, serverTs),
      });
    }
  }

  private notify<T>(listeners: ReadonlySet<T>, call: (listener: T) => void): void {
    for (const listener of listeners) {
      try {
        call(listener);
      } catch (error) {
        this.onListenerError(error);
      }
    }
  }
}

function requireLobby(room: Room): void {
  if (room.phase !== 'LOBBY') {
    throw new RoomError('wrong_phase', 'Only possible while the room is in the lobby');
  }
}

function requireHost(room: Room, playerId: PlayerId): void {
  if (room.hostId !== playerId) throw new RoomError('not_host', 'Only the host can do that');
}

function requirePlayer(room: Room, playerId: PlayerId): RoomPlayer {
  const player = room.players.get(playerId);
  if (!player) throw new RoomError('player_not_found', 'No such player in the room');
  return player;
}

function applySettings(current: RoomSettings, patch: RoomSettingsPatch): RoomSettings {
  return {
    roundCount: patch.roundCount ?? current.roundCount,
    answerSeconds: patch.answerSeconds ?? current.answerSeconds,
    plantMode: patch.plantMode ?? current.plantMode,
  };
}

function foldName(name: PlayerName): string {
  return name.normalize('NFC').toLocaleLowerCase('da');
}

function pickEmoji(preferred: AvatarEmoji, others: readonly RoomPlayer[]): AvatarEmoji {
  const taken = new Set(others.map((player) => player.emoji));
  if (!taken.has(preferred)) return preferred;
  const free = AVATAR_EMOJIS.find((emoji) => !taken.has(emoji));
  if (!free) throw new RoomError('internal_error', 'No free avatar');
  return free;
}

function pickColorIndex(others: readonly RoomPlayer[]): ColorIndex {
  const taken = new Set(others.map((player) => player.colorIndex));
  for (let index = 0; index < PLAYER_COLOR_COUNT; index += 1) {
    if (!taken.has(index)) return index;
  }
  throw new RoomError('internal_error', 'No free player colour');
}

/** Constant-time comparison, so response timing says nothing about a token. */
function isSameSecret(expected: string, actual: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

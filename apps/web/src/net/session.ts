// Room membership on top of the socket: what to (re)send whenever a connection opens, when to
// persist or forget the player token, and the store that screens read.
import type {
  AvatarEmoji,
  ClientEvent,
  CreateRoomEvent,
  JoinRoomEvent,
  PlayerToken,
  ReconnectEvent,
  RoomCode,
  RoomSettingsPatch,
  ServerEvent,
} from '@foto-roulette/shared';
import { createRoomStore, type RoomStore } from '../store';
import { createRoomClient } from './client';
import type { CredentialStore, Credentials } from './credentials';
import type { TransportFactory } from './transport';

/** Hidden this long, an apparently open socket is replaced: phones kill sockets silently. */
export const STALE_AFTER_HIDDEN_MS = 10_000;

/** Events a screen sends once it is in a room. */
export type RoomCommand = Exclude<ClientEvent, CreateRoomEvent | JoinRoomEvent | ReconnectEvent>;

type Target =
  /** A create or join by a new player, sent once and never repeated. */
  | { kind: 'entry'; event: CreateRoomEvent | JoinRoomEvent; sent: boolean }
  | { kind: 'player'; credentials: Credentials }
  | { kind: 'tv'; event: Extract<JoinRoomEvent, { role: 'tv' }> };

export interface RoomSession {
  store: RoomStore;
  createRoom(player: { name: string; emoji: AvatarEmoji; settings?: RoomSettingsPatch }): void;
  joinRoom(player: { roomCode: RoomCode; name: string; emoji: AvatarEmoji }): void;
  /** Joins as the big screen. Pass the host's token to get host controls. */
  joinTv(roomCode: RoomCode, playerToken?: PlayerToken): void;
  /** Rejoins with the stored token. Returns false when there is none for `roomCode`. */
  resume(roomCode: RoomCode): boolean;
  /**
   * The secret player token, for photo upload and delete and for opening a TV with host controls.
   * Never put it in the room state or a log. Without `roomCode` it is the current player's token;
   * with it, the one held or stored for that room, which is how a TV tab finds the host's token.
   */
  getPlayerToken(roomCode?: RoomCode): PlayerToken | null;
  /** Returns false, and drops the command, while offline. */
  send(command: RoomCommand): boolean;
  /** Call when the page becomes visible again or the network returns. */
  wake(awayMs: number): void;
  /** Disconnects and forgets the room, including the stored token. */
  leave(): void;
  clearError(): void;
  dispose(): void;
}

export interface RoomSessionOptions {
  transport: TransportFactory;
  credentials: CredentialStore;
}

export function createRoomSession({ transport, credentials }: RoomSessionOptions): RoomSession {
  const store = createRoomStore();
  let target: Target | null = null;
  /** True from sending a join or reconnect until the server answers it. */
  let awaitingJoin = false;

  const client = createRoomClient(transport, {
    onOpen() {
      if (!target) return;
      awaitingJoin = true;
      if (target.kind === 'player') {
        client.send({ type: 'reconnect', ...target.credentials });
      } else {
        if (target.kind === 'entry') target.sent = true;
        client.send(target.event);
      }
    },
    onEvent: handleEvent,
    onDisconnect() {
      awaitingJoin = false;
      if (target?.kind === 'entry' && target.sent) {
        // Repeating it could create a second room or collide with our own name.
        stop();
        store.dispatch({ type: 'error', code: 'connection_lost' });
      } else if (!target) {
        stop();
      } else {
        setConnection(target.kind === 'entry' ? 'connecting' : 'reconnecting');
      }
    },
  });

  function setConnection(status: 'idle' | 'connecting' | 'reconnecting' | 'online'): void {
    store.dispatch({ type: 'connection', status });
  }

  function stop(): void {
    target = null;
    awaitingJoin = false;
    client.close();
    setConnection('idle');
  }

  function start(next: Target): void {
    target = next;
    awaitingJoin = false;
    store.dispatch({ type: 'reset' });
    store.dispatch({ type: 'clear_error' });
    setConnection(next.kind === 'player' ? 'reconnecting' : 'connecting');
    // The server binds a socket to one room, so a new membership gets a new socket.
    client.restart();
  }

  function currentRoomCode(): RoomCode | undefined {
    return store.getState().snapshot?.roomCode;
  }

  function handleEvent(event: ServerEvent): void {
    if (!target) return;
    store.dispatch({ type: 'server', event, receivedAt: Date.now() });

    if (event.type === 'room_joined') {
      awaitingJoin = false;
      client.resetBackoff();
      if (event.role === 'player') {
        const membership = { roomCode: event.snapshot.roomCode, playerToken: event.playerToken };
        credentials.save(membership);
        target = { kind: 'player', credentials: membership };
      }
      setConnection('online');
    } else if (event.type === 'room_deleted') {
      // As in `forget`, a TV never owns the stored token.
      const roomCode = target.kind === 'player' ? target.credentials.roomCode : undefined;
      if (roomCode) credentials.clear(roomCode);
      stop();
    } else if (event.type === 'error') {
      handleError(event.code);
    }
  }

  // CONTRACT-GAP: `error` does not say which message it answers, so while a join is unanswered any
  // error is taken to be its answer.
  function handleError(code: Extract<ServerEvent, { type: 'error' }>['code']): void {
    if (!target) return;
    if (code === 'kicked') {
      forget();
    } else if (!awaitingJoin) {
      return;
    } else if (target.kind === 'entry') {
      stop();
    } else if (
      // `wrong_phase` answers a join only when the room is deleted.
      ['invalid_token', 'room_not_found', 'player_not_found', 'wrong_phase'].includes(code)
    ) {
      forget();
    } else {
      // Possibly temporary: keep the membership and try again later.
      client.drop();
    }
  }

  /** The membership is gone for good. */
  function forget(): void {
    const { identity } = store.getState();
    const roomCode =
      target?.kind === 'player'
        ? target.credentials.roomCode
        : identity?.role === 'player'
          ? currentRoomCode()
          : undefined;
    // A TV never owns the stored token.
    if (roomCode) credentials.clear(roomCode);
    stop();
    store.dispatch({ type: 'reset' });
  }

  return {
    store,
    createRoom({ name, emoji, settings }) {
      const event: CreateRoomEvent = { type: 'create_room', name, emoji };
      if (settings) event.settings = settings;
      start({ kind: 'entry', event, sent: false });
    },
    joinRoom(player) {
      start({
        kind: 'entry',
        event: { type: 'join_room', role: 'player', ...player },
        sent: false,
      });
    },
    joinTv(roomCode, playerToken) {
      const event: Extract<JoinRoomEvent, { role: 'tv' }> = {
        type: 'join_room',
        role: 'tv',
        roomCode,
      };
      if (playerToken) event.playerToken = playerToken;
      start({ kind: 'tv', event });
    },
    resume(roomCode) {
      if (target?.kind === 'player' && target.credentials.roomCode === roomCode) return true;
      const stored = credentials.load();
      if (stored?.roomCode !== roomCode) return false;
      start({ kind: 'player', credentials: stored });
      return true;
    },
    getPlayerToken(roomCode) {
      // A membership's own token wins: another tab may have overwritten the stored one.
      if (target?.kind === 'player') {
        const own = target.credentials;
        if (roomCode === undefined || roomCode === own.roomCode) return own.playerToken;
      }
      if (roomCode === undefined) return null;
      const stored = credentials.load();
      return stored?.roomCode === roomCode ? stored.playerToken : null;
    },
    send(command) {
      return store.getState().connection === 'online' && client.send(command);
    },
    wake(awayMs) {
      if (!target) return;
      if (client.isOpen()) {
        // Replacing the socket under an unanswered create or join would lose it.
        if (target.kind === 'entry' || awayMs < STALE_AFTER_HIDDEN_MS) return;
      }
      setConnection(target.kind === 'entry' ? 'connecting' : 'reconnecting');
      awaitingJoin = false;
      client.restart();
    },
    leave() {
      // CONTRACT-GAP: there is no `leave_room` event; the server only sees the socket close.
      forget();
      store.dispatch({ type: 'clear_error' });
    },
    clearError() {
      store.dispatch({ type: 'clear_error' });
    },
    dispose: stop,
  };
}

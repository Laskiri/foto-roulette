// Turns the messages of one socket into room operations.
import {
  parseClientEvent,
  RoomCodeSchema,
  type ClientEvent,
  type ErrorCode,
} from '@foto-roulette/shared';
import { RoomError } from './errors.js';
import type { AttemptLimits } from './rate-limit.js';
import type { Connection } from './room.js';
import type { RoomManager, Seat } from './roomManager.js';

export interface ClientSession {
  /** Handles one text frame. Never throws. */
  receive(text: string): void;
  /** Answers a frame that cannot be a client event. */
  reject(message: string): void;
  disconnect(): void;
}

export function createClientSession(
  rooms: RoomManager,
  connection: Connection,
  onInternalError: (error: unknown) => void,
  limits: AttemptLimits,
): ClientSession {
  /** Set once the socket has created or joined a room. */
  let seat: Seat | null = null;

  const sendError = (code: ErrorCode, message: string) =>
    connection.send({ type: 'error', code, message });

  const currentSeat = (): Seat | null => (seat && rooms.isSeated(seat, connection) ? seat : null);

  function requireSeat(): Seat {
    const current = currentSeat();
    // CONTRACT-GAP: `ErrorCodeSchema` has no code for "this socket has not joined a room".
    if (!current) throw new RoomError('room_not_found', 'Create or join a room first');
    return current;
  }

  function requireNoSeat(): void {
    // CONTRACT-GAP: `ErrorCodeSchema` has no code for "this socket is already in a room".
    if (currentSeat()) throw new RoomError('invalid_message', 'Already in a room');
  }

  function handle(event: ClientEvent): void {
    switch (event.type) {
      case 'create_room':
        requireNoSeat();
        seat = limits.create(() => rooms.createRoom(event, connection, event.settings));
        return;
      case 'join_room':
        if (event.role === 'tv') return limits.join(() => unsupported('join_room as tv'));
        requireNoSeat();
        seat = limits.join(() => rooms.joinRoom(event.roomCode, event, connection));
        return;
      case 'update_settings': {
        const { code, playerId } = requireSeat();
        rooms.updateSettings(code, playerId, event.settings);
        return;
      }
      case 'host_kick_player': {
        const { code, playerId } = requireSeat();
        rooms.kickPlayer(code, playerId, event.playerId);
        return;
      }
      default:
        return unsupported(event.type);
    }
  }

  /** For events of the contract that later tasks implement (#14, #18, #20, #21). */
  function unsupported(what: string): void {
    sendError('invalid_message', `Not supported yet: ${what}`);
  }

  return {
    receive(text) {
      try {
        const input = decodeJson(text);
        const parsed = parseClientEvent(input);
        if (!parsed.success) {
          if (hasInvalidRoomCode(input)) limits.invalidCode();
          // The message is fixed on purpose: input may hold a player token and is never echoed.
          return sendError('invalid_message', 'Not a valid client event');
        }
        handle(parsed.data);
      } catch (error) {
        if (error instanceof RoomError) return sendError(error.code, error.message);
        onInternalError(error);
        sendError('internal_error', 'Something went wrong');
      }
    },
    reject(message) {
      sendError('invalid_message', message);
    },
    disconnect() {
      if (seat) rooms.disconnectPlayer(seat.code, seat.playerId, connection);
      seat = null;
    },
  };
}

/** Whether `input` is a `join_room` whose room code could not name any room. */
function hasInvalidRoomCode(input: unknown): boolean {
  if (typeof input !== 'object' || input === null) return false;
  const { type, roomCode } = input as Record<string, unknown>;
  return type === 'join_room' && !RoomCodeSchema.safeParse(roomCode).success;
}

/** `undefined`, which no schema accepts, for text that is not JSON. */
function decodeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// What the photo API needs to know about rooms. Implemented by the room manager (#13).
import type { PlayerId, PlayerToken, RoomCode, RoomPhase } from '@foto-roulette/shared';

export interface RoomAccess {
  /** The player in room `code` that owns `token`, or `null`. */
  authenticatePlayer(code: RoomCode, token: PlayerToken): { playerId: PlayerId } | null;
  /** The room's phase, or `null` if there is no such room. */
  getRoomPhase(code: RoomCode): RoomPhase | null;
  /** Calls `listener` whenever a room is deleted. Returns a function that unsubscribes. */
  onRoomDeleted(listener: (code: RoomCode) => void): () => void;
}

/** Stand-in without any rooms, used until the room manager is wired in. */
export const noRoomAccess: RoomAccess = {
  authenticatePlayer: () => null,
  getRoomPhase: () => null,
  onRoomDeleted: () => () => {},
};

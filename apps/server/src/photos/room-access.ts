// What the photo API needs from the rooms. Implemented by `RoomManager`.
import type { OwnPhoto, PlayerId, PlayerToken, RoomCode, RoomPhase } from '@foto-roulette/shared';

export interface RoomAccess {
  /** The player in room `code` that owns `token`, or `null`. */
  authenticatePlayer(code: RoomCode, token: PlayerToken): { playerId: PlayerId } | null;
  /** The room's phase, or `null` if there is no such room. */
  getRoomPhase(code: RoomCode): RoomPhase | null;
  /** Replaces the player's photo list after an upload or delete, which also un-readies them. */
  setPlayerPhotos(code: RoomCode, playerId: PlayerId, photos: readonly OwnPhoto[]): void;
  /** Calls `listener` whenever a room is deleted. Returns a function that unsubscribes. */
  onRoomDeleted(listener: (code: RoomCode) => void): () => void;
  /** Calls `listener` whenever a player is removed from a room. Returns an unsubscribe. */
  onPlayerRemoved(listener: (code: RoomCode, playerId: PlayerId) => void): () => void;
}

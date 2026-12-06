// Server-side room state. Everything here lives in memory only.
import type {
  AvatarEmoji,
  ColorIndex,
  OwnPhoto,
  PlayerId,
  PlayerName,
  PlayerToken,
  RoomCode,
  RoomPhase,
  RoomSettings,
  ServerEvent,
} from '@foto-roulette/shared';

/** The outbound side of one client socket. */
export interface Connection {
  send(event: ServerEvent): void;
  close(): void;
}

export interface RoomPlayer {
  readonly id: PlayerId;
  /** Secret: only ever sent to its own player, in `room_joined`. */
  readonly token: PlayerToken;
  readonly name: PlayerName;
  readonly emoji: AvatarEmoji;
  readonly colorIndex: ColorIndex;
  /** `null` while disconnected. */
  connection: Connection | null;
  /** Orders the connected players: the lowest value has been connected the longest. */
  connectionOrder: number;
  /** When the connection was lost; `null` while connected. */
  disconnectedAt: number | null;
  photos: OwnPhoto[];
  photosReady: boolean;
  score: number;
  streak: number;
  maxStreak: number;
}

export interface Room {
  readonly code: RoomCode;
  phase: RoomPhase;
  settings: RoomSettings;
  hostId: PlayerId;
  /** In join order. */
  readonly players: Map<PlayerId, RoomPlayer>;
  cancelHostFailover: (() => void) | null;
}

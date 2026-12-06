// WebSocket client/server event schemas.
//
// All timestamps are server time in milliseconds since the Unix epoch. Client events reject
// unknown keys; server events strip them.
import { z } from 'zod';

/**
 * URL path of the WebSocket endpoint. The server must mount the upgrade handler here, and the client
 * must connect to this path. Both sides import this constant so they cannot drift apart.
 */
export const WS_PATH = '/ws';

import { OwnPhotoSchema } from './http.js';
import { AvatarEmojiSchema } from './identity.js';
import {
  MAX_PLAYERS,
  MAX_ROUND_COUNT,
  MAX_UPLOAD_PHOTOS,
  PlayerIdSchema,
  PlayerNameSchema,
  PlayerSchema,
  PlayerTokenSchema,
  RoomCodeSchema,
  RoomPhaseSchema,
  RoomSettingsPatchSchema,
  RoomSettingsSchema,
  RoundTokenSchema,
} from './room.js';

const count = z.int().nonnegative();
const positive = z.int().positive();
const timestamp = z.int().nonnegative();
const percent = z.number().min(0).max(100);
/** Number of connected players who can guess in the running round. */
const eligibleCount = count;

// ---------------------------------------------------------------------------
// Client -> server
// ---------------------------------------------------------------------------

export const CreateRoomEventSchema = z.strictObject({
  type: z.literal('create_room'),
  name: PlayerNameSchema,
  emoji: AvatarEmojiSchema,
  settings: RoomSettingsPatchSchema.optional(),
});
export type CreateRoomEvent = z.infer<typeof CreateRoomEventSchema>;

/**
 * Players may only join in `LOBBY`.
 *
 * `role: 'tv'` is a spectator without name or avatar, and may join in any phase except
 * `ROOM_DELETED`. If it sends the current host's `playerToken`, the server grants host controls on
 * that socket: `room_joined` and the TV's snapshots carry `hostControls: true`, and the socket may
 * send `host_pause`, `host_resume` and `host_next`. Without a valid host token the TV is a plain
 * spectator. If the host role moves to another player, `hostControls` becomes false in the next
 * snapshot.
 */
export const JoinRoomEventSchema = z.discriminatedUnion('role', [
  z.strictObject({
    type: z.literal('join_room'),
    role: z.literal('player'),
    roomCode: RoomCodeSchema,
    name: PlayerNameSchema,
    emoji: AvatarEmojiSchema,
  }),
  z.strictObject({
    type: z.literal('join_room'),
    role: z.literal('tv'),
    roomCode: RoomCodeSchema,
    playerToken: PlayerTokenSchema.optional(),
  }),
]);
export type JoinRoomEvent = z.infer<typeof JoinRoomEventSchema>;

/** Answered with `room_joined`, which carries the full snapshot. */
export const ReconnectEventSchema = z.strictObject({
  type: z.literal('reconnect'),
  roomCode: RoomCodeSchema,
  playerToken: PlayerTokenSchema,
});
export type ReconnectEvent = z.infer<typeof ReconnectEventSchema>;

/** Host only, in `LOBBY`. */
export const UpdateSettingsEventSchema = z.strictObject({
  type: z.literal('update_settings'),
  settings: RoomSettingsPatchSchema,
});
export type UpdateSettingsEvent = z.infer<typeof UpdateSettingsEventSchema>;

/** The player marks their uploaded photo pool as ready, or reopens it. Only in `LOBBY`. */
export const ReadyEventSchema = z.strictObject({
  type: z.literal('ready'),
  ready: z.boolean(),
});
export type ReadyEvent = z.infer<typeof ReadyEventSchema>;

/** Sent by players and TVs once the round's photo is decoded. */
export const PhotoReadyEventSchema = z.strictObject({
  type: z.literal('photo_ready'),
  roundToken: RoundTokenSchema,
});
export type PhotoReadyEvent = z.infer<typeof PhotoReadyEventSchema>;

export const GuessEventSchema = z.strictObject({
  type: z.literal('guess'),
  roundToken: RoundTokenSchema,
  guessedPlayerId: PlayerIdSchema,
});
export type GuessEvent = z.infer<typeof GuessEventSchema>;

/** Host only, in `LOBBY`. See `RoomPhaseSchema` for when it is valid. */
export const HostStartGameEventSchema = z.strictObject({ type: z.literal('host_start_game') });
export type HostStartGameEvent = z.infer<typeof HostStartGameEventSchema>;

/** Host only, in `LOBBY`. */
export const HostKickPlayerEventSchema = z.strictObject({
  type: z.literal('host_kick_player'),
  playerId: PlayerIdSchema,
});
export type HostKickPlayerEvent = z.infer<typeof HostKickPlayerEventSchema>;

/** `host_pause`, `host_resume` and `host_next` come from the host or a TV with `hostControls`. */
export const HostPauseEventSchema = z.strictObject({ type: z.literal('host_pause') });
export type HostPauseEvent = z.infer<typeof HostPauseEventSchema>;

export const HostResumeEventSchema = z.strictObject({ type: z.literal('host_resume') });
export type HostResumeEvent = z.infer<typeof HostResumeEventSchema>;

export const HostNextEventSchema = z.strictObject({ type: z.literal('host_next') });
export type HostNextEvent = z.infer<typeof HostNextEventSchema>;

/** Host only, from `FINAL_RESULTS`. Returns the room to `LOBBY`; see `RoomPhaseSchema`. */
export const HostPlayAgainEventSchema = z.strictObject({ type: z.literal('host_play_again') });
export type HostPlayAgainEvent = z.infer<typeof HostPlayAgainEventSchema>;

export const HostDeleteRoomEventSchema = z.strictObject({ type: z.literal('host_delete_room') });
export type HostDeleteRoomEvent = z.infer<typeof HostDeleteRoomEventSchema>;

/**
 * A player leaves the room on purpose. The server implements the effect later.
 *
 * - In `LOBBY` the player is removed from the room, and their uploaded photos are deleted.
 * - Outside `LOBBY` the player is marked disconnected instead, and their player token is
 *   invalidated, so they cannot `reconnect` with it.
 *
 * Only players send this. A TV has no player to leave and closes its socket instead.
 */
export const LeaveRoomEventSchema = z.strictObject({ type: z.literal('leave_room') });
export type LeaveRoomEvent = z.infer<typeof LeaveRoomEventSchema>;

/**
 * Heartbeat, sent by every client. The client pings every 15 s and treats 2 missed pongs as a dead
 * connection, so it reconnects. `nonce` is a short string the client chooses; the server echoes it
 * back unchanged in `pong`.
 */
export const PingEventSchema = z.strictObject({
  type: z.literal('ping'),
  nonce: z.string().min(1).max(32),
});
export type PingEvent = z.infer<typeof PingEventSchema>;

export const ClientEventSchema = z.discriminatedUnion('type', [
  CreateRoomEventSchema,
  JoinRoomEventSchema,
  ReconnectEventSchema,
  UpdateSettingsEventSchema,
  ReadyEventSchema,
  PhotoReadyEventSchema,
  GuessEventSchema,
  HostStartGameEventSchema,
  HostKickPlayerEventSchema,
  HostPauseEventSchema,
  HostResumeEventSchema,
  HostNextEventSchema,
  HostPlayAgainEventSchema,
  HostDeleteRoomEventSchema,
  LeaveRoomEventSchema,
  PingEventSchema,
]);
export type ClientEvent = z.infer<typeof ClientEventSchema>;
export type ClientEventType = ClientEvent['type'];

// ---------------------------------------------------------------------------
// Shared payloads
// ---------------------------------------------------------------------------

/**
 * Auto-advance state of the reveal and scoreboard phases. `autoAdvanceAt` is `null` exactly when
 * paused.
 */
export const AutoAdvanceSchema = z
  .object({
    paused: z.boolean(),
    autoAdvanceAt: timestamp.nullable(),
  })
  .refine((value) => value.paused === (value.autoAdvanceAt === null), {
    path: ['autoAdvanceAt'],
    message: 'autoAdvanceAt must be null exactly when paused',
  });
export type AutoAdvance = z.infer<typeof AutoAdvanceSchema>;

export const PointsBreakdownSchema = z.object({
  base: count,
  speed: count,
  streak: count,
  /** Plant-mode bonus for the owner of a planted photo. */
  bluff: count,
  total: count,
});
export type PointsBreakdown = z.infer<typeof PointsBreakdownSchema>;

export const GuessOutcomeSchema = z.enum(['correct', 'wrong', 'timeout']);
export type GuessOutcome = z.infer<typeof GuessOutcomeSchema>;

export const PlayerRoundResultSchema = z.object({
  playerId: PlayerIdSchema,
  outcome: GuessOutcomeSchema,
  /** `null` on timeout. The vote distribution is derived from these. */
  guessedPlayerId: PlayerIdSchema.nullable(),
  reactionMs: count.nullable(),
  points: PointsBreakdownSchema,
});
export type PlayerRoundResult = z.infer<typeof PlayerRoundResultSchema>;

export const RevealSchema = z.object({
  roundNumber: positive,
  roundCount: positive,
  roundToken: RoundTokenSchema,
  ownerPlayerId: PlayerIdSchema,
  isPlanted: z.boolean(),
  results: z.array(PlayerRoundResultSchema).max(MAX_PLAYERS),
  autoAdvance: AutoAdvanceSchema,
});
export type Reveal = z.infer<typeof RevealSchema>;

export const ScoreboardEntrySchema = z.object({
  playerId: PlayerIdSchema,
  rank: positive,
  /** `null` after the first round. */
  previousRank: positive.nullable(),
  score: count,
  /** Points gained in the round just played. */
  delta: count,
  streak: count,
});
export type ScoreboardEntry = z.infer<typeof ScoreboardEntrySchema>;

export const ScoreboardSchema = z.object({
  roundNumber: positive,
  roundCount: positive,
  entries: z.array(ScoreboardEntrySchema).max(MAX_PLAYERS),
  autoAdvance: AutoAdvanceSchema,
});
export type Scoreboard = z.infer<typeof ScoreboardSchema>;

export const FinalRankingSchema = z.object({
  playerId: PlayerIdSchema,
  rank: positive,
  score: count,
  maxStreak: count,
});
export type FinalRanking = z.infer<typeof FinalRankingSchema>;

export const SuperlativeIdSchema = z.enum([
  'lightning',
  'unstoppable',
  'master_detective',
  'most_mysterious',
]);
export type SuperlativeId = z.infer<typeof SuperlativeIdSchema>;

/** `playerId` and `value` are both `null` when nobody qualifies, and both set otherwise. */
export const SuperlativeSchema = z
  .object({
    id: SuperlativeIdSchema,
    playerId: PlayerIdSchema.nullable(),
    /**
     * `lightning`: average reaction in ms. `unstoppable`: streak length.
     * `master_detective` and `most_mysterious`: percentage 0-100.
     */
    value: z.number().nonnegative().nullable(),
  })
  .refine((value) => (value.playerId === null) === (value.value === null), {
    path: ['value'],
    message: 'playerId and value must be null together',
  });
export type Superlative = z.infer<typeof SuperlativeSchema>;

export const ReplayItemSchema = z.object({
  roundNumber: positive,
  roundToken: RoundTokenSchema,
  ownerPlayerId: PlayerIdSchema,
  isPlanted: z.boolean(),
  accuracyPercent: percent,
  /** `null` when nobody guessed correctly. */
  fastestGuesser: z.object({ playerId: PlayerIdSchema, reactionMs: count }).nullable(),
});
export type ReplayItem = z.infer<typeof ReplayItemSchema>;

export const FinalResultsSchema = z.object({
  /** Ordered by rank; the podium is the first three. */
  rankings: z.array(FinalRankingSchema).max(MAX_PLAYERS),
  superlatives: z.array(SuperlativeSchema).max(SuperlativeIdSchema.options.length),
  /** At most one item per round. */
  replay: z.array(ReplayItemSchema).max(MAX_ROUND_COUNT),
});
export type FinalResults = z.infer<typeof FinalResultsSchema>;

export const GameProgressSchema = z.object({
  /** 0 before the first round. */
  roundNumber: count,
  /** Rounds actually played, which can be lower than the setting. */
  roundCount: positive,
  /** True when the photo pool was too small for the configured round count. */
  roundCountAdjusted: z.boolean(),
});
export type GameProgress = z.infer<typeof GameProgressSchema>;

/** The running round. Never carries the owner, which is secret until the reveal. */
export const CurrentRoundSchema = z.object({
  roundToken: RoundTokenSchema,
  /** `null` during ROUND_PREPARE. */
  roundStartTs: timestamp.nullable(),
  roundEndTs: timestamp.nullable(),
  /** Players who have locked in a guess. */
  guessedPlayerIds: z.array(PlayerIdSchema).max(MAX_PLAYERS),
  /** Same meaning as on `guess_progress`, so a reconnect restores "X / Y har gættet". */
  eligibleCount,
  /** The recipient's own guess; `null` if none yet, and always `null` for TVs. */
  yourGuess: PlayerIdSchema.nullable(),
  /**
   * True when the round's photo belongs to the recipient. Computed per recipient: the server sends
   * each socket its own value, and TV sockets always get `false`. No owner id is sent, so this never
   * reveals the answer before the reveal.
   */
  youOwnPhoto: z.boolean(),
});
export type CurrentRound = z.infer<typeof CurrentRoundSchema>;

/** The full room state, tailored to one recipient. */
export const RoomSnapshotSchema = z.object({
  serverTs: timestamp,
  roomCode: RoomCodeSchema,
  phase: RoomPhaseSchema,
  /** Unlike client-sent settings, unknown keys are stripped, as in the rest of a server event. */
  settings: z.object(RoomSettingsSchema.shape),
  /** Includes each player's score, streaks and photo count. */
  players: z.array(PlayerSchema).max(MAX_PLAYERS),
  /** Total uploaded photos across all players. */
  photoPoolSize: count,
  /** The recipient's own player and uploads; `null` for TVs. */
  you: z
    .object({ playerId: PlayerIdSchema, photos: z.array(OwnPhotoSchema).max(MAX_UPLOAD_PHOTOS) })
    .nullable(),
  /**
   * True only for a TV socket that joined with the current host's token (see
   * `JoinRoomEventSchema`). Always false for player sockets, which use `players[].isHost`.
   */
  hostControls: z.boolean(),
  /** `null` before the game starts. */
  game: GameProgressSchema.nullable(),
  /** Set in ROUND_PREPARE and ROUND_ACTIVE. */
  round: CurrentRoundSchema.nullable(),
  /** Set in ROUND_REVEAL. */
  reveal: RevealSchema.nullable(),
  /** Set in SCOREBOARD. */
  scoreboard: ScoreboardSchema.nullable(),
  /** Set in FINAL_RESULTS. */
  finalResults: FinalResultsSchema.nullable(),
});
export type RoomSnapshot = z.infer<typeof RoomSnapshotSchema>;

// ---------------------------------------------------------------------------
// Server -> client
// ---------------------------------------------------------------------------

/**
 * Reply to `create_room`, `join_room` and `reconnect`. For TVs, `hostControls` equals
 * `snapshot.hostControls` (see `JoinRoomEventSchema`).
 */
export const RoomJoinedEventSchema = z.discriminatedUnion('role', [
  z.object({
    type: z.literal('room_joined'),
    role: z.literal('player'),
    playerId: PlayerIdSchema,
    playerToken: PlayerTokenSchema,
    snapshot: RoomSnapshotSchema,
  }),
  z.object({
    type: z.literal('room_joined'),
    role: z.literal('tv'),
    hostControls: z.boolean(),
    snapshot: RoomSnapshotSchema,
  }),
]);
export type RoomJoinedEvent = z.infer<typeof RoomJoinedEventSchema>;

/** Sent on any change without a dedicated event: roster, settings, ready state, return to `LOBBY`. */
export const RoomSnapshotEventSchema = z.object({
  type: z.literal('room_snapshot'),
  snapshot: RoomSnapshotSchema,
});
export type RoomSnapshotEvent = z.infer<typeof RoomSnapshotEventSchema>;

/** Enters ROUND_PREPARE: preload the photo for `roundToken`, then send `photo_ready`. */
export const RoundPrepareEventSchema = z.object({
  type: z.literal('round_prepare'),
  roundNumber: positive,
  roundCount: positive,
  roundToken: RoundTokenSchema,
  /**
   * True when the round's photo belongs to the recipient. Computed per recipient: the server sends
   * each socket its own value, and TV sockets always get `false`. No owner id is sent, so this never
   * reveals the answer before the reveal.
   */
  youOwnPhoto: z.boolean(),
});
export type RoundPrepareEvent = z.infer<typeof RoundPrepareEventSchema>;

/**
 * Enters ROUND_ACTIVE and starts the answer timer. `eligibleCount` has the same meaning as on
 * `guess_progress`: connected guessers, excluding the photo's owner. It starts at 0 guesses, so a
 * client can show "0 / N" straight away.
 */
export const RoundActiveEventSchema = z.object({
  type: z.literal('round_active'),
  roundToken: RoundTokenSchema,
  roundStartTs: timestamp,
  roundEndTs: timestamp,
  eligibleCount,
  /**
   * True when the round's photo belongs to the recipient. Computed per recipient: the server sends
   * each socket its own value, and TV sockets always get `false`. No owner id is sent, so this never
   * reveals the answer before the reveal.
   */
  youOwnPhoto: z.boolean(),
});
export type RoundActiveEvent = z.infer<typeof RoundActiveEventSchema>;

/** Confirms the recipient's guess is locked in. */
export const GuessAcceptedEventSchema = z.object({
  type: z.literal('guess_accepted'),
  roundToken: RoundTokenSchema,
  guessedPlayerId: PlayerIdSchema,
});
export type GuessAcceptedEvent = z.infer<typeof GuessAcceptedEventSchema>;

export const GuessProgressEventSchema = z.object({
  type: z.literal('guess_progress'),
  roundToken: RoundTokenSchema,
  guessedPlayerIds: z.array(PlayerIdSchema).max(MAX_PLAYERS),
  eligibleCount,
});
export type GuessProgressEvent = z.infer<typeof GuessProgressEventSchema>;

/** Enters ROUND_REVEAL. */
export const RoundRevealEventSchema = z.object({
  type: z.literal('round_reveal'),
  reveal: RevealSchema,
});
export type RoundRevealEvent = z.infer<typeof RoundRevealEventSchema>;

/** Enters SCOREBOARD. */
export const ScoreboardEventSchema = z.object({
  type: z.literal('scoreboard'),
  scoreboard: ScoreboardSchema,
});
export type ScoreboardEvent = z.infer<typeof ScoreboardEventSchema>;

/** The host paused or resumed the reveal or scoreboard. */
export const AutoAdvanceChangedEventSchema = z.object({
  type: z.literal('auto_advance_changed'),
  autoAdvance: AutoAdvanceSchema,
});
export type AutoAdvanceChangedEvent = z.infer<typeof AutoAdvanceChangedEventSchema>;

/** Enters FINAL_RESULTS. */
export const FinalResultsEventSchema = z.object({
  type: z.literal('final_results'),
  finalResults: FinalResultsSchema,
});
export type FinalResultsEvent = z.infer<typeof FinalResultsEventSchema>;

/** Enters ROOM_DELETED: all photos are gone and the connection is about to close. */
export const RoomDeletedEventSchema = z.object({
  type: z.literal('room_deleted'),
  reason: z.enum(['host', 'idle']),
});
export type RoomDeletedEvent = z.infer<typeof RoomDeletedEventSchema>;

export const ErrorCodeSchema = z.enum([
  'invalid_message',
  'room_not_found',
  'room_full',
  'name_taken',
  'invalid_token',
  'not_host',
  'wrong_phase',
  'player_not_found',
  /** The host tried to kick a player who is still connected. Only disconnected players can be kicked. */
  'player_still_connected',
  'not_enough_players',
  'not_enough_photos',
  'kicked',
  /** A socket that has not joined a room sent a room event. */
  'not_joined',
  /** A socket that already holds a seat sent `create_room` or `join_room` again. */
  'already_joined',
  'internal_error',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ServerErrorEventSchema = z.object({
  type: z.literal('error'),
  code: ErrorCodeSchema,
  /** For developers; the UI maps `code` to Danish text. */
  message: z.string(),
});
export type ServerErrorEvent = z.infer<typeof ServerErrorEventSchema>;

/** Reply to `ping`. Echoes the `nonce` unchanged. See `PingEventSchema` for the heartbeat rules. */
export const PongEventSchema = z.object({
  type: z.literal('pong'),
  nonce: z.string().min(1).max(32),
});
export type PongEvent = z.infer<typeof PongEventSchema>;

export const ServerEventSchema = z.discriminatedUnion('type', [
  RoomJoinedEventSchema,
  RoomSnapshotEventSchema,
  RoundPrepareEventSchema,
  RoundActiveEventSchema,
  GuessAcceptedEventSchema,
  GuessProgressEventSchema,
  RoundRevealEventSchema,
  ScoreboardEventSchema,
  AutoAdvanceChangedEventSchema,
  FinalResultsEventSchema,
  RoomDeletedEventSchema,
  ServerErrorEventSchema,
  PongEventSchema,
]);
export type ServerEvent = z.infer<typeof ServerEventSchema>;
export type ServerEventType = ServerEvent['type'];

/** Validates an already JSON-decoded message from a client. Never throws. */
export function parseClientEvent(input: unknown) {
  return ClientEventSchema.safeParse(input);
}

/** Validates an already JSON-decoded message from the server. Never throws. */
export function parseServerEvent(input: unknown) {
  return ServerEventSchema.safeParse(input);
}

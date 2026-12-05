// WebSocket client/server event schemas.
//
// All timestamps are server time in milliseconds since the Unix epoch. Client events reject
// unknown keys; server events strip them.
import { z } from 'zod';
import { OwnPhotoSchema } from './http.js';
import { AvatarEmojiSchema } from './identity.js';
import {
  MAX_PLAYERS,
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

/** `role: 'tv'` is a read-only spectator and therefore has no name or avatar. */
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

/** Host only, in the lobby. */
export const UpdateSettingsEventSchema = z.strictObject({
  type: z.literal('update_settings'),
  settings: RoomSettingsPatchSchema,
});
export type UpdateSettingsEvent = z.infer<typeof UpdateSettingsEventSchema>;

/** The player marks their uploaded photo pool as ready, or reopens it. */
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

export const HostStartGameEventSchema = z.strictObject({ type: z.literal('host_start_game') });
export type HostStartGameEvent = z.infer<typeof HostStartGameEventSchema>;

export const HostKickPlayerEventSchema = z.strictObject({
  type: z.literal('host_kick_player'),
  playerId: PlayerIdSchema,
});
export type HostKickPlayerEvent = z.infer<typeof HostKickPlayerEventSchema>;

export const HostPauseEventSchema = z.strictObject({ type: z.literal('host_pause') });
export type HostPauseEvent = z.infer<typeof HostPauseEventSchema>;

export const HostResumeEventSchema = z.strictObject({ type: z.literal('host_resume') });
export type HostResumeEvent = z.infer<typeof HostResumeEventSchema>;

export const HostNextEventSchema = z.strictObject({ type: z.literal('host_next') });
export type HostNextEvent = z.infer<typeof HostNextEventSchema>;

export const HostPlayAgainEventSchema = z.strictObject({ type: z.literal('host_play_again') });
export type HostPlayAgainEvent = z.infer<typeof HostPlayAgainEventSchema>;

export const HostDeleteRoomEventSchema = z.strictObject({ type: z.literal('host_delete_room') });
export type HostDeleteRoomEvent = z.infer<typeof HostDeleteRoomEventSchema>;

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
]);
export type ClientEvent = z.infer<typeof ClientEventSchema>;
export type ClientEventType = ClientEvent['type'];

// ---------------------------------------------------------------------------
// Shared payloads
// ---------------------------------------------------------------------------

/** Auto-advance state of the reveal and scoreboard phases. */
export const AutoAdvanceSchema = z.object({
  paused: z.boolean(),
  /** `null` while paused. */
  autoAdvanceAt: timestamp.nullable(),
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

export const SuperlativeSchema = z.object({
  id: SuperlativeIdSchema,
  /** `null` when nobody qualifies. */
  playerId: PlayerIdSchema.nullable(),
  /**
   * `lightning`: average reaction in ms. `unstoppable`: streak length.
   * `master_detective` and `most_mysterious`: percentage 0-100.
   */
  value: z.number().nonnegative().nullable(),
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
  replay: z.array(ReplayItemSchema),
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
  /** The recipient's own guess; `null` if none yet, and always `null` for TVs. */
  yourGuess: PlayerIdSchema.nullable(),
});
export type CurrentRound = z.infer<typeof CurrentRoundSchema>;

/** The full room state, tailored to one recipient. */
export const RoomSnapshotSchema = z.object({
  serverTs: timestamp,
  roomCode: RoomCodeSchema,
  phase: RoomPhaseSchema,
  settings: RoomSettingsSchema,
  /** Includes each player's score, streaks and photo count. */
  players: z.array(PlayerSchema).max(MAX_PLAYERS),
  /** Total uploaded photos across all players. */
  photoPoolSize: count,
  /** The recipient's own player and uploads; `null` for TVs. */
  you: z.object({ playerId: PlayerIdSchema, photos: z.array(OwnPhotoSchema) }).nullable(),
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

/** Reply to `create_room`, `join_room` and `reconnect`. */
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
    snapshot: RoomSnapshotSchema,
  }),
]);
export type RoomJoinedEvent = z.infer<typeof RoomJoinedEventSchema>;

/** Sent on any change without a dedicated event: roster, settings, ready state, lobby phases. */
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
});
export type RoundPrepareEvent = z.infer<typeof RoundPrepareEventSchema>;

/** Enters ROUND_ACTIVE and starts the answer timer. */
export const RoundActiveEventSchema = z.object({
  type: z.literal('round_active'),
  roundToken: RoundTokenSchema,
  roundStartTs: timestamp,
  roundEndTs: timestamp,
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
  /** Number of connected players who can guess. */
  eligibleCount: count,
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
  'not_enough_players',
  'not_enough_photos',
  'kicked',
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

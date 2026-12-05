// Room phases, room settings and players.
import { z } from 'zod';
import { AvatarEmojiSchema, ColorIndexSchema } from './identity.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;

/** Photos a player may select in the on-device picker. */
export const MAX_PICK_PHOTOS = 100;
/** Photos randomly drawn from the picked batch by default. */
export const DEFAULT_PLAY_SET_SIZE = 16;
export const MIN_UPLOAD_PHOTOS = 5;
export const MAX_UPLOAD_PHOTOS = 30;

export const MAX_PLAYER_NAME_LENGTH = 20;

/** Characters used in room codes. The look-alikes 0, O, 1, I and L are left out. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const RoomCodeSchema = z
  .string()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));
export type RoomCode = z.infer<typeof RoomCodeSchema>;

export const PlayerIdSchema = z.string().min(1).max(64);
export type PlayerId = z.infer<typeof PlayerIdSchema>;

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
/** Secret that lets a player reconnect and upload. Never broadcast it. */
export const PlayerTokenSchema = tokenSchema;
export type PlayerToken = z.infer<typeof PlayerTokenSchema>;
/** Unguessable per-round handle used to fetch the round's photo. */
export const RoundTokenSchema = tokenSchema;
export type RoundToken = z.infer<typeof RoundTokenSchema>;

/**
 * The phase a room is in. There is no photo selection phase: picking photos is a per-player client
 * screen while the room stays in `LOBBY`.
 *
 * - Only in `LOBBY`: `join_room` as a player, `update_settings` (host), photo upload and delete,
 *   `ready` (both ways), `host_kick_player` and `host_start_game`.
 * - `host_start_game` is valid when at least `MIN_PLAYERS` players are ready and the photo pool
 *   covers `roundCount`; otherwise the deck builder (`deck.ts`) lowers the round count and raises
 *   its warning flag.
 * - `host_play_again`, sent from `FINAL_RESULTS`, returns the room to `LOBBY`: all photos are wiped,
 *   every player's `photosReady` and `photoCount` are reset, and so are `score`, `streak` and
 *   `maxStreak`.
 * - TVs may join in any phase except `ROOM_DELETED`.
 */
export const RoomPhaseSchema = z.enum([
  'LOBBY',
  'ROUND_PREPARE',
  'ROUND_ACTIVE',
  'ROUND_REVEAL',
  'SCOREBOARD',
  'FINAL_RESULTS',
  'ROOM_DELETED',
]);
export type RoomPhase = z.infer<typeof RoomPhaseSchema>;

export const ROUND_COUNT_OPTIONS = [10, 15, 20] as const;
export const ANSWER_SECONDS_OPTIONS = [5, 7, 10] as const;
export const MAX_ROUND_COUNT = Math.max(...ROUND_COUNT_OPTIONS);
const roundCountOption = z.literal(ROUND_COUNT_OPTIONS);
const answerSecondsOption = z.literal(ANSWER_SECONDS_OPTIONS);

export const DEFAULT_ROOM_SETTINGS = {
  roundCount: 15,
  answerSeconds: 5,
  plantMode: false,
} as const;

/**
 * Complete settings; missing fields get their defaults. Rejects unknown keys. Server events embed a
 * stripping variant (see `RoomSnapshotSchema.settings`).
 */
export const RoomSettingsSchema = z.strictObject({
  roundCount: roundCountOption.default(DEFAULT_ROOM_SETTINGS.roundCount),
  answerSeconds: answerSecondsOption.default(DEFAULT_ROOM_SETTINGS.answerSeconds),
  plantMode: z.boolean().default(DEFAULT_ROOM_SETTINGS.plantMode),
});
export type RoomSettings = z.infer<typeof RoomSettingsSchema>;

/** A partial change to the settings. Applies no defaults, so omitted fields stay as they are. */
export const RoomSettingsPatchSchema = z.strictObject({
  roundCount: roundCountOption.optional(),
  answerSeconds: answerSecondsOption.optional(),
  plantMode: z.boolean().optional(),
});
export type RoomSettingsPatch = z.infer<typeof RoomSettingsPatchSchema>;

export const PlayerNameSchema = z.string().trim().min(1).max(MAX_PLAYER_NAME_LENGTH);
export type PlayerName = z.infer<typeof PlayerNameSchema>;

const count = z.int().nonnegative();

export const PlayerSchema = z.object({
  id: PlayerIdSchema,
  name: PlayerNameSchema,
  emoji: AvatarEmojiSchema,
  colorIndex: ColorIndexSchema,
  isHost: z.boolean(),
  connected: z.boolean(),
  photosReady: z.boolean(),
  photoCount: count.max(MAX_UPLOAD_PHOTOS),
  score: count,
  streak: count,
  maxStreak: count,
});
export type Player = z.infer<typeof PlayerSchema>;

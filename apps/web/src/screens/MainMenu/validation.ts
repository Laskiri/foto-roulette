// Input rules for the main menu. Limits come from the shared contract; the messages are Danish.
import {
  MAX_PLAYER_NAME_LENGTH,
  PlayerNameSchema,
  ROOM_CODE_LENGTH,
  RoomCodeSchema,
  type RoomCode,
} from '@foto-roulette/shared';

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

/** Room codes are typed in any case and stored upper-cased. */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase();
}

export function validateRoomCode(raw: string): Validated<RoomCode> {
  const code = normalizeRoomCode(raw.trim());
  if (code.length === 0) return { ok: false, error: 'Skriv rumkoden for at deltage.' };
  const parsed = RoomCodeSchema.safeParse(code);
  if (parsed.success) return { ok: true, value: parsed.data };
  if (code.length !== ROOM_CODE_LENGTH) {
    return { ok: false, error: `Rumkoden skal have ${ROOM_CODE_LENGTH} tegn.` };
  }
  return { ok: false, error: 'Rumkoden må kun bestå af bogstaver og tal, uden I, L, O, 0 og 1.' };
}

export function validateName(raw: string): Validated<string> {
  const parsed = PlayerNameSchema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  if (raw.trim().length === 0) return { ok: false, error: 'Skriv dit navn for at deltage.' };
  return {
    ok: false,
    error: `Navnet må højst være ${MAX_PLAYER_NAME_LENGTH} tegn.`,
  };
}

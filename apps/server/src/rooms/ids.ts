import { randomBytes, randomInt } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type PlayerId,
  type PlayerToken,
  type RoomCode,
} from '@foto-roulette/shared';

const PLAYER_ID_BYTES = 12;
const PLAYER_TOKEN_BYTES = 32;

export function createRoomCode(): RoomCode {
  return Array.from({ length: ROOM_CODE_LENGTH }, () =>
    ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length)),
  ).join('');
}

export function createPlayerId(): PlayerId {
  return randomBytes(PLAYER_ID_BYTES).toString('base64url');
}

/** 256 bits from the CSPRNG: the token is the player's only credential. */
export function createPlayerToken(): PlayerToken {
  return randomBytes(PLAYER_TOKEN_BYTES).toString('base64url');
}

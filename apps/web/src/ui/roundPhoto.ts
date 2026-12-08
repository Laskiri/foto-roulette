import type { RoomCode, RoundToken } from '@foto-roulette/shared';

type Resolver = (roomCode: RoomCode, roundToken: RoundToken) => string;

/** `GET /api/rooms/:code/photo/:roundToken`, see `@foto-roulette/shared` (http.ts). */
const serverPhoto: Resolver = (roomCode, roundToken) =>
  `/api/rooms/${encodeURIComponent(roomCode)}/photo/${encodeURIComponent(roundToken)}`;

let resolve = serverPhoto;

export function roundPhotoUrl(roomCode: RoomCode, roundToken: RoundToken): string {
  return resolve(roomCode, roundToken);
}

/** For the mock harness, which has no server to fetch photos from. */
export function overrideRoundPhotoUrl(resolver: Resolver = serverPhoto): void {
  resolve = resolver;
}

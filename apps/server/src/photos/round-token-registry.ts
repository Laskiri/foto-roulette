// Per-round handles for fetching photos. A round token is the only access control of the photo GET,
// so it must never be logged.
import { randomBytes } from 'node:crypto';
import type { PhotoId, RoomCode, RoundToken } from '@foto-roulette/shared';
import type { PhotoStore } from './photo-store.js';

/** 128 bits, which is 22 URL-safe characters. */
const TOKEN_BYTES = 16;

/**
 * Whether a round's photo may be fetched.
 *
 * - `hidden`: the round has not been released. Never served. Every token starts here.
 * - `active`: the round is running, from `ROUND_PREPARE` on. Served. There is deliberately no
 *   separate preparing state: clients preload during `ROUND_PREPARE`, so the round engine must set
 *   `active` *before* it sends `round_prepare`.
 * - `revealed`: `ROUND_REVEAL` and after, until the final results. Served.
 * - `replay`: shown in the replay of `FINAL_RESULTS`. Served.
 */
export type RoundTokenState = 'hidden' | 'active' | 'revealed' | 'replay';

export interface RoundTokenEntry {
  readonly code: RoomCode;
  readonly photoId: PhotoId;
  readonly roundIndex: number;
  readonly state: RoundTokenState;
}

export function isServableState(state: RoundTokenState): boolean {
  return state !== 'hidden';
}

export class RoundTokenRegistry {
  readonly #tokens = new Map<RoundToken, RoundTokenEntry>();
  readonly #rooms = new Map<RoomCode, Map<number, RoundToken>>();

  /** Tokens are revoked when `store` drops their room. */
  constructor(store: PhotoStore) {
    store.onWipe((code) => {
      if (code === null) this.#clear();
      else this.revokeRoom(code);
    });
  }

  /** A new `hidden` token for the round. Revokes the round's previous token, if it had one. */
  issue(code: RoomCode, photoId: PhotoId, roundIndex: number): RoundToken {
    let rounds = this.#rooms.get(code);
    if (!rounds) {
      rounds = new Map();
      this.#rooms.set(code, rounds);
    }
    const previous = rounds.get(roundIndex);
    if (previous !== undefined) this.#tokens.delete(previous);

    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    rounds.set(roundIndex, token);
    this.#tokens.set(token, { code, photoId, roundIndex, state: 'hidden' });
    return token;
  }

  /** `false` if no token has been issued for the round. */
  setServable(code: RoomCode, roundIndex: number, state: RoundTokenState): boolean {
    const token = this.#rooms.get(code)?.get(roundIndex);
    const entry = token === undefined ? undefined : this.#tokens.get(token);
    if (token === undefined || !entry) return false;
    this.#tokens.set(token, { ...entry, state });
    return true;
  }

  /** Forgets every token of the room. */
  revokeRoom(code: RoomCode): void {
    for (const token of this.#rooms.get(code)?.values() ?? []) this.#tokens.delete(token);
    this.#rooms.delete(code);
  }

  /** `null` for a token that was never issued or has been revoked. */
  lookup(token: RoundToken): RoundTokenEntry | null {
    return this.#tokens.get(token) ?? null;
  }

  #clear(): void {
    this.#tokens.clear();
    this.#rooms.clear();
  }
}

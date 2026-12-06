import { PlayerTokenSchema, RoomCodeSchema } from '@foto-roulette/shared';
import type { PlayerToken, RoomCode } from '@foto-roulette/shared';

export interface Credentials {
  roomCode: RoomCode;
  playerToken: PlayerToken;
}

export const CREDENTIALS_KEY = 'foto-roulette:session';

export interface CredentialStore {
  load(): Credentials | null;
  save(credentials: Credentials): void;
  /** Forgets the credentials, but only if they belong to `roomCode`. */
  clear(roomCode: RoomCode): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Persists the membership so a reload can rejoin. Storage may be missing, full or blocked (private
 * windows), so every access is guarded and the last value is also kept in memory.
 */
export function createCredentialStore(
  getStorage: () => StorageLike = () => window.localStorage,
): CredentialStore {
  let memory: Credentials | null = null;
  /** True when the last save did not reach storage, which may then hold an older room. */
  let unsaved = false;

  function readStorage(): Credentials | null {
    try {
      return parse(getStorage().getItem(CREDENTIALS_KEY));
    } catch {
      return null;
    }
  }

  return {
    load: () => (unsaved ? memory : (readStorage() ?? memory)),
    save(credentials) {
      memory = credentials;
      try {
        getStorage().setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
        unsaved = false;
      } catch {
        // The in-memory copy still covers reconnects within this page load.
        unsaved = true;
      }
    },
    clear(roomCode) {
      if (memory?.roomCode === roomCode) {
        memory = null;
        unsaved = false;
      }
      if (readStorage()?.roomCode !== roomCode) return;
      try {
        getStorage().removeItem(CREDENTIALS_KEY);
      } catch {
        // Nothing to do: a stale token is rejected by the server and cleared again.
      }
    },
  };
}

function parse(raw: string | null): Credentials | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const roomCode = RoomCodeSchema.safeParse(record['roomCode']);
  const playerToken = PlayerTokenSchema.safeParse(record['playerToken']);
  return roomCode.success && playerToken.success
    ? { roomCode: roomCode.data, playerToken: playerToken.data }
    : null;
}

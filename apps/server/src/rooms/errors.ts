import type { ErrorCode } from '@foto-roulette/shared';

/** A rejected room operation. `code` goes to the client in the shared `error` event. */
export class RoomError extends Error {
  override readonly name = 'RoomError';

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

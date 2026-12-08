// The photo endpoints as the picker sees them, and their `fetch` implementation.
import {
  HttpErrorResponseSchema,
  PhotoDeleteResponseSchema,
  PhotoUploadResponseSchema,
  PLAYER_TOKEN_HEADER,
  type HttpErrorCode,
  type PhotoDeleteResponse,
  type PhotoId,
  type PhotoUploadQuery,
  type PhotoUploadResponse,
  type PlayerToken,
  type RoomCode,
} from '@foto-roulette/shared';

/** Longer than the server waits for a body, so the server normally gets to answer first. */
export const REQUEST_TIMEOUT_MS = 45_000;

/** A server error code, or a failure that never produced a readable server answer. */
export type UploadErrorCode = HttpErrorCode | 'network' | 'invalid_response';

/** What every {@link UploadTransport} rejects with. */
export class UploadError extends Error {
  override readonly name = 'UploadError';

  constructor(
    readonly code: UploadErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}

export interface UploadTransport {
  upload(blob: Blob, options: PhotoUploadQuery): Promise<PhotoUploadResponse>;
  delete(photoId: PhotoId): Promise<PhotoDeleteResponse>;
}

export interface FetchTransportOptions {
  roomCode: RoomCode;
  /** Sent in the player-token header only, never in a URL. */
  playerToken: PlayerToken;
  /** Origin of the server. Empty for the origin that served the app. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

interface ResponseSchema<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
}

export function createFetchTransport({
  roomCode,
  playerToken,
  baseUrl = '',
  fetch: send = (input, init) => globalThis.fetch(input, init),
}: FetchTransportOptions): UploadTransport {
  const photos = `${baseUrl.replace(/\/+$/, '')}/api/rooms/${encodeURIComponent(roomCode)}/photos`;

  async function request<T>(url: string, init: RequestInit, schema: ResponseSchema<T>) {
    let response: Response;
    let body: unknown;
    try {
      response = await send(url, {
        ...init,
        headers: { [PLAYER_TOKEN_HEADER]: playerToken },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      body = await response.json().catch(() => undefined);
    } catch (error) {
      throw new UploadError('network', error instanceof Error ? error.message : undefined);
    }
    if (!response.ok) {
      const failure = HttpErrorResponseSchema.safeParse(body);
      if (failure.success) {
        throw new UploadError(failure.data.error.code, failure.data.error.message);
      }
      throw new UploadError('invalid_response', `HTTP ${response.status}`);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new UploadError('invalid_response', 'Unexpected response body');
    return parsed.data;
  }

  return {
    upload: (blob, { planted }) =>
      request(
        `${photos}?${new URLSearchParams({ planted: String(planted) }).toString()}`,
        { method: 'POST', body: blob },
        PhotoUploadResponseSchema,
      ),
    delete: (photoId) =>
      request(
        `${photos}/${encodeURIComponent(photoId)}`,
        { method: 'DELETE' },
        PhotoDeleteResponseSchema,
      ),
  };
}

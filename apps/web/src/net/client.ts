// The socket owner: at most one connection per client, retried with exponential backoff until
// `close` is called. It knows the wire format and nothing about rooms; see `session.ts`.
import { parseServerEvent, type ClientEvent, type ServerEvent } from '@foto-roulette/shared';
import type { Transport, TransportFactory } from './transport';

export const BACKOFF_BASE_MS = 500;
export const BACKOFF_MAX_MS = 10_000;
export const CONNECT_TIMEOUT_MS = 10_000;
/** A connection that lasted this long starts the backoff over when it drops. */
export const STABLE_CONNECTION_MS = 10_000;

export function backoffDelay(attempt: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_MAX_MS);
}

export interface RoomClientHandlers {
  onOpen(): void;
  onEvent(event: ServerEvent): void;
  /** The connection was lost; a retry is scheduled unless the handler calls `close`. */
  onDisconnect(): void;
}

export interface RoomClient {
  /** Drops any current connection or pending retry and connects now. */
  restart(): void;
  /** Returns false, and sends nothing, when the socket is not open. */
  send(event: ClientEvent): boolean;
  /** Drops the connection and stops retrying. */
  close(): void;
  /** Drops a connection that has become useless; it is retried like a lost one. */
  drop(): void;
  isOpen(): boolean;
  resetBackoff(): void;
}

export function createRoomClient(
  createTransport: TransportFactory,
  handlers: RoomClientHandlers,
): RoomClient {
  let transport: Transport | null = null;
  /** Identifies the current attempt, so that callbacks of abandoned ones are ignored. */
  let generation = 0;
  let openedAt: number | null = null;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;

  function teardown(): void {
    generation += 1;
    clearTimeout(retryTimer);
    clearTimeout(connectTimer);
    openedAt = null;
    const current = transport;
    transport = null;
    current?.close();
  }

  function lost(): void {
    if (openedAt !== null && Date.now() - openedAt >= STABLE_CONNECTION_MS) attempt = 0;
    teardown();
    retryTimer = setTimeout(connect, backoffDelay(attempt));
    attempt += 1;
    handlers.onDisconnect();
  }

  function connect(): void {
    teardown();
    const own = generation;
    const isCurrent = () => own === generation;
    connectTimer = setTimeout(lost, CONNECT_TIMEOUT_MS);
    try {
      transport = createTransport({
        open() {
          if (!isCurrent()) return;
          clearTimeout(connectTimer);
          openedAt = Date.now();
          handlers.onOpen();
        },
        message(data) {
          if (!isCurrent()) return;
          const event = decode(data);
          if (event) handlers.onEvent(event);
        },
        close() {
          if (isCurrent()) lost();
        },
      });
    } catch (error) {
      console.error('Could not create the socket', error);
      lost();
    }
  }

  return {
    restart() {
      attempt = 0;
      connect();
    },
    send(event) {
      if (!transport || openedAt === null) return false;
      transport.send(JSON.stringify(event));
      return true;
    },
    close() {
      attempt = 0;
      teardown();
    },
    drop() {
      if (transport) lost();
    },
    isOpen: () => openedAt !== null,
    resetBackoff() {
      attempt = 0;
    },
  };
}

function decode(data: unknown): ServerEvent | null {
  let json: unknown;
  try {
    json = typeof data === 'string' ? JSON.parse(data) : undefined;
  } catch {
    json = undefined;
  }
  const result = parseServerEvent(json);
  if (result.success) return result.data;
  // The payload is not logged: it can hold a player token.
  console.warn('Ignored an invalid server message', result.error.issues);
  return null;
}

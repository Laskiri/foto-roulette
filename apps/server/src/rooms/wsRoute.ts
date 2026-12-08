import type { FastifyPluginCallback } from 'fastify';
import type { RawData, WebSocket } from 'ws';
import { clientIp } from './client-ip.js';
import { startHeartbeat } from './heartbeat.js';
import { RateLimiter, type RateLimiterOptions } from './rate-limit.js';
import type { Connection } from './room.js';
import type { RoomManager } from './roomManager.js';
import { createClientSession } from './session.js';

export const WS_PATH = '/ws';
/** Client events are tiny; photos go over HTTP. */
export const WS_MAX_MESSAGE_BYTES = 16 * 1024;
const DEFAULT_HEARTBEAT_MS = 10_000;

export interface RoomRoutesOptions {
  rooms: RoomManager;
  heartbeatMs?: number;
  rateLimit?: RateLimiterOptions | undefined;
}

/** Registers the game socket. Requires `@fastify/websocket` to be registered first. */
export const roomRoutes: FastifyPluginCallback<RoomRoutesOptions> = (
  app,
  { rooms, heartbeatMs = DEFAULT_HEARTBEAT_MS, rateLimit },
  done,
) => {
  const limiter = new RateLimiter(rateLimit);

  // Runs before the sockets are closed, so shutting down starts no host failover timers.
  app.addHook('preClose', (hookDone) => {
    rooms.close();
    limiter.close();
    hookDone();
  });

  app.get(WS_PATH, { websocket: true }, (socket, request) => {
    const session = createClientSession(
      rooms,
      toConnection(socket),
      (error) => request.log.error(error),
      limiter.forConnection(clientIp(request.socket.remoteAddress, request.headers)),
    );
    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) session.reject('Binary messages are not supported');
      else session.receive(toText(data));
    });
    socket.on('close', () => session.disconnect());
    startHeartbeat(socket, heartbeatMs);
  });

  done();
};

function toConnection(socket: WebSocket): Connection {
  return {
    send(event) {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event));
    },
    close() {
      socket.close(1000);
    },
  };
}

function toText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}

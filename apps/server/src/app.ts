import websocket from '@fastify/websocket';
import { APP_NAME } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { guardPhotoPaths, handleFrameworkError, redactPhotoPaths } from './photos/photo-privacy.js';
import { PhotoStore } from './photos/photo-store.js';
import { noRoomAccess, type RoomAccess } from './photos/room-access.js';
import { photoRoutes } from './photos/routes.js';
import { RoundTokenRegistry } from './photos/round-token-registry.js';
import { photoServingRoutes } from './photos/serve-routes.js';

export interface AppOptions {
  logger?: boolean;
  /** Where log lines go instead of stdout. */
  logStream?: { write(line: string): void };
  roomAccess?: RoomAccess;
  photoStore?: PhotoStore;
  /** Must be built on `photoStore`. */
  roundTokens?: RoundTokenRegistry;
}

export async function buildApp({
  logger = false,
  logStream,
  roomAccess = noRoomAccess,
  photoStore = new PhotoStore(),
  roundTokens = new RoundTokenRegistry(photoStore),
}: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger
      ? {
          name: APP_NAME,
          // Applied to the finished line, so it covers every field and message that holds a URL,
          // including those of Fastify and its plugins.
          hooks: { streamWrite: redactPhotoPaths },
          ...(logStream ? { stream: logStream } : {}),
        }
      : false,
    frameworkErrors: handleFrameworkError,
  });

  await app.register(websocket);
  guardPhotoPaths(app);

  await app.register(photoRoutes, { roomAccess, store: photoStore });
  await app.register(photoServingRoutes, { roomAccess, store: photoStore, tokens: roundTokens });

  app.get('/healthz', () => ({ ok: true }));

  return app;
}

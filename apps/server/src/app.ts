import websocket from '@fastify/websocket';
import { APP_NAME } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { PhotoStore } from './photos/photo-store.js';
import { noRoomAccess } from './photos/room-access.js';
import { photoRoutes } from './photos/routes.js';
import { RoundTokenRegistry } from './photos/round-token-registry.js';
import { photoServingRoutes } from './photos/serve-routes.js';

export interface AppOptions {
  logger?: boolean;
}

export async function buildApp({ logger = false }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: logger ? { name: APP_NAME } : false });

  await app.register(websocket);

  const store = new PhotoStore();
  await app.register(photoRoutes, { roomAccess: noRoomAccess, store });
  const tokens = new RoundTokenRegistry(store);
  await app.register(photoServingRoutes, { roomAccess: noRoomAccess, store, tokens });

  app.get('/healthz', () => ({ ok: true }));

  return app;
}

import websocket from '@fastify/websocket';
import { APP_NAME } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { PhotoStore } from './photos/photo-store.js';
import { photoRoutes } from './photos/routes.js';
import { RoomManager, roomRoutes, WS_MAX_MESSAGE_BYTES } from './rooms/index.js';
import { DEFAULT_WEB_ROOT, hasWebBuild, registerWebApp } from './static.js';

export interface AppOptions {
  logger?: boolean;
  /** Directory with the built web app. Defaults to `apps/web/dist`. */
  webRoot?: string;
  rooms?: RoomManager;
  photos?: PhotoStore;
}

export async function buildApp({
  logger = false,
  webRoot = DEFAULT_WEB_ROOT,
  rooms = new RoomManager(),
  photos = new PhotoStore(),
}: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: logger ? { name: APP_NAME } : false });

  await app.register(websocket, { options: { maxPayload: WS_MAX_MESSAGE_BYTES } });
  await app.register(roomRoutes, { rooms });
  await app.register(photoRoutes, { roomAccess: rooms, store: photos });

  app.get('/healthz', () => ({ ok: true }));

  if (hasWebBuild(webRoot)) {
    await registerWebApp(app, webRoot);
  } else {
    app.log.warn({ webRoot }, 'No built web app found; serving the API only. Run `npm run build`.');
  }

  return app;
}

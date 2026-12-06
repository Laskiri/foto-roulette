import websocket from '@fastify/websocket';
import { APP_NAME } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { RoomManager, roomRoutes, WS_MAX_MESSAGE_BYTES } from './rooms/index.js';

export interface AppOptions {
  logger?: boolean;
}

export async function buildApp({ logger = false }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: logger ? { name: APP_NAME } : false });

  await app.register(websocket, { options: { maxPayload: WS_MAX_MESSAGE_BYTES } });
  await app.register(roomRoutes, { rooms: new RoomManager() });

  app.get('/healthz', () => ({ ok: true }));

  return app;
}

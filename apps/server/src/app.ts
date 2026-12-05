import websocket from '@fastify/websocket';
import { APP_NAME } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance } from 'fastify';

export interface AppOptions {
  logger?: boolean;
}

export async function buildApp({ logger = false }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: logger ? { name: APP_NAME } : false });

  await app.register(websocket);

  app.get('/healthz', () => ({ ok: true }));

  return app;
}

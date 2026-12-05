import websocket from '@fastify/websocket';
import { APP_NAME, type HttpErrorResponse } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { PhotoStore } from './photos/photo-store.js';
import { photoRoutes } from './photos/routes.js';
import { RoundTokenRegistry } from './photos/round-token-registry.js';
import { photoServingRoutes } from './photos/serve-routes.js';
import { RoomManager, roomRoutes, WS_MAX_MESSAGE_BYTES } from './rooms/index.js';
import { DEFAULT_WEB_ROOT, hasWebBuild, registerWebApp } from './static.js';

export interface AppOptions {
  logger?: boolean;
  /** Directory with the built web app. Defaults to `apps/web/dist`. */
  webRoot?: string;
  rooms?: RoomManager;
  photos?: PhotoStore;
}

/** The REST API of the rooms, whose errors all have the contract's `HttpErrorResponse` shape. */
const API_PREFIX = '/api/rooms/';

function sendApiError(reply: FastifyReply, status: number, message: string): FastifyReply {
  const body: HttpErrorResponse = { error: { code: 'invalid_request', message } };
  return reply.code(status).send(body);
}

function sendPlain(reply: FastifyReply, status: number, body: object): FastifyReply {
  return reply.code(status).send(body);
}

export async function buildApp({
  logger = false,
  webRoot = DEFAULT_WEB_ROOT,
  rooms = new RoomManager(),
  photos = new PhotoStore(),
}: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { name: APP_NAME } : false,
    // Errors of the router itself (a path parameter over 100 characters, a bad percent escape)
    // would otherwise answer in Fastify's own format.
    frameworkErrors: (error, request, reply) => {
      const status = error.statusCode ?? 400;
      if (request.url.startsWith(API_PREFIX)) void sendApiError(reply, status, error.message);
      else void sendPlain(reply, status, { error: 'Bad Request', message: error.message });
    },
  });

  await app.register(websocket, { options: { maxPayload: WS_MAX_MESSAGE_BYTES } });
  await app.register(roomRoutes, { rooms });
  await app.register(photoRoutes, { roomAccess: rooms, store: photos });

  app.get('/healthz', () => ({ ok: true }));

  if (hasWebBuild(webRoot)) {
    await registerWebApp(app, webRoot);
  } else {
    app.log.warn({ webRoot }, 'No built web app found; serving the API only. Run `npm run build`.');
    // With a web build, `registerWebApp` owns the not-found handler and answers unknown `/api`
    // paths in the contract shape itself.
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith(API_PREFIX)) return sendApiError(reply, 404, 'No such endpoint');
      return sendPlain(reply, 404, {
        message: `Route ${request.method}:${request.url} not found`,
        statusCode: 404,
      });
    });
  }

  return app;
}

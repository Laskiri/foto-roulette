import websocket from '@fastify/websocket';
import { APP_NAME, type HttpErrorResponse } from '@foto-roulette/shared';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import {
  guardPhotoPaths,
  handleFrameworkError,
  isPhotoPath,
  redactPhotoPaths,
} from './photos/photo-privacy.js';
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
  /** Must be built on `photos`. */
  roundTokens?: RoundTokenRegistry;
  /** Where log lines go instead of stdout. */
  logStream?: { write(line: string): void };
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
  roundTokens = new RoundTokenRegistry(photos),
  logStream,
}: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger
      ? {
          name: APP_NAME,
          // Applied to the finished line, so it covers every field and message that holds a URL,
          // including those of Fastify and its plugins: round tokens never reach the log.
          hooks: { streamWrite: redactPhotoPaths },
          ...(logStream ? { stream: logStream } : {}),
        }
      : false,
    // Errors of the router itself (a path parameter over 100 characters, a bad percent escape)
    // would otherwise answer in Fastify's own format. The photo prefix has its own answer.
    frameworkErrors: (error, request, reply) => {
      if (isPhotoPath(request.url)) return handleFrameworkError(error, request, reply);
      const status = error.statusCode ?? 400;
      if (request.url.startsWith(API_PREFIX)) void sendApiError(reply, status, error.message);
      else void sendPlain(reply, status, { error: 'Bad Request', message: error.message });
    },
  });

  await app.register(websocket, { options: { maxPayload: WS_MAX_MESSAGE_BYTES } });
  // After the websocket plugin, so that a refused upgrade closes its socket. Answers every request
  // under the photo prefix that the photo route does not handle, whether or not a web build
  // answers the rest of the unmatched URLs.
  guardPhotoPaths(app);
  await app.register(roomRoutes, { rooms });
  await app.register(photoRoutes, { roomAccess: rooms, store: photos });
  await app.register(photoServingRoutes, { roomAccess: rooms, store: photos, tokens: roundTokens });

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

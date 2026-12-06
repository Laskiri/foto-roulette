import fastifyStatic from '@fastify/static';
import { PHOTO_CACHE_CONTROL, type HttpErrorCode } from '@foto-roulette/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WS_PATH } from './rooms/index.js';

/** The built web app. Resolves to `apps/web/dist` from both `src/` (tests) and `dist/` (run). */
export const DEFAULT_WEB_ROOT = fileURLToPath(new URL('../../web/dist', import.meta.url));

const INDEX_FILE = 'index.html';
/** Vite writes content-hashed bundles to `assets/`, so their URLs change whenever they change. */
const HASHED_ASSET_DIR = 'assets';
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const REVALIDATE_CACHE_CONTROL = 'no-cache';
/** Photo routes: `/api/rooms/:code/photos` and `/api/rooms/:code/photo/:roundToken`. */
const PHOTO_PATH = /^\/api\/rooms\/[^/]+\/photos?(?:\/|$)/;

/**
 * The path of a raw request target: scheme and authority, query and fragment removed, and any run
 * of leading slashes collapsed to one. Parsing with `new URL(target, base)` would read `//host/...`
 * as a protocol-relative URL, so the path is taken from the string instead.
 */
export function pathOf(rawTarget: string): string {
  const withoutAuthority = rawTarget.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  const withoutSuffix = withoutAuthority.replace(/[?#].*$/s, '');
  return withoutSuffix.replace(/^\/+/, '/');
}

/** Paths owned by the API, the WebSocket and health checks. They never fall back to `index.html`. */
function isReservedPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === WS_PATH ||
    pathname.startsWith(`${WS_PATH}/`) ||
    pathname === '/healthz'
  );
}

function cacheControlFor(root: string, filePath: string): string {
  const [topDirectory] = relative(root, filePath).split(sep);
  return topDirectory === HASHED_ASSET_DIR ? IMMUTABLE_CACHE_CONTROL : REVALIDATE_CACHE_CONTROL;
}

/** True when `root` contains a built web app, so it can be served. */
export function hasWebBuild(root: string): boolean {
  return existsSync(join(root, INDEX_FILE));
}

/**
 * Body of a 404 for an unknown `/api` path, in the shared error contract. Photo paths get the
 * photo code. CONTRACT-GAP: `HttpErrorCodeSchema` has no generic not-found code, so other unknown
 * API paths use `invalid_request`.
 */
function apiNotFound(pathname: string): { code: HttpErrorCode; message: string } {
  return PHOTO_PATH.test(pathname)
    ? { code: 'photo_not_found', message: 'No photo matches that URL' }
    : { code: 'invalid_request', message: 'No API route matches that URL' };
}

/**
 * Serves the built web app from `root` on the same port as the API, with an SPA fallback:
 * a GET that is neither a file nor a reserved path gets `index.html`. Routes registered before
 * this call (API, `/ws`, `/healthz`) take precedence over the static wildcard.
 */
export async function registerWebApp(app: FastifyInstance, root: string): Promise<void> {
  // @fastify/static answers a doubled leading slash with 403 before the not-found handler runs.
  // Such requests are answered here, by the same rules as every other unmatched request.
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('//')) {
      return answerUnmatched(request, reply);
    }
  });

  await app.register(fastifyStatic, {
    root,
    index: [INDEX_FILE],
    wildcard: true,
    setHeaders: (reply, filePath) => {
      reply.header('Cache-Control', cacheControlFor(root, filePath));
    },
  });

  app.setNotFoundHandler((request, reply) => answerUnmatched(request, reply));
}

/**
 * Answers a request no route matched: `index.html` for a GET outside the reserved paths, the
 * contract 404 for `/api`, and a plain 404 for everything else.
 */
function answerUnmatched(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  const pathname = pathOf(request.url);

  if (request.method === 'GET' && !isReservedPath(pathname)) {
    return reply.sendFile(INDEX_FILE);
  }

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    // Unknown API paths get the same privacy header as photo responses, so a photo URL that
    // misses its route is not cached.
    const { code, message } = apiNotFound(pathname);
    return reply
      .code(404)
      .header('Cache-Control', PHOTO_CACHE_CONTROL)
      .send({ error: { code, message } });
  }

  return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Not Found' });
}

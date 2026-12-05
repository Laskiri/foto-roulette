import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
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

/** Paths owned by the API, the WebSocket and health checks. They never fall back to `index.html`. */
function isReservedPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === WS_PATH ||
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
 * Serves the built web app from `root` on the same port as the API, with an SPA fallback:
 * a GET that is neither a file nor a reserved path gets `index.html`. Routes registered before
 * this call (API, `/ws`, `/healthz`) take precedence over the static wildcard.
 */
export async function registerWebApp(app: FastifyInstance, root: string): Promise<void> {
  await app.register(fastifyStatic, {
    root,
    index: [INDEX_FILE],
    wildcard: true,
    setHeaders: (reply, filePath) => {
      reply.header('Cache-Control', cacheControlFor(root, filePath));
    },
  });

  app.setNotFoundHandler((request, reply) => {
    const { pathname } = new URL(request.url, 'http://localhost');

    if (request.method === 'GET' && !isReservedPath(pathname)) {
      return reply.sendFile(INDEX_FILE);
    }

    return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Not Found' });
  });
}

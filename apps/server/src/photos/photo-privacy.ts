// Keeps round tokens out of the logs and out of caches, whatever URL they arrive in. The photo
// route only sees well-formed fetches; everything here also covers the requests that miss it.
import { PHOTO_CACHE_CONTROL } from '@foto-roulette/shared';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { PHOTO_NOT_FOUND, sendFailure } from './http-failure.js';

/** The route that serves photos. Everything else under the photo prefix is refused. */
export const PHOTO_ROUTE = '/api/rooms/:code/photo/:roundToken';

export const PHOTO_PRIVACY_HEADERS = {
  'cache-control': PHOTO_CACHE_CONTROL,
  pragma: 'no-cache',
  'x-content-type-options': 'nosniff',
} as const;

/** Matches `letter` written literally or percent-encoded, in either case. */
const encodable = (letter: string): string =>
  `(?:${letter}|%${letter.toLowerCase().charCodeAt(0).toString(16)}|%${letter
    .toUpperCase()
    .charCodeAt(0)
    .toString(16)})`;

// Everything after `photo/`, up to the end of the URL. In a serialised log line that is the next
// white space or unescaped quote; escape sequences are part of the URL.
const PHOTO_TAIL = new RegExp(
  `(${[...'photo'].map(encodable).join('')}(?:/|%2f)+)(?:\\\\.|[^"\\\\\\s])+`,
  'gi',
);

/** Replaces whatever follows `/photo/` in `text`. Applied to every log line as a whole. */
export function redactPhotoPaths(text: string): string {
  return text.replace(PHOTO_TAIL, '$1[redacted]');
}

/**
 * Whether `url` is under `/api/rooms/<code>/photo`, however sloppily it is spelled. The upload
 * and delete endpoints under `/photos` are not: they have their own error shape.
 */
export function isPhotoPath(url: string): boolean {
  let path = url.split('?', 1)[0] ?? '';
  try {
    path = decodeURIComponent(path);
  } catch {
    // A bad escape: judge the path as it was sent.
  }
  return /^\/api\/rooms\/(?:[^/]*\/)?photo(?:\/|$)/i.test(path.replace(/\/{2,}/g, '/'));
}

const isUpgrade = (request: FastifyRequest): boolean => request.raw.headers.upgrade !== undefined;

/** Node leaves the socket of a refused upgrade open, so it is closed once the answer is out. */
function closeAfterReply(request: FastifyRequest, reply: FastifyReply): void {
  const { socket } = request.raw;
  void reply.header('connection', 'close');
  reply.raw.once('finish', () => socket.destroy());
}

function refuse(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (isUpgrade(request)) closeAfterReply(request, reply);
  void reply.headers(PHOTO_PRIVACY_HEADERS);
  return sendFailure(reply, PHOTO_NOT_FOUND);
}

/**
 * Answers `404 photo_not_found` to every request under the photo prefix that `PHOTO_ROUTE` does not
 * handle, and to every upgrade there. It does not matter what else matches the URL: a web app's
 * wildcard route, or none. Must be called on the root instance, so that it also covers the 404s.
 */
export function guardPhotoPaths(app: FastifyInstance): void {
  app.addHook('onRequest', (request, reply, next) => {
    const handled = request.routeOptions.url === PHOTO_ROUTE && !isUpgrade(request);
    if (!handled && isPhotoPath(request.url)) {
      void refuse(request, reply);
      return;
    }
    next();
  });
}

/**
 * For Fastify's `frameworkErrors` option: URLs that the router rejects before any hook runs, such as
 * a path parameter that is too long.
 */
export function handleFrameworkError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (isPhotoPath(request.url)) {
    void refuse(request, reply);
    return;
  }
  if (isUpgrade(request)) closeAfterReply(request, reply);
  void reply.send(error);
}

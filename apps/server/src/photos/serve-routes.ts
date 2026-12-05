// The photo GET. See `@foto-roulette/shared` (http.ts) for the contract.
//
// No player token is asked for, because TVs fetch photos too: knowing the round token is what grants
// access.
//
// - 200: the token belongs to this room and its state is servable (see `RoundTokenState`).
// - 403 `forbidden`: the token belongs to this room but is still `hidden`.
// - 404 `room_not_found`: no such room, or it has been deleted.
// - 404 `photo_not_found`: unknown or revoked token, a token of another room, or the photo is gone.
import { PHOTO_CACHE_CONTROL, RoomCodeSchema, RoundTokenSchema } from '@foto-roulette/shared';
import type { FastifyPluginCallback } from 'fastify';
import {
  failure,
  PHOTO_NOT_FOUND,
  ROOM_NOT_FOUND,
  sendFailure,
  useFailureErrorHandler,
} from './http-failure.js';
import type { PhotoStore } from './photo-store.js';
import type { RoomAccess } from './room-access.js';
import { isServableState, type RoundTokenRegistry } from './round-token-registry.js';

export interface PhotoServingRoutesOptions {
  roomAccess: RoomAccess;
  store: PhotoStore;
  tokens: RoundTokenRegistry;
}

const NOT_RELEASED = failure(403, 'forbidden', 'This photo has not been released yet');

export const photoServingRoutes: FastifyPluginCallback<PhotoServingRoutesOptions> = (
  app,
  { roomAccess, store, tokens },
  done,
) => {
  // On every response, errors included: nothing about a round may be cached.
  app.addHook('onRequest', (_request, reply, next) => {
    void reply.headers({
      'cache-control': PHOTO_CACHE_CONTROL,
      pragma: 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    next();
  });
  useFailureErrorHandler(app);

  app.get<{ Params: { code: string; roundToken: string } }>(
    '/api/rooms/:code/photo/:roundToken',
    // Fastify's request log contains the URL, and with it the round token.
    { logLevel: 'warn' },
    (request, reply) => {
      const code = RoomCodeSchema.safeParse(request.params.code);
      const phase = code.success ? roomAccess.getRoomPhase(code.data) : null;
      if (!code.success || phase === null || phase === 'ROOM_DELETED') {
        return sendFailure(reply, ROOM_NOT_FOUND);
      }

      const token = RoundTokenSchema.safeParse(request.params.roundToken);
      const entry = token.success ? tokens.lookup(token.data) : null;
      if (!entry || entry.code !== code.data) return sendFailure(reply, PHOTO_NOT_FOUND);
      if (!isServableState(entry.state)) return sendFailure(reply, NOT_RELEASED);

      const photo = store.getPhoto(entry.code, entry.photoId);
      if (!photo) return sendFailure(reply, PHOTO_NOT_FOUND);

      return reply.type(photo.mimeType).send(photo.data);
    },
  );

  done();
};

// Photo upload and delete endpoints. See `@foto-roulette/shared` (http.ts) for the contract.
import {
  MAX_PHOTO_BYTES,
  MAX_UPLOAD_PHOTOS,
  PhotoIdSchema,
  PhotoUploadQuerySchema,
  PLAYER_TOKEN_HEADER,
  PlayerTokenSchema,
  RoomCodeSchema,
  type HttpErrorCode,
  type HttpErrorResponse,
  type OwnPhoto,
  type PhotoDeleteResponse,
  type PhotoUploadResponse,
  type PlayerId,
  type RoomCode,
} from '@foto-roulette/shared';
import type { FastifyError, FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import { detectImageType } from './image-type.js';
import type { PhotoStore } from './photo-store.js';
import { discardRest, readBody } from './read-body.js';
import type { RoomAccess } from './room-access.js';

const DEFAULT_UPLOAD_TIMEOUT_MS = 30_000;

export interface PhotoRoutesOptions {
  roomAccess: RoomAccess;
  store: PhotoStore;
  /** How long a whole upload body may take to arrive. */
  uploadTimeoutMs?: number;
}

interface Failure {
  status: number;
  code: HttpErrorCode;
  message: string;
}

const failure = (status: number, code: HttpErrorCode, message: string): Failure => ({
  status,
  code,
  message,
});

const ROOM_NOT_FOUND = failure(404, 'room_not_found', 'No such room');
const INVALID_TOKEN = failure(401, 'invalid_token', 'Missing or unknown player token');
const WRONG_PHASE = failure(409, 'wrong_phase', 'Photos can only be changed in LOBBY');
const PHOTO_NOT_FOUND = failure(404, 'photo_not_found', 'No such photo');
const NOT_OWNER = failure(403, 'forbidden', 'Only the owner may delete a photo');
const TOO_LARGE = failure(
  413,
  'photo_too_large',
  `A photo may be at most ${MAX_PHOTO_BYTES} bytes`,
);
const UNSUPPORTED_TYPE = failure(415, 'unsupported_media_type', 'Only JPEG and WebP are accepted');
const LIMIT_REACHED = failure(
  409,
  'photo_limit_reached',
  `A player may upload at most ${MAX_UPLOAD_PHOTOS} photos`,
);
const INVALID_QUERY = failure(400, 'invalid_request', 'Invalid query string');
const CANCELLED = failure(400, 'upload_aborted', 'The upload was cancelled or timed out');

function sendFailure(reply: FastifyReply, { status, code, message }: Failure): FastifyReply {
  const body: HttpErrorResponse = { error: { code, message } };
  return reply.code(status).send(body);
}

type Authorization =
  { ok: true; code: RoomCode; playerId: PlayerId } | { ok: false; failure: Failure };

/** Checks that the request comes from a player of an existing room that is in `LOBBY`. */
function authorize(
  roomAccess: RoomAccess,
  request: FastifyRequest<{ Params: { code: string } }>,
): Authorization {
  const code = RoomCodeSchema.safeParse(request.params.code);
  const phase = code.success ? roomAccess.getRoomPhase(code.data) : null;
  if (!code.success || phase === null || phase === 'ROOM_DELETED') {
    return { ok: false, failure: ROOM_NOT_FOUND };
  }

  const token = PlayerTokenSchema.safeParse(request.headers[PLAYER_TOKEN_HEADER]);
  const player = token.success ? roomAccess.authenticatePlayer(code.data, token.data) : null;
  if (!player) return { ok: false, failure: INVALID_TOKEN };

  if (phase !== 'LOBBY') return { ok: false, failure: WRONG_PHASE };

  return { ok: true, code: code.data, playerId: player.playerId };
}

/** Whether the request announced a body that has not arrived completely. */
function hasPendingBody({ raw }: FastifyRequest): boolean {
  const { 'content-length': length, 'transfer-encoding': encoding } = raw.headers;
  return !raw.complete && !raw.destroyed && (encoding !== undefined || Number(length) > 0);
}

/** Tells the rooms what the player's photos are now, and returns them. */
function publishPhotos(
  roomAccess: RoomAccess,
  store: PhotoStore,
  code: RoomCode,
  playerId: PlayerId,
): OwnPhoto[] {
  const photos = store
    .listPlayerPhotos(code, playerId)
    .map(({ photoId, planted }) => ({ photoId, planted }));
  roomAccess.setPlayerPhotos(code, playerId, photos);
  return photos;
}

export const photoRoutes: FastifyPluginCallback<PhotoRoutesOptions> = (
  app,
  { roomAccess, store, uploadTimeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS },
  done,
) => {
  // This plugin is encapsulated: every body stays an unread stream, so the handler can check the
  // request first and then enforce the size limit while reading. The client's Content-Type is
  // overwritten, so that it can neither select a parser nor get a request rejected.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', (_request, _payload, parsed) => {
    parsed(null);
  });
  app.addHook('onRequest', (request, _reply, next) => {
    request.raw.headers['content-type'] = 'application/octet-stream';
    next();
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status < 500) {
      return sendFailure(reply, failure(status, 'invalid_request', error.message));
    }
    request.log.error(error);
    return sendFailure(reply, failure(500, 'internal_error', 'Internal error'));
  });

  // A rejected request may still be sending its body: read it away within limits, so that it is
  // neither kept in memory nor able to hold the connection open.
  app.addHook('onSend', (request, reply, payload, next) => {
    // Whatever the reason, the body is no longer wanted: do not reuse the connection, and read
    // away (or cut off) what the client keeps sending.
    if (reply.statusCode >= 400 && hasPendingBody(request)) {
      void reply.header('connection', 'close');
      discardRest(request.raw, uploadTimeoutMs);
    }
    next(null, payload);
  });

  const unsubscribes = [
    roomAccess.onRoomDeleted((code) => {
      store.deleteRoom(code);
    }),
    roomAccess.onPlayerRemoved((code, playerId) => {
      store.deletePlayer(code, playerId);
    }),
  ];
  // Uploads in progress would keep the server open until their body has arrived, and could still
  // finish with 201 during shutdown. Cancel them first; they answer `upload_aborted`.
  app.addHook('preClose', (closed) => {
    store.clear();
    closed();
  });
  app.addHook('onClose', (_instance, closed) => {
    for (const unsubscribe of unsubscribes) unsubscribe();
    store.clear();
    closed();
  });

  app.post<{ Params: { code: string } }>('/api/rooms/:code/photos', async (request, reply) => {
    const before = authorize(roomAccess, request);
    if (!before.ok) return sendFailure(reply, before.failure);

    const query = PhotoUploadQuerySchema.safeParse(request.query);
    if (!query.success) return sendFailure(reply, INVALID_QUERY);

    if (Number(request.headers['content-length']) > MAX_PHOTO_BYTES) {
      return sendFailure(reply, TOO_LARGE);
    }

    const reservation = store.reserveUpload(before.code, before.playerId);
    if (!reservation) return sendFailure(reply, LIMIT_REACHED);

    try {
      const signal = AbortSignal.any([reservation.signal, AbortSignal.timeout(uploadTimeoutMs)]);
      const body = await readBody(request.raw, MAX_PHOTO_BYTES, signal);
      if (!body.ok && body.reason === 'too_large') return sendFailure(reply, TOO_LARGE);

      // The room may have changed while the body was arriving.
      const after = authorize(roomAccess, request);
      const mimeType = body.ok ? detectImageType(body.data) : null;
      if (after.ok && body.ok && !mimeType) return sendFailure(reply, UNSUPPORTED_TYPE);

      const photo =
        after.ok && body.ok && mimeType
          ? reservation.commit({ mimeType, planted: query.data.planted, data: body.data })
          : null;
      if (!photo) {
        // The rest of the body may never arrive, so the connection cannot be reused.
        void reply.header('connection', 'close');
        return sendFailure(reply, after.ok ? CANCELLED : after.failure);
      }

      const photos = publishPhotos(roomAccess, store, before.code, before.playerId);
      const response: PhotoUploadResponse = {
        photo: { photoId: photo.photoId, planted: photo.planted },
        photoCount: photos.length,
      };
      return reply.code(201).send(response);
    } finally {
      reservation.release();
    }
  });

  app.delete<{ Params: { code: string; photoId: string } }>(
    '/api/rooms/:code/photos/:photoId',
    // The URL holds a photo id, which must not appear in the info-level request log.
    { logLevel: 'warn' },
    (request, reply) => {
      const auth = authorize(roomAccess, request);
      if (!auth.ok) return sendFailure(reply, auth.failure);

      const photoId = PhotoIdSchema.safeParse(request.params.photoId);
      const photo = photoId.success ? store.getPhoto(auth.code, photoId.data) : null;
      if (!photo) return sendFailure(reply, PHOTO_NOT_FOUND);
      if (photo.ownerId !== auth.playerId) return sendFailure(reply, NOT_OWNER);

      store.deletePhoto(auth.code, photo.photoId);
      const photos = publishPhotos(roomAccess, store, auth.code, auth.playerId);
      const response: PhotoDeleteResponse = {
        deletedPhotoId: photo.photoId,
        photoCount: photos.length,
      };
      return reply.send(response);
    },
  );

  done();
};

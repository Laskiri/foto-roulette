// HTTP upload and photo response schemas.
//
// POST   /api/rooms/:code/photos             body: image bytes
// DELETE /api/rooms/:code/photos/:photoId
// GET    /api/rooms/:code/photo/:roundToken  response: image bytes
//
// Upload and delete authenticate with the `PLAYER_TOKEN_HEADER` header and are only allowed while
// the room is in `LOBBY`.
import { z } from 'zod';
import { MAX_UPLOAD_PHOTOS } from './room.js';

export const PLAYER_TOKEN_HEADER = 'x-player-token';
export const MAX_PHOTO_BYTES = 1024 * 1024;
export const PHOTO_CACHE_CONTROL = 'no-store, no-cache, must-revalidate, private';

export const PhotoMimeTypeSchema = z.enum(['image/jpeg', 'image/webp']);
export type PhotoMimeType = z.infer<typeof PhotoMimeTypeSchema>;

export const PhotoIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export type PhotoId = z.infer<typeof PhotoIdSchema>;

/** An uploaded photo as its owner sees it. */
export const OwnPhotoSchema = z.object({
  photoId: PhotoIdSchema,
  planted: z.boolean(),
});
export type OwnPhoto = z.infer<typeof OwnPhotoSchema>;

const photoCount = z.int().nonnegative().max(MAX_UPLOAD_PHOTOS);

/** Query string of the upload request, e.g. `?planted=true`. Uploads are only allowed in `LOBBY`. */
export const PhotoUploadQuerySchema = z.strictObject({
  planted: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type PhotoUploadQuery = z.infer<typeof PhotoUploadQuerySchema>;

export const PhotoUploadResponseSchema = z.object({
  photo: OwnPhotoSchema,
  /** The player's total number of uploaded photos after this upload. */
  photoCount,
});
export type PhotoUploadResponse = z.infer<typeof PhotoUploadResponseSchema>;

/** Deleting is only allowed in `LOBBY`. */
export const PhotoDeleteResponseSchema = z.object({
  deletedPhotoId: PhotoIdSchema,
  photoCount,
});
export type PhotoDeleteResponse = z.infer<typeof PhotoDeleteResponseSchema>;

/** Headers of a successful photo fetch, keyed by lower-case header name. The body is the image. */
export const PhotoFetchResponseHeadersSchema = z.object({
  'content-type': PhotoMimeTypeSchema,
  'cache-control': z.literal(PHOTO_CACHE_CONTROL),
});
export type PhotoFetchResponseHeaders = z.infer<typeof PhotoFetchResponseHeadersSchema>;

export const HttpErrorCodeSchema = z.enum([
  'invalid_request',
  'invalid_token',
  'forbidden',
  'room_not_found',
  /** An unknown `/api` path. Photo routes keep `photo_not_found`. */
  'not_found',
  'photo_not_found',
  'wrong_phase',
  'photo_too_large',
  'unsupported_media_type',
  'photo_limit_reached',
  /** The client cancelled the upload, or it timed out before the body completed. */
  'upload_aborted',
  'internal_error',
]);
export type HttpErrorCode = z.infer<typeof HttpErrorCodeSchema>;

/** Body of every non-2xx response. `message` is for developers; the UI maps `code` to Danish. */
export const HttpErrorResponseSchema = z.object({
  error: z.object({ code: HttpErrorCodeSchema, message: z.string() }),
});
export type HttpErrorResponse = z.infer<typeof HttpErrorResponseSchema>;

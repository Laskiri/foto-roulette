import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  HttpErrorResponseSchema,
  PHOTO_CACHE_CONTROL,
  PhotoDeleteResponseSchema,
  PhotoFetchResponseHeadersSchema,
  PhotoUploadQuerySchema,
  PhotoUploadResponseSchema,
} from './http.js';

interface Case {
  name: string;
  schema: z.ZodType;
  valid: unknown;
  invalid: unknown[];
}

const cases: Case[] = [
  {
    name: 'upload response',
    schema: PhotoUploadResponseSchema,
    valid: { photo: { photoId: 'ph_1', planted: false }, photoCount: 1 },
    invalid: [
      { photo: { photoId: '../etc', planted: false }, photoCount: 1 },
      { photo: { photoId: 'ph_1', planted: false }, photoCount: 31 },
      { photoCount: 1 },
    ],
  },
  {
    name: 'delete response',
    schema: PhotoDeleteResponseSchema,
    valid: { deletedPhotoId: 'ph_1', photoCount: 0 },
    invalid: [{ deletedPhotoId: '', photoCount: 0 }, { deletedPhotoId: 'ph_1' }],
  },
  {
    name: 'fetch response headers',
    schema: PhotoFetchResponseHeadersSchema,
    valid: { 'content-type': 'image/webp', 'cache-control': PHOTO_CACHE_CONTROL },
    invalid: [
      { 'content-type': 'image/png', 'cache-control': PHOTO_CACHE_CONTROL },
      { 'content-type': 'image/jpeg', 'cache-control': 'public' },
    ],
  },
  {
    name: 'error response',
    schema: HttpErrorResponseSchema,
    valid: { error: { code: 'photo_too_large', message: 'too big' } },
    invalid: [{ error: { code: 'nope', message: '' } }, {}],
  },
  {
    name: 'error response with upload_aborted',
    schema: HttpErrorResponseSchema,
    valid: { error: { code: 'upload_aborted', message: 'client closed the upload' } },
    invalid: [{ error: { code: 'upload_cancelled', message: '' } }],
  },
  {
    name: 'error response with not_found',
    schema: HttpErrorResponseSchema,
    valid: { error: { code: 'not_found', message: 'no such route' } },
    invalid: [{ error: { code: 'photo_missing', message: '' } }],
  },
];

describe.each(cases)('$name', ({ schema, valid, invalid }) => {
  it('round-trips a valid value', () => {
    expect(schema.parse(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
  });

  it.each(invalid.map((value) => ({ value })))('rejects $value', ({ value }) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe('upload query', () => {
  it('decodes the planted flag', () => {
    expect(PhotoUploadQuerySchema.parse({})).toEqual({ planted: false });
    expect(PhotoUploadQuerySchema.parse({ planted: 'true' })).toEqual({ planted: true });
    expect(PhotoUploadQuerySchema.safeParse({ planted: 'yes' }).success).toBe(false);
  });
});

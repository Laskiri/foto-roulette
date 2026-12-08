import { PHOTO_CACHE_CONTROL } from '@foto-roulette/shared';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { PhotoStore } from './photos/photo-store.js';
import { RoundTokenRegistry } from './photos/round-token-registry.js';
import { RoomManager, type Connection } from './rooms/index.js';
import { pathOf } from './static.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';
const BUNDLE_JS = 'console.log("bundle");';
const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
const PHOTO_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

describe('web app serving', () => {
  let webRoot: string;
  let app: FastifyInstance;
  let roundToken: string;

  beforeAll(async () => {
    webRoot = await mkdtemp(join(tmpdir(), 'foto-roulette-dist-'));
    await mkdir(join(webRoot, 'assets'));
    await writeFile(join(webRoot, 'index.html'), INDEX_HTML);
    await writeFile(join(webRoot, 'assets', 'index-4f9c2a.js'), BUNDLE_JS);
    await writeFile(join(webRoot, 'favicon.svg'), FAVICON_SVG);
    const connection: Connection = { send: () => {}, close: () => {} };
    const rooms = new RoomManager({ generateCode: () => 'ABCD' });
    rooms.createRoom({ name: 'Anna', emoji: '🦊' }, connection);
    rooms.setRoomPhase('ABCD', 'ROUND_ACTIVE');
    const photos = new PhotoStore();
    const photo = photos
      .reserveUpload('ABCD', 'anna')
      ?.commit({ mimeType: 'image/jpeg', planted: false, data: PHOTO_BYTES });
    if (!photo) throw new Error('Could not store the photo');
    const roundTokens = new RoundTokenRegistry(photos);
    roundToken = roundTokens.issue('ABCD', photo.photoId, 0);
    roundTokens.setServable('ABCD', 0, 'active');
    app = await buildApp({ webRoot, rooms, photos, roundTokens });
  });

  afterAll(async () => {
    await app.close();
    await rm(webRoot, { recursive: true, force: true });
  });

  it('serves the index page at the root with revalidation', async () => {
    const response = await app.inject({ method: 'GET', url: '/' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toBe(INDEX_HTML);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('serves hashed assets with long-lived immutable caching', async () => {
    const response = await app.inject({ method: 'GET', url: '/assets/index-4f9c2a.js' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(BUNDLE_JS);
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves other top-level files with revalidation', async () => {
    const response = await app.inject({ method: 'GET', url: '/favicon.svg' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(FAVICON_SVG);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('falls back to index.html for client-side routes', async () => {
    const response = await app.inject({ method: 'GET', url: '/rooms/ABC123?tv=1' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX_HTML);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('falls back to index.html for a missing asset', async () => {
    const response = await app.inject({ method: 'GET', url: '/assets/missing-0000.js' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX_HTML);
  });

  it('does not fall back for unknown API paths', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/unknown' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('id="root"');
    expect(response.json()).toEqual({
      error: { code: 'invalid_request', message: 'No API route matches that URL' },
    });
    expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  });

  it('keeps the health check as JSON', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it('does not fall back for non-GET requests', async () => {
    const response = await app.inject({ method: 'POST', url: '/rooms/ABC123' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('id="root"');
  });

  it('does not fall back for a protocol-relative /api path', async () => {
    const response = await app.inject({ method: 'GET', url: '//api/unknown' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('id="root"');
    expect(response.json()).toEqual({
      error: { code: 'invalid_request', message: 'No API route matches that URL' },
    });
    expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  });

  it('answers a malformed protocol-relative path without a server error', async () => {
    const response = await app.inject({ method: 'GET', url: '//:' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX_HTML);
  });

  it('gives a missing photo URL the photo 404 with the privacy header', async () => {
    // The photo route needs a round token, so this URL misses it.
    const response = await app.inject({ method: 'GET', url: '/api/rooms/ABC123/photo' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'photo_not_found' } });
    expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  });

  it('gives an unknown /api path the privacy header', async () => {
    const response = await app.inject({ method: 'DELETE', url: '/api/rooms/ABC123/other' });

    expect(response.statusCode).toBe(404);
    expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  });

  it('does not fall back for the WebSocket path or below it', async () => {
    const response = await app.inject({ method: 'GET', url: '/ws/extra' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('id="root"');
  });

  it('keeps the photo route headers while the web app is registered', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/rooms/ABCD/photo/${roundToken}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(PHOTO_BYTES);
    expect(response.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
    expect(response.headers['content-type']).toBe('image/jpeg');
  });
});

describe('pathOf', () => {
  it.each([
    ['/rooms/ABC123?tv=1', '/rooms/ABC123'],
    ['/api/unknown#frag', '/api/unknown'],
    ['//api/unknown', '/api/unknown'],
    ['///api//x', '/api//x'],
    ['//:', '/:'],
    ['http://example.test/api/x?y=1', '/api/x'],
  ])('normalises %s to %s', (raw, expected) => {
    expect(pathOf(raw)).toBe(expected);
  });
});

describe('buildApp without a web build', () => {
  it('serves the API and does not register the web app', async () => {
    const app = await buildApp({ webRoot: join(tmpdir(), 'foto-roulette-missing-dist') });

    try {
      const health = await app.inject({ method: 'GET', url: '/healthz' });
      const page = await app.inject({ method: 'GET', url: '/' });

      expect(health.statusCode).toBe(200);
      expect(page.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

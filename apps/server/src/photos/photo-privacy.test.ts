// Runs the real app on a real listener: upgrades and router rejections do not happen with `inject`.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpErrorResponseSchema, PHOTO_CACHE_CONTROL } from '@foto-roulette/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { RoomManager, type Connection } from '../rooms/index.js';
import { isPhotoPath, redactPhotoPaths } from './photo-privacy.js';
import { PhotoStore } from './photo-store.js';
import { RoundTokenRegistry } from './round-token-registry.js';

const ROOM = 'ABCD';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x80, 0xfe]);

const INDEX_HTML = '<!doctype html><title>web app</title>';

const noConnection: Connection = { send: () => {}, close: () => {} };

let app: FastifyInstance;
let port: number;
let token: string;
let logs: string[];

/** Builds the real app on a real listener, serving the web build in `webRoot` if there is one. */
async function start(webRoot: string): Promise<void> {
  logs = [];
  const rooms = new RoomManager({ generateCode: () => ROOM });
  rooms.createRoom({ name: 'Anna', emoji: '🦊' }, noConnection);
  rooms.setRoomPhase(ROOM, 'ROUND_ACTIVE');
  const photoStore = new PhotoStore();
  const roundTokens = new RoundTokenRegistry(photoStore);
  const photo = photoStore
    .reserveUpload(ROOM, 'anna')
    ?.commit({ mimeType: 'image/jpeg', planted: false, data: JPEG });
  if (!photo) throw new Error('Could not store the photo');
  token = roundTokens.issue(ROOM, photo.photoId, 0);
  roundTokens.setServable(ROOM, 0, 'active');

  app = await buildApp({
    logger: true,
    logStream: {
      write: (line) => {
        logs.push(line);
      },
    },
    webRoot,
    rooms,
    photos: photoStore,
    roundTokens,
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  port = (app.server.address() as AddressInfo).port;
}

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

const UPGRADE = {
  connection: 'Upgrade',
  upgrade: 'websocket',
  'sec-websocket-version': '13',
  'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
};

/** Resolves once the response is complete. A `101` resolves with that status. */
function send(path: string, method = 'GET', headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path, method, headers, agent: false });
    request.on('response', (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        body += chunk;
      });
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
      });
    });
    request.on('upgrade', (response, socket) => {
      socket.destroy();
      resolve({ status: response.statusCode ?? 0, headers: response.headers, body: '' });
    });
    request.on('error', reject);
    request.end();
  });
}

function expectPrivateNotFound(answer: Answer, method = 'GET') {
  expect(answer.status).toBe(404);
  expect(answer.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
  expect(answer.headers['pragma']).toBe('no-cache');
  expect(answer.headers['x-content-type-options']).toBe('nosniff');
  expect(answer.body).not.toContain(token);
  if (method !== 'HEAD') {
    expect(HttpErrorResponseSchema.parse(JSON.parse(answer.body)).error.code).toBe(
      'photo_not_found',
    );
  }
}

async function expectNothingLogged() {
  // A last request proves that the logger is capturing and lets earlier ones finish logging.
  await send('/unrouted-marker');
  expect(logs.join('')).toContain('unrouted-marker');
  for (const line of logs) {
    expect(line).not.toContain(token);
    expect(() => void JSON.parse(line)).not.toThrow();
  }
}

const openConnections = () =>
  new Promise<number>((resolve, reject) => {
    app.server.getConnections((error, count) => (error ? reject(error) : resolve(count)));
  });

// The game socket of the rooms must keep working next to the guard.
const WS_UPGRADE_PATH = '/ws';

const photoUrl = () => `/api/rooms/${ROOM}/photo/${token}`;

describe.each([
  ['without a web build', false],
  ['with a web build', true],
])('photo URLs on a running server %s', (_mode, withWebBuild) => {
  // With a build, the static wildcard matches every stray GET, so it is not a 404 to Fastify.
  let directory: string;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'foto-roulette-dist-'));
    if (withWebBuild) await writeFile(join(directory, 'index.html'), INDEX_HTML);
  });

  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await start(directory);
  });

  afterEach(async () => {
    await app.close();
  });

  it('still serves a valid fetch', async () => {
    const answer = await send(photoUrl());

    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe(PHOTO_CACHE_CONTROL);
    await expectNothingLogged();
  });

  it.each([
    ['the route', () => photoUrl()],
    ['another room', () => `/api/rooms/WXYZ/photo/${token}`],
    ['a trailing slash', () => `${photoUrl()}/`],
    ['upper case', () => `/API/rooms/${ROOM}/PHOTO/${token}`],
    ['a long parameter', () => `${photoUrl()}${'A'.repeat(101)}`],
  ])('refuses an upgrade on %s and closes the socket', async (_name, url) => {
    // `send` resolves on a `101` too, so the status assertion catches an accepted upgrade.
    expectPrivateNotFound(await send(url(), 'GET', UPGRADE));
    await vi.waitFor(async () => expect(await openConnections()).toBe(0));
    await expectNothingLogged();
  });

  it.each([
    ['a trailing slash', 'GET', () => `${photoUrl()}/`],
    ['no token', 'GET', () => `/api/rooms/${ROOM}/photo`],
    ['a leading double slash', 'GET', () => `/${photoUrl()}`],
    ['an extra segment', 'GET', () => `${photoUrl()}/x`],
    ['a ../ suffix', 'GET', () => `${photoUrl()}/../x`],
    ['a double slash', 'GET', () => `/api/rooms/${ROOM}//photo/${token}`],
    ['a double slash before the token', 'GET', () => `/api/rooms/${ROOM}/photo//${token}`],
    ['an upper-case /API', 'GET', () => `/API/rooms/${ROOM}/photo/${token}`],
    ['an encoded letter', 'GET', () => `/api/rooms/${ROOM}/%70hoto/${token}/x`],
    ['an encoded slash', 'GET', () => `/api/rooms/${ROOM}/photo%2F${token}`],
    ['a quote in the path', 'GET', () => `/api/rooms/${ROOM}/photo/"${token}`],
    ['a backslash in the path', 'GET', () => `/api/rooms/${ROOM}/photo/\\${token}`],
    ['POST', 'POST', photoUrl],
    ['PUT', 'PUT', photoUrl],
    ['DELETE', 'DELETE', photoUrl],
    ['OPTIONS', 'OPTIONS', photoUrl],
    ['HEAD with a trailing slash', 'HEAD', () => `${photoUrl()}/`],
    ['a token over 100 characters', 'GET', () => `${photoUrl()}${'A'.repeat(101)}`],
    [
      'a room code over 100 characters',
      'GET',
      () => `/api/rooms/${'A'.repeat(101)}/photo/${token}`,
    ],
    ['a bad percent escape', 'GET', () => `${photoUrl()}%zz`],
  ])('answers a private 404 to %s without logging the token', async (_name, method, url) => {
    expectPrivateNotFound(await send(url(), method), method);
    await expectNothingLogged();
  });

  it('still accepts a websocket upgrade on the game socket', async () => {
    const answer = await send(WS_UPGRADE_PATH, 'GET', UPGRADE);

    expect(answer.status).toBe(101);
    await expectNothingLogged();
  });

  it('leaves other unknown URLs to the app', async () => {
    const api = await send(`/api/rooms/${ROOM}/other`);
    expect(api.status).toBe(404);
    expect(api.headers['pragma']).toBeUndefined();
    expect(HttpErrorResponseSchema.parse(JSON.parse(api.body)).error.code).toBe('invalid_request');

    const page = await send('/elsewhere');
    expect(page.status).toBe(withWebBuild ? 200 : 404);
    expect(page.headers['pragma']).toBeUndefined();
    if (withWebBuild) expect(page.body).toBe(INDEX_HTML);
  });
});

describe('redactPhotoPaths', () => {
  it('replaces everything after /photo/ and nothing else', () => {
    expect(redactPhotoPaths('{"path":"/api/rooms/ABCD/photo/secret/x?y=1","n":1}')).toBe(
      '{"path":"/api/rooms/ABCD/photo/[redacted]","n":1}',
    );
    expect(redactPhotoPaths('Route GET:/api/rooms/ABCD/photo/secret not found')).toBe(
      'Route GET:/api/rooms/ABCD/photo/[redacted] not found',
    );
    expect(redactPhotoPaths('/api/rooms/ABCD/photos/some-id')).toBe(
      '/api/rooms/ABCD/photos/some-id',
    );
  });
});

describe('isPhotoPath', () => {
  it.each([
    '/api/rooms/ABCD/photo/x',
    '/api/rooms//photo/x',
    '//API/rooms/ABCD/Photo',
    '/api/rooms/ABCD/photo',
  ])('covers %s', (url) => {
    expect(isPhotoPath(url)).toBe(true);
  });

  it.each([
    '/healthz',
    '/api/rooms/ABCD',
    '/api/rooms/ABCD/photos/id',
    '/api/other?next=/api/rooms/ABCD/photo/x',
  ])('leaves %s alone', (url) => {
    expect(isPhotoPath(url)).toBe(false);
  });
});

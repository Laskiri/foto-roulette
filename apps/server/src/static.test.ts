import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';
const BUNDLE_JS = 'console.log("bundle");';
const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

describe('web app serving', () => {
  let webRoot: string;
  let app: FastifyInstance;

  beforeAll(async () => {
    webRoot = await mkdtemp(join(tmpdir(), 'foto-roulette-dist-'));
    await mkdir(join(webRoot, 'assets'));
    await writeFile(join(webRoot, 'index.html'), INDEX_HTML);
    await writeFile(join(webRoot, 'assets', 'index-4f9c2a.js'), BUNDLE_JS);
    await writeFile(join(webRoot, 'favicon.svg'), FAVICON_SVG);
    app = await buildApp({ webRoot });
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
    expect(response.json()).toMatchObject({ statusCode: 404 });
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

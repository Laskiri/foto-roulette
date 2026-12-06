import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('GET /healthz', () => {
  it('reports ok', async () => {
    const app = await buildApp();

    try {
      const response = await app.inject({ method: 'GET', url: '/healthz' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });
});

describe('rate limiting', () => {
  it('never limits static files or HTTP routes, only create_room and join_room', async () => {
    const webRoot = mkdtempSync(join(tmpdir(), 'fr-web-'));
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>x</title>');
    const zero = { max: 0, windowMs: 60_000 };
    const app = await buildApp({
      webRoot,
      rateLimit: {
        limits: {
          createPerIp: zero,
          joinPerIp: zero,
          failedJoinPerIp: zero,
          attemptsPerConnection: zero,
        },
      },
    });

    try {
      for (let hit = 0; hit < 200; hit += 1) {
        for (const url of ['/', '/index.html', '/healthz', '/some/spa/route']) {
          const response = await app.inject({ method: 'GET', url });
          expect(response.statusCode).toBe(200);
        }
      }
    } finally {
      await app.close();
      rmSync(webRoot, { recursive: true, force: true });
    }
  });
});

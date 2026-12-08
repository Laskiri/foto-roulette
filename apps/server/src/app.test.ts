import { HttpErrorResponseSchema } from '@foto-roulette/shared';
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

describe('errors of the REST API', () => {
  async function expectApiError(method: 'POST' | 'DELETE' | 'PUT', url: string, status: number) {
    const app = await buildApp();
    const response = await app.inject({ method, url });
    await app.close();
    expect(response.statusCode).toBe(status);
    expect(HttpErrorResponseSchema.parse(response.json()).error.code).toBe('invalid_request');
  }

  it('answers a path parameter over 100 characters in the contract shape', () =>
    expectApiError('DELETE', `/api/rooms/ABCD/photos/${'a'.repeat(101)}`, 414));

  it('answers a bad percent escape in the contract shape', () =>
    expectApiError('DELETE', '/api/rooms/ABCD/photos/%zz', 400));

  it('answers an unknown method in the contract shape', () =>
    expectApiError('PUT', '/api/rooms/ABCD/players', 404));
});

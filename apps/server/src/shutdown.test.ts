import { EventEmitter } from 'node:events';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { installShutdownHandlers, type ShutdownProcess } from './shutdown.js';

class FakeProcess extends EventEmitter {
  readonly exit = vi.fn<(code?: number) => never>();

  asShutdownProcess(): ShutdownProcess {
    return this as unknown as ShutdownProcess;
  }
}

describe('installShutdownHandlers', () => {
  let app: FastifyInstance;
  let proc: FakeProcess;

  beforeEach(async () => {
    app = await buildApp();
    proc = new FakeProcess();
    installShutdownHandlers(app, proc.asShutdownProcess(), 1_000);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  it('closes the app and exits 0 on SIGTERM', async () => {
    const close = vi.spyOn(app, 'close');

    proc.emit('SIGTERM');
    await vi.waitFor(() => {
      expect(proc.exit).toHaveBeenCalledWith(0);
    });

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes the app and exits 0 on SIGINT', async () => {
    const close = vi.spyOn(app, 'close');

    proc.emit('SIGINT');
    await vi.waitFor(() => {
      expect(proc.exit).toHaveBeenCalledWith(0);
    });

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated signals', async () => {
    const close = vi.spyOn(app, 'close');

    proc.emit('SIGTERM');
    proc.emit('SIGINT');
    proc.emit('SIGTERM');
    await vi.waitFor(() => {
      expect(proc.exit).toHaveBeenCalledTimes(1);
    });

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('exits 1 when closing fails', async () => {
    vi.spyOn(app, 'close').mockRejectedValueOnce(new Error('boom'));

    proc.emit('SIGTERM');
    await vi.waitFor(() => {
      expect(proc.exit).toHaveBeenCalledWith(1);
    });
  });

  it('exits 1 when closing takes longer than the timeout', async () => {
    vi.useFakeTimers();
    vi.spyOn(app, 'close').mockImplementationOnce(
      (): never => new Promise<never>(() => undefined) as never,
    );

    proc.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(1_000);

    expect(proc.exit).toHaveBeenCalledWith(1);
  });
});

import type { FastifyInstance } from 'fastify';

/** Under the 10 s grace period `docker stop` allows before it sends SIGKILL. */
export const SHUTDOWN_TIMEOUT_MS = 8_000;

/** The part of `process` that shutdown needs, so tests can pass a stand-in. */
export type ShutdownProcess = Pick<NodeJS.Process, 'on' | 'exit'>;

/**
 * Closes the app on SIGINT or SIGTERM, so sockets are closed and room timers are cleared before
 * the process exits. Node is PID 1 in the container and ignores these signals unless a handler is
 * registered, so without this `docker stop` would wait out its grace period. Repeated signals do
 * nothing. If closing takes longer than `timeoutMs`, the process exits with status 1.
 */
export function installShutdownHandlers(
  app: FastifyInstance,
  proc: ShutdownProcess = process,
  timeoutMs: number = SHUTDOWN_TIMEOUT_MS,
): void {
  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Shutting down');

    const forceExit = setTimeout(() => {
      app.log.error('Shutdown timed out; exiting');
      proc.exit(1);
    }, timeoutMs);

    app.close().then(
      () => {
        clearTimeout(forceExit);
        proc.exit(0);
      },
      (error: unknown) => {
        clearTimeout(forceExit);
        app.log.error({ err: error }, 'Shutdown failed');
        proc.exit(1);
      },
    );
  };

  proc.on('SIGINT', () => {
    shutdown('SIGINT');
  });
  proc.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
}

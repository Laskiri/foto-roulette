import { buildApp } from './app.js';
import { installShutdownHandlers } from './shutdown.js';

const DEFAULT_PORT = 3000;

/** Falls back to the default when `value` is unset, empty or not a usable TCP port. */
function parsePort(value: string | undefined): number {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : DEFAULT_PORT;
}

const app = await buildApp({ logger: true });

installShutdownHandlers(app);

await app.listen({ host: '0.0.0.0', port: parsePort(process.env['PORT']) });

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { App } from './App';
import { routes } from './app/routes';
import './index.css';
import {
  bindPageLifecycle,
  createCredentialStore,
  createRoomSession,
  webSocketTransport,
  webSocketUrl,
  type RoomSession,
} from './net';
import { applyTheme, defaultTheme } from './theme';

async function createSession(): Promise<RoomSession> {
  // Dev only, and left out of production bundles: `?mock=<RoomPhase>` runs without a server.
  if (import.meta.env.DEV) {
    const { startMockFromUrl } = await import('./mocks/harness');
    const mock = startMockFromUrl(window.location, window.history);
    if (mock) return mock;
  }
  const url = webSocketUrl(window.location, import.meta.env['VITE_WS_URL'] as string | undefined);
  return createRoomSession({
    transport: webSocketTransport(url),
    credentials: createCredentialStore(),
  });
}

async function start(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing #root element');
  // Before the first render, so nothing flashes unthemed.
  applyTheme(defaultTheme, document.documentElement);

  const session = await createSession();
  bindPageLifecycle(session);
  createRoot(container).render(
    <StrictMode>
      <App session={session} router={createBrowserRouter(routes)} />
    </StrictMode>,
  );
}

void start();

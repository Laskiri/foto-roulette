import { APP_NAME, RoomPhaseSchema, type RoomPhase } from '@foto-roulette/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { routes } from './app/routes';
import { createCredentialStore, createRoomSession, type RoomSession } from './net';
import { MOCK_PLAYER_TOKEN, mockSnapshot } from './mocks/fixtures';
import { createMockSession } from './mocks/harness';
import { createMockNetwork } from './mocks/mockSocket';

afterEach(() => window.localStorage.clear());

function renderAt(path: string, session: RoomSession) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App session={session} router={router} />);
  return router;
}

function offline() {
  const network = createMockNetwork();
  const session = createRoomSession({
    transport: network.transport,
    credentials: createCredentialStore(),
  });
  return { network, session };
}

const headings: Record<RoomPhase, string> = {
  LOBBY: 'Lobby',
  ROUND_PREPARE: 'Hvem har taget billedet?',
  ROUND_ACTIVE: 'Hvem har taget billedet?',
  ROUND_REVEAL: 'Afsløring',
  SCOREBOARD: 'Resultattavle',
  FINAL_RESULTS: 'Slutresultat',
  ROOM_DELETED: 'Rummet er slettet',
};

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('App', () => {
  it.each(RoomPhaseSchema.options)('renders %s from mock state', async (phase) => {
    renderAt('/r/K7P4', createMockSession(phase));

    expect(await heading(headings[phase])).toBeTruthy();
  });

  it('shows the main menu at /', async () => {
    renderAt('/', offline().session);

    expect(await heading(APP_NAME)).toBeTruthy();
  });

  it('offers to join a room the player is not a member of', async () => {
    renderAt('/r/abcd', offline().session);

    expect(await heading(APP_NAME)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Rumkode (4 tegn)' }).value).toBe(
      'ABCD',
    );
  });

  it.each(['/r/!!', '/nowhere'])('sends %s to the main menu', async (path) => {
    const router = renderAt(path, offline().session);

    expect(await heading(APP_NAME)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
  });

  it('reserves the TV route', async () => {
    renderAt('/tv/k7p4', offline().session);

    expect(await heading('Storskærm')).toBeTruthy();
    expect(screen.getByText(/K7P4/)).toBeTruthy();
  });

  it('moves from the main menu into a created room, and shows the reconnecting pill', async () => {
    const { network, session } = offline();
    const router = renderAt('/', session);

    act(() => {
      session.createRoom({ name: 'Sofie', emoji: '🦊' });
      network.latest().open();
      network.latest().receive({
        type: 'room_joined',
        role: 'player',
        playerId: 'p1',
        playerToken: MOCK_PLAYER_TOKEN,
        snapshot: mockSnapshot('LOBBY'),
      });
    });

    expect(await heading('Lobby')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/r/K7P4');
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => network.latest().drop());

    expect(screen.getByRole('status').textContent).toBe('Genopretter forbindelse…');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lobby');
  });

  it('follows the player into a room created from an expired link', async () => {
    const { network, session } = offline();
    const router = renderAt('/r/ABCD', session);
    expect(await heading(APP_NAME)).toBeTruthy();

    act(() => {
      session.createRoom({ name: 'Sofie', emoji: '🦊' });
      network.latest().open();
      network.latest().receive({
        type: 'room_joined',
        role: 'player',
        playerId: 'p1',
        playerToken: MOCK_PLAYER_TOKEN,
        snapshot: mockSnapshot('LOBBY'),
      });
    });

    expect(await heading('Lobby')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/r/K7P4');
  });

  it('does not pull the player back into a deleted room', async () => {
    const session = createMockSession('ROOM_DELETED');
    const router = renderAt('/r/K7P4', session);
    expect(await heading('Rummet er slettet')).toBeTruthy();

    await act(() => router.navigate('/r/ABCD'));

    expect(await heading(APP_NAME)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/r/ABCD');
  });

  it('opens photo picking from the lobby and returns', async () => {
    renderAt('/r/K7P4', createMockSession('LOBBY'));

    fireEvent.click(await screen.findByRole('button', { name: 'Vælg dine billeder →' }));
    expect(await heading('Vælg billeder')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tilbage til lobbyen' }));

    expect(await heading('Lobby')).toBeTruthy();
  });

  it('leaves a deleted room for the main menu', async () => {
    const session = createMockSession('ROOM_DELETED');
    const router = renderAt('/r/K7P4', session);

    fireEvent.click(await screen.findByRole('button', { name: 'Til forsiden' }));

    expect(await heading(APP_NAME)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    expect(session.store.getState().snapshot).toBeNull();
  });
});

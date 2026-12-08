import { RoomSnapshotSchema, type RoomPhase, type RoomSnapshot } from '@foto-roulette/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { App } from '../../App';
import { routes } from '../../app/routes';
import {
  MOCK_PLAYER_TOKEN,
  MOCK_ROOM_CODE,
  MOCK_ROUND_TOKEN,
  mockSnapshot,
  type MockViewer,
} from '../../mocks/fixtures';
import { createMockSession, startMockFromUrl } from '../../mocks/harness';
import { createMockNetwork } from '../../mocks/mockSocket';
import { MOCK_PHOTO_URL } from '../../mocks/photo';
import { createRoomSession, type Credentials, type RoomSession } from '../../net';
import { overrideRoundPhotoUrl } from '../../ui/roundPhoto';
import { possessive } from './possessive';
import { PHOTO_RETRY_BASE_MS } from './RoundPhoto';

let decode: Mock<() => Promise<void>>;

beforeEach(() => {
  // jsdom loads no images.
  decode = vi.fn(() => Promise.resolve());
  HTMLImageElement.prototype.decode = decode;
});

afterEach(() => {
  vi.useRealTimers();
  overrideRoundPhotoUrl();
  Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
});

function snapshotOf(phase: RoomPhase, viewer: MockViewer = 'tv'): RoomSnapshot {
  return RoomSnapshotSchema.parse(mockSnapshot(phase, { viewer }));
}

function renderAt(path: string, session: RoomSession) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(<App session={session} router={router} />);
  return { router, view };
}

function setup(stored: Credentials | null = null) {
  const network = createMockNetwork();
  const clear = vi.fn();
  const session = createRoomSession({
    transport: network.transport,
    credentials: { load: () => stored, save: () => {}, clear },
  });
  return { network, session, clear };
}

/** A TV on `/tv/K7P4` that the server has answered with `snapshot`. */
async function joined(snapshot: RoomSnapshot, stored: Credentials | null = null) {
  const context = setup(stored);
  const rendered = renderAt(`/tv/${MOCK_ROOM_CODE}`, context.session);
  await answer(context.network, snapshot);
  return { ...context, ...rendered };
}

async function answer(network: ReturnType<typeof createMockNetwork>, snapshot: RoomSnapshot) {
  await act(async () => {
    network.latest().open();
    network
      .latest()
      .receive({ type: 'room_joined', role: 'tv', hostControls: snapshot.hostControls, snapshot });
    await Promise.resolve();
  });
}

const sentTypes = (network: ReturnType<typeof createMockNetwork>) =>
  network.latest().sent.map((event) => event.type);

const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key, ...init });

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

describe('joining', () => {
  it('joins as a plain TV when the browser has no token for the room', async () => {
    const { network } = await joined(snapshotOf('LOBBY'), {
      roomCode: 'ABCD',
      playerToken: MOCK_PLAYER_TOKEN,
    });

    expect(network.latest().sent).toEqual([
      { type: 'join_room', role: 'tv', roomCode: MOCK_ROOM_CODE },
    ]);
    expect(screen.queryByText('Værtsstyring')).toBeNull();
  });

  it("passes the host's token and shows the badge when granted host controls", async () => {
    const { network } = await joined(snapshotOf('LOBBY', 'host-tv'), {
      roomCode: MOCK_ROOM_CODE,
      playerToken: MOCK_PLAYER_TOKEN,
    });

    expect(network.latest().sent[0]).toMatchObject({ playerToken: MOCK_PLAYER_TOKEN });
    expect(screen.getByText('Værtsstyring')).toBeTruthy();
  });

  it('drops the badge when the host role moves on', async () => {
    const { network } = await joined(snapshotOf('LOBBY', 'host-tv'));

    act(() => network.latest().receive({ type: 'room_snapshot', snapshot: snapshotOf('LOBBY') }));

    expect(screen.queryByText('Værtsstyring')).toBeNull();
  });

  it('shows that it is connecting', () => {
    renderAt('/tv/k7p4', setup().session);

    expect(heading()).toBe('Storskærm');
    expect(screen.getByText('Forbinder…')).toBeTruthy();
    expect(screen.getByText('Rum K7P4')).toBeTruthy();
  });

  it('rejects a malformed room code without connecting', () => {
    const { network, session } = setup();

    renderAt('/tv/!!', session);

    expect(screen.getByText('Rummet findes ikke.')).toBeTruthy();
    expect(network.sockets).toHaveLength(0);
  });

  it('reports a failed join and can try again', async () => {
    const { network, session } = setup();
    renderAt('/tv/K7P4', session);
    act(() => {
      network.latest().open();
      network.latest().receive({ type: 'error', code: 'room_not_found', message: 'gone' });
    });

    expect(screen.getByRole('alert').textContent).toBe('Rummet findes ikke.');

    fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await answer(network, snapshotOf('LOBBY'));

    expect(heading()).toBe('Lobby');
  });

  it('closes the socket on leaving the route, keeping the stored token', async () => {
    const { network, router, session, clear } = await joined(snapshotOf('LOBBY'));
    const socket = network.latest();

    await act(() => router.navigate('/'));

    expect(socket.closed).toBe(true);
    expect(session.store.getState().snapshot).toBeNull();
    expect(clear).not.toHaveBeenCalled();
  });
});

describe('phases', () => {
  const headings: Record<RoomPhase, string> = {
    LOBBY: 'Lobby',
    ROUND_PREPARE: 'Hvem har taget billedet?',
    ROUND_ACTIVE: 'Hvem har taget billedet?',
    ROUND_REVEAL: 'Afsløring',
    SCOREBOARD: 'Resultattavle',
    FINAL_RESULTS: 'Slutresultat',
    ROOM_DELETED: 'Rummet er slettet',
  };

  it.each(Object.entries(headings))('renders %s from the mock harness', async (phase, name) => {
    renderAt('/tv/K7P4', createMockSession(phase as RoomPhase, 'tv'));

    expect(await screen.findByRole('heading', { level: 1, name })).toBeTruthy();
  });

  it('gives the harness a photo to show', async () => {
    const session = startMockFromUrl(
      { pathname: '/tv/K7P4', search: '?mock=ROUND_ACTIVE' },
      { replaceState: () => {} },
    )!;

    renderAt('/tv/K7P4', session);

    const photo = await screen.findByRole('img', { name: 'Rundens billede' });
    expect(photo.getAttribute('src')).toBe(MOCK_PHOTO_URL);
  });

  it('lobby shows the room code and who is ready', async () => {
    await joined(snapshotOf('LOBBY'));

    expect(screen.getByText(MOCK_ROOM_CODE)).toBeTruthy();
    expect(screen.getAllByText('Klar ✅')).toHaveLength(4);
    expect(screen.getAllByText('Vælger billeder…')).toHaveLength(2);
  });

  it('round shows the photo and how many have guessed', async () => {
    await joined(snapshotOf('ROUND_ACTIVE'));

    expect(screen.getByText('Runde 7 / 15')).toBeTruthy();
    expect(screen.getByText('2 / 5 har gættet')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Rundens billede' }).getAttribute('src')).toBe(
      `/api/rooms/${MOCK_ROOM_CODE}/photo/${MOCK_ROUND_TOKEN}`,
    );
  });

  it('reveal names the owner and flags a planted photo', async () => {
    const snapshot = snapshotOf('ROUND_REVEAL');
    const { network } = await joined(snapshot);
    expect(screen.getByText('Det var Frejas billede! 🦄')).toBeTruthy();
    expect(screen.getByText('3 / 5 gættede rigtigt')).toBeTruthy();
    expect(screen.queryByText('🌱 PLANTET FOTO!')).toBeNull();

    act(() =>
      network.latest().receive({
        type: 'room_snapshot',
        snapshot: RoomSnapshotSchema.parse({
          ...snapshot,
          reveal: {
            ...snapshot.reveal!,
            isPlanted: true,
            autoAdvance: { paused: true, autoAdvanceAt: null },
          },
        }),
      }),
    );

    expect(screen.getByText('🌱 PLANTET FOTO!')).toBeTruthy();
    expect(screen.getByText('⏸ Sat på pause')).toBeTruthy();
  });

  it('scoreboard ranks the players with gains and streaks', async () => {
    await joined(snapshotOf('SCOREBOARD'));

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain('Sofie');
    expect(rows[0]?.textContent).toContain('4200 point+800🔥 2');
  });

  it('final results shows the top three', async () => {
    await joined(snapshotOf('FINAL_RESULTS'));

    const podium = screen.getByRole('list', { name: 'Top tre' });
    expect(within(podium).getAllByRole('listitem')).toHaveLength(3);
  });

  it('says why an idle room was deleted', async () => {
    const { network } = await joined(snapshotOf('LOBBY'));

    act(() => network.latest().receive({ type: 'room_deleted', reason: 'idle' }));

    expect(heading()).toBe('Rummet er slettet');
    expect(screen.getByText(/fordi der ikke skete noget/)).toBeTruthy();
    expect(screen.getByText('🔒 Rummet er lukket og alle billeder er slettet')).toBeTruthy();
  });
});

describe('photo_ready', () => {
  const ready = { type: 'photo_ready', roundToken: MOCK_ROUND_TOKEN };
  const photo = () => screen.getByAltText<HTMLImageElement>('Rundens billede');

  it('is sent once the hidden photo is decoded, which stays mounted for the round', async () => {
    let finish = () => {};
    decode.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const { network } = await joined(snapshotOf('ROUND_PREPARE'));
    expect(sentTypes(network)).toEqual(['join_room']);

    await act(async () => {
      finish();
      await Promise.resolve();
    });

    expect(network.latest().sent.at(-1)).toEqual(ready);
    const prepared = photo();
    expect(prepared.hidden).toBe(true);
    expect(screen.getByText('Gør klar…')).toBeTruthy();

    act(() =>
      network.latest().receive({
        type: 'round_active',
        roundToken: MOCK_ROUND_TOKEN,
        roundStartTs: Date.now(),
        roundEndTs: Date.now() + 5000,
        eligibleCount: 5,
      }),
    );

    expect(photo()).toBe(prepared);
    expect(prepared.hidden).toBe(false);
    expect(sentTypes(network)).toEqual(['join_room', 'photo_ready']);
  });

  it('is not sent when joining a running round', async () => {
    const { network } = await joined(snapshotOf('ROUND_ACTIVE'));

    expect(sentTypes(network)).toEqual(['join_room']);
    expect(photo().hidden).toBe(false);
  });

  it('is sent again after a reconnect', async () => {
    vi.useFakeTimers();
    const snapshot = snapshotOf('ROUND_PREPARE');
    const { network } = await joined(snapshot);

    act(() => network.latest().drop());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await answer(network, snapshot);

    expect(network.latest().sent.at(-1)).toEqual(ready);
  });

  it('waits for a retry when the photo cannot be decoded', async () => {
    vi.useFakeTimers();
    decode.mockRejectedValueOnce(new Error('EncodingError'));
    const { network } = await joined(snapshotOf('ROUND_PREPARE'));
    expect(screen.getByText('Billedet kunne ikke hentes. Prøver igen…')).toBeTruthy();
    expect(sentTypes(network)).toEqual(['join_room']);
    const first = photo();

    await act(() => vi.advanceTimersByTimeAsync(PHOTO_RETRY_BASE_MS));

    expect(photo()).not.toBe(first);
    expect(screen.queryByText(/kunne ikke hentes/)).toBeNull();
    expect(network.latest().sent.at(-1)).toEqual(ready);
  });
});

describe('keyboard', () => {
  const paused = (phase: 'ROUND_REVEAL' | 'SCOREBOARD') => {
    const snapshot = snapshotOf(phase, 'host-tv');
    const autoAdvance = { paused: true, autoAdvanceAt: null };
    return RoomSnapshotSchema.parse(
      phase === 'SCOREBOARD'
        ? { ...snapshot, scoreboard: { ...snapshot.scoreboard!, autoAdvance } }
        : { ...snapshot, reveal: { ...snapshot.reveal!, autoAdvance } },
    );
  };

  describe.each(['ROUND_REVEAL', 'SCOREBOARD'] as const)('Space on %s', (phase) => {
    it('pauses a running countdown', async () => {
      const { network } = await joined(snapshotOf(phase, 'host-tv'));

      press(' ');

      expect(network.latest().sent.at(-1)).toEqual({ type: 'host_pause' });
    });

    it('resumes a paused countdown', async () => {
      const { network } = await joined(paused(phase));

      press(' ');

      expect(network.latest().sent.at(-1)).toEqual({ type: 'host_resume' });
    });

    it('does nothing without host controls', async () => {
      const { network } = await joined(snapshotOf(phase));

      press(' ');
      press('ArrowRight');
      press('Enter');

      expect(sentTypes(network)).toEqual(['join_room']);
    });
  });

  describe.each(['ArrowRight', 'Enter'])('%s', (key) => {
    it.each(['ROUND_REVEAL', 'SCOREBOARD'] as const)('goes to next on %s', async (phase) => {
      const { network } = await joined(snapshotOf(phase, 'host-tv'));

      press(key);

      expect(network.latest().sent.at(-1)).toEqual({ type: 'host_next' });
    });

    it('goes to next when paused', async () => {
      const { network } = await joined(paused('SCOREBOARD'));

      press(key);

      expect(network.latest().sent.at(-1)).toEqual({ type: 'host_next' });
    });
  });

  it.each(['LOBBY', 'ROUND_ACTIVE', 'FINAL_RESULTS'] as const)(
    'game keys do nothing in %s',
    async (phase) => {
      const { network } = await joined(snapshotOf(phase, 'host-tv'));

      press(' ');
      press('ArrowRight');
      press('Enter');

      expect(sentTypes(network)).toEqual(['join_room']);
    },
  );

  it.each(['input', 'textarea', 'select', 'button'])('leaves keys to a focused %s', async (tag) => {
    const { network } = await joined(snapshotOf('SCOREBOARD', 'host-tv'));
    const element = document.body.appendChild(document.createElement(tag));

    press(' ', element);
    press('Enter', element);
    press('ArrowRight', element);
    element.remove();

    expect(sentTypes(network)).toEqual(['join_room']);
  });

  it('ignores held or modified keys', async () => {
    const { network } = await joined(snapshotOf('SCOREBOARD', 'host-tv'));

    press(' ', document.body, { repeat: true });
    press(' ', document.body, { ctrlKey: true });
    press('Enter', document.body, { repeat: true });
    press('ArrowRight', document.body, { altKey: true });

    expect(sentTypes(network)).toEqual(['join_room']);
  });

  describe('F', () => {
    const request = vi.fn(() => Promise.resolve());
    const exit = vi.fn(() => Promise.reject(new Error('refused')));
    let element: Element | null = null;

    beforeEach(() => {
      element = null;
      vi.clearAllMocks();
      Object.defineProperties(document, {
        fullscreenElement: { configurable: true, get: () => element },
        exitFullscreen: { configurable: true, value: exit },
      });
      document.documentElement.requestFullscreen = request;
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    });

    it('toggles fullscreen without host controls and before joining', () => {
      renderAt('/tv/K7P4', setup().session);

      press('f');
      expect(request).toHaveBeenCalledTimes(1);

      element = document.documentElement;
      press('F');
      expect(exit).toHaveBeenCalledTimes(1);
    });

    it('is ignored while typing or with a modifier', async () => {
      await joined(snapshotOf('LOBBY'));
      const input = document.body.appendChild(document.createElement('input'));

      press('f', input);
      press('f', document.body, { metaKey: true });
      input.remove();

      expect(request).not.toHaveBeenCalled();
    });
  });
});

describe('possessive', () => {
  it.each([
    ['Mikkel', 'Mikkels'],
    ['Jonas', "Jonas'"],
    ['Max', "Max'"],
  ])('of %s is %s', (name, expected) => {
    expect(possessive(name)).toBe(expected);
  });
});

import {
  RoomSnapshotSchema,
  type ClientEvent,
  type Player,
  type RoomSnapshot,
} from '@foto-roulette/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QRCodeSVG } from 'qrcode.react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext, useRoomState } from '../../app/session';
import { MOCK_PLAYER_TOKEN, mockSnapshot, type MockViewer } from '../../mocks/fixtures';
import { createMockNetwork } from '../../mocks/mockSocket';
import { createCredentialStore, createRoomSession } from '../../net';
import { ThemeProvider } from '../../theme';
import { FAILED_TOAST_MS, TOAST_MS } from './Invite';
import { Lobby } from './Lobby';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function lobby(viewer: MockViewer = 'host', change?: (snapshot: RoomSnapshot) => void) {
  const snapshot = mockSnapshot('LOBBY', { viewer });
  change?.(snapshot);
  return RoomSnapshotSchema.parse(snapshot);
}

function patchPlayer(snapshot: RoomSnapshot, id: string, patch: Partial<Player>) {
  Object.assign(
    snapshot.players.find((p) => p.id === id)!,
    patch,
  );
}

function onlyReady(count: number) {
  return (snapshot: RoomSnapshot) =>
    snapshot.players.forEach((player, index) => (player.photosReady = index < count));
}

function Connected({ onPickPhotos }: { onPickPhotos: () => void }) {
  const { snapshot } = useRoomState();
  return snapshot ? <Lobby snapshot={snapshot} onPickPhotos={onPickPhotos} /> : null;
}

/** The lobby on a joined session, fed through the mock socket. */
function renderLobby(snapshot = lobby()) {
  const network = createMockNetwork();
  const session = createRoomSession({
    transport: network.transport,
    credentials: createCredentialStore(),
  });
  const onPickPhotos = vi.fn();
  render(
    <ThemeProvider>
      <SessionContext value={session}>
        <Connected onPickPhotos={onPickPhotos} />
      </SessionContext>
    </ThemeProvider>,
  );
  act(() => {
    session.joinRoom({ roomCode: snapshot.roomCode, name: 'Sofie', emoji: '🦊' });
    network.latest().open();
    network.latest().receive({
      type: 'room_joined',
      role: 'player',
      playerId: snapshot.you!.playerId,
      playerToken: MOCK_PLAYER_TOKEN,
      snapshot,
    });
  });
  const socket = network.latest();
  const commands = (): ClientEvent[] => socket.sent.filter((e) => e.type !== 'join_room');
  return { socket, commands, onPickPhotos };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const startButton = () => button('Start spillet! 🎲');
const plantSwitch = () => screen.getByRole<HTMLButtonElement>('switch');
const option = (group: string, name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole<HTMLButtonElement>('button', {
    name,
  });
const card = (name: string) => screen.getByText(name).closest('li')!;

/** Clicks *Del link* and lets the sharing settle. */
const clickShare = () =>
  act(() => {
    fireEvent.click(button('Del link'));
    return new Promise<void>((resolve) => queueMicrotask(resolve));
  });

describe('invite', () => {
  const url = () => `${window.location.origin}/r/K7P4`;

  it('shows the room code and a QR code of the join URL', () => {
    renderLobby();

    expect(screen.getByText('K7P4')).toBeTruthy();
    const qr = screen.getByTitle('QR-kode til rum K7P4').closest('svg')!;
    const modules = (svg: Element) => svg.querySelectorAll('path')[1]!.getAttribute('d');
    const expected = render(<QRCodeSVG value={url()} level="M" marginSize={4} />);
    expect(modules(qr)).toBe(modules(expected.container.querySelector('svg')!));
  });

  it('uses the share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    renderLobby();

    await clickShare();

    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: url() }));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(/kopiere/)).toBeNull();
  });

  it('does nothing more when the share sheet is closed', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    renderLobby();

    await clickShare();

    expect(writeText).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no share sheet', undefined],
    ['sharing fails', vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError'))],
  ])('copies the link and says so when %s', async (_, share) => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    renderLobby();

    await clickShare();

    expect(writeText).toHaveBeenCalledWith(url());
    expect(screen.getByText('Linket er kopieret! 📋')).toBeTruthy();
    act(() => void vi.advanceTimersByTime(TOAST_MS));
    expect(screen.queryByText('Linket er kopieret! 📋')).toBeNull();
  });

  it('shows the link when it cannot be copied', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {});
    renderLobby();

    await clickShare();

    expect(screen.getByText(`Kunne ikke kopiere linket. Del det selv: ${url()}`)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(FAILED_TOAST_MS));
    expect(screen.queryByText(/Kunne ikke kopiere/)).toBeNull();
  });
});

describe('roster', () => {
  it('shows every player with emoji, colour and ready state', () => {
    renderLobby();

    expect(screen.getByRole('heading', { name: 'Spillere i rummet (6)' })).toBeTruthy();
    expect(screen.getByText('4 / 6 klar')).toBeTruthy();
    expect(screen.getAllByText('Klar ✅')).toHaveLength(4);
    expect(screen.getAllByText('Vælger billeder…')).toHaveLength(2);
    expect(within(card('Mads')).getByText('🐼')).toBeTruthy();
    expect(card('Mads').style.getPropertyValue('--player-fill')).not.toBe(
      card('Sofie').style.getPropertyValue('--player-fill'),
    );
  });

  const disconnected = (s: RoomSnapshot) => patchPlayer(s, 'p6', { connected: false });

  it('lets the host kick only disconnected players', () => {
    const { commands } = renderLobby(lobby('host', disconnected));

    expect(within(card('Noah')).getByText('Ikke forbundet')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Fjern/ })).toHaveLength(1);
    fireEvent.click(button('Fjern Noah'));

    expect(commands()).toEqual([{ type: 'host_kick_player', playerId: 'p6' }]);
  });

  it('offers a guest no way to kick', () => {
    renderLobby(lobby('guest', disconnected));

    expect(screen.getByText('Ikke forbundet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Fjern/ })).toBeNull();
  });
});

describe('settings', () => {
  it('shows the host the current choices', () => {
    renderLobby();

    expect(option('Antal runder', '15').getAttribute('aria-pressed')).toBe('true');
    expect(option('Antal runder', '10').getAttribute('aria-pressed')).toBe('false');
    expect(option('Svartid', '5 s').getAttribute('aria-pressed')).toBe('true');
    expect(plantSwitch().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Du er vært')).toBeTruthy();
  });

  it('sends only what the host changes', () => {
    const { commands } = renderLobby();

    fireEvent.click(option('Antal runder', '15'));
    fireEvent.click(option('Antal runder', '20'));
    fireEvent.click(option('Svartid', '10 s'));
    fireEvent.click(plantSwitch());

    expect(commands()).toEqual([
      { type: 'update_settings', settings: { roundCount: 20 } },
      { type: 'update_settings', settings: { answerSeconds: 10 } },
      { type: 'update_settings', settings: { plantMode: true } },
    ]);
  });

  it('is read-only for a guest', () => {
    const { commands } = renderLobby(
      lobby('guest', (s) => (s.settings = { roundCount: 10, answerSeconds: 7, plantMode: true })),
    );

    const controls = [
      ...['10', '15', '20'].map((name) => option('Antal runder', name)),
      ...['5 s', '7 s', '10 s'].map((name) => option('Svartid', name)),
      plantSwitch(),
    ];
    expect(controls.every((control) => control.disabled)).toBe(true);
    expect(option('Antal runder', '10').getAttribute('aria-pressed')).toBe('true');
    expect(option('Svartid', '7 s').getAttribute('aria-pressed')).toBe('true');
    expect(plantSwitch().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Kun værten kan ændre indstillingerne.')).toBeTruthy();
    expect(screen.queryByText('Du er vært')).toBeNull();
    controls.forEach((control) => fireEvent.click(control));
    expect(commands()).toEqual([]);
  });
});

describe('actions', () => {
  it('opens the big screen in a new tab', () => {
    renderLobby();

    const link = screen.getByRole('link', { name: '📺 Åbn storskærm' });
    expect(link.getAttribute('href')).toBe('/tv/K7P4');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('goes to photo picking', () => {
    const { onPickPhotos } = renderLobby();

    fireEvent.click(button('Vælg dine billeder →'));

    expect(onPickPhotos).toHaveBeenCalledOnce();
  });

  const hint = /mindst 2 spillere er klar/;

  it.each([0, 1])('keeps start disabled with a hint when %i players are ready', (count) => {
    const { commands } = renderLobby(lobby('host', onlyReady(count)));

    expect(startButton().disabled).toBe(true);
    expect(screen.getByText(hint).id).toBe(startButton().getAttribute('aria-describedby'));
    fireEvent.click(startButton());
    expect(commands()).toEqual([]);
  });

  it('lets the host start once two players are ready', () => {
    const { commands } = renderLobby(lobby('host', onlyReady(2)));

    expect(screen.queryByText(hint)).toBeNull();
    fireEvent.click(startButton());

    expect(commands()).toEqual([{ type: 'host_start_game' }]);
  });

  it('tells a guest to wait for the host', () => {
    renderLobby(lobby('guest'));

    expect(screen.queryByRole('button', { name: 'Start spillet! 🎲' })).toBeNull();
    expect(screen.getByText('Venter på, at værten starter spillet…')).toBeTruthy();
  });

  it('follows a new snapshot, including a handover of the host role', () => {
    const { socket } = renderLobby(lobby('guest'));

    act(() =>
      socket.receive({
        type: 'room_snapshot',
        snapshot: lobby('guest', (s) => {
          patchPlayer(s, 'p1', { isHost: false });
          patchPlayer(s, 'p2', { isHost: true });
        }),
      }),
    );

    expect(startButton().disabled).toBe(false);
    expect(option('Antal runder', '10').disabled).toBe(false);
  });

  it('shows a server error until the next command', () => {
    const { socket } = renderLobby();

    act(() => socket.receive({ type: 'error', code: 'not_enough_photos', message: 'x' }));
    expect(screen.getByRole('alert').textContent).toBe('Der er ikke billeder nok endnu.');
    fireEvent.click(startButton());

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disables commands while the connection is lost', () => {
    const { socket } = renderLobby(
      lobby('host', (s) => patchPlayer(s, 'p6', { connected: false })),
    );

    act(() => socket.drop());

    expect(startButton().disabled).toBe(true);
    expect(option('Antal runder', '10').disabled).toBe(true);
    expect(plantSwitch().disabled).toBe(true);
    expect(button('Fjern Noah').disabled).toBe(true);
  });
});

describe('round count warning', () => {
  const warning = /ikke billeder nok til 15 runder/;

  it.each([
    ['there is no game progress', null],
    ['the count holds', { roundNumber: 0, roundCount: 15, roundCountAdjusted: false }],
  ])('is hidden when %s', (_, game) => {
    renderLobby(lobby('host', (s) => (s.game = game)));

    expect(screen.queryByText(warning)).toBeNull();
  });

  it.each<MockViewer>(['host', 'guest'])('is shown to the %s when adjusted', (viewer) => {
    renderLobby(
      lobby(viewer, (s) => (s.game = { roundNumber: 0, roundCount: 12, roundCountAdjusted: true })),
    );

    expect(screen.getByText(warning).textContent).toContain('sat ned til 12');
  });
});

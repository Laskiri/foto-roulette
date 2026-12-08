import { RoomSnapshotSchema, type RoomSnapshot, type ServerEvent } from '@foto-roulette/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionContext, useRoomState } from '../../app/session';
import { MOCK_PLAYER_TOKEN, MOCK_ROUND_TOKEN, mockSnapshot } from '../../mocks/fixtures';
import { createMockNetwork } from '../../mocks/mockSocket';
import { createRoomSession, type RoomSession } from '../../net';
import { ThemeProvider } from '../../theme';
import { Round } from './Round';

const NOW = 1_800_000_000_000;
const decode = vi.fn<() => Promise<void>>();
let sessions: RoomSession[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  decode.mockReset().mockResolvedValue(undefined);
  // jsdom loads no images.
  HTMLImageElement.prototype.decode = decode;
});

afterEach(() => {
  sessions.forEach((session) => session.dispose());
  sessions = [];
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
});

type Phase = 'ROUND_PREPARE' | 'ROUND_ACTIVE';

function snapshotOf(phase: Phase, change: (snapshot: RoomSnapshot) => void = () => {}) {
  const snapshot = mockSnapshot(phase, { now: NOW });
  change(snapshot);
  return RoomSnapshotSchema.parse(snapshot);
}

function withPlayers(count: number) {
  return snapshotOf('ROUND_ACTIVE', (snapshot) => {
    const first = snapshot.players[0]!;
    snapshot.players = Array.from({ length: count }, (_, i) => ({
      ...first,
      id: `p${i + 1}`,
      name: `Spiller ${i + 1}`,
      colorIndex: i,
      isHost: i === 0,
    }));
  });
}

function Connected({ isOwnPhoto }: { isOwnPhoto: boolean }) {
  const { snapshot } = useRoomState();
  return snapshot && <Round snapshot={snapshot} isOwnPhoto={isOwnPhoto} />;
}

/** Renders the screen from a real room session that has joined with `snapshot`. */
async function renderRound(snapshot: RoomSnapshot, { isOwnPhoto = false } = {}) {
  const network = createMockNetwork();
  const session = createRoomSession({
    transport: network.transport,
    credentials: { load: () => null, save: () => {}, clear: () => {} },
  });
  sessions.push(session);

  const receive = (event: ServerEvent) => act(() => network.latest().receive(event));
  const join = async (joined: RoomSnapshot) => {
    await act(async () => {
      network.latest().open();
      network.latest().receive({
        type: 'room_joined',
        role: 'player',
        playerId: 'p1',
        playerToken: MOCK_PLAYER_TOKEN,
        snapshot: joined,
      });
      await Promise.resolve();
    });
  };

  session.joinRoom({ roomCode: snapshot.roomCode, name: 'Sofie', emoji: '🦊' });
  const view = render(
    <ThemeProvider>
      <SessionContext value={session}>
        <Connected isOwnPhoto={isOwnPhoto} />
      </SessionContext>
    </ThemeProvider>,
  );
  await join(snapshot);

  return {
    ...view,
    receive,
    sent: (type: string) =>
      network.sockets.flatMap((socket) => socket.sent).filter((event) => event.type === type),
    drop: () => act(() => network.latest().drop()),
    async reconnect(joined: RoomSnapshot) {
      // Past the longest backoff, so the next socket exists.
      await act(() => vi.advanceTimersByTimeAsync(500));
      await join(joined);
    },
    advance: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
  };
}

const answer = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const answers = () => within(screen.getByRole('list')).getAllByRole<HTMLButtonElement>('button');
const clock = () => screen.getByRole('timer');
const urgency = () => clock().closest('[data-urgency]')?.getAttribute('data-urgency');
const message = () => document.querySelector('.round-message')?.textContent;

describe('HUD', () => {
  it('shows the round, the time and how many have guessed', async () => {
    await renderRound(snapshotOf('ROUND_ACTIVE'));

    expect(screen.getByText('Runde 7 / 15')).toBeTruthy();
    expect(screen.getByText('2 / 5 har gættet')).toBeTruthy();
    expect(clock().textContent).toBe('5s');
  });

  it('follows guess progress and its eligible count', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));

    view.receive({
      type: 'guess_progress',
      roundToken: MOCK_ROUND_TOKEN,
      guessedPlayerIds: ['p2', 'p4', 'p5'],
      eligibleCount: 6,
    });

    expect(screen.getByText('3 / 6 har gættet')).toBeTruthy();
  });

  it('counts down and shifts colour as time runs out', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));
    expect(urgency()).toBe('calm');

    await view.advance(2500);
    expect(clock().textContent).toBe('3s');
    expect(urgency()).toBe('warning');

    await view.advance(1500);
    expect(clock().textContent).toBe('1s');
    expect(urgency()).toBe('urgent');

    await view.advance(5000);
    expect(clock().textContent).toBe('0s');
    expect(message()).toBe('Tiden løb ud! ⏱️');
    expect(answers().every((button) => button.disabled)).toBe(true);
  });

  it('measures the time left on the server clock', async () => {
    // The server is 100 s ahead of this device, and the round is 3 s old.
    const snapshot = snapshotOf('ROUND_ACTIVE', (s) => {
      s.serverTs = NOW + 100_000;
      s.round!.roundStartTs = NOW + 97_000;
      s.round!.roundEndTs = NOW + 102_000;
    });

    await renderRound(snapshot);

    expect(clock().textContent).toBe('2s');
  });
});

describe('ROUND_PREPARE to ROUND_ACTIVE', () => {
  it('shows the time left at once when the round starts mid-way', async () => {
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));
    await view.advance(10_000);

    // The server started the round 2 s ago.
    view.receive({
      type: 'round_active',
      roundToken: MOCK_ROUND_TOKEN,
      roundStartTs: NOW + 8000,
      roundEndTs: NOW + 13_000,
      eligibleCount: 5,
    });

    expect(clock().textContent).toBe('3s');
  });

  it('survives an end before the start', async () => {
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));

    view.receive({
      type: 'round_active',
      roundToken: MOCK_ROUND_TOKEN,
      roundStartTs: NOW + 5000,
      roundEndTs: NOW + 4000,
      eligibleCount: 5,
    });

    expect(clock().textContent).toBe('0s');
  });
});

describe('ROUND_PREPARE', () => {
  it('shows the overlay while loading the round photo', async () => {
    decode.mockReturnValue(new Promise(() => {}));

    const view = await renderRound(snapshotOf('ROUND_PREPARE'));

    expect(screen.getByRole('heading', { name: 'Gør jer klar…' })).toBeTruthy();
    expect(screen.getByAltText('Rundens billede').getAttribute('src')).toBe(
      `/api/rooms/K7P4/photo/${MOCK_ROUND_TOKEN}`,
    );
    expect(view.sent('photo_ready')).toEqual([]);
  });

  it('sends photo_ready once, only after the photo is decoded', async () => {
    let finish = () => {};
    decode.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));
    expect(view.sent('photo_ready')).toEqual([]);

    await act(async () => {
      finish();
      await Promise.resolve();
    });
    await view.advance(1000);

    expect(view.sent('photo_ready')).toEqual([
      { type: 'photo_ready', roundToken: MOCK_ROUND_TOKEN },
    ]);
  });

  it('shows a Danish error when the photo fails, and retries', async () => {
    decode.mockRejectedValueOnce(new Error('EncodingError'));
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));

    expect(screen.getByRole('alert').textContent).toContain('Billedet kunne ikke hentes');
    expect(view.sent('photo_ready')).toEqual([]);
    const failed = screen.getByAltText('Rundens billede');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
      await Promise.resolve();
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByAltText('Rundens billede')).not.toBe(failed);
    expect(view.sent('photo_ready')).toHaveLength(1);
  });

  it('sends photo_ready again after a reconnect', async () => {
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));

    view.drop();
    await view.reconnect(snapshotOf('ROUND_PREPARE'));

    expect(view.sent('photo_ready')).toHaveLength(2);
  });

  it('keeps the photo mounted when the round starts', async () => {
    const view = await renderRound(snapshotOf('ROUND_PREPARE'));
    const photo = screen.getByAltText('Rundens billede');

    view.receive({
      type: 'round_active',
      roundToken: MOCK_ROUND_TOKEN,
      roundStartTs: NOW,
      roundEndTs: NOW + 5000,
      eligibleCount: 5,
    });

    expect(screen.queryByText('Gør jer klar…')).toBeNull();
    expect(screen.getByAltText('Rundens billede')).toBe(photo);
  });

  it('offers a retry when the photo fails after the timer started', async () => {
    decode.mockRejectedValueOnce(new Error('EncodingError'));

    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));

    expect(screen.getByRole('button', { name: 'Prøv igen' })).toBeTruthy();
    expect(view.sent('photo_ready')).toEqual([]);
  });
});

describe('answers', () => {
  it('has a button with emoji and name in the player colour for everyone, oneself too', async () => {
    await renderRound(snapshotOf('ROUND_ACTIVE'));

    expect(answers().map((button) => button.textContent)).toEqual([
      '🦊Sofie',
      '🐼Mads',
      '🦄Freja',
      '🐙Oliver',
      '🐸Emma',
      '🦁Noah',
    ]);
    expect(answers().every((button) => !button.disabled)).toBe(true);
    expect(answer('Sofie').style.getPropertyValue('--player-fill')).toBeTruthy();
    expect(answer('Mads').style.getPropertyValue('--player-fill')).not.toBe(
      answer('Sofie').style.getPropertyValue('--player-fill'),
    );
  });

  it.each([
    [8, false],
    [9, true],
    [16, true],
  ])('lays out %i players, compact: %s', async (count, compact) => {
    await renderRound(withPlayers(count));

    expect(answers()).toHaveLength(count);
    expect(screen.getByRole('list').classList.contains('round-answers-compact')).toBe(compact);
  });

  it('sends one guess and locks it when accepted', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));

    fireEvent.click(answer('Freja'));
    fireEvent.click(answer('Mads'));

    expect(view.sent('guess')).toEqual([
      { type: 'guess', roundToken: MOCK_ROUND_TOKEN, guessedPlayerId: 'p3' },
    ]);
    expect(message()).toBe('Sender dit gæt…');

    view.receive({ type: 'guess_accepted', roundToken: MOCK_ROUND_TOKEN, guessedPlayerId: 'p3' });

    expect(message()).toBe('Gæt låst! 🤞');
    expect(answer('Freja').getAttribute('aria-pressed')).toBe('true');
    expect(answers().every((button) => button.disabled)).toBe(true);
  });

  it('sends only one guess for two taps in the same event turn', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));

    act(() => {
      fireEvent.click(answer('Freja'));
      fireEvent.click(answer('Mads'));
    });

    expect(view.sent('guess')).toEqual([
      { type: 'guess', roundToken: MOCK_ROUND_TOKEN, guessedPlayerId: 'p3' },
    ]);
  });

  it('lets the player retry a rejected guess', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));
    fireEvent.click(answer('Freja'));

    view.receive({ type: 'error', code: 'internal_error', message: 'boom' });

    expect(message()).toBe('Serverfejl. Prøv igen om lidt.');
    fireEvent.click(answer('Mads'));
    expect(view.sent('guess')).toHaveLength(2);
    expect(message()).toBe('Sender dit gæt…');
  });

  it('restores a placed guess from the snapshot after a reconnect', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));
    fireEvent.click(answer('Freja'));

    view.drop();
    await view.reconnect(snapshotOf('ROUND_ACTIVE', (s) => (s.round!.yourGuess = 'p3')));

    expect(message()).toBe('Gæt låst! 🤞');
    expect(answer('Freja').getAttribute('aria-pressed')).toBe('true');
    expect(answers().every((button) => button.disabled)).toBe(true);
  });

  it('reopens the grid when a guess was lost with the connection', async () => {
    const view = await renderRound(snapshotOf('ROUND_ACTIVE'));
    fireEvent.click(answer('Freja'));

    view.drop();
    expect(answers().every((button) => button.disabled)).toBe(true);
    await view.reconnect(snapshotOf('ROUND_ACTIVE'));

    expect(answers().every((button) => !button.disabled)).toBe(true);
    expect(answer('Freja').getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the own photo state instead of the grid', async () => {
    await renderRound(snapshotOf('ROUND_ACTIVE'), { isOwnPhoto: true });

    expect(screen.getByText('Det er dit billede! 🤫')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('2 / 5 har gættet')).toBeTruthy();
    expect(screen.getByAltText('Rundens billede')).toBeTruthy();
  });
});

import {
  RoomSnapshotSchema,
  type PlayerRoundResult,
  type Reveal as RevealState,
  type RoomSnapshot,
} from '@foto-roulette/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../app/session';
import type { RoomSession } from '../../net';
import { mockSnapshot, type MockViewer } from '../../mocks/fixtures';
import { Reveal } from './Reveal';

const NOW = 1_700_000_000_000;

/**
 * The mock room in ROUND_REVEAL, with p3 renamed to Mikkel as in the issue copy. p3 owns the photo
 * unless `change` says otherwise.
 */
function build(viewer: MockViewer, change: (snapshot: RoomSnapshot) => RoomSnapshot = (s) => s) {
  const base = mockSnapshot('ROUND_REVEAL', { viewer, now: NOW });
  const named: RoomSnapshot = {
    ...base,
    players: base.players.map((p) => (p.id === 'p3' ? { ...p, name: 'Mikkel', emoji: '🦊' } : p)),
  };
  const snapshot = change(named);
  // Every test snapshot must be valid for the shared schema, as the mock fixtures are.
  expect(RoomSnapshotSchema.parse(snapshot)).toEqual(snapshot);
  return snapshot;
}

function withReveal(patch: Partial<RevealState>) {
  return (s: RoomSnapshot): RoomSnapshot => ({ ...s, reveal: { ...s.reveal!, ...patch } });
}

function renderReveal(snapshot: RoomSnapshot) {
  const send = vi.fn(() => true);
  const session = { send } as unknown as RoomSession;
  render(
    <SessionContext.Provider value={session}>
      <Reveal snapshot={snapshot} />
    </SessionContext.Provider>,
  );
  return { send };
}

const correctPoints = { base: 500, speed: 270, streak: 100, bluff: 0, total: 870 };

/** Mads (p2) guessed Mikkel (p3) correctly and fast. */
const madsCorrect: PlayerRoundResult[] = [
  {
    playerId: 'p2',
    outcome: 'correct',
    guessedPlayerId: 'p3',
    reactionMs: 1600,
    points: correctPoints,
  },
  {
    playerId: 'p1',
    outcome: 'wrong',
    guessedPlayerId: 'p2',
    reactionMs: 2000,
    points: { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 },
  },
  {
    playerId: 'p4',
    outcome: 'timeout',
    guessedPlayerId: null,
    reactionMs: null,
    points: { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 },
  },
];

afterEach(() => {
  vi.useRealTimers();
});

describe('banner and badge', () => {
  it('names the owner and their emoji', () => {
    renderReveal(build('guest'));

    expect(
      screen.getByRole('heading', { level: 2, name: 'Det var Mikkels billede! 🦊' }),
    ).toBeTruthy();
  });

  it('shows the planted badge only when the photo was planted', () => {
    const { unmount } = render(
      <SessionContext.Provider value={{ send: vi.fn() } as unknown as RoomSession}>
        <Reveal snapshot={build('guest', withReveal({ isPlanted: true }))} />
      </SessionContext.Provider>,
    );
    expect(screen.getByText('🌱 PLANTET FOTO!')).toBeTruthy();
    unmount();

    renderReveal(build('guest', withReveal({ isPlanted: false })));
    expect(screen.queryByText('🌱 PLANTET FOTO!')).toBeNull();
  });
});

describe('result card', () => {
  it('shows the correct state with points and breakdown', () => {
    renderReveal(build('guest', withReveal({ results: madsCorrect })));

    expect(screen.getByRole('heading', { level: 3, name: 'Rigtigt! +870 point 🎯' })).toBeTruthy();
    expect(screen.getByText('Du gættede Mikkel på 1,6 sekunder!')).toBeTruthy();
    expect(byFullText('+500 Basis')).toBeTruthy();
    expect(byFullText('+270 Hurtighed')).toBeTruthy();
    expect(byFullText('+100 Stribe')).toBeTruthy();
  });

  it('shows the wrong state with zero points and no breakdown', () => {
    const wrong: PlayerRoundResult[] = [
      { playerId: 'p2', outcome: 'wrong', guessedPlayerId: 'p1', reactionMs: 2100, points: zero() },
    ];
    renderReveal(build('guest', withReveal({ results: wrong })));

    expect(screen.getByRole('heading', { level: 3, name: 'Øv! 0 point 😅' })).toBeTruthy();
    expect(screen.queryByText(/Basis/)).toBeNull();
    expect(screen.queryByText(/Hurtighed/)).toBeNull();
  });

  it('shows the timeout state', () => {
    const timedOut: PlayerRoundResult[] = [
      {
        playerId: 'p2',
        outcome: 'timeout',
        guessedPlayerId: null,
        reactionMs: null,
        points: zero(),
      },
    ];
    renderReveal(build('guest', withReveal({ results: timedOut })));

    expect(screen.getByRole('heading', { level: 3, name: 'Tiden løb ud! ⏱️' })).toBeTruthy();
  });

  it('shows the owner state: how many they fooled, with the bluff bonus when earned', () => {
    // Mads owns the photo. Three of five guessers missed, which is 60 %, enough for the bonus.
    const results: PlayerRoundResult[] = [
      { playerId: 'p1', outcome: 'wrong', guessedPlayerId: 'p4', reactionMs: 900, points: zero() },
      {
        playerId: 'p3',
        outcome: 'correct',
        guessedPlayerId: 'p2',
        reactionMs: 1100,
        points: correctPoints,
      },
      { playerId: 'p4', outcome: 'wrong', guessedPlayerId: 'p1', reactionMs: 1300, points: zero() },
      {
        playerId: 'p5',
        outcome: 'timeout',
        guessedPlayerId: null,
        reactionMs: null,
        points: zero(),
      },
      {
        playerId: 'p6',
        outcome: 'correct',
        guessedPlayerId: 'p2',
        reactionMs: 1500,
        points: correctPoints,
      },
    ];
    renderReveal(build('guest', withReveal({ ownerPlayerId: 'p2', isPlanted: true, results })));

    expect(screen.getByRole('heading', { level: 3, name: 'Du narrede 3 af 5 🎭' })).toBeTruthy();
    expect(byFullText('+250 Bluff-bonus')).toBeTruthy();
    expect(screen.queryByText(/Rigtigt!/)).toBeNull();
  });

  it('omits the bluff bonus when the photo was not planted', () => {
    const results: PlayerRoundResult[] = [
      { playerId: 'p1', outcome: 'wrong', guessedPlayerId: 'p4', reactionMs: 900, points: zero() },
      { playerId: 'p3', outcome: 'wrong', guessedPlayerId: 'p1', reactionMs: 900, points: zero() },
    ];
    renderReveal(build('guest', withReveal({ ownerPlayerId: 'p2', isPlanted: false, results })));

    expect(screen.getByRole('heading', { level: 3, name: 'Du narrede 2 af 2 🎭' })).toBeTruthy();
    expect(screen.queryByText(/Bluff-bonus/)).toBeNull();
  });

  it('shows the owner state when nobody guessed', () => {
    renderReveal(build('guest', withReveal({ ownerPlayerId: 'p2', results: [] })));

    expect(
      screen.getByRole('heading', { level: 3, name: 'Ingen gættede på dit billede' }),
    ).toBeTruthy();
  });

  it('shows no personal card to a TV', () => {
    renderReveal(build('tv'));

    expect(screen.queryByText(/Rigtigt!|Øv!|Tiden løb ud!|Du narrede/)).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Afsløring' })).toBeTruthy();
  });
});

describe('vote chips', () => {
  it('shows who guessed whom in the guessed player colour, most votes first', () => {
    const results: PlayerRoundResult[] = [
      { playerId: 'p1', outcome: 'wrong', guessedPlayerId: 'p2', reactionMs: 900, points: zero() },
      {
        playerId: 'p2',
        outcome: 'correct',
        guessedPlayerId: 'p3',
        reactionMs: 1600,
        points: correctPoints,
      },
      { playerId: 'p4', outcome: 'wrong', guessedPlayerId: 'p2', reactionMs: 1300, points: zero() },
      {
        playerId: 'p5',
        outcome: 'timeout',
        guessedPlayerId: null,
        reactionMs: null,
        points: zero(),
      },
      {
        playerId: 'p6',
        outcome: 'correct',
        guessedPlayerId: 'p3',
        reactionMs: 1500,
        points: correctPoints,
      },
    ];
    renderReveal(build('guest', withReveal({ results })));

    const chips = screen.getByRole('list', { name: 'Hvem gættede på hvem' });
    const items = within(chips).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '🐼 Mads (2)Sofie, Oliver',
      '🦊 Mikkel (2)Mads, Noah',
    ]);
    expect(screen.getByText('40% gættede rigtigt')).toBeTruthy();
    // Names sit on a pill filled with the player colour, never in that colour as text.
    const pill = screen.getByText('🦊 Mikkel (2)');
    expect(pill.style.getPropertyValue('--player-fill')).not.toBe('');
    expect(pill.style.color).toBe('');
  });

  it('says so when nobody guessed', () => {
    renderReveal(build('guest', withReveal({ results: [] })));

    expect(screen.getByText('Ingen nåede at gætte')).toBeTruthy();
  });
});

describe('host bar', () => {
  it('shows pause, next and the countdown to the host', () => {
    renderReveal(build('host'));

    expect(screen.getByRole('button', { name: '⏸ Pause' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Næste →' })).toBeTruthy();
    expect(screen.getByText('Auto-videre om 8 sek')).toBeTruthy();
  });

  it('sends host_pause, then host_next, through the session', () => {
    const { send } = renderReveal(build('host'));

    fireEvent.click(screen.getByRole('button', { name: '⏸ Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Næste →' }));

    expect(send.mock.calls).toEqual([[{ type: 'host_pause' }], [{ type: 'host_next' }]]);
  });

  it('shows resume and no countdown while paused, and sends host_resume', () => {
    const { send } = renderReveal(
      build('host', withReveal({ autoAdvance: { paused: true, autoAdvanceAt: null } })),
    );

    expect(screen.queryByText(/Auto-videre/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fortsæt' }));

    expect(send).toHaveBeenCalledWith({ type: 'host_resume' });
  });

  it('counts down in whole seconds', () => {
    vi.useFakeTimers({ now: NOW });
    renderReveal(
      build('host', withReveal({ autoAdvance: { paused: false, autoAdvanceAt: NOW + 3000 } })),
    );
    expect(screen.getByText('Auto-videre om 3 sek')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Auto-videre om 2 sek')).toBeTruthy();
  });

  it('is shown on a TV with host controls, and hidden from other players', () => {
    const { unmount } = render(
      <SessionContext.Provider value={{ send: vi.fn() } as unknown as RoomSession}>
        <Reveal snapshot={build('host-tv')} />
      </SessionContext.Provider>,
    );
    expect(screen.getByRole('region', { name: 'Værtstyring' })).toBeTruthy();
    unmount();

    renderReveal(build('guest'));
    expect(screen.queryByRole('region', { name: 'Værtstyring' })).toBeNull();
  });
});

function zero() {
  return { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 };
}

/** The text of a whole element, so a value in its own `<span>` still matches its label. */
function byFullText(text: string) {
  return screen.getByText((_, element) => element?.textContent === text);
}

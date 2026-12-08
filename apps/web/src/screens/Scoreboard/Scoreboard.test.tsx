import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RoomSnapshotSchema, type RoomSnapshot, type ScoreboardEntry } from '@foto-roulette/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../app/session';
import { mockSnapshot, type MockViewer } from '../../mocks/fixtures';
import { createMockSession } from '../../mocks/harness';
import type { RoomSession } from '../../net';
import { Scoreboard } from './Scoreboard';

/** A scoreboard snapshot for `viewer`, validated with the shared schema like every mock. */
function snapshotWith(
  viewer: MockViewer,
  change: (entries: ScoreboardEntry[]) => ScoreboardEntry[] = (entries) => entries,
  scoreboardPatch: Partial<NonNullable<RoomSnapshot['scoreboard']>> = {},
): RoomSnapshot {
  const base = mockSnapshot('SCOREBOARD', { viewer });
  const scoreboard = base.scoreboard!;
  return RoomSnapshotSchema.parse({
    ...base,
    scoreboard: { ...scoreboard, ...scoreboardPatch, entries: change(scoreboard.entries) },
  });
}

function renderScoreboard(
  snapshot: RoomSnapshot,
  session: RoomSession = createMockSession('SCOREBOARD'),
) {
  const view = render(
    <SessionContext.Provider value={session}>
      <Scoreboard snapshot={snapshot} />
    </SessionContext.Provider>,
  );
  return { ...view, session };
}

const stylesheet = readFileSync(join(import.meta.dirname, 'Scoreboard.css'), 'utf8');

const rows = () => screen.getAllByRole('listitem');

describe('ranking', () => {
  it('lists players by rank with total points and round delta', () => {
    renderScoreboard(snapshotWith('host'));

    const first = rows()[0]!;
    expect(first.textContent).toContain('Sofie');
    expect(first.textContent).toContain('4.200');
    expect(first.textContent).toContain('+800');
    expect(rows().map((row) => row.querySelector('.score-name')?.textContent)).toEqual([
      'Sofie',
      'Mads',
      'Freja',
      'Oliver',
      'Emma',
      'Noah',
    ]);
  });

  it('colours each row with its player colour', () => {
    renderScoreboard(snapshotWith('host'));

    const style = rows()[1]!.getAttribute('style') ?? '';
    expect(style).toContain('--player-fill');
    expect(style).toContain('--player-text');
  });

  it('shows the streak as a 🔥 pill only for players on a streak', () => {
    renderScoreboard(snapshotWith('host'));

    expect(screen.getAllByRole('img', { name: '2 i træk' })).toHaveLength(2);
    expect(rows()[0]!.textContent).toContain('🔥 2x');
    expect(rows()[2]!.querySelector('.streak-pill')).toBeNull();
  });

  it('shows no streak pill for a single correct answer', () => {
    renderScoreboard(
      snapshotWith('host', (entries) =>
        entries.map((entry) => (entry.playerId === 'p1' ? { ...entry, streak: 1 } : entry)),
      ),
    );

    expect(rows()[0]!.querySelector('.streak-pill')).toBeNull();
    expect(screen.queryByRole('img', { name: '1 i træk' })).toBeNull();
  });

  it('shows rank changes from the previous ranking', () => {
    renderScoreboard(
      snapshotWith('host', (entries) =>
        entries.map((entry) => {
          if (entry.playerId === 'p3') return { ...entry, rank: 1, previousRank: 3 };
          if (entry.playerId === 'p1') return { ...entry, rank: 2, previousRank: 1 };
          if (entry.playerId === 'p2') return { ...entry, rank: 3, previousRank: 3 };
          return entry;
        }),
      ),
    );

    expect(screen.getByRole('img', { name: 'Rykket op 2 pladser' }).textContent).toBe('↑2');
    expect(screen.getByRole('img', { name: 'Rykket ned 1 plads' }).textContent).toBe('↓1');
    expect(screen.getAllByRole('img', { name: 'Uændret plads' })[0]?.textContent).toBe('–');
  });

  it('shows no rank change in the first round, when there is no previous ranking', () => {
    renderScoreboard(
      snapshotWith('host', (entries) => entries.map((entry) => ({ ...entry, previousRank: null }))),
    );

    expect(screen.queryByRole('img', { name: /plads|Uændret/ })).toBeNull();
    expect(document.querySelector('.score-arrow--up, .score-arrow--down')).toBeNull();
  });

  it('shows the round number', () => {
    renderScoreboard(snapshotWith('host'));

    expect(screen.getByText('Runde 7 / 15')).toBeTruthy();
  });

  it('shows a waiting text when the snapshot has no scoreboard yet', () => {
    renderScoreboard({ ...snapshotWith('host'), scoreboard: null });

    expect(screen.getByText('Venter på resultaterne…')).toBeTruthy();
  });
});

describe('host bar', () => {
  it('is shown to the host and to a TV with host controls', () => {
    const { unmount } = renderScoreboard(snapshotWith('host'));
    expect(screen.getByRole('button', { name: '⏸ Pause' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Næste runde →' })).toBeTruthy();
    unmount();

    renderScoreboard(snapshotWith('host-tv'));
    expect(screen.getByRole('button', { name: 'Næste runde →' })).toBeTruthy();
  });

  it.each(['guest', 'tv'] as const)('is hidden from %s viewers', (viewer) => {
    renderScoreboard(snapshotWith(viewer));

    expect(screen.queryByRole('button', { name: 'Næste runde →' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Pause|Fortsæt/ })).toBeNull();
  });

  it('pauses and moves on through the typed client API', () => {
    const session = createMockSession('SCOREBOARD');
    const send = vi.spyOn(session, 'send');
    renderScoreboard(snapshotWith('host'), session);

    fireEvent.click(screen.getByRole('button', { name: '⏸ Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Næste runde →' }));

    expect(send.mock.calls).toEqual([[{ type: 'host_pause' }], [{ type: 'host_next' }]]);
  });

  it('shows the auto-advance countdown while running', () => {
    renderScoreboard(snapshotWith('host'));

    expect(screen.getByText('Næste runde om 6 s')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '▶ Fortsæt' })).toBeNull();
  });

  it('offers to resume, with no countdown, while paused', () => {
    const session = createMockSession('SCOREBOARD');
    const send = vi.spyOn(session, 'send');
    renderScoreboard(
      snapshotWith('host', undefined, {
        autoAdvance: { paused: true, autoAdvanceAt: null },
      }),
      session,
    );

    expect(screen.getByText('På pause')).toBeTruthy();
    expect(screen.queryByText(/Næste runde om/)).toBeNull();
    expect(screen.queryByRole('button', { name: '⏸ Pause' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '▶ Fortsæt' }));
    expect(send).toHaveBeenLastCalledWith({ type: 'host_resume' });
  });
});

describe('countdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts from fresh server time when a pause ends', () => {
    const start = 1_000_000;
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(start);
    const session = createMockSession('SCOREBOARD');
    const { rerender } = renderScoreboard(snapshotWith('host'), session);
    expect(screen.getByText('Næste runde om 6 s')).toBeTruthy();

    // Paused: no countdown, and time passes.
    const paused = (at: number | null) => (
      <SessionContext.Provider value={session}>
        <Scoreboard
          snapshot={snapshotWith('host', undefined, {
            autoAdvance: { paused: at === null, autoAdvanceAt: at },
          })}
        />
      </SessionContext.Provider>
    );
    rerender(paused(null));
    expect(screen.getByText('På pause')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    // Resumed with a fresh deadline of six seconds from now. The countdown must read 6 at once,
    // not the 16 a clock frozen at the pause would show.
    rerender(paused(start + 10_000 + 6_000));
    expect(screen.getByText('Næste runde om 6 s')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByText('Næste runde om 5 s')).toBeTruthy();
  });
});

describe('rank animation', () => {
  const swapped = (entries: ScoreboardEntry[]) =>
    entries.map((entry) => {
      if (entry.playerId === 'p1') return { ...entry, rank: 2, previousRank: 1 };
      if (entry.playerId === 'p2') return { ...entry, rank: 1, previousRank: 2 };
      return entry;
    });

  let animate: ReturnType<typeof vi.fn>;
  let reducedMotion: boolean;

  beforeEach(() => {
    reducedMotion = false;
    animate = vi.fn(() => ({ cancel: () => undefined }));
    // jsdom has neither layout nor the Web Animations API: rows are laid out by their index.
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return Array.from(this.parentElement?.children ?? []).indexOf(this) * 100;
    });
    window.matchMedia = vi.fn((query: string) => ({
      matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    delete (window as Partial<Window>).matchMedia;
  });

  it('glides players with a transform when the order changes', () => {
    const session = createMockSession('SCOREBOARD');
    const { rerender } = renderScoreboard(snapshotWith('host'), session);
    animate.mockClear();

    rerender(
      <SessionContext.Provider value={session}>
        <Scoreboard snapshot={snapshotWith('host', swapped)} />
      </SessionContext.Provider>,
    );

    expect(animate).toHaveBeenCalledTimes(2);
    const keyframes = animate.mock.calls.map((call) => call[0] as { transform: string }[]);
    expect(keyframes).toContainEqual([
      { transform: 'translateY(-100px)' },
      { transform: 'translateY(0)' },
    ]);
    expect(keyframes).toContainEqual([
      { transform: 'translateY(100px)' },
      { transform: 'translateY(0)' },
    ]);
  });

  it('does not move anything under prefers-reduced-motion', () => {
    reducedMotion = true;
    const session = createMockSession('SCOREBOARD');
    const { rerender } = renderScoreboard(snapshotWith('host'), session);

    rerender(
      <SessionContext.Provider value={session}>
        <Scoreboard snapshot={snapshotWith('host', swapped)} />
      </SessionContext.Provider>,
    );

    expect(animate).not.toHaveBeenCalled();
    expect(rows()[0]!.textContent).toContain('Mads');
  });

  it('glides a row from its previous place when the scoreboard mounts', () => {
    renderScoreboard(snapshotWith('host', swapped));

    expect(animate).toHaveBeenCalledTimes(2);
    const keyframes = animate.mock.calls.map((call) => call[0] as { transform: string }[]);
    expect(keyframes).toContainEqual([
      { transform: 'translateY(-100px)' },
      { transform: 'translateY(0)' },
    ]);
    expect(keyframes).toContainEqual([
      { transform: 'translateY(100px)' },
      { transform: 'translateY(0)' },
    ]);
  });

  it('does not glide on mount in the first round, without a previous ranking', () => {
    renderScoreboard(
      snapshotWith('host', (entries) =>
        entries.map((entry) => ({ ...entry, rank: 1, previousRank: null })),
      ),
    );

    expect(animate).not.toHaveBeenCalled();
  });

  it('does not glide on mount under prefers-reduced-motion', () => {
    reducedMotion = true;
    renderScoreboard(snapshotWith('host', swapped));

    expect(animate).not.toHaveBeenCalled();
    expect(rows()[0]!.textContent).toContain('Mads');
  });

  it('turns off the arrow animation in the stylesheet under prefers-reduced-motion', () => {
    const css = stylesheet;

    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation:\s*none/);
    expect(css).toContain('@keyframes arrow-pop');
  });
});

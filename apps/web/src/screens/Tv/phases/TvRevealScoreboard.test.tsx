import {
  AVATAR_EMOJIS,
  RoomSnapshotSchema,
  type Player,
  type Reveal,
  type RoomSnapshot,
} from '@foto-roulette/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../mocks/fixtures';
import type { ScreenProps } from '../../types';
import { TvReveal } from './TvReveal';
import { TvScoreboard } from './TvScoreboard';
import { tallyVotes } from './revealVotes';

const SIXTEEN = 16;

function player(index: number): Player {
  return {
    id: `p${index}`,
    name: `Spiller ${index}`,
    emoji: AVATAR_EMOJIS[index]!,
    colorIndex: index,
    isHost: index === 0,
    connected: true,
    photosReady: true,
    photoCount: 16,
    score: (SIXTEEN - index) * 100,
    streak: index % 3,
    maxStreak: 3,
  };
}

/** Sixteen players in a round where every candidate is guessed by exactly one voter. */
function sixteenPlayerSnapshot(phase: 'ROUND_REVEAL' | 'SCOREBOARD'): RoomSnapshot {
  const base = mockSnapshot(phase, { viewer: 'tv' });
  const players = Array.from({ length: SIXTEEN }, (_, index) => player(index));
  const results = players.slice(1).map((voter, index) => ({
    playerId: voter.id,
    outcome: 'wrong' as const,
    guessedPlayerId: `p${(index + 2) % SIXTEEN}`,
    reactionMs: 1000 + index,
    points: { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 },
  }));
  const reveal: Reveal | null =
    phase === 'ROUND_REVEAL' && base.reveal
      ? { ...base.reveal, ownerPlayerId: 'p0', results, isPlanted: true }
      : base.reveal;
  const scoreboard = base.scoreboard && {
    ...base.scoreboard,
    entries: players.map((p, index) => ({
      playerId: p.id,
      rank: index + 1,
      previousRank: index + 1,
      score: p.score,
      delta: index === 0 ? 800 : 0,
      streak: index % 3,
    })),
  };
  return RoomSnapshotSchema.parse({ ...base, players, reveal, scoreboard });
}

function props(snapshot: RoomSnapshot): ScreenProps {
  return { snapshot };
}

describe('tallyVotes', () => {
  const players = [player(0), player(1), player(2)];
  const reveal: Reveal = {
    roundNumber: 1,
    roundCount: 3,
    roundToken: 'mock-round-token-0001',
    ownerPlayerId: 'p1',
    isPlanted: false,
    results: [
      {
        playerId: 'p0',
        outcome: 'correct',
        guessedPlayerId: 'p1',
        reactionMs: 900,
        points: zero(),
      },
      { playerId: 'p2', outcome: 'wrong', guessedPlayerId: 'p0', reactionMs: 1200, points: zero() },
    ],
    autoAdvance: { paused: false, autoAdvanceAt: 1 },
  };

  it('lists the owner first, then the candidates by votes', () => {
    const { rows } = tallyVotes(reveal, players);

    expect(rows.map((row) => row.candidate.id)).toEqual(['p1', 'p0']);
    expect(rows[0]?.isOwner).toBe(true);
    expect(rows[0]?.voters.map((voter) => voter.id)).toEqual(['p0']);
  });

  it('gives the share of votes and the bar length', () => {
    const { rows } = tallyVotes(reveal, players);

    expect(rows.map((row) => row.percent)).toEqual([50, 50]);
    expect(rows.map((row) => row.barPercent)).toEqual([100, 100]);
  });

  it('counts the players who did not guess', () => {
    const timedOut: Reveal = {
      ...reveal,
      results: [{ ...reveal.results[0]!, outcome: 'timeout', guessedPlayerId: null }],
    };

    const tally = tallyVotes(timedOut, players);

    expect(tally.timeouts).toBe(1);
    expect(tally.rows.map((row) => row.votes)).toEqual([0]);
    expect(tally.rows[0]?.barPercent).toBe(0);
  });

  it('ignores guesses for players that are not in the room', () => {
    const stray: Reveal = {
      ...reveal,
      results: [{ ...reveal.results[0]!, guessedPlayerId: 'ghost' }],
    };

    expect(tallyVotes(stray, players).rows.map((row) => row.candidate.id)).toEqual(['p1']);
  });
});

describe('TvReveal', () => {
  it('flags a planted photo with the badge', () => {
    render(<TvReveal {...props(sixteenPlayerSnapshot('ROUND_REVEAL'))} />);

    expect(screen.getByText('🌱 PLANTET FOTO!')).toBeTruthy();
  });

  it('hides the planted badge for a normal photo', () => {
    const snapshot = sixteenPlayerSnapshot('ROUND_REVEAL');
    const normal = RoomSnapshotSchema.parse({
      ...snapshot,
      reveal: { ...snapshot.reveal!, isPlanted: false },
    });

    render(<TvReveal {...props(normal)} />);

    expect(screen.queryByText('🌱 PLANTET FOTO!')).toBeNull();
  });

  it('draws one bar per candidate with 16 players, and drops the names to fit', () => {
    const { container } = render(<TvReveal {...props(sixteenPlayerSnapshot('ROUND_REVEAL'))} />);

    const chart = screen.getByRole('region', { name: 'Stemmefordeling' });
    const bars = within(chart).getAllByRole('listitem');
    // Fifteen voters, each guessing another player, and the owner is among the candidates.
    expect(bars).toHaveLength(SIXTEEN - 1);
    expect(bars[0]?.textContent).toContain('Rigtig ejer');
    expect(container.querySelector('.tv-vote-list')?.getAttribute('data-dense')).toBe('true');
  });

  it('keeps the voter names in a small chart', () => {
    const snapshot = sixteenPlayerSnapshot('ROUND_REVEAL');
    const small = RoomSnapshotSchema.parse({
      ...snapshot,
      players: snapshot.players.slice(0, 4),
      reveal: {
        ...snapshot.reveal!,
        results: snapshot.reveal!.results.slice(0, 3),
      },
    });

    const { container } = render(<TvReveal {...props(small)} />);

    expect(container.querySelector('.tv-vote-list')?.getAttribute('data-dense')).toBeNull();
    expect(screen.getAllByText('Gættede:').length).toBeGreaterThan(0);
  });
});

describe('TvScoreboard', () => {
  it('shows the top ten of sixteen players, in rank order', () => {
    render(<TvScoreboard {...props(sixteenPlayerSnapshot('SCOREBOARD'))} />);

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(10);
    expect(rows[0]?.textContent).toContain('Spiller 0');
    expect(rows[9]?.textContent).toContain('Spiller 9');
  });

  it('gives each row its gain and streak', () => {
    render(<TvScoreboard {...props(sixteenPlayerSnapshot('SCOREBOARD'))} />);

    const [leader, second, third] = screen.getAllByRole('listitem');
    expect(leader?.textContent).toContain('+800');
    expect(leader?.textContent).not.toContain('🔥');
    expect(second?.textContent).not.toContain('+');
    expect(third?.textContent).toContain('🔥 2');
  });

  it('sizes the bars to the leader', () => {
    render(<TvScoreboard {...props(sixteenPlayerSnapshot('SCOREBOARD'))} />);

    const [leader, second] = screen.getAllByRole<HTMLElement>('listitem');
    expect(leader?.style.getPropertyValue('--value')).toBe('100%');
    expect(second?.style.getPropertyValue('--value')).toBe(`${(1500 / 1600) * 100}%`);
  });
});

function zero() {
  return { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 };
}

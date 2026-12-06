import type { ScoreboardEntry } from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import { formatPoints, rankChange, secondsUntil, sortByRank } from './ranking';

const entry = (playerId: string, rank: number, previousRank: number | null): ScoreboardEntry => ({
  playerId,
  rank,
  previousRank,
  score: 0,
  delta: 0,
  streak: 0,
});

describe('rankChange', () => {
  it('is positive when the player moved up', () => {
    expect(rankChange(entry('a', 1, 3))).toBe(2);
  });

  it('is negative when the player moved down', () => {
    expect(rankChange(entry('a', 4, 3))).toBe(-1);
  });

  it('is zero when the place is kept', () => {
    expect(rankChange(entry('a', 2, 2))).toBe(0);
  });

  it('is null without a previous ranking', () => {
    expect(rankChange(entry('a', 2, null))).toBeNull();
  });
});

describe('sortByRank', () => {
  it('orders by rank without mutating the input', () => {
    const input = [entry('b', 2, 2), entry('a', 1, 1)];

    expect(sortByRank(input).map((e) => e.playerId)).toEqual(['a', 'b']);
    expect(input[0]?.playerId).toBe('b');
  });
});

describe('formatPoints', () => {
  it('groups thousands with a dot, as in Danish', () => {
    expect(formatPoints(5420)).toBe('5.420');
    expect(formatPoints(0)).toBe('0');
  });
});

describe('secondsUntil', () => {
  it('rounds up and never goes below zero', () => {
    expect(secondsUntil(10_000, 4_000)).toBe(6);
    expect(secondsUntil(10_000, 9_500)).toBe(1);
    expect(secondsUntil(10_000, 12_000)).toBe(0);
  });
});

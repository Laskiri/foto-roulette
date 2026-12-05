import { describe, expect, it } from 'vitest';
import { PointsBreakdownSchema, type GuessOutcome } from './events.js';
import { scoreGuess, scorePhotoOwner, speedBonus, streakBonus } from './index.js';
import { ANSWER_SECONDS_OPTIONS } from './room.js';

const START = 1_800_000_000_000;

function correctAt(elapsedMs: number, streak = 0, maxStreak = streak) {
  return scoreGuess({
    outcome: 'correct',
    roundStartTs: START,
    guessTs: START + elapsedMs,
    answerSeconds: 5,
    streak,
    maxStreak,
  });
}

describe('speedBonus', () => {
  it.each(ANSWER_SECONDS_OPTIONS)('decays linearly over %i seconds', (answerSeconds) => {
    const windowMs = answerSeconds * 1000;
    expect(speedBonus(START, START, answerSeconds)).toBe(500);
    expect(speedBonus(START, START + windowMs / 2, answerSeconds)).toBe(250);
    expect(speedBonus(START, START + windowMs, answerSeconds)).toBe(0);
  });

  it('clamps times outside the answer window', () => {
    expect(speedBonus(START, START - 1000, 5)).toBe(500);
    expect(speedBonus(START, START + 60_000, 5)).toBe(0);
  });

  it('rounds to the nearest integer, halves up', () => {
    expect(speedBonus(START, START + 4, 5)).toBe(500); // 499.6
    expect(speedBonus(START, START + 5, 5)).toBe(500); // 499.5
    expect(speedBonus(START, START + 6, 5)).toBe(499); // 499.4
    expect(speedBonus(START, START + 1000, 7)).toBe(429); // 428.57…
  });
});

describe('streakBonus', () => {
  it.each([
    [0, 0],
    [1, 0],
    [2, 100],
    [3, 200],
    [4, 300],
    [5, 400],
    [6, 400],
    [20, 400],
  ])('is %i -> %i', (streak, bonus) => {
    expect(streakBonus(streak)).toBe(bonus);
  });
});

describe('scoreGuess', () => {
  it('scores an instant correct guess', () => {
    expect(correctAt(0)).toEqual({
      points: { base: 500, speed: 500, streak: 0, bluff: 0, total: 1000 },
      streak: 1,
      maxStreak: 1,
    });
  });

  it('scores a mid-way correct guess', () => {
    expect(correctAt(2500).points).toEqual({
      base: 500,
      speed: 250,
      streak: 0,
      bluff: 0,
      total: 750,
    });
  });

  it('gives only the base at the full timeout', () => {
    expect(correctAt(5000).points).toEqual({
      base: 500,
      speed: 0,
      streak: 0,
      bluff: 0,
      total: 500,
    });
  });

  it('builds the streak bonus over six correct guesses and caps it', () => {
    let state = { streak: 0, maxStreak: 0 };
    const bonuses: number[] = [];
    for (let round = 0; round < 6; round++) {
      const score = correctAt(5000, state.streak, state.maxStreak);
      expect(score.points.total).toBe(500 + score.points.streak);
      bonuses.push(score.points.streak);
      state = score;
    }
    expect(bonuses).toEqual([0, 100, 200, 300, 400, 400]);
    expect(state).toMatchObject({ streak: 6, maxStreak: 6 });
  });

  it('keeps a longer earlier streak as the maximum', () => {
    expect(correctAt(0, 1, 7)).toMatchObject({ streak: 2, maxStreak: 7 });
  });

  it.each(['wrong', 'timeout'] as const)('gives nothing and resets the streak on %s', (outcome) => {
    const score = scoreGuess({ outcome, streak: 4, maxStreak: 6 });
    expect(score).toEqual({
      points: { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 },
      streak: 0,
      maxStreak: 6,
    });
  });

  it('returns a breakdown that satisfies the event contract', () => {
    expect(PointsBreakdownSchema.parse(correctAt(1234, 3).points)).toEqual(
      correctAt(1234, 3).points,
    );
  });
});

describe('scorePhotoOwner', () => {
  function guessers(missed: number, total: number, miss: GuessOutcome = 'wrong') {
    return Array.from({ length: total }, (_, i) => ({
      playerId: `guesser-${i}`,
      outcome: i < missed ? miss : ('correct' as const),
    }));
  }

  function bluffFor(results: ReturnType<typeof guessers>, isPlanted = true) {
    return scorePhotoOwner({
      isPlanted,
      ownerPlayerId: 'owner',
      results,
      streak: 2,
      maxStreak: 3,
    });
  }

  it.each([
    [0, 100, 0],
    [49, 100, 0],
    [50, 100, 250],
    [100, 100, 250],
    [1, 2, 250],
    [1, 3, 0],
    [2, 3, 250],
    [7, 15, 0],
    [8, 15, 250],
  ])('with %i of %i guessers missing gives %i', (missed, total, bonus) => {
    expect(bluffFor(guessers(missed, total)).points.bluff).toBe(bonus);
  });

  it('counts a timeout as a miss', () => {
    expect(bluffFor(guessers(1, 2, 'timeout')).points.bluff).toBe(250);
  });

  it('awards the bonus without touching the owner streak', () => {
    expect(bluffFor(guessers(2, 2))).toEqual({
      points: { base: 0, speed: 0, streak: 0, bluff: 250, total: 250 },
      streak: 2,
      maxStreak: 3,
    });
  });

  it('gives nothing for a photo that was not planted', () => {
    expect(bluffFor(guessers(2, 2), false).points.total).toBe(0);
  });

  it('gives nothing without other guessers', () => {
    expect(bluffFor([]).points.total).toBe(0);
    expect(bluffFor([{ playerId: 'owner', outcome: 'wrong' }]).points.total).toBe(0);
  });

  it('ignores an entry for the owner', () => {
    const results = [...guessers(1, 3), { playerId: 'owner', outcome: 'wrong' as const }];
    expect(bluffFor(results).points.bluff).toBe(0);
  });
});

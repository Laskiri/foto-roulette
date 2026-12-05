import { describe, expect, it } from 'vitest';
import type { GuessOutcome, PlayerRoundResult, PointsBreakdown, Superlative } from './events.js';
import type { PlayerId } from './room.js';
import { computeSuperlatives, SUPERLATIVE_LABELS, type SuperlativeRound } from './superlatives.js';

const NO_POINTS: PointsBreakdown = { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 };

function result(
  playerId: PlayerId,
  outcome: GuessOutcome,
  reactionMs: number | null = null,
): PlayerRoundResult {
  return { playerId, outcome, guessedPlayerId: null, reactionMs, points: NO_POINTS };
}

const correct = (playerId: PlayerId, reactionMs: number | null = 500): PlayerRoundResult =>
  result(playerId, 'correct', reactionMs);
const wrong = (playerId: PlayerId, reactionMs: number | null = 500): PlayerRoundResult =>
  result(playerId, 'wrong', reactionMs);
const timeout = (playerId: PlayerId): PlayerRoundResult => result(playerId, 'timeout');

function round(ownerPlayerId: PlayerId, ...results: PlayerRoundResult[]): SuperlativeRound {
  return { ownerPlayerId, results };
}

function award(
  superlatives: readonly Superlative[],
  id: Superlative['id'],
): Superlative | undefined {
  return superlatives.find((s) => s.id === id);
}

describe('SUPERLATIVE_LABELS', () => {
  it('uses the exact Danish labels', () => {
    expect(SUPERLATIVE_LABELS).toEqual({
      lightning: '⚡ Lynhurtig',
      unstoppable: '\u{1F525} Ustoppelig',
      master_detective: '\u{1F575}️ Mesterdetektiv',
      most_mysterious: '\u{1F3AD} Mest mystiske',
    });
  });
});

describe('computeSuperlatives: ⚡ Lynhurtig', () => {
  it('picks the lowest average reaction over correct guesses, not the lowest total', () => {
    // A: one correct at 500 ms (avg 500). B: two correct at 400 ms (avg 400, total 800).
    const rounds = [
      round('C', correct('A', 500), correct('B', 400)),
      round('C', timeout('A'), correct('B', 400)),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'lightning')).toEqual({ id: 'lightning', playerId: 'B', value: 400 });
  });

  it('ignores reaction times of wrong guesses and timeouts', () => {
    const rounds = [round('C', wrong('A', 10), correct('B', 900))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'lightning')).toEqual({ id: 'lightning', playerId: 'B', value: 900 });
  });

  it('never awards a player with no correct guesses, however fast they were', () => {
    const rounds = [round('C', wrong('A', 1), timeout('B'))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'lightning')).toBeUndefined();
  });

  it('skips correct guesses that have no reaction time', () => {
    const rounds = [round('C', correct('A', null), correct('B', 700))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'lightning')).toEqual({ id: 'lightning', playerId: 'B', value: 700 });
  });

  it('breaks an average tie by more correct guesses', () => {
    // Both average 400 ms. B has two correct guesses, A has one.
    const rounds = [
      round('C', correct('A', 400), correct('B', 400)),
      round('C', timeout('A'), correct('B', 400)),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'lightning')?.playerId).toBe('B');
  });

  it('breaks a full tie by join order', () => {
    const rounds = [round('C', correct('A', 400), correct('B', 400))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'lightning')?.playerId).toBe('A');
    expect(award(computeSuperlatives(['B', 'A', 'C'], rounds), 'lightning')?.playerId).toBe('B');
  });
});

describe('computeSuperlatives: 🔥 Ustoppelig', () => {
  it('picks the longest run of consecutive correct guesses', () => {
    // A: correct, wrong, correct, correct, correct -> longest 3.
    // B: correct, correct, wrong, correct, correct -> longest 2.
    const rounds = [
      round('C', correct('A'), correct('B')),
      round('C', wrong('A'), correct('B')),
      round('C', correct('A'), wrong('B')),
      round('C', correct('A'), correct('B')),
      round('C', correct('A'), correct('B')),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'unstoppable')).toEqual({ id: 'unstoppable', playerId: 'A', value: 3 });
  });

  it('does not let a round the player owned break the streak', () => {
    // A is owner in round 2, so the streak continues across it: longest 2.
    const rounds = [round('B', correct('A')), round('A', correct('B')), round('B', correct('A'))];
    const got = computeSuperlatives(['A', 'B'], rounds);
    expect(award(got, 'unstoppable')).toEqual({ id: 'unstoppable', playerId: 'A', value: 2 });
  });

  it('ends a streak when the player has no result in a round', () => {
    // A is missing from round 2, so the longest run is 2, not 3.
    const rounds = [
      round('C', correct('A'), wrong('B')),
      round('C', wrong('B')),
      round('C', correct('A'), wrong('B')),
      round('C', correct('A'), wrong('B')),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'unstoppable')).toEqual({ id: 'unstoppable', playerId: 'A', value: 2 });
  });

  it('breaks a streak tie by more total correct guesses', () => {
    // Both have a streak of 2. A has 3 correct in total, B has 2.
    const rounds = [
      round('C', correct('A'), correct('B')),
      round('C', wrong('A'), correct('B')),
      round('C', correct('A'), wrong('B')),
      round('C', correct('A'), wrong('B')),
    ];
    // B joins first, so only the total-correct tie-breaker can make A win.
    const got = computeSuperlatives(['B', 'A', 'C'], rounds);
    expect(award(got, 'unstoppable')?.playerId).toBe('A');
  });

  it('breaks a full tie by join order', () => {
    const rounds = [round('C', correct('A'), correct('B'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'unstoppable')?.playerId).toBe('A');
    expect(award(computeSuperlatives(['B', 'A', 'C'], rounds), 'unstoppable')?.playerId).toBe('B');
  });

  it('is not awarded when nobody has a correct guess', () => {
    const rounds = [round('C', wrong('A'), timeout('B'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'unstoppable')).toBeUndefined();
  });
});

describe('computeSuperlatives: 🕵️ Mesterdetektiv', () => {
  it('picks the highest share of correct guesses, not the highest count', () => {
    // A: 2 of 2 (100%). B: 3 of 4 (75%, but more correct guesses).
    const rounds = [
      round('C', correct('A'), correct('B')),
      round('C', correct('A'), correct('B')),
      round('C', wrong('B')),
      round('C', correct('B')),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'master_detective')).toEqual({
      id: 'master_detective',
      playerId: 'A',
      value: 100,
    });
  });

  it('counts timeouts in the denominator', () => {
    // A: 1 correct of 2 guesses (50%), one of them a timeout. Without the timeout it would be 100%.
    const rounds = [round('C', correct('A'), timeout('B')), round('C', timeout('A'), correct('B'))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'master_detective')?.value).toBe(50);
  });

  it('breaks a share tie by more correct guesses', () => {
    // Both 50%. A: 1 of 2. B: 2 of 4.
    const rounds = [
      round('C', correct('A'), wrong('B')),
      round('C', wrong('A'), correct('B')),
      round('C', wrong('B')),
      round('C', correct('B')),
    ];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'master_detective')).toEqual({
      id: 'master_detective',
      playerId: 'B',
      value: 50,
    });
  });

  it('breaks a full tie by join order', () => {
    const rounds = [round('C', correct('A'), correct('B'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'master_detective')?.playerId).toBe(
      'A',
    );
    expect(award(computeSuperlatives(['B', 'A', 'C'], rounds), 'master_detective')?.playerId).toBe(
      'B',
    );
  });

  it('is not awarded to players with zero correct guesses', () => {
    const rounds = [round('C', wrong('A'), timeout('B'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'master_detective')).toBeUndefined();
  });
});

describe('computeSuperlatives: 🎭 Mest mystiske', () => {
  it('picks the owner whose photos fooled the highest share of the others', () => {
    // A's photos: 1 fooled of 2 (50%). B's photos: 2 fooled of 2 (100%).
    const rounds = [round('A', wrong('B'), correct('C')), round('B', wrong('A'), wrong('C'))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'most_mysterious')).toEqual({
      id: 'most_mysterious',
      playerId: 'B',
      value: 100,
    });
  });

  it('counts a timeout on the owner’s photo as fooled', () => {
    // A's photos: B timed out (fooled), C answered correctly -> 1 fooled of 2 (50%).
    const rounds = [round('A', timeout('B'), correct('C'))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'most_mysterious')).toEqual({
      id: 'most_mysterious',
      playerId: 'A',
      value: 50,
    });
  });

  it('gives Mest mystiske to an owner whose photo only timeouts fooled', () => {
    // A's photo: B and C both timed out -> 2 fooled of 2 (100%).
    const rounds = [round('A', timeout('B'), timeout('C'))];
    const got = computeSuperlatives(['A', 'B', 'C'], rounds);
    expect(award(got, 'most_mysterious')).toEqual({
      id: 'most_mysterious',
      playerId: 'A',
      value: 100,
    });
  });

  it('ranks an owner fooled by timeouts above one fooled by half the guessers', () => {
    // A: B and C timed out -> 2 of 2 (100%). D: B wrong, C correct -> 1 of 2 (50%).
    const rounds = [round('A', timeout('B'), timeout('C')), round('D', wrong('B'), correct('C'))];
    const got = computeSuperlatives(['A', 'B', 'C', 'D'], rounds);
    expect(award(got, 'most_mysterious')).toEqual({
      id: 'most_mysterious',
      playerId: 'A',
      value: 100,
    });
  });

  it('breaks a share tie by more fooled players', () => {
    // A: 2 of 4 (50%). B: 1 of 2 (50%).
    const rounds = [
      round('A', wrong('B'), correct('C')),
      round('A', wrong('B'), correct('C')),
      round('B', wrong('A'), correct('C')),
    ];
    // B joins first, so only the fooled-count tie-breaker can make A win.
    const got = computeSuperlatives(['B', 'A', 'C'], rounds);
    expect(award(got, 'most_mysterious')).toEqual({
      id: 'most_mysterious',
      playerId: 'A',
      value: 50,
    });
  });

  it('breaks a full tie by join order', () => {
    // A: 1 of 2. B: 1 of 2. Both fooled once.
    const rounds = [round('A', wrong('B'), correct('C')), round('B', wrong('A'), correct('C'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'most_mysterious')?.playerId).toBe(
      'A',
    );
    expect(award(computeSuperlatives(['B', 'A', 'C'], rounds), 'most_mysterious')?.playerId).toBe(
      'B',
    );
  });

  it('is not awarded to owners whose photos fooled nobody', () => {
    const rounds = [round('A', correct('B'), correct('C'))];
    expect(award(computeSuperlatives(['A', 'B', 'C'], rounds), 'most_mysterious')).toBeUndefined();
  });
});

describe('computeSuperlatives: full result', () => {
  it('awards all four, in the fixed order, when each has a winner', () => {
    const rounds = [
      round('B', correct('A', 300), wrong('C', 900)),
      round('C', correct('A', 400), wrong('B', 500)),
      round('A', correct('B', 200), correct('C', 250)),
    ];
    expect(computeSuperlatives(['A', 'B', 'C'], rounds)).toEqual([
      { id: 'lightning', playerId: 'B', value: 200 },
      { id: 'unstoppable', playerId: 'A', value: 2 },
      { id: 'master_detective', playerId: 'A', value: 100 },
      { id: 'most_mysterious', playerId: 'B', value: 50 },
    ]);
  });

  it('omits an award when nobody qualifies, keeping the rest', () => {
    // No correct guesses, so no Lynhurtig, Ustoppelig or Mesterdetektiv. C's photo fooled A and B.
    const rounds = [round('C', wrong('A', null), timeout('B'))];
    expect(computeSuperlatives(['A', 'B', 'C'], rounds)).toEqual([
      { id: 'most_mysterious', playerId: 'C', value: 100 },
    ]);
  });

  it('ignores the owner’s own row, unknown players and reaction times on non-correct results', () => {
    // A owns round 1: their own correct row must be ignored. Z is not in the room.
    const rounds = [round('A', correct('A', 1), correct('B', 800), correct('Z', 1))];
    const got = computeSuperlatives(['A', 'B'], rounds);
    expect(got).toEqual([
      { id: 'lightning', playerId: 'B', value: 800 },
      { id: 'unstoppable', playerId: 'B', value: 1 },
      { id: 'master_detective', playerId: 'B', value: 100 },
    ]);
  });

  it('treats duplicate player ids as one player at their first join position', () => {
    const rounds = [round('C', correct('A', 400), correct('B', 400))];
    expect(award(computeSuperlatives(['A', 'A', 'B', 'C'], rounds), 'lightning')?.playerId).toBe(
      'A',
    );
  });
});

describe('computeSuperlatives: nobody qualifies', () => {
  it('returns an empty list when there are no rounds', () => {
    expect(computeSuperlatives(['A', 'B'], [])).toEqual([]);
  });

  it('returns an empty list when nobody guessed on anyone’s photo', () => {
    const rounds = [round('C'), round('A')];
    expect(computeSuperlatives(['A', 'B', 'C'], rounds)).toEqual([]);
  });

  it('awards only Mest mystiske when every guess is a timeout', () => {
    const rounds = [round('C', timeout('A'), timeout('B'))];
    expect(computeSuperlatives(['A', 'B', 'C'], rounds)).toEqual([
      { id: 'most_mysterious', playerId: 'C', value: 100 },
    ]);
  });

  it('returns an empty list when there are no players', () => {
    expect(computeSuperlatives([], [round('C', correct('A'))])).toEqual([]);
  });
});

describe('computeSuperlatives: single player', () => {
  it('returns no awards for a lone player with no rounds', () => {
    expect(computeSuperlatives(['A'], [])).toEqual([]);
  });

  it('returns no awards for a lone player who only owned photos', () => {
    expect(computeSuperlatives(['A'], [round('A')])).toEqual([]);
  });

  it('awards the guessing awards to a lone player who guessed correctly', () => {
    // The owner B is not in the room, so no one fools anyone and no mysterious award is given.
    const rounds = [round('B', correct('A', 300))];
    expect(computeSuperlatives(['A'], rounds)).toEqual([
      { id: 'lightning', playerId: 'A', value: 300 },
      { id: 'unstoppable', playerId: 'A', value: 1 },
      { id: 'master_detective', playerId: 'A', value: 100 },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildDeck, mulberry32, type Deck, type DeckPlayer } from './deck.js';
import { buildDeck as exportedBuildDeck } from './index.js';

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

function player(playerId: string, photos: number, planted = false): DeckPlayer {
  const photoIds = Array.from({ length: photos }, (_, i) => `${playerId}-${i}`);
  return planted ? { playerId, photoIds, plantedPhotoId: `${playerId}-0` } : { playerId, photoIds };
}

function build(
  players: DeckPlayer[],
  roundCount: number,
  { seed = 1, plantMode = false } = {},
): Deck {
  return buildDeck({ players, roundCount, plantMode, rng: mulberry32(seed) });
}

function countsByOwner(deck: Deck, players: DeckPlayer[]): number[] {
  return players.map((p) => deck.rounds.filter((r) => r.ownerId === p.playerId).length);
}

function adjacentRepeats(deck: Deck): number {
  return deck.rounds.filter((r, i) => r.ownerId === deck.rounds[i - 1]?.ownerId).length;
}

function longestRun(deck: Deck): number {
  let longest = 0;
  let run = 0;
  deck.rounds.forEach((r, i) => {
    run = r.ownerId === deck.rounds[i - 1]?.ownerId ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
}

function expectValid(deck: Deck, players: DeckPlayer[]): void {
  expect(deck.rounds).toHaveLength(deck.roundCount);
  expect(new Set(deck.rounds.map((r) => r.photoId)).size).toBe(deck.rounds.length);
  for (const round of deck.rounds) {
    const owner = players.find((p) => p.playerId === round.ownerId);
    expect([...(owner?.photoIds ?? []), owner?.plantedPhotoId]).toContain(round.photoId);
  }
}

describe('mulberry32', () => {
  it('repeats its sequence for the same seed and stays in [0, 1)', () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    const values = Array.from({ length: 1000 }, () => first());
    expect(Array.from({ length: 1000 }, () => second())).toEqual(values);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(values).size).toBe(1000);
  });

  it('matches the reference implementation', () => {
    const rng = mulberry32(0);
    expect(rng()).toBe(0.26642920868471265);
  });
});

describe('buildDeck', () => {
  it('is exported from the package index', () => {
    expect(exportedBuildDeck).toBe(buildDeck);
  });

  it('gives reproducible decks for a seed and different decks across seeds', () => {
    const players = [player('a', 16, true), player('b', 16, true), player('c', 16)];
    const options = { seed: 7, plantMode: true };
    expect(build(players, 15, options)).toEqual(build(players, 15, options));
    const orders = SEEDS.slice(0, 20).map((seed) => JSON.stringify(build(players, 15, { seed })));
    expect(new Set(orders).size).toBe(20);
  });

  it('does not mutate its input', () => {
    const players = [player('a', 6, true), player('b', 6)];
    const copy = structuredClone(players);
    build(players, 10, { plantMode: true });
    expect(players).toEqual(copy);
  });

  it('shares rounds within 1 and never repeats an owner when pools allow', () => {
    const players = [player('a', 16), player('b', 16), player('c', 16), player('d', 16)];
    const leftovers = new Set<string>();
    for (const seed of SEEDS) {
      const deck = build(players, 15, { seed });
      expectValid(deck, players);
      expect(deck.roundCount).toBe(15);
      expect(deck.roundCountAdjusted).toBe(false);
      const counts = countsByOwner(deck, players);
      expect([...counts].sort()).toEqual([3, 4, 4, 4]);
      leftovers.add(String(counts.indexOf(3)));
      expect(adjacentRepeats(deck)).toBe(0);
    }
    expect(leftovers.size).toBe(4);
  });

  it('takes everything from small pools and splits the rest evenly', () => {
    const players = [player('a', 5), player('b', 30), player('c', 30), player('d', 0)];
    for (const seed of SEEDS) {
      const deck = build(players, 20, { seed });
      expectValid(deck, players);
      const [a, b = 0, c = 0, d] = countsByOwner(deck, players);
      expect(a).toBe(5);
      expect(d).toBe(0);
      expect([b, c].sort()).toEqual([7, 8]);
      expect(adjacentRepeats(deck)).toBe(0);
    }
  });

  it('spreads unavoidable repeats of a dominant owner', () => {
    const players = [player('a', 30), player('b', 3), player('c', 2)];
    for (const seed of SEEDS) {
      const deck = build(players, 20, { seed });
      expect(countsByOwner(deck, players)).toEqual([15, 3, 2]);
      // 15 rounds in 6 runs: 9 repeats, runs of 2 or 3.
      expect(adjacentRepeats(deck)).toBe(9);
      expect(longestRun(deck)).toBe(3);
    }
  });

  it('deals a lone player back to back', () => {
    const deck = build([player('a', 5)], 10);
    expect(deck.roundCount).toBe(5);
    expect(adjacentRepeats(deck)).toBe(4);
  });

  it('alternates two players with 5 photos each and cuts the round count', () => {
    const players = [player('a', 5), player('b', 5)];
    const starters = new Set<string>();
    for (const seed of SEEDS) {
      const deck = build(players, 15, { seed });
      expectValid(deck, players);
      expect(deck.roundCount).toBe(10);
      expect(deck.roundCountAdjusted).toBe(true);
      expect(countsByOwner(deck, players)).toEqual([5, 5]);
      expect(adjacentRepeats(deck)).toBe(0);
      starters.add(deck.rounds[0]?.ownerId ?? '');
    }
    expect(starters).toEqual(new Set(['a', 'b']));
  });

  it('does not flag a pool that exactly fits', () => {
    const deck = build([player('a', 5), player('b', 5)], 10);
    expect(deck.roundCount).toBe(10);
    expect(deck.roundCountAdjusted).toBe(false);
  });

  it('returns an empty, adjusted deck when there are no photos', () => {
    expect(build([player('a', 0)], 10)).toEqual({
      rounds: [],
      roundCount: 0,
      roundCountAdjusted: true,
      omittedPlantedPhotoIds: [],
    });
    expect(build([], 10).roundCount).toBe(0);
  });

  it('counts a repeated photo id once', () => {
    const deck = build([{ playerId: 'a', photoIds: ['x', 'x', 'y'], plantedPhotoId: null }], 10);
    expect(deck.rounds.map((r) => r.photoId).sort()).toEqual(['x', 'y']);
  });
});

describe('plant mode', () => {
  it('always includes every planted photo, at varying positions', () => {
    const players = [player('a', 30, true), player('b', 16, true), player('c', 16)];
    const positions = new Set<number>();
    for (const seed of SEEDS) {
      const deck = build(players, 10, { seed, plantMode: true });
      expectValid(deck, players);
      const planted = deck.rounds.filter((r) => r.isPlanted).map((r) => r.photoId);
      expect(planted.sort()).toEqual(['a-0', 'b-0']);
      expect(deck.omittedPlantedPhotoIds).toEqual([]);
      positions.add(deck.rounds.findIndex((r) => r.photoId === 'a-0'));
    }
    expect(positions.size).toBe(10);
  });

  it('adds a planted photo that is not among the uploads', () => {
    const players = [
      { playerId: 'a', photoIds: ['a-1'], plantedPhotoId: 'a-plant' },
      player('b', 2),
    ];
    const deck = build(players, 10, { plantMode: true });
    expectValid(deck, players);
    expect(deck.roundCount).toBe(4);
    expect(deck.rounds.find((r) => r.photoId === 'a-plant')?.isPlanted).toBe(true);
  });

  it('treats a planted photo as ordinary when plant mode is off', () => {
    const players = [player('a', 5, true), player('b', 5, true)];
    const deck = build(players, 10);
    expect(deck.roundCount).toBe(10);
    expect(deck.rounds.some((r) => r.isPlanted)).toBe(false);
    const without = SEEDS.filter(
      (seed) => !build(players, 2, { seed }).rounds.some((r) => r.photoId === 'a-0'),
    );
    expect(without.length).toBeGreaterThan(0);
  });

  it('fills the deck with a random choice when plants outnumber rounds', () => {
    const players = Array.from({ length: 16 }, (_, i) => player(`p${i}`, 5, true));
    const omitted = new Set<string>();
    for (const seed of SEEDS) {
      const deck = build(players, 10, { seed, plantMode: true });
      expectValid(deck, players);
      expect(deck.roundCountAdjusted).toBe(false);
      expect(deck.rounds.every((r) => r.isPlanted)).toBe(true);
      expect(deck.omittedPlantedPhotoIds).toHaveLength(6);
      const all = [...deck.rounds.map((r) => r.photoId), ...deck.omittedPlantedPhotoIds];
      expect(new Set(all).size).toBe(16);
      deck.omittedPlantedPhotoIds.forEach((id) => omitted.add(id));
    }
    expect(omitted.size).toBe(16);
  });
});

describe('properties over random pools', () => {
  it.each([false, true])('hold for every seed (plantMode %s)', (plantMode) => {
    for (const seed of Array.from({ length: 2000 }, (_, i) => i)) {
      const random = mulberry32(seed + 100_000);
      const upTo = (max: number): number => Math.floor(random() * (max + 1));
      const players = Array.from({ length: 2 + upTo(6) }, (_, i) =>
        player(`p${i}`, 1 + upTo(random() < 0.5 ? 5 : 29), random() < 0.5),
      );
      const requested = 1 + upTo(24);
      const deck = build(players, requested, { seed, plantMode });
      expectValid(deck, players);

      const sizes = players.map((p) => p.photoIds.length);
      const pool = sizes.reduce((a, b) => a + b, 0);
      expect(deck.roundCount).toBe(Math.min(requested, pool));
      expect(deck.roundCountAdjusted).toBe(pool < requested);

      const counts = countsByOwner(deck, players);
      const largest = Math.max(...counts);
      counts.forEach((count, i) => {
        if (count < (sizes[i] ?? 0)) expect(largest - count).toBeLessThanOrEqual(1);
      });

      const plants = plantMode ? players.filter((p) => p.plantedPhotoId).length : 0;
      expect(deck.rounds.filter((r) => r.isPlanted)).toHaveLength(
        Math.min(plants, deck.roundCount),
      );

      expect(adjacentRepeats(deck)).toBe(Math.max(0, 2 * largest - deck.roundCount - 1));
    }
  });
});

describe('input validation', () => {
  it.each([0, -1, 1.5, Number.NaN])('rejects a round count of %s', (roundCount) => {
    expect(() => build([player('a', 5)], roundCount)).toThrow(RangeError);
  });

  it('rejects a player listed twice', () => {
    expect(() => build([player('a', 5), player('a', 5)], 10)).toThrow(/listed twice/);
  });

  it('rejects a photo shared between players', () => {
    const players = [player('a', 2), { playerId: 'b', photoIds: [], plantedPhotoId: 'a-1' }];
    expect(() => build(players, 10)).toThrow(/two players/);
  });

  it.each([1, -0.1, Number.NaN])('rejects an rng returning %s', (value) => {
    expect(() =>
      buildDeck({ players: [player('a', 5)], roundCount: 5, plantMode: false, rng: () => value }),
    ).toThrow(/rng/);
  });
});

// Balanced round-deck selection.
import type { PhotoId } from './http.js';
import type { PlayerId, RoomSettings } from './room.js';

/** A source of random numbers, uniform in [0, 1), like `Math.random`. */
export type Rng = () => number;

/**
 * Seeded PRNG (mulberry32). The same seed always yields the same sequence. Only the low 32 bits
 * of the seed are used.
 *
 * Not cryptographically secure: a server that wants an unpredictable deck must pick an
 * unpredictable seed and keep it secret.
 */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One player's photo pool. */
export interface DeckPlayer {
  playerId: PlayerId;
  /** The player's uploaded photos. Repeated ids count once. */
  photoIds: readonly PhotoId[];
  /** The player's planted photo, if any. It may also be listed in `photoIds`. */
  plantedPhotoId?: PhotoId | null;
}

export interface BuildDeckInput {
  players: readonly DeckPlayer[];
  /** Requested number of rounds; a positive integer, normally `RoomSettings.roundCount`. */
  roundCount: number;
  plantMode: RoomSettings['plantMode'];
  rng: Rng;
}

export interface DeckRound {
  photoId: PhotoId;
  ownerId: PlayerId;
  /** True only in plant mode, for the owner's planted photo. */
  isPlanted: boolean;
}

export interface Deck {
  /** The rounds in playing order. */
  rounds: DeckRound[];
  /** Rounds actually dealt: `rounds.length`. 0 only when nobody has a photo. */
  roundCount: number;
  /** True when the combined pool was too small for the requested round count. */
  roundCountAdjusted: boolean;
  /** Planted photos left out because there were more of them than rounds. */
  omittedPlantedPhotoIds: PhotoId[];
}

interface Pool {
  ownerId: PlayerId;
  planted: PhotoId | null;
  /** Every photo except `planted`. */
  others: PhotoId[];
}

interface Hand {
  ownerId: PlayerId;
  rounds: DeckRound[];
}

/**
 * Builds a randomised deck. Pure apart from calls to `rng`: the same input, in the same order, and
 * the same random sequence give the same deck.
 *
 * Rules, in order of priority:
 *
 * 1. No photo appears twice.
 * 2. The deck has `min(roundCount, combined pool)` rounds; `roundCountAdjusted` reports a cut.
 * 3. In plant mode every planted photo is dealt. If there are more planted photos than rounds, a
 *    random set of them fills the whole deck and the rest are listed in `omittedPlantedPhotoIds`.
 *    Outside plant mode `plantedPhotoId` is an ordinary photo.
 * 4. Rounds are shared out one at a time to the player holding the fewest so far who still has an
 *    unused photo, so any two players differ by at most 1 unless the one with fewer has had all
 *    their photos dealt. Ties, such as who gets the leftover rounds, are broken at random. Which
 *    of a player's photos are dealt is random too, after the planted one.
 * 5. The same owner appears in consecutive rounds as few times as the shares allow, which is never
 *    unless one player holds more than half the deck (rounded up). In that case their rounds are
 *    split into runs of near-equal length with one other round between each pair of runs.
 *
 * Throws a `RangeError` if `roundCount` is not a positive integer, a player is listed twice, two
 * players share a photo id, or `rng` returns a value outside [0, 1).
 */
export function buildDeck({ players, roundCount, plantMode, rng }: BuildDeckInput): Deck {
  if (!Number.isInteger(roundCount) || roundCount < 1) {
    throw new RangeError(`roundCount must be a positive integer, got ${roundCount}`);
  }
  const pools = toPools(players, plantMode);
  const poolSize = pools.reduce((sum, pool) => sum + sizeOf(pool), 0);
  const dealt = Math.min(roundCount, poolSize);

  const planters = shuffle(
    pools.filter((pool) => pool.planted !== null),
    rng,
  );
  const included = new Set(planters.slice(0, dealt));
  const shares = shareRounds(pools, included, dealt, rng);

  const hands = pools.map((pool): Hand => {
    const share = shares.get(pool) ?? 0;
    const rounds: DeckRound[] = [];
    if (pool.planted !== null && included.has(pool)) {
      rounds.push({ photoId: pool.planted, ownerId: pool.ownerId, isPlanted: true });
    }
    for (const photoId of shuffle(pool.others, rng).slice(0, share - rounds.length)) {
      rounds.push({ photoId, ownerId: pool.ownerId, isPlanted: false });
    }
    // Shuffled so the planted photo is not always the owner's first appearance.
    return { ownerId: pool.ownerId, rounds: shuffle(rounds, rng) };
  });

  return {
    rounds: arrange(hands, rng),
    roundCount: dealt,
    roundCountAdjusted: dealt < roundCount,
    omittedPlantedPhotoIds: planters
      .slice(dealt)
      .flatMap((pool) => (pool.planted === null ? [] : [pool.planted])),
  };
}

function toPools(players: readonly DeckPlayer[], plantMode: boolean): Pool[] {
  const playerIds = new Set<PlayerId>();
  const photoOwners = new Map<PhotoId, PlayerId>();
  return players.map(({ playerId, photoIds, plantedPhotoId }) => {
    if (playerIds.has(playerId)) throw new RangeError(`Player "${playerId}" is listed twice`);
    playerIds.add(playerId);

    const photos = new Set(photoIds);
    if (plantedPhotoId != null) photos.add(plantedPhotoId);
    for (const photoId of photos) {
      if (photoOwners.has(photoId)) {
        throw new RangeError(`Photo "${photoId}" belongs to two players`);
      }
      photoOwners.set(photoId, playerId);
    }

    const planted = plantMode ? (plantedPhotoId ?? null) : null;
    if (planted !== null) photos.delete(planted);
    return { ownerId: playerId, planted, others: [...photos] };
  });
}

function sizeOf(pool: Pool): number {
  return pool.others.length + (pool.planted === null ? 0 : 1);
}

/** Number of rounds per pool. Requires `dealt` to be at most the combined pool size. */
function shareRounds(
  pools: readonly Pool[],
  included: ReadonlySet<Pool>,
  dealt: number,
  rng: Rng,
): Map<Pool, number> {
  const shares = new Map(pools.map((pool) => [pool, included.has(pool) ? 1 : 0]));
  for (let left = dealt - included.size; left > 0; left--) {
    let fewest = Infinity;
    let candidates: Pool[] = [];
    for (const [pool, share] of shares) {
      if (share >= sizeOf(pool) || share > fewest) continue;
      if (share < fewest) candidates = [];
      fewest = share;
      candidates.push(pool);
    }
    const chosen = pick(candidates, rng);
    shares.set(chosen, fewest + 1);
  }
  return shares;
}

/** Interleaves the hands into playing order (rule 5). Consumes the hands. */
function arrange(hands: Hand[], rng: Rng): DeckRound[] {
  const total = hands.reduce((sum, hand) => sum + hand.rounds.length, 0);
  const dominant = hands.find((hand) => hand.rounds.length * 2 > total + 1);
  if (dominant) return splitDominant(dominant, hands, rng);

  const order: DeckRound[] = [];
  let previous: Hand | undefined;
  for (let left = total; left > 0; left--) {
    // A hand holding half of what is left must go now, or it will have to follow itself later.
    const urgent = hands.find((hand) => hand !== previous && hand.rounds.length * 2 > left);
    const next = urgent ?? pickRound(hands, previous, rng);
    order.push(...next.rounds.splice(0, 1));
    previous = next;
  }
  return order;
}

/** A random hand other than `previous`, weighted by how many rounds it still holds. */
function pickRound(hands: readonly Hand[], previous: Hand | undefined, rng: Rng): Hand {
  return pick(
    hands.flatMap((hand) => (hand === previous ? [] : hand.rounds.map(() => hand))),
    rng,
  );
}

/** Order for a deck where one owner has too many rounds to be kept apart. */
function splitDominant(dominant: Hand, hands: readonly Hand[], rng: Rng): DeckRound[] {
  const separators = shuffle(
    hands.filter((hand) => hand !== dominant).flatMap((hand) => hand.rounds),
    rng,
  );
  const runs = separators.length + 1;
  const short = Math.floor(dominant.rounds.length / runs);
  const longRuns = dominant.rounds.length % runs;
  const lengths = shuffle(
    Array.from({ length: runs }, (_, i) => (i < longRuns ? short + 1 : short)),
    rng,
  );

  let used = 0;
  return lengths.flatMap((length, i) => {
    const run = dominant.rounds.slice(used, used + length);
    used += length;
    return [...run, ...separators.slice(i, i + 1)];
  });
}

function randomIndex(length: number, rng: Rng): number {
  const value = rng();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError(`rng must return a value in [0, 1), got ${value}`);
  }
  return Math.floor(value * length);
}

function pick<T>(items: readonly T[], rng: Rng): T {
  const item = items[randomIndex(items.length, rng)];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}

/** Fisher-Yates; returns a new array. */
function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const rest = [...items];
  const result: T[] = [];
  while (rest.length > 0) result.push(...rest.splice(randomIndex(rest.length, rng), 1));
  return result;
}

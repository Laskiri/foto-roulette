// End-of-game superlatives: four awards computed from the round history.
//
// Pure: no I/O, no clock, no randomness. The same input always produces the same output.
import type { PlayerRoundResult, Superlative, SuperlativeId } from './events.js';
import type { PlayerId } from './room.js';

/** Danish award labels, exactly as shown in the UI. */
export const SUPERLATIVE_LABELS: Readonly<Record<SuperlativeId, string>> = {
  lightning: '⚡ Lynhurtig',
  unstoppable: '\u{1F525} Ustoppelig',
  master_detective: '\u{1F575}️ Mesterdetektiv',
  most_mysterious: '\u{1F3AD} Mest mystiske',
};

/**
 * One finished round. `Reveal` from events.ts satisfies this shape, so reveals can be passed
 * straight in. Rounds must be in chronological order: streaks are measured along this order.
 */
export interface SuperlativeRound {
  /** Owner of the photo shown in the round. */
  readonly ownerPlayerId: PlayerId;
  /** One result per guesser. A row for the owner is ignored. */
  readonly results: readonly PlayerRoundResult[];
}

interface PlayerStats {
  readonly playerId: PlayerId;
  /** Position in the join order (0 = first to join). Final tie-breaker for every award. */
  readonly joinIndex: number;
  /** Rounds on other players' photos that the player answered or timed out on. */
  guesses: number;
  /** Correct guesses on other players' photos. */
  correct: number;
  /** Sum of reaction times over correct guesses that carry one. */
  reactionSumMs: number;
  /** Number of correct guesses that carry a reaction time. */
  timedCorrect: number;
  /** Current run of consecutive correct guesses. */
  streak: number;
  /** Longest run of consecutive correct guesses. */
  longestStreak: number;
  /** Other players' results on this player's photos (any outcome). */
  faced: number;
  /** Of `faced`, the results that were wrong guesses or timeouts. */
  fooled: number;
}

/** A fraction kept as integers, so comparisons are exact. */
interface Ratio {
  readonly num: number;
  readonly den: number;
}

/** Negative when `x < y`, zero when equal, positive when `x > y`. Denominators must be positive. */
function compareRatio(x: Ratio, y: Ratio): number {
  return x.num * y.den - y.num * x.den;
}

function ratio(num: number, den: number): Ratio {
  return { num, den };
}

function createStats(playerId: PlayerId, joinIndex: number): PlayerStats {
  return {
    playerId,
    joinIndex,
    guesses: 0,
    correct: 0,
    reactionSumMs: 0,
    timedCorrect: 0,
    streak: 0,
    longestStreak: 0,
    faced: 0,
    fooled: 0,
  };
}

function recordGuess(player: PlayerStats, result: PlayerRoundResult): void {
  player.guesses += 1;
  if (result.outcome !== 'correct') {
    // Wrong answers and timeouts both end a streak. Timeouts still count in the denominator.
    player.streak = 0;
    return;
  }
  player.correct += 1;
  player.streak += 1;
  player.longestStreak = Math.max(player.longestStreak, player.streak);
  if (result.reactionMs !== null) {
    player.reactionSumMs += result.reactionMs;
    player.timedCorrect += 1;
  }
}

/**
 * Returns the best player among the eligible ones, or `undefined` when none is eligible.
 * `rank(a, b) < 0` means `a` beats `b`. Join order makes the ranking total, so the result never
 * depends on iteration order.
 */
function pickWinner(
  entries: readonly PlayerStats[],
  eligible: (player: PlayerStats) => boolean,
  rank: (a: PlayerStats, b: PlayerStats) => number,
): PlayerStats | undefined {
  let best: PlayerStats | undefined;
  for (const player of entries) {
    if (!eligible(player)) continue;
    if (best === undefined || rank(player, best) < 0) best = player;
  }
  return best;
}

/**
 * Computes the four superlatives from the round history.
 *
 * **Inputs.** `players` is the room's players in join order; it defines who can win and breaks
 * every tie. Duplicate ids keep their first position. Results for ids not in `players` are
 * ignored. `rounds` is in chronological order.
 *
 * **Per-player statistics.** A "guess" is a result on a round where the player did not own the
 * photo. Correct means `outcome === 'correct'`. A round where a listed player has no result counts
 * as not correct, so it ends their streak. Rounds the player owned do not affect their streak.
 *
 * **Awards.** Each award is won by the best eligible player. Ties are broken in the order
 * listed. Join order is the last tie-breaker for every award.
 *
 * - `lightning` (⚡ Lynhurtig): lowest average reaction time over correct guesses that carry a
 *   reaction time. Eligible: at least one such guess. `value` is the average in ms. Ties: more
 *   correct guesses, then join order.
 * - `unstoppable` (🔥 Ustoppelig): longest correct streak. Eligible: streak of at least 1.
 *   `value` is the streak length. Ties: more correct guesses in total, then join order.
 * - `master_detective` (🕵️ Mesterdetektiv): highest share of correct guesses over the player's
 *   guesses, timeouts included. Eligible: at least one correct guess. `value` is the percentage
 *   0-100. Ties: more correct guesses, then join order.
 * - `most_mysterious` (🎭 Mest mystiske): owner whose photos fooled the highest share of the
 *   other players. Fooled means a wrong guess or a timeout on the owner's photo, since a timeout
 *   counts as a miss, as in the plant bluff bonus. The denominator is every other-player result
 *   on that owner's photos.
 *   Eligible: at least one fooled player. `value` is the percentage 0-100. Ties: more fooled
 *   players, then join order.
 *
 * **Nobody qualifies.** An award with no eligible player is left out of the result. Output
 * `playerId` is therefore never `null`, and the result contains only awarded superlatives,
 * in the order lightning, unstoppable, master_detective, most_mysterious. An empty array means
 * no award was earned, including when there is one player or no rounds.
 *
 * @returns The awarded superlatives. Contains 0 to 4 entries.
 */
export function computeSuperlatives(
  players: readonly PlayerId[],
  rounds: readonly SuperlativeRound[],
): Superlative[] {
  const stats = new Map<PlayerId, PlayerStats>();
  for (const playerId of players) {
    if (!stats.has(playerId)) stats.set(playerId, createStats(playerId, stats.size));
  }

  for (const round of rounds) {
    const owner = stats.get(round.ownerPlayerId);
    const answered = new Set<PlayerId>();
    for (const result of round.results) {
      if (result.playerId === round.ownerPlayerId) continue;
      const player = stats.get(result.playerId);
      if (!player) continue;
      answered.add(result.playerId);
      recordGuess(player, result);
      if (owner) {
        owner.faced += 1;
        if (result.outcome !== 'correct') owner.fooled += 1;
      }
    }
    for (const player of stats.values()) {
      if (player.playerId !== round.ownerPlayerId && !answered.has(player.playerId)) {
        player.streak = 0;
      }
    }
  }

  const entries = [...stats.values()];
  const awards: Superlative[] = [];

  const lightning = pickWinner(
    entries,
    (p) => p.timedCorrect > 0,
    (a, b) =>
      compareRatio(
        ratio(a.reactionSumMs, a.timedCorrect),
        ratio(b.reactionSumMs, b.timedCorrect),
      ) ||
      b.correct - a.correct ||
      a.joinIndex - b.joinIndex,
  );
  if (lightning) {
    awards.push({
      id: 'lightning',
      playerId: lightning.playerId,
      value: lightning.reactionSumMs / lightning.timedCorrect,
    });
  }

  const unstoppable = pickWinner(
    entries,
    (p) => p.longestStreak > 0,
    (a, b) =>
      b.longestStreak - a.longestStreak || b.correct - a.correct || a.joinIndex - b.joinIndex,
  );
  if (unstoppable) {
    awards.push({
      id: 'unstoppable',
      playerId: unstoppable.playerId,
      value: unstoppable.longestStreak,
    });
  }

  const masterDetective = pickWinner(
    entries,
    (p) => p.correct > 0,
    (a, b) =>
      compareRatio(ratio(b.correct, b.guesses), ratio(a.correct, a.guesses)) ||
      b.correct - a.correct ||
      a.joinIndex - b.joinIndex,
  );
  if (masterDetective) {
    awards.push({
      id: 'master_detective',
      playerId: masterDetective.playerId,
      value: (masterDetective.correct / masterDetective.guesses) * 100,
    });
  }

  const mostMysterious = pickWinner(
    entries,
    (p) => p.fooled > 0,
    (a, b) =>
      compareRatio(ratio(b.fooled, b.faced), ratio(a.fooled, a.faced)) ||
      b.fooled - a.fooled ||
      a.joinIndex - b.joinIndex,
  );
  if (mostMysterious) {
    awards.push({
      id: 'most_mysterious',
      playerId: mostMysterious.playerId,
      value: (mostMysterious.fooled / mostMysterious.faced) * 100,
    });
  }

  return awards;
}

// Deterministic scoring. Pure functions of server timestamps and round data.
import type { GuessOutcome, PointsBreakdown } from './events.js';
import type { PlayerId, RoomSettings } from './room.js';

/** Points for any correct guess. */
export const BASE_POINTS = 500;
/** Speed bonus for a guess made the instant the round starts. */
export const MAX_SPEED_BONUS = 500;
/** Streak bonus added per consecutive correct guess after the first. */
export const STREAK_BONUS_STEP = 100;
export const MAX_STREAK_BONUS = 400;
/** Awarded to the owner of a planted photo that fools enough of the other guessers. */
export const PLANT_BLUFF_BONUS = 250;
/** Share of the other guessers, in percent, who must miss for the bluff bonus. Inclusive. */
export const PLANT_BLUFF_MISS_PERCENT = 50;

/** A player's streaks going into a round, or coming out of it. */
export interface StreakState {
  /** Consecutive correct guesses. */
  streak: number;
  /** Longest streak so far in the game. */
  maxStreak: number;
}

export interface RoundScore extends StreakState {
  points: PointsBreakdown;
}

export interface CorrectGuessInput extends StreakState {
  outcome: Extract<GuessOutcome, 'correct'>;
  /** Server time when the round started, in ms. */
  roundStartTs: number;
  /** Server time when the server received the guess, in ms. Never a client clock. */
  guessTs: number;
  answerSeconds: RoomSettings['answerSeconds'];
}

export interface MissedGuessInput extends StreakState {
  outcome: Exclude<GuessOutcome, 'correct'>;
}

export type ScoreGuessInput = CorrectGuessInput | MissedGuessInput;

export interface PlantBluffInput {
  isPlanted: boolean;
  ownerPlayerId: PlayerId;
  /**
   * One entry for each player who could guess this round, including those who timed out.
   * An entry for the owner is ignored.
   */
  results: readonly { playerId: PlayerId; outcome: GuessOutcome }[];
}

export type ScorePhotoOwnerInput = PlantBluffInput & StreakState;

function breakdown(parts: Omit<PointsBreakdown, 'total'>): PointsBreakdown {
  return { ...parts, total: parts.base + parts.speed + parts.streak + parts.bluff };
}

/**
 * Speed bonus for a correct guess: decays linearly from {@link MAX_SPEED_BONUS} at
 * `roundStartTs` to 0 at `roundStartTs + answerSeconds`.
 *
 * The elapsed time is clamped to that window, so a guess stamped before the start earns the
 * full bonus and one stamped after the end earns none.
 *
 * Rounding: to the nearest integer, with halves rounded up (`Math.round`). This is the only
 * step in scoring that can produce a fraction.
 */
export function speedBonus(
  roundStartTs: number,
  guessTs: number,
  answerSeconds: RoomSettings['answerSeconds'],
): number {
  const windowMs = answerSeconds * 1000;
  const elapsedMs = Math.min(Math.max(guessTs - roundStartTs, 0), windowMs);
  return Math.round((MAX_SPEED_BONUS * (windowMs - elapsedMs)) / windowMs);
}

/**
 * Streak bonus for the streak that includes the current guess: 0 at streak 1, then
 * {@link STREAK_BONUS_STEP} more for each further correct guess, capped at
 * {@link MAX_STREAK_BONUS} (reached at streak 5).
 */
export function streakBonus(streak: number): number {
  return Math.min(Math.max(streak - 1, 0) * STREAK_BONUS_STEP, MAX_STREAK_BONUS);
}

/**
 * Scores one player's guess. `streak` and `maxStreak` in the input are the values before this
 * round; the result carries the values after it.
 *
 * - `correct`: {@link BASE_POINTS} + {@link speedBonus} + {@link streakBonus}, and the streak
 *   grows by one. Whether a late guess counts at all is the caller's decision: pass it as
 *   `timeout` if not.
 * - `wrong` or `timeout`: no points, and the streak resets to 0. `maxStreak` is kept.
 *
 * `bluff` is always 0 here; see {@link scorePhotoOwner}.
 */
export function scoreGuess(input: ScoreGuessInput): RoundScore {
  if (input.outcome !== 'correct') {
    return {
      points: breakdown({ base: 0, speed: 0, streak: 0, bluff: 0 }),
      streak: 0,
      maxStreak: input.maxStreak,
    };
  }
  const streak = input.streak + 1;
  return {
    points: breakdown({
      base: BASE_POINTS,
      speed: speedBonus(input.roundStartTs, input.guessTs, input.answerSeconds),
      streak: streakBonus(streak),
      bluff: 0,
    }),
    streak,
    maxStreak: Math.max(input.maxStreak, streak),
  };
}

/**
 * Plant-mode bonus for the owner of the round's photo: {@link PLANT_BLUFF_BONUS} if the photo
 * was planted and at least {@link PLANT_BLUFF_MISS_PERCENT} percent of the other guessers
 * missed it, otherwise 0. A wrong guess and a timeout both count as a miss. With no other
 * guessers there is nobody to fool, so the bonus is 0.
 *
 * The threshold is compared in whole numbers, so no rounding is involved.
 */
export function plantBluffBonus({ isPlanted, ownerPlayerId, results }: PlantBluffInput): number {
  if (!isPlanted) return 0;
  const others = results.filter((result) => result.playerId !== ownerPlayerId);
  if (others.length === 0) return 0;
  const missed = others.filter((result) => result.outcome !== 'correct').length;
  return missed * 100 >= others.length * PLANT_BLUFF_MISS_PERCENT ? PLANT_BLUFF_BONUS : 0;
}

/**
 * Scores the owner of the round's photo, who is not counted as a guesser of it. The only
 * points available are the {@link plantBluffBonus}. The owner's streak is neither extended
 * nor reset.
 */
export function scorePhotoOwner(input: ScorePhotoOwnerInput): RoundScore {
  return {
    points: breakdown({ base: 0, speed: 0, streak: 0, bluff: plantBluffBonus(input) }),
    streak: input.streak,
    maxStreak: input.maxStreak,
  };
}

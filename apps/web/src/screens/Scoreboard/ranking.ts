import type { ScoreboardEntry } from '@foto-roulette/shared';

/** Entries in ranking order, best first. Does not mutate the input. */
export function sortByRank(entries: readonly ScoreboardEntry[]): ScoreboardEntry[] {
  return [...entries].sort((a, b) => a.rank - b.rank);
}

/**
 * Places gained since the previous ranking: positive is up, negative is down, zero is unchanged.
 * `null` when there is no previous ranking, which is the first round.
 */
export function rankChange(entry: Pick<ScoreboardEntry, 'rank' | 'previousRank'>): number | null {
  return entry.previousRank === null ? null : entry.previousRank - entry.rank;
}

const numberFormat = new Intl.NumberFormat('da-DK');

/** Points with Danish grouping, e.g. 5420 → "5.420". */
export function formatPoints(points: number): string {
  return numberFormat.format(points);
}

/** Whole seconds left of a countdown, rounded up, never negative. */
export function secondsUntil(targetMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

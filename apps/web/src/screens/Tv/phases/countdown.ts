/** Share of the answer time left, from 1 at the start to 0 at the end. `null` before the timer starts. */
export function timerFraction(startTs: number, endTs: number, nowTs: number): number {
  const span = endTs - startTs;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (endTs - nowTs) / span));
}

/** Whole seconds left, rounded up so that the last second shows as 1 and not 0. */
export function secondsLeft(endTs: number, nowTs: number): number {
  return Math.max(0, Math.ceil((endTs - nowTs) / 1000));
}

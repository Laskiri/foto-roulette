/** Time source and timers, injectable so tests can drive them by hand. */
export interface Clock {
  /** Server time in milliseconds since the Unix epoch. */
  now(): number;
  /** Runs `callback` once after `delayMs` and returns a function that cancels it. */
  schedule(callback: () => void, delayMs: number): () => void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  schedule(callback, delayMs) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

// Deterministic RNG for tests.
import type { Rng } from './pickerState';

export function seededRng(seed = 1): Rng {
  let value = seed;
  return () => {
    value = (value * 48271) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

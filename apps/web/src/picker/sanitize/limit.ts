export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/** Returns a runner that keeps at most `max` tasks in flight and starts the rest in call order. */
export function createLimiter(max: number): Limiter {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    if (active < max) {
      active += 1;
    } else {
      // The finishing task hands its slot straight to us, so `active` stays unchanged.
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

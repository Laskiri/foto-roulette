import { useEffect, useState } from 'react';

const TICK_MS = 100;

export interface Countdown {
  remainingMs: number;
  /** Share of the answer time left, 1 to 0. */
  fraction: number;
}

/**
 * Time left until the server's `roundEndTs`. The local clock only drives the repainting: it is
 * shifted by `serverOffsetMs`, so a late mount or a sleeping tab still shows the server's time.
 * Returns null while the timer has not started.
 */
export function useCountdown(
  roundStartTs: number | null,
  roundEndTs: number | null,
  serverOffsetMs: number,
): Countdown | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (roundEndTs === null) return;
    // The state may be from the mount, long before the timer started.
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [roundEndTs]);

  if (roundStartTs === null || roundEndTs === null) return null;
  const duration = Math.max(roundEndTs - roundStartTs, 0);
  const remainingMs = Math.min(Math.max(roundEndTs - (now + serverOffsetMs), 0), duration);
  return { remainingMs, fraction: duration > 0 ? remainingMs / duration : 0 };
}

import type { AutoAdvance } from '@foto-roulette/shared';
import { useEffect, useState } from 'react';

const TICK_MS = 250;

/**
 * Whole seconds until the auto-advance fires, or `null` when there is no timer (paused). The server
 * clock offset is taken from the snapshot that carries `serverTs`, so a skewed phone clock does not
 * shift the countdown.
 */
export function useSecondsLeft(autoAdvance: AutoAdvance, serverTs: number): number | null {
  const deadline = autoAdvance.autoAdvanceAt;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (deadline === null) return;
    const skew = serverTs - Date.now();
    const update = () =>
      setSecondsLeft(Math.max(0, Math.ceil((deadline - (Date.now() + skew)) / 1000)));
    update();
    const id = setInterval(update, TICK_MS);
    return () => clearInterval(id);
  }, [deadline, serverTs]);

  return deadline === null ? null : secondsLeft;
}

import { useLayoutEffect, useRef } from 'react';

/** How long a row takes to glide to its new place. */
export const RANK_MOVE_MS = 450;

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Glides rows to their new places after the order changes. Each row registers with
 * `register(key)`, and the change is played as a CSS transform through the Web Animations API.
 * Nothing moves under `prefers-reduced-motion`: the rows just jump.
 */
export function useRankAnimation(keys: readonly string[]) {
  const rows = useRef(new Map<string, HTMLElement>());
  const tops = useRef(new Map<string, number>());
  const order = keys.join('\n');

  useLayoutEffect(() => {
    const nextTops = new Map<string, number>();
    for (const [key, row] of rows.current) nextTops.set(key, row.offsetTop);

    if (!prefersReducedMotion()) {
      for (const [key, row] of rows.current) {
        const before = tops.current.get(key);
        const after = nextTops.get(key);
        if (before === undefined || after === undefined || before === after) continue;
        if (typeof row.animate !== 'function') continue;
        // Start where the row was, then let it travel to its new place.
        row.animate(
          [{ transform: `translateY(${before - after}px)` }, { transform: 'translateY(0)' }],
          { duration: RANK_MOVE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
    }
    tops.current = nextTops;
  }, [order]);

  const register = (key: string) => (row: HTMLElement | null) => {
    if (row) rows.current.set(key, row);
    else rows.current.delete(key);
  };

  return { register };
}

import { useLayoutEffect, useRef } from 'react';

/** How long a row takes to glide to its new place. */
export const RANK_MOVE_MS = 450;

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** A row in the ranking. `previousRank` is `null` in the first round. */
export interface RankedRow {
  playerId: string;
  rank: number;
  previousRank: number | null;
}

/**
 * Glides rows to their new places with a CSS transform, played through the Web Animations API.
 *
 * - A row that was already on screen starts from its old place when the order changes (a live
 *   reorder).
 * - A row that has just mounted starts from the slot of its `previousRank`, so the round's movement
 *   shows when the scoreboard appears. The scoreboard mounts fresh each round.
 *
 * Rows register with `register(playerId)` as a ref and must be passed in rank order. Nothing moves
 * under `prefers-reduced-motion`: the rows just jump.
 */
export function useRankAnimation(rows: readonly RankedRow[]) {
  const elements = useRef(new Map<string, HTMLElement>());
  const tops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    // Rows are rendered in rank order, so the element at index i fills slot i + 1.
    const ordered = rows.flatMap((row) => elements.current.get(row.playerId) ?? []);
    const slotTop = (rank: number) => ordered[rank - 1]?.offsetTop;

    const nextTops = new Map<string, number>();
    for (const row of rows) {
      const el = elements.current.get(row.playerId);
      if (el) nextTops.set(row.playerId, el.offsetTop);
    }

    if (!prefersReducedMotion()) {
      for (const row of rows) {
        const el = elements.current.get(row.playerId);
        const after = nextTops.get(row.playerId);
        if (!el || after === undefined || typeof el.animate !== 'function') continue;

        let before: number | undefined;
        if (tops.current.has(row.playerId)) {
          before = tops.current.get(row.playerId);
        } else if (row.previousRank !== null && row.previousRank !== row.rank) {
          before = slotTop(row.previousRank);
        }
        if (before === undefined || before === after) continue;

        // Start where the row was, then let it travel to its new place.
        el.animate(
          [{ transform: `translateY(${before - after}px)` }, { transform: 'translateY(0)' }],
          { duration: RANK_MOVE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
    }
    tops.current = nextTops;
  }, [rows]);

  const register = (playerId: string) => (el: HTMLElement | null) => {
    if (el) elements.current.set(playerId, el);
    else elements.current.delete(playerId);
  };

  return { register };
}
